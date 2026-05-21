import React, { useMemo, useEffect, useState, useRef, useCallback } from 'react';
import type { MassingBlock } from '../../utils/massingGenerator';
import type { RoadFeature, SiteContext } from '../../store/analysisStore';
import { WindSolver } from '../../utils/windSolver';

interface BuildingTypeIsometricProps {
    blocks: MassingBlock[];
    roads?: RoadFeature[];
    context?: SiteContext | null;
    color?: string;
    width?: number;
    height?: number;
    analysisMode?: 'none' | 'wind' | 'sun';
    windDirection?: number;
    windSpeed?: number; // m/s
    onHoverBlock?: (block: MassingBlock | null) => void;
}

interface UrbanShape {
    type: string;
    d: string;
    stroke?: string;
    strokeWidth?: number;
    strokeDasharray?: string;
    fill?: string;
    opacity?: number;
    strokeOpacity?: number;
    pointerEvents?: string;
    blockId?: string;
}

interface IsometricShape {
    type: string;
    d: string;
    fill: string;
    stroke: string;
    strokeWidth: number;
    strokeDasharray?: string;
    opacity?: number;
    blockId: string;
}

interface RulerMarker {
    z: number;
    ix: number;
    iy: number;
    label: string;
}

export function BuildingTypeIsometric({
    blocks,
    roads = [],
    context = null,
    color = '#3b82f6',
    width = 300,
    height = 300,
    analysisMode = 'none',
    windDirection = 45,
    windSpeed = 5,
    onHoverBlock
}: BuildingTypeIsometricProps) {

    // Interaction State
    const [yaw, setYaw] = useState(45);
    const [pitch, setPitch] = useState(60);
    const [zoom, setZoom] = useState(1);
    const [pan, setPan] = useState({ x: 0, y: 0 });
    const [isDragging, setIsDragging] = useState<"rotate" | "pan" | null>(null);
    const lastMousePos = useRef<{ x: number, y: number } | null>(null);

    // Interaction Handlers
    const handleMouseDown = (e: React.MouseEvent) => {
        if (e.button === 1) {
            e.preventDefault();
            setIsDragging("pan");
        } else if (e.button === 0) {
            setIsDragging("rotate");
        } else return;

        lastMousePos.current = { x: e.clientX, y: e.clientY };
    };

    useEffect(() => {
        const handleGlobalMove = (e: MouseEvent) => {
            if (!isDragging || !lastMousePos.current) return;
            const dx = e.clientX - lastMousePos.current.x;
            const dy = e.clientY - lastMousePos.current.y;

            if (isDragging === "rotate") {
                setYaw(y => y - dx * 0.5);
                setPitch(p => Math.max(5, Math.min(85, p - dy * 0.5)));
            } else if (isDragging === "pan") {
                setPan(p => ({ x: p.x + dx, y: p.y + dy }));
            }
            lastMousePos.current = { x: e.clientX, y: e.clientY };
        };

        const handleGlobalUp = () => {
            setIsDragging(null);
            lastMousePos.current = null;
        };

        if (isDragging) {
            window.addEventListener('mousemove', handleGlobalMove);
            window.addEventListener('mouseup', handleGlobalUp);
        }
        return () => {
            window.removeEventListener('mousemove', handleGlobalMove);
            window.removeEventListener('mouseup', handleGlobalUp);
        };
    }, [isDragging]);

    const handleWheel = (e: React.WheelEvent) => {
        e.stopPropagation();
        setZoom(z => Math.max(0.05, Math.min(20, z - e.deltaY * 0.001 * z)));
    };

    // 1. Calculate Bounds & Scale (Memoized)
    const { maxH, toLocal } = useMemo(() => {
        if (!blocks || blocks.length === 0) return { centerLat: 0, centerLng: 0, maxH: 10, toLocal: (_lat: number, _lng: number) => ({ x: 0, y: 0 }) };

        let minLat = Infinity, maxLat = -Infinity;
        let minLng = Infinity, maxLng = -Infinity;
        let mH = 0;

        blocks.forEach((b: MassingBlock) => {
            mH = Math.max(mH, b.height + b.elevation);
            b.points.forEach((p: { lat: number, lng: number }) => {
                minLat = Math.min(minLat, p.lat); maxLat = Math.max(maxLat, p.lat);
                minLng = Math.min(minLng, p.lng); maxLng = Math.max(maxLng, p.lng);
            });
        });

        const cLat = (minLat + maxLat) / 2;
        const cLng = (minLng + maxLng) / 2;
        const UI_SCALE = 0.002;

        return {
            centerLat: cLat, centerLng: cLng, maxH: mH,
            toLocal: (lat: number, lng: number) => ({
                x: ((lng - cLng) / UI_SCALE) * 100,
                y: ((lat - cLat) / UI_SCALE) * 100
            })
        };
    }, [blocks]);

    // 2. Project Function
    const project = useCallback((x: number, y: number, z: number) => {
        const rad = (deg: number) => deg * Math.PI / 180;
        const cosYaw = Math.cos(rad(yaw));
        const sinYaw = Math.sin(rad(yaw));
        const cosPitch = Math.cos(rad(pitch));
        const sinPitch = Math.sin(rad(pitch));

        const rx = x * cosYaw - y * sinYaw;
        const ry = x * sinYaw + y * cosYaw;

        return {
            x: rx,
            y: ry,
            ix: (rx * zoom) + width / 2,
            iy: (ry * cosPitch - (z / (maxH || 10) * 80) * sinPitch) * zoom + height / 2
        };
    }, [yaw, pitch, zoom, width, height, maxH]);

    // 3. Main Render Data
    const { shapes, floorMarkers, urbanContext, offsets } = useMemo(() => {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;

        if (!blocks || blocks.length === 0) return { shapes: [], floorMarkers: [], urbanContext: [], offsets: { x: 0, y: 0 } };

        blocks.forEach((b: MassingBlock) => {
            const lp = b.points.map((p: { lat: number, lng: number }) => toLocal(p.lat, p.lng));
            [0, b.height + b.elevation].forEach((z: number) => {
                lp.forEach((p: { x: number, y: number }) => {
                    const pt = project(p.x, p.y, z);
                    minX = Math.min(minX, pt.ix); maxX = Math.max(maxX, pt.ix);
                    minY = Math.min(minY, pt.iy); maxY = Math.max(maxY, pt.iy);
                });
            });
        });

        const offsetX = (width / 2) - (minX + maxX) / 2 + pan.x;
        const offsetY = (height / 2) - (minY + maxY) / 2 + pan.y;

        const snap = (v: number) => Math.round(v * 10) / 10;

        const finalProject = (x: number, y: number, z: number) => {
            const p = project(x, y, z);
            return {
                ix: snap(p.ix + offsetX - (width / 2)),
                iy: snap(p.iy + offsetY - (height / 2))
            };
        };

        const shapesList: IsometricShape[] = [];
        const urbanShapes: UrbanShape[] = [];
        const rulerList: RulerMarker[] = [];

        // Ground Grid
        for (let i = -200; i <= 200; i += 40) {
            const p1v = finalProject(i, -200, 0); const p2v = finalProject(i, 200, 0);
            urbanShapes.push({ type: 'grid', d: `M ${p1v.ix},${p1v.iy} L ${p2v.ix},${p2v.iy} ` });
            const p1h = finalProject(-200, i, 0); const p2h = finalProject(200, i, 0);
            urbanShapes.push({ type: 'grid', d: `M ${p1h.ix},${p1h.iy} L ${p2h.ix},${p2h.iy} ` });
        }

        // Site Boundary
        const sitePoints = blocks[0]?.points || [];
        if (sitePoints.length > 0) {
            const path = sitePoints.map(p => {
                const lp = toLocal(p.lat, p.lng);
                return finalProject(lp.x, lp.y, 0);
            });
            urbanShapes.push({
                type: 'site_boundary',
                d: `M ${path.map(p => p.ix + ',' + p.iy).join(' L ')} Z`,
                stroke: '#3b82f6',
                strokeWidth: 0.75 * zoom, // Reduced thickness
                strokeDasharray: "10 5",
                fill: 'none' // Removed white/blue fill
            });
        }

        // Roads
        if (roads && roads.length > 0) {
            roads.forEach((road: RoadFeature) => {
                const path = road.points.map((p: { lat: number, lng: number }) => {
                    const l = toLocal(p.lat, p.lng);
                    if (Math.abs(l.x) > 800 || Math.abs(l.y) > 800) return null;
                    return finalProject(l.x, l.y, -0.1);
                }).filter((p): p is { ix: number, iy: number } => p !== null);

                if (path.length > 1) {
                    const isMajor = road.category === 'Highway' || road.category === 'Arterial';
                    const isPlanned = road.category === 'Planned';
                    urbanShapes.push({
                        type: 'road',
                        d: `M ${path.map(p => `${p?.ix},${p?.iy}`).join(' L ')} `,
                        stroke: isPlanned ? '#6366f1' : (isMajor ? '#333' : '#222'),
                        strokeWidth: (isMajor ? 12 : 5) * zoom,
                        opacity: isPlanned ? 0.6 : 0.5,
                        strokeDasharray: isPlanned ? "10 5" : "none"
                    });
                }
            });
        }

        // Context
        if (context?.footprints && context.footprints.length > 0) {
            context.footprints.forEach(f => {
                const lp = f.points.map(p => toLocal(p.lat, p.lng));
                const dist = Math.sqrt(lp[0].x ** 2 + lp[0].y ** 2);
                if (dist > 800) return;

                const h = Number(f.height) || 12;
                const e = 0;
                const topRing = lp.map(p => finalProject(p.x, p.y, h));
                const botRing = lp.map(p => finalProject(p.x, p.y, e));

                urbanShapes.push({
                    type: 'neighbor',
                    d: `M ${topRing.map(p => `${p.ix},${p.iy}`).join(' L ')} Z`,
                    fill: 'rgba(60, 60, 60, 0.4)',
                    stroke: 'rgba(255, 255, 255, 0.05)',
                    strokeWidth: 0.5
                });

                for (let i = 0; i < lp.length; i++) {
                    const j = (i + 1) % lp.length;
                    urbanShapes.push({
                        type: 'neighbor-side',
                        d: `M ${topRing[i].ix},${topRing[i].iy} L ${topRing[j].ix},${topRing[j].iy} L ${botRing[j].ix},${botRing[j].iy} L ${botRing[i].ix},${botRing[i].iy} Z`,
                        fill: 'rgba(40, 40, 40, 0.2)',
                        stroke: 'none'
                    });
                }
            });
        }

        // Blocks
        // Blocks
        const sortedBlocks = [...blocks].map((b: MassingBlock) => {
            // Include elevation + half height for center depth
            const cLocal = toLocal(
                b.points.reduce((s: number, p: { lat: number, lng: number }) => s + p.lat, 0) / b.points.length,
                b.points.reduce((s: number, p: { lat: number, lng: number }) => s + p.lng, 0) / b.points.length
            );
            const rad = (yaw) * Math.PI / 180;
            const ry = cLocal.x * Math.sin(rad) + cLocal.y * Math.cos(rad);
            // Z-sort by depth and elevation
            return { b, depth: ry + (b.elevation + b.height / 2) * 0.1 };
        }).sort((a, b) => a.depth - b.depth);

        // Floor Ruler & Level Demarcation
        const floorHeight = 3.5;
        const totalFloors = Math.ceil(maxH / floorHeight);
        for (let i = 0; i <= totalFloors; i++) {
            const z = i * floorHeight;
            const pt = finalProject(-100, -100, z);
            rulerList.push({ z, ix: pt.ix, iy: pt.iy, label: i === 0 ? 'G' : `F${i} ` });

            // Site-wide Floor Demarcation (Subtle lines across the site)
            if (i > 0 && sitePoints.length > 0) {
                const floorPath = sitePoints.map(p => {
                    const lp = toLocal(p.lat, p.lng);
                    return finalProject(lp.x, lp.y, z);
                });
                urbanShapes.push({
                    type: 'floor_plate',
                    d: `M ${floorPath.map(p => p.ix + ',' + p.iy).join(' L ')} Z`,
                    stroke: 'rgba(255,255,255,0.05)',
                    strokeWidth: 0.5,
                    fill: 'none',
                    pointerEvents: 'none'
                });
            }
        }

        sortedBlocks.forEach(({ b }: { b: MassingBlock }) => {
            const lp = b.points.map((p: { lat: number, lng: number }) => toLocal(p.lat, p.lng));
            const topRing = lp.map((p: { x: number, y: number }) => finalProject(p.x, p.y, b.elevation + b.height));
            const botRing = lp.map((p: { x: number, y: number }) => finalProject(p.x, p.y, b.elevation));

            const isVoid = b.classification === 'void' || b.type === 'void';
            const isTerrace = b.type === 'terrace';
            const isUnit = b.classification === 'unit';
            const isGhost = (b as any).ghost === true;

            // Slightly brighter fill for units
            let fill = isVoid ? 'none' : isTerrace ? 'rgba(136, 191, 69, 0.3)' : isUnit ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,1)';

            if (b.classification === 'vegetation') fill = 'url(#vegetationPattern)';
            if (b.classification === 'loading') fill = 'url(#loadingPattern)';
            if (b.classification === 'path') fill = 'rgba(241, 245, 249, 0.9)';

            // Stronger wireframe for units/levels
            let stroke = isVoid ? 'rgba(14, 165, 233, 0.4)' : isTerrace ? '#88bf45' : isUnit ? 'rgba(0,0,0,0.4)' : 'rgba(0,0,0,0.1)';
            let strokeDash = isGhost ? "4 4" : isVoid ? "4 4" : (isTerrace || b.classification === 'path') ? "2 2" : "none";

            // TOP Face
            shapesList.push({
                type: 'top',
                d: `M ${topRing.map(p => `${p.ix},${p.iy}`).join(' L ')} Z`,
                fill: isGhost ? 'none' : fill,
                stroke: isGhost ? '#666' : stroke,
                strokeWidth: isUnit ? 0.3 : 0.5,
                strokeDasharray: strokeDash,
                opacity: isGhost ? 0.3 : (isVoid ? 0.3 : 1),
                blockId: b.id
            });

            // SIDE Faces
            if (!isTerrace && !isVoid) {
                for (let i = 0; i < lp.length; i++) {
                    const j = (i + 1) % lp.length;

                    // Side shading based on angle (simple fake lighting)
                    const sideFill = isGhost ? 'rgba(255,255,255,0.05)' : (i % 2 === 0 ? 'rgba(240,240,240,1)' : 'rgba(220,220,220,1)');

                    shapesList.push({
                        type: 'side',
                        d: `M ${topRing[i].ix},${topRing[i].iy} L ${topRing[j].ix},${topRing[j].iy} L ${botRing[j].ix},${botRing[j].iy} L ${botRing[i].ix},${botRing[i].iy} Z`,
                        fill: sideFill,
                        stroke: stroke,
                        strokeWidth: 0.3,
                        strokeDasharray: isGhost ? "2 2" : "none",
                        blockId: b.id
                    });
                }
            }
        });

        return { shapes: shapesList, floorMarkers: rulerList, urbanContext: urbanShapes, offsets: { x: offsetX, y: offsetY } };

    }, [blocks, roads, context, width, height, yaw, pitch, zoom, pan, color, toLocal, project]);


    // Animation Logic
    const requestRef = useRef<number | null>(null);
    const [windParticles, setWindParticles] = useState<{ x: number, y: number, z: number, age: number }[]>([]);
    const [sunPos, setSunPos] = useState({ x: 0, y: 0 });

    // CFD Wind Solver Initialization
    const solver = useMemo(() => new WindSolver(48, 0.1), []);

    // Update Solver Mask (Buildings as obstacles)
    useEffect(() => {
        if (!blocks || blocks.length === 0) return;

        solver.clearMask();

        // Simple point-in-polygon check for grid cells
        const isPointInPoly = (px: number, py: number, poly: { x: number, y: number }[]) => {
            let inside = false;
            for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
                const xi = poly[i].x, yi = poly[i].y;
                const xj = poly[j].x, yj = poly[j].y;
                const intersect = ((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi);
                if (intersect) inside = !inside;
            }
            return inside;
        };

        const localPolys = blocks.filter(b => b.type !== 'skin').map((b: MassingBlock) => ({
            points: b.points.map((p: { lat: number, lng: number }) => toLocal(p.lat, p.lng)),
            isVoid: b.classification === 'void' || b.type === 'void'
        }));

        const n = solver.n;
        for (let gy = 1; gy <= n; gy++) {
            for (let gx = 1; gx <= n; gx++) {
                // Map grid (1..n) to local coords (-200..200)
                const lx = ((gx - 1) / (n - 1)) * 400 - 200;
                const ly = ((gy - 1) / (n - 1)) * 400 - 200;

                for (const poly of localPolys) {
                    if (poly.isVoid) continue;
                    if (isPointInPoly(lx, ly, poly.points)) {
                        solver.setMask(gx, gy, true);
                        break;
                    }
                }
            }
        }
    }, [blocks, solver, toLocal]);

    useEffect(() => {
        if (analysisMode !== 'wind') {
            setWindParticles([]);
            return;
        }

        const particleCount = 120;
        const angleRad = (windDirection - 90) * (Math.PI / 180);

        // Wind vector components
        const forceX = Math.cos(angleRad) * (windSpeed * 0.05);
        const forceY = Math.sin(angleRad) * (windSpeed * 0.05);

        let particles = Array(particleCount).fill(0).map(() => ({
            x: (Math.random() - 0.5) * 400,
            y: (Math.random() - 0.5) * 400,
            z: Math.random() * 50,
            age: Math.random() * 200,
            lifetime: 100 + Math.random() * 100
        }));

        const animate = () => {
            // 1. Apply global wind force to solver
            solver.applyGlobalForce(forceX, forceY);

            // 2. Step the simulation
            solver.step();

            // 3. Move particles using flow field
            particles.forEach((p: { x: number, y: number, z: number, age: number, lifetime: number }) => {
                // Map local (-200..200) to normalized (0..1)
                const nx = (p.x + 200) / 400;
                const ny = (p.y + 200) / 400;

                const vel = solver.getVelocity(nx, ny);

                // Add velocity from field + a bit of inertia + Brownian noise
                p.x += vel.u * 3.5 + (Math.random() - 0.5) * 0.1;
                p.y += vel.v * 3.5 + (Math.random() - 0.5) * 0.1;
                p.age += 1;

                // Wrap around with resetting to the "upwind" side
                if (Math.abs(p.x) > 210 || Math.abs(p.y) > 210 || p.age > p.lifetime) {
                    const edgeOffset = 185;
                    const spread = (Math.random() - 0.5) * 400;

                    // IF WE ARE FAR OUT, WRAP TO OTHER SIDE
                    // This keeps flow continuous if boundaries are periodic
                    if (Math.abs(p.x) > 210) p.x *= -0.95;
                    if (Math.abs(p.y) > 210) p.y *= -0.95;

                    // IF AGED OUT, RESET TO SOURCE
                    if (p.age > p.lifetime) {
                        if (Math.abs(forceX) > Math.abs(forceY)) {
                            p.x = forceX > 0 ? -edgeOffset : edgeOffset;
                            p.x += (Math.random() - 0.5) * 40; // MORE JITTER ON RESET
                            p.y = spread;
                        } else {
                            p.x = spread;
                            p.y = forceY > 0 ? -edgeOffset : edgeOffset;
                            p.y += (Math.random() - 0.5) * 40;
                        }
                        p.age = 0;
                        p.lifetime = 100 + Math.random() * 200;
                    }
                }
            });

            setWindParticles([...particles]);
            requestRef.current = requestAnimationFrame(animate);
        };
        requestRef.current = requestAnimationFrame(animate);

        return () => {
            if (requestRef.current) cancelAnimationFrame(requestRef.current);
        };
    }, [analysisMode, windDirection, windSpeed, solver]);

    useEffect(() => {
        if (analysisMode !== 'sun') return;
        let time = 0;
        const animate = () => {
            time += 0.005;
            setSunPos({ x: Math.sin(time) * 150, y: Math.cos(time) * 50 });
            requestRef.current = requestAnimationFrame(animate);
        }
        requestRef.current = requestAnimationFrame(animate);
        return () => { if (requestRef.current) cancelAnimationFrame(requestRef.current); };
    }, [analysisMode]);

    const projectParticle = (p: { x: number, y: number, z: number }) => {
        const raw = project(p.x, p.y, p.z);
        return {
            ix: raw.ix + offsets.x - (width / 2),
            iy: raw.iy + offsets.y - (height / 2)
        };
    };

    // Interaction State
    const [hoveredBlockId, setHoveredBlockId] = useState<string | null>(null);
    const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);

    // Propagate Hover
    useEffect(() => {
        if (onHoverBlock) {
            const blk = blocks.find(b => b.id === hoveredBlockId) || null;
            onHoverBlock(blk);
        }
    }, [hoveredBlockId, blocks, onHoverBlock]);

    return (
        <div
            style={{
                position: 'relative',
                width, height,
                cursor: isDragging === 'rotate' ? 'grabbing' : isDragging === 'pan' ? 'move' : 'grab',
                userSelect: 'none',
                background: analysisMode === 'wind' ? 'rgba(0, 200, 255, 0.05)' : analysisMode === 'sun' ? 'rgba(255, 200, 0, 0.05)' : 'transparent',
                transition: 'background 0.5s'
            }}
            onMouseDown={handleMouseDown}
            onWheel={handleWheel}
        >
            <div style={{ position: 'absolute', top: 12, right: 12, fontSize: 9, color: 'rgba(255,255,255,0.4)', pointerEvents: 'none', textAlign: 'right', fontWeight: 600, letterSpacing: '0.02em' }}>
                <span style={{ color: '#aaa' }}>LEFT CLICK</span> ORBIT<br />
                <span style={{ color: '#aaa' }}>MIDDLE CLICK</span> PAN<br />
                <span style={{ color: '#aaa' }}>SCROLL</span> ZOOM
            </div>

            {/* Unit Visualization Key */}
            <div style={{ position: 'absolute', bottom: 12, left: 12, fontSize: 8, color: '#666', pointerEvents: 'none' }}>
                {analysisMode === 'wind' && <div style={{ color: '#0ea5e9' }}>WIND SPEED: {windSpeed}m/s</div>}
            </div>

            <svg width="100%" height="100%" viewBox={`0 0 ${width} ${height} `} style={{ overflow: 'visible' }}>

                {/* Defs for Patterns */}
                <defs>
                    <pattern id="unitGrid" width="10" height="10" patternUnits="userSpaceOnUse">
                        <rect width="10" height="10" fill="none" stroke="rgba(0,0,0,0.1)" strokeWidth="0.5" />
                    </pattern>
                    <pattern id="vegetationPattern" width="6" height="6" patternUnits="userSpaceOnUse">
                        <circle cx="2" cy="2" r="1" fill="#34d399" opacity="0.6" />
                    </pattern>
                    <pattern id="loadingPattern" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                        <rect width="4" height="8" fill="rgba(251, 191, 36, 0.4)" />
                    </pattern>
                </defs>

                <g opacity={0.3}>
                    {(urbanContext || []).filter(u => u.type === 'grid').map((g: UrbanShape, i: number) => (
                        <path key={`grid - ${i} `} d={g.d} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth={0.5} />
                    ))}
                    {(urbanContext || []).filter(u => u.type === 'road').map((r: UrbanShape, i: number) => (
                        <path key={`road - ${i} `} d={r.d} fill="none" stroke={r.stroke} strokeWidth={r.strokeWidth} strokeLinecap="round" />
                    ))}
                </g>

                <g opacity={0.4}>
                    {(urbanContext || []).filter(u => u.type === 'site_boundary').map((s: UrbanShape, i: number) => (
                        <path
                            key={`site - ${i} `}
                            d={s.d}
                            fill={s.fill}
                            stroke={s.stroke}
                            strokeWidth={s.strokeWidth || 0.5}
                            strokeDasharray={s.strokeDasharray || "4 2"}
                        />
                    ))}
                </g>

                <g opacity={0.5}>
                    {(urbanContext || []).filter(u => u.type.startsWith('neighbor')).map((n: UrbanShape, i: number) => (
                        <path key={`neighbor - ${i} `} d={n.d} fill={n.fill} stroke={n.stroke} strokeWidth={n.strokeWidth} />
                    ))}
                </g>

                {/* Ruler Lines */}
                <g opacity={0.3}>
                    {floorMarkers.map((m: RulerMarker, i: number) => (
                        <g key={i}>
                            <line x1={m.ix - 5} y1={m.iy} x2={m.ix + 5} y2={m.iy} stroke="#fff" strokeWidth={0.5} />
                            <text x={m.ix - 10} y={m.iy} fill="#fff" fontSize={8} textAnchor="end" alignmentBaseline="middle" style={{ fontFamily: 'monospace', opacity: 0.5 }}>{m.label}</text>
                        </g>
                    ))}
                </g>

                {/* Dynamic Shadows for Sun Analysis */}
                {analysisMode === 'sun' && shapes.map((s, i) => {
                    // Only cast shadows from the 'top' face to simulate volume
                    if (s.type !== 'top' || !s.blockId) return null;
                    const b = blocks.find(blk => blk.id === s.blockId);
                    if (!b) return null;

                    // Shadow Offset Calculation
                    // Simulate shadow vector opposite to sun position
                    // Scale by block height + elevation (higher = longer shadow)
                    const totalH = (b.height || 0) + (b.elevation || 0);
                    const shadowLen = totalH * 0.8; // Global shadow length factor
                    // Normalize sunPos (it's around 0-150px)
                    // Let's assume sun is at (sunPos.x, sunPos.y) relative to center
                    // So vector is (sunPos.x, sunPos.y). Shadow is (-sunPos.x, -sunPos.y).
                    // We need a direction.
                    const dist = Math.sqrt(sunPos.x * sunPos.x + sunPos.y * sunPos.y) || 1;
                    const dirX = -sunPos.x / dist;
                    const dirY = -sunPos.y / dist;

                    const sx = dirX * shadowLen;
                    const sy = dirY * shadowLen * 0.6; // Flatten Y for isometric perspective

                    return (
                        <path
                            key={`shadow - ${i} `}
                            d={s.d}
                            fill="#000"
                            opacity={0.3}
                            style={{
                                transform: `translate(${sx}px, ${sy}px)`,
                                filter: 'blur(8px)',
                                transition: 'transform 0.1s linear'
                            }}
                        />
                    )
                })}

                {/* BLOCKS */}
                {shapes.map((s: IsometricShape, i: number) => {
                    const b = blocks.find(blk => blk.id === s.blockId);
                    const isTerrace = b?.type === 'terrace';

                    return (
                        <g key={i}>
                            <path
                                d={s.d}
                                fill={s.fill}
                                stroke={s.blockId === selectedBlockId ? '#fff' : s.stroke}
                                strokeWidth={s.blockId === selectedBlockId ? 2 : s.strokeWidth}
                                strokeDasharray={s.strokeDasharray}
                                onMouseEnter={() => s.blockId && setHoveredBlockId(s.blockId)}
                                onMouseLeave={() => setHoveredBlockId(null)}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    if (s.blockId) setSelectedBlockId(s.blockId);
                                }}
                                style={{ cursor: s.blockId ? 'pointer' : 'default' }}
                            />
                            {/* Unit Grid Overlay */}
                            {s.type === 'top' && b?.unitArea && !isTerrace && (
                                <path
                                    d={s.d}
                                    fill="url(#unitGrid)"
                                    opacity={0.2}
                                    pointerEvents="none"
                                />
                            )}
                        </g>
                    );
                })}

                {/* VISUALIZATION OVERLAYS */}
                {analysisMode === 'wind' && windParticles.map((p, i) => {
                    const pt = projectParticle(p);
                    const tail = projectParticle({ x: p.x - Math.cos((windDirection - 90) * Math.PI / 180) * 5, y: p.y - Math.sin((windDirection - 90) * Math.PI / 180) * 5, z: p.z });
                    return (
                        <g key={`wind - ${i} `}>
                            <line x1={tail.ix} y1={tail.iy} x2={pt.ix} y2={pt.iy} stroke="#00d2ff" strokeWidth={1} opacity={0.6} />
                            <circle cx={pt.ix} cy={pt.iy} r={1.5} fill="#fff" />
                        </g>
                    );
                })}

                {analysisMode === 'sun' && (
                    <g>
                        {(() => {
                            const pt = projectParticle({ x: sunPos.x, y: sunPos.y, z: 100 });
                            return (
                                <g transform={`translate(${pt.ix}, ${pt.iy})`}>
                                    <circle r={8} fill="#fbbf24" style={{ filter: 'blur(4px)' }} opacity={0.5} />
                                    <circle r={6} fill="#fbbf24" />
                                    <circle r={3} fill="#fff" />
                                </g>
                            )
                        })()}
                    </g>
                )}
            </svg>

            {/* Tooltip */}
            {hoveredBlockId && !isDragging && (
                <div style={{
                    position: 'absolute', bottom: 24, left: '50%', transform: 'translateX(-50%)',
                    background: 'rgba(10,10,12,0.9)', backdropFilter: 'blur(16px)',
                    borderLeft: '1px solid rgba(255,255,255,0.1)',
                    borderRight: '1px solid rgba(255,255,255,0.1)',
                    borderBottom: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: 20,
                    padding: '10px 18px', pointerEvents: 'none', zIndex: 30,
                    display: 'flex', flexDirection: 'column', alignItems: 'center',
                    boxShadow: '0 12px 40px rgba(0,0,0,0.6)', borderTop: '1px solid rgba(255,255,255,0.2)'
                }}>
                    <div style={{ color: '#fff', fontSize: 13, fontWeight: 700 }}>{blocks.find(b => b.id === hoveredBlockId)?.programName}</div>
                    <div style={{ color: '#888', fontSize: 11, marginTop: 2 }}>{blocks.find(b => b.id === hoveredBlockId)?.description}</div>
                </div>
            )}
        </div>
    );
}
