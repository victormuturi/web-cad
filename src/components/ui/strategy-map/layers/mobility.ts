/**
 * Mobility Overlay Layers
 * 
 * Renders 4 distinct visualization types on the Strategy MiniMap:
 * 1. Desire Lines — curved arcs between OD pairs (orange, thickness = volume)
 * 2. Flow Corridors — path segments with intensity-based opacity (orange/cyan)
 * 3. Hotspot Sonar Pulses — concentric rings at activity clusters (amber)
 * 4. Gateway Arrows — directional wedges at area entry/exit points (purple)
 */

import { project } from '../utils/math';
import type { MobilityData, MobilityOverlays } from '../../../../store/analysisStore';

type Bounds = { minLat: number; maxLat: number; minLng: number; maxLng: number };

export function drawMobilityOverlays(
    ctx: CanvasRenderingContext2D,
    mobilityData: MobilityData | null,
    overlays: MobilityOverlays,
    bounds: Bounds,
    width: number,
    height: number,
    zoom: number
) {
    if (!mobilityData) return;

    // Draw in order: infrastructure → corridors → hotspots → desire lines → gateways
    // (back to front, so most important overlays render on top)

    if (overlays.pedestrianInfra) {
        drawPedestrianInfra(ctx, mobilityData, bounds, width, height, zoom);
    }
    if (overlays.cyclingInfra) {
        drawCyclingInfra(ctx, mobilityData, bounds, width, height, zoom);
    }
    if (overlays.pedestrianFlow) {
        drawFlowCorridors(ctx, mobilityData.flow?.corridors || [], bounds, width, height, zoom, '#f97316');
    }
    if (overlays.cyclingFlow) {
        drawFlowCorridors(ctx, mobilityData.infrastructure?.cycling?.segments?.map(s => ({
            id: s.id, intensity: s.infra_type === 'dedicated' ? 0.8 : 0.4, points: s.points
        })) || [], bounds, width, height, zoom, '#06b6d4');
    }
    if (overlays.activityHotspots) {
        drawHotspotSonar(ctx, mobilityData, bounds, width, height, zoom);
    }
    if (overlays.pedestrianFlow) {
        drawDesireLines(ctx, mobilityData, bounds, width, height, zoom);
    }
    if (overlays.gatewayFlows) {
        drawGatewayArrows(ctx, mobilityData, bounds, width, height, zoom);
    }
}

// ── 1. Pedestrian Infrastructure Quality ──────────────────────────

function drawPedestrianInfra(
    ctx: CanvasRenderingContext2D,
    data: MobilityData,
    bounds: Bounds, w: number, h: number, zoom: number
) {
    const segments = data.infrastructure?.pedestrian?.segments;
    if (!segments?.length) return;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const seg of segments) {
        if (seg.points.length < 2) continue;

        const q = seg.quality / 100; // 0–1
        // Green (good) → Yellow (mid) → Red (bad)
        const r = Math.round(255 * (1 - q));
        const g = Math.round(255 * q);
        ctx.strokeStyle = `rgba(${r}, ${g}, 80, 0.5)`;
        ctx.lineWidth = Math.max(1.5, 3 * q) / zoom;

        ctx.beginPath();
        for (let i = 0; i < seg.points.length; i++) {
            const p = project(seg.points[i].lat, seg.points[i].lng, bounds, w, h);
            if (!p) continue;
            i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
    }

    // Draw crossings as small dots
    const crossings = data.infrastructure?.pedestrian?.crossings;
    if (crossings?.length) {
        for (const c of crossings) {
            const p = project(c.lat, c.lng, bounds, w, h);
            if (!p) continue;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 2 / zoom, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(250, 204, 21, 0.6)';
            ctx.fill();
        }
    }
}

// ── 2. Cycling Infrastructure ─────────────────────────────────────

function drawCyclingInfra(
    ctx: CanvasRenderingContext2D,
    data: MobilityData,
    bounds: Bounds, w: number, h: number, zoom: number
) {
    const segments = data.infrastructure?.cycling?.segments;
    if (!segments?.length) return;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const colors: Record<string, string> = {
        'dedicated': 'rgba(6, 182, 212, 0.7)',  // cyan
        'shared': 'rgba(6, 182, 212, 0.3)',
        'mixed_traffic': 'rgba(6, 182, 212, 0.1)'
    };

    for (const seg of segments) {
        if (seg.points.length < 2) continue;
        ctx.strokeStyle = colors[seg.infra_type] || colors['mixed_traffic'];
        ctx.lineWidth = (seg.infra_type === 'dedicated' ? 3 : 1.5) / zoom;

        ctx.beginPath();
        for (let i = 0; i < seg.points.length; i++) {
            const p = project(seg.points[i].lat, seg.points[i].lng, bounds, w, h);
            if (!p) continue;
            i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
    }

    // Draw bike parking as small squares
    const parking = data.infrastructure?.cycling?.parking;
    if (parking?.length) {
        for (const pk of parking) {
            const p = project(pk.lat, pk.lng, bounds, w, h);
            if (!p) continue;
            const s = 2.5 / zoom;
            ctx.fillStyle = 'rgba(6, 182, 212, 0.7)';
            ctx.fillRect(p.x - s, p.y - s, s * 2, s * 2);
        }
    }
}

// ── 3. Flow Corridors (Pedestrian or Cycling) ─────────────────────

function drawFlowCorridors(
    ctx: CanvasRenderingContext2D,
    corridors: { id: string; intensity: number; points: { lat: number; lng: number }[] }[],
    bounds: Bounds, w: number, h: number, zoom: number,
    baseColor: string
) {
    if (!corridors.length) return;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Parse base color for alpha modulation
    const isOrange = baseColor === '#f97316';
    const r = isOrange ? 249 : 6;
    const g = isOrange ? 115 : 182;
    const b = isOrange ? 22 : 212;

    for (const corridor of corridors) {
        if (corridor.points.length < 2) continue;
        const alpha = 0.1 + corridor.intensity * 0.7;
        const lineW = (1 + corridor.intensity * 4) / zoom;

        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;
        ctx.lineWidth = lineW;

        ctx.beginPath();
        for (let i = 0; i < corridor.points.length; i++) {
            const p = project(corridor.points[i].lat, corridor.points[i].lng, bounds, w, h);
            if (!p) continue;
            i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
    }
}

// ── 4. Desire Lines (Curved arcs between OD pairs) ───────────────

function drawDesireLines(
    ctx: CanvasRenderingContext2D,
    data: MobilityData,
    bounds: Bounds, w: number, h: number, zoom: number
) {
    const lines = data.flow?.desire_lines;
    if (!lines?.length) return;

    ctx.lineCap = 'round';

    for (const dl of lines) {
        const from = project(dl.origin.lat, dl.origin.lng, bounds, w, h);
        const to = project(dl.destination.lat, dl.destination.lng, bounds, w, h);
        if (!from || !to) continue;

        // Curved arc: control point perpendicular to midpoint
        const mx = (from.x + to.x) / 2;
        const my = (from.y + to.y) / 2;
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        // Perpendicular offset proportional to distance, always curve upward
        const curveMag = dist * 0.3;
        const nx = -dy / dist * curveMag;
        const ny = dx / dist * curveMag;
        const cx = mx + nx;
        const cy = my + ny;

        const alpha = 0.15 + dl.volume * 0.6;
        const lineW = (1 + dl.volume * 3) / zoom;

        // Glow effect
        ctx.shadowColor = `rgba(249, 115, 22, ${alpha * 0.5})`;
        ctx.shadowBlur = 4 / zoom;

        ctx.strokeStyle = `rgba(249, 115, 22, ${alpha})`;
        ctx.lineWidth = lineW;

        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.quadraticCurveTo(cx, cy, to.x, to.y);
        ctx.stroke();

        // Origin dot
        ctx.beginPath();
        ctx.arc(from.x, from.y, 2.5 / zoom, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(249, 115, 22, ${alpha + 0.2})`;
        ctx.fill();

        // Destination dot
        ctx.beginPath();
        ctx.arc(to.x, to.y, 2 / zoom, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(251, 191, 36, ${alpha + 0.2})`;
        ctx.fill();
    }

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
}

// ── 5. Hotspot Sonar Pulses ──────────────────────────────────────

function drawHotspotSonar(
    ctx: CanvasRenderingContext2D,
    data: MobilityData,
    bounds: Bounds, w: number, h: number, zoom: number
) {
    const hotspots = data.activity?.hotspots?.hotspots;
    if (!hotspots?.length) return;

    for (const hs of hotspots) {
        const p = project(hs.centroid.lat, hs.centroid.lng, bounds, w, h);
        if (!p) continue;

        // 3 concentric rings, fading outward
        const maxR = Math.max(8, hs.radius_m * 0.15) / zoom;
        for (let ring = 0; ring < 3; ring++) {
            const r = maxR * ((ring + 1) / 3);
            const alpha = (0.4 - ring * 0.12) * hs.intensity;
            ctx.beginPath();
            ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(251, 191, 36, ${alpha})`;
            ctx.lineWidth = 1.5 / zoom;
            ctx.stroke();
        }

        // Center dot
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2 / zoom, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(251, 191, 36, ${0.3 + hs.intensity * 0.5})`;
        ctx.fill();

        // Label (only for high-intensity)
        if (hs.intensity > 0.3 && zoom > 0.8) {
            const label = hs.sample_names?.[0] || `${hs.poi_count} POIs`;
            ctx.font = `${Math.max(7, 9 / zoom)}px 'Inter', sans-serif`;
            ctx.fillStyle = `rgba(251, 191, 36, ${0.5 + hs.intensity * 0.3})`;
            ctx.textAlign = 'center';
            ctx.fillText(label, p.x, p.y - maxR - 4 / zoom);
        }
    }
}

// ── 6. Gateway Arrows ────────────────────────────────────────────

function drawGatewayArrows(
    ctx: CanvasRenderingContext2D,
    data: MobilityData,
    bounds: Bounds, w: number, h: number, zoom: number
) {
    const gateways = data.gateways?.gateways;
    if (!gateways?.length) return;

    for (const gw of gateways) {
        const p = project(gw.coords.lat, gw.coords.lng, bounds, w, h);
        if (!p) continue;

        const size = (gw.is_primary ? 10 : 6) / zoom;
        const alpha = 0.3 + gw.flow_volume * 0.5;
        const bearing = gw.bearing * Math.PI / 180;

        // Arrow pointing inward (toward center)
        const inBearing = bearing + Math.PI; // reverse direction

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(inBearing);

        // Arrow body
        ctx.beginPath();
        ctx.moveTo(0, -size);
        ctx.lineTo(size * 0.4, size * 0.3);
        ctx.lineTo(-size * 0.4, size * 0.3);
        ctx.closePath();
        ctx.fillStyle = `rgba(168, 85, 247, ${alpha})`;
        ctx.fill();

        // Outer glow ring for primary gateways
        if (gw.is_primary) {
            ctx.beginPath();
            ctx.arc(0, 0, size * 1.2, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(168, 85, 247, ${alpha * 0.3})`;
            ctx.lineWidth = 1 / zoom;
            ctx.stroke();
        }

        ctx.restore();

        // Label
        if (zoom > 0.6) {
            const labelY = gw.bearing > 90 && gw.bearing < 270 ? p.y - size - 4 / zoom : p.y + size + 10 / zoom;
            ctx.font = `bold ${Math.max(7, 8 / zoom)}px 'Inter', sans-serif`;
            ctx.fillStyle = `rgba(168, 85, 247, ${alpha})`;
            ctx.textAlign = 'center';
            ctx.fillText(gw.name || gw.direction, p.x, labelY);
        }
    }
}
