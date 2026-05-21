import { StrategyMiniMap } from '../ui/StrategyMiniMap';
import MobilityPanel from '../ui/MobilityPanel';
import { useSettingsStore } from '../../store/settingsStore';
import { Coffee, Zap, Database, Thermometer, Wind, Layers, Activity, Eye, EyeOff, Settings2, PenTool, Map as MapIcon, Footprints } from 'lucide-react';
import { useAnalysisStore } from '../../store/analysisStore';
import { useState, useEffect, useRef } from 'react';
import { SunPathDiagram } from '../SunPathDiagram';
import { SquircleDonut } from '../ui/SquircleDonut';
import { useUIStore } from '../../store/uiStore';
import { booleanPointInPolygon, point, polygon } from '@turf/turf';

interface StrategyWorkflowProps {
    sites: any[];
    selectedSiteId: string | null;
    siteContext: any;
    roads: any[];
    highlightedPoiName: string | null;
    setHighlightedPoiName: (name: string | null) => void;
    siteGrain: any;
    drawMode: any;
    setDrawMode: (mode: any) => void;
    customShapes: any[];
    setCustomShapes: (shapes: any[] | ((prev: any[]) => any[])) => void;
    selectedShapeIndex: number;
    setSelectedShapeIndex: (index: number) => void;
    handleSliceApply?: (index: number) => void;
    onGeneratePaths?: () => void;
    currentMassing?: any; // Added
}

export function StrategyWorkflow({
    sites,
    selectedSiteId,
    siteContext,
    roads,
    highlightedPoiName,
    setHighlightedPoiName,
    siteGrain,
    drawMode,
    setDrawMode,
    customShapes,
    setCustomShapes,
    selectedShapeIndex,
    setSelectedShapeIndex,
    onGeneratePaths,
    currentMassing // Added
}: StrategyWorkflowProps) {
    const [hoverInfo, setHoverInfo] = useState<{ x: number, y: number, dist: number, elev: number, target: any, layer: any } | null>(null);
    const [showGrain] = useState(true);
    const { displayUnit } = useSettingsStore();

    const {
        solarTime, setSolarTime, solarDate, setSolarDate,
        windDirection, windSpeed,
        walkabilityPolygon,
        showMorphology, morphologyMode, morphologyYear, // New
        isTranslating // Added
    } = useAnalysisStore();

    const {
        activeGISLayer, setActiveGISLayer, fetchGISData, isFetchingGIS, gisData,
        fetchInfrastructure, infrastructureData,
        fetchCulturalPulse, culturalPulseData,
        fetchWalkability,
        incomeData, fetchIncomeData,
        showEVStations, toggleEVStations, fetchEVStations,
        realSurfaceTemp, fetchRealSurfaceTemp
    } = useAnalysisStore();

    const [activeTab, setActiveTab] = useState<'site' | 'facilities' | 'environmental' | 'gis' | 'mobility'>('site');
    const miniMapRef = useRef<any>(null);

    // Auto-trigger GIS sub-layer fetch
    useEffect(() => {
        const site = sites.find(s => s.id === selectedSiteId);
        if (!site) return;

        if (activeGISLayer === 'infrastructure' && !infrastructureData) {
            fetchInfrastructure(site.center.lat, site.center.lng);
        }
        if (activeGISLayer === 'cultural' && !culturalPulseData) {
            fetchCulturalPulse(site.center.lat, site.center.lng);
        }
    }, [activeGISLayer, selectedSiteId]);

    // Auto-trigger analysis on tab change
    useEffect(() => {
        const site = sites.find(s => s.id === selectedSiteId);
        if (!site) return;

        if (activeTab === 'gis' && selectedSiteId) {
            fetchGISData(site.center.lat, site.center.lng);
        }

        if (activeTab === 'facilities' && selectedSiteId) {
            fetchWalkability(site.center.lat, site.center.lng);
            fetchEVStations(site.center.lat, site.center.lng);
        }

        if (activeTab === 'site' && selectedSiteId) {
            fetchIncomeData(site.center.lat, site.center.lng);
        }

        if (activeTab === 'environmental' && selectedSiteId) {
            fetchRealSurfaceTemp(site.center.lat, site.center.lng);
        }

        if (activeTab === 'mobility' && selectedSiteId) {
            const { fetchMobilityData, mobilityData } = useAnalysisStore.getState();
            if (!mobilityData) {
                fetchMobilityData(site.center.lat, site.center.lng);
            }
        }
    }, [activeTab, selectedSiteId]);

    const visibleShapes = customShapes.filter(s => {
        if (!s.isSuggestion && s.type !== 'landscape' && s.subType !== 'plaza' && s.subType !== 'buffer' && !s.title?.includes('Passage')) return true;
        return true;
    });



    const getConversionFactor = () => {
        const map: Record<string, number> = { m: 1, cm: 100, mm: 1000, ft: 3.28084, in: 39.3701 };
        return map[displayUnit] || 1;
    };

    const getAreaConversionFactor = () => {
        const linear = getConversionFactor();
        return linear * linear;
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'row', gap: 32, height: '100%', minHeight: 0, paddingRight: 8 }}>
            {/* 1. VISUALIZER (LEFT) */}
            <div style={{ flex: '1 1 60%', display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{
                    flex: 1,
                    background: '#0a0a0c',
                    borderRadius: 24,
                    border: '1px solid rgba(255,255,255,0.08)',
                    overflow: 'hidden',
                    position: 'relative',
                    boxShadow: '0 20px 50px rgba(0,0,0,0.5), inset 0 0 40px rgba(0,0,0,0.3)',
                    backdropFilter: 'blur(10px)'
                }}>
                    <StrategyMiniMap
                        ref={miniMapRef}
                        site={sites.find(s => s.id === selectedSiteId)}
                        context={siteContext}
                        roads={roads}
                        massing={currentMassing} // Added
                        walkabilityPolygon={activeTab === 'facilities' ? walkabilityPolygon : null}
                        highlightCategory={useUIStore.getState().hoveredPoiCategory || useUIStore.getState().selectedPoiCategory}
                        highlightedPoiName={highlightedPoiName}
                        onFacilitySelect={(facility: any) => setHighlightedPoiName(facility ? facility.name : null)}
                        viewMode={useUIStore.getState().viewMode === '3D' ? 'site-3d' : 'site'} // Use store view mode to allow 3D toggle
                        activeTab={activeTab}
                        grainAnalysis={(showGrain && siteGrain) ? { angle: siteGrain.angle, origin: siteGrain.origin } : null}
                        showDimensions={true}
                        drawMode={drawMode as 'select' | 'square' | 'polyline' | 'slice' | 'section'}
                        setDrawMode={setDrawMode}
                        customShapes={visibleShapes}
                        setCustomShapes={setCustomShapes}
                        selectedIndex={selectedShapeIndex !== -1 ? selectedShapeIndex : undefined}
                        onShapeSelect={(index: number) => {
                            const shape = visibleShapes[index];
                            if (shape) {
                                const realIndex = customShapes.indexOf(shape);
                                setSelectedShapeIndex(realIndex);
                            }
                        }}
                        onShapeAdd={(shape: any) => {
                            if (drawMode === 'section' && (shape.type === 'polyline' || shape.type === 'line' || shape.type === 'section')) {
                                if (shape.geoPoints && shape.geoPoints.length >= 2) {
                                    useAnalysisStore.getState().setSectionLine({ points: shape.geoPoints });
                                    useAnalysisStore.getState().fetchSectionAnalysis(shape.geoPoints);
                                    setDrawMode('select');
                                    return;
                                }
                            }

                            if (drawMode === 'polyline') {
                                setCustomShapes(prev => [...prev, {
                                    ...shape,
                                    id: `poly-${Date.now()}`,
                                    type: 'polyline',
                                    color: '#3b82f6'
                                }]);
                                setDrawMode('select');
                                return;
                            }

                            if (shape.type === 'slice') {
                                const sliceGeo = shape.geo;
                                const deltaLat = sliceGeo.height / 111320;
                                const deltaLng = sliceGeo.width / (111320 * Math.cos(sliceGeo.lat * Math.PI / 180));
                                const minLat = sliceGeo.lat - deltaLat / 2;
                                const maxLat = sliceGeo.lat + deltaLat / 2;
                                const minLng = sliceGeo.lng - deltaLng / 2;
                                const maxLng = sliceGeo.lng + deltaLng / 2;

                                const remainingShapes = customShapes.filter(s => {
                                    if (!s.geo) return true;
                                    const lat = s.geo.lat;
                                    const lng = s.geo.lng;
                                    const isInside = lat >= minLat && lat <= maxLat && lng >= minLng && lng <= maxLng;
                                    return !isInside;
                                });

                                setCustomShapes(remainingShapes);
                                setDrawMode('select');
                            } else {
                                setCustomShapes((prev: any[]) => [...prev, shape]);
                                setSelectedShapeIndex(customShapes.length);
                            }
                        }}
                        onShapeUpdate={(index: number, newShape: any) => {
                            setCustomShapes((prev: any[]) => {
                                const next = [...prev];
                                next[index] = newShape;
                                return next;
                            });
                        }}
                        onShapeDelete={(index: number) => {
                            const newShapes = customShapes.filter((_, i) => i !== index);
                            setCustomShapes(newShapes);
                            setSelectedShapeIndex(-1);
                        }}
                    />
                </div>
            </div>

            {/* 2. STRATEGY SIDEBAR (RIGHT) */}
            <div style={{
                flex: '0 0 320px',
                display: 'flex',
                flexDirection: 'column',
                position: 'relative'
            }}>
                <div style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    background: 'rgba(255, 255, 255, 0.04)',
                    overflow: 'hidden',
                    borderRadius: 24,
                    margin: '0 0 12px 0',
                    border: '1px solid rgba(255,255,255,0.08)',
                    backdropFilter: 'blur(10px)'
                }}>
                    {/* SCROLLABLE PROPERTY WINDOW */}
                    <div style={{
                        flex: 1,
                        display: 'flex',
                        flexDirection: 'column',
                        overflowY: 'auto',
                        paddingBottom: 20, // Reduced space as nav is outside
                    }} className="no-scrollbar">

                        {activeTab === 'site' && (
                            <div style={{ display: 'flex', flexDirection: 'column' }}>
                                {/* TRANSLATION TOGGLE */}
                                <div style={{ padding: '12px 16px 0' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                                        <span style={{ fontSize: 8, color: '#666', fontWeight: 800, letterSpacing: '0.05em' }}>LABEL LANGUAGE</span>
                                        {isTranslating && <span style={{ fontSize: 8, color: '#3b82f6', fontWeight: 700, animation: 'pulse 1s infinite' }}>TRANSLATING...</span>}
                                    </div>
                                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                                        {[
                                            { code: '', label: 'ORIGINAL' },
                                            { code: 'en', label: 'EN' },
                                            { code: 'ja', label: 'JP' },
                                            { code: 'zh', label: 'ZH' },
                                            { code: 'ko', label: 'KO' },
                                            { code: 'es', label: 'ES' },
                                            { code: 'fr', label: 'FR' },
                                            { code: 'ar', label: 'AR' },
                                        ].map(lang => {
                                            const isActive = useAnalysisStore.getState().mapLabelLanguage === lang.code;
                                            return (
                                                <button
                                                    key={lang.code}
                                                    onClick={() => useAnalysisStore.getState().setMapLabelLanguage(lang.code)}
                                                    style={{
                                                        padding: '3px 8px', fontSize: 7, fontWeight: isActive ? 900 : 700,
                                                        background: isActive ? '#3b82f6' : 'rgba(255,255,255,0.04)',
                                                        color: isActive ? '#fff' : '#666',
                                                        border: isActive ? '1px solid #3b82f6' : '1px solid rgba(255,255,255,0.06)',
                                                        borderRadius: 4, cursor: 'pointer', transition: 'all 0.15s',
                                                        letterSpacing: '0.05em'
                                                    }}
                                                >
                                                    {lang.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                                <div style={{ padding: '16px 16px 0' }}>
                                    <div style={{ background: 'rgba(59, 130, 246, 0.05)', borderRadius: 8, padding: 12, border: '1px solid rgba(59, 130, 246, 0.1)' }}>
                                        <div style={{ fontSize: 9, color: '#60a5fa', fontWeight: 800, marginBottom: 8, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                <Database size={10} /> SOCIO_ECONOMIC_PROFILE (CENSUS)
                                            </div>
                                            <button
                                                onClick={useAnalysisStore.getState().toggleIncomeMap}
                                                style={{
                                                    background: useAnalysisStore.getState().showIncomeMap ? '#3b82f6' : 'rgba(255,255,255,0.1)',
                                                    color: useAnalysisStore.getState().showIncomeMap ? '#fff' : '#666',
                                                    border: 'none', borderRadius: 4, padding: '2px 6px', fontSize: 8, fontWeight: 800, cursor: 'pointer'
                                                }}
                                            >
                                                {useAnalysisStore.getState().showIncomeMap ? 'MAP_ON' : 'MAP_OFF'}
                                            </button>
                                        </div>
                                        {incomeData ? (
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                                <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
                                                    <div style={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>${incomeData.median_household_income?.toLocaleString() || 'N/A'}</div>
                                                    <span style={{ fontSize: 9, color: '#888' }}>USD/yr</span>
                                                </div>
                                                <div style={{ fontSize: 9, color: '#888', fontWeight: 600 }}>Median Household Income</div>
                                                <div style={{ fontSize: 8, color: '#555', marginTop: 4, lineHeight: 1.2 }}>{incomeData.area_name}</div>
                                            </div>
                                        ) : (
                                            <div style={{ fontSize: 9, color: '#666', fontStyle: 'italic' }}>Fetching US Census data...</div>
                                        )}
                                    </div>

                                    {/* Income Legend */}
                                    {useAnalysisStore.getState().showIncomeMap && (
                                        <div style={{ marginTop: 12, borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: 12 }}>
                                            <div style={{ fontSize: 8, color: '#666', fontWeight: 700, textTransform: 'uppercase', marginBottom: 8 }}>Household Income Legend</div>
                                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                                                {[
                                                    { label: '< $30k', color: '#fee5d9' },
                                                    { label: '$30k-50k', color: '#fcae91' },
                                                    { label: '$50k-75k', color: '#fb6a4a' },
                                                    { label: '$75k-100k', color: '#de2d26' },
                                                    { label: '> $100k', color: '#a50f15' }
                                                ].map((item) => (
                                                    <div key={item.label} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                        <div style={{ width: 8, height: 8, borderRadius: 2, background: item.color }} />
                                                        <span style={{ fontSize: 9, color: '#aaa' }}>{item.label}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                                <div style={{ padding: '20px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                                    {onGeneratePaths && (
                                        <button
                                            onClick={onGeneratePaths}
                                            style={{
                                                background: '#3b82f6', border: 'none', borderRadius: 4, padding: '8px 10px',
                                                fontSize: 9, fontWeight: 900, color: '#fff', cursor: 'pointer'
                                            }}
                                        >
                                            EXECUTE_GEN_PATHS
                                        </button>
                                    )}

                                    {selectedShapeIndex !== -1 && customShapes[selectedShapeIndex] ? (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                                            <div style={{ display: 'flex', background: 'rgba(255,255,255,0.03)' }}>
                                                <div style={{ width: 80, padding: '6px 10px', fontSize: 9, color: '#555' }}>IDENTIFIER</div>
                                                <input
                                                    type="text"
                                                    value={customShapes[selectedShapeIndex].title || ''}
                                                    onChange={(e) => {
                                                        const newS = { ...customShapes[selectedShapeIndex], title: e.target.value };
                                                        setCustomShapes(prev => {
                                                            const n = [...prev];
                                                            n[selectedShapeIndex] = newS;
                                                            return n;
                                                        });
                                                    }}
                                                    style={{ flex: 1, background: 'transparent', border: 'none', color: '#fff', fontSize: 11, padding: '4px 10px', outline: 'none' }}
                                                />
                                            </div>
                                            {customShapes[selectedShapeIndex].geo && (
                                                <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 1 }}>
                                                    <div style={{ display: 'flex', background: 'rgba(255,255,255,0.03)' }}>
                                                        <div style={{ width: 80, padding: '6px 10px', fontSize: 9, color: '#555' }}>DIM_WIDTH</div>
                                                        <div style={{ padding: '6px 10px', fontSize: 11, color: '#eee' }}>
                                                            {Math.round(customShapes[selectedShapeIndex].geo.width * getConversionFactor())}{displayUnit}
                                                        </div>
                                                    </div>
                                                    <div style={{ display: 'flex', background: 'rgba(255,255,255,0.03)', marginTop: 1 }}>
                                                        <div style={{ width: 80, padding: '6px 10px', fontSize: 9, color: '#555' }}>DIM_DEPTH</div>
                                                        <div style={{ padding: '6px 10px', fontSize: 11, color: '#eee' }}>
                                                            {Math.round(customShapes[selectedShapeIndex].geo.height * getConversionFactor())}{displayUnit}
                                                        </div>
                                                    </div>
                                                    <div style={{ display: 'flex', background: 'rgba(59, 130, 246, 0.1)', marginTop: 4 }}>
                                                        <div style={{ width: 80, padding: '6px 10px', fontSize: 9, color: '#3b82f6', fontWeight: 800 }}>CALC_AREA</div>
                                                        <div style={{ padding: '6px 10px', fontSize: 11, color: '#fff', fontWeight: 800 }}>
                                                            {Math.round((customShapes[selectedShapeIndex].geo.width * customShapes[selectedShapeIndex].geo.height) * getAreaConversionFactor()).toLocaleString()} {displayUnit}²
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                            <button
                                                onClick={() => {
                                                    const newShapes = customShapes.filter((_, i) => i !== selectedShapeIndex);
                                                    setCustomShapes(newShapes);
                                                    setSelectedShapeIndex(-1);
                                                }}
                                                style={{
                                                    width: '100%', padding: '6px', background: '#ef444411', color: '#ef4444',
                                                    border: 'none', borderRadius: 4, fontSize: 9, fontWeight: 700, cursor: 'pointer', marginTop: 12
                                                }}
                                            >
                                                DELETE_OBJECT
                                            </button>
                                        </div>
                                    ) : (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                                            <div style={{ background: 'rgba(255,255,255,0.02)', padding: 12, textAlign: 'center' }}>
                                                <div style={{ fontSize: 9, color: '#444' }}>[ NO_OBJECT_SELECTED ]</div>
                                            </div>

                                            {/* Morphology Section */}
                                            <div style={{ borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: 16 }}>
                                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                                                    <div style={{ fontSize: 9, fontWeight: 900, color: '#60a5fa', letterSpacing: '0.1em' }}>MORPHOLOGY_ANALYSIS</div>
                                                    <div
                                                        onClick={() => useAnalysisStore.getState().setShowMorphology(!showMorphology)}
                                                        style={{
                                                            cursor: 'pointer',
                                                            padding: '2px 8px',
                                                            background: showMorphology ? '#3b82f6' : 'rgba(255,255,255,0.05)',
                                                            color: showMorphology ? '#fff' : '#555',
                                                            borderRadius: 4, fontSize: 8, fontWeight: 900
                                                        }}
                                                    >
                                                        {showMorphology ? 'ACTIVE' : 'INACTIVE'}
                                                    </div>
                                                </div>

                                                {showMorphology && (
                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                                                        <div style={{ display: 'flex', gap: 2, background: 'rgba(255,255,255,0.03)', padding: 2, borderRadius: 6 }}>
                                                            {['type', 'age', 'typology', 'lot'].map((m: any) => (
                                                                <button
                                                                    key={m}
                                                                    onClick={() => useAnalysisStore.getState().setMorphologyMode(m)}
                                                                    style={{
                                                                        flex: 1, padding: '6px 4px', fontSize: 8, fontWeight: 800,
                                                                        background: morphologyMode === m ? '#3b82f6' : 'transparent',
                                                                        color: morphologyMode === m ? '#fff' : '#666',
                                                                        border: 'none', borderRadius: 4, cursor: 'pointer', transition: 'all 0.2s'
                                                                    }}
                                                                >
                                                                    {m.toUpperCase()}
                                                                </button>
                                                            ))}
                                                        </div>

                                                        {morphologyMode === 'age' && (
                                                            <div style={{ padding: '0 8px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                                    <span style={{ fontSize: 8, color: '#555', fontWeight: 800 }}>TARGET_EPOCH</span>
                                                                    <span style={{ fontSize: 12, color: '#60a5fa', fontWeight: 900, fontFamily: 'monospace' }}>{morphologyYear}</span>
                                                                </div>
                                                                <input
                                                                    type="range" min="1900" max="2026" step="1"
                                                                    value={morphologyYear}
                                                                    onChange={(e) => useAnalysisStore.getState().setMorphologyYear(parseInt(e.target.value))}
                                                                    style={{ width: '100%', accentColor: '#3b82f6' }}
                                                                />
                                                            </div>
                                                        )}

                                                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, padding: '0 4px' }}>
                                                            {morphologyMode === 'type' && [
                                                                { c: '#fbbf24', l: 'Residential' }, { c: '#f87171', l: 'Commercial' },
                                                                { c: '#60a5fa', l: 'Office' }, { c: '#a855f7', l: 'Industrial' }
                                                            ].map(item => (
                                                                <div key={item.l} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                                    <div style={{ width: 6, height: 6, borderRadius: '50%', background: item.c }} />
                                                                    <span style={{ fontSize: 8, color: '#999', fontWeight: 600 }}>{item.l.toUpperCase()}</span>
                                                                </div>
                                                            ))}
                                                            {morphologyMode === 'typology' && [
                                                                { c: '#818cf8', l: 'Apartment' }, { c: '#c084fc', l: 'Townhouse' },
                                                                { c: '#f472b6', l: 'Duplex' }
                                                            ].map(item => (
                                                                <div key={item.l} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                                    <div style={{ width: 6, height: 6, borderRadius: 1, background: item.c }} />
                                                                    <span style={{ fontSize: 8, color: '#999', fontWeight: 600 }}>{item.l.toUpperCase()}</span>
                                                                </div>
                                                            ))}
                                                            {morphologyMode === 'lot' && [
                                                                { c: '#3b82f6', l: 'Island' }, { c: '#c084fc', l: 'Corner' },
                                                                { c: '#f472b6', l: 'Through' }, { c: '#94a3b8', l: 'Standard' },
                                                                { c: '#818cf8', l: 'Interior' }
                                                            ].map(item => (
                                                                <div key={item.l} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                                    <div style={{ width: 6, height: 6, borderRadius: '50%', background: item.c }} />
                                                                    <span style={{ fontSize: 8, color: '#999', fontWeight: 600 }}>{item.l.toUpperCase()}</span>
                                                                </div>
                                                            ))}
                                                            {morphologyMode === 'age' && [
                                                                { c: '#78350f', l: 'Historic' }, { c: '#b45309', l: 'Modernist' },
                                                                { c: '#71717a', l: 'Functional' }, { c: '#3b82f6', l: 'Contemp' }
                                                            ].map(item => (
                                                                <div key={item.l} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                                    <div style={{ width: 6, height: 6, borderRadius: 2, background: item.c }} />
                                                                    <span style={{ fontSize: 8, color: '#999', fontWeight: 600 }}>{item.l.toUpperCase()}</span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Invisible Layers Section */}
                                            <div style={{ borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: 16 }}>
                                                <div style={{ fontSize: 9, fontWeight: 900, color: '#10b981', letterSpacing: '0.1em', marginBottom: 12 }}>INVISIBLE_LAYERS</div>
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                                    <button
                                                        onClick={() => {
                                                            const current = useAnalysisStore.getState().activeGISLayer;
                                                            useAnalysisStore.getState().setActiveGISLayer(current === 'infrastructure' ? null : 'infrastructure');
                                                        }}
                                                        style={{
                                                            display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px',
                                                            background: activeGISLayer === 'infrastructure' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(255,255,255,0.03)',
                                                            border: activeGISLayer === 'infrastructure' ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid transparent',
                                                            borderRadius: 6, cursor: 'pointer', transition: 'all 0.2s', width: '100%', textAlign: 'left'
                                                        }}
                                                    >
                                                        <div style={{ width: 12, height: 12, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                                            <div style={{ width: 8, height: 2, background: '#10b981', borderRadius: 1 }} />
                                                        </div>
                                                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                            <span style={{ fontSize: 9, fontWeight: 800, color: activeGISLayer === 'infrastructure' ? '#10b981' : '#fff' }}>HIDDEN_INFRA</span>
                                                            <span style={{ fontSize: 7, color: '#555' }}>Subsurface utility networks</span>
                                                        </div>
                                                    </button>

                                                    <button
                                                        onClick={() => {
                                                            const current = useAnalysisStore.getState().activeGISLayer;
                                                            useAnalysisStore.getState().setActiveGISLayer(current === 'cultural' ? null : 'cultural');
                                                        }}
                                                        style={{
                                                            display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px',
                                                            background: activeGISLayer === 'cultural' ? 'rgba(168, 85, 247, 0.2)' : 'rgba(255,255,255,0.03)',
                                                            border: activeGISLayer === 'cultural' ? '1px solid rgba(168, 85, 247, 0.4)' : '1px solid transparent',
                                                            borderRadius: 6, cursor: 'pointer', transition: 'all 0.2s', width: '100%', textAlign: 'left'
                                                        }}
                                                    >
                                                        <div style={{ width: 12, height: 12, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                                            <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#a855f7' }} />
                                                        </div>
                                                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                            <span style={{ fontSize: 9, fontWeight: 800, color: activeGISLayer === 'cultural' ? '#a855f7' : '#fff' }}>CULTURAL_PULSE</span>
                                                            <span style={{ fontSize: 7, color: '#555' }}>Human activity and POI density</span>
                                                        </div>
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {/* MASSING & SITE TARGETS (Merged from Gen) */}
                                <div style={{ padding: '0 16px 20px', display: 'flex', flexDirection: 'column', gap: 16, borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: 20 }}>
                                    <div style={{ fontSize: 9, fontWeight: 900, color: '#60a5fa', letterSpacing: '0.1em' }}>SITE_GENERATION_TARGETS</div>

                                    {/* NOISE FIELD */}
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <span style={{ fontSize: 9, color: '#aaa', fontWeight: 700 }}>NOISE_ATTENUATION</span>
                                            <span style={{ fontSize: 9, color: '#fff' }}>65%</span>
                                        </div>
                                        <input type="range" step="1" min="0" max="100" defaultValue="65" style={{ accentColor: '#3b82f6' }} />
                                    </div>

                                    {/* ACCESS FIELD */}
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <span style={{ fontSize: 9, color: '#aaa', fontWeight: 700 }}>ACCESS_PERMEABILITY</span>
                                            <span style={{ fontSize: 9, color: '#fff' }}>HIGH</span>
                                        </div>
                                        <div style={{ display: 'flex', gap: 4 }}>
                                            {['LOW', 'MED', 'HIGH'].map(v => (
                                                <button key={v} style={{ flex: 1, padding: '4px', fontSize: 8, background: v === 'HIGH' ? '#3b82f6' : '#222', border: 'none', color: '#fff', borderRadius: 2 }}>{v}</button>
                                            ))}
                                        </div>
                                    </div>

                                    {/* SOLAR FIELD */}
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <span style={{ fontSize: 9, color: '#aaa', fontWeight: 700 }}>SOLAR_EXPOSURE_TARGET</span>
                                            <span style={{ fontSize: 9, color: '#fff' }}>4.2kWh</span>
                                        </div>
                                        <input type="range" step="0.1" min="0" max="10" defaultValue="4.2" style={{ accentColor: '#fbbf24' }} />
                                    </div>
                                </div>
                            </div>
                        )}

                        {activeTab === 'facilities' && (
                            <div style={{ display: 'flex', flexDirection: 'column' }}>
                                {/* Walkability Analysis Header */}
                                <div style={{ padding: '20px 16px 0', display: 'flex', flexDirection: 'column', gap: 12 }}>
                                    {/* EV TOGGLE */}
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(255,255,255,0.03)', padding: '8px 10px', borderRadius: 4 }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                            <Zap size={12} color={showEVStations ? '#34d399' : '#555'} />
                                            <span style={{ fontSize: 9, color: showEVStations ? '#fff' : '#888', fontWeight: 700 }}>EV_CHARGING_NET</span>
                                        </div>
                                        <button
                                            onClick={toggleEVStations}
                                            style={{
                                                background: showEVStations ? '#34d399' : 'rgba(255,255,255,0.05)',
                                                color: showEVStations ? '#000' : '#666',
                                                border: 'none', borderRadius: 2, padding: '2px 6px', fontSize: 8, fontWeight: 800, cursor: 'pointer'
                                            }}
                                        >
                                            {showEVStations ? 'VISIBLE' : 'HIDDEN'}
                                        </button>
                                    </div>

                                    {/* 5-Min Walk Analysis */}
                                    {walkabilityPolygon && siteContext?.pois ? (
                                        (() => {
                                            // 1. Filter POIs inside walkability polygon
                                            // Convert walkabilityPolygon to Turf format: [[[lng, lat], ...]] (closed loop)
                                            const polyCoords = walkabilityPolygon.map(p => [p.lng, p.lat]);
                                            if (polyCoords.length > 0 && (polyCoords[0][0] !== polyCoords[polyCoords.length - 1][0] || polyCoords[0][1] !== polyCoords[polyCoords.length - 1][1])) {
                                                polyCoords.push(polyCoords[0]); // Close loop
                                            }

                                            let walkablePois = [];
                                            try {
                                                const searchPoly = polygon([polyCoords]);
                                                walkablePois = siteContext.pois.filter((poi: any) => {
                                                    const pt = point([poi.coords.lng, poi.coords.lat]);
                                                    return booleanPointInPolygon(pt, searchPoly);
                                                });
                                            } catch (e) {
                                                console.error("Walkability Filter Error", e);
                                                walkablePois = siteContext.pois; // Fallback
                                            }

                                            // 2. Aggregate Data for Squircle
                                            const categoryColors: Record<string, string> = {
                                                'restaurant': '#60a5fa', 'cafe': '#3b82f6', 'shop': '#2563eb',
                                                'healthcare': '#1d4ed8', 'education': '#1e40af', 'transport': '#93c5fd',
                                                'leisure': '#bfdbfe', 'office': '#1e3a8a', 'commercial': '#172554', 'hotel': '#60a5fa',
                                                'other': '#dbeafe'
                                            };

                                            const counts: Record<string, number> = {};
                                            walkablePois.forEach((p: any) => {
                                                const type = p.type || 'other';
                                                counts[type] = (counts[type] || 0) + 1;
                                            });

                                            const graphData = Object.entries(counts)
                                                .map(([name, value]) => ({
                                                    name,
                                                    value: value as number,
                                                    color: categoryColors[name] || '#9ca3af'
                                                }))
                                                .sort((a, b) => b.value - a.value);

                                            // 3. Render
                                            return (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                                                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: 8 }}>
                                                        <SquircleDonut
                                                            data={graphData}
                                                            width={220}
                                                            height={220}
                                                            thickness={24}
                                                            radius={40}
                                                            label="ACCESSIBLE"
                                                            subLabel={`${walkablePois.length}`}
                                                            glow={true}
                                                            onHover={() => {
                                                                // Highlight visually?
                                                                // We don't have direct filtering on map from here yet, but we have highlightedPoiName
                                                                // Maybe we can repurpose highlightedPoiName to support Category hovering?
                                                                // For now, let's skip category hover on map unless store supports it.
                                                                // BUT, user asked for existing functionalities.
                                                                // existing SquircleDonut calls setHoveredPoiCategory in UIStore store.
                                                                // StrategyMiniMap should ideally react to that.
                                                            }}
                                                        />
                                                        <div style={{ fontSize: 9, color: '#666', marginTop: -10, fontStyle: 'italic' }}>
                                                            Inside 5-min Walk Zone
                                                        </div>
                                                    </div>

                                                    {/* Category Breakdown Counts explicitly */}
                                                    <div style={{
                                                        display: 'grid',
                                                        gridTemplateColumns: 'repeat(2, 1fr)',
                                                        gap: '8px 12px',
                                                        padding: '0 12px',
                                                        marginBottom: 8
                                                    }}>
                                                        {graphData.map((item, i) => (
                                                            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                                <div style={{ width: 6, height: 6, borderRadius: 1.5, background: item.color }} />
                                                                <div style={{ display: 'flex', justifyContent: 'space-between', flex: 1, alignItems: 'baseline' }}>
                                                                    <span style={{ fontSize: 9, color: '#888', textTransform: 'uppercase', letterSpacing: '0.2px' }}>{item.name}</span>
                                                                    <span style={{ fontSize: 9, color: '#efeff1', fontWeight: 600 }}>{item.value}</span>
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>

                                                    {/* Filtered List */}
                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                                        {walkablePois
                                                            .sort((a: any, b: any) => {
                                                                // Sort by distance to center
                                                                const site = sites.find(s => s.id === selectedSiteId);
                                                                if (!site) return 0;
                                                                const distA = Math.pow(a.coords.lat - site.center.lat, 2) + Math.pow(a.coords.lng - site.center.lng, 2);
                                                                const distB = Math.pow(b.coords.lat - site.center.lat, 2) + Math.pow(b.coords.lng - site.center.lng, 2);
                                                                return distA - distB;
                                                            })
                                                            .slice(0, 15) // Limit list
                                                            .map((poi: any, i: number) => (
                                                                <div key={i}
                                                                    onMouseEnter={() => setHighlightedPoiName(poi.name)}
                                                                    onMouseLeave={() => setHighlightedPoiName(null)}
                                                                    style={{
                                                                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                                                                        padding: '6px 10px',
                                                                        background: highlightedPoiName === poi.name ? '#1a1a1c' : 'rgba(255,255,255,0.01)',
                                                                        borderRadius: 4, cursor: 'crosshair'
                                                                    }}>
                                                                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                                        <span style={{ fontSize: 10, color: '#ccc' }}>{poi.name}</span>
                                                                        <span style={{ fontSize: 8, color: categoryColors[poi.type] || '#666' }}>{poi.type.toUpperCase()}</span>
                                                                    </div>
                                                                    {/* Distance Badge? */}
                                                                </div>
                                                            ))}
                                                        {walkablePois.length > 15 && (
                                                            <div style={{ padding: 8, fontSize: 9, color: '#555', textAlign: 'center' }}>
                                                                + {walkablePois.length - 15} more...
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })()
                                    ) : (
                                        <div style={{ padding: 20, textAlign: 'center', color: '#666', fontSize: 10, fontStyle: 'italic' }}>
                                            Calculating walkability...
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        {activeTab === 'environmental' && (
                            <div style={{ display: 'flex', flexDirection: 'column' }}>
                                <div style={{ padding: '20px 16px', display: 'flex', flexDirection: 'column', gap: 16 }}>
                                    <SunPathDiagram />

                                    {/* UHI LAYER TOGGLE */}
                                    <div style={{ padding: '0 0 4px' }}>
                                        <div style={{ background: 'rgba(255, 100, 0, 0.05)', borderRadius: 8, padding: 12, border: '1px solid rgba(255, 100, 0, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                            <div style={{ fontSize: 9, color: '#ff6400', fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
                                                <Thermometer size={10} /> URBAN_HEAT_ISLAND (UHI)
                                            </div>
                                            <button
                                                onClick={() => useAnalysisStore.getState().setActiveGISLayer(activeGISLayer === 'uhi' ? null : 'uhi')}
                                                style={{
                                                    background: activeGISLayer === 'uhi' ? '#ff6400' : 'rgba(255,255,255,0.1)',
                                                    color: activeGISLayer === 'uhi' ? '#fff' : '#666',
                                                    border: 'none', borderRadius: 4, padding: '2px 6px', fontSize: 8, fontWeight: 800, cursor: 'pointer'
                                                }}
                                            >
                                                {activeGISLayer === 'uhi' ? 'ACTIVE' : 'INACTIVE'}
                                            </button>
                                        </div>
                                    </div>

                                    {/* LST PANEL */}
                                    <div style={{ padding: '0 0 4px' }}>
                                        <div style={{ background: 'rgba(244, 63, 94, 0.05)', borderRadius: 8, padding: 12, border: '1px solid rgba(244, 63, 94, 0.1)' }}>
                                            <div style={{ fontSize: 9, color: '#f43f5e', fontWeight: 800, marginBottom: 8, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                    <Thermometer size={10} /> LAND_SURFACE_TEMP (REAL)
                                                </div>
                                                <select
                                                    style={{
                                                        background: 'rgba(0,0,0,0.3)', color: '#eee', border: '1px solid #333',
                                                        fontSize: 9, borderRadius: 4, padding: '2px 4px', outline: 'none', cursor: 'pointer'
                                                    }}
                                                    onChange={(e) => {
                                                        const s = sites.find(x => x.id === selectedSiteId);
                                                        if (s) fetchRealSurfaceTemp(s.center.lat, s.center.lng, e.target.value);

                                                        // Auto-update Solar Date based on Season
                                                        const year = new Date().getFullYear();
                                                        if (e.target.value === 'winter') setSolarDate(new Date(year, 0, 15)); // Jan
                                                        if (e.target.value === 'spring') setSolarDate(new Date(year, 3, 15)); // Apr
                                                        if (e.target.value === 'summer') setSolarDate(new Date(year, 6, 15)); // Jul
                                                        if (e.target.value === 'fall') setSolarDate(new Date(year, 9, 15));   // Oct
                                                    }}
                                                >
                                                    <option value="current">CURRENT</option>
                                                    <option value="winter">WINTER (JAN)</option>
                                                    <option value="spring">SPRING (APR)</option>
                                                    <option value="summer">SUMMER (JUL)</option>
                                                    <option value="fall">FALL (OCT)</option>
                                                </select>
                                            </div>
                                            {realSurfaceTemp ? (
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                                    <div style={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>{realSurfaceTemp.value.toFixed(1)}°{realSurfaceTemp.unit}</div>
                                                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                        <span style={{ fontSize: 8, color: '#888' }}>Avg 7-Day Observation</span>
                                                        <span style={{ fontSize: 8, color: '#555' }}>{realSurfaceTemp.period}</span>
                                                    </div>
                                                </div>
                                            ) : (
                                                <div style={{ fontSize: 9, color: '#666', fontStyle: 'italic' }}>Fetching satellite data...</div>
                                            )}
                                        </div>
                                    </div>

                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                                        <div style={{ display: 'flex', background: 'rgba(255,255,255,0.03)', alignItems: 'center' }}>
                                            <div style={{ width: 60, padding: '6px 10px', fontSize: 9, color: '#555' }}>TIME</div>
                                            <input type="range" min="0" max="23.9" step="0.1" value={solarTime} onChange={(e) => setSolarTime(parseFloat(e.target.value))} style={{ flex: 1, margin: '0 10px' }} />
                                            <div style={{ width: 50, fontSize: 10, color: '#fbbf24', textAlign: 'right' }}>{Math.floor(solarTime).toString().padStart(2, '0')}:00</div>
                                        </div>
                                        <div style={{ display: 'flex', background: 'rgba(255,255,255,0.03)', alignItems: 'center' }}>
                                            <div style={{ width: 60, padding: '6px 10px', fontSize: 9, color: '#555' }}>DATE</div>
                                            <input type="range" min="0" max="364" step="1" value={getDayOfYear(solarDate)} onChange={(e) => {
                                                const day = parseInt(e.target.value);
                                                const date = new Date(new Date().getFullYear(), 0, 1 + day);
                                                setSolarDate(date);
                                            }} style={{ flex: 1, margin: '0 10px' }} />
                                            <div style={{ width: 50, fontSize: 10, color: '#fbbf24', textAlign: 'right' }}>{solarDate.toLocaleDateString(undefined, { month: 'short' }).toUpperCase()}</div>
                                        </div>
                                    </div>

                                    {/* SHADOW OVERLAY ANALYSIS */}
                                    <div style={{ borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: 16, marginTop: 8 }}>
                                        <div style={{ fontSize: 9, fontWeight: 900, color: '#fbbf24', letterSpacing: '0.1em', marginBottom: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                            SHADOW_OVERLAY_ANALYSIS
                                            <div
                                                onClick={() => useAnalysisStore.getState().setShadowOverlayActive(!useAnalysisStore.getState().isShadowOverlayActive)}
                                                style={{
                                                    cursor: 'pointer', padding: '2px 8px', borderRadius: 4, fontSize: 8, fontWeight: 900,
                                                    background: useAnalysisStore.getState().isShadowOverlayActive ? '#fbbf24' : 'rgba(255,255,255,0.05)',
                                                    color: useAnalysisStore.getState().isShadowOverlayActive ? '#000' : '#555'
                                                }}
                                            >
                                                {useAnalysisStore.getState().isShadowOverlayActive ? 'ACTIVE' : 'INACTIVE'}
                                            </div>
                                        </div>

                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                            {/* SEASONS */}
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                                <div style={{ fontSize: 8, color: '#555', fontWeight: 800 }}>SELECT_SEASONS</div>
                                                <div style={{ display: 'flex', gap: 4 }}>
                                                    {['winter', 'spring', 'summer', 'fall'].map(s => {
                                                        const colors: Record<string, string> = {
                                                            winter: '#3b82f6', spring: '#22c55e', summer: '#f97316', fall: '#a855f7'
                                                        };
                                                        const color = colors[s];
                                                        const isSelected = useAnalysisStore.getState().selectedSeasons.includes(s);

                                                        return (
                                                            <button
                                                                key={s}
                                                                onClick={() => useAnalysisStore.getState().toggleSeason(s)}
                                                                style={{
                                                                    flex: 1, padding: '6px 2px', fontSize: 8, fontWeight: 800, borderRadius: 4, cursor: 'pointer',
                                                                    background: isSelected ? `${color}33` : 'rgba(255,255,255,0.03)',
                                                                    color: isSelected ? color : '#666',
                                                                    border: isSelected ? `1px solid ${color}66` : '1px solid transparent'
                                                                }}
                                                            >
                                                                {s.toUpperCase()}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>

                                            {/* TIMES */}
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                                <div style={{ fontSize: 8, color: '#555', fontWeight: 800 }}>SELECT_TIMES</div>
                                                <div style={{ display: 'flex', gap: 4 }}>
                                                    {[
                                                        { label: 'MORNING', value: 9 },
                                                        { label: 'NOON', value: 12 },
                                                        { label: 'EVENING', value: 15 }
                                                    ].map(t => (
                                                        <button
                                                            key={t.label}
                                                            onClick={() => useAnalysisStore.getState().toggleTime(t.value)}
                                                            style={{
                                                                flex: 1, padding: '6px 2px', fontSize: 8, fontWeight: 800, borderRadius: 4, cursor: 'pointer',
                                                                background: useAnalysisStore.getState().selectedTimes.includes(t.value) ? 'rgba(251, 191, 36, 0.2)' : 'rgba(255,255,255,0.03)',
                                                                color: useAnalysisStore.getState().selectedTimes.includes(t.value) ? '#fbbf24' : '#666',
                                                                border: useAnalysisStore.getState().selectedTimes.includes(t.value) ? '1px solid rgba(251, 191, 36, 0.4)' : '1px solid transparent'
                                                            }}
                                                        >
                                                            {t.label}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>

                                            <button
                                                onClick={() => useAnalysisStore.getState().setShadowOverlayActive(true)}
                                                style={{
                                                    width: '100%', padding: '10px', background: '#fbbf24', color: '#000', border: 'none', borderRadius: 4,
                                                    fontSize: 9, fontWeight: 900, cursor: 'pointer', marginTop: 4, transition: 'all 0.2s'
                                                }}
                                            >
                                                RUN_SHADOW_OVERLAY_ANALYSIS
                                            </button>
                                        </div>
                                    </div>

                                    {/* NOISE MAP */}
                                    <div style={{ borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: 16, marginTop: 8 }}>
                                        <div style={{ fontSize: 9, fontWeight: 900, color: '#fbbf24', letterSpacing: '0.1em', marginBottom: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                            NOISE_MAP
                                            <div
                                                onClick={() => useAnalysisStore.getState().toggleNoiseMap()}
                                                style={{
                                                    cursor: 'pointer', padding: '2px 8px', borderRadius: 4, fontSize: 8, fontWeight: 900,
                                                    background: useAnalysisStore.getState().showNoiseMap ? '#fbbf24' : 'rgba(255,255,255,0.05)',
                                                    color: useAnalysisStore.getState().showNoiseMap ? '#000' : '#555'
                                                }}
                                            >
                                                {useAnalysisStore.getState().showNoiseMap ? 'ACTIVE' : 'INACTIVE'}
                                            </div>
                                        </div>
                                        <div style={{ fontSize: 9, color: '#666', fontStyle: 'italic', marginBottom: 8 }}>
                                            Visualizes noise pollution from major road networks.
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}


                        {activeTab === 'gis' && (
                            <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                                {/* RHINO-STYLE LAYER LIST */}
                                <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: 2, borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                    <div style={{ display: 'flex', padding: '0 8px 8px', fontSize: 9, color: '#666', fontWeight: 800, letterSpacing: '0.1em' }}>
                                        <div style={{ width: 24 }}>VIS</div>
                                        <div style={{ flex: 1 }}>LAYER_NAME</div>
                                        <div style={{ width: 24 }}>SET</div>
                                    </div>

                                    {[
                                        { id: 'uhi', label: 'URBAN_HEAT_ISLAND', icon: Thermometer, color: '#ff4d4d' },
                                        { id: 'wind_micro', label: 'MICROCLIMATE_WIND', icon: Wind, color: '#00d4ff' },
                                        { id: 'subsurface', label: 'SUBSURFACE_SOIL', icon: Layers, color: '#b38f00' },
                                        { id: 'section', label: 'MANUAL_SECTION', icon: Activity, color: '#a855f7' }
                                    ].map(layer => (
                                        <div
                                            key={layer.id}
                                            onClick={() => setActiveGISLayer(activeGISLayer === layer.id ? null : layer.id)}
                                            style={{
                                                display: 'flex', alignItems: 'center', padding: '6px 8px',
                                                background: activeGISLayer === layer.id ? 'rgba(59, 130, 246, 0.1)' : 'transparent',
                                                borderRadius: 4, cursor: 'pointer', transition: 'all 0.1s'
                                            }}
                                        >
                                            <div style={{ width: 24, display: 'flex', justifyContent: 'center' }}>
                                                {activeGISLayer === layer.id ? <Eye size={14} color="#fff" /> : <EyeOff size={14} color="#555" />}
                                            </div>
                                            <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8 }}>
                                                <div style={{ width: 8, height: 8, borderRadius: 2, background: layer.color }}></div>
                                                <span style={{ fontSize: 10, color: activeGISLayer === layer.id ? '#fff' : '#888', fontWeight: activeGISLayer === layer.id ? 600 : 400 }}>
                                                    {layer.label}
                                                </span>
                                            </div>
                                            <div style={{ width: 24, display: 'flex', justifyContent: 'center' }}>
                                                {activeGISLayer === layer.id && <Settings2 size={12} color="#666" />}
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                {/* DYNAMIC SUB-WINDOW (LEGEND / PROPERTIES) */}
                                <div style={{ flex: 1, background: 'rgba(0,0,0,0.2)', padding: 16, overflowY: 'auto' }}>
                                    {!activeGISLayer && (
                                        <div style={{ color: '#555', fontSize: 10, textAlign: 'center', marginTop: 40 }}>
                                            Select a layer to view properties<br />and analysis results.
                                        </div>
                                    )}

                                    {activeGISLayer === 'uhi' && (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                            <div style={{ fontSize: 10, fontWeight: 800, color: '#ff4d4d', display: 'flex', alignItems: 'center', gap: 6 }}>
                                                <Thermometer size={14} /> HEAT_MAP_LEGEND
                                            </div>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                    <div style={{ width: 12, height: 12, background: '#ff3300', borderRadius: 2 }}></div>
                                                    <span style={{ fontSize: 9, color: '#ccc' }}>Hot (&gt;32°C) - Urban Core</span>
                                                </div>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                    <div style={{ width: 12, height: 12, background: '#ffcc00', borderRadius: 2 }}></div>
                                                    <span style={{ fontSize: 9, color: '#ccc' }}>Moderate (25-32°C) - Mixed</span>
                                                </div>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                    <div style={{ width: 12, height: 12, background: '#00ffcc', borderRadius: 2 }}></div>
                                                    <span style={{ fontSize: 9, color: '#ccc' }}>Cool (&lt;25°C) - Vegetation</span>
                                                </div>
                                            </div>
                                            <div style={{ height: 1, background: 'rgba(255,255,255,0.1)', margin: '4px 0' }}></div>
                                            <div style={{ fontSize: 9, color: '#888' }}>
                                                Values interpolated from satellite readings (Landsat 8 LST) and surface albedo estimates.
                                            </div>
                                        </div>
                                    )}



                                    {activeGISLayer === 'wind_micro' && (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                            <div style={{ fontSize: 10, fontWeight: 800, color: '#00d4ff', display: 'flex', alignItems: 'center', gap: 6 }}>
                                                <Wind size={14} /> CFD_PREVIEW
                                            </div>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                                <div style={{ fontSize: 9, color: '#ccc' }}>
                                                    Prevailing Wind: <span style={{ color: '#fff' }}>{windDirection}°</span>
                                                </div>
                                                <div style={{ fontSize: 9, color: '#ccc' }}>
                                                    Avg Velocity: <span style={{ color: '#fff' }}>{windSpeed.toFixed(1)} m/s</span>
                                                </div>
                                            </div>
                                            <div style={{ padding: 8, background: 'rgba(0,212,255,0.1)', borderRadius: 4, fontSize: 9, color: '#00d4ff' }}>
                                                Animation Active: Particles simulate flow around building obstacles.
                                            </div>
                                        </div>
                                    )}

                                    {activeGISLayer === 'subsurface' && (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                            <div style={{ fontSize: 10, fontWeight: 800, color: '#b38f00', display: 'flex', alignItems: 'center', gap: 6 }}>
                                                <Layers size={14} /> SOIL_STRATIGRAPHY
                                            </div>

                                            {/* ISOMETRIC SOIL STACK */}
                                            <div style={{
                                                height: 200, background: 'rgba(0,0,0,0.3)', borderRadius: 8,
                                                position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                overflow: 'hidden'
                                            }}>
                                                {selectedSiteId && sites.find(s => s.id === selectedSiteId)?.points ? (
                                                    (() => {
                                                        const site = sites.find(s => s.id === selectedSiteId);
                                                        const points = site.points;
                                                        // Normalize Points
                                                        const minLat = Math.min(...points.map((p: any) => p.lat));
                                                        const maxLat = Math.max(...points.map((p: any) => p.lat));
                                                        const minLng = Math.min(...points.map((p: any) => p.lng));
                                                        const maxLng = Math.max(...points.map((p: any) => p.lng));

                                                        const norm = points.map((p: any) => ({
                                                            x: (p.lng - minLng) / (maxLng - minLng),
                                                            y: (p.lat - minLat) / (maxLat - minLat) // 0-1
                                                        }));

                                                        // Isometric Projection: x' = x - y, y' = (x + y) / 2
                                                        // Scale to fit 160x160 box
                                                        const scale = 80;
                                                        const iso = norm.map((p: any) => ({
                                                            x: (p.x - p.y) * scale + 100, // Center X approx
                                                            y: (p.x + p.y) * 0.5 * scale + 20 // Center Y approx (top)
                                                        }));

                                                        const subsurfaceData = useAnalysisStore.getState().gisData?.subsurface;

                                                        // Calculate Total Depth for Scaling
                                                        const rawStrata = subsurfaceData?.strata || [
                                                            { material: 'Fill (Mock)', depth: [0, 2], hatch: 'dots', color: '#8d6e63' },
                                                            { material: 'Marine Clay (Mock)', depth: [2, 8], hatch: 'dashes', color: '#5d4037' },
                                                            { material: 'Glacial Till (Mock)', depth: [8, 20], hatch: 'crosshatch', color: '#3e2723' },
                                                            { material: 'Bedrock (Mock)', depth: [20, 50], hatch: 'solid', color: '#1a1a1a' }
                                                        ];

                                                        const maxDepth = Math.max(...rawStrata.map((s: any) => s.depth[1]));
                                                        const verticalScale = 160 / maxDepth; // Fit in 160px height

                                                        const layers = rawStrata.map((s: any) => ({
                                                            color: s.color || (s.material.includes('Sandy') ? '#a1887f' : (s.material.includes('Clay') ? '#5d4037' : (s.material.includes('Silt') ? '#8d6e63' : '#3e2723'))),
                                                            depth: (s.depth[1] - s.depth[0]) * verticalScale,
                                                            name: s.material,
                                                            hatch: s.hatch || 'solid'
                                                        }));

                                                        let currentYOffset = 0;

                                                        return (
                                                            <svg width="200" height="200" viewBox="0 0 200 200" style={{ overflow: 'visible' }}>
                                                                <defs>
                                                                    <pattern id="hatch-dots" width="4" height="4" patternUnits="userSpaceOnUse">
                                                                        <circle cx="1" cy="1" r="0.5" fill="rgba(255,255,255,0.2)" />
                                                                    </pattern>
                                                                    <pattern id="hatch-dashes" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                                                                        <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(255,255,255,0.15)" strokeWidth="1" />
                                                                    </pattern>
                                                                    <pattern id="hatch-crosshatch" width="8" height="8" patternUnits="userSpaceOnUse">
                                                                        <line x1="0" y1="0" x2="8" y2="8" stroke="rgba(255,255,255,0.1)" strokeWidth="0.5" />
                                                                        <line x1="8" y1="0" x2="0" y2="8" stroke="rgba(255,255,255,0.1)" strokeWidth="0.5" />
                                                                    </pattern>
                                                                </defs>
                                                                {layers.map((layer: any, i: number) => {
                                                                    const topY = currentYOffset;
                                                                    const bottomY = currentYOffset + layer.depth;
                                                                    currentYOffset += layer.depth;

                                                                    const topPath = "M " + iso.map((p: any) => `${p.x} ${p.y + topY}`).join(" L ") + " Z";

                                                                    // Build Side Walls for Isometric
                                                                    const sidePaths = iso.map((p: any, idx: number) => {
                                                                        if (idx === iso.length - 1) return null;
                                                                        const nextP = iso[idx + 1];
                                                                        return `M ${p.x} ${p.y + topY} L ${nextP.x} ${nextP.y + topY} L ${nextP.x} ${nextP.y + bottomY} L ${p.x} ${p.y + bottomY} Z`;
                                                                    });

                                                                    const avgIsoY = iso.reduce((sum: number, pt: any) => sum + pt.y, 0) / iso.length;

                                                                    return (
                                                                        <g key={i}>
                                                                            {/* Side Walls */}
                                                                            {sidePaths.map((path: string | null, idx: number) => path && (
                                                                                <path key={`side-${idx}`} d={path} fill={layer.color} opacity="0.8" />
                                                                            ))}
                                                                            {/* Hatch Overlay */}
                                                                            {layer.hatch !== 'solid' && sidePaths.map((path: string | null, idx: number) => path && (
                                                                                <path key={`hatch-${idx}`} d={path} fill={`url(#hatch-${layer.hatch})`} />
                                                                            ))}

                                                                            {/* Top Face */}
                                                                            <path d={topPath} fill={layer.color} stroke="rgba(255,255,255,0.15)" strokeWidth="0.5" />
                                                                            {layer.hatch !== 'solid' && <path d={topPath} fill={`url(#hatch-${layer.hatch})`} />}

                                                                            <text x="5" y={topY + avgIsoY + 20} fontSize="7" fill="rgba(255,255,255,0.4)" style={{ pointerEvents: 'none' }}>{layer.name}</text>
                                                                        </g>
                                                                    );
                                                                })}
                                                            </svg>
                                                        );
                                                    })()
                                                ) : (
                                                    <div style={{ fontSize: 9, color: '#555' }}>[ NO SITE BOUNDARY ]</div>
                                                )}
                                            </div>

                                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                                {(useAnalysisStore.getState().gisData?.subsurface?.strata || [
                                                    { material: 'Fill / Made Land', depth: [0, 2], risk: 'High', color: '#8d6e63' },
                                                    { material: 'Marine Clay', depth: [2, 8], risk: 'Medium', color: '#5d4037' },
                                                    { material: 'Glacial Till', depth: [8, 20], risk: 'Low', color: '#3e2723' },
                                                    { material: 'Bedrock', depth: [20, 50], risk: 'None', color: '#1a1a1a' },
                                                ]).map((s: any, i: number) => (
                                                    <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px dashed rgba(255,255,255,0.1)' }}>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                            <div style={{ width: 8, height: 8, background: s.color || (s.material.includes('Sandy') ? '#a1887f' : (s.material.includes('Clay') ? '#5d4037' : '#8d6e63')), borderRadius: 1 }}></div>
                                                            <span style={{ fontSize: 9, color: '#ccc' }}>{s.material || s.name}</span>
                                                        </div>
                                                        <span style={{ fontSize: 9, color: '#666' }}>{Array.isArray(s.depth) ? `${Math.round(s.depth[0] * getConversionFactor())}${displayUnit}-${Math.round(s.depth[1] * getConversionFactor())}${displayUnit}` : `${Math.round(s.depth * getConversionFactor())}${displayUnit}`}</span>
                                                    </div>
                                                ))}
                                            </div>
                                            <div style={{ marginTop: 8, fontSize: 9, color: '#eab308', display: 'flex', flexDirection: 'column', gap: 4 }}>
                                                <div>⚠ Liquefaction Risk: <span style={{ fontWeight: 800 }}>{(useAnalysisStore.getState().gisData?.subsurface?.liquefaction_risk || 'MODERATE').toUpperCase()}</span></div>
                                                {useAnalysisStore.getState().gisData?.subsurface?.source && (
                                                    <div style={{ fontSize: 8, color: '#555', fontStyle: 'italic' }}>
                                                        Source: {useAnalysisStore.getState().gisData.subsurface.source}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )}

                                    {activeGISLayer === 'section' && (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                            <div style={{ fontSize: 10, fontWeight: 800, color: '#a855f7', display: 'flex', alignItems: 'center', gap: 6 }}>
                                                <Activity size={14} /> MANUAL_SECTION_CUT
                                            </div>

                                            {!useAnalysisStore.getState().sectionLine ? (
                                                <div style={{
                                                    padding: 16, border: '1px dashed rgba(168, 85, 247, 0.3)', borderRadius: 8,
                                                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8
                                                }}>
                                                    <PenTool size={20} color="#a855f7" />
                                                    <div style={{ fontSize: 11, color: '#aaa', textAlign: 'center' }}>
                                                        Click and drag on the map to<br />create a section cut.
                                                    </div>
                                                </div>
                                            ) : (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                                    {/* DYNAMIC SECTION GRAPH */}
                                                    <div style={{
                                                        height: 200, background: 'rgba(0,0,0,0.4)', borderRadius: 12,
                                                        border: '1px solid rgba(168, 85, 247, 0.2)', overflow: 'hidden', position: 'relative'
                                                    }}>
                                                        {gisData?.section ? (
                                                            (() => {
                                                                const data = gisData.section;
                                                                const { ground_profile, intersections, subsurface, min_elev, max_elev, total_length } = data;

                                                                // Scales
                                                                const chartHeight = 200;
                                                                const chartWidth = 300; // viewBox width

                                                                // Y-axis padding
                                                                const yMin = min_elev - 10; // Extra depth for soil
                                                                const yMax = max_elev + 20; // Sky
                                                                const yRange = yMax - yMin;

                                                                const scaleX = (val: number) => (val / total_length) * chartWidth;
                                                                const scaleY = (val: number) => chartHeight - ((val - yMin) / yRange) * chartHeight;

                                                                // Build Ground Path
                                                                let groundPath = `M 0 ${chartHeight} `; // Start bottom-left
                                                                groundPath += `L 0 ${scaleY(ground_profile[0]?.elev || 0)} `;
                                                                ground_profile.forEach((p: any) => {
                                                                    groundPath += `L ${scaleX(p.dist)} ${scaleY(p.elev)} `;
                                                                });
                                                                groundPath += `L ${chartWidth} ${scaleY(ground_profile[ground_profile.length - 1]?.elev || 0)} `;
                                                                groundPath += `L ${chartWidth} ${chartHeight} Z`;

                                                                return (
                                                                    <>
                                                                        <svg width="100%" height="100%" viewBox={`0 0 ${chartWidth} ${chartHeight}`} preserveAspectRatio="none" style={{ position: 'absolute', top: 0, left: 0 }}>
                                                                            <defs>
                                                                                <pattern id="soil-fill" width="4" height="4" patternUnits="userSpaceOnUse">
                                                                                    <circle cx="2" cy="2" r="1" fill="#8d6e63" opacity="0.5" />
                                                                                </pattern>
                                                                                <pattern id="clay-fill" width="8" height="8" patternUnits="userSpaceOnUse">
                                                                                    <path d="M0 0L8 8M8 0L0 8" stroke="#5d4037" strokeWidth="0.5" opacity="0.3" />
                                                                                </pattern>
                                                                                <pattern id="pavement-fill" width="6" height="6" patternUnits="userSpaceOnUse">
                                                                                    <rect x="0" y="0" width="5.5" height="5.5" fill="none" stroke="#94a3b8" strokeWidth="0.4" />
                                                                                </pattern>
                                                                                <linearGradient id="sky-grad" x1="0" y1="0" x2="0" y2="1">
                                                                                    <stop offset="0%" stopColor="#0f172a" />
                                                                                    <stop offset="100%" stopColor="#111827" />
                                                                                </linearGradient>
                                                                                <linearGradient id="road-grad" x1="0" y1="0" x2="0" y2="1">
                                                                                    <stop offset="0%" stopColor="#475569" />
                                                                                    <stop offset="100%" stopColor="#1e293b" />
                                                                                </linearGradient>
                                                                            </defs>

                                                                            {/* Sky */}
                                                                            <rect x="0" y="0" width={chartWidth} height={chartHeight} fill="url(#sky-grad)" />

                                                                            {/* Axis Grid (Elevation) */}
                                                                            {(() => {
                                                                                const ticks = [];
                                                                                const step = 5;
                                                                                for (let v = Math.floor(yMin / step) * step; v <= yMax; v += step) {
                                                                                    ticks.push(v);
                                                                                }
                                                                                // Ensure 0 is always there if in range
                                                                                if (!ticks.includes(0) && yMin < 0 && yMax > 0) ticks.push(0);

                                                                                return ticks.map(t => (
                                                                                    <g key={`y-${t}`}>
                                                                                        <line x1="0" y1={scaleY(t)} x2={chartWidth} y2={scaleY(t)} stroke={t === 0 ? "rgba(255,255,255,0.2)" : "rgba(255,255,255,0.05)"} strokeWidth={t === 0 ? "1" : "0.5"} />
                                                                                        <text x="5" y={scaleY(t) - 2} fill={t === 0 ? "#fff" : "#555"} fontSize="6" fontWeight="700">
                                                                                            {t === 0 ? 'GROUND 0.0' : (t > 0 ? '+' : '') + t + 'M'}
                                                                                        </text>
                                                                                    </g>
                                                                                ));
                                                                            })()}

                                                                            {/* Distance Axis (Bottom) */}
                                                                            {(() => {
                                                                                const ticks = [0, total_length / 2, total_length];
                                                                                return ticks.map(d => (
                                                                                    <g key={`x-${d}`}>
                                                                                        <text x={scaleX(d)} y={chartHeight - 5} fill="#555" fontSize="6" fontWeight="700" textAnchor={d === 0 ? 'start' : d === total_length ? 'end' : 'middle'}>
                                                                                            {Math.round(d)}M
                                                                                        </text>
                                                                                    </g>
                                                                                ));
                                                                            })()}

                                                                            {/* Soil Layers */}
                                                                            {subsurface?.layers?.map((layer: any, idx: number) => {
                                                                                // Extract points for this layer based on ground profile
                                                                                let layerPath = `M 0 ${scaleY(ground_profile[0].elev - layer.depth_end)} `;
                                                                                ground_profile.forEach((p: any) => {
                                                                                    layerPath += `L ${scaleX(p.dist)} ${scaleY(p.elev - layer.depth_end)} `;
                                                                                });
                                                                                layerPath += `L ${chartWidth} ${scaleY(ground_profile[ground_profile.length - 1].elev - layer.depth_end)} `;
                                                                                layerPath += `L ${chartWidth} ${scaleY(ground_profile[ground_profile.length - 1].elev - layer.depth_start)} `;
                                                                                for (let i = ground_profile.length - 1; i >= 0; i--) {
                                                                                    layerPath += `L ${scaleX(ground_profile[i].dist)} ${scaleY(ground_profile[i].elev - layer.depth_start)} `;
                                                                                }
                                                                                layerPath += "Z";

                                                                                return (
                                                                                    <g key={`layer-${idx}`}>
                                                                                        <path d={layerPath} fill={layer.color || '#3e2723'} opacity={0.8} />
                                                                                        {/* Label if space permit */}
                                                                                        {idx < 2 && (
                                                                                            <text
                                                                                                x={chartWidth - 10}
                                                                                                y={scaleY(ground_profile[Math.floor(ground_profile.length / 2)].elev - (layer.depth_start + layer.depth_end) / 2)}
                                                                                                fill="rgba(255,255,255,0.3)"
                                                                                                fontSize="5"
                                                                                                textAnchor="end"
                                                                                                fontStyle="italic"
                                                                                            >
                                                                                                {layer.name}
                                                                                            </text>
                                                                                        )}
                                                                                    </g>
                                                                                );
                                                                            })}

                                                                            {/* Ground Mass (Deep Fill) */}
                                                                            <path d={groundPath.replace(`L ${chartWidth} ${chartHeight} Z`, "")} fill="none" stroke="#a855f7" strokeWidth="0.5" strokeOpacity="0.3" />

                                                                            {/* Water Table */}
                                                                            {subsurface?.water_table_elev && (
                                                                                <line
                                                                                    x1="0" y1={scaleY(subsurface.water_table_elev)}
                                                                                    x2={chartWidth} y2={scaleY(subsurface.water_table_elev)}
                                                                                    stroke="#3b82f6" strokeWidth="1" strokeDasharray="4 2" opacity="0.7"
                                                                                />
                                                                            )}

                                                                            {/* Roads & Utilities */}
                                                                            {intersections?.roads?.map((road: any, i: number) => (
                                                                                <g key={`road-${i}`}>
                                                                                    {(() => {
                                                                                        const roadX = scaleX(road.dist);
                                                                                        const nearest = ground_profile.reduce((prev: any, curr: any) => Math.abs(curr.dist - road.dist) < Math.abs(prev.dist - road.dist) ? curr : prev);
                                                                                        const roadY = scaleY(nearest.elev);

                                                                                        return (
                                                                                            <g>
                                                                                                {/* Detailed Road Elements */}
                                                                                                {road.elements?.map((el: any, elIdx: number) => {
                                                                                                    const elX = roadX + (el.offset / total_length) * chartWidth;
                                                                                                    const elWPx = (el.width / total_length) * chartWidth;
                                                                                                    const isRaised = el.type === 'sidewalk' || el.type === 'curb';
                                                                                                    const elY = isRaised ? roadY - 4 : roadY; // Sidewalks more raised
                                                                                                    const rectH = el.type === 'sidewalk' ? 6 : el.type === 'curb' ? 6 : 2;

                                                                                                    return (
                                                                                                        <g key={elIdx}>
                                                                                                            <rect
                                                                                                                x={elX - elWPx / 2}
                                                                                                                y={elY}
                                                                                                                width={elWPx}
                                                                                                                height={rectH}
                                                                                                                fill={el.type === 'carriageway' ? 'url(#road-grad)' : el.type === 'parking' ? '#334155' : el.type === 'curb' ? '#64748b' : '#cbd5e1'}
                                                                                                                stroke="rgba(255,255,255,0.1)"
                                                                                                                strokeWidth="0.2"
                                                                                                            />
                                                                                                            {el.type === 'sidewalk' && (
                                                                                                                <rect
                                                                                                                    x={elX - elWPx / 2}
                                                                                                                    y={elY}
                                                                                                                    width={elWPx}
                                                                                                                    height={rectH}
                                                                                                                    fill="url(#pavement-fill)"
                                                                                                                    opacity="0.4"
                                                                                                                />
                                                                                                            )}
                                                                                                        </g>
                                                                                                    );
                                                                                                })}

                                                                                                {/* Utilities */}
                                                                                                {road.utilities?.map((u: any, j: number) => (
                                                                                                    <circle
                                                                                                        key={`ut-${j}`}
                                                                                                        cx={roadX + (u.x_offset / total_length) * chartWidth}
                                                                                                        cy={scaleY(nearest.elev - u.depth)}
                                                                                                        r={u.diameter < 0.5 ? 2 : 4}
                                                                                                        fill={u.type === 'sewer' ? '#22c55e' : u.type === 'water' ? '#3b82f6' : '#eab308'}
                                                                                                        stroke="#000" strokeWidth="0.5"
                                                                                                    />
                                                                                                ))}

                                                                                                {/* Enhanced Furniture */}
                                                                                                {road.furniture?.map((f: any, k: number) => {
                                                                                                    const fx = roadX + (f.x_offset / total_length) * chartWidth;
                                                                                                    const fy = (Math.abs(f.x_offset) > 3.5) ? roadY - 2 : roadY;

                                                                                                    if (f.type === 'streetlight') {
                                                                                                        return (
                                                                                                            <g key={k}>
                                                                                                                <line x1={fx} y1={fy} x2={fx} y2={fy - 15} stroke="#94a3b8" strokeWidth="0.8" />
                                                                                                                <line x1={fx} y1={fy - 15} x2={fx + (f.x_offset > 0 ? -3 : 3)} y2={fy - 16} stroke="#94a3b8" strokeWidth="0.8" />
                                                                                                                <ellipse cx={fx + (f.x_offset > 0 ? -3 : 3)} cy={fy - 16} rx="1.5" ry="0.6" fill="#fbbf24" />
                                                                                                                <path d={`M ${fx + (f.x_offset > 0 ? -3 : 3)} ${fy - 16} L ${fx + (f.x_offset > 0 ? -6 : 6)} ${fy} L ${fx} ${fy} Z`} fill="#fbbf24" opacity="0.1" />
                                                                                                            </g>
                                                                                                        );
                                                                                                    } else if (f.type === 'car_side') {
                                                                                                        return (
                                                                                                            <g key={k}>
                                                                                                                <rect x={fx - 3.5} y={fy - 4.5} width={7} height={3} fill={f.color || "#f43f5e"} rx="1" />
                                                                                                                <rect x={fx - 2} y={fy - 6} width={4} height={2} fill={f.color || "#f43f5e"} rx="1" />
                                                                                                                <rect x={fx - 1.5} y={fy - 5.5} width={1.2} height={1} fill="#87ceeb" opacity="0.4" />
                                                                                                                <rect x={fx + 0.3} y={fy - 5.5} width={1} height={1} fill="#87ceeb" opacity="0.4" />
                                                                                                                <circle cx={fx - 2} cy={fy - 1} r="0.8" fill="#000" />
                                                                                                                <circle cx={fx + 2} cy={fy - 1} r="0.8" fill="#000" />
                                                                                                            </g>
                                                                                                        )
                                                                                                    }
                                                                                                    return null;
                                                                                                })}
                                                                                                {/* Labels */}
                                                                                                <text x={roadX} y={roadY + 12} fill="#94a3b8" fontSize="6" textAnchor="middle" fontWeight="800" opacity="0.6">
                                                                                                    {road.name?.toUpperCase()} ({Math.round(road.width)}M)
                                                                                                </text>
                                                                                            </g>
                                                                                        );
                                                                                    })()}
                                                                                </g>
                                                                            ))}

                                                                            {/* Buildings */}
                                                                            {intersections?.buildings?.map((b: any, i: number) => {
                                                                                const x1 = scaleX(b.start);
                                                                                const x2 = scaleX(b.end);
                                                                                const w = x2 - x1;
                                                                                const midDist = (b.start + b.end) / 2;
                                                                                const nearest = ground_profile.reduce((prev: any, curr: any) => Math.abs(curr.dist - midDist) < Math.abs(prev.dist - midDist) ? curr : prev);
                                                                                const groundY = scaleY(nearest.elev);
                                                                                const roofY = scaleY(nearest.elev + b.height);
                                                                                const h = groundY - roofY;

                                                                                return (
                                                                                    <g key={`bldg-${i}`}>
                                                                                        <rect x={x1} y={roofY} width={w} height={h} fill="#1e293b" stroke="#475569" strokeWidth="1" />
                                                                                        {Array.from({ length: Math.floor(b.height / 3.5) }).map((_, fi) => (
                                                                                            <line key={`fl-${fi}`} x1={x1} y1={groundY - (fi + 1) * (h / (b.height / 3.5)) * 3.5} x2={x2} y2={groundY - (fi + 1) * (h / (b.height / 3.5)) * 3.5} stroke="#334155" strokeWidth="0.5" strokeDasharray="2 2" />
                                                                                        ))}
                                                                                        <text x={x1 + w / 2} y={roofY - 4} fill="#64748b" fontSize="5" textAnchor="middle" fontWeight="700">
                                                                                            {b.label?.toUpperCase()}
                                                                                        </text>
                                                                                    </g>
                                                                                );
                                                                            })}

                                                                            {/* Ground Line */}
                                                                            <path d={groundPath.replace(`L ${chartWidth} ${chartHeight} Z`, "")} fill="none" stroke="#a855f7" strokeWidth="1.5" />

                                                                            {/* Hover Tracker */}
                                                                            {hoverInfo && (
                                                                                <g>
                                                                                    <line
                                                                                        x1={scaleX(hoverInfo.dist)} y1="0"
                                                                                        x2={scaleX(hoverInfo.dist)} y2={chartHeight}
                                                                                        stroke="#a855f7" strokeWidth="0.5" strokeDasharray="2 2" opacity="0.5"
                                                                                    />
                                                                                    <circle cx={scaleX(hoverInfo.dist)} cy={scaleY(hoverInfo.elev)} r="3" fill="#a855f7" />
                                                                                </g>
                                                                            )}

                                                                            {/* Transparent Overlay for Hover Logic */}
                                                                            <rect
                                                                                x="0" y="0" width={chartWidth} height={chartHeight}
                                                                                fill="transparent"
                                                                                onMouseMove={(e) => {
                                                                                    const rect = e.currentTarget.getBoundingClientRect();
                                                                                    const x = ((e.clientX - rect.left) / rect.width) * chartWidth;
                                                                                    const dist = (x / chartWidth) * total_length;

                                                                                    // Interpolate elevation
                                                                                    const nearest = ground_profile.reduce((prev: any, curr: any) => Math.abs(curr.dist - dist) < Math.abs(prev.dist - dist) ? curr : prev);

                                                                                    // Find Targets
                                                                                    const road = intersections?.roads?.find((r: any) => Math.abs(r.dist - dist) < r.width / 2);
                                                                                    const building = intersections?.buildings?.find((b: any) => dist >= b.start && dist <= b.end);

                                                                                    setHoverInfo({
                                                                                        x: e.clientX - rect.left,
                                                                                        y: e.clientY - rect.top,
                                                                                        dist,
                                                                                        elev: nearest.elev,
                                                                                        target: building || road,
                                                                                        layer: subsurface?.layers?.[0] // Default for now
                                                                                    });
                                                                                }}
                                                                                onMouseLeave={() => setHoverInfo(null)}
                                                                            />
                                                                        </svg>

                                                                        {/* TOOLTIP INSIDE SCOPE */}
                                                                        {hoverInfo && (
                                                                            <div style={{
                                                                                position: 'absolute',
                                                                                left: Math.min(hoverInfo.x + 10, 200),
                                                                                top: hoverInfo.y - 40,
                                                                                background: '#111827',
                                                                                border: '1px solid #a855f7',
                                                                                padding: '6px 10px',
                                                                                borderRadius: 8,
                                                                                boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.5)',
                                                                                pointerEvents: 'none',
                                                                                zIndex: 100,
                                                                                minWidth: 100
                                                                            }}>
                                                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                                                                                    <div style={{ fontSize: 9, fontWeight: 700, color: '#a855f7' }}>SECTION_INFO</div>
                                                                                    <Activity size={10} color="#a855f7" />
                                                                                </div>
                                                                                <div style={{ fontSize: 11, color: '#fff', fontWeight: 600 }}>
                                                                                    {hoverInfo.target ? (hoverInfo.target.name || hoverInfo.target.label)?.toUpperCase() : 'TERRAIN'}
                                                                                </div>
                                                                                <div style={{ height: 1, background: 'rgba(168, 85, 247, 0.2)', margin: '4px 0' }} />
                                                                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                                                                                    <div>
                                                                                        <div style={{ fontSize: 7, color: '#666' }}>DIST</div>
                                                                                        <div style={{ fontSize: 9, color: '#eee' }}>{Math.round(hoverInfo.dist)}m</div>
                                                                                    </div>
                                                                                    <div>
                                                                                        <div style={{ fontSize: 7, color: '#666' }}>ELEV</div>
                                                                                        <div style={{ fontSize: 9, color: '#eee' }}>{hoverInfo.elev.toFixed(1)}m</div>
                                                                                    </div>
                                                                                </div>
                                                                                {subsurface?.water_table_elev && (
                                                                                    <div style={{ marginTop: 4 }}>
                                                                                        <div style={{ fontSize: 7, color: '#666' }}>H2O TABLE</div>
                                                                                        <div style={{ fontSize: 9, color: '#60a5fa' }}>{subsurface.water_table_elev.toFixed(1)}m</div>
                                                                                    </div>
                                                                                )}
                                                                                {hoverInfo.layer && (
                                                                                    <div style={{ marginTop: 4 }}>
                                                                                        <div style={{ fontSize: 7, color: '#666' }}>STRATA</div>
                                                                                        <div style={{ fontSize: 9, color: '#a1887f' }}>{hoverInfo.layer.name}</div>
                                                                                    </div>
                                                                                )}
                                                                            </div>
                                                                        )}
                                                                    </>
                                                                );
                                                            })()
                                                        ) : (
                                                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 12 }}>
                                                                <Activity size={32} color="#a855f7" className="animate-pulse" />
                                                                <div style={{ fontSize: 11, fontWeight: 700, color: '#a855f7' }}>DRAW_SECTION_PATH_ON_MAP</div>
                                                                <div style={{ fontSize: 9, color: '#555' }}>CLICK TO ADD NODES • PRESS ENTER TO ANALYZE</div>
                                                            </div>
                                                        )}
                                                    </div>

                                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                                                        <div style={{ padding: 8, background: 'rgba(255,255,255,0.02)', borderRadius: 6 }}>
                                                            <div style={{ fontSize: 8, color: '#555' }}>TOTAL_LENGTH</div>
                                                            <div style={{ fontSize: 11, fontWeight: 700, color: '#eee' }}>
                                                                {useAnalysisStore.getState().gisData?.section?.total_length ? Math.round(useAnalysisStore.getState().gisData.section.total_length * getConversionFactor()) + displayUnit : '--'}
                                                            </div>
                                                        </div>
                                                        <div style={{ padding: 8, background: 'rgba(255,255,255,0.02)', borderRadius: 6 }}>
                                                            <div style={{ fontSize: 8, color: '#555' }}>ELEV_RANGE</div>
                                                            <div style={{ fontSize: 11, fontWeight: 700, color: '#eee' }}>
                                                                {useAnalysisStore.getState().gisData?.section ?
                                                                    `${Math.round(useAnalysisStore.getState().gisData.section.min_elev * getConversionFactor())}${displayUnit} - ${Math.round(useAnalysisStore.getState().gisData.section.max_elev * getConversionFactor())}${displayUnit}`
                                                                    : '--'}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <button
                                                        onClick={() => {
                                                            useAnalysisStore.getState().setSectionLine(null);
                                                            useAnalysisStore.setState(s => ({ gisData: { ...s.gisData, section: null } }));
                                                        }}
                                                        style={{
                                                            padding: '6px', fontSize: 9, color: '#f87171', background: 'rgba(248, 113, 113, 0.1)',
                                                            border: 'none', borderRadius: 4, cursor: 'pointer', fontWeight: 800
                                                        }}
                                                    >
                                                        CLEAR_SECTION
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                    {isFetchingGIS && (
                                        <div style={{
                                            display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'center',
                                            padding: 12, color: '#3b82f6', fontSize: 9, fontWeight: 800, marginTop: 'auto'
                                        }}>
                                            <div className="animate-spin">◌</div> FETCHING_LIVE_DATA...
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* === MOBILITY TAB === */}
                        {activeTab === 'mobility' && (
                            <div style={{ flex: 1, overflow: 'hidden', padding: '0 8px' }}>
                                <MobilityPanel />
                            </div>
                        )}
                    </div>
                </div>

                {/* BOTTOM NAV BAR - OUTSIDE MAIN BOX */}
                <div style={{
                    height: 56,
                    background: 'rgba(20, 20, 22, 0.8)', display: 'flex', alignItems: 'center', justifyContent: 'space-around',
                    padding: '0 4px', borderRadius: 16, border: '1px solid rgba(255,255,255,0.08)',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.5)', backdropFilter: 'blur(10px)',
                    marginTop: 0
                }}>
                    {[
                        { id: 'site', icon: MapIcon, label: 'SITE' },
                        { id: 'facilities', icon: Coffee, label: 'PLACES' },
                        { id: 'environmental', icon: Zap, label: 'ENV' },
                        { id: 'gis', icon: Database, label: 'GIS' },
                        { id: 'mobility', icon: Footprints, label: 'MOVE' }
                    ].map(tab => (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id as any)}
                            style={{
                                flex: 1, height: '100%', display: 'flex', flexDirection: 'column',
                                alignItems: 'center', justifyContent: 'center', gap: 2,
                                background: 'transparent', border: 'none', color: activeTab === tab.id ? '#3b82f6' : '#555', cursor: 'pointer', transition: 'all 0.1s'
                            }}
                        >
                            <tab.icon size={14} strokeWidth={activeTab === tab.id ? 2.5 : 2} />
                            <span style={{ fontSize: 8, fontWeight: 800, letterSpacing: '0.05em' }}>{tab.label}</span>
                        </button>
                    ))}
                </div>
            </div>
        </div >
    );
}

function getDayOfYear(date: Date) {
    return Math.floor((date.getTime() - new Date(date.getFullYear(), 0, 0).getTime()) / 86400000);
}
