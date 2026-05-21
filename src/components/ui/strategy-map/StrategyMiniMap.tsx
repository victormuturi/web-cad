import React, { useRef, useEffect, useImperativeHandle, forwardRef } from 'react';
import { useAnalysisStore } from '../../../store/analysisStore';
import { useSettingsStore } from '../../../store/settingsStore';
import { getSunPosition } from '../../../utils/weather';
import { project } from './utils/math';
import { useMapState } from './hooks/useMapState';
import { useMapInteraction } from './hooks/useMapInteraction';
import { drawShadows, drawWindParticles, drawShadowOverlay, getShadowHeatmapDataURL } from './layers/environment';
import { drawGISLayers } from './layers/gis';
import { drawNetworkLayers, drawH3Grid, drawNoiseMap } from './layers/network';
import { drawShapes, drawDraft, drawDraftPolyline } from './layers/shapes';
import { drawSiteBoundary, drawWalkability, drawWalkabilityRadius, drawPOIs, drawGrain, drawContextFootprints } from './layers/site';
import { drawOverlay, drawMobilityLegend } from './layers/overlay';
import { drawMobilityOverlays } from './layers/mobility';
import type { AnalysisMiniMapProps } from './types';
import { generateStrategySVG } from './utils/svg';
import { MousePointer2, BoxSelect, Scissors, Circle, Triangle, Download } from 'lucide-react';

export const StrategyMiniMap = forwardRef<any, AnalysisMiniMapProps>(({
    site,
    context,
    roads,
    width: propWidth,
    height: propHeight,
    highlightedRoadIds,
    grainAnalysis,
    showDimensions = true,
    drawMode = 'select',
    customShapes = [],
    onShapeAdd,
    onShapeUpdate,
    initialView = 'context',
    viewMode = 'site',
    highlightedPoiName,
    highlightCategory, // Accept prop
    selectedIndex,
    onShapeSelect,
    interactive = true,
    onFacilitySelect,
    walkabilityPolygon,
    activeTab,
    setDrawMode = () => { },
    massing // Added
}, ref) => {
    // --- Store Selectors ---
    const {
        activeGISLayer, gisLayers, isWindAnalysisEnabled,
        windSpeed, windDirection, showMorphology, morphologyMode,
        morphologyYear, showH3Grid, networkStats,
        sectionLine, solarTime, solarDate,
        evStations, showEVStations, gisData,
        isShadowOverlayActive, selectedSeasons, selectedTimes,
        showNoiseMap, showIncomeMap, // Added
        mobilityData, mobilityOverlays, // Mobility
        mapLabelLanguage // Translation
    } = useAnalysisStore();

    const { displayUnit } = useSettingsStore();

    const [intDimensions, setIntDimensions] = React.useState({ width: propWidth || 0, height: propHeight || 0 });
    const actualWidth = propWidth || intDimensions.width;
    const actualHeight = propHeight || intDimensions.height;

    // --- State & Hooks ---
    const [activeShapeTool, setActiveShapeTool] = React.useState('square');
    const [showShapeMenu, setShowShapeMenu] = React.useState(false);

    const canvasRef = useRef<HTMLCanvasElement>(null);
    const bgCanvasRef = useRef<HTMLCanvasElement>(null); // Layer for static content
    const containerRef = useRef<HTMLDivElement>(null);
    const cursorVLineRef = useRef<HTMLDivElement>(null);
    const cursorHLineRef = useRef<HTMLDivElement>(null);
    const cursorMarkerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (propWidth && propHeight) return;
        if (!containerRef.current) return;

        const observer = new ResizeObserver(entries => {
            if (!entries || entries.length === 0) return;
            const { width, height } = entries[0].contentRect;
            setIntDimensions({ width, height });
        });

        observer.observe(containerRef.current);
        return () => observer.disconnect();
    }, [propWidth, propHeight]);

    const { zoom, setZoom, offset, setOffset, bounds, rotation, setRotation, pitch, setPitch } = useMapState({
        site, context, width: actualWidth, height: actualHeight, initialView, viewMode, walkabilityPolygon
    });

    const {
        draftShape, draftPolyline,
        hoveredShapeIndex, hoveredRoad, hoveredFacility, cursorStyle, mousePos,
        toLocalCoords,
        handleMouseDown, handleMouseMove, handleMouseUp, handleMouseLeave
    } = useMapInteraction({
        width: actualWidth, height: actualHeight, zoom, offset, setOffset, bounds, interactive,
        drawMode, customShapes, onShapeAdd, onShapeUpdate, onShapeSelect,
        roads, onFacilitySelect, context,
        cursorVLineRef, cursorHLineRef, cursorMarkerRef,
        viewMode, rotation, setRotation, pitch, setPitch
    });

    // --- Wind Particles State ---
    const particlesRef = useRef<any[]>([]);
    const [tick, setTick] = React.useState(0);
    const animationFrameRef = useRef<number | null>(null);

    // --- Animation Loop ---
    useEffect(() => {
        const loop = () => {
            if (activeGISLayer === 'wind_micro' || isWindAnalysisEnabled) {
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

    // --- Wheel Zoom Listener ---
    useEffect(() => {
        const el = containerRef.current;
        if (!el || !interactive) return;

        const onWheel = (e: WheelEvent) => {
            if (drawMode !== 'select') return;
            e.preventDefault();

            const rect = el.getBoundingClientRect();
            const mx = (e.clientX - rect.left) - actualWidth / 2;
            const my = (e.clientY - rect.top) - actualHeight / 2;

            const zoomFactor = e.deltaY > 0 ? 0.9 : 1.1;
            const newZoom = Math.max(0.1, Math.min(200, zoom * zoomFactor));

            // Adjust offset to zoom toward mouse position
            const ratio = newZoom / zoom;
            const newOffsetX = mx - ratio * (mx - offset.x);
            const newOffsetY = my - ratio * (my - offset.y);

            setZoom(newZoom);
            setOffset({ x: newOffsetX, y: newOffsetY });
        };

        el.addEventListener('wheel', onWheel, { passive: false });
        return () => el.removeEventListener('wheel', onWheel);
    }, [interactive, drawMode, zoom, offset, actualWidth, actualHeight, setZoom, setOffset]);

    // --- 1. Background Render (Static Layers) ---
    useEffect(() => {
        const bgCanvas = bgCanvasRef.current;
        if (!bgCanvas || !bounds || actualWidth === 0 || actualHeight === 0) return;

        const ctx = bgCanvas.getContext('2d', { alpha: false });
        if (!ctx) return;

        const dpr = window.devicePixelRatio || 1;
        if (bgCanvas.width !== actualWidth * dpr || bgCanvas.height !== actualHeight * dpr) {
            bgCanvas.width = actualWidth * dpr;
            bgCanvas.height = actualHeight * dpr;
            bgCanvas.style.width = `${actualWidth}px`;
            bgCanvas.style.height = `${actualHeight}px`;
        }

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#111111';
        ctx.fillRect(0, 0, actualWidth, actualHeight);

        ctx.save();
        ctx.translate(actualWidth / 2 + offset.x, actualHeight / 2 + offset.y);
        ctx.scale(zoom, zoom);
        if (viewMode === 'site-3d') {
            ctx.scale(1, Math.cos((pitch || 0) * Math.PI / 180));
            ctx.rotate((rotation || 0) * Math.PI / 180);
        }
        ctx.translate(-actualWidth / 2, -actualHeight / 2);

        // Environment, GIS, Roads (Background content)
        const combinedDate = new Date(solarDate);
        combinedDate.setHours(Math.floor(solarTime), Math.floor((solarTime % 1) * 60), 0, 0);
        const sunPos = getSunPosition(combinedDate, bounds.minLat, bounds.minLng);

        if (isShadowOverlayActive) {
            drawShadowOverlay(ctx, site, context, customShapes, (massing && massing.blocks) ? massing.blocks : [], bounds, actualWidth, actualHeight, selectedSeasons, selectedTimes);
        } else {
            drawShadows(ctx, sunPos, site, context, bounds, actualWidth, actualHeight);
        }

        drawGISLayers(ctx, activeGISLayer, gisLayers, bounds, actualWidth, actualHeight, zoom, site);
        const showH3 = activeGISLayer === 'h3' || showH3Grid;
        drawH3Grid(ctx, showH3, context, bounds, actualWidth, actualHeight, zoom);
        drawNoiseMap(ctx, showNoiseMap, roads, bounds, actualWidth, actualHeight);

        if (activeTab === 'site' && showIncomeMap && gisData?.income_polygons) {
            const features = gisData.income_polygons.features || [];
            features.forEach((f: any) => {
                const geom = f.geometry;
                if (!geom) return;
                ctx.beginPath();
                if (geom.type === 'Polygon') {
                    geom.coordinates.forEach((ring: any[]) => {
                        ring.forEach(([lng, lat], i) => {
                            const p = project(lat, lng, bounds, actualWidth, actualHeight);
                            if (p) i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y);
                        });
                        ctx.closePath();
                    });
                }
                ctx.fillStyle = f.properties.fill || '#555';
                ctx.globalAlpha = 0.4;
                ctx.fill();
                ctx.globalAlpha = 1.0;
                ctx.strokeStyle = 'rgba(255,255,255,0.1)';
                ctx.lineWidth = 1 / zoom;
                ctx.stroke();
            });
        }

        drawNetworkLayers(ctx, roads, viewMode, zoom, highlightedRoadIds, hoveredRoad, bounds, actualWidth, actualHeight);
        const morphologySettings = { show: showMorphology, mode: morphologyMode, year: morphologyYear };
        drawContextFootprints(ctx, context, bounds, actualWidth, actualHeight, zoom, highlightedPoiName, morphologySettings, viewMode === 'site-3d');
        drawSiteBoundary(ctx, site, bounds, actualWidth, actualHeight, zoom, viewMode === 'site-3d');
        if (activeTab === 'facilities') drawWalkabilityRadius(ctx, site, bounds, actualWidth, actualHeight, zoom);
        drawWalkability(ctx, walkabilityPolygon, bounds, actualWidth, actualHeight, zoom);
        drawPOIs(ctx, context, highlightedPoiName, bounds, actualWidth, actualHeight, zoom, highlightCategory);

        if (showEVStations && evStations) {
            evStations.forEach(station => {
                const p = project(station.lat, station.lng, bounds, actualWidth, actualHeight);
                if (p) {
                    const size = 6 / zoom;
                    ctx.beginPath(); ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
                    ctx.fillStyle = '#34d399'; ctx.fill();
                    ctx.lineWidth = 1.5 / zoom; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.stroke();
                    ctx.beginPath(); ctx.moveTo(p.x, p.y - size / 2); ctx.lineTo(p.x, p.y + size / 2);
                    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 / zoom; ctx.stroke();
                }
            });
        }
        drawGrain(ctx, grainAnalysis, site, bounds, actualWidth, actualHeight);

        // Mobility overlays (desire lines, corridors, hotspots, gateways)
        drawMobilityOverlays(ctx, mobilityData, mobilityOverlays, bounds, actualWidth, actualHeight, zoom);

        ctx.restore();
    }, [
        actualWidth, actualHeight, zoom, offset, bounds, site, context, roads,
        activeGISLayer, gisLayers, showMorphology, morphologyMode, morphologyYear,
        showH3Grid, showNoiseMap, showIncomeMap, activeTab, highlightedRoadIds,
        hoveredRoad, highlightedPoiName, walkabilityPolygon, viewMode,
        solarTime, solarDate, isShadowOverlayActive, selectedSeasons, selectedTimes,
        grainAnalysis, highlightCategory, evStations, showEVStations, rotation, pitch,
        mobilityData, mobilityOverlays
    ]);

    // --- 2. Foreground Render (Dynamic/Animated Layers) ---
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas || !bounds || actualWidth === 0 || actualHeight === 0) return;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const dpr = window.devicePixelRatio || 1;
        if (canvas.width !== actualWidth * dpr || canvas.height !== actualHeight * dpr) {
            canvas.width = actualWidth * dpr;
            canvas.height = actualHeight * dpr;
            canvas.style.width = `${actualWidth}px`;
            canvas.style.height = `${actualHeight}px`;
        }

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, actualWidth, actualHeight);

        ctx.save();
        ctx.translate(actualWidth / 2 + offset.x, actualHeight / 2 + offset.y);
        ctx.scale(zoom, zoom);
        if (viewMode === 'site-3d') {
            ctx.scale(1, Math.cos((pitch || 0) * Math.PI / 180));
            ctx.rotate((rotation || 0) * Math.PI / 180);
        }
        ctx.translate(-actualWidth / 2, -actualHeight / 2);

        // Animated items
        if (isWindAnalysisEnabled && windSpeed && windDirection) {
            drawWindParticles(ctx, particlesRef.current, zoom);
        }

        // Interaction layers
        drawShapes(ctx, customShapes, selectedIndex ?? -1, hoveredShapeIndex, drawMode, bounds, actualWidth, actualHeight, zoom);
        drawDraft(ctx, draftShape, drawMode, zoom);
        const projectedSection = sectionLine?.points?.map((gp: any) => project(gp.lat, gp.lng, bounds, actualWidth, actualHeight)) || null;
        const worldMousePos = (mousePos && containerRef.current) ? toLocalCoords(mousePos.x, mousePos.y, containerRef.current) : null;
        drawDraftPolyline(ctx, draftPolyline, zoom, projectedSection, worldMousePos, drawMode);

        ctx.restore();

        // 8. Screen Space Overlay (Always on top)
        const displayUnit = useSettingsStore.getState().displayUnit;
        const hasActiveMobilityOverlay = Object.values(mobilityOverlays).some(v => v);

        drawOverlay(
            ctx, actualWidth, actualHeight, zoom, offset, bounds!, site, context,
            showDimensions, displayUnit, customShapes, selectedIndex ?? -1,
            hoveredShapeIndex, draftShape, highlightedPoiName, hoveredRoad,
            hoveredFacility, mousePos, hasActiveMobilityOverlay, mapLabelLanguage
        );

        // Mobility legend (rendered in screen space after overlay)
        if (hasActiveMobilityOverlay) {
            drawMobilityLegend(ctx, actualWidth, actualHeight, mobilityOverlays);
        }
    }, [
        actualWidth, actualHeight, zoom, offset, bounds, site, context,
        customShapes, selectedIndex, hoveredShapeIndex, drawMode, draftShape,
        tick, isWindAnalysisEnabled, windSpeed, windDirection,
        draftPolyline, mousePos, rotation, pitch, showDimensions,
        highlightedPoiName, hoveredRoad, hoveredFacility, mobilityOverlays,
        mapLabelLanguage
    ]);

    // Handle Export
    useImperativeHandle(ref, () => ({
        exportImage: () => {
            // ... export logic (unchanged for now, 3D export might be tricky but acceptable to just dump canvas)
            if (!bounds) return '';
            const svgString = generateStrategySVG({
                site,
                context,
                roads,
                customShapes,
                bounds,
                width: actualWidth,
                height: actualHeight,
                zoom,
                offset,
                morphologyMode: showMorphology ? morphologyMode : null,
                gisLayer: activeGISLayer,
                gisData: gisLayers, // Pass GIS layers for export
                walkabilityPolygon,
                showNoiseMap, // Pass Noise Map state
                isShadowOverlayActive,
                selectedSeasons,
                selectedTimes,
                solarTime,
                solarDate,
                shadowHeatmapDataURL: isShadowOverlayActive ? (getShadowHeatmapDataURL() || undefined) : undefined
            });
            const base64 = btoa(unescape(encodeURIComponent(svgString)));
            return `data:image/svg+xml;base64,${base64}`;
        }
    }));

    // --- Rich Toolbar Helper ---
    const renderToolbar = () => (
        <div style={{
            position: 'absolute', top: 16, left: 16, display: 'flex', flexDirection: 'column', gap: 6,
            background: 'rgba(20,20,20,0.85)', border: '1px solid rgba(255,255,255,0.1)',
            padding: 6, borderRadius: 12, backdropFilter: 'blur(12px)', zIndex: 50
        }}>
            {/* Select / Mouse */}
            <button
                onClick={() => setDrawMode('select')}
                style={{
                    padding: 10,
                    background: drawMode === 'select' ? 'rgba(59, 130, 246, 0.4)' : 'transparent',
                    borderRadius: 8, border: 'none', color: drawMode === 'select' ? '#fff' : '#888',
                    cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center'
                }}
                title="Selection Mode"
            >
                <MousePointer2 size={18} />
            </button>

            {/* Polyline */}
            <button
                onClick={() => setDrawMode('polyline')}
                style={{
                    padding: 10,
                    background: drawMode === 'polyline' ? 'rgba(59, 130, 246, 0.4)' : 'transparent',
                    borderRadius: 8, border: 'none', color: drawMode === 'polyline' ? '#fff' : '#888',
                    cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center'
                }}
                title="Polyline Tool"
            >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="5" cy="19" r="2" />
                    <circle cx="19" cy="5" r="2" />
                    <path d="M7 17L17 7" strokeDasharray="4 4" />
                </svg>
            </button>

            {/* Shapes Box */}
            <div style={{ position: 'relative' }}>
                <button
                    onClick={() => setShowShapeMenu(!showShapeMenu)}
                    style={{
                        padding: 10,
                        background: (['square', 'circle', 'triangle'].includes(drawMode || '')) ? 'rgba(59, 130, 246, 0.4)' : 'transparent',
                        borderRadius: 8, border: 'none', color: (['square', 'circle', 'triangle'].includes(drawMode || '')) ? '#fff' : '#888',
                        cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center'
                    }}
                    title="Add Geometric Shape"
                >
                    {activeShapeTool === 'square' && <BoxSelect size={18} />}
                    {activeShapeTool === 'circle' && <Circle size={18} />}
                    {activeShapeTool === 'triangle' && <Triangle size={18} />}
                </button>
                {showShapeMenu && (
                    <div style={{
                        position: 'absolute', left: '100%', top: 0, marginLeft: 8,
                        background: '#1a1a1a', border: '1px solid #333', borderRadius: 8,
                        display: 'flex', flexDirection: 'column', gap: 4, padding: 4,
                        boxShadow: '0 4px 12px rgba(0,0,0,0.5)'
                    }}>
                        <button onClick={() => { setActiveShapeTool('square'); setDrawMode('square'); setShowShapeMenu(false); }} style={{ padding: 8, borderRadius: 4, cursor: 'pointer', color: '#ccc', background: 'transparent', border: 'none' }}><BoxSelect size={16} /></button>
                        <button onClick={() => { setActiveShapeTool('circle'); setDrawMode('circle'); setShowShapeMenu(false); }} style={{ padding: 8, borderRadius: 4, cursor: 'pointer', color: '#ccc', background: 'transparent', border: 'none' }}><Circle size={16} /></button>
                        <button onClick={() => { setActiveShapeTool('triangle'); setDrawMode('triangle'); setShowShapeMenu(false); }} style={{ padding: 8, borderRadius: 4, cursor: 'pointer', color: '#ccc', background: 'transparent', border: 'none' }}><Triangle size={16} /></button>
                    </div>
                )}
            </div>

            {/* Scissors / Slice */}
            <button
                onClick={() => setDrawMode('slice')}
                style={{
                    padding: 10,
                    background: drawMode === 'slice' ? 'rgba(239, 68, 68, 0.2)' : 'transparent',
                    borderRadius: 8, border: 'none', color: drawMode === 'slice' ? '#ef4444' : '#888',
                    cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center'
                }}
                title="Slice/Snip Tool"
            >
                <Scissors size={18} />
            </button>

            {/* Section Tool */}
            <button
                onClick={() => {
                    const isSection = drawMode === 'section';
                    setDrawMode(isSection ? 'select' : 'section');
                    useAnalysisStore.getState().setActiveGISLayer(isSection ? null : 'section');
                }}
                style={{
                    padding: 10,
                    background: drawMode === 'section' ? 'rgba(168, 85, 247, 0.4)' : 'transparent',
                    borderRadius: 8,
                    border: drawMode === 'section' ? '1px solid rgba(168, 85, 247, 0.8)' : '1px solid transparent',
                    color: drawMode === 'section' ? '#fff' : '#888',
                    cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    marginTop: 8, paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.05)'
                }}
                title="Manual Section Cut Tool"
            >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M4 12H20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray="4 4" />
                    <path d="M4 12L8 10V14L4 12Z" fill="currentColor" />
                    <path d="M20 12L16 10V14L20 12Z" fill="currentColor" />
                </svg>
            </button>

            {/* Export */}
            <button
                onClick={() => {
                    const getInfographicName = () => {
                        if (showMorphology && morphologyMode) return morphologyMode.charAt(0).toUpperCase() + morphologyMode.slice(1);
                        if (activeGISLayer === 'uhi') return 'UHI';
                        if (activeGISLayer === 'cultural') return 'Pulse';
                        if (activeGISLayer === 'infrastructure') return 'Infra';
                        if (showIncomeMap) return 'Income';
                        if (showNoiseMap) return 'Noise';
                        if (walkabilityPolygon) return 'Walk';
                        if (isShadowOverlayActive) return 'Shadows';
                        return 'Strategy';
                    };

                    const areaName = site?.name || context?.identity?.place_name || 'Map';
                    const infoName = getInfographicName();
                    const fileName = `${areaName.replace(/\s+/g, '_')}_${infoName}.svg`;

                    const svgString = generateStrategySVG({
                        site, context, roads, customShapes, bounds, width: actualWidth, height: actualHeight, zoom, offset,
                        morphologyMode: showMorphology ? morphologyMode : null,
                        gisLayer: activeGISLayer, gisData: gisLayers, walkabilityPolygon,
                        showIncomeMap, incomeData: gisData?.income_polygons,
                        showNoiseMap,
                        isShadowOverlayActive, selectedSeasons, selectedTimes, solarTime, solarDate,
                        shadowHeatmapDataURL: isShadowOverlayActive ? (getShadowHeatmapDataURL() || undefined) : undefined
                    });
                    const base64 = btoa(unescape(encodeURIComponent(svgString)));
                    const link = document.createElement('a');
                    link.href = `data:image/svg+xml;base64,${base64}`;
                    link.download = fileName;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                }}
                style={{
                    padding: 10, background: 'transparent', borderRadius: 8, borderTop: '1px solid rgba(255,255,255,0.05)',
                    color: '#888', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    marginTop: 4, paddingTop: 12
                }}
                title="Export Map as SVG"
            >
                <Download size={18} />
            </button>
        </div>
    );

    return (
        <div
            ref={containerRef}
            style={{
                width: propWidth || '100%', height: propHeight || '100%',
                backgroundColor: '#09090b', borderRadius: 24, overflow: 'hidden', position: 'relative',
                cursor: cursorStyle
            }}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseLeave}
            onContextMenu={(e) => e.preventDefault()} // Disable native context menu
        >
            {/* Layer 1: Static Background (Buildings, Roads, GIS) */}
            <canvas
                ref={bgCanvasRef}
                style={{
                    display: 'block',
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: '100%'
                }}
            />

            {/* Layer 2: Dynamic Foreground (Wind, Interaction, Overlays) */}
            <canvas
                ref={canvasRef}
                style={{
                    display: 'block',
                    position: 'relative',
                    width: '100%',
                    height: '100%'
                }}
            />

            {/* Crosshairs Overlay */}
            <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
                <div ref={cursorVLineRef} style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 1, background: 'rgba(255,255,255,0.15)', pointerEvents: 'none' }} />
                <div ref={cursorHLineRef} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1, background: 'rgba(255,255,255,0.15)', pointerEvents: 'none' }} />
                <div ref={cursorMarkerRef} style={{ position: 'absolute', width: 8, height: 8, border: '2px solid #a855f7', pointerEvents: 'none' }} />
            </div>

            {/* Rich Toolbar (Top Left) */}
            {renderToolbar()}


            {drawMode !== 'select' && (
                <div style={{ position: 'absolute', top: 12, left: '50%', transform: 'translate(-50%)', background: '#3b82f6', color: '#fff', padding: '4px 8px', borderRadius: 4, fontSize: 10, pointerEvents: 'none' }}>
                    {drawMode.toUpperCase()} MODE
                </div>
            )}

            {/* Network Stats Overlay */}
            {viewMode === 'network' && networkStats && (
                <div className="absolute top-4 right-4 bg-neutral-900/90 backdrop-blur-md border border-neutral-700 p-4 rounded-xl shadow-2xl max-w-xs animate-in fade-in slide-in-from-right-4">
                    <h4 className="text-secondary-400 text-xs font-medium uppercase tracking-wider mb-3">Network Topology</h4>

                    <div className="space-y-4">
                        <div>
                            <div className="flex justify-between items-end mb-1">
                                <span className="text-neutral-400 text-xs">Grid Orientation</span>
                                <span className="text-white text-sm font-code">{((networkStats.gridness || 0) * 100).toFixed(0)}%</span>
                            </div>
                            <div className="h-1.5 w-full bg-neutral-800 rounded-full overflow-hidden">
                                <div
                                    className="h-full bg-gradient-to-r from-red-500 via-yellow-500 to-emerald-500"
                                    style={{ width: `${(networkStats.gridness || 0) * 100}%` }}
                                />
                            </div>
                            <p className="text-[10px] text-neutral-500 mt-1">
                                {(networkStats.gridness || 0) > 0.7 ? "Highly organized grid layout." :
                                    (networkStats.gridness || 0) > 0.4 ? "Mixed organic/planned layout." :
                                        "Organic, irregular street pattern."}
                            </p>
                        </div>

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

                        <div className="grid grid-cols-2 gap-2 mt-2">
                            <div className="bg-neutral-800/50 p-2 rounded">
                                <div className="text-[10px] text-neutral-500">Avg Circuity</div>
                                <div className="text-sm text-neutral-300 font-mono">{(networkStats.circuity || 1).toFixed(2)}x</div>
                            </div>
                            <div className="bg-neutral-800/50 p-2 rounded">
                                <div className="text-[10px] text-neutral-500">Avg Segment</div>
                                <div className="text-sm text-neutral-300 font-mono">{((networkStats.avg_segment_length || 0) * (displayUnit === 'ft' ? 3.28084 : 1)).toFixed(0)}{displayUnit}</div>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
});

StrategyMiniMap.displayName = 'StrategyMiniMap';
