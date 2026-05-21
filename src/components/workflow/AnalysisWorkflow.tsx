
import { AnalysisMiniMap } from '../ui/AnalysisMiniMap';
import { SquircleDonut } from '../ui/SquircleDonut';
import { Zap, Check } from 'lucide-react';
import { useUIStore } from '../../store/uiStore';
import { useMemo } from 'react';

interface AnalysisWorkflowProps {
    isLoading: boolean;
    sites: any[];
    selectedSiteId: string | null;
    siteContext: any;
    roads: any[];
    debugLogs: string[];
    hoveredCategory: string | null;
    setHoveredCategory: (id: string | null) => void;
    highlightedPoiName: string | null;
    drawMode: any;
    customShapes: any[];
    setCustomShapes: (shapes: any[]) => void;
    selectedShapeIndex: number;
    setSelectedShapeIndex: (index: number) => void;
    formatName: (name: string) => string;
    handleSliceApply?: (index: number) => void;
    isDeepLoading?: boolean;
}

export function AnalysisWorkflow({
    isLoading,
    sites,
    selectedSiteId,
    siteContext,
    roads,
    debugLogs,
    hoveredCategory,
    setHoveredCategory,
    highlightedPoiName,
    drawMode,
    customShapes,
    setCustomShapes,
    selectedShapeIndex,
    setSelectedShapeIndex,
    formatName,
    isDeepLoading
}: AnalysisWorkflowProps) {
    const selectedPoiCategory = useUIStore((state) => state.selectedPoiCategory);

    const donutData = useMemo(() => {
        if (!siteContext?.program?.counts) return [];
        return Object.entries(siteContext.program.counts as Record<string, number>)
            .sort(([, a], [, b]) => b - a)
            .map(([k, v], i, arr) => {
                const opacity = 1 - (i / arr.length) * 0.7;
                return {
                    id: k,
                    name: formatName(k),
                    value: v,
                    color: `hsla(210, 80%, 60%, ${opacity})`
                };
            });
    }, [siteContext?.program?.counts, formatName]);

    // Allow rendering if we have basic program data, even if deep analysis is still running
    const hasProgramData = donutData.length > 0;
    const shouldShowSpinner = isLoading && !hasProgramData;

    if (shouldShowSpinner) {
        return (
            <div style={{
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 16,
                color: '#666'
            }}>
                <div style={{ position: 'relative' }}>
                    <div className="animate-spin" style={{
                        width: 48, height: 48,
                        borderWidth: 4,
                        borderStyle: 'solid',
                        borderColor: 'rgba(59, 130, 246, 0.1)',
                        borderTopColor: '#3b82f6',
                    }} />
                </div>
                <div style={{ textAlign: 'center' }}>
                    <div style={{ color: '#eee', fontWeight: 600, marginBottom: 4 }}>Analyzing Urban Context</div>
                    <div style={{ fontSize: 12 }}>Gathering transport, density, and environmental data...</div>
                </div>
                {debugLogs.length > 0 && (
                    <div style={{ fontSize: 10, color: '#888', marginTop: 12, maxWidth: 300, textAlign: 'center' }}>
                        {debugLogs[debugLogs.length - 1]}
                    </div>
                )}
            </div>
        );
    }

    return (
        <div style={{ display: 'flex', flexDirection: 'row', height: '100%', gap: 16 }}>
            {/* LEFT: Context Map Bubble */}
            <div style={{
                flex: 1,
                display: 'flex',
                background: '#0a0a0c',
                borderRadius: 24,
                border: '1px solid rgba(255,255,255,0.08)',
                overflow: 'hidden',
                position: 'relative',
                boxShadow: '0 20px 50px rgba(0,0,0,0.5), inset 0 0 40px rgba(0,0,0,0.3)',
                minWidth: 0
            }}>
                {/* Header removed for cleaner look */}
                {!isLoading && (
                    <div style={{ position: 'absolute', top: 16, right: 20, zIndex: 10, pointerEvents: 'none' }}>
                        <div style={{ fontSize: 9, color: '#10b981', fontWeight: 700 }}>SYNCHRONIZED</div>
                    </div>
                )}

                {isDeepLoading && (
                    <div style={{ position: 'absolute', top: 16, left: 20, zIndex: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <div className="animate-spin" style={{ width: 10, height: 10, border: '1px solid rgba(59, 130, 246, 0.4)', borderTopColor: '#3b82f6', borderRadius: '50%' }} />
                        <div style={{ fontSize: 9, color: '#3b82f6', fontWeight: 600, letterSpacing: '0.05em' }}>DEEP BACKGROUND ANALYSIS...</div>
                    </div>
                )}

                <div style={{ flex: 1, position: 'relative' }}>
                    <AnalysisMiniMap
                        site={sites.find(s => s.id === selectedSiteId)}
                        context={siteContext}
                        roads={roads}
                        highlightCategory={hoveredCategory || selectedPoiCategory}
                        highlightedRoadIds={[]}
                        width={0} height={0}
                        viewMode="context"
                        highlightedPoiName={highlightedPoiName}
                        drawMode={drawMode}
                        customShapes={customShapes}
                        showDimensions={false}
                        onShapeAdd={(s) => {
                            setCustomShapes([...customShapes, s]);
                            setSelectedShapeIndex(customShapes.length);
                        }}
                        onShapeUpdate={(i, s) => {
                            const newShapes = [...customShapes];
                            newShapes[i] = s;
                            setCustomShapes(newShapes);
                        }}
                        selectedIndex={selectedShapeIndex}
                        onShapeSelect={setSelectedShapeIndex}
                        interactive={false}
                    />
                </div>
            </div>

            {/* RIGHT: Analysis Tool Bubble */}
            <div style={{
                width: 380,
                display: 'flex',
                flexDirection: 'column',
                background: 'rgba(255, 255, 255, 0.04)',
                borderRadius: 24,
                border: '1px solid rgba(255,255,255,0.08)',
                overflow: 'hidden',
                backdropFilter: 'blur(10px)',
                margin: '0 0 12px 0'
            }}>
                <div style={{ overflowY: 'auto', padding: '24px 16px', flex: 1, display: 'flex', flexDirection: 'column', gap: 24 }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                        {siteContext?.program?.counts && Object.keys(siteContext.program.counts).length > 0 ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 24, padding: '8px 0' }}>
                                <SquircleDonut
                                    data={donutData}
                                    width={220} height={220} thickness={24}
                                    label="TOTAL"
                                    subLabel={Object.values(siteContext.program.counts as Record<string, number>).reduce((a, b) => a + b, 0).toString()}
                                    onHover={(id) => setHoveredCategory(id)}
                                />


                                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                                        <span style={{ fontSize: 9, color: '#555', fontWeight: 800, letterSpacing: '0.05em' }}>USAGE BREAKDOWN</span>
                                        <Zap size={10} color="#fbbf24" />
                                    </div>
                                    <div style={{
                                        display: 'flex',
                                        flexDirection: 'column',
                                        gap: 2,
                                        background: 'rgba(255,255,255,0.02)',
                                        borderRadius: 12,
                                        overflow: 'hidden',
                                        border: '1px solid rgba(255,255,255,0.05)'
                                    }}>
                                        {Object.entries(siteContext.program.counts as Record<string, number>)
                                            .sort(([, a], [, b]) => b - a)
                                            .map(([k, v], i, arr) => {
                                                const total = arr.reduce((acc, curr) => acc + curr[1], 0);
                                                const percentage = Math.round((v / total) * 100);
                                                const isHovered = hoveredCategory === k;
                                                const isSelected = selectedPoiCategory === k;

                                                return (
                                                    <div
                                                        key={k}
                                                        onMouseEnter={() => setHoveredCategory(k)}
                                                        onMouseLeave={() => setHoveredCategory(null)}
                                                        onClick={() => useUIStore.getState().togglePoiCategory(k)}
                                                        style={{
                                                            display: 'flex',
                                                            alignItems: 'center',
                                                            justifyContent: 'space-between',
                                                            padding: '10px 16px',
                                                            background: (isHovered || isSelected) ? 'rgba(59, 130, 246, 0.1)' : 'transparent',
                                                            borderBottom: i === arr.length - 1 ? 'none' : '1px solid rgba(255,255,255,0.03)',
                                                            transition: 'all 0.2s',
                                                            cursor: 'pointer'
                                                        }}
                                                    >
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1 }}>
                                                            <div style={{
                                                                width: 8, height: 8, borderRadius: '50%',
                                                                background: `hsla(210, 80%, 60%, ${1 - (i / arr.length) * 0.7})`,
                                                                boxShadow: (isHovered || isSelected) ? '0 0 8px rgba(59, 130, 246, 0.4)' : 'none'
                                                            }} />
                                                            <span style={{
                                                                fontSize: 11,
                                                                fontWeight: (isHovered || isSelected) ? 700 : 500,
                                                                color: (isHovered || isSelected) ? '#fff' : '#aaa',
                                                                textTransform: 'uppercase',
                                                                letterSpacing: '0.02em'
                                                            }}>{formatName(k)}</span>
                                                        </div>

                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                                                            <span style={{ fontSize: 10, color: '#555', fontWeight: 600 }}>{v} NODES</span>
                                                            <div style={{ width: 40, textAlign: 'right', fontSize: 12, fontWeight: 800, color: (isHovered || isSelected) ? '#3b82f6' : '#fff' }}>
                                                                {percentage}%
                                                            </div>
                                                            {isSelected && <Check size={12} color="#3b82f6" />}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div style={{ padding: 40, textAlign: 'center', fontSize: 11, color: '#444', fontStyle: 'italic' }}>
                                Acquiring geospatial intelligence...
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}


