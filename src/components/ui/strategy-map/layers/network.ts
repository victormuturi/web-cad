import type { Bounds, RoadFeature, SiteContext } from '../types';
import { project } from '../utils/math';
import * as h3 from 'h3-js';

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

export const drawNetworkLayers = (
    ctx: CanvasRenderingContext2D,
    roads: RoadFeature[],
    viewMode: 'site' | 'context' | 'network' | 'site-3d',
    zoom: number,
    highlightedRoadIds: string[] | undefined,
    hoveredRoad: { id: string } | null,
    bounds: Bounds | null,
    width: number,
    height: number
) => {
    if (!bounds) return;

    // 1. Noise/Major Roads (Glow) - MOVED to drawNoiseMap

    // 2. Roads
    roads.forEach(road => {
        drawPath(ctx, road.points, bounds, width, height);

        let strokeStyle = '#222';
        let lineWidth = 1;
        let shadowBlur = 0;
        let lineDash: number[] = [];
        let alpha = 0.8;

        const isMajor = road.category === 'Highway' || road.category === 'Arterial';
        const isPlanned = road.category === 'Planned';
        const isHovered = hoveredRoad?.id === road.id;
        const isHighlighted = highlightedRoadIds?.includes(road.id) || isHovered;

        if (viewMode === 'network') {
            const centrality = road.centrality || 0;
            if (centrality > 0.6) {
                strokeStyle = `hsl(${10 + (1 - centrality) * 20}, 90 %, 60 %)`;
                lineWidth = 3 / zoom;
            } else if (centrality > 0.2) {
                strokeStyle = `hsl(${160 + centrality * 40}, 80 %, 60 %)`;
                lineWidth = 2 / zoom;
            } else {
                strokeStyle = '#1e3a8a';
                lineWidth = 1 / zoom;
                alpha = 0.5;
            }

            if (isHovered) {
                shadowBlur = 10;
                lineWidth *= 1.5;
                strokeStyle = '#fff';
            }
        } else {
            if (isHighlighted) {
                strokeStyle = isHovered ? '#06b6d4' : '#22d3ee';
                lineWidth = isHovered ? 4 / zoom : 1.5;
                shadowBlur = isHovered ? 15 : 10;
            } else {
                strokeStyle = isPlanned ? '#6366f1' : (isMajor ? '#444' : '#222');
                lineWidth = isMajor ? 2 : 1;
                if (isPlanned) lineDash = [4, 2];
            }
        }

        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth = lineWidth;
        ctx.shadowColor = strokeStyle;
        ctx.shadowBlur = shadowBlur;
        ctx.setLineDash(lineDash);
        ctx.globalAlpha = alpha;

        ctx.stroke();
    });
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1.0;
    ctx.setLineDash([]);
};

export const drawNoiseMap = (
    ctx: CanvasRenderingContext2D,
    showNoiseMap: boolean,
    roads: RoadFeature[],
    bounds: Bounds | null,
    width: number,
    height: number
) => {
    if (!showNoiseMap || !bounds) return;

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Draw broad noise corridors
    roads.forEach(road => {
        if (road.category === 'Highway' || road.category === 'Arterial' || (road.estimated_capacity || 0) > 1500) {
            drawPath(ctx, road.points, bounds, width, height);
            const isHighway = road.category === 'Highway';

            // Outer fade
            ctx.strokeStyle = '#f97316';
            ctx.lineWidth = isHighway ? 40 : 20;
            ctx.globalAlpha = 0.05;
            ctx.stroke();

            // Inner core
            ctx.lineWidth = isHighway ? 20 : 10;
            ctx.globalAlpha = 0.1;
            ctx.stroke();
        }
    });
    ctx.restore();
};

export const drawH3Grid = (
    ctx: CanvasRenderingContext2D,
    showH3Grid: boolean,
    context: SiteContext | null,
    bounds: Bounds | null,
    width: number,
    height: number,
    zoom: number
) => {
    if (!showH3Grid || !bounds) return;

    // Heatmap Mode
    if (context?.h3_buckets && context.h3_buckets.length > 0) {
        ctx.save();
        context.h3_buckets.forEach(bucket => {
            const intensity = Math.min(bucket.count / 15, 1);
            const color = `rgba(34, 211, 238, ${0.1 + intensity * 0.5})`;

            ctx.beginPath();
            bucket.boundary.forEach((p, i) => {
                const pp = project(p.lat, p.lng, bounds, width, height);
                if (i === 0) ctx.moveTo(pp.x, pp.y);
                else ctx.lineTo(pp.x, pp.y);
            });
            ctx.closePath();

            ctx.fillStyle = color;
            ctx.fill();

            ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
            ctx.lineWidth = 0.5 / zoom;
            ctx.stroke();
        });
        ctx.restore();
        return;
    }

    // Procedural Grid
    const res = zoom > 5 ? 10 : 9;
    const poly = [
        [bounds.maxLat, bounds.minLng],
        [bounds.maxLat, bounds.maxLng],
        [bounds.minLat, bounds.maxLng],
        [bounds.minLat, bounds.minLng],
        [bounds.maxLat, bounds.minLng]
    ];

    try {
        const cells = h3.polygonToCells(poly, res);
        ctx.save();
        ctx.strokeStyle = 'rgba(0, 255, 255, 0.1)';
        ctx.lineWidth = 1 / zoom;

        cells.forEach(cell => {
            const boundary = h3.cellToBoundary(cell);
            ctx.beginPath();
            boundary.forEach(([lat, lng], i) => {
                const p = project(lat, lng, bounds, width, height);
                if (i === 0) ctx.moveTo(p.x, p.y);
                else ctx.lineTo(p.x, p.y);
            });
            ctx.closePath();

            if (context?.h3_index === cell) {
                ctx.fillStyle = 'rgba(0, 255, 255, 0.2)';
                ctx.fill();
            }
            ctx.stroke();
        });
        ctx.restore();
    } catch (e) {
        // console.warn("H3 Grid Draw Error:", e);
    }
};
