import type { Bounds, Site, SiteContext, Point } from '../types';
import { project, getConversionFactor } from '../utils/math';

export const drawOverlay = (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    zoom: number,
    offset: Point,
    bounds: Bounds,
    site: Site | undefined,
    context: SiteContext | null,
    showDimensions: boolean,
    displayUnit: string,
    customShapes: any[],
    selectedShapeIndex: number,
    hoveredShapeIndex: number,
    draftShape: any,
    highlightedPoiName: string | null | undefined,
    hoveredRoad: any,
    hoveredFacility: any,
    mousePos: Point | null,
    hideLabels: boolean = false,
    mapLabelLanguage: string = ''
) => {
    const dpr = window.devicePixelRatio || 1;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textBaseline = 'middle';

    const toScrCoords = (wx: number, wy: number) => ({
        x: (wx - width / 2) * zoom + width / 2 + offset.x,
        y: (wy - height / 2) * zoom + height / 2 + offset.y
    });

    // 1. Footprint Labels (hidden when mobility overlays active)
    if (context?.footprints && !hideLabels) {
        ctx.font = '500 8px "Inter", sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.4)';
        ctx.textAlign = 'center';
        context.footprints.forEach(fp => {
            const fpAny = fp as any;
            // Use translated name if available, fall back to original
            const displayName = mapLabelLanguage && fpAny.names?.[mapLabelLanguage]
                ? fpAny.names[mapLabelLanguage]
                : fp.name;

            if (displayName && fp.points && fp.points.length > 0) {
                let sLat = 0, sLng = 0;
                fp.points.forEach(p => { sLat += p.lat; sLng += p.lng; });
                const wp = project(sLat / fp.points.length, sLng / fp.points.length, bounds, width, height);
                const s = toScrCoords(wp.x, wp.y);
                ctx.fillText(displayName.toUpperCase(), s.x, s.y);
            }
        });
    }

    const EARTH_R = 6371e3;
    const factorConv = getConversionFactor(displayUnit);

    // 2. Site Dimensions
    if (showDimensions && site) {
        ctx.font = '500 8px "Courier New", monospace';
        ctx.fillStyle = '#aaa';
        ctx.textAlign = 'center';
        let scx = 0, scy = 0;
        site.points.forEach(p => { const proj = project(p.lat, p.lng, bounds, width, height); scx += proj.x; scy += proj.y; });
        scx /= site.points.length; scy /= site.points.length;

        site.points.forEach((p1, i) => {
            const p2 = site.points[(i + 1) % site.points.length];
            const d = EARTH_R * 2 * Math.atan2(Math.sqrt(Math.sin((p2.lat - p1.lat) * Math.PI / 360) ** 2 + Math.cos(p1.lat * Math.PI / 180) * Math.cos(p2.lat * Math.PI / 180) * Math.sin((p2.lng - p1.lng) * Math.PI / 360) ** 2), Math.sqrt(1 - (Math.sin((p2.lat - p1.lat) * Math.PI / 360) ** 2 + Math.cos(p1.lat * Math.PI / 180) * Math.cos(p2.lat * Math.PI / 180) * Math.sin((p2.lng - p1.lng) * Math.PI / 360) ** 2)));
            const proj1 = project(p1.lat, p1.lng, bounds, width, height), proj2 = project(p2.lat, p2.lng, bounds, width, height);
            const midW = { x: (proj1.x + proj2.x) / 2, y: (proj1.y + proj2.y) / 2 };
            const vecW = { x: midW.x - scx, y: midW.y - scy };
            const lenW = Math.sqrt(vecW.x ** 2 + vecW.y ** 2);
            const finalW = { x: midW.x + (vecW.x / lenW) * (12 / zoom), y: midW.y + (vecW.y / lenW) * (12 / zoom) };
            const s = toScrCoords(finalW.x, finalW.y);
            ctx.fillText(`${Math.round(d * factorConv)}${displayUnit} `, s.x, s.y);
        });
    }

    // 3. Draft/Shape Dimensions
    if (showDimensions) {
        ctx.font = '8px "Courier New", monospace';
        ctx.fillStyle = '#eee';
        ctx.textAlign = 'left';

        customShapes?.forEach((shape, idx) => {
            const isActive = selectedShapeIndex === idx || hoveredShapeIndex === idx;
            if (shape.geo && isActive) {
                const cp = project(shape.geo.lat, shape.geo.lng, bounds, width, height);
                const s = toScrCoords(cp.x, cp.y);
                let label = `${Math.round(shape.geo.width * factorConv)}${displayUnit} x ${Math.round(shape.geo.height * factorConv)}${displayUnit} `;
                if (shape.isSuggestion) label += " (Suggested)";
                ctx.fillText(label, s.x, s.y - 12);
            }
        });

        if (draftShape) {
            const { start, curr } = draftShape;
            const midLat = (start.lat + curr.lat) / 2;
            const wM = Math.abs(curr.lng - start.lng) * 111320 * Math.cos(midLat * Math.PI / 180);
            const hM = Math.abs(curr.lat - start.lat) * 111320;
            const topLat = Math.max(start.lat, curr.lat), leftLng = Math.min(start.lng, curr.lng);
            const wp = project(topLat, leftLng, bounds, width, height);
            const s = toScrCoords(wp.x, wp.y);
            ctx.fillText(`${Math.round(wM * factorConv)}${displayUnit} x ${Math.round(hM * factorConv)}${displayUnit} `, s.x, s.y - 8);
        }
    }

    // 4. POI Labels (hidden when mobility overlays active)
    if (context?.pois && !hideLabels) {
        ctx.font = '500 8px "Inter", sans-serif';
        ctx.textAlign = 'left';
        context.pois.forEach(poi => {
            if (highlightedPoiName === poi.name) {
                const poiAny = poi as any;
                const displayName = mapLabelLanguage && poiAny.names?.[mapLabelLanguage]
                    ? poiAny.names[mapLabelLanguage]
                    : poi.name;

                const wp = project(poi.coords.lat, poi.coords.lng, bounds, width, height);
                const s = toScrCoords(wp.x, wp.y);
                ctx.fillStyle = '#fff'; ctx.fillText(displayName, s.x + 8, s.y);
            }
        });
    }

    // 5. Scale Bar
    const barWPx = 100;
    const midLatS = (bounds.minLat + bounds.maxLat) / 2;
    const mX = (bounds.maxLng - bounds.minLng) * 111320 * Math.cos(midLatS * Math.PI / 180);
    const mppV = mX / (width * zoom);
    const barU = barWPx * mppV * factorConv;
    let dU = 100;
    if (barU < 50) dU = 20; else if (barU < 100) dU = 50; else if (barU < 200) dU = 100; else if (barU < 500) dU = 200; else if (barU < 1000) dU = 500; else dU = 1000;
    const dPx = (dU / factorConv) / mppV;
    const pdd = 16, sxPass = width - dPx - pdd, syPass = height - pdd;
    ctx.beginPath(); ctx.moveTo(sxPass, syPass); ctx.lineTo(sxPass + dPx, syPass); ctx.moveTo(sxPass, syPass - 4); ctx.lineTo(sxPass, syPass + 4); ctx.moveTo(sxPass + dPx, syPass - 4); ctx.lineTo(sxPass + dPx, syPass + 4);
    ctx.strokeStyle = '#666'; ctx.lineWidth = 1; ctx.stroke();
    ctx.font = '8px "Courier New", monospace'; ctx.fillStyle = '#888'; ctx.textAlign = 'center';
    ctx.fillText(`${dU}${displayUnit} `, sxPass + dPx / 2, syPass - 6);

    // 6. Tooltips
    if (hoveredRoad && mousePos) {
        const text = `${hoveredRoad.name} `;
        const stats = `PCU: ${hoveredRoad.pcu} `;
        ctx.font = '600 11px Inter, sans-serif';
        const tm1 = ctx.measureText(text);
        ctx.font = '400 9px Inter, sans-serif';
        const tm2 = ctx.measureText(stats);
        const w = Math.max(tm1.width, tm2.width) + 16;
        const h = 34;
        const tx = mousePos.x + 12, ty = mousePos.y - 40;
        ctx.fillStyle = 'rgba(9, 9, 11, 0.95)'; ctx.strokeStyle = 'rgba(6, 182, 212, 0.5)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect(tx, ty, w, h, 6); ctx.fill(); ctx.stroke();
        ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillStyle = '#fff'; ctx.font = '600 11px Inter, sans-serif';
        ctx.fillText(text, tx + 8, ty + 6);
        ctx.fillStyle = '#22d3ee'; ctx.font = '400 9px Inter, sans-serif';
        ctx.fillText(stats, tx + 8, ty + 20);
    }

    if (hoveredFacility && hoveredFacility.name && mousePos) {
        const text = hoveredFacility.name;
        ctx.font = '9px Inter, sans-serif';
        const tm = ctx.measureText(text), pd = 4, h = 16, w = tm.width + pd * 2;
        const tx = mousePos.x + 10, ty = mousePos.y - 25;
        ctx.fillStyle = 'rgba(16, 185, 129, 0.9)'; ctx.strokeStyle = 'rgba(255,255,255,0.2)';
        ctx.beginPath(); ctx.roundRect(tx, ty, w, h, 4); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.fillText(text, tx + pd, ty + (h / 2) - 4);
    }

    ctx.restore();
};

/** Renders a compact legend for active mobility overlays */
export const drawMobilityLegend = (
    ctx: CanvasRenderingContext2D,
    _width: number,
    height: number,
    overlays: { pedestrianInfra: boolean; cyclingInfra: boolean; activityHotspots: boolean; pedestrianFlow: boolean; cyclingFlow: boolean; gatewayFlows: boolean }
) => {
    const items: { color: string; label: string }[] = [];
    if (overlays.pedestrianInfra) items.push({ color: '#4ade80', label: 'PEDESTRIAN QUALITY' });
    if (overlays.cyclingInfra) items.push({ color: '#06b6d4', label: 'CYCLING INFRA' });
    if (overlays.activityHotspots) items.push({ color: '#fbbf24', label: 'ACTIVITY HOTSPOTS' });
    if (overlays.pedestrianFlow) items.push({ color: '#f97316', label: 'MOVEMENT FLOW' });
    if (overlays.cyclingFlow) items.push({ color: '#06b6d4', label: 'CYCLING FLOW' });
    if (overlays.gatewayFlows) items.push({ color: '#a855f7', label: 'GATEWAYS' });
    if (items.length === 0) return;

    const dpr = window.devicePixelRatio || 1;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const padding = 8;
    const rowHeight = 14;
    const boxW = 120;
    const boxH = padding * 2 + items.length * rowHeight;
    const x = 16;
    const y = height - boxH - 40;

    // Background
    ctx.fillStyle = 'rgba(9, 9, 11, 0.85)';
    ctx.beginPath();
    ctx.roundRect(x, y, boxW, boxH, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Items
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '600 7px "Inter", sans-serif';

    items.forEach((item, i) => {
        const iy = y + padding + i * rowHeight + rowHeight / 2;
        // Color swatch
        ctx.fillStyle = item.color;
        ctx.beginPath();
        ctx.arc(x + padding + 4, iy, 3, 0, Math.PI * 2);
        ctx.fill();
        // Label
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.fillText(item.label, x + padding + 12, iy);
    });

    ctx.restore();
};
