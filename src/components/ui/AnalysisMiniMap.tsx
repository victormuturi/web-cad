import React, { useEffect, useRef, useMemo } from 'react';
import type { RoadFeature, Site, SiteContext } from '../../store/analysisStore';

interface AnalysisMiniMapProps {
    site: Site | undefined;
    context: SiteContext | null;
    roads: RoadFeature[];
    width?: number; // Optional
    height?: number; // Optional
    highlightCategory?: string | null;
    highlightedRoadIds?: string[];
    grainAnalysis?: { angle: number, origin: { x: number, y: number } } | null;
    showDimensions?: boolean;
    drawMode?: 'select' | 'square' | 'polyline' | 'slice' | 'circle' | 'triangle';
    customShapes?: any[];
    onShapeAdd?: (shape: any) => void;
    onShapeUpdate?: (index: number, newShape: any) => void;
    initialView?: 'site' | 'context';
    viewMode?: 'site' | 'context';
    highlightedPoiName?: string | null;
    selectedIndex?: number;
    onShapeSelect?: (index: number) => void;
    interactive?: boolean;
}

export function AnalysisMiniMap({ site, context, roads, width: propWidth, height: propHeight, highlightCategory, highlightedRoadIds, highlightedPoiName, grainAnalysis, showDimensions = false, drawMode = 'select', customShapes = [], onShapeAdd, onShapeUpdate, onShapeSelect, selectedIndex, initialView = 'site', viewMode = 'site', interactive = true }: AnalysisMiniMapProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [dimensions, setDimensions] = React.useState({ width: propWidth || 0, height: propHeight || 0 });

    // Interaction State
    const [zoom, setZoom] = React.useState(1);
    const [offset, setOffset] = React.useState({ x: 0, y: 0 });
    const [isDrawing, setIsDrawing] = React.useState(false);
    const [interactionState, setInteractionState] = React.useState<{
        type: 'move' | 'resize' | 'edit-poly' | 'rotate',
        shapeIndex: number,
        handle?: string, // 'top', 'bottom', 'left', 'right', 'tl', 'br', 'v:0', 'v:1'
        startProps?: any
    } | null>(null);

    // Draft States
    const [draftShape, setDraftShape] = React.useState<{ start: { x: number, y: number, lat: number, lng: number }, curr: { x: number, y: number, lat: number, lng: number } } | null>(null);
    const [draftPolyline, setDraftPolyline] = React.useState<{ x: number, y: number }[]>([]); // For polylines

    const lastMousePos = useRef<{ x: number, y: number } | null>(null);
    const [mousePos, setMousePos] = React.useState<{ x: number, y: number } | null>(null);
    const [cursorStyle, setCursorStyle] = React.useState('default');
    const [hoveredShapeIndex, setHoveredShapeIndex] = React.useState(-1);
    const [internalSelectedIndex, setInternalSelectedIndex] = React.useState(-1);
    const selectedShapeIndex = selectedIndex !== undefined ? selectedIndex : internalSelectedIndex;

    const handleSelect = (index: number) => {
        if (selectedIndex === undefined) {
            setInternalSelectedIndex(index);
        }
        onShapeSelect?.(index);
    };

    useEffect(() => {
        if (propWidth && propHeight) {
            setDimensions({ width: propWidth, height: propHeight });
            return;
        }

        if (!containerRef.current) return;

        const observer = new ResizeObserver(entries => {
            if (!entries || entries.length === 0) return;
            const { width, height } = entries[0].contentRect;
            setDimensions({ width, height });
        });

        observer.observe(containerRef.current);
        return () => observer.disconnect();
    }, [propWidth, propHeight]);

    // Non-Passive Wheel Listener for Zoom
    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        const onWheel = (e: WheelEvent) => {
            if (!interactive) return;
            if (drawMode !== 'select') return;
            e.preventDefault();
            const scale = e.deltaY > 0 ? 0.9 : 1.1;
            setZoom(z => Math.max(0.1, Math.min(200, z * scale)));
        };
        el.addEventListener('wheel', onWheel, { passive: false });
        return () => el.removeEventListener('wheel', onWheel);
    }, [drawMode]);

    const { width, height } = dimensions;

    // Coordinate Helper: Screen -> Canvas Local (Projected)
    const toLocalCoords = (clientX: number, clientY: number) => {
        if (!canvasRef.current) return { x: 0, y: 0 };
        const rect = canvasRef.current.getBoundingClientRect();
        const startX = clientX - rect.left;
        const startY = clientY - rect.top;

        // 1. Undo Translate (+Width/2)
        let x = startX - width / 2;
        let y = startY - height / 2;

        // 2. Undo Zoom (Center of Viewport is offset)
        // P_scr = (P_local * zoom) + (width/2 + offset) if offset was simple?
        // Logic: translate(w/2+off.x, h/2+off.y) -> scale(zoom) -> translate(-w/2, -h/2) -> P_loc
        // Reverse: P_loc = T1^-1 * S^-1 * T2^-1 * P_scr
        // T2^-1: (scrX - (w/2 + offX))

        x = x - offset.x;
        y = y - offset.y;

        x = x / zoom;
        y = y / zoom;

        // T1^-1: (x + w/2)
        x = x + width / 2;
        y = y + height / 2;

        return { x, y };
    };




    const handleMouseDown = (e: React.MouseEvent) => {
        if (!interactive) return;
        if (drawMode === 'square' || drawMode === 'slice' || drawMode === 'circle' || drawMode === 'triangle') {
            setIsDrawing(true);
            const { x, y } = toLocalCoords(e.clientX, e.clientY);
            const { lat, lng } = unproject(x, y);
            setDraftShape({ start: { x, y, lat, lng }, curr: { x, y, lat, lng } });
            return;
        }

        if (drawMode === 'polyline') {
            const { x, y } = toLocalCoords(e.clientX, e.clientY);

            // Allow closing by clicking near start
            if (draftPolyline.length > 2) {
                const start = draftPolyline[0];
                const dist = Math.sqrt(Math.pow(x - start.x, 2) + Math.pow(y - start.y, 2));
                if (dist < 15 / zoom) {
                    const geoPoints = draftPolyline.map(p => unproject(p.x, p.y));
                    onShapeAdd?.({ type: 'polyline', points: draftPolyline, geoPoints });
                    setDraftPolyline([]);
                    return;
                }
            }

            setDraftPolyline(prev => [...prev, { x, y }]);
            return;
        }


        if (customShapes && customShapes.length > 0) {
            const { x: mx, y: my } = toLocalCoords(e.clientX, e.clientY);
            const buffer = 8 / zoom;

            // Iterate shapes
            for (let i = customShapes.length - 1; i >= 0; i--) {
                const s = customShapes[i];

                if (s.type === 'square' || s.type === 'circle' || s.type === 'triangle') {
                    // Re-project if geo exists (Handles Resize)
                    let x = s.x;
                    let y = s.y;
                    let w = s.w;
                    let h = s.h;

                    if (s.geo) {
                        const center = project(s.geo.lat, s.geo.lng);
                        // Approximate width/height in pixels based on current scale
                        if (!bounds) continue;
                        const midLat = (bounds.minLat + bounds.maxLat) / 2;
                        const metersPerDegreeLng = 111320 * Math.cos(midLat * Math.PI / 180);
                        const metersPerDegreeLat = 111320;

                        const totalMapWidthMeters = (bounds.maxLng - bounds.minLng) * metersPerDegreeLng;
                        const totalMapHeightMeters = (bounds.maxLat - bounds.minLat) * metersPerDegreeLat;

                        const mppX = width / totalMapWidthMeters; // pixels per meter
                        const mppY = height / totalMapHeightMeters;

                        const pxW = s.geo.width * mppX;
                        const pxH = s.geo.height * mppY;

                        w = pxW;
                        h = pxH;
                        x = center.x - w / 2;
                        y = center.y - h / 2;

                        // Update local shape for interaction start
                        // This is creating a derived object for local use,
                        // effectively "hydrating" it with current projection
                    }
                    const rotation = s.rotation || 0;

                    // Rotate Mouse Point around Center of Shape to simplify checks
                    const cx = x + w / 2;
                    const cy = y + h / 2;
                    const rad = -rotation * Math.PI / 180; // Unrotate
                    const rmx = cx + (mx - cx) * Math.cos(rad) - (my - cy) * Math.sin(rad);
                    const rmy = cy + (mx - cx) * Math.sin(rad) + (my - cy) * Math.cos(rad);

                    // Rotation Handle (Top Center Lollipop)
                    const hx = cx;
                    const hy = y - 20 / zoom;

                    // Rotate mouse around center to check against unrotated handle? 
                    // No, handle rotates with shape.
                    // Actually, if we use unrotated logic for checks, we must "unrotate" the mouse.
                    // The 'rmx, rmy' calculated above are in unrotated space relative to the shape center.
                    // BUT the handle is at (cx, y-20) in unrotated space.

                    const distRot = Math.sqrt(Math.pow(rmx - hx, 2) + Math.pow(rmy - hy, 2));
                    if (distRot < 8 / zoom) {
                        setInteractionState({ type: 'rotate', shapeIndex: i, startProps: { ...s, x, y, w, h } });
                        lastMousePos.current = { x: e.clientX, y: e.clientY };
                        e.stopPropagation();
                        return;
                    }

                    // Check Corners & Edges (Standard)
                    const hitLeft = Math.abs(rmx - x) < buffer && rmy > y && rmy < y + h;
                    const hitRight = Math.abs(rmx - (x + w)) < buffer && rmy > y && rmy < y + h;
                    const hitTop = Math.abs(rmy - y) < buffer && rmx > x && rmx < x + w;
                    const hitBottom = Math.abs(rmy - (y + h)) < buffer && rmx > x && rmx < x + w;

                    const hitCornerTL = Math.abs(rmx - x) < buffer && Math.abs(rmy - y) < buffer;
                    const hitCornerTR = Math.abs(rmx - (x + w)) < buffer && Math.abs(rmy - y) < buffer;
                    const hitCornerBR = Math.abs(rmx - (x + w)) < buffer && Math.abs(rmy - (y + h)) < buffer;
                    const hitCornerBL = Math.abs(rmx - x) < buffer && Math.abs(rmy - (y + h)) < buffer;

                    const hitBody = rmx > x && rmx < x + w && rmy > y && rmy < y + h;

                    if (hitLeft || hitRight || hitTop || hitBottom || hitCornerTL || hitCornerTR || hitCornerBR || hitCornerBL) {
                        let handle = '';
                        if (hitLeft) handle = 'left';
                        if (hitRight) handle = 'right';
                        if (hitTop) handle = 'top';
                        if (hitBottom) handle = 'bottom';
                        if (hitCornerTL) handle = 'tl';
                        if (hitCornerTR) handle = 'tr';
                        if (hitCornerBR) handle = 'br';
                        if (hitCornerBL) handle = 'bl';

                        setInteractionState({ type: 'resize', shapeIndex: i, handle: handle || 'right', startProps: { ...s, x, y, w, h } });
                        lastMousePos.current = { x: e.clientX, y: e.clientY };
                        e.stopPropagation();
                        return;
                    }

                    if (hitBody) {
                        setInteractionState({ type: 'move', shapeIndex: i, startProps: { ...s, x, y, w, h } });
                        handleSelect(i); // Select on click/move
                        lastMousePos.current = { x: e.clientX, y: e.clientY };
                        e.stopPropagation();
                        return;
                    }
                } else if (s.type === 'polyline') {
                    // Check Vertices (Re-project)
                    let points = s.points;
                    if (s.geoPoints) {
                        points = s.geoPoints.map((gp: any) => project(gp.lat, gp.lng));
                    }
                    if (!points) continue;

                    // Re-use points for hit test
                    for (let v = 0; v < points.length; v++) {
                        const p = points[v];
                        const dist = Math.sqrt(Math.pow(mx - p.x, 2) + Math.pow(my - p.y, 2));
                        if (dist < buffer) {
                            // We need to pass the re-projected points so interaction starts correctly
                            setInteractionState({ type: 'edit-poly', shapeIndex: i, handle: `v:${v} `, startProps: { ...s, points } });
                            lastMousePos.current = { x: e.clientX, y: e.clientY };
                            e.stopPropagation();
                            return;
                        }
                    }

                    // Check Body (AABB)
                    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
                    points.forEach((p: any) => {
                        minX = Math.min(minX, p.x);
                        minY = Math.min(minY, p.y);
                        maxX = Math.max(maxX, p.x);
                        maxY = Math.max(maxY, p.y);
                    });

                    const cx = (minX + maxX) / 2;
                    const topY = minY;
                    const hx = cx;
                    const hy = topY - 20 / zoom;
                    const handleDist = Math.sqrt(Math.pow(mx - hx, 2) + Math.pow(my - hy, 2));

                    if (handleDist < 8 / zoom) {
                        setInteractionState({ type: 'rotate', shapeIndex: i, startProps: { ...s, points } });
                        lastMousePos.current = { x: e.clientX, y: e.clientY };
                        e.stopPropagation();
                        return;
                    }

                    if (mx >= minX && mx <= maxX && my >= minY && my <= maxY) {
                        setInteractionState({ type: 'move', shapeIndex: i, startProps: { ...s, points } });
                        handleSelect(i); // Select on click/move
                        lastMousePos.current = { x: e.clientX, y: e.clientY };
                        e.stopPropagation();
                        return;
                    }
                }
            }
        }

        // Normal Pan
        setInteractionState({ type: 'move', shapeIndex: -1 });
        handleSelect(-1); // Deselect on background click
        lastMousePos.current = { x: e.clientX, y: e.clientY };
    }



    const handleMouseMove = (e: React.MouseEvent) => {
        if (!interactive) return;
        setMousePos({ x: e.clientX, y: e.clientY });
        if (!bounds) return;

        if ((drawMode === 'square' || drawMode === 'slice' || drawMode === 'circle' || drawMode === 'triangle') && draftShape) {
            const { x, y } = toLocalCoords(e.clientX, e.clientY);
            const { lat, lng } = unproject(x, y);
            setDraftShape({ ...draftShape, curr: { x, y, lat, lng } });
            return;
        }

        // Active Interaction
        if (interactionState && interactionState.shapeIndex !== -1 && lastMousePos.current && onShapeUpdate && customShapes) {
            const shape = customShapes[interactionState.shapeIndex];
            // dx/dy in screen pixels
            const dxScreen = e.clientX - lastMousePos.current.x;
            const dyScreen = e.clientY - lastMousePos.current.y;

            // Convert to local units
            const dxLocal = dxScreen / zoom;
            const dyLocal = dyScreen / zoom;

            // --- HYDRATE SHAPE PIXELS FROM GEO ---
            // We must re-project the current Geo state to current View Pixels before applying delta.
            // This fixes "drift" or "jumps" if the user has zoomed/panned since creation.
            let currentX = shape.x;
            let currentY = shape.y;
            let currentW = shape.w;
            let currentH = shape.h;
            let currentPoints = shape.points;

            if ((shape.type === 'square' || shape.type === 'circle' || shape.type === 'triangle') && shape.geo) {
                const center = project(shape.geo.lat, shape.geo.lng);
                const midLat = (bounds.minLat + bounds.maxLat) / 2;
                const metersPerDegreeLng = 111320 * Math.cos(midLat * Math.PI / 180);
                const metersPerDegreeLat = 111320;
                const totalMapWidthMeters = (bounds.maxLng - bounds.minLng) * metersPerDegreeLng;
                const totalMapHeightMeters = (bounds.maxLat - bounds.minLat) * metersPerDegreeLat;
                const mppX = width / totalMapWidthMeters;
                const mppY = height / totalMapHeightMeters;

                currentW = shape.geo.width * mppX;
                currentH = shape.geo.height * mppY;
                currentX = center.x - currentW / 2;
                currentY = center.y - currentH / 2;
            } else if (shape.type === 'polyline' && shape.geoPoints) {
                currentPoints = shape.geoPoints.map((gp: any) => project(gp.lat, gp.lng));
            }

            if (shape.type === 'square' || shape.type === 'slice' || shape.type === 'circle' || shape.type === 'triangle') {
                if (interactionState.type === 'move') {
                    if (shape.type === 'square' || shape.type === 'slice' || shape.type === 'circle' || shape.type === 'triangle') {
                        const newX = currentX + dxLocal;
                        const newY = currentY + dyLocal;
                        const { lat, lng } = unproject(newX + currentW / 2, newY + currentH / 2);
                        const newGeo = shape.geo ? { ...shape.geo, lat, lng } : undefined;
                        onShapeUpdate(interactionState.shapeIndex, { ...shape, x: newX, y: newY, w: currentW, h: currentH, geo: newGeo });
                    }
                } else if (interactionState.type === 'rotate') {
                    if (shape.type === 'square' || shape.type === 'slice' || shape.type === 'circle' || shape.type === 'triangle') {
                        const cx = currentX + (currentW || 20) / 2;
                        const cy = currentY + (currentH || 20) / 2;
                        const { x: mx, y: my } = toLocalCoords(e.clientX, e.clientY);
                        const { x: px, y: py } = toLocalCoords(lastMousePos.current.x, lastMousePos.current.y);
                        const angleNow = Math.atan2(my - cy, mx - cx);
                        const anglePrev = Math.atan2(py - cy, px - cx);
                        const dDe = (angleNow - anglePrev) * (180 / Math.PI);
                        onShapeUpdate(interactionState.shapeIndex, { ...shape, rotation: (shape.rotation || 0) + dDe, x: currentX, y: currentY, w: currentW, h: currentH });
                    }
                } else if (interactionState.type === 'resize' && (shape.type === 'square' || shape.type === 'slice' || shape.type === 'circle' || shape.type === 'triangle')) {


                    // ROTATION-AWARE DELTA CALCULATION
                    const rad = -(shape.rotation || 0) * Math.PI / 180; // Negative because we unrotate strictly
                    // Or simpler: We want delta in LOCAL aligned space.
                    // Vector dM (Screen) = (dxLocal, dyLocal) already scaled by zoom.
                    // dM_local = Rotate(dM, -rotation).
                    const cos = Math.cos(rad);
                    const sin = Math.sin(rad);

                    const dLocalX = dxLocal * cos - dyLocal * sin;
                    const dLocalY = dxLocal * sin + dyLocal * cos;

                    let x = currentX;
                    let y = currentY;
                    let w = currentW;
                    let h = currentH;
                    const hdl = interactionState.handle;

                    // Apply Resize to W/H based on Handle in Local Axis
                    if (hdl === 'left') {
                        // Moving Left Handle by dLocalX
                        // Width changes by -dLocalX
                        // Center shifts by dLocalX/2 relative to old center (locally)
                        const deltaW = -dLocalX;
                        w += deltaW;

                        // Shift Center in World Space
                        // NewLocalCenter = OldLocalCenter + (dLocalX/2, 0)
                        // DeltaWorld = Rotate((dLocalX/2, 0), rotation)
                        const worldRad = (shape.rotation || 0) * Math.PI / 180;
                        const wCos = Math.cos(worldRad);
                        const wSin = Math.sin(worldRad);

                        const dcx = (dLocalX / 2) * wCos;
                        const dcy = (dLocalX / 2) * wSin;

                        // Calculate new XY from new Center and new W/H
                        const newCx = (x + currentW / 2) + dcx;
                        const newCy = (y + currentH / 2) + dcy;

                        x = newCx - w / 2;
                        y = newCy - h / 2;

                    } else if (hdl === 'right') {
                        const deltaW = dLocalX;
                        w += deltaW;
                        const worldRad = (shape.rotation || 0) * Math.PI / 180;
                        const dcx = (dLocalX / 2) * Math.cos(worldRad);
                        const dcy = (dLocalX / 2) * Math.sin(worldRad);
                        const newCx = (x + currentW / 2) + dcx;
                        const newCy = (y + currentH / 2) + dcy;
                        x = newCx - w / 2;
                        y = newCy - h / 2;

                    } else if (hdl === 'top') {
                        const deltaH = -dLocalY;
                        h += deltaH;
                        // Shift center by (0, dLocalY/2) locally
                        const worldRad = (shape.rotation || 0) * Math.PI / 180;
                        // Rotate (0, dLocalY/2) -> (-sin * dY/2, cos * dY/2)
                        const dcx = -(dLocalY / 2) * Math.sin(worldRad);
                        const dcy = (dLocalY / 2) * Math.cos(worldRad);
                        const newCx = (x + currentW / 2) + dcx;
                        const newCy = (y + currentH / 2) + dcy;
                        x = newCx - w / 2;
                        y = newCy - h / 2;

                    } else if (hdl === 'bottom') {
                        const deltaH = dLocalY;
                        h += deltaH;
                        const worldRad = (shape.rotation || 0) * Math.PI / 180;
                        const dcx = -(dLocalY / 2) * Math.sin(worldRad);
                        const dcy = (dLocalY / 2) * Math.cos(worldRad);
                        const newCx = (x + currentW / 2) + dcx;
                        const newCy = (y + currentH / 2) + dcy;
                        x = newCx - w / 2;
                        y = newCy - h / 2;
                    }

                    if (w < 2) w = 2;
                    if (h < 2) h = 2;

                    // Re-calculate Geo
                    const finalCx = x + w / 2;
                    const finalCy = y + h / 2;
                    const { lat, lng } = unproject(finalCx, finalCy);

                    const midLat = (bounds.minLat + bounds.maxLat) / 2;
                    const projectionScaleX = ((bounds.maxLng - bounds.minLng) / width) * 111320 * Math.cos(midLat * Math.PI / 180);
                    const projectionScaleY = ((bounds.maxLat - bounds.minLat) / height) * 111320;

                    const newGeo = shape.geo ? {
                        lat, lng,
                        width: w * projectionScaleX,
                        height: h * projectionScaleY
                    } : undefined;

                    onShapeUpdate(interactionState.shapeIndex, { ...shape, x, y, w, h, geo: newGeo });
                }
            } else if (shape.type === 'polyline' && currentPoints) {
                if (interactionState.type === 'move') {
                    const newPoints = currentPoints.map((p: any) => ({ x: p.x + dxLocal, y: p.y + dyLocal }));
                    const newGeoPoints = newPoints.map((p: any) => unproject(p.x, p.y));
                    onShapeUpdate(interactionState.shapeIndex, { ...shape, points: newPoints, geoPoints: newGeoPoints });

                } else if (interactionState.type === 'rotate') {
                    // Rotate points around center
                    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
                    currentPoints.forEach((p: any) => {
                        minX = Math.min(minX, p.x);
                        minY = Math.min(minY, p.y);
                        maxX = Math.max(maxX, p.x);
                        maxY = Math.max(maxY, p.y);
                    });
                    const cx = (minX + maxX) / 2;
                    const cy = (minY + maxY) / 2;

                    const { x: mx, y: my } = toLocalCoords(e.clientX, e.clientY);
                    const { x: px, y: py } = toLocalCoords(lastMousePos.current.x, lastMousePos.current.y);
                    const angleNow = Math.atan2(my - cy, mx - cx);
                    const anglePrev = Math.atan2(py - cy, px - cx);
                    const dRad = angleNow - anglePrev;

                    const cos = Math.cos(dRad);
                    const sin = Math.sin(dRad);

                    const newPoints = currentPoints.map((p: any) => {
                        const dx = p.x - cx;
                        const dy = p.y - cy;
                        return {
                            x: cx + dx * cos - dy * sin,
                            y: cy + dx * sin + dy * cos
                        };
                    });

                    const newGeoPoints = newPoints.map((p: any) => unproject(p.x, p.y));
                    onShapeUpdate(interactionState.shapeIndex, { ...shape, points: newPoints, geoPoints: newGeoPoints });

                } else if (interactionState.type === 'edit-poly') {
                    const vIdx = parseInt(interactionState.handle?.split(':')[1] || '0');
                    const newPoints = [...currentPoints];
                    if (newPoints[vIdx]) {
                        newPoints[vIdx] = { x: newPoints[vIdx].x + dxLocal, y: newPoints[vIdx].y + dyLocal };
                        const newGeoPoints = newPoints.map((p: any) => unproject(p.x, p.y));
                        onShapeUpdate(interactionState.shapeIndex, { ...shape, points: newPoints, geoPoints: newGeoPoints });
                    }
                }
            }
            lastMousePos.current = { x: e.clientX, y: e.clientY };
        } else if (interactionState?.type === 'move' && interactionState.shapeIndex === -1 && lastMousePos.current) {
            const dx = e.clientX - lastMousePos.current.x;
            const dy = e.clientY - lastMousePos.current.y;
            setOffset(prev => ({ x: prev.x + dx, y: prev.y + dy }));
            lastMousePos.current = { x: e.clientX, y: e.clientY };
        }

        // Hover Detection (Cursor)
        if (!interactionState && drawMode === 'select' && customShapes) {
            const { x: mx, y: my } = toLocalCoords(e.clientX, e.clientY);
            const buffer = 8 / zoom;
            let hoverCursor = 'default';
            let hoveredIndex = -1;

            for (let i = customShapes.length - 1; i >= 0; i--) {
                const s = customShapes[i];
                if (s.type === 'square' || s.type === 'slice' || s.type === 'circle' || s.type === 'triangle') {
                    const { x, y, w, h, rotation = 0 } = s;

                    const cx = x + w / 2;
                    const cy = y + h / 2;
                    const rad = -rotation * Math.PI / 180;
                    const rmx = cx + (mx - cx) * Math.cos(rad) - (my - cy) * Math.sin(rad);
                    const rmy = cy + (mx - cx) * Math.sin(rad) + (my - cy) * Math.cos(rad);

                    // Rotation Handle
                    const hx = cx;
                    const hy = y - 20 / zoom;
                    const handleDist = Math.sqrt(Math.pow(rmx - hx, 2) + Math.pow(rmy - hy, 2));

                    if (handleDist < 8 / zoom) {
                        hoverCursor = 'grab';
                        hoveredIndex = i;
                        break;
                    }

                    // Check edges
                    const onLeft = Math.abs(rmx - x) < buffer && rmy > y && rmy < y + h;
                    const onRight = Math.abs(rmx - (x + w)) < buffer && rmy > y && rmy < y + h;
                    const onTop = Math.abs(rmy - y) < buffer && rmx > x && rmx < x + w;
                    const onBottom = Math.abs(rmy - (y + h)) < buffer && rmx > x && rmx < x + w;

                    if (onLeft || onRight) hoverCursor = 'ew-resize';
                    else if (onTop || onBottom) hoverCursor = 'ns-resize';
                    else if (rmx > x && rmx < x + w && rmy > y && rmy < y + h) hoverCursor = 'move';

                    if (hoverCursor !== 'default') {
                        hoveredIndex = i;
                        break;
                    }
                } else if (s.type === 'polyline' && s.points) {
                    // Calculate AABB for Rotation Handle
                    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
                    s.points.forEach((p: any) => {
                        minX = Math.min(minX, p.x);
                        minY = Math.min(minY, p.y);
                        maxX = Math.max(maxX, p.x);
                        maxY = Math.max(maxY, p.y);
                    });

                    const cx = (minX + maxX) / 2;
                    const topY = minY; // Rotation handle above top

                    // Check Rotation Handle
                    // Note: Polyline usually doesn't store 'rotation' prop efficiently unless we rotate points.
                    // But we can check if user wants to rotate the GROUP of points.
                    const hx = cx;
                    const hy = topY - 20 / zoom;
                    const handleDist = Math.sqrt(Math.pow(mx - hx, 2) + Math.pow(my - hy, 2));

                    if (handleDist < 8 / zoom) {
                        hoverCursor = 'grab';
                        hoveredIndex = i;
                        break;
                    }

                    // Vertices
                    for (const p of s.points) {
                        const dist = Math.sqrt(Math.pow(mx - p.x, 2) + Math.pow(my - p.y, 2));
                        if (dist < buffer) {
                            hoverCursor = 'pointer'; // vertex
                            hoveredIndex = i;
                            break;
                        }
                    }
                    if (hoverCursor !== 'default') break;

                    // Body (AABB Check first, then maybe raycast? For now AABB is fine)
                    if (mx >= minX && mx <= maxX && my >= minY && my <= maxY) {
                        hoverCursor = 'move';
                        hoveredIndex = i;
                        break;
                    }
                }
            }
            setCursorStyle(hoverCursor);
            setHoveredShapeIndex(hoveredIndex);
        } else if (!interactionState) {
            setCursorStyle('default');
            setHoveredShapeIndex(-1);
        }

        // Pan Logic
        // This block was moved into the handleMouseMove function above.
    };


    const handleMouseUp = () => {
        if (isDrawing && draftShape && onShapeAdd && (drawMode === 'square' || drawMode === 'slice' || drawMode === 'circle' || drawMode === 'triangle')) {
            const { start, curr } = draftShape;

            // Calculate pixel bounds (active view)
            const x = Math.min(start.x, curr.x);
            const y = Math.min(start.y, curr.y);
            const w = Math.abs(curr.x - start.x);
            const h = Math.abs(curr.y - start.y);

            // Calculate Geo Bounds
            const minLat = Math.min(start.lat, curr.lat);
            const maxLat = Math.max(start.lat, curr.lat);
            const minLng = Math.min(start.lng, curr.lng);
            const maxLng = Math.max(start.lng, curr.lng);

            // Center Lat/Lng
            const centerLat = (minLat + maxLat) / 2;
            const centerLng = (minLng + maxLng) / 2;

            // Dimensions in Meters
            // Width = deltaLng at centerLat
            const widthMeters = (maxLng - minLng) * 111320 * Math.cos(centerLat * Math.PI / 180);
            const heightMeters = (maxLat - minLat) * 111320;

            if (w > 5 && h > 5) {
                onShapeAdd({
                    type: drawMode,
                    x, y, w, h,
                    geo: { lat: centerLat, lng: centerLng, width: widthMeters, height: heightMeters },
                    rotation: 0
                });
            }
            setDraftShape(null);
        }

        // Always reset interaction state on mouse up
        setInteractionState(null);
        lastMousePos.current = null;
    };

    // Double click to finish polyline
    const handleDoubleClick = () => {
        if (drawMode === 'polyline' && draftPolyline.length > 1) {
            const geoPoints = draftPolyline.map(p => unproject(p.x, p.y));
            onShapeAdd?.({ type: 'polyline', points: draftPolyline, geoPoints });
            setDraftPolyline([]);
        }
    };

    const handleMouseLeave = () => {
        setIsDrawing(false);
        setDraftShape(null);
        setInteractionState(null);
        lastMousePos.current = null;
        setDraftPolyline([]);
    };

    // Bounds calculation
    const bounds = useMemo(() => {
        if (!site) return null;

        let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;

        // Site points
        site.points.forEach(p => {
            minLat = Math.min(minLat, p.lat);
            maxLat = Math.max(maxLat, p.lat);
            minLng = Math.min(minLng, p.lng);
            maxLng = Math.max(maxLng, p.lng);
        });

        // Expand bounds if viewMode is 'context' and we have footprints
        if ((viewMode === 'context' || initialView === 'context') && context && context.footprints) {
            context.footprints.forEach(f => {
                f.points.forEach(p => {
                    minLat = Math.min(minLat, p.lat);
                    maxLat = Math.max(maxLat, p.lat);
                    minLng = Math.min(minLng, p.lng);
                    maxLng = Math.max(maxLng, p.lng);
                });
            });
        }

        // Fixed buffer
        const BUFFER_DEGREES = 0.006;

        if (minLat === 90) return null;

        return {
            minLat: minLat - BUFFER_DEGREES,
            maxLat: maxLat + BUFFER_DEGREES,
            minLng: minLng - BUFFER_DEGREES,
            maxLng: maxLng + BUFFER_DEGREES
        };
    }, [site, context, viewMode, initialView]);

    // Projection Helpers (Canvas Pixels <-> Geo)
    // Defined here to be accessible by helpers and effects
    const project = (lat: number, lng: number) => {
        if (!bounds || width === 0 || height === 0) return { x: 0, y: 0 };
        const x = ((lng - bounds.minLng) / (bounds.maxLng - bounds.minLng)) * width;
        const y = height - ((lat - bounds.minLat) / (bounds.maxLat - bounds.minLat)) * height;
        return { x, y };
    };

    const unproject = (x: number, y: number) => {
        if (!bounds || width === 0 || height === 0) return { lat: 0, lng: 0 };
        const lng = (x / width) * (bounds.maxLng - bounds.minLng) + bounds.minLng;
        const lat = bounds.minLat + ((height - y) / height) * (bounds.maxLat - bounds.minLat);
        return { lat, lng };
    };

    // Auto-Fit Logic
    useEffect(() => {
        if (!site || width === 0 || height === 0) return;

        if (initialView === 'context' || viewMode === 'context') {
            // Zoom out to see full context buffer
            setZoom(2);
            setOffset({ x: 0, y: 0 });
            return;
        }

        // Site Fit Logic (initialView === 'site')
        // 1. Calculate Site Bounds
        let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
        site.points.forEach(p => {
            minLat = Math.min(minLat, p.lat);
            maxLat = Math.max(maxLat, p.lat);
            minLng = Math.min(minLng, p.lng);
            maxLng = Math.max(maxLng, p.lng);
        });

        // 2. Determine Scale
        // Map width in degrees
        const boundsDeltaLng = (bounds?.maxLng || 0) - (bounds?.minLng || 0);
        const boundsDeltaLat = (bounds?.maxLat || 0) - (bounds?.minLat || 0);

        const siteDeltaLng = maxLng - minLng;
        const siteDeltaLat = maxLat - minLat;

        if (boundsDeltaLng === 0 || siteDeltaLng === 0) return;

        // How much of the "Total Map Width" does the "Site Width" occupy?
        // We want site to occupy ~60% of screen.
        // Current Scale = 1 means Map fills screen.

        // Let's use projection helper logic inversely if possible, or simple ratio
        // Ratio of Site to Total Bounds
        const ratioLng = siteDeltaLng / boundsDeltaLng;
        const ratioLat = siteDeltaLat / boundsDeltaLat;

        // We want this ratio to be effectively "rendered" at coverage 0.6
        // So Zoom * Ratio = 0.6
        // Zoom = 0.6 / Ratio

        const targetZoomLng = 0.5 / ratioLng;
        const targetZoomLat = 0.5 / ratioLat;

        // Cap auto-zoom at 100x just to prevent glitches if site is single point,
        // but allow user to zoom more manually.
        const newZoom = Math.min(targetZoomLng, targetZoomLat, 100);

        setZoom(newZoom);

        // 3. Center
        // Project Center of Site
        // We need to set Offset such that Project(Center) = ScreenCenter
        // Current Offset logic: translate(width/2 + offset.x, ...)
        // We want (0,0) offset to center the "Bounds Center".
        // The site center is likely NOT the Bounds center.

        const boundsCenterLng = ((bounds?.minLng || 0) + (bounds?.maxLng || 0)) / 2;
        const boundsCenterLat = ((bounds?.minLat || 0) + (bounds?.maxLat || 0)) / 2;

        const siteCenterLng = (minLng + maxLng) / 2;
        const siteCenterLat = (minLat + maxLat) / 2;

        // Delta in degrees
        const dLng = siteCenterLng - boundsCenterLng;
        const dLat = siteCenterLat - boundsCenterLat;

        // Convert to Screen Pixels (at Scale 1, before Zoom)
        const pxPerDegLng = width / boundsDeltaLng;
        const pxPerDegLat = height / boundsDeltaLat;

        const dx = dLng * pxPerDegLng;
        const dy = -dLat * pxPerDegLat; // Y is flipped

        // We need the offset to shift the view so that SiteCenter is at ScreenCenter.
        // Effectively, we are moving the "Camera" to SiteCenter.
        // Offset should counteract the difference.

        // Let's refine interactively or use simple heuristic:
        // If Site is to right of Center, Drag Left (Negative Offset)
        setOffset({ x: -dx * newZoom, y: -dy * newZoom });

        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [site, width, height, initialView]); // Run once when site/dim loads

    // Canvas Drawing Logic
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas || !bounds || !site || width === 0 || height === 0) return;

        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) return;

        // Setup high-DPI
        const dpr = window.devicePixelRatio || 1;
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        ctx.scale(dpr, dpr);
        canvas.style.width = `${width} px`;
        canvas.style.height = `${height} px`;

        // Clear background
        ctx.fillStyle = '#111111';
        ctx.fillRect(0, 0, width, height);

        // Apply Zoom & Pan Transform
        ctx.save();
        ctx.translate(width / 2 + offset.x, height / 2 + offset.y);
        ctx.scale(zoom, zoom);
        ctx.translate(-width / 2, -height / 2);





        const drawPath = (points: { lat: number, lng: number }[]) => {
            if (points.length < 2) return;
            ctx.beginPath();
            const start = project(points[0].lat, points[0].lng);
            ctx.moveTo(start.x, start.y);
            for (let i = 1; i < points.length; i++) {
                const p = project(points[i].lat, points[i].lng);
                ctx.lineTo(p.x, p.y);
            }
        };

        // 1. Draw Noise/Major Roads
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        roads.forEach(road => {
            const capacity = road.estimated_capacity || 0;
            if (road.category === 'Highway' || road.category === 'Arterial' || capacity > 1500) {
                drawPath(road.points);
                ctx.strokeStyle = '#f97316';
                ctx.lineWidth = road.category === 'Highway' ? 20 : 10;
                ctx.globalAlpha = 0.1;
                ctx.stroke();
            }
        });
        ctx.globalAlpha = 1.0;

        // 2. Draw Roads
        roads.forEach(road => {
            drawPath(road.points);
            const isMajor = road.category === 'Highway' || road.category === 'Arterial';
            const isPlanned = road.category === 'Planned';
            const isHighlighted = highlightedRoadIds?.includes(road.id);

            if (isHighlighted) {
                ctx.strokeStyle = '#22d3ee';
                ctx.lineWidth = 3;
                ctx.globalAlpha = 1.0;
                ctx.setLineDash([]);
                ctx.shadowColor = '#06b6d4';
                ctx.shadowBlur = 10;
            } else {
                ctx.strokeStyle = isPlanned ? '#6366f1' : (isMajor ? '#444' : '#222');
                ctx.lineWidth = isMajor ? 2 : 1;
                ctx.shadowBlur = 0;
                if (isPlanned) {
                    ctx.setLineDash([4, 2]);
                    ctx.globalAlpha = 0.6;
                } else {
                    ctx.setLineDash([]);
                    ctx.globalAlpha = 0.8;
                }
            }

            ctx.stroke();
            ctx.shadowBlur = 0;
        });
        ctx.setLineDash([]);

        // 3. Draw Grain
        if (grainAnalysis && site) {
            ctx.save();
            ctx.beginPath();
            const start = project(site.points[0].lat, site.points[0].lng);
            ctx.moveTo(start.x, start.y);
            site.points.slice(1).forEach(p => {
                const cp = project(p.lat, p.lng);
                ctx.lineTo(cp.x, cp.y);
            });
            ctx.closePath();
            ctx.clip();

            const center = project(site.center.lat, site.center.lng);
            const radians = (grainAnalysis.angle * Math.PI) / 180;

            ctx.translate(center.x, center.y);
            ctx.rotate(radians);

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
        }

        // 3b. Draw Building Footprints (Context)
        if (context?.footprints) {
            context.footprints.forEach(fp => {
                if (fp.points && fp.points.length > 2) {
                    drawPath(fp.points);
                    ctx.fillStyle = '#222';
                    ctx.strokeStyle = '#333';
                    ctx.lineWidth = 1 / zoom;
                    ctx.fill();
                    ctx.stroke();
                }
            });
        }

        // 4. Draw Site Boundary & Dimensions
        if (site) {
            drawPath(site.points);
            ctx.closePath();
            ctx.fillStyle = 'rgba(59, 130, 246, 0.15)';
            ctx.strokeStyle = '#3b82f6';
            ctx.lineWidth = 1.5 / zoom; // Thin, consistent site boundary

            ctx.setLineDash([5, 5]);
            ctx.globalAlpha = 1.0;
            ctx.fill();
            ctx.stroke();
            ctx.setLineDash([]);

            // Draw POIs
            if (context?.pois) {
                context.pois.forEach(poi => {
                    const p = project(poi.coords.lat, poi.coords.lng);

                    const isTypeHighlighted = highlightCategory && poi.type === highlightCategory;
                    const isNameHighlighted = highlightedPoiName === poi.name;
                    const isHighlighted = isTypeHighlighted || isNameHighlighted;

                    ctx.beginPath();
                    ctx.arc(p.x, p.y, (isHighlighted ? 4 : 2) / zoom, 0, Math.PI * 2);

                    // Color based on type or highlight
                    if (isHighlighted) {
                        ctx.fillStyle = '#ffffff';
                        ctx.shadowColor = '#3b82f6';
                        ctx.shadowBlur = 12;
                        ctx.fill();
                        ctx.shadowBlur = 0;

                        // Label for specific name highlight or category match (if zoomed in enough?)
                        if (isNameHighlighted || zoom > 2) {
                            ctx.font = `700 ${10 / zoom}px "Inter", sans - serif`;
                            ctx.textAlign = 'left';
                            ctx.fillStyle = '#fff';
                            ctx.fillText(poi.name, p.x + (8 / zoom), p.y + (3 / zoom));
                        }
                    } else {
                        ctx.fillStyle = (poi.type === 'leisure' ? '#4ade80' : poi.type === 'amenity' ? '#f472b6' : '#94a3b8');
                        ctx.fill();
                    }
                });
            }

            if (showDimensions) {
                ctx.font = '500 8px "Courier New", monospace'; // Cyberpunk monospace
                ctx.fillStyle = '#aaa';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';

                let cx = 0, cy = 0;
                const projectedPoints = site.points.map(p => project(p.lat, p.lng));
                projectedPoints.forEach(p => { cx += p.x; cy += p.y; });
                cx /= projectedPoints.length;
                cy /= projectedPoints.length;

                site.points.forEach((p1, i) => {
                    const p2 = site.points[(i + 1) % site.points.length];

                    // Meters Dist calculation
                    const R = 6371e3;
                    const φ1 = p1.lat * Math.PI / 180;
                    const φ2 = p2.lat * Math.PI / 180;
                    const Δφ = (p2.lat - p1.lat) * Math.PI / 180;
                    const Δλ = (p2.lng - p1.lng) * Math.PI / 180;
                    const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
                        Math.cos(φ1) * Math.cos(φ2) *
                        Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
                    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
                    const d = R * c;

                    const start = project(p1.lat, p1.lng);
                    const end = project(p2.lat, p2.lng);
                    const midX = (start.x + end.x) / 2;
                    const midY = (start.y + end.y) / 2;

                    const vecX = midX - cx;
                    const vecY = midY - cy;
                    const len = Math.sqrt(vecX * vecX + vecY * vecY);
                    const pad = 12;
                    ctx.fillText(`${Math.round(d)} m`, midX + vecX / len * pad, midY + vecY / len * pad);
                });
            }
        }

        // --- DRAW DRAFT SHAPE ---
        if (draftShape && (drawMode === 'square' || drawMode === 'slice' || drawMode === 'circle' || drawMode === 'triangle')) {
            const { start, curr } = draftShape;

            // Calculate pixel bounds (active view)
            const x = Math.min(start.x, curr.x);
            const y = Math.min(start.y, curr.y);
            const w = Math.abs(curr.x - start.x);
            const h = Math.abs(curr.y - start.y);

            ctx.strokeStyle = '#3b82f6';
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 5]);

            if (drawMode === 'circle') {
                ctx.beginPath();
                ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
                ctx.stroke();
                ctx.fillStyle = 'rgba(59, 130, 246, 0.1)';
                ctx.fill();
            } else if (drawMode === 'triangle') {
                ctx.beginPath();
                ctx.moveTo(x + w / 2, y);
                ctx.lineTo(x + w, y + h);
                ctx.lineTo(x, y + h);
                ctx.closePath();
                ctx.stroke();
                ctx.fillStyle = 'rgba(59, 130, 246, 0.1)';
                ctx.fill();
            } else {
                ctx.strokeRect(x, y, w, h);
                ctx.fillStyle = 'rgba(59, 130, 246, 0.1)';
                ctx.fillRect(x, y, w, h);
            }

            // Dimensions Label
            if (showDimensions) {
                const centerLat = (start.lat + curr.lat) / 2;
                const widthMeters = Math.abs(curr.lng - start.lng) * 111320 * Math.cos(centerLat * Math.PI / 180);
                const heightMeters = Math.abs(curr.lat - start.lat) * 111320;

                ctx.fillStyle = '#fff';
                ctx.font = '8px "Courier New", monospace';
                ctx.fillText(`${Math.round(widthMeters)}m x ${Math.round(heightMeters)} m`, x, y - 5);
            }
        }

        // --- DRAW DRAFT POLYLINE ---
        if (draftPolyline.length > 0) {
            // ... (keep existing)
            ctx.beginPath();
            ctx.moveTo(draftPolyline[0].x, draftPolyline[0].y);
            // ...
        }

        // Custom Shapes
        if (customShapes) {
            ctx.setLineDash([]);

            customShapes.forEach((shape, index) => {
                const isSelected = selectedShapeIndex === index;
                const isHovered = hoveredShapeIndex === index;
                const isActive = isSelected || isHovered;

                ctx.strokeStyle = isActive ? '#fff' : 'rgba(59, 130, 246, 0.8)';
                ctx.fillStyle = isActive ? 'rgba(59, 130, 246, 0.15)' : 'rgba(59, 130, 246, 0.05)';
                ctx.lineWidth = 1; // Thinner lines for elegance

                if (shape.type === 'square' || shape.type === 'slice' || shape.type === 'circle' || shape.type === 'triangle') {
                    let { x, y, w, h, rotation = 0, geo } = shape;

                    const isSlice = shape.type === 'slice';
                    if (isSlice) {
                        ctx.setLineDash([8, 6]);
                        ctx.strokeStyle = '#ef4444'; // Red dash for slice
                        ctx.fillStyle = isActive ? 'rgba(239, 68, 68, 0.1)' : 'rgba(239, 68, 68, 0.05)';
                    }

                    if (geo) {

                        const latSpan = geo.height / 111320;
                        const lngSpan = geo.width / (111320 * Math.cos(geo.lat * Math.PI / 180));
                        const minP = project(geo.lat - latSpan / 2, geo.lng - lngSpan / 2);
                        const maxP = project(geo.lat + latSpan / 2, geo.lng + lngSpan / 2);

                        const lx = Math.min(minP.x, maxP.x);
                        const ly = Math.min(minP.y, maxP.y);
                        const lw = Math.abs(maxP.x - minP.x);
                        const lh = Math.abs(maxP.y - minP.y);

                        x = lx;
                        y = ly;
                        w = lw;
                        h = lh;
                    }

                    ctx.save();
                    const cx = x + w / 2;
                    const cy = y + h / 2;
                    ctx.translate(cx, cy);
                    ctx.rotate((rotation * Math.PI) / 180);
                    ctx.translate(-cx, -cy);

                    if (shape.type === 'circle') {
                        ctx.beginPath();
                        ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
                        ctx.stroke();
                        ctx.fill();
                    } else if (shape.type === 'triangle') {
                        ctx.beginPath();
                        ctx.moveTo(x + w / 2, y);
                        ctx.lineTo(x + w, y + h);
                        ctx.lineTo(x, y + h);
                        ctx.closePath();
                        ctx.stroke();
                        ctx.fill();
                    } else {
                        ctx.strokeRect(x, y, w, h);
                        ctx.fillRect(x, y, w, h);
                    }

                    // Draw Rotation Handles (Only if Active)
                    if (isActive && drawMode === 'select') {
                        const hx = x + w / 2;
                        const hy = y - 20 / zoom;
                        const r = 6 / zoom; // Handle radius

                        ctx.strokeStyle = '#fff';
                        ctx.lineWidth = 1.5 / zoom;

                        // Draw Lollipop Line
                        ctx.beginPath();
                        ctx.moveTo(x + w / 2, y);
                        ctx.lineTo(hx, hy);
                        ctx.stroke();

                        // Draw Lollipop Circle
                        ctx.beginPath();
                        ctx.arc(hx, hy, r, 0, Math.PI * 2);
                        ctx.fillStyle = 'rgba(255,255,255,0.2)';
                        ctx.fill();
                        ctx.stroke();

                        // Resize Corners (Small dots)
                        const drawCorner = (cx: number, cy: number) => {
                            ctx.fillStyle = '#fff';
                            ctx.beginPath();
                            ctx.arc(cx, cy, 3 / zoom, 0, Math.PI * 2);
                            ctx.fill();
                        };

                        drawCorner(x, y);
                        drawCorner(x + w, y);
                        drawCorner(x + w, y + h);
                        drawCorner(x, y + h);
                    }

                    ctx.restore();

                    if (showDimensions && geo && isActive) {
                        ctx.fillStyle = '#eee';
                        ctx.font = '8px "Courier New", monospace'; // Cyberpunk style
                        ctx.fillText(`${Math.round(geo.width)}m x ${Math.round(geo.height)} m`, x, y - 8);
                    }

                } else if (shape.type === 'polyline' && (shape.points || shape.geoPoints)) {

                    let points = shape.points;
                    // Project from Geo if available
                    if (shape.geoPoints) {
                        points = shape.geoPoints.map((gp: any) => project(gp.lat, gp.lng));
                    }

                    if (points && points.length > 1) {
                        ctx.beginPath();
                        ctx.moveTo(points[0].x, points[0].y);
                        points.slice(1).forEach((p: any) => ctx.lineTo(p.x, p.y));
                        ctx.closePath();
                        ctx.stroke();
                        ctx.fill();

                        if (drawMode === 'select') {
                            // Helper to check if this shape handles should be drawn
                            const isSelected = selectedShapeIndex === index;
                            const isHovered = hoveredShapeIndex === index;
                            const shouldDrawHandles = isSelected || isHovered;

                            if (shouldDrawHandles) {
                                ctx.fillStyle = '#fff';
                                points.forEach((p: any) => {
                                    ctx.beginPath();
                                    ctx.arc(p.x, p.y, 2 / zoom, 0, Math.PI * 2);
                                    ctx.fill();
                                });

                                // Rotation Handle (Polyline)
                                let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
                                points.forEach((p: any) => {
                                    minX = Math.min(minX, p.x);
                                    minY = Math.min(minY, p.y);
                                    maxX = Math.max(maxX, p.x);
                                    maxY = Math.max(maxY, p.y);
                                });
                                const cx = (minX + maxX) / 2;
                                // const cy = (minY + maxY) / 2;
                                const hx = cx;
                                const hy = minY - 20 / zoom;
                                const r = 6 / zoom;

                                ctx.beginPath();
                                ctx.moveTo(cx, minY);
                                ctx.lineTo(hx, hy);
                                ctx.strokeStyle = '#fff';
                                ctx.lineWidth = 1 / zoom;
                                ctx.stroke();

                                ctx.beginPath();
                                ctx.arc(hx, hy, r, 0, Math.PI * 2);
                                ctx.fillStyle = 'rgba(255,255,255,0.2)';
                                ctx.fill();
                                ctx.stroke();
                            }
                        }
                    }
                }
            });
        }

        // --- DRAW DRAFT SHAPE (Active) ---
        if (draftShape && (drawMode === 'square' || drawMode === 'circle' || drawMode === 'triangle')) {
            // ... existing square draft code ...
            const { start, curr } = draftShape;
            const x = Math.min(start.x, curr.x);
            const y = Math.min(start.y, curr.y);
            const w = Math.abs(curr.x - start.x);
            const h = Math.abs(curr.y - start.y);

            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 4]); // Wider spacing for cleaner look

            if (drawMode === 'circle') {
                ctx.beginPath();
                ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
                ctx.stroke();
            } else if (drawMode === 'triangle') {
                ctx.beginPath();
                ctx.moveTo(x + w / 2, y);
                ctx.lineTo(x + w, y + h);
                ctx.lineTo(x, y + h);
                ctx.closePath();
                ctx.stroke();
            } else {
                ctx.strokeRect(x, y, w, h);
            }
            ctx.setLineDash([]);

            // Dimensions Label
            const midX = x + w / 2;
            const midY = y + h / 2;
            const midLat = (bounds.minLat + bounds.maxLat) / 2;
            const widthInMeters = (bounds.maxLng - bounds.minLng) * 111320 * Math.cos(midLat * Math.PI / 180);
            const metersPerPixel = widthInMeters / width;

            const wMeters = Math.round(w * metersPerPixel);
            const hMeters = Math.round(h * metersPerPixel);

            ctx.font = '8px "Courier New", monospace';
            ctx.fillStyle = '#fff';
            ctx.textAlign = 'center';
            ctx.fillText(`${wMeters}m x ${hMeters} m`, midX, midY);
        }

        // --- DRAW DRAFT POLYLINE ---
        if (draftPolyline.length > 0 && drawMode === 'polyline') {
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 4]);

            ctx.beginPath();
            ctx.moveTo(draftPolyline[0].x, draftPolyline[0].y);
            draftPolyline.slice(1).forEach(p => ctx.lineTo(p.x, p.y));

            if (mousePos) {
                const { x, y } = toLocalCoords(mousePos.x, mousePos.y);
                ctx.lineTo(x, y);
            }

            ctx.stroke();
            ctx.setLineDash([]);

            ctx.fillStyle = '#fff';
            draftPolyline.forEach(p => {
                ctx.beginPath();
                ctx.arc(p.x, p.y, 2 / zoom, 0, Math.PI * 2);
                ctx.fill();
            });
        }

        ctx.restore();

        // 6. Draw Scale Bar (Overlay)
        const barWidthPx = 100;
        const midLatScale = (bounds.minLat + bounds.maxLat) / 2;
        const totalMapWidthMeters = (bounds.maxLng - bounds.minLng) * 111320 * Math.cos(midLatScale * Math.PI / 180);
        const mpp = totalMapWidthMeters / (width * zoom);
        const barMeters = barWidthPx * mpp;

        // Round nicely
        let displayMeters = 100;
        if (barMeters < 50) displayMeters = 20;
        else if (barMeters < 100) displayMeters = 50;
        else if (barMeters < 200) displayMeters = 100;
        else if (barMeters < 500) displayMeters = 200;
        else displayMeters = 500;

        const displayPx = displayMeters / mpp;
        const padding = 16;
        const x = width - displayPx - padding;
        const y = height - padding;

        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + displayPx, y);
        ctx.moveTo(x, y - 4);
        ctx.lineTo(x, y + 4);
        ctx.moveTo(x + displayPx, y - 4);
        ctx.lineTo(x + displayPx, y + 4);

        ctx.strokeStyle = '#666'; // Subtler scale bar
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.stroke();

        ctx.font = '8px "Courier New", monospace';
        ctx.fillStyle = '#888';
        ctx.textAlign = 'center';
        ctx.fillText(`${displayMeters} m`, x + displayPx / 2, y - 6);

    }, [width, height, bounds, site, context, roads, highlightCategory, highlightedRoadIds, highlightedPoiName, grainAnalysis, zoom, offset, showDimensions, customShapes, draftShape, draftPolyline, mousePos, hoveredShapeIndex, selectedShapeIndex]);

    if (!site || !bounds) return null;

    return (
        <div
            ref={containerRef}
            style={{
                width: propWidth || '100%', height: propHeight || '100%', minHeight: 180,
                background: '#09090b', // Slightly richer dark bg
                borderRadius: 8, overflow: 'hidden', position: 'relative',
                cursor: drawMode === 'select' ? (interactionState ? 'grabbing' : (cursorStyle !== 'default' ? cursorStyle : 'grab')) : 'crosshair'
            }}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseLeave}
            onDoubleClick={handleDoubleClick}
        >
            <canvas ref={canvasRef} />

            {/* Draw Mode Cursor Hint */}
            {drawMode !== 'select' && (
                <div style={{
                    position: 'absolute', top: 12, left: '50%', transform: 'translateX(-50%)',
                    background: 'rgba(59, 130, 246, 0.9)', color: '#fff',
                    padding: '4px 8px', borderRadius: 4, fontSize: 10, pointerEvents: 'none',
                    border: '1px solid rgba(255,255,255,0.2)', boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
                    fontWeight: 500, letterSpacing: '0.05em'
                }}>
                    {drawMode.toUpperCase()} MODE
                </div>
            )}

            {/* Slice Tick Overlay Removed (Moved to Sidebar) */}

            {/* Scale Bar is drawn by Canvas now */}
        </div>
    );
}
