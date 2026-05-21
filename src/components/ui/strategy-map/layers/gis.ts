import type { Bounds, Site } from '../types';
import { project } from '../utils/math'; // Needs wrapper or ctx

// Helper for drawing paths since we don't have the context-bound helper here
// We can either pass it or redefine it.
const drawPath = (ctx: CanvasRenderingContext2D, points: { lat: number, lng: number }[], bounds: Bounds, width: number, height: number) => {
    if (points.length < 2) return;
    ctx.beginPath();
    const start = project(points[0].lat, points[0].lng, bounds, width, height);
    ctx.moveTo(start.x, start.y);
    for (let i = 1; i < points.length; i++) {
        const p = project(points[i].lat, points[i].lng, bounds, width, height);
        ctx.lineTo(p.x, p.y);
    }
};

export const drawGISLayers = (
    ctx: CanvasRenderingContext2D,
    activeGISLayer: string | null,
    gisLayers: any,
    bounds: Bounds | null,
    width: number,
    height: number,
    zoom: number,
    site: Site | undefined
) => {
    if (!activeGISLayer || !gisLayers || !bounds) return;

    console.log(`[gis.ts] Drawing Layer: ${activeGISLayer}`, {
        hasUhi: !!gisLayers.uhi,
        hasWind: !!gisLayers.wind_micro,
        hasInfra: !!gisLayers.infrastructure,
        hasCultural: !!gisLayers.cultural
    });

    // 1. Urban Heat Island (UHI)
    if (activeGISLayer === 'uhi' && gisLayers.uhi) {
        const { grid, bounds: uhiBounds } = gisLayers.uhi;
        const rows = grid.length;
        const cols = grid[0].length;
        const dLat = (uhiBounds.max_lat - uhiBounds.min_lat) / rows;
        const dLng = (uhiBounds.max_lng - uhiBounds.min_lng) / cols;

        ctx.save();
        ctx.globalAlpha = 0.6;
        ctx.filter = 'blur(4px)'; // Add blending/smoothing effect
        for (let i = 0; i < rows; i++) {
            for (let j = 0; j < cols; j++) {
                const cellLat = uhiBounds.min_lat + i * dLat;
                const cellLng = uhiBounds.min_lng + j * dLng;
                const p1 = project(cellLat, cellLng, bounds, width, height);
                const p2 = project(cellLat + dLat, cellLng + dLng, bounds, width, height);

                const temp = grid[i][j];
                let color = '#ffcc00';

                // Adaptive Visualization based on Backend Legend
                if (gisLayers.uhi.legend && gisLayers.uhi.legend.length >= 3) {
                    const l = gisLayers.uhi.legend;
                    // Midpoints define the transitions
                    const coolLimit = (l[0].temp + l[1].temp) / 2;
                    const hotLimit = (l[1].temp + l[2].temp) / 2;

                    if (temp < coolLimit) color = l[0].color;
                    else if (temp > hotLimit) color = l[2].color;
                    else color = l[1].color;
                }
                // Fallback for legacy data
                else {
                    if (temp < 25) color = '#00ffcc';
                    else if (temp > 32) color = '#ff3300';
                }

                ctx.fillStyle = color;
                ctx.fillRect(p1.x, p2.y, p2.x - p1.x, p1.y - p2.y);
            }
        }
        ctx.filter = 'none';
        ctx.restore();
    }

    // 2. Wind Microclimate (Vectors)
    if (activeGISLayer === 'wind_micro' && gisLayers.wind_micro) {
        const { vectors } = gisLayers.wind_micro;
        ctx.save();
        const time = Date.now() / 50;

        vectors.forEach((v: any) => {
            const p = project(v.lat, v.lng, bounds, width, height);
            const angle = (v.direction - 90) * Math.PI / 180;
            const len = (v.speed * 4) / zoom;

            ctx.strokeStyle = '#00d4ff';
            ctx.lineWidth = 2 / zoom;

            // Animate dash
            ctx.setLineDash([5, 5]);
            ctx.lineDashOffset = -time * (v.speed / 5);

            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x + Math.cos(angle) * len, p.y + Math.sin(angle) * len);
            ctx.stroke();

            // Arrowhead
            ctx.setLineDash([]);
            ctx.beginPath();
            const headX = p.x + Math.cos(angle) * len;
            const headY = p.y + Math.sin(angle) * len;
            ctx.arc(headX, headY, 1.5 / zoom, 0, Math.PI * 2);
            ctx.fillStyle = 'white';
            ctx.fill();
        });
        ctx.restore();
    }

    // 3. Subsurface
    if (activeGISLayer === 'subsurface' && gisLayers.subsurface) {
        const risk = gisLayers.subsurface.liquefaction_risk;
        const color = risk === 'High' ? 'rgba(239, 68, 68, 0.4)' : (risk === 'Moderate' ? 'rgba(234, 179, 8, 0.4)' : 'rgba(34, 197, 94, 0.4)');
        const stroke = risk === 'High' ? '#ef4444' : (risk === 'Moderate' ? '#eab308' : '#22c55e');

        if (site && site.points.length > 2) {
            ctx.save();
            drawPath(ctx, site.points, bounds, width, height);
            ctx.fillStyle = color;
            ctx.fill();

            // Hatch
            ctx.save();
            ctx.clip();
            ctx.strokeStyle = stroke;
            ctx.lineWidth = 1;
            ctx.globalAlpha = 0.3;
            const spacing = 10;
            for (let i = 0; i < width + height; i += spacing) {
                ctx.beginPath();
                ctx.moveTo(i, 0);
                ctx.lineTo(0, i);
                ctx.stroke();
            }
            ctx.restore();

            ctx.strokeStyle = stroke;
            ctx.lineWidth = 3 / zoom;
            ctx.setLineDash([8, 4]);
            ctx.stroke();

            // Label
            const center = project(site.center.lat, site.center.lng, bounds, width, height);
            ctx.fillStyle = '#fff';
            ctx.font = `bold ${14 / zoom}px Inter`;
            ctx.textAlign = 'center';
            ctx.fillText(`${risk.toUpperCase()} RISK`, center.x, center.y);
            ctx.font = `${10 / zoom}px Inter`;
            ctx.fillText("LIQUEFACTION ZONE", center.x, center.y + 15 / zoom);

            ctx.restore();
        }
    }

    // 4. Infrastructure (Utilities)
    if (activeGISLayer === 'infrastructure' && gisLayers.infrastructure) {
        ctx.save();
        gisLayers.infrastructure.forEach((infra: any) => {
            let color = '#3b82f6'; // Water (Blue)
            if (infra.type === 'sewer') color = '#10b981'; // Sewer (Green)
            if (infra.type === 'data') color = '#06b6d4'; // Data (Cyan)

            ctx.strokeStyle = color;
            ctx.lineWidth = Math.max(1, (infra.diameter * 10) / zoom);
            ctx.globalAlpha = 0.8;

            drawPath(ctx, infra.points, bounds, width, height);
            ctx.stroke();

            // Add subtle glow or dashed line for data
            if (infra.type === 'data') {
                ctx.strokeStyle = '#fff';
                ctx.lineWidth = 0.5 / zoom;
                ctx.setLineDash([2, 5]);
                drawPath(ctx, infra.points, bounds, width, height);
                ctx.stroke();
                ctx.setLineDash([]);
            }
        });
        ctx.restore();
    }

    // 5. Cultural Pulse (H3 Diversity/Density)
    if (activeGISLayer === 'cultural' && gisLayers.cultural) {
        const { buckets } = gisLayers.cultural;
        ctx.save();
        buckets.forEach((b: any) => {
            if (!b.boundary || b.boundary.length === 0) return;

            const intensity = Math.min(b.hotspot_score / 10, 1);
            ctx.fillStyle = `rgba(168, 85, 247, ${0.1 + intensity * 0.7})`;

            ctx.beginPath();
            b.boundary.forEach((v: any, i: number) => {
                const p = project(v.lat, v.lng, bounds, width, height);
                if (i === 0) ctx.moveTo(p.x, p.y);
                else ctx.lineTo(p.x, p.y);
            });
            ctx.closePath();
            ctx.fill();

            // Optional stroke for clarity
            ctx.strokeStyle = `rgba(255, 255, 255, ${0.05 + intensity * 0.1})`;
            ctx.lineWidth = 1 / zoom;
            ctx.stroke();
        });
        ctx.restore();
    }
};
