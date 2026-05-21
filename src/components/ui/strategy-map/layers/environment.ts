import type { Site, SiteContext, Bounds } from '../types';
import { project } from '../utils/math';
import { getSunPosition } from '../../../../utils/weather';

// Shared cached canvas to avoid reallocation
let shadowCanvas: HTMLCanvasElement | null = null;
const getShadowCanvas = (width: number, height: number) => {
    if (!shadowCanvas) {
        shadowCanvas = document.createElement('canvas');
    }
    if (shadowCanvas.width !== width || shadowCanvas.height !== height) {
        shadowCanvas.width = width;
        shadowCanvas.height = height;
    }
    return shadowCanvas;
};

export const drawShadows = (
    ctx: CanvasRenderingContext2D,
    sunPos: { altitude: number, azimuth: number },
    site: Site | undefined,
    context: SiteContext | null,
    bounds: Bounds | null,
    width: number,
    height: number
) => {
    if (sunPos.altitude <= 0 || !context?.footprints || !bounds) return;

    // Use offscreen canvas to flatten shadows (avoid alpha overlap artifacts)
    const sCanvas = getShadowCanvas(width, height);
    const sCtx = sCanvas.getContext('2d');
    if (!sCtx) return;

    sCtx.clearRect(0, 0, width, height);

    // Draw shadows OPAQUE on offscreen
    sCtx.fillStyle = '#000000';

    const radAlt = sunPos.altitude * Math.PI / 180;
    const radAz = sunPos.azimuth * Math.PI / 180;
    const shadowLenFactor = 1 / Math.tan(radAlt);

    const metersPerDegreeLat = 111320;
    const midLat = (bounds.minLat + bounds.maxLat) / 2;
    const metersPerDegreeLng = 111320 * Math.cos(midLat * Math.PI / 180);

    const pixelsPerDegreeLat = height / (bounds.maxLat - bounds.minLat);
    const pixelsPerDegreeLng = width / (bounds.maxLng - bounds.minLng);

    const ppmLat = pixelsPerDegreeLat / metersPerDegreeLat;
    const ppmLng = pixelsPerDegreeLng / metersPerDegreeLng;

    const sDX = -Math.sin(radAz) * shadowLenFactor * ppmLng;
    const sDY = Math.cos(radAz) * shadowLenFactor * ppmLat;

    const drawExtrudedShadow = (points: { lat: number, lng: number }[], h: number) => {
        if (!points || points.length < 3) return;

        const basePts = points.map(p => project(p.lat, p.lng, bounds, width, height));
        const shadowPts = basePts.map(p => ({ x: p.x + sDX * h, y: p.y + sDY * h }));

        // Base Shadow
        // Base Shadow
        sCtx.beginPath();
        shadowPts.forEach((p, i) => {
            if (i === 0) sCtx.moveTo(p.x, p.y);
            else sCtx.lineTo(p.x, p.y);
        });
        sCtx.closePath();
        sCtx.fill();

        // Connecting Quads
        for (let i = 0; i < basePts.length; i++) {
            const next = (i + 1) % basePts.length;
            sCtx.beginPath();
            sCtx.moveTo(basePts[i].x, basePts[i].y);
            sCtx.lineTo(shadowPts[i].x, shadowPts[i].y);
            sCtx.lineTo(shadowPts[next].x, shadowPts[next].y);
            sCtx.lineTo(basePts[next].x, basePts[next].y);
            sCtx.closePath();
            sCtx.fill();
        }
    };

    if (site) {
        drawExtrudedShadow(site.points, 15);
    }

    context.footprints.forEach((f: any) => {
        const h = typeof f.height === 'number' ? f.height : (typeof f.levels === 'number' ? f.levels * 3.5 : 10);
        drawExtrudedShadow(f.points, h);
    });

    // DRAW COMPOSITE
    ctx.save();
    ctx.globalAlpha = 0.4;
    ctx.filter = 'blur(4px)'; // Soft drop shadow effect
    ctx.drawImage(sCanvas, 0, 0);
    ctx.filter = 'none';
    ctx.restore();
};

export const drawShadowOverlay = (
    ctx: CanvasRenderingContext2D,
    site: Site | undefined,
    context: SiteContext | null,
    customShapes: any[],
    massingBlocks: any[], // Added
    bounds: Bounds | null,
    width: number,
    height: number,
    selectedSeasons: string[],
    selectedTimes: string[]
) => {
    if (!context?.footprints || !bounds || selectedSeasons.length === 0 || selectedTimes.length === 0) return;

    const seasonsMap: Record<string, number> = {
        winter: 0, // Jan 15
        spring: 3, // Apr 15
        summer: 6, // Jul 15
        fall: 9    // Oct 15
    };

    const timesMap: Record<string, number> = {
        morning: 8.5,
        noon: 12.0,
        evening: 17.6 // 5:36 PM
    };

    // Heatmap Colors per Season
    const currentYear = new Date().getFullYear();
    const seasonColors: Record<string, string> = {
        winter: '#3b82f6', // Blue
        spring: '#22c55e', // Green
        summer: '#f97316', // Orange
        fall: '#a855f7'  // Purple
    };

    // Reuse shadow canvas for per-step flattening
    const sCanvas = getShadowCanvas(width, height);
    const sCtx = sCanvas.getContext('2d', { willReadFrequently: true });
    if (!sCtx) return;

    // Accumulator Canvas (for Export)
    if (!combinedCanvas || combinedCanvas.width !== width || combinedCanvas.height !== height) {
        combinedCanvas = new OffscreenCanvas(width, height);
    }
    const cCtx = combinedCanvas.getContext('2d');
    if (cCtx) cCtx.clearRect(0, 0, width, height);

    const metersPerDegreeLat = 111320;
    const midLat = (bounds.minLat + bounds.maxLat) / 2;
    const metersPerDegreeLng = 111320 * Math.cos(midLat * Math.PI / 180);
    const pixelsPerDegreeLat = height / (bounds.maxLat - bounds.minLat);
    const pixelsPerDegreeLng = width / (bounds.maxLng - bounds.minLng);
    const ppmLat = pixelsPerDegreeLat / metersPerDegreeLat;
    const ppmLng = pixelsPerDegreeLng / metersPerDegreeLng;

    const renderSeasonShadows = (sunPositions: { altitude: number, azimuth: number }[]) => {
        // Clear offscreen canvas
        sCtx.clearRect(0, 0, width, height);

        // We accumulate shadows. 
        // Logic: Shadows are drawn with opacity. Overlapping shadows = darker (higher alpha).
        // Then we colorize them.
        sCtx.globalCompositeOperation = 'source-over';
        sCtx.fillStyle = 'rgba(0,0,0,0.3)'; // Accumulation density

        sunPositions.forEach(sunPos => {
            const radAlt = sunPos.altitude * Math.PI / 180;
            const radAz = sunPos.azimuth * Math.PI / 180;
            const shadowLenFactor = 1 / Math.tan(radAlt);
            const sDX = -Math.sin(radAz) * shadowLenFactor * ppmLng;
            const sDY = Math.cos(radAz) * shadowLenFactor * ppmLat;

            const drawExtrudedShadow = (points: { lat: number, lng: number }[], h: number) => {
                if (!points || points.length < 3) return;
                const basePts = points.map(p => project(p.lat, p.lng, bounds, width, height));
                const shadowPts = basePts.map(p => ({ x: p.x + sDX * h, y: p.y + sDY * h }));

                sCtx.beginPath();
                shadowPts.forEach((p, i) => {
                    if (i === 0) sCtx.moveTo(p.x, p.y);
                    else sCtx.lineTo(p.x, p.y);
                });
                sCtx.closePath();
                sCtx.fill();

                for (let i = 0; i < basePts.length; i++) {
                    const next = (i + 1) % basePts.length;
                    sCtx.beginPath();
                    sCtx.moveTo(basePts[i].x, basePts[i].y);
                    sCtx.lineTo(shadowPts[i].x, shadowPts[i].y);
                    sCtx.lineTo(shadowPts[next].x, shadowPts[next].y);
                    sCtx.lineTo(basePts[next].x, basePts[next].y);
                    sCtx.closePath();
                    sCtx.fill();
                }
            };

            // if (site) drawExtrudedShadow(site.points, 15); // REMOVED: Site boundary should not cast shadow on itself

            context.footprints?.forEach((f: any) => {
                const h = typeof f.height === 'number' ? f.height : (typeof f.levels === 'number' ? f.levels * 3.5 : 10);
                drawExtrudedShadow(f.points, h);
            });

            // Include Custom Shapes (User Design)
            customShapes?.forEach((s: any) => {
                const h = s.height || 10;
                if (s.points && s.points.length > 2) {
                    drawExtrudedShadow(s.points, h);
                }
            });

            // Include Massing Blocks (AI Generated)
            massingBlocks?.forEach((b: any) => {
                const h = (b.elevation || 0) + (b.height || 0);
                if (b.points && b.points.length > 2) {
                    drawExtrudedShadow(b.points, h);
                }
            });
        });
    };

    selectedSeasons.forEach(season => {
        const month = seasonsMap[season];
        const sunPositions: { altitude: number, azimuth: number }[] = [];
        selectedTimes.forEach(timeLabel => {
            const time = timesMap[timeLabel];
            const date = new Date(currentYear, month, 15);
            date.setHours(Math.floor(time), (time % 1) * 60);
            const sunPos = getSunPosition(date, (bounds.minLat + bounds.maxLat) / 2, (bounds.minLng + bounds.maxLng) / 2);
            if (sunPos.altitude > 0) sunPositions.push(sunPos);
        });

        if (sunPositions.length === 0) return;

        // 1. Draw accumulation map
        renderSeasonShadows(sunPositions);

        // 2. Tint with season color (Source-In keeps alpha but fills color)
        sCtx.globalCompositeOperation = 'source-in';
        sCtx.fillStyle = seasonColors[season] || '#333';
        sCtx.fillRect(0, 0, width, height);

        // 3. Draw onto main canvas
        ctx.save();

        // Clip to site boundary if available
        if (site && site.points && site.points.length > 2) {
            const sitePts = site.points.map(p => project(p.lat, p.lng, bounds, width, height));
            ctx.beginPath();
            sitePts.forEach((p, i) => {
                if (i === 0) ctx.moveTo(p.x, p.y);
                else ctx.lineTo(p.x, p.y);
            });
            ctx.closePath();
            ctx.clip();
        }

        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.8;
        ctx.drawImage(sCanvas, 0, 0);
        ctx.restore();

        // Accumulate for Export (on combinedCanvas)
        if (cCtx) {
            cCtx.save();
            cCtx.filter = 'blur(4px)';
            cCtx.globalCompositeOperation = 'lighter'; // Mix colors
            cCtx.globalAlpha = 0.8;
            cCtx.drawImage(sCanvas, 0, 0);
            cCtx.restore();
        }
    });

    // Draw combined onto ctx? No, we already drew to ctx.
    // combinedCanvas is purely for getShadowHeatmapDataURL
};

let combinedCanvas: OffscreenCanvas | null = null;

export const getShadowHeatmapDataURL = (): string | null => {
    // If we have a combined canvas (multi-season), use it.
    if (combinedCanvas) {
        // Convert OffscreenCanvas to Data URL (needs simple trick or convert to blob then url? ToDataURL works on some browsers offscreen)
        // Actually OffscreenCanvas.convertToBlob() -> then FileReader? 
        // Or Transfer to main canvas?
        // Simpler: Just create a temp regular canvas if Offscreen doesn't support toDataURL directly in this env?
        // Chrome supports offscreen.convertToBlob(). 
        // Let's assume standard Canvas API availability or fallback.
        // Wait, OffscreenCanvas doesn't have toDataURL in some specs.
        // Safe bet: Draw to a temp canvas or reused shadowCanvas (if finalized).

        // Let's use a temp canvas for safety if needed, OR just cast to any if we know environment supports it.
        // Better: We can draw combinedCanvas onto sCanvas (which is a normal canvas usually?)
        // Actually getShadowCanvas returns an OffscreenCanvas in my code? No, let's check.
        // Assuming shadowCanvas is OffscreenCanvas.

        // To be safe and synchronous:
        const temp = document.createElement('canvas');
        temp.width = combinedCanvas.width;
        temp.height = combinedCanvas.height;
        const tCtx = temp.getContext('2d');
        if (tCtx) tCtx.drawImage(combinedCanvas, 0, 0);
        return temp.toDataURL('image/png');
    }
    return shadowCanvas ? (shadowCanvas as any).toDataURL?.('image/png') || null : null;
};

export const drawWindParticles = (
    ctx: CanvasRenderingContext2D,
    particles: any[],
    zoom: number
) => {
    ctx.lineCap = 'round';
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        const alpha = Math.min(0.4, p.life / 50) * 0.6;
        ctx.strokeStyle = `rgba(129, 140, 248, ${alpha})`;
        ctx.lineWidth = 1.5 / zoom;

        ctx.beginPath();
        ctx.moveTo(p.x - p.vx * 2, p.y - p.vy * 2);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
    }
};
