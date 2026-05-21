import type { Bounds, Site, SiteContext } from '../types';
import { project } from '../utils/math';

export const drawSiteBoundary = (
    ctx: CanvasRenderingContext2D,
    site: Site | undefined,
    bounds: Bounds | null,
    width: number,
    height: number,
    zoom: number,
    is3D: boolean = false
) => {
    if (!site || !bounds) return;

    const projectPoint = (p: { lat: number, lng: number }) => project(p.lat, p.lng, bounds, width, height);
    const extrudedPoints = site.points.map(projectPoint);

    if (is3D) {
        const extrusion = 5 / zoom; // Visual tilt
        ctx.beginPath();
        ctx.moveTo(extrudedPoints[0].x, extrudedPoints[0].y);
        extrudedPoints.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
        ctx.closePath();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
        ctx.fill();

        // Draw Walls
        ctx.beginPath();
        extrudedPoints.forEach((p, i) => {
            const next = extrudedPoints[(i + 1) % extrudedPoints.length];
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(next.x, next.y);
            ctx.lineTo(next.x, next.y - extrusion);
            ctx.lineTo(p.x, p.y - extrusion);
            ctx.closePath();
        });
        ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.fill();

        // Draw Top
        ctx.beginPath();
        ctx.moveTo(extrudedPoints[0].x, extrudedPoints[0].y - extrusion);
        extrudedPoints.slice(1).forEach(p => ctx.lineTo(p.x, p.y - extrusion));
        ctx.closePath();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5 / zoom;
        ctx.setLineDash([5, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
    } else {
        ctx.beginPath();
        ctx.moveTo(extrudedPoints[0].x, extrudedPoints[0].y);
        extrudedPoints.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
        ctx.closePath();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5 / zoom;
        ctx.setLineDash([5, 5]);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
    }
};

export const drawWalkability = (
    ctx: CanvasRenderingContext2D,
    walkabilityPolygon: { lat: number, lng: number }[] | null | undefined,
    bounds: Bounds | null,
    width: number,
    height: number,
    zoom: number
) => {
    if (!walkabilityPolygon || walkabilityPolygon.length < 3 || !bounds) return;

    ctx.beginPath();
    const start = project(walkabilityPolygon[0].lat, walkabilityPolygon[0].lng, bounds, width, height);
    ctx.moveTo(start.x, start.y);
    walkabilityPolygon.slice(1).forEach(p => {
        const cp = project(p.lat, p.lng, bounds, width, height);
        ctx.lineTo(cp.x, cp.y);
    });
    ctx.closePath();

    ctx.fillStyle = 'rgba(34, 197, 94, 0.15)';
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 2 / zoom;
    ctx.fill();
    ctx.stroke();
};

export const drawWalkabilityRadius = (
    ctx: CanvasRenderingContext2D,
    site: Site | undefined,
    bounds: Bounds | null,
    width: number,
    height: number,
    zoom: number
) => {
    if (!site?.center || !bounds) return;

    const center = project(site.center.lat, site.center.lng, bounds, width, height);

    // Ideal 400m radius as a reference guide
    const metersPerDegreeLat = 111320;
    const pixelsPerDegreeLat = height / (bounds.maxLat - bounds.minLat);
    const radiusInPixels = (400 / metersPerDegreeLat) * pixelsPerDegreeLat;

    ctx.beginPath();
    ctx.arc(center.x, center.y, radiusInPixels, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1 / zoom;
    ctx.setLineDash([15, 10]);
    ctx.stroke();
    ctx.setLineDash([]);
};

export const drawPOIs = (
    ctx: CanvasRenderingContext2D,
    context: SiteContext | null,
    highlightedPoiName: string | null | undefined,
    bounds: Bounds | null,
    width: number,
    height: number,
    zoom: number,
    highlightCategory?: string | null // Added param
) => {
    if (!context?.pois || !bounds) return;

    context.pois.forEach(poi => {
        const p = project(poi.coords.lat, poi.coords.lng, bounds, width, height);
        ctx.beginPath();
        const isHighlighted = (highlightedPoiName === poi.name) || (highlightCategory && poi.type === highlightCategory);

        // Dynamic sizing for highlighted items
        const radius = isHighlighted ? (4 / zoom) : (2 / zoom);
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);

        ctx.fillStyle = isHighlighted ? '#ffffff' : (poi.type === 'leisure' ? '#4ade80' : poi.type === 'amenity' ? '#f472b6' : '#94a3b8');

        if (isHighlighted) {
            ctx.shadowColor = '#fff'; ctx.shadowBlur = 8; ctx.fill(); ctx.shadowBlur = 0;
            // Add a ring for emphasis
            ctx.strokeStyle = '#000';
            ctx.lineWidth = 0.5 / zoom;
            ctx.stroke();
        } else {
            // Dim others if something is highlighted
            ctx.globalAlpha = (highlightedPoiName || highlightCategory) ? 0.3 : 1.0;
            ctx.fill();
            ctx.globalAlpha = 1.0;
        }
    });
};

export const drawGrain = (
    ctx: CanvasRenderingContext2D,
    grainAnalysis: { angle: number, origin: { x: number, y: number } } | null | undefined,
    site: Site | undefined,
    bounds: Bounds | null,
    width: number,
    height: number
) => {
    if (!grainAnalysis || !site || !bounds) return;

    ctx.save();
    ctx.beginPath();
    const start = project(site.points[0].lat, site.points[0].lng, bounds, width, height);
    ctx.moveTo(start.x, start.y);
    site.points.slice(1).forEach(p => {
        const cp = project(p.lat, p.lng, bounds, width, height);
        ctx.lineTo(cp.x, cp.y);
    });
    ctx.closePath();
    ctx.clip();

    const center = project(site.center.lat, site.center.lng, bounds, width, height);
    ctx.translate(center.x, center.y);
    ctx.rotate((grainAnalysis.angle * Math.PI) / 180);
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);

    const range = Math.max(width, height) * 1.5;
    for (let i = -range; i < range; i += 12) {
        ctx.beginPath();
        ctx.moveTo(i, -range);
        ctx.lineTo(i, range);
        ctx.stroke();
    }
    ctx.restore();
};

export const drawContextFootprints = (
    ctx: CanvasRenderingContext2D,
    context: SiteContext | null,
    bounds: Bounds | null,
    width: number,
    height: number,
    zoom: number,
    highlightedPoiName: string | null | undefined,
    morphologySettings: { show: boolean, mode: string, year: number | null },
    is3D: boolean = false
) => {
    if (!context?.footprints || !bounds) return;

    // Canvas bounds for culling (with small buffer)
    const margin = 50 / zoom;

    context.footprints.forEach(fp => {
        if (!fp.points || fp.points.length < 3) return;

        // Perform Spatial Culling
        const lats = fp.points.map(p => p.lat);
        const lngs = fp.points.map(p => p.lng);
        const fpMinLat = Math.min(...lats);
        const fpMaxLat = Math.max(...lats);
        const fpMinLng = Math.min(...lngs);
        const fpMaxLng = Math.max(...lngs);

        if (fpMaxLat < bounds.minLat - margin || fpMinLat > bounds.maxLat + margin ||
            fpMaxLng < bounds.minLng - margin || fpMinLng > bounds.maxLng + margin) {
            return;
        }

        let year = 0;
        const fpData = fp as any;
        if (fpData.year_built) {
            const match = String(fpData.year_built).match(/(\d{4})/);
            if (match) year = parseInt(match[0]);
        }

        if (morphologySettings.show && morphologySettings.mode === 'age' && morphologySettings.year && year > morphologySettings.year) {
            return;
        }

        const isSelected = highlightedPoiName && (fp.name === highlightedPoiName);
        let fillColor = '#222';
        let strokeColor = '#333';

        if (morphologySettings.show) {
            if (morphologySettings.mode === 'type') {
                const type = (fpData.type || 'yes').toLowerCase();
                const use = (fpData.use || '').toLowerCase();
                if (type.includes('residential') || type.includes('apartment') || type.includes('house')) fillColor = '#fbbf24';
                else if (type.includes('commercial') || type.includes('retail') || type.includes('shop') || use.includes('shop') || type.includes('restaurant') || type.includes('cafe')) fillColor = '#f87171';
                else if (type.includes('office')) fillColor = '#60a5fa';
                else if (type.includes('industrial') || type.includes('warehouse')) fillColor = '#a855f7';
                else if (type.includes('school') || type.includes('university') || type.includes('education')) fillColor = '#34d399';
                else if (type.includes('healthcare') || type.includes('hospital') || type.includes('clinic')) fillColor = '#ec4899';
                else if (type.includes('leisure') || type.includes('gym')) fillColor = '#4ade80';
                else if (type.includes('civic') || type.includes('public')) fillColor = '#94a3b8';
                strokeColor = 'rgba(255,255,255,0.1)';
            } else if (morphologySettings.mode === 'age') {
                if (year === 0) fillColor = '#444';
                else if (year < 1900) fillColor = '#78350f';
                else if (year < 1940) fillColor = '#b45309';
                else if (year < 1980) fillColor = '#71717a';
                else fillColor = '#3b82f6';
                strokeColor = 'rgba(255,255,255,0.05)';
            } else if (morphologySettings.mode === 'typology') {
                const type = (fpData.type || '').toLowerCase();
                if (type.includes('triple') && type.includes('decker')) fillColor = '#f43f5e';
                else if (type.includes('duplex')) fillColor = '#fb923c';
                else if (type.includes('townhouse')) fillColor = '#2dd4bf';
                else if (type.includes('apartment')) fillColor = '#818cf8';
                else if (type.includes('residential')) fillColor = '#fbbf24';
                else fillColor = '#9ca3af';
                strokeColor = 'rgba(255,255,255,0.1)';
            } else if (morphologySettings.mode === 'lot') {
                const typo = (fpData.typology || 'Interior');
                if (typo === 'Corner') fillColor = '#c084fc';
                else if (typo === 'Through') fillColor = '#f472b6';
                else if (typo === 'Island') fillColor = '#3b82f6';
                else if (typo === 'Standard') fillColor = '#94a3b8';
                else fillColor = '#818cf8';
                strokeColor = 'rgba(255,255,255,0.1)';
            }
        }

        if (isSelected) {
            fillColor = morphologySettings.show ? fillColor : 'rgba(16, 185, 129, 0.4)';
            strokeColor = '#10b981';
        }

        const heightMeters = fpData.height || 10;
        const extrusion = is3D ? (heightMeters * 0.5) / zoom : 0; // Scaled extrusion

        const points = fp.points.map(p => project(p.lat, p.lng, bounds, width, height));

        if (is3D && extrusion > 0) {
            // Draw Walls
            ctx.beginPath();
            points.forEach((p, i) => {
                const next = points[(i + 1) % points.length];
                ctx.moveTo(p.x, p.y);
                ctx.lineTo(next.x, next.y);
                ctx.lineTo(next.x, next.y - extrusion);
                ctx.lineTo(p.x, p.y - extrusion);
                ctx.closePath();
            });
            ctx.fillStyle = isSelected ? 'rgba(16, 185, 129, 0.5)' : 'rgba(50, 50, 55, 1)';
            ctx.fill();

            // Draw Roof
            ctx.beginPath();
            ctx.moveTo(points[0].x, points[0].y - extrusion);
            points.slice(1).forEach(p => ctx.lineTo(p.x, p.y - extrusion));
            ctx.closePath();
            ctx.fillStyle = isSelected ? '#10b981' : '#2a2a2e';
            ctx.fill();
            ctx.strokeStyle = isSelected ? '#34d399' : 'rgba(255,255,255,0.1)';
            ctx.lineWidth = 0.5 / zoom;
            ctx.stroke();
        } else {
            ctx.beginPath();
            ctx.moveTo(points[0].x, points[0].y);
            points.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
            ctx.closePath();
            ctx.fillStyle = fillColor;
            ctx.fill();
            ctx.strokeStyle = strokeColor;
            ctx.lineWidth = 1 / zoom;
            ctx.stroke();
        }
    });
};
