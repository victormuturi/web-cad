import React, { useEffect, useRef, useMemo } from 'react';
import { useSettingsStore } from '../../store/settingsStore';
import { useAnalysisStore } from '../../store/analysisStore';
import * as h3 from 'h3-js';
import { getSunPosition } from '../../utils/weather';
import type { RoadFeature, Site, SiteContext } from '../../store/analysisStore';

// Helper for distance from point to line segment
const distToSegment = (p: { x: number, y: number }, v: { x: number, y: number }, w: { x: number, y: number }) => {
    const l2 = Math.pow(v.x - w.x, 2) + Math.pow(v.y - w.y, 2);
    if (l2 === 0) return Math.sqrt(Math.pow(p.x - v.x, 2) + Math.pow(p.y - v.y, 2));
    let t = ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / l2;
    t = Math.max(0, Math.min(1, t));
    return Math.sqrt(Math.pow(p.x - (v.x + t * (w.x - v.x)), 2) + Math.pow(p.y - (v.y + t * (w.y - v.y)), 2));
};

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
    viewMode?: 'site' | 'context' | 'network';
    highlightedPoiName?: string | null;
    selectedIndex?: number;
    onShapeSelect?: (index: number) => void;
    onShapeDelete?: (index: number) => void;
    interactive?: boolean;
    onFacilitySelect?: (facility: { name: string, footprint?: any } | null) => void;
    walkabilityPolygon?: { lat: number, lng: number }[] | null;
}

export const StrategyMiniMap = React.forwardRef<any, AnalysisMiniMapProps>(({ site, context, roads, width: propWidth, height: propHeight, highlightCategory, highlightedRoadIds, highlightedPoiName, grainAnalysis, showDimensions = false, drawMode = 'select', customShapes = [], onShapeAdd, onShapeUpdate, onShapeSelect, onShapeDelete, selectedIndex, initialView = 'site', viewMode = 'site', interactive = true, onFacilitySelect, walkabilityPolygon }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);

    React.useImperativeHandle(ref, () => ({
        exportImage: () => {
            const canvas = canvasRef.current;
            if (!canvas) return;
            const dataURL = canvas.toDataURL('image/png');
            const link = document.createElement('a');
            link.download = `strategy_map_${new Date().getTime()}.png`;
            link.href = dataURL;
            link.click();
        }
    }));

    const { displayUnit } = useSettingsStore();
    const {
        solarDate, solarTime, isWindAnalysisEnabled, windDirection, windSpeed, showH3Grid, networkStats,
        gisLayers, activeGISLayer, sectionLine
    } = useAnalysisStore();

    const sunPos = useMemo(() => {
        const date = new Date(solarDate);
        date.setHours(Math.floor(solarTime));
        date.setMinutes(Math.floor((solarTime % 1) * 60));
        // Nairobi defaults if site not yet available
        const lat = site?.center.lat || -1.29;
        const lng = site?.center.lng || 36.82;
        return getSunPosition(date, lat, lng);
    }, [solarDate, solarTime, site]);

    // Helper for unit conversion (Since we are inside a loop/effect, it's efficient to calculate factors once)
    const getConversionFactor = () => {
        // Simple mapping based on the store implementation
        const map: Record<string, number> = { m: 1, cm: 100, mm: 1000, ft: 3.28084, in: 39.3701 };
        return map[displayUnit] || 1;
    };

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
    const hasDragged = useRef(false);
    const cursorVLineRef = useRef<HTMLDivElement>(null);
    const cursorHLineRef = useRef<HTMLDivElement>(null);
    const cursorMarkerRef = useRef<HTMLDivElement>(null);
    const containerBoundsRef = useRef<DOMRect | null>(null);

    const [mousePos, setMousePos] = React.useState<{ x: number, y: number } | null>(null);
    const [cursorStyle, setCursorStyle] = React.useState('default');
    const [hoveredShapeIndex, setHoveredShapeIndex] = React.useState(-1);

    const [hoveredRoad, setHoveredRoad] = React.useState<{ id: string, name: string, pcu: number } | null>(null);
    const [hoveredFacility, setHoveredFacility] = React.useState<{ name: string, footprint?: any, center?: { x: number, y: number } } | null>(null);
    const [internalSelectedIndex, setInternalSelectedIndex] = React.useState(-1);
    const selectedShapeIndex = selectedIndex !== undefined ? selectedIndex : internalSelectedIndex;

    const handleSelect = (index: number) => {
        if (selectedIndex === undefined) {
            setInternalSelectedIndex(index);
        }
        onShapeSelect?.(index);
    };

    const windParticlesRef = useRef<{ x: number, y: number, vx: number, vy: number, alpha: number, life: number }[]>([]);
    const animationFrameRef = useRef<number | null>(null);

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

        const handleKeyDown = (e: KeyboardEvent) => {
            if (!interactive) return;

            // Enter to finish Polyline / Section
            if (e.key === 'Enter' && drawMode === 'polyline' && draftPolyline.length >= 2) {
                // Close the shape or just finish the line
                // For Section Buffer, we might just want the line. 
                // However, StrategyWorkflow expects 'polyline' shapes to usually be closed or handled carefully.
                // The onShapeAdd in StrategyWorkflow checks for (shape.type === 'polyline') and captures it for Section.
                const geoPoints = draftPolyline.map(p => unproject(p.x, p.y));
                onShapeAdd?.({ type: 'polyline', points: [...draftPolyline], geoPoints });
                setDraftPolyline([]);
                setIsDrawing(false);
            }

            // Only delete if something is selected and we're not inside an input
            if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIndex !== undefined && selectedIndex !== -1) {
                const target = e.target as HTMLElement;
                if (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA') {
                    onShapeDelete?.(selectedIndex);
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);

        return () => {
            observer.disconnect();
            window.removeEventListener('keydown', handleKeyDown);
            if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
        };
    }, [propWidth, propHeight, interactive, selectedIndex, onShapeDelete, drawMode, draftPolyline]);

    // Animation Loop
    useEffect(() => {
        const loop = () => {
            // Force re-render if active layer needs animation
            if (activeGISLayer === 'wind_micro' || activeGISLayer === 'traffic_flow') {
                // Trigger a canvas update by invalidating a ref or using a state tick?
                // Actually, the main canvas drawing is in a useEffect that depends on many things.
                // We should move the "Dynamic" drawing part to a separate ref-based loop or force update.
                // Ideally, we just force the canvas draw effect to run or have the draw effect handle the loop.

                // Since the main draw effect is huge and declarative, let's just force a re-render tick.
                setTick(t => t + 1);
                animationFrameRef.current = requestAnimationFrame(loop);
            }
        };

        if (activeGISLayer === 'wind_micro' || isWindAnalysisEnabled) {
            loop();
        }

        return () => {
            if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
        };
    }, [activeGISLayer, isWindAnalysisEnabled]);

    const [tick, setTick] = React.useState(0);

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

    // Coordinate Helper: Screen -> Canvas Viewport (Pixel Space)
    const toScreenCoords = (clientX: number, clientY: number) => {
        if (!containerRef.current) return { x: 0, y: 0 };
        const rect = containerRef.current.getBoundingClientRect();
        return { x: clientX - rect.left, y: clientY - rect.top };
    };

    // Coordinate Helper: Screen -> World Space (Projected + Zoom/Pan Un-done)
    const toLocalCoords = (clientX: number, clientY: number) => {
        const { x: scrX, y: scrY } = toScreenCoords(clientX, clientY);
        let x = scrX - width / 2;
        let y = scrY - height / 2;

        x = (x - offset.x) / zoom;
        y = (y - offset.y) / zoom;

        return { x: x + width / 2, y: y + height / 2 };
    };




    const handleMouseDown = (e: React.MouseEvent) => {
        if (!interactive) return;

        // 1. Check Interactions First (Allow moving/selecting even in draw mode if hitting a shape)
        if (customShapes && customShapes.length > 0) {
            const { x: mx, y: my } = toLocalCoords(e.clientX, e.clientY);
            const buffer = 8 / zoom;

            // Iterate shapes
            for (let i = customShapes.length - 1; i >= 0; i--) {
                const s = customShapes[i];

                if (s.type === 'square' || s.type === 'slice' || s.type === 'circle' || s.type === 'triangle') {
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
                        // Option + Drag Copy Logic
                        if (e.altKey && onShapeAdd) {
                            // Clone the shape
                            const newShape = { ...s };
                            // Offset slightly so it's visible? Or just start moving it.
                            // Actually, we want to add it and IMMEDIATELY start moving the NEW one.
                            // The old one stays put.

                            // We need to inject it into customShapes externally via onShapeAdd,
                            // BUT we also need to know its index immediately to start dragging it.
                            // Since state updates are async, this is tricky in React without a ref or callback.
                            // However, we can optimistically assume it will be at the end.

                            // Better approach: Call onShapeAdd, and rely on parent to update.
                            // But we can't set interaction state on an index that doesn't exist yet!

                            // Solution: Use a "Clone" interaction that triggers the add on first move?
                            // Or simpler: Trigger the add now, but we can't drag it in this same event loop easily unless the parent is fast.

                            // ALTERNATIVE: StrategyMiniMap seems to use `customShapes` prop.
                            // If I call onShapeAdd, I can't drag it until the prop updates.

                            // Let's try this: 
                            // 1. Just call onShapeAdd with the new shape.
                            // 2. Set interaction state to 'move' but for the *new* index (length of current array).
                            // Await re-render? No.

                            // Maybe just modify the current interaction logic to support "pending clone"?
                            // No, simpler: 
                            // If Alt key is held, we DON'T select the current one.
                            // Instead we signal "Copy".

                            onShapeAdd(newShape);
                            // We force the interaction to grab the LAST element (which will be this new one)
                            // We assume the parent appends it.
                            const newIndex = customShapes.length;
                            setInteractionState({ type: 'move', shapeIndex: newIndex, startProps: { ...newShape, x, y, w, h } });
                            handleSelect(newIndex);
                            lastMousePos.current = { x: e.clientX, y: e.clientY };
                            e.stopPropagation();
                            return;
                        }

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

        // 2. Draw Mode (Only if no interaction triggered)
        console.log(`[StrategyMiniMap] MouseDown: mode=${drawMode}, pos=${e.clientX},${e.clientY}`);

        if (drawMode === 'square' || drawMode === 'slice' || drawMode === 'circle' || drawMode === 'triangle') {
            setIsDrawing(true);
            const { x, y } = toLocalCoords(e.clientX, e.clientY);
            const { lat, lng } = unproject(x, y);
            setDraftShape({ start: { x, y, lat, lng }, curr: { x, y, lat, lng } });
            return;
        }

        if (drawMode === 'polyline' && draftPolyline.length > 0) {
            const { x, y } = toLocalCoords(e.clientX, e.clientY);
            // Snap check for visual feedback
            if (draftPolyline.length > 2) {
                const start = draftPolyline[0];
                const dist = Math.sqrt(Math.pow(x - start.x, 2) + Math.pow(y - start.y, 2));
                if (dist < 20 / zoom) {
                    setCursorStyle('crosshair'); // Or something indicating closure
                    // We could also snap the visual draft line to start, but cursor style is subtler
                } else {
                    setCursorStyle('default');
                }
            }
            // FIX: Do not return here! We want to proceed to add the point below.
        }

        if (drawMode === 'polyline') {
            const { x, y } = toLocalCoords(e.clientX, e.clientY);
            console.log(`[StrategyMiniMap] Polyline Point Added: ${x}, ${y}`);

            // Allow closing by clicking near start
            if (draftPolyline.length > 2) {
                const start = draftPolyline[0];
                const dist = Math.sqrt(Math.pow(x - start.x, 2) + Math.pow(y - start.y, 2));
                // Increased threshold for easier closing (20px screen space)
                if (dist < 20 / zoom) {
                    // FIX: Explicitly close the loop by adding the first point as the last point
                    const closedPoints = [...draftPolyline, draftPolyline[0]];
                    const geoPoints = closedPoints.map(p => unproject(p.x, p.y));
                    onShapeAdd?.({ type: 'polyline', points: closedPoints, geoPoints });
                    setDraftPolyline([]);
                    setIsDrawing(false);
                    return;
                }
            }

            setDraftPolyline(prev => [...prev, { x, y }]);
            return;
        }


        // Interaction Logic Moved Up


        // Normal Pan
        setInteractionState({ type: 'move', shapeIndex: -1 });
        handleSelect(-1); // Deselect on background click
        lastMousePos.current = { x: e.clientX, y: e.clientY };
    }



    const handleMouseMove = (e: React.MouseEvent) => {
        if (!interactive) return;

        // Update Direct DOM Cursor (60fps)
        if (!interactionState) {
            if (!containerBoundsRef.current && containerRef.current) {
                containerBoundsRef.current = containerRef.current.getBoundingClientRect();
            }
            const bounds = containerBoundsRef.current;
            if (bounds) {
                const relX = e.clientX - bounds.left;
                const relY = e.clientY - bounds.top;
                if (cursorVLineRef.current) cursorVLineRef.current.style.transform = `translateX(${relX}px)`;
                if (cursorHLineRef.current) cursorHLineRef.current.style.transform = `translateY(${relY}px)`;
                if (cursorMarkerRef.current) cursorMarkerRef.current.style.transform = `translate(${relX}px, ${relY}px) rotate(45deg)`;
            }
        }

        setMousePos({ x: e.clientX, y: e.clientY });

        // 4. Road Hover Detection
        if (drawMode === 'select' && !interactionState && roads.length > 0) {
            const { x: localX, y: localY } = toLocalCoords(e.clientX, e.clientY);
            let nearestRoad = null;
            let minDist = 10 / zoom; // 10px screen space threshold

            for (const road of roads) {
                if (!road.points || road.points.length < 2) continue;
                for (let i = 0; i < road.points.length - 1; i++) {
                    const p1 = project(road.points[i].lat, road.points[i].lng);
                    const p2 = project(road.points[i + 1].lat, road.points[i + 1].lng);

                    const d = distToSegment({ x: localX, y: localY }, p1, p2);
                    if (d < minDist) {
                        minDist = d;
                        nearestRoad = road;
                    }
                }
            }

            if (nearestRoad) {
                if (hoveredRoad?.id !== nearestRoad.id) {
                    try {
                        setHoveredRoad({
                            id: nearestRoad.id,
                            name: nearestRoad.name || "Unnamed Road",
                            pcu: nearestRoad.estimated_capacity || 0
                        });
                    } catch (e) {
                        // console.error("Error setting hovered road:", e);
                    }
                }
            } else if (hoveredRoad) {
                setHoveredRoad(null);
            }
        } else if (hoveredRoad) {
            setHoveredRoad(null);
        }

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
            if (Math.abs(dx) > 1 || Math.abs(dy) > 1) hasDragged.current = true;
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

        // Hover Detection (Cursor)
        if (!interactionState && drawMode === 'select' && customShapes) {
            // ... (Existing Shape Hover Logic) ...
        }

        // --- NEW: Road & Facility Hover (Only if not interacting with shapes) ---
        if (!interactionState && hoveredShapeIndex === -1) {
            const { x: mx, y: my } = toLocalCoords(e.clientX, e.clientY);
            // 1. Check Roads (Proximity to line segments)
            let foundRoad = null;
            if (roads) {
                // We need to project road points to check distance in screen space (pixels) or meters
                // Pixel space is easier for "hover radius"
                const hoverRadius = 6 / zoom; // 6px radius

                for (const r of roads) {
                    const road = r as any;
                    if (!road.geometry || !road.geometry.coordinates) continue;
                    const coords = road.geometry.coordinates; // [[lng, lat], ...]

                    for (let i = 0; i < coords.length - 1; i++) {
                        const p1 = project(coords[i][1], coords[i][0]);
                        const p2 = project(coords[i + 1][1], coords[i + 1][0]);

                        // Distance from point (mx, my) to segment p1-p2
                        const A = mx - p1.x;
                        const B = my - p1.y;
                        const C = p2.x - p1.x;
                        const D = p2.y - p1.y;

                        const dot = A * C + B * D;
                        const lenSq = C * C + D * D;
                        let param = -1;
                        if (lenSq !== 0) param = dot / lenSq;

                        let xx, yy;

                        if (param < 0) {
                            xx = p1.x;
                            yy = p1.y;
                        } else if (param > 1) {
                            xx = p2.x;
                            yy = p2.y;
                        } else {
                            xx = p1.x + param * C;
                            yy = p1.y + param * D;
                        }

                        const dx = mx - xx;
                        const dy = my - yy;
                        const dist = Math.sqrt(dx * dx + dy * dy);

                        if (dist < hoverRadius) {
                            foundRoad = { id: road.id, name: road.name || 'Unnamed Road', pcu: road.properties?.pcu || 0 };
                            break;
                        }
                    }
                    if (foundRoad) break;
                }
            }
            setHoveredRoad(foundRoad);

            // 2. Check Facilities (Footprints)
            let foundFacility = null;
            if (!foundRoad && context?.pois) { // Prioritize roads, then facilities
                for (const poi of context.pois) {
                    // Check main footprint if exists
                    if (context.footprints) {
                        // Find footprint matching this POI? 
                        // Actually footprints might be separate. Let's check generic footprints or simplified POI bounds.
                        // For now, let's use the POI coord with a radius of ~20m
                        const p = project(poi.coords.lat, poi.coords.lng);
                        const dist = Math.sqrt(Math.pow(mx - p.x, 2) + Math.pow(my - p.y, 2));
                        if (dist < 10 / zoom) { // Hover near icon
                            foundFacility = { name: poi.name, center: p };
                        }
                    }
                    // ALso check actual footprint polygons if mapped
                    if (context.footprints) {
                        // Simple Point-in-Polygon for each footprint
                        for (const fp of context.footprints) {
                            // .. implementation details ...
                            // Simplified: just check center/bounds for now as users request was "footprints highlighted"
                            // Assuming context.footprints have a 'name' or linked ID. If not, we might assume spatial join.
                            // Let's rely on simple highlight for now if no strict link.

                            // Actually, let's do a strict Point-in-Polygon check for footprints
                            const polyPoints = fp.points.map(gp => project(gp.lat, gp.lng));

                            // Ray casting algo
                            let inside = false;
                            for (let i = 0, j = polyPoints.length - 1; i < polyPoints.length; j = i++) {
                                const xi = polyPoints[i].x, yi = polyPoints[i].y;
                                const xj = polyPoints[j].x, yj = polyPoints[j].y;

                                const intersect = ((yi > my) !== (yj > my))
                                    && (mx < (xj - xi) * (my - yi) / (yj - yi) + xi);
                                if (intersect) inside = !inside;
                            }

                            if (inside) {
                                foundFacility = { name: fp.name || 'Building', footprint: fp, center: { x: mx, y: my } };
                                break;
                            }
                        }
                    }
                }
            }
            setHoveredFacility(foundFacility);
        } else {
            setHoveredRoad(null);
            setHoveredFacility(null);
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

            // FIX: Use zoom-aware threshold (e.g., 5 pixels on screen)
            if (w * zoom > 5 && h * zoom > 5) {
                onShapeAdd({
                    type: drawMode,
                    x, y, w, h,
                    geo: { lat: centerLat, lng: centerLng, width: widthMeters, height: heightMeters },
                    rotation: 0
                });
            }
            setDraftShape(null);
            setIsDrawing(false);
        }

        // Always reset interaction state on mouse up
        setInteractionState(null);

        // Handle Facility Selection (Click)
        if (!isDrawing && !interactionState && !draftShape && drawMode === 'select' && onFacilitySelect) {
            // Check if we didn't drag much (simple click)
            // simplified: we just check hoveredFacility because if we were dragging, hoveredFacility might have changed or we are moving a shape.
            // If we are hovering a shape, `hoveredShapeIndex` is set, so `hoveredFacility` is likely null.
            if (hoveredFacility) {
                onFacilitySelect(hoveredFacility);
            } else if (hoveredShapeIndex === -1 && (!hoveredRoad)) {
                // Deselect if clicking empty space (and not hovering road/shape)
                // But be careful not to deselect when finishing a polyline or other operations.
                // Checking `lastMousePos` distance would be better but `hoveredFacility` existence is a strong enough proxy for intent here.
                // let's explicitly deselect if clicking on "nothing"
                onFacilitySelect(null);
            }
        }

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

        // NEW: Expand bounds for walkability polygon to ensure projection accuracy
        if (walkabilityPolygon && walkabilityPolygon.length > 0) {
            walkabilityPolygon.forEach(p => {
                minLat = Math.min(minLat, p.lat);
                maxLat = Math.max(maxLat, p.lat);
                minLng = Math.min(minLng, p.lng);
                maxLng = Math.max(maxLng, p.lng);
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
        if (!bounds || dimensions.width === 0 || dimensions.height === 0) return { lat: 0, lng: 0 };
        const lng = (x / dimensions.width) * (bounds.maxLng - bounds.minLng) + bounds.minLng;
        const lat = bounds.minLat + ((dimensions.height - y) / dimensions.height) * (bounds.maxLat - bounds.minLat);
        return { lat, lng };
    };

    // --- WIND SIMULATION LOGIC ---
    // Obstacle calculation for wind
    const obstacles = useMemo(() => {
        const obs: { cx: number, cy: number, r: number, points?: any[] }[] = [];
        if (!bounds || dimensions.width === 0) return obs;

        if (context?.footprints) {
            context.footprints.forEach(f => {
                let sumX = 0, sumY = 0;
                const pts = f.points.map(p => project(p.lat, p.lng));
                pts.forEach(p => { sumX += p.x; sumY += p.y; });
                const cx = sumX / pts.length;
                const cy = sumY / pts.length;
                let maxR = 0;
                pts.forEach(p => {
                    const d = Math.sqrt(Math.pow(p.x - cx, 2) + Math.pow(p.y - cy, 2));
                    if (d > maxR) maxR = d;
                });
                obs.push({ cx, cy, r: maxR, points: pts });
            });
        }
        if (customShapes) {
            customShapes.forEach(s => {
                if (s.geo) {
                    const cp = project(s.geo.lat, s.geo.lng);
                    const r = ((s.geo.width || 20) / 2) * (dimensions.width / ((bounds.maxLng - bounds.minLng) * 111320));
                    obs.push({ cx: cp.x, cy: cp.y, r });
                }
            });
        }
        return obs;
    }, [context?.footprints, customShapes, dimensions, bounds, zoom, offset]);

    useEffect(() => {
        const shouldAnimate = isWindAnalysisEnabled || activeGISLayer === 'wind_micro';

        if (!shouldAnimate || dimensions.width === 0) {
            if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
            return;
        }

        const particleCount = 200;
        if (windParticlesRef.current.length < particleCount) {
            const arr = [];
            for (let i = 0; i < particleCount; i++) {
                arr.push({
                    x: Math.random() * dimensions.width,
                    y: Math.random() * dimensions.height,
                    vx: 0,
                    vy: 0,
                    alpha: Math.random(),
                    life: Math.random() * 100
                });
            }
            windParticlesRef.current = arr;
        }

        const animate = () => {
            const radWind = (windDirection - 90) * Math.PI / 180;
            const baseVx = Math.cos(radWind) * windSpeed * 0.5;
            const baseVy = Math.sin(radWind) * windSpeed * 0.5;

            windParticlesRef.current.forEach(p => {
                let vx = baseVx;
                let vy = baseVy;

                obstacles.forEach(obs => {
                    const dx = p.x - obs.cx;
                    const dy = p.y - obs.cy;
                    const distSq = dx * dx + dy * dy;
                    const minDistSq = Math.pow(obs.r + 10, 2);

                    if (distSq < minDistSq) {
                        const dist = Math.sqrt(distSq);
                        const force = (1 - dist / (obs.r + 10));
                        vx += (dx / dist) * force * windSpeed;
                        vy += (dy / dist) * force * windSpeed;
                        vx *= 1.2;
                        vy *= 1.2;
                    }

                    const dot = (dx * baseVx + dy * baseVy) / (distSq || 1);
                    if (dot > 0.5 && distSq < minDistSq * 2.5) {
                        const rotX = -dy;
                        const rotY = dx;
                        vx += (rotX / Math.sqrt(distSq)) * 0.5 * windSpeed;
                        vy += (rotY / Math.sqrt(distSq)) * 0.5 * windSpeed;
                    }
                });

                p.x += vx;
                p.y += vy;
                p.vx = vx;
                p.vy = vy;
                p.life -= 0.5;

                if (p.x < -50 || p.x > dimensions.width + 50 || p.y < -50 || p.y > dimensions.height + 50 || p.life < 0) {
                    p.life = 50 + Math.random() * 50;
                    if (Math.abs(baseVx) > Math.abs(baseVy)) {
                        p.x = baseVx > 0 ? -10 : dimensions.width + 10;
                        p.y = Math.random() * dimensions.height;
                    } else {
                        p.x = Math.random() * dimensions.width;
                        p.y = baseVy > 0 ? -10 : dimensions.height + 10;
                    }
                    p.vx = baseVx;
                    p.vy = baseVy;
                }
            });

            animationFrameRef.current = requestAnimationFrame(animate);
        };

        animate();
        return () => {
            if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
        };
    }, [isWindAnalysisEnabled, activeGISLayer, windDirection, windSpeed, obstacles, zoom, dimensions]);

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
        // Canvas Drawing Logic
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [site, width, height, initialView]);

    // Canvas Drawing Logic
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas || !bounds || !site || width === 0 || height === 0) return;


        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) return;

        // Setup high-DPI
        const canvasDpr = window.devicePixelRatio || 1;
        canvas.width = width * canvasDpr;
        canvas.height = height * canvasDpr;
        ctx.scale(canvasDpr, canvasDpr);
        canvas.style.width = `${width} px`;
        canvas.style.height = `${height} px`;

        // Clear background
        ctx.fillStyle = '#111111';
        ctx.fillRect(0, 0, width, height);

        // --- WORLD SPACE PASS ---
        ctx.save();
        ctx.translate(width / 2 + offset.x, height / 2 + offset.y);
        ctx.scale(zoom, zoom);
        ctx.translate(-width / 2, -height / 2);


        const drawPathW = (points: { lat: number, lng: number }[]) => {
            if (points.length < 2) return;
            ctx.beginPath();
            const start = project(points[0].lat, points[0].lng);
            ctx.moveTo(start.x, start.y);
            for (let i = 1; i < points.length; i++) {
                const p = project(points[i].lat, points[i].lng);
                ctx.lineTo(p.x, p.y);
            }
        };

        // --- ENVIRONMENTAL LAYERS ---
        // a. Shadows
        const drawShadows = () => {
            if (sunPos.altitude <= 0 || !context?.footprints || !bounds) return;

            const radAlt = sunPos.altitude * Math.PI / 180;
            const radAz = sunPos.azimuth * Math.PI / 180;
            const shadowLenFactor = 1 / Math.tan(radAlt);

            // Independent Scale factor for meters to pixels (Lat vs Lng)
            const metersPerDegreeLat = 111320;
            const midLat = (bounds.minLat + bounds.maxLat) / 2;
            const metersPerDegreeLng = 111320 * Math.cos(midLat * Math.PI / 180);

            const pixelsPerDegreeLat = height / (bounds.maxLat - bounds.minLat);
            const pixelsPerDegreeLng = width / (bounds.maxLng - bounds.minLng);

            const ppmLat = pixelsPerDegreeLat / metersPerDegreeLat;
            const ppmLng = pixelsPerDegreeLng / metersPerDegreeLng;

            const sDX = -Math.sin(radAz) * shadowLenFactor * ppmLng;
            const sDY = Math.cos(radAz) * shadowLenFactor * ppmLat;

            ctx.fillStyle = 'rgba(0, 0, 0, 0.4)'; // Darker, translucent shadows

            const drawExtrudedShadow = (points: { lat: number, lng: number }[], h: number) => {
                if (!points || points.length < 3) return;

                // Calculate all vertices: Base vs Shadow Tip
                const basePts = points.map(p => project(p.lat, p.lng));
                const shadowPts = basePts.map(p => ({ x: p.x + sDX * h, y: p.y + sDY * h }));

                // Draw Base Shadow (The Roof Projected on Ground)
                ctx.beginPath();
                shadowPts.forEach((p, i) => {
                    if (i === 0) ctx.moveTo(p.x, p.y);
                    else ctx.lineTo(p.x, p.y);
                });
                ctx.closePath();
                ctx.fill();

                // Draw Connecting Side Quads (to make it solid)
                // For each edge, connect base edge to shadow edge
                for (let i = 0; i < basePts.length; i++) {
                    const next = (i + 1) % basePts.length;
                    ctx.beginPath();
                    ctx.moveTo(basePts[i].x, basePts[i].y);
                    ctx.lineTo(shadowPts[i].x, shadowPts[i].y);
                    ctx.lineTo(shadowPts[next].x, shadowPts[next].y);
                    ctx.lineTo(basePts[next].x, basePts[next].y);
                    ctx.closePath();
                    ctx.fill();
                }
            };

            // Site building (if exists)
            if (site) {
                const sH = 15; // Assume 15m for site massing if not specified
                drawExtrudedShadow(site.points, sH);
            }

            // Context footprints
            context.footprints.forEach(f => {
                const h = typeof f.height === 'number' ? f.height : (typeof f.levels === 'number' ? f.levels * 3.5 : 10);
                drawExtrudedShadow(f.points, h);
            });
        };
        drawShadows();

        // b. Wind Analysis (Particle Trails)
        const drawWindLayer = () => {
            if (!isWindAnalysisEnabled && activeGISLayer !== 'wind_micro') return;

            // Clip to Site Area (Circular)
            if (site && site.points.length > 2) {
                const center = project(site.center.lat, site.center.lng);

                // Calculate max radius from center to any site point
                let maxDist = 0;
                site.points.forEach(p => {
                    const pp = project(p.lat, p.lng);
                    const dist = Math.sqrt(Math.pow(pp.x - center.x, 2) + Math.pow(pp.y - center.y, 2));
                    if (dist > maxDist) maxDist = dist;
                });

                // User requested "Same radius as POI and Roads" - likely implying a generic context influence radius.
                // But specifically "Within Site Boundary Area" implies the site's vicinity.
                // We'll use the site's bounding radius + a small buffer to keep it soft but contained.
                const clipRadius = maxDist * 1.2;

                ctx.save();
                ctx.beginPath();
                ctx.arc(center.x, center.y, clipRadius, 0, Math.PI * 2);
                ctx.clip();
            } else {
                ctx.save();
            }
            // Update & Spawn Particles
            // Spawn
            if (windParticlesRef.current.length < 100) {
                // Spawn new particle at random pos within view or site bounds
                // For simplicity, spawn arbitrarily in screen space and project to world, or world space.
                // Let's spawn in world space around the site center
                const center = site ? project(site.center.lat, site.center.lng) : { x: width / 2, y: height / 2 }; // Center in pixels
                const range = 500; // spawn range

                for (let k = 0; k < 5; k++) {
                    // Use global wind parameters if not available in GIS layer
                    // The 'windDirection' acts as prevailing wind.
                    // Convert degrees (Compass: 0=N, 90=E) to Math Rads (0=Right, 90=Down)?
                    // No, usually Math: 0=Right, 90=Down (Canvas Y is down).
                    // Compass 0 (N) -> Up (0, -1). 
                    // Compass 90 (E) -> Right (1, 0).
                    // Math 0 -> Right. Math -90 -> Up.
                    // So MathAngle = (Dir - 90) * (PI/180)
                    const angleRad = (windDirection - 90) * Math.PI / 180;

                    windParticlesRef.current.push({
                        x: center.x + (Math.random() - 0.5) * range,
                        y: center.y + (Math.random() - 0.5) * range,
                        vx: Math.cos(angleRad) * (windSpeed || 5) * 1.0, // adjusted scale
                        vy: Math.sin(angleRad) * (windSpeed || 5) * 1.0,
                        alpha: 0,
                        life: 100 // frames
                    });
                }
            }

            ctx.lineCap = 'round';

            // Update & Draw
            for (let i = windParticlesRef.current.length - 1; i >= 0; i--) {
                const p = windParticlesRef.current[i];
                p.x += p.vx;
                p.y += p.vy; // Note: Y should be -vy if wind dir is standard compass? 
                // Wind dir 0 = North (Up). In canvas Y is Down.
                // If 0 deg = Up, then dy should be -1.
                // Math.sin(0) = 0. Math.cos(0) = 1.
                // We want (0, -1). 
                // So vx = sin(dir), vy = -cos(dir)?
                // Standard Math: 0 deg = Right (1, 0).
                // Compass: 0 deg = North ("Up", 0, -1).
                // Let's assume standard math Angle for now or adjust.
                // If windDirection is degrees clock wise from North?
                // Let's use simple standard math:
                // Angle in radians.

                p.life--;
                if (p.life <= 0) {
                    windParticlesRef.current.splice(i, 1);
                    continue;
                }

                const alpha = Math.min(0.4, p.life / 50) * 0.6;
                ctx.strokeStyle = `rgba(129, 140, 248, ${alpha})`;
                ctx.lineWidth = 1.5 / zoom;

                ctx.beginPath();
                ctx.moveTo(p.x - p.vx * 2, p.y - p.vy * 2);
                ctx.lineTo(p.x, p.y);
                ctx.stroke();
            }

            ctx.restore();
        };
        drawWindLayer();
        // c. H3 Grid Layer
        const drawH3GridLayer = () => {
            if (!showH3Grid || !bounds) return;

            // 1. Heatmap Mode (From Backend Buckets)
            if (context?.h3_buckets && context.h3_buckets.length > 0) {
                ctx.save();
                context.h3_buckets.forEach(bucket => {
                    const intensity = Math.min(bucket.count / 15, 1);
                    // Vibrant Cyan scale
                    const color = `rgba(34, 211, 238, ${0.1 + intensity * 0.5})`;

                    ctx.beginPath();
                    bucket.boundary.forEach((p, i) => {
                        const pp = project(p.lat, p.lng);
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

            // 2. Procedural Grid Mode (Fallback/Visual Aid)
            // Determine resolution based on zoom
            // zoom ~ 1 is native. zoom > 5 might need higher res.
            const res = zoom > 5 ? 10 : 9;

            // Get cells in view - approximate polygon from bounds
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
                        const p = project(lat, lng);
                        if (i === 0) ctx.moveTo(p.x, p.y);
                        else ctx.lineTo(p.x, p.y);
                    });
                    ctx.closePath();

                    // Highlight the center cell if it matches the site's h3_index
                    if (context?.h3_index === cell) {
                        ctx.fillStyle = 'rgba(0, 255, 255, 0.2)';
                        ctx.fill();
                    }

                    ctx.stroke();
                });
            } catch (e) {
                console.warn("H3 Grid Draw Error:", e);
            } finally {
                ctx.restore();
            }
        };
        drawH3GridLayer();

        // GIS Layers Implementation (Phase 2)
        const drawGISLayers = () => {
            if (!activeGISLayer || !gisLayers || !bounds) return;

            // 1. Urban Heat Island (UHI)
            if (activeGISLayer === 'uhi' && gisLayers.uhi) {
                const { grid, bounds: uhiBounds, legend } = gisLayers.uhi;
                const rows = grid.length;
                const cols = grid[0].length;
                const dLat = (uhiBounds.max_lat - uhiBounds.min_lat) / rows;
                const dLng = (uhiBounds.max_lng - uhiBounds.min_lng) / cols;

                ctx.save();
                ctx.globalAlpha = 0.6;
                for (let i = 0; i < rows; i++) {
                    for (let j = 0; j < cols; j++) {
                        const cellLat = uhiBounds.min_lat + i * dLat;
                        const cellLng = uhiBounds.min_lng + j * dLng;
                        const p1 = project(cellLat, cellLng);
                        const p2 = project(cellLat + dLat, cellLng + dLng);

                        const temp = grid[i][j];
                        // Simple color interpolation for heat
                        let color = '#ffcc00';
                        if (temp < 25) color = '#00ffcc';
                        else if (temp > 32) color = '#ff3300';

                        ctx.fillStyle = color;
                        ctx.fillRect(p1.x, p2.y, p2.x - p1.x, p1.y - p2.y);
                    }
                }

                // Legend
                if (legend) {
                    ctx.save();
                    ctx.translate(20, 20); // Relative to world space? No, screen space would be better but this is world pass.
                    // Actually let's draw legend in a screen-space effect if possible, but for now world space near site.
                    ctx.restore();
                }
                ctx.restore();
            }

            // 2. Wind Microclimate (Animated Vectors)
            if (activeGISLayer === 'wind_micro' && gisLayers.wind_micro) {
                const { vectors } = gisLayers.wind_micro;
                ctx.save();
                const time = Date.now() / 50; // Animation time factor

                vectors.forEach((v: any) => {
                    const p = project(v.lat, v.lng);
                    const angle = (v.direction - 90) * Math.PI / 180;
                    const len = (v.speed * 4) / zoom; // Increased length for visibility

                    ctx.strokeStyle = '#00d4ff';
                    ctx.lineWidth = 2 / zoom;

                    // Animate dash offset
                    ctx.setLineDash([5, 5]);
                    ctx.lineDashOffset = -time * (v.speed / 5); // Speed dependent animation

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
                    ctx.fillStyle = '#white';
                    ctx.fill();
                });
                ctx.restore();
            }

            // 3. Subsurface (Risk Zones)
            if (activeGISLayer === 'subsurface' && gisLayers.subsurface) {
                const risk = gisLayers.subsurface.liquefaction_risk;
                // Use a more vibrant color scheme and fill the entire bounding box if site is missing (fallback)
                // But primarily highlight the site
                const color = risk === 'High' ? 'rgba(239, 68, 68, 0.4)' : (risk === 'Moderate' ? 'rgba(234, 179, 8, 0.4)' : 'rgba(34, 197, 94, 0.4)');
                const stroke = risk === 'High' ? '#ef4444' : (risk === 'Moderate' ? '#eab308' : '#22c55e');

                if (site && site.points.length > 2) {
                    ctx.save();
                    drawPathW(site.points);
                    ctx.fillStyle = color;
                    ctx.fill();

                    // Add hatched pattern overlay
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
                    const center = project(site.center.lat, site.center.lng);
                    ctx.fillStyle = '#fff';
                    ctx.font = `bold ${14 / zoom}px Inter`;
                    ctx.textAlign = 'center';
                    ctx.fillText(`${risk.toUpperCase()} RISK`, center.x, center.y);
                    ctx.font = `${10 / zoom}px Inter`;
                    ctx.fillText("LIQUEFACTION ZONE", center.x, center.y + 15 / zoom);

                    ctx.restore();
                }
            }
        };
        drawGISLayers();

        // Section Line Visualization
        const drawSectionDrawing = () => {
            if (drawMode === 'polyline' && draftPolyline.length > 0) {
                ctx.save();

                // Draw Rubber Band to Mouse
                if (mousePos) {
                    ctx.strokeStyle = activeGISLayer === 'section' ? '#a855f7' : '#3b82f6';
                    ctx.lineWidth = 1.5 / zoom;
                    ctx.setLineDash([5, 5]);

                    const { x: adX, y: adY } = toLocalCoords(mousePos.x, mousePos.y);

                    ctx.beginPath();
                    ctx.moveTo(draftPolyline[draftPolyline.length - 1].x, draftPolyline[draftPolyline.length - 1].y);
                    ctx.lineTo(adX, adY);
                    ctx.stroke();
                }

                // Draw existing segments
                ctx.strokeStyle = activeGISLayer === 'section' ? '#a855f7' : '#3b82f6';
                ctx.lineWidth = 2.5 / zoom;
                ctx.setLineDash([]);
                ctx.lineJoin = 'round';
                ctx.lineCap = 'round';

                ctx.beginPath();
                ctx.moveTo(draftPolyline[0].x, draftPolyline[0].y);
                for (let i = 1; i < draftPolyline.length; i++) {
                    ctx.lineTo(draftPolyline[i].x, draftPolyline[i].y);
                }
                ctx.stroke();

                // Draw Points (Markers)
                draftPolyline.forEach((p, idx) => {
                    const isFirst = idx === 0;

                    // Outer Glow
                    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, (isFirst ? 6 : 4) / zoom, 0, Math.PI * 2);
                    ctx.fill();

                    // Inner Dot
                    ctx.fillStyle = activeGISLayer === 'section' ? '#a855f7' : '#3b82f6';
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, (isFirst ? 4 : 2) / zoom, 0, Math.PI * 2);
                    ctx.fill();

                    // Label
                    ctx.fillStyle = 'white';
                    ctx.strokeStyle = 'black';
                    ctx.lineWidth = 2 / zoom;
                    ctx.font = `bold ${10 / zoom}px sans-serif`;
                    const label = isFirst ? "A" : String.fromCharCode(65 + idx);
                    ctx.strokeText(label, p.x + 8 / zoom, p.y - 12 / zoom);
                    ctx.fillText(label, p.x + 8 / zoom, p.y - 12 / zoom);
                });

                ctx.restore();
            }
        };
        // drawSectionDrawing(); // Moved to later in loop

        // 7. Permanent Section Line
        if (sectionLine && sectionLine.points && sectionLine.points.length >= 2) {
            ctx.save();
            ctx.strokeStyle = '#a855f7';
            ctx.lineWidth = 3 / zoom;

            ctx.beginPath();
            const start = project(sectionLine.points[0].lat, sectionLine.points[0].lng);
            ctx.moveTo(start.x, start.y);

            sectionLine.points.slice(1).forEach(pt => {
                const p = project(pt.lat, pt.lng);
                ctx.lineTo(p.x, p.y);
            });
            ctx.stroke();

            // Start/End Markers for Finished Line
            const p1 = project(sectionLine.points[0].lat, sectionLine.points[0].lng);
            const pEnd = project(sectionLine.points[sectionLine.points.length - 1].lat, sectionLine.points[sectionLine.points.length - 1].lng);

            ctx.fillStyle = '#a855f7';
            ctx.beginPath();
            ctx.arc(p1.x, p1.y, 5 / zoom, 0, Math.PI * 2);
            ctx.arc(pEnd.x, pEnd.y, 5 / zoom, 0, Math.PI * 2);
            ctx.fill();

            ctx.font = `bold ${14 / zoom}px Orbitron`;
            ctx.fillText("A", p1.x - 10 / zoom, p1.y - 10 / zoom);
            ctx.fillText("A'", pEnd.x + 10 / zoom, pEnd.y - 10 / zoom);
            ctx.restore();
        }



        // 1. Noise/Major Roads (Glow)
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        roads.forEach(road => {
            if (road.category === 'Highway' || road.category === 'Arterial' || (road.estimated_capacity || 0) > 1500) {
                drawPathW(road.points);
                ctx.strokeStyle = '#f97316';
                ctx.lineWidth = road.category === 'Highway' ? 20 : 10;
                ctx.globalAlpha = 0.1;
                ctx.stroke();
            }
        });
        ctx.globalAlpha = 1.0;

        // 2. Roads
        roads.forEach(road => {
            drawPathW(road.points);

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
                // Network Analysis Visualization
                const centrality = road.centrality || 0;
                // Color scale: Blue (low) -> Cyan -> Lime -> Red (High)
                // Or simplified: Dark Blue -> Bright Cyan for centrality
                if (centrality > 0.6) {
                    strokeStyle = `hsl(${10 + (1 - centrality) * 20}, 90 %, 60 %)`; // Red/Orange for hubs
                    lineWidth = 3 / zoom;
                } else if (centrality > 0.2) {
                    strokeStyle = `hsl(${160 + centrality * 40}, 80 %, 60 %)`; // Cyan/Teal
                    lineWidth = 2 / zoom;
                } else {
                    strokeStyle = '#1e3a8a'; // Dark blue for low centrality
                    lineWidth = 1 / zoom;
                    alpha = 0.5;
                }

                if (isHovered) {
                    shadowBlur = 10;
                    lineWidth *= 1.5;
                    strokeStyle = '#fff';
                }
            } else {
                // Standard Visualization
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

        // 3. Grain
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
        }

        // 4. Context Footprints
        if (context?.footprints) {
            const showMorphology = useAnalysisStore.getState().showMorphology;
            const morphologyMode = useAnalysisStore.getState().morphologyMode;
            const morphologyYear = useAnalysisStore.getState().morphologyYear;

            context.footprints.forEach(fp => {
                if (fp.points && fp.points.length > 2) {
                    // --- Historical Filtering ---
                    let year = 0;
                    const fpData = fp as any;
                    if (fpData.year_built) {
                        const match = String(fpData.year_built).match(/(\d{4})/);
                        if (match) year = parseInt(match[0]);
                    }

                    if (showMorphology && morphologyMode === 'age' && morphologyYear && year > morphologyYear) {
                        return; // Skip buildings from the future
                    }
                    // ----------------------------

                    drawPathW(fp.points);
                    const isSelected = highlightedPoiName && (fp.name === highlightedPoiName);

                    let fillColor = '#222';
                    let strokeColor = '#333';
                    let lineWidth = 1;

                    if (showMorphology) {
                        if (morphologyMode === 'type') {
                            const type = (fpData.type || 'yes').toLowerCase();
                            const use = (fpData.use || '').toLowerCase();

                            if (type.includes('residential') || type.includes('apartment') || type.includes('house')) fillColor = '#fbbf24';
                            else if (type.includes('commercial') || type.includes('retail') || type.includes('shop') || use.includes('shop')) fillColor = '#f87171';
                            else if (type.includes('office')) fillColor = '#60a5fa';
                            else if (type.includes('industrial') || type.includes('warehouse')) fillColor = '#a855f7';
                            else if (type.includes('school') || type.includes('university') || type.includes('education')) fillColor = '#34d399';
                            else if (type.includes('civic') || type.includes('public')) fillColor = '#94a3b8';

                            strokeColor = 'rgba(255,255,255,0.1)';
                        } else if (morphologyMode === 'age') {
                            if (year === 0) fillColor = '#444';
                            else if (year < 1900) fillColor = '#78350f';
                            else if (year < 1940) fillColor = '#b45309';
                            else if (year < 1980) fillColor = '#71717a';
                            else fillColor = '#3b82f6';

                            strokeColor = 'rgba(255,255,255,0.05)';
                        } else if (morphologyMode === 'typology') {
                            const typo = (fpData.typology || 'Interior');
                            if (typo === 'Corner') fillColor = '#c084fc';
                            else if (typo === 'Through') fillColor = '#f472b6';
                            else fillColor = '#818cf8'; // Interior

                            strokeColor = 'rgba(255,255,255,0.1)';
                        }
                    }

                    if (isSelected) {
                        ctx.fillStyle = showMorphology ? fillColor : 'rgba(16, 185, 129, 0.4)';
                        ctx.strokeStyle = '#10b981';
                        ctx.lineWidth = 2 / zoom;
                    } else {
                        ctx.fillStyle = fillColor;
                        ctx.strokeStyle = strokeColor;
                        ctx.lineWidth = lineWidth;
                    }

                    ctx.fill();
                    ctx.stroke();
                }
            });
        }

        // 5. Site Boundary
        if (site) {
            drawPathW(site.points);
            ctx.closePath();
            ctx.fillStyle = 'rgba(255, 255, 255, 0.08)'; // Very subtle white fill
            ctx.strokeStyle = '#ffffff'; // White boundary per user request
            ctx.lineWidth = 2.5 / zoom;
            ctx.setLineDash([5, 5]);
            ctx.fill();
            ctx.stroke();
            ctx.setLineDash([]);

            // Walkability Polygon (New Layer)
            if (walkabilityPolygon && walkabilityPolygon.length > 2) {
                drawPathW(walkabilityPolygon);
                ctx.closePath();
                ctx.fillStyle = 'rgba(34, 197, 94, 0.15)'; // Green-500 low opacity
                ctx.strokeStyle = '#22c55e';
                ctx.lineWidth = 2 / zoom;
                ctx.setLineDash([]);
                ctx.fill();
                ctx.stroke();
            }

            // POI Icons
            if (context?.pois) {
                context.pois.forEach(poi => {
                    const p = project(poi.coords.lat, poi.coords.lng);
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, 2 / zoom, 0, Math.PI * 2);
                    const isHighlighted = highlightedPoiName === poi.name;
                    ctx.fillStyle = isHighlighted ? '#ffffff' : (poi.type === 'leisure' ? '#4ade80' : poi.type === 'amenity' ? '#f472b6' : '#94a3b8');
                    if (isHighlighted) {
                        ctx.shadowColor = '#fff'; ctx.shadowBlur = 8; ctx.fill(); ctx.shadowBlur = 0;
                    } else {
                        ctx.fill();
                    }
                });
            }
        }

        // 6. Custom Shapes Geometry
        if (customShapes) {
            customShapes.forEach((shape, index) => {
                const isActive = (selectedShapeIndex === index || hoveredShapeIndex === index);
                ctx.strokeStyle = isActive ? '#fff' : 'rgba(59, 130, 246, 0.8)';
                ctx.fillStyle = isActive ? 'rgba(59, 130, 246, 0.15)' : 'rgba(59, 130, 246, 0.05)';
                ctx.lineWidth = 1 / zoom;

                if (shape.type === 'square' || shape.type === 'slice' || shape.type === 'circle' || shape.type === 'triangle') {
                    let { x, y, w, h, rotation = 0, geo } = shape;

                    if (shape.type === 'slice') {
                        ctx.setLineDash([8, 6]); ctx.strokeStyle = '#ef4444';
                    }

                    // Suggestion Styling
                    if (shape.isSuggestion) {
                        ctx.setLineDash([4, 3]); // Dashed for suggestions
                    }

                    // SubType Styling Overrides
                    if (shape.subType === 'plaza') {
                        ctx.fillStyle = shape.color || '#fbbf24';
                        ctx.strokeStyle = '#fff';
                        if (shape.opacity) ctx.globalAlpha = shape.opacity;
                    }
                    if (shape.subType === 'service') {
                        ctx.fillStyle = shape.color || '#64748b';
                        ctx.setLineDash([2, 2]);
                        if (shape.opacity) ctx.globalAlpha = shape.opacity;
                    }
                    if (geo) {
                        const midLat = (bounds.minLat + bounds.maxLat) / 2;
                        const mppX = ((bounds.maxLng - bounds.minLng) / width) * 111320 * Math.cos(midLat * Math.PI / 180);
                        const mppY = ((bounds.maxLat - bounds.minLat) / height) * 111320;
                        w = geo.width / mppX; h = geo.height / mppY;
                        const cp = project(geo.lat, geo.lng);
                        x = cp.x - w / 2; y = cp.y - h / 2;
                    }
                    ctx.save();
                    const cx = x + w / 2, cy = y + h / 2;
                    ctx.translate(cx, cy); ctx.rotate((rotation * Math.PI) / 180); ctx.translate(-cx, -cy);
                    if (shape.type === 'circle') {
                        ctx.beginPath(); ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.stroke(); ctx.fill();
                    } else if (shape.type === 'triangle') {
                        ctx.beginPath(); ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.closePath(); ctx.stroke(); ctx.fill();
                    } else {
                        ctx.strokeRect(x, y, w, h); ctx.fillRect(x, y, w, h);
                    }
                    if (isActive && drawMode === 'select') {
                        const hx = x + w / 2, hy = y - 20 / zoom, r = 6 / zoom;
                        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1 / zoom;
                        ctx.beginPath(); ctx.moveTo(x + w / 2, y); ctx.lineTo(hx, hy); ctx.stroke();
                        ctx.beginPath(); ctx.arc(hx, hy, r, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fill(); ctx.stroke();
                        const drawnC = (cx: number, cy: number) => { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(cx, cy, 3 / zoom, 0, Math.PI * 2); ctx.fill(); };
                        drawnC(x, y); drawnC(x + w, y); drawnC(x + w, y + h); drawnC(x, y + h);
                    }
                    ctx.restore();
                    ctx.setLineDash([]);
                } else if (shape.type === 'landscape' && shape.geoPoints) {
                    // RENDER LANDSCAPE / BUFFER
                    const pts = shape.geoPoints.map((gp: any) => project(gp.lat, gp.lng));
                    if (pts.length > 1) {
                        ctx.beginPath();
                        ctx.moveTo(pts[0].x, pts[0].y);
                        pts.slice(1).forEach((p: any) => ctx.lineTo(p.x, p.y));

                        // Buffer is usually a thick line (strip)
                        ctx.lineCap = 'round';
                        ctx.strokeStyle = shape.color || '#4ade80';
                        ctx.lineWidth = (10 / zoom); // 10m approx?
                        ctx.globalAlpha = shape.opacity || 0.6;
                        ctx.stroke();

                        // Texture?
                        ctx.setLineDash([2, 4]);
                        ctx.strokeStyle = '#fff';
                        ctx.lineWidth = 1;
                        ctx.stroke();
                        ctx.setLineDash([]);
                        ctx.globalAlpha = 1.0;
                    }
                } else if (shape.type === 'flow_line' && shape.geoPoints) {
                    const pts = shape.geoPoints.map((gp: any) => project(gp.lat, gp.lng));
                    if (pts.length > 1) {
                        ctx.beginPath();
                        ctx.moveTo(pts[0].x, pts[0].y);
                        pts.slice(1).forEach((p: any) => ctx.lineTo(p.x, p.y));

                        ctx.strokeStyle = shape.color || '#a78bfa';
                        ctx.lineWidth = 1.5 / zoom;
                        ctx.globalAlpha = shape.opacity || 0.6;
                        ctx.stroke();
                        ctx.globalAlpha = 1.0;
                    }
                } else if (shape.type === 'polyline' && (shape.points || shape.geoPoints)) {
                    let pts = shape.points;
                    // convert geoPoints if needed (re-projection handled by engine usually, but let's be safe)
                    if (!pts && shape.geoPoints) {
                        // On the fly projection for stateless rendering
                        pts = shape.geoPoints.map((gp: any) => project(gp.lat, gp.lng));
                    }

                    if (pts && pts.length > 1) {
                        ctx.beginPath();
                        ctx.moveTo(pts[0].x, pts[0].y);
                        pts.slice(1).forEach((p: any) => ctx.lineTo(p.x, p.y));
                        ctx.stroke();
                        // Only fill if it looks closed or is a path
                        if (shape.type === 'path' || (pts.length > 2 && pts[0].x === pts[pts.length - 1].x)) {
                            ctx.fillStyle = shape.color || 'rgba(59, 130, 246, 0.1)';
                            ctx.fill();
                        }

                        if (drawMode === 'select' && isActive) {
                            ctx.fillStyle = '#fff';
                            pts.forEach((p: any) => { ctx.beginPath(); ctx.arc(p.x, p.y, 2 / zoom, 0, Math.PI * 2); ctx.fill(); });
                        }
                    }
                } else if (shape.type === 'void' && shape.geoPoints) {
                    // RENDER VOID / SUBTRACTED SPACE
                    const pts = shape.geoPoints.map((gp: any) => project(gp.lat, gp.lng));
                    if (pts.length > 2) {
                        ctx.beginPath();
                        ctx.moveTo(pts[0].x, pts[0].y);
                        pts.slice(1).forEach((p: any) => ctx.lineTo(p.x, p.y));
                        ctx.closePath();

                        if (shape.holes) {
                            shape.holes.forEach((hole: any[]) => {
                                const hPts = hole.map((gp: any) => project(gp.lat, gp.lng));
                                if (hPts.length > 2) {
                                    ctx.moveTo(hPts[0].x, hPts[0].y);
                                    hPts.slice(1).forEach((p: any) => ctx.lineTo(p.x, p.y));
                                    ctx.closePath();
                                }
                            });
                        }

                        // Updated Void Color: Subtler or Transparent
                        if ((shape.opacity || 0) > 0.1) {
                            ctx.fillStyle = shape.color || 'rgba(0,0,0,0.4)';
                            ctx.globalAlpha = shape.opacity || 0.4;
                            ctx.fill('evenodd');
                        }

                        // Subtle dashed border
                        ctx.strokeStyle = 'rgba(255,255,255,0.15)';
                        ctx.lineWidth = 0.5 / zoom;
                        ctx.setLineDash([4 / zoom, 4 / zoom]);
                        ctx.stroke();
                        ctx.setLineDash([]);
                        ctx.globalAlpha = 1.0;
                    }
                } else if (shape.isSuggestion && shape.subType === 'path' && shape.type === 'polyline') {
                    // HATCHED PASSAGE RENDER
                    let pts = shape.points;
                    if (!pts && shape.geoPoints) {
                        pts = shape.geoPoints.map((gp: any) => project(gp.lat, gp.lng));
                    }

                    if (pts && pts.length > 1) {
                        // Scale width from meters to world units
                        // We stored 'gap width' in geo.height
                        let lineWidth = 2 / zoom; // fallback
                        if (shape.geo?.height) {
                            const mppY = ((bounds.maxLat - bounds.minLat) / height) * 111320;
                            lineWidth = shape.geo.height / mppY;
                        }

                        ctx.lineCap = 'butt';
                        ctx.beginPath();
                        ctx.moveTo(pts[0].x, pts[0].y);
                        pts.slice(1).forEach((p: any) => ctx.lineTo(p.x, p.y));

                        // Base Fill (semi-transparent)
                        ctx.strokeStyle = shape.color || '#e2e8f0';
                        ctx.lineWidth = lineWidth;
                        ctx.globalAlpha = 0.3;
                        ctx.stroke();

                        // Hatch Pattern (Dashed white overlay)
                        ctx.globalAlpha = 0.6;
                        ctx.strokeStyle = '#fff';
                        ctx.lineWidth = 0.5 / zoom;
                        // Draw perpendicular hatches? Too complex for simple line stroke. 
                        // Just use diagonal line pattern on the stroke? 
                        // We can simulate simple texture by using a custom dash or just simple cross-hatch strokes?
                        // Let's settle for a clean dashed outline or center line for now, 
                        // implementing full hatching requires a pattern fill which implies a polygon.
                        // But for paths we have a line.
                        // Simpler: Dashed center line
                        ctx.setLineDash([1 / zoom, 2 / zoom]);
                        ctx.stroke();
                        ctx.setLineDash([]);
                        ctx.globalAlpha = 1.0;
                    }
                } else if (shape.isSuggestion && shape.subType === 'access') {
                    // ACCESS POINT MARKER (Refined Triangle Pointing Inward)
                    if (shape.geo) {
                        const cp = project(shape.geo.lat, shape.geo.lng);
                        const size = (shape.geo.width || 12) / zoom; // Smaller size

                        ctx.save();
                        ctx.translate(cp.x, cp.y);

                        // Use Normal for rotation if available
                        if (shape.normal) {
                            const angle = Math.atan2(shape.normal.y, shape.normal.x);
                            ctx.rotate(angle + Math.PI / 2); // Triangle points UP by default, so align to normal
                        }

                        ctx.beginPath();
                        ctx.moveTo(0, -size / 2); // Tip
                        ctx.lineTo(size / 3, size / 1.5); // Narrower
                        ctx.lineTo(-size / 3, size / 1.5);
                        ctx.closePath();

                        ctx.fillStyle = shape.color || '#0ea5e9';
                        ctx.strokeStyle = '#fff';
                        ctx.lineWidth = 1.5 / zoom; // Thinner border

                        ctx.fill();
                        ctx.stroke();

                        // Label "ENTRY" / "SERVICE" - even smaller and closer
                        if (zoom > 1.2) {
                            ctx.fillStyle = '#fff';
                            ctx.font = `italic 800 ${8 / zoom}px Inter`;
                            ctx.textAlign = 'center';
                            // Shift label slightly away from arrow
                            ctx.fillText(shape.title === 'Primary Access' ? 'ENTRY' : 'SERVICE', 0, size * 1.1);
                        }

                        ctx.restore();
                    }
                } else if (shape.subType === 'pressure_zone' && shape.geo && shape.type === 'circle') {
                    // FIELD THEORY: ORGANIC FORCE FIELDS (Digital/Irregular)
                    // Calculate Pixels per Meter at this latitude for better accuracy
                    const midLatRad = (bounds!.minLat + bounds!.maxLat) / 2 * Math.PI / 180;
                    const metersTotalWidth = (bounds!.maxLng - bounds!.minLng) * 111320 * Math.cos(midLatRad);
                    const pxPerMeter = width / metersTotalWidth;

                    const baseRadius = (shape.geo.width / 2) * pxPerMeter;

                    if (baseRadius > 0 && isFinite(baseRadius)) {
                        const cp = project(shape.geo.lat, shape.geo.lng);

                        ctx.save();

                        const drawOrganicBlob = (cx: number, cy: number, r: number, color: string, seed: number) => {
                            ctx.beginPath();
                            const steps = 32;
                            for (let i = 0; i <= steps; i++) {
                                const theta = (i / steps) * Math.PI * 2;
                                const wobble = Math.sin(theta * 3 + seed + Date.now() / 1000) * 0.05 + Math.cos(theta * 4 - seed) * 0.05;
                                const rad = r * (1 + wobble);
                                const px = cx + Math.cos(theta) * rad;
                                const py = cy + Math.sin(theta) * rad;
                                if (i === 0) ctx.moveTo(px, py);
                                else ctx.lineTo(px, py);
                            }
                            ctx.closePath();
                            ctx.fillStyle = color;
                            ctx.fill();
                            ctx.strokeStyle = color;
                            ctx.lineWidth = 1 / zoom;
                            ctx.stroke();
                        };

                        const baseColor = shape.color || '#fbbf24';

                        // Layer 1: Core
                        ctx.globalAlpha = 0.6;
                        drawOrganicBlob(cp.x, cp.y, baseRadius * 0.4, baseColor, index);

                        // Layer 2: Mid
                        ctx.globalAlpha = 0.3;
                        drawOrganicBlob(cp.x, cp.y, baseRadius * 0.8, baseColor, index + 1);

                        // Layer 3: Aura
                        ctx.globalAlpha = 0.1;
                        drawOrganicBlob(cp.x, cp.y, baseRadius * 1.2, baseColor, index + 2);

                        // Digital Crosshair
                        ctx.globalAlpha = 0.8;
                        ctx.beginPath();
                        const len = baseRadius * 0.3;
                        ctx.moveTo(cp.x - len, cp.y); ctx.lineTo(cp.x + len, cp.y);
                        ctx.moveTo(cp.x, cp.y - len); ctx.lineTo(cp.x, cp.y + len);
                        ctx.strokeStyle = '#fff';
                        ctx.lineWidth = 1 / zoom;
                        ctx.setLineDash([]); // Solid crop marks
                        ctx.stroke();

                        ctx.restore();
                    }
                } else if (shape.subType === 'setback' && shape.geoPoints) {
                    // SETBACK DIMENSION TICK
                    const pts = shape.geoPoints.map((gp: any) => project(gp.lat, gp.lng));
                    if (pts.length === 2) {
                        const [p1, p2] = pts;
                        ctx.save();

                        // Main Connector Line
                        ctx.beginPath();
                        ctx.moveTo(p1.x, p1.y);
                        ctx.lineTo(p2.x, p2.y);
                        ctx.strokeStyle = shape.color || '#94a3b8';
                        ctx.lineWidth = 1 / zoom;
                        ctx.setLineDash([2 / zoom, 2 / zoom]);
                        ctx.stroke();

                        // Tick Ends (Perpendicular)
                        const dx = p2.x - p1.x;
                        const dy = p2.y - p1.y;
                        const len = Math.sqrt(dx * dx + dy * dy);
                        if (len > 0) {
                            const nx = -dy / len;
                            const ny = dx / len;
                            const tickSize = 4 / zoom;

                            const drawTick = (p: { x: number, y: number }) => {
                                ctx.beginPath();
                                ctx.moveTo(p.x - nx * tickSize, p.y - ny * tickSize);
                                ctx.lineTo(p.x + nx * tickSize, p.y + ny * tickSize);
                                ctx.stroke();
                            };
                            ctx.setLineDash([]);
                            drawTick(p1);
                            drawTick(p2);

                            // Label
                            if (zoom > 1.2) {
                                ctx.fillStyle = '#fff';
                                ctx.font = `italic 700 ${9 / zoom}px Inter`;
                                ctx.textAlign = 'center';
                                const midX = (p1.x + p2.x) / 2;
                                const midY = (p1.y + p2.y) / 2;
                                const distLabel = shape.distance ? `${shape.distance.toFixed(1)} m` : '';
                                ctx.fillText(distLabel, midX + nx * (10 / zoom), midY + ny * (10 / zoom));
                            }
                        }

                        ctx.restore();
                    }
                } else if (shape.isSuggestion && shape.subType === 'plaza') {
                    // HATCHED COURTYARD placeholder
                } else if (shape.type === 'flow_line' && shape.geoPoints) {
                    // RENDER FLOW LINES (User requested "Vector Field" lines)
                    const pts = shape.geoPoints.map((gp: any) => project(gp.lat, gp.lng));
                    if (pts.length > 1) {
                        ctx.beginPath();
                        ctx.moveTo(pts[0].x, pts[0].y);

                        // If it's a curve (3+ points), smooth it? 
                        // For now, straight segments or simple spline if density is high.
                        // Given "short lines", simple lineto is crispest.
                        pts.slice(1).forEach((p: any) => ctx.lineTo(p.x, p.y));

                        ctx.lineCap = 'round';
                        ctx.strokeStyle = shape.color || '#fff';
                        ctx.lineWidth = (shape.strokeWidth || 1.5) / zoom;
                        ctx.globalAlpha = shape.opacity || 0.8;
                        ctx.stroke();
                        ctx.globalAlpha = 1.0;

                        // Optional: Small dot at start or end to indicate direction?
                        // User said "vector flow", so direction matters.
                        // Let's taper it? Or just draw a small head if it's long enough.
                        if (pts.length >= 2) {
                            // Draw small head at end
                            const last = pts[pts.length - 1];
                            const prev = pts[pts.length - 2];
                            const dx = last.x - prev.x;
                            const dy = last.y - prev.y;
                            const len = Math.sqrt(dx * dx + dy * dy);
                            if (len > 0) {
                                // Simple taper opacity?
                                // Context gradient?
                                // Let's just keep it simple lines per user request "short lines".
                                // Maybe a slight opacity gradient if context supports it, but simple line is safer.
                            }
                        }
                    }
                }
            });
        }

        // 7. Draft Geometry
        if (draftShape && (drawMode === 'square' || drawMode === 'circle' || drawMode === 'triangle' || drawMode === 'slice')) {
            const { start, curr } = draftShape;
            const x = Math.min(start.x, curr.x), y = Math.min(start.y, curr.y), w = Math.abs(curr.x - start.x), h = Math.abs(curr.y - start.y);
            ctx.strokeStyle = drawMode === 'slice' ? '#ef4444' : '#3b82f6';
            ctx.lineWidth = 1 / zoom;
            ctx.setLineDash([4, 4]);
            if (drawMode === 'circle') {
                ctx.beginPath(); ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.stroke(); ctx.fillStyle = 'rgba(59, 130, 246, 0.1)'; ctx.fill();
            } else if (drawMode === 'triangle') {
                ctx.beginPath(); ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.closePath(); ctx.stroke(); ctx.fillStyle = 'rgba(59, 130, 246, 0.1)'; ctx.fill();
            } else {
                ctx.strokeRect(x, y, w, h); ctx.fillStyle = drawMode === 'slice' ? 'rgba(239, 68, 68, 0.05)' : 'rgba(59, 130, 246, 0.1)'; ctx.fillRect(x, y, w, h);
            }
        }

        // 8. Draft Polyline (Consolidated into drawSectionDrawing)
        drawSectionDrawing();
        ctx.setLineDash([]);
        ctx.restore();

        // --- SCREEN SPACE PASS ---
        ctx.save();
        const screenDprPass = window.devicePixelRatio || 1;
        ctx.setTransform(screenDprPass, 0, 0, screenDprPass, 0, 0);
        ctx.textBaseline = 'middle';

        const toScrCoords = (wx: number, wy: number) => ({
            x: (wx - width / 2) * zoom + width / 2 + offset.x,
            y: (wy - height / 2) * zoom + height / 2 + offset.y
        });

        // 1. Footprint Labels - ALWAYS VISIBLE
        if (context?.footprints) {
            ctx.font = '500 8px "Inter", sans-serif';
            ctx.fillStyle = 'rgba(255,255,255,0.4)';
            ctx.textAlign = 'center';
            context.footprints.forEach(fp => {
                if (fp.name && fp.points && fp.points.length > 0) {
                    let sLat = 0, sLng = 0;
                    fp.points.forEach(p => { sLat += p.lat; sLng += p.lng; });
                    const wp = project(sLat / fp.points.length, sLng / fp.points.length);
                    const s = toScrCoords(wp.x, wp.y);
                    ctx.fillText(fp.name.toUpperCase(), s.x, s.y);
                }
            });
        }

        const EARTH_R = 6371e3;
        const factorConv = getConversionFactor();

        // 2. Site Dimensions
        if (showDimensions && site) {
            ctx.font = '500 8px "Courier New", monospace';
            ctx.fillStyle = '#aaa';
            ctx.textAlign = 'center';
            let scx = 0, scy = 0;
            site.points.forEach(p => { const proj = project(p.lat, p.lng); scx += proj.x; scy += proj.y; });
            scx /= site.points.length; scy /= site.points.length;

            site.points.forEach((p1, i) => {
                const p2 = site.points[(i + 1) % site.points.length];
                const d = EARTH_R * 2 * Math.atan2(Math.sqrt(Math.sin((p2.lat - p1.lat) * Math.PI / 360) ** 2 + Math.cos(p1.lat * Math.PI / 180) * Math.cos(p2.lat * Math.PI / 180) * Math.sin((p2.lng - p1.lng) * Math.PI / 360) ** 2), Math.sqrt(1 - (Math.sin((p2.lat - p1.lat) * Math.PI / 360) ** 2 + Math.cos(p1.lat * Math.PI / 180) * Math.cos(p2.lat * Math.PI / 180) * Math.sin((p2.lng - p1.lng) * Math.PI / 360) ** 2)));
                const proj1 = project(p1.lat, p1.lng), proj2 = project(p2.lat, p2.lng);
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
                    const cp = project(shape.geo.lat, shape.geo.lng);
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
                const wp = project(topLat, leftLng);
                const s = toScrCoords(wp.x, wp.y);
                ctx.fillText(`${Math.round(wM * factorConv)}${displayUnit} x ${Math.round(hM * factorConv)}${displayUnit} `, s.x, s.y - 8);
            }
        }

        // 4. POI Labels
        if (context?.pois) {
            ctx.font = '500 8px "Inter", sans-serif';
            ctx.textAlign = 'left';
            context.pois.forEach(poi => {
                if (highlightedPoiName === poi.name) {
                    const wp = project(poi.coords.lat, poi.coords.lng);
                    const s = toScrCoords(wp.x, wp.y);
                    ctx.fillStyle = '#fff'; ctx.fillText(poi.name, s.x + 8, s.y);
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

        ctx.restore();

        // 8. Hover Tooltips (Roads)
        if (hoveredRoad && mousePos) {
            const { x, y } = toLocalCoords(mousePos.x, mousePos.y);
            const text = `${hoveredRoad.name} `;
            const stats = `PCU: ${hoveredRoad.pcu} `;

            ctx.save();
            ctx.font = '600 11px Inter, sans-serif';
            const tm1 = ctx.measureText(text);
            ctx.font = '400 9px Inter, sans-serif';
            const tm2 = ctx.measureText(stats);

            const w = Math.max(tm1.width, tm2.width) + 16;
            const h = 34;
            const tx = x + 12 / zoom;
            const ty = y - 40 / zoom;

            // Box
            ctx.fillStyle = 'rgba(9, 9, 11, 0.95)';
            ctx.strokeStyle = 'rgba(6, 182, 212, 0.5)';
            ctx.lineWidth = 1 / zoom;
            ctx.beginPath();
            ctx.roundRect(tx, ty, w, h, 6);
            ctx.fill();
            ctx.stroke();

            // Text
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillStyle = '#fff';
            ctx.font = '600 11px Inter, sans-serif';
            ctx.fillText(text, tx + 8, ty + 6);

            ctx.fillStyle = '#22d3ee';
            ctx.font = '400 9px Inter, sans-serif';
            ctx.fillText(stats, tx + 8, ty + 20);
            ctx.restore();
        }

        // 9. Facility Tooltip
        if (hoveredFacility && hoveredFacility.name && mousePos) {
            const { x, y } = toLocalCoords(mousePos.x, mousePos.y);
            const text = hoveredFacility.name;
            ctx.font = '9px Inter, sans-serif';
            const tm = ctx.measureText(text), pd = 4, h = 16, w = tm.width + pd * 2;
            const tx = x + 10, ty = y - 25;
            ctx.fillStyle = 'rgba(16, 185, 129, 0.9)'; ctx.strokeStyle = 'rgba(255,255,255,0.2)';
            ctx.beginPath(); ctx.roundRect(tx, ty, w, h, 4); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#fff'; ctx.fillText(text, tx + pd, ty + h / 2);
        }

    }, [width, height, bounds, site, context, roads, highlightCategory, highlightedRoadIds, highlightedPoiName, grainAnalysis, zoom, offset, showDimensions, customShapes, draftShape, draftPolyline, hoveredShapeIndex, selectedShapeIndex, displayUnit, hoveredRoad, hoveredFacility, sunPos, activeGISLayer, isWindAnalysisEnabled, windDirection, windSpeed, tick, mousePos]);

    if (!site || !bounds) return null;

    return (
        <div
            ref={containerRef}
            style={{
                width: propWidth || '100%', height: propHeight || '100%', minHeight: 180,
                background: '#09090b',
                borderRadius: 24, // Matches the container in Workflow
                overflow: 'hidden', position: 'relative',
                cursor: interactionState ? 'grabbing' : ((drawMode === 'select' && cursorStyle !== 'default') ? cursorStyle : 'none')
            }}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseLeave}
            onDoubleClick={handleDoubleClick}
        >
            <canvas ref={canvasRef} />

            {/* UI Overlays (Pointer events none to avoid blocking clicks) */}
            <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
                {cursorVLineRef && <div ref={cursorVLineRef} style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 1, background: 'rgba(255,255,255,0.15)', pointerEvents: 'none' }} />}
                {cursorHLineRef && <div ref={cursorHLineRef} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1, background: 'rgba(255,255,255,0.15)', pointerEvents: 'none' }} />}
                {cursorMarkerRef && <div ref={cursorMarkerRef} style={{ position: 'absolute', width: 8, height: 8, border: '2px solid #a855f7', pointerEvents: 'none' }} />}
            </div>

            {/* Labels Overlay (Canvas-based in this component) */}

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
            {/* Network Stats Overlay */}
            {viewMode === 'network' && networkStats && (
                <div className="absolute top-4 right-4 bg-neutral-900/90 backdrop-blur-md border border-neutral-700 p-4 rounded-xl shadow-2xl max-w-xs animate-in fade-in slide-in-from-right-4">
                    <h4 className="text-secondary-400 text-xs font-medium uppercase tracking-wider mb-3">Network Topology</h4>

                    <div className="space-y-4">
                        {/* Gridness / Entropy */}
                        <div>
                            <div className="flex justify-between items-end mb-1">
                                <span className="text-neutral-400 text-xs">Grid Orientation</span>
                                <span className="text-white text-sm font-code">{(networkStats.gridness || 0 * 100).toFixed(0)}%</span>
                            </div>
                            <div className="h-1.5 w-full bg-neutral-800 rounded-full overflow-hidden">
                                <div
                                    className="h-full bg-gradient-to-r from-red-500 via-yellow-500 to-emerald-500"
                                    style={{ width: `${(networkStats.gridness || 0) * 100}% ` }}
                                />
                            </div>
                            <p className="text-[10px] text-neutral-500 mt-1">
                                {(networkStats.gridness || 0) > 0.7 ? "Highly organized grid layout." :
                                    (networkStats.gridness || 0) > 0.4 ? "Mixed organic/planned layout." :
                                        "Organic, irregular street pattern."}
                            </p>
                        </div>

                        {/* Centrality Legend */}
                        <div>
                            <span className="text-neutral-400 text-xs block mb-2">Centrality (Traffic Flow)</span>
                            <div className="flex items-center gap-2 text-[10px] text-neutral-500">
                                <div className="flex-1 h-2 bg-gradient-to-r from-[#1e3a8a] via-[#06b6d4] to-[#ef4444] rounded"></div>
                            </div>
                            <div className="flex justify-between text-[10px] text-neutral-600 mt-1">
                                <span>Low (Local)</span>
                                <span>High (Hub)</span>
                            </div>
                        </div>

                        {/* Circuity */}
                        <div className="grid grid-cols-2 gap-2 mt-2">
                            <div className="bg-neutral-800/50 p-2 rounded">
                                <div className="text-[10px] text-neutral-500">Avg Circuity</div>
                                <div className="text-sm text-neutral-300 font-mono">{(networkStats.circuity || 1).toFixed(2)}x</div>
                            </div>
                            <div className="bg-neutral-800/50 p-2 rounded">
                                <div className="text-[10px] text-neutral-500">Avg Segment</div>
                                <div className="text-sm text-neutral-300 font-mono">{(networkStats.avg_segment_length || 0).toFixed(0)}m</div>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
});
