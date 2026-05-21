import React, { useState, useRef } from 'react';
import { unproject, project } from '../utils/math';
import type { Bounds, InteractionState, Point, RoadFeature, SiteContext } from '../types';

// Helper for distance from point to line segment
const distToSegment = (p: Point, v: Point, w: Point) => {
    const l2 = Math.pow(v.x - w.x, 2) + Math.pow(v.y - w.y, 2);
    if (l2 === 0) return Math.sqrt(Math.pow(p.x - v.x, 2) + Math.pow(p.y - v.y, 2));
    let t = ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / l2;
    t = Math.max(0, Math.min(1, t));
    return Math.sqrt(Math.pow(p.x - (v.x + t * (w.x - v.x)), 2) + Math.pow(p.y - (v.y + t * (w.y - v.y)), 2));
};

interface UseMapInteractionProps {
    width: number;
    height: number;
    zoom: number;
    offset: Point;
    setOffset: React.Dispatch<React.SetStateAction<Point>>;
    bounds: Bounds | null;
    interactive: boolean;
    drawMode: string;
    customShapes?: any[];
    onShapeAdd?: (shape: any) => void;
    onShapeUpdate?: (index: number, newShape: any) => void;
    onShapeSelect?: (index: number) => void;
    roads: RoadFeature[];
    onFacilitySelect?: (facility: any) => void;
    context: SiteContext | null;
    cursorVLineRef: React.RefObject<HTMLDivElement | null>;
    cursorHLineRef: React.RefObject<HTMLDivElement | null>;
    cursorMarkerRef: React.RefObject<HTMLDivElement | null>;
    viewMode?: string;
    rotation?: number;
    setRotation?: (r: number) => void;
    pitch?: number;
    setPitch?: (p: number) => void;
}

export const useMapInteraction = ({
    width, height, zoom, offset, setOffset, bounds, interactive,
    drawMode, customShapes = [], onShapeAdd, onShapeUpdate, onShapeSelect,
    roads, onFacilitySelect, context,
    cursorVLineRef, cursorHLineRef, cursorMarkerRef,
    viewMode = 'site', rotation = 0, setRotation, pitch = 0, setPitch
}: UseMapInteractionProps) => {

    const [interactionState, setInteractionState] = useState<InteractionState | null>(null);
    const [draftShape, setDraftShape] = useState<{ start: { x: number, y: number, lat: number, lng: number }, curr: { x: number, y: number, lat: number, lng: number } } | null>(null);
    const [draftPolyline, setDraftPolyline] = useState<{ x: number, y: number }[]>([]);
    const [isDrawing, setIsDrawing] = useState(false);

    // Hover State
    const [hoveredShapeIndex, setHoveredShapeIndex] = useState(-1);
    const [hoveredRoad, setHoveredRoad] = useState<any | null>(null);
    const [hoveredFacility, setHoveredFacility] = useState<any | null>(null);
    const [cursorStyle, setCursorStyle] = useState('none');
    const [mousePos, setMousePos] = useState<{ x: number, y: number } | null>(null);

    const lastMousePos = useRef<{ x: number, y: number } | null>(null);
    const containerBoundsRef = useRef<DOMRect | null>(null);

    const handleSelect = (index: number) => {
        onShapeSelect?.(index);
    };

    const toLocalCoords = (clientX: number, clientY: number, container: HTMLElement) => {
        const rect = container.getBoundingClientRect();
        const scrX = clientX - rect.left;
        const scrY = clientY - rect.top;
        let x = scrX - width / 2;
        let y = scrY - height / 2;
        x = (x - offset.x) / zoom;
        y = (y - offset.y) / zoom;
        return { x: x + width / 2, y: y + height / 2, scrX, scrY };
    };

    const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
        if (!interactive || !bounds) return;
        const container = e.currentTarget;
        const { x: mx, y: my } = toLocalCoords(e.clientX, e.clientY, container);
        lastMousePos.current = { x: e.clientX, y: e.clientY };

        const buffer = 8 / zoom;

        // 1. Check Shapes for interaction
        if (drawMode === 'select') {
            for (let i = customShapes.length - 1; i >= 0; i--) {
                const s = customShapes[i];
                if (['square', 'slice', 'circle', 'triangle'].includes(s.type)) {
                    const cx = s.x + s.w / 2;
                    const cy = s.y + s.h / 2;
                    const rad = -(s.rotation || 0) * Math.PI / 180;
                    const rmx = cx + (mx - cx) * Math.cos(rad) - (my - cy) * Math.sin(rad);
                    const rmy = cy + (mx - cx) * Math.sin(rad) + (my - cy) * Math.cos(rad);

                    const hx = cx;
                    const hy = s.y - 20 / zoom;
                    const distRot = Math.sqrt(Math.pow(rmx - hx, 2) + Math.pow(rmy - hy, 2));

                    if (distRot < buffer) {
                        setInteractionState({ type: 'rotate', shapeIndex: i, startProps: { ...s } });
                        return;
                    }

                    const hitLeft = Math.abs(rmx - s.x) < buffer && rmy > s.y && rmy < s.y + s.h;
                    const hitRight = Math.abs(rmx - (s.x + s.w)) < buffer && rmy > s.y && rmy < s.y + s.h;
                    const hitTop = Math.abs(rmy - s.y) < buffer && rmx > s.x && rmx < s.x + s.w;
                    const hitBottom = Math.abs(rmy - (s.y + s.h)) < buffer && rmx > s.x && rmx < s.x + s.w;

                    if (hitLeft || hitRight || hitTop || hitBottom) {
                        let handle = 'right';
                        if (hitLeft) handle = 'left';
                        if (hitRight) handle = 'right';
                        if (hitTop) handle = 'top';
                        if (hitBottom) handle = 'bottom';
                        setInteractionState({ type: 'resize', shapeIndex: i, handle, startProps: { ...s } });
                        return;
                    }

                    if (rmx > s.x && rmx < s.x + s.w && rmy > s.y && rmy < s.y + s.h) {
                        setInteractionState({ type: 'move', shapeIndex: i, startProps: { ...s } });
                        handleSelect(i);
                        return;
                    }
                } else if (s.type === 'polyline' && s.points) {
                    // Check rotation handle hit
                    const minX = Math.min(...s.points.map((p: any) => p.x));
                    const maxX = Math.max(...s.points.map((p: any) => p.x));
                    const minY = Math.min(...s.points.map((p: any) => p.y));
                    const midX = (minX + maxX) / 2;
                    const hx = midX, hy = minY - 20 / zoom;
                    const distRot = Math.sqrt(Math.pow(mx - hx, 2) + Math.pow(my - hy, 2));
                    if (distRot < buffer) {
                        setInteractionState({ type: 'rotate', shapeIndex: i, startProps: { ...s } });
                        return;
                    }

                    // vertex hit
                    for (let v = 0; v < s.points.length; v++) {
                        const p = s.points[v];
                        const dist = Math.sqrt(Math.pow(mx - p.x, 2) + Math.pow(my - p.y, 2));
                        if (dist < buffer) {
                            setInteractionState({ type: 'edit-poly', shapeIndex: i, handle: `v:${v}`, startProps: { ...s } });
                            return;
                        }
                    }
                    // segment hit
                    for (let i_p = 0; i_p < s.points.length - 1; i_p++) {
                        if (distToSegment({ x: mx, y: my }, s.points[i_p], s.points[i_p + 1]) < buffer) {
                            setInteractionState({ type: 'move', shapeIndex: i, startProps: { ...s } });
                            handleSelect(i);
                            return;
                        }
                    }
                }
            }
        }

        if (['square', 'slice', 'circle', 'triangle'].includes(drawMode)) {
            setIsDrawing(true);
            const { lat, lng } = unproject(mx, my, bounds, width, height);
            setDraftShape({ start: { x: mx, y: my, lat, lng }, curr: { x: mx, y: my, lat, lng } });
            return;
        }

        if (drawMode === 'polyline' || drawMode === 'section') {
            // Check for polyline closure (click start point)
            if (drawMode === 'polyline' && draftPolyline.length > 2) {
                const startPt = draftPolyline[0];
                const dist = Math.sqrt(Math.pow(mx - startPt.x, 2) + Math.pow(my - startPt.y, 2));
                if (dist < 15 / zoom) {
                    finishDrawing();
                    return;
                }
            }
            setDraftPolyline(prev => [...prev, { x: mx, y: my }]);
            return;
        }

        setInteractionState({ type: 'move', shapeIndex: -1 });
        handleSelect(-1);
    };

    const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
        if (!interactive || !bounds) return;
        setMousePos({ x: e.clientX, y: e.clientY });
        const container = e.currentTarget;

        if (!containerBoundsRef.current) containerBoundsRef.current = container.getBoundingClientRect();
        const rect = containerBoundsRef.current;
        const relX = e.clientX - rect.left;
        const relY = e.clientY - rect.top;

        if (cursorVLineRef.current) cursorVLineRef.current.style.transform = `translateX(${relX}px)`;
        if (cursorHLineRef.current) cursorHLineRef.current.style.transform = `translateY(${relY}px)`;
        if (cursorMarkerRef.current) cursorMarkerRef.current.style.transform = `translate(${relX - 4}px, ${relY - 4}px) rotate(45deg)`;

        const { x: mx, y: my } = toLocalCoords(e.clientX, e.clientY, container);

        // Active Interaction
        if (interactionState && interactionState.shapeIndex !== -1 && lastMousePos.current && onShapeUpdate) {
            const shape = customShapes[interactionState.shapeIndex];
            const dx = (e.clientX - lastMousePos.current.x) / zoom;
            const dy = (e.clientY - lastMousePos.current.y) / zoom;

            if (interactionState.type === 'move') {
                if (shape.type === 'polyline') {
                    const newPoints = shape.points.map((p: Point) => ({ x: p.x + dx, y: p.y + dy }));
                    const geoPoints = newPoints.map((p: Point) => unproject(p.x, p.y, bounds, width, height));
                    onShapeUpdate(interactionState.shapeIndex, { ...shape, points: newPoints, geoPoints });
                } else {
                    const newX = shape.x + dx;
                    const newY = shape.y + dy;
                    const { lat, lng } = unproject(newX + (shape.w || 0) / 2, newY + (shape.h || 0) / 2, bounds, width, height);
                    const geo = shape.geo ? { ...shape.geo, lat, lng } : undefined;
                    onShapeUpdate(interactionState.shapeIndex, { ...shape, x: newX, y: newY, geo });
                }
            } else if (interactionState.type === 'rotate') {
                if (shape.type === 'polyline') {
                    // Centroid for rotation
                    const cx = shape.points.reduce((acc: number, p: Point) => acc + p.x, 0) / shape.points.length;
                    const cy = shape.points.reduce((acc: number, p: Point) => acc + p.y, 0) / shape.points.length;

                    const angleNow = Math.atan2(my - cy, mx - cx);
                    const lastLocal = toLocalCoords(lastMousePos.current.x, lastMousePos.current.y, container);
                    const anglePrev = Math.atan2(lastLocal.y - cy, lastLocal.x - cx);
                    const deltaAngle = angleNow - anglePrev;

                    const newPoints = shape.points.map((p: Point) => {
                        const dx = p.x - cx;
                        const dy = p.y - cy;
                        return {
                            x: cx + dx * Math.cos(deltaAngle) - dy * Math.sin(deltaAngle),
                            y: cy + dx * Math.sin(deltaAngle) + dy * Math.cos(deltaAngle)
                        };
                    });
                    const geoPoints = newPoints.map((p: Point) => unproject(p.x, p.y, bounds, width, height));
                    onShapeUpdate(interactionState.shapeIndex, { ...shape, points: newPoints, geoPoints });
                } else {
                    const cx = (shape.x || 0) + (shape.w || 0) / 2;
                    const cy = (shape.y || 0) + (shape.h || 0) / 2;
                    const angleNow = Math.atan2(my - cy, mx - cx);
                    const lastLocal = toLocalCoords(lastMousePos.current.x, lastMousePos.current.y, container);
                    const anglePrev = Math.atan2(lastLocal.y - cy, lastLocal.x - cx);
                    onShapeUpdate(interactionState.shapeIndex, { ...shape, rotation: (shape.rotation || 0) + (angleNow - anglePrev) * 180 / Math.PI });
                }
            } else if (interactionState.type === 'resize') {
                const rad = -(shape.rotation || 0) * Math.PI / 180;
                const ldx = dx * Math.cos(rad) - dy * Math.sin(rad);
                const ldy = dx * Math.sin(rad) + dy * Math.cos(rad);

                let { x, y, w, h } = shape;
                if (interactionState.handle === 'right') w += ldx;
                if (interactionState.handle === 'left') { w -= ldx; x += dx; y += dy; }
                if (interactionState.handle === 'bottom') h += ldy;
                if (interactionState.handle === 'top') { h -= ldy; x += dx; y += dy; }

                onShapeUpdate(interactionState.shapeIndex, { ...shape, x, y, w, h });
            } else if (interactionState.type === 'edit-poly') {
                const vIdx = parseInt(interactionState.handle?.split(':')[1] || '0');
                const newPoints = [...(shape.points || [])];
                if (newPoints[vIdx]) {
                    newPoints[vIdx] = { x: newPoints[vIdx].x + dx, y: newPoints[vIdx].y + dy };
                    const geoPoints = newPoints.map((p: Point) => unproject(p.x, p.y, bounds, width, height));
                    onShapeUpdate(interactionState.shapeIndex, { ...shape, points: newPoints, geoPoints });
                }
            }
            lastMousePos.current = { x: e.clientX, y: e.clientY };
            return;
        }

        // Panning & Orbit
        if (interactionState?.type === 'move' && interactionState.shapeIndex === -1 && lastMousePos.current) {
            const dx = e.clientX - lastMousePos.current.x;
            const dy = e.clientY - lastMousePos.current.y;

            const isMiddleClick = (e.buttons & 4) === 4;
            const isRightClick = (e.buttons & 2) === 2;
            const isShiftClick = e.shiftKey && (e.buttons & 1) === 1;

            // 1. Orbit (Middle Mouse OR Left Click in 3D mode if NOT drawing?)
            // Actually, standard is Middle Mouse Orbit.
            if (viewMode === 'site-3d' && isMiddleClick && setRotation && setPitch) {
                // Orbit
                setRotation(((rotation || 0) + dx * 0.5) % 360);
                setPitch(Math.max(0, Math.min(85, (pitch || 0) + dy * 0.5)));
            }
            // 2. Pan (Right Mouse OR Shift+Left OR Left in 2D mode)
            else if (isRightClick || isShiftClick || (viewMode !== 'site-3d' && !isMiddleClick)) {
                // Adjust Pan for Rotation?
                // Simple pan (screen space)
                setOffset(prev => ({ x: prev.x + dx, y: prev.y + dy }));
            }
            // 3. Pan in 3D with Right Click is handled above.

            lastMousePos.current = { x: e.clientX, y: e.clientY };
            return;
        }

        // Drawing
        if (isDrawing && draftShape) {
            const { lat, lng } = unproject(mx, my, bounds, width, height);
            setDraftShape(prev => prev ? ({ ...prev, curr: { x: mx, y: my, lat, lng } }) : null);
        }

        if ((drawMode === 'polyline' || drawMode === 'section') && draftPolyline.length > 0) {
            // Preview is handled by the renderer using mousePos and last point
        }

        // Hover Detection
        if (drawMode === 'select' && !interactionState) {
            let foundRoad = null;
            let foundShapeIdx = -1;
            const hr = 10 / zoom;

            // Shape hover
            for (let i = customShapes.length - 1; i >= 0; i--) {
                const s = customShapes[i];
                const cx = s.x + s.w / 2;
                const cy = s.y + s.h / 2;
                const rad = -(s.rotation || 0) * Math.PI / 180;
                const rmx = cx + (mx - cx) * Math.cos(rad) - (my - cy) * Math.sin(rad);
                const rmy = cy + (mx - cx) * Math.sin(rad) + (my - cy) * Math.cos(rad);
                if (rmx > s.x && rmx < s.x + s.w && rmy > s.y && rmy < s.y + s.h) {
                    foundShapeIdx = i;
                    break;
                }
            }
            setHoveredShapeIndex(foundShapeIdx);
            setCursorStyle(foundShapeIdx !== -1 ? 'move' : 'none');

            if (foundShapeIdx === -1) {
                // Road hover
                for (const r of roads) {
                    if (!r.points) continue;
                    for (let i = 0; i < r.points.length - 1; i++) {
                        const p1 = project(r.points[i].lat, r.points[i].lng, bounds, width, height);
                        const p2 = project(r.points[i + 1].lat, r.points[i + 1].lng, bounds, width, height);
                        if (distToSegment({ x: mx, y: my }, p1, p2) < hr) {
                            foundRoad = r;
                            break;
                        }
                    }
                    if (foundRoad) break;
                }
                setHoveredRoad(foundRoad);

                // Facility hover
                let foundFac = null;
                if (!foundRoad && context?.footprints) {
                    for (const fp of context.footprints) {
                        const pts = fp.points.map(p => project(p.lat, p.lng, bounds, width, height));
                        let inside = false;
                        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
                            if (((pts[i].y > my) !== (pts[j].y > my)) && (mx < (pts[j].x - pts[i].x) * (my - pts[i].y) / (pts[j].y - pts[i].y) + pts[i].x)) inside = !inside;
                        }
                        if (inside) { foundFac = fp; break; }
                    }
                }
                setHoveredFacility(foundFac);
            }
        }
    };

    const handleMouseUp = () => {
        if (isDrawing && draftShape && onShapeAdd && bounds) {
            const { start, curr } = draftShape;
            const w = Math.abs(curr.x - start.x);
            const h = Math.abs(curr.y - start.y);
            if (w * zoom > 5 && h * zoom > 5) {
                const centerLat = (start.lat + curr.lat) / 2;
                const centerLng = (start.lng + curr.lng) / 2;
                const widthMeters = Math.abs(curr.lng - start.lng) * 111320 * Math.cos(centerLat * Math.PI / 180);
                const heightMeters = Math.abs(curr.lat - start.lat) * 111320;

                onShapeAdd({
                    type: drawMode,
                    x: Math.min(start.x, curr.x),
                    y: Math.min(start.y, curr.y),
                    w, h,
                    geo: { lat: centerLat, lng: centerLng, width: widthMeters, height: heightMeters },
                    rotation: 0
                });
            }
        }
        if (!isDrawing && !interactionState && hoveredFacility && onFacilitySelect) {
            onFacilitySelect(hoveredFacility);
        }
        setInteractionState(null);
        setIsDrawing(false);
        setDraftShape(null);
        lastMousePos.current = null;
    };

    const finishDrawing = () => {
        if (!bounds) return;
        if ((drawMode === 'polyline' || drawMode === 'section') && draftPolyline.length > 1) {
            const geoPoints = draftPolyline.map(p => unproject(p.x, p.y, bounds, width, height));
            onShapeAdd?.({
                type: drawMode,
                points: [...draftPolyline],
                geoPoints,
                color: drawMode === 'section' ? '#facc15' : '#3b82f6',
                title: drawMode === 'section' ? 'Section Cut' : 'Path'
            });
            setDraftPolyline([]);
        }
    };

    React.useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Enter') finishDrawing();
            if (e.key === 'Escape') setDraftPolyline([]);
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [draftPolyline, drawMode, bounds]);

    const handleMouseLeave = () => {
        setInteractionState(null);
        lastMousePos.current = null;
        setHoveredRoad(null);
        setHoveredFacility(null);
        setHoveredShapeIndex(-1);
    };

    return {
        interactionState, draftShape, draftPolyline, isDrawing,
        hoveredShapeIndex, hoveredRoad, hoveredFacility, cursorStyle, mousePos,
        toLocalCoords, // Expose this helper
        handleMouseDown, handleMouseMove, handleMouseUp, handleMouseLeave,
    };
};
