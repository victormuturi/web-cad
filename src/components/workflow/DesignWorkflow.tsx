import { BuildingTypeIsometric } from '../ui/BuildingTypeIsometric';
import { AlertCircle, Trash2, Sparkles, Download, RefreshCw, Loader2, Sun, Wind } from 'lucide-react';
import { type ProgramTemplate, type MassingOption, type Space } from '../../utils/massingGenerator';

interface DesignWorkflowProps {
    selectedTemplate: ProgramTemplate | null;
    setActiveTab: (tab: any) => void;
    leftColWidth: number;
    groupedPrograms: Record<string, Space[]>;
    removeProgram: (id: string) => void;
    updateProgramCount: (id: string, delta: number) => void;
    updateProgramParam: (id: string, param: 'area_m2' | 'floor_height', value: number) => void;
    handleResizeLeft: (e: React.MouseEvent) => void;
    isoContainerRef: React.RefObject<HTMLDivElement | null>;
    currentMassing: MassingOption | null;
    roads: any[];
    siteContext: any;
    isoSize: { width: number, height: number };
    activeAnalysisMode: 'none' | 'wind' | 'sun';
    setActiveAnalysisMode: React.Dispatch<React.SetStateAction<'none' | 'wind' | 'sun'>>;
    windSpeed: number;
    chatMessages: { role: 'user' | 'assistant', content: string }[];
    chatInput: string;
    setChatInput: (input: string) => void;
    handleSendChat: () => void;
    isSculpting: boolean;
    massingOverrides: { targetFAR?: number, targetCoverage?: number, maxFloors?: number };
    setMassingOverrides: React.Dispatch<React.SetStateAction<{ targetFAR?: number, targetCoverage?: number, maxFloors?: number }>>;
    sites: any[];
    selectedSiteId: string | null;
    handleExport3D: () => void;
    rightColWidth: number;
    handleResizeRight: (e: React.MouseEvent) => void;
    isGeneratingOptions: boolean;
    generateSmartOptions: () => void;
    massingOptions: MassingOption[];
    selectedOptionId: string | null;
    handleSelectOption: (option: any) => void;
}

export function DesignWorkflow({
    selectedTemplate,
    setActiveTab,
    leftColWidth,
    groupedPrograms,
    removeProgram,
    updateProgramCount,
    updateProgramParam,
    handleResizeLeft,
    isoContainerRef,
    currentMassing,
    roads,
    siteContext,
    isoSize,
    activeAnalysisMode,
    setActiveAnalysisMode,
    windSpeed,
    chatMessages,
    chatInput,
    setChatInput,
    handleSendChat,
    isSculpting,
    massingOverrides,
    setMassingOverrides,
    sites,
    selectedSiteId,
    handleExport3D,
    rightColWidth,
    handleResizeRight,
    isGeneratingOptions,
    generateSmartOptions,
    massingOptions,
    selectedOptionId,
    handleSelectOption
}: DesignWorkflowProps) {
    if (!selectedTemplate) {
        return (
            <div style={{ flex: 1, fontSize: 12, color: '#666', textAlign: 'center', padding: 40 }}>
                <AlertCircle size={32} style={{ marginBottom: 12, opacity: 0.5 }} />
                <div>Select a strategy template first.</div>
                <button onClick={() => setActiveTab('strategy')} style={{ marginTop: 12, color: '#3b82f6', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline', fontSize: 13 }}>Go to Strategy</button>
            </div>
        );
    }

    return (
        <div style={{ display: 'flex', gap: 16, height: '100%', minHeight: 0 }}>
            {/* LEFT COLUMN: PROGRAM COMPOSITION */}
            <div style={{ flex: `0 0 ${leftColWidth}px`, display: 'flex', flexDirection: 'column', gap: 0, overflow: 'hidden', background: '#0a0a0a', borderRadius: 20, border: '1px solid rgba(255,255,255,0.05)', position: 'relative' }}>
                <div style={{ display: 'flex', background: 'rgba(255,255,255,0.02)', borderBottom: '1px solid rgba(255,255,255,0.05)', padding: '8px 12px', gap: 12 }}>
                    <div style={{ fontSize: 9, color: '#666', fontWeight: 800, letterSpacing: '0.05em', textTransform: 'uppercase', padding: '4px 8px' }}>
                        PROGRAM COMPOSITION
                    </div>
                </div>

                <div style={{ flex: 1, overflowY: 'auto', padding: 16 }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                            {Object.entries(groupedPrograms).map(([category, progs]) => (
                                <div key={category} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                    <div style={{ fontSize: 9, color: '#555', fontWeight: 700, textTransform: 'uppercase', paddingLeft: 4 }}>{category}</div>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                        {progs.map(p => {
                                            const side = Math.sqrt(p.area_m2 || 0);
                                            return (
                                                <div key={p.id} style={{
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    gap: 6,
                                                    background: 'rgba(255,255,255,0.02)',
                                                    borderRadius: 8,
                                                    padding: '8px',
                                                    borderLeft: `3px solid ${p.color}`,
                                                    borderTop: '1px solid rgba(255,255,255,0.03)',
                                                    borderRight: '1px solid rgba(255,255,255,0.03)',
                                                    borderBottom: '1px solid rgba(255,255,255,0.03)'
                                                }}>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                        <div style={{ fontSize: 11, color: '#eee', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 140 }} title={p.name}>{p.name}</div>
                                                        <button
                                                            onClick={() => removeProgram(p.id)}
                                                            style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0.6, transition: 'opacity 0.2s' }}
                                                        >
                                                            <Trash2 size={12} color="#f87171" />
                                                        </button>
                                                    </div>

                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 2 }}>
                                                        <div style={{ fontSize: 10, color: '#888', fontFamily: 'monospace', background: 'rgba(0,0,0,0.3)', padding: '2px 6px', borderRadius: 4 }}>
                                                            {side.toFixed(1)}m × {side.toFixed(1)}m
                                                        </div>

                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                                            <button onClick={() => updateProgramCount(p.id, -1)} style={{ width: 20, height: 20, background: '#333', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', borderRadius: 4, cursor: 'pointer', fontSize: 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>-</button>
                                                            <span style={{ fontSize: 11, width: 24, textAlign: 'center', color: '#fff', fontWeight: 600 }}>{p.count}</span>
                                                            <button onClick={() => updateProgramCount(p.id, 1)} style={{ width: 20, height: 20, background: '#333', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', borderRadius: 4, cursor: 'pointer', fontSize: 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>+</button>
                                                        </div>
                                                    </div>

                                                    {(p.count || 0) > 0 && (
                                                        <div style={{ display: 'flex', gap: 8, borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: 8, marginTop: 4 }}>
                                                            <div style={{ flex: 1 }}><label style={{ fontSize: 8, color: '#555', marginBottom: 2, display: 'block', textTransform: 'uppercase' }}>AREA (m²)</label><input type="number" value={p.area_m2 || 0} onChange={(e) => updateProgramParam(p.id, 'area_m2', Number(e.target.value))} style={{ width: '100%', background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.05)', color: '#fff', fontSize: 9, padding: '4px', borderRadius: 4 }} /></div>
                                                            <div style={{ flex: 1 }}><label style={{ fontSize: 8, color: '#555', marginBottom: 2, display: 'block', textTransform: 'uppercase' }}>HGT (m)</label><input type="number" value={p.floor_height || 0} onChange={(e) => updateProgramParam(p.id, 'floor_height', Number(e.target.value))} style={{ width: '100%', background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.05)', color: '#fff', fontSize: 9, padding: '4px', borderRadius: 4 }} /></div>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            {/* Resize Handle 1 */}
            <div
                onMouseDown={handleResizeLeft}
                style={{ width: 4, cursor: 'col-resize', background: 'transparent', transition: 'background 0.2s', borderRadius: 2 }}
                onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(59, 130, 246, 0.4)'}
                onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
            />

            {/* CENTER PANEL: ISOMETRIC VIEW + CLI */}
            <div ref={isoContainerRef as any} style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                <div style={{
                    flex: 1,
                    background: 'radial-gradient(circle at center, #1a1a1b 0%, #0a0a0a 100%)',
                    borderRadius: 24,
                    border: '1px solid rgba(255,255,255,0.08)',
                    position: 'relative',
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    boxShadow: '0 20px 60px rgba(0,0,0,0.6), inset 0 0 50px rgba(0,0,0,0.5)',
                    backdropFilter: 'blur(20px)'
                }}>
                    <div style={{ position: 'absolute', top: 16, left: 16, zIndex: 10, pointerEvents: 'none' }}>
                        <div style={{ fontSize: 10, color: '#666', fontWeight: 800, letterSpacing: '0.05em', textTransform: 'uppercase' }}>AI-DRIVEN TYPOLOGY</div>
                        <div style={{ fontSize: 16, color: '#fff', fontWeight: 700 }}>{selectedTemplate?.name}</div>
                    </div>

                    <div style={{ flex: 1, position: 'relative' }}>
                        <BuildingTypeIsometric
                            blocks={currentMassing?.blocks || []}
                            roads={roads}
                            context={siteContext}
                            width={isoSize.width}
                            height={isoSize.height}
                            color={selectedTemplate?.color}
                            analysisMode={activeAnalysisMode}
                            windSpeed={windSpeed || 5}
                        />

                        {/* CLI + METRICS */}
                        <div style={{
                            position: 'absolute',
                            bottom: 16,
                            left: 16,
                            right: 16,
                            zIndex: 100,
                            display: 'flex',
                            flexDirection: 'column',
                            background: 'rgba(10, 10, 10, 0.85)',
                            backdropFilter: 'blur(16px)',
                            borderRadius: 16,
                            border: '1px solid rgba(255,255,255,0.1)',
                            boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
                            overflow: 'hidden',
                            pointerEvents: 'auto'
                        }}>
                            <div style={{ maxHeight: 180, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 11 }}>
                                {chatMessages.length === 1 && !chatInput && (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingBottom: 8 }}>
                                        <div style={{ color: '#10b981', fontSize: 10, borderBottom: '1px solid rgba(16, 185, 129, 0.2)', paddingBottom: 4, fontWeight: 800 }}>AI DESIGN INSTRUMENTS</div>
                                        {[
                                            {
                                                label: 'FAR',
                                                val: currentMassing?.far || 0,
                                                min: 0.5, max: 15, step: 0.1,
                                                onChange: (v: number) => setMassingOverrides(p => ({ ...p, targetFAR: v }))
                                            },
                                            {
                                                label: 'GFA',
                                                val: Math.round((currentMassing?.far || 0) * (sites.find(s => s.id === selectedSiteId)?.area || 0)),
                                                unit: 'm²',
                                                min: 1000, max: 500000, step: 100,
                                                onChange: (v: number) => {
                                                    const area = sites.find(s => s.id === selectedSiteId)?.area || 1;
                                                    setMassingOverrides(p => ({ ...p, targetFAR: parseFloat((v / area).toFixed(2)) }));
                                                }
                                            },
                                            {
                                                label: 'COV',
                                                val: Math.round((currentMassing?.coverage || 0) * 100) / 100, // Handle float coverage
                                                unit: '%',
                                                min: 10, max: 90, step: 1,
                                                onChange: (v: number) => setMassingOverrides(p => ({ ...p, targetCoverage: v / 100 }))
                                            },
                                            {
                                                label: 'CAP',
                                                val: massingOverrides.maxFloors || 60,
                                                unit: '',
                                                min: 1, max: 100, step: 1,
                                                onChange: (v: number) => setMassingOverrides(p => ({ ...p, maxFloors: v }))
                                            }
                                        ].map((ctrl, i) => (
                                            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                                <div style={{ width: 30, fontSize: 9, color: '#888', fontWeight: 800 }}>{ctrl.label}</div>
                                                <input
                                                    type="range"
                                                    min={ctrl.min} max={ctrl.max} step={ctrl.step}
                                                    value={ctrl.label === 'COV' ? ctrl.val * 100 : ctrl.val}
                                                    onChange={(e) => ctrl.onChange(Number(e.target.value))}
                                                    style={{ flex: 1, accentColor: '#3b82f6', height: 4 }}
                                                />
                                                <div style={{ width: 60, textAlign: 'right', fontSize: 9, color: '#fff', fontWeight: 700 }}>
                                                    {(ctrl.label === 'COV' ? Math.round(ctrl.val * 100) : ctrl.val).toLocaleString()}{ctrl.unit || ''}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {currentMassing?.operations_log && currentMassing.operations_log.length > 0 && (
                                    <div style={{ marginTop: 12, borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 8 }}>
                                        <div style={{ color: '#f59e0b', fontSize: 10, fontWeight: 800, marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em', display: 'flex', alignItems: 'center', gap: 6 }}>
                                            <Sparkles size={10} /> Active Field Operations
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                            {currentMassing.operations_log.map((op, i) => (
                                                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 10, color: '#ccc' }}>
                                                    <div style={{ width: 4, height: 4, borderRadius: '50%', background: '#f59e0b' }} />
                                                    <span style={{ fontWeight: 700, color: '#fff' }}>{op.operation.toUpperCase()}:</span>
                                                    <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{op.reason}</span>
                                                    <span style={{ color: '#666', fontSize: 9, background: 'rgba(255,255,255,0.05)', padding: '0 4px', borderRadius: 2 }}>{op.trigger}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {chatMessages.map((m, i) => (
                                    <div key={i} style={{ color: m.role === 'user' ? '#fff' : '#10b981', lineHeight: 1.4, fontSize: 10 }}>
                                        <span style={{ opacity: 0.4, marginRight: 6 }}>{m.role === 'user' ? '>' : '#'}</span>
                                        {m.content}
                                    </div>
                                ))}
                                {isSculpting && <div style={{ color: '#3b82f6', animation: 'pulse 1s infinite', fontSize: 10 }}>SCULPTING...</div>}
                            </div>

                            <div style={{ padding: '8px 12px', background: 'rgba(255,255,255,0.03)', borderTop: '1px solid rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', gap: 12 }}>
                                <Sparkles size={12} color="#10b981" />
                                <input
                                    value={chatInput}
                                    onChange={e => setChatInput(e.target.value)}
                                    onKeyDown={e => e.key === 'Enter' && handleSendChat()}
                                    placeholder="Type design command (e.g. 'add a central courtyard', 'increase tower height')..."
                                    style={{ flex: 1, background: 'none', border: 'none', color: '#fff', fontSize: 11, outline: 'none' }}
                                />
                                <button
                                    onClick={handleExport3D}
                                    title="Download .OBJ"
                                    style={{ background: 'rgba(59, 130, 246, 0.2)', color: '#fff', border: '1px solid rgba(59, 130, 246, 0.3)', borderRadius: 6, padding: '4px 10px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, fontSize: 9, fontWeight: 800, transition: 'all 0.2s' }}
                                >
                                    <Download size={12} />
                                    EXPORT
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Resize Handle 2 */}
            <div
                onMouseDown={handleResizeRight}
                style={{ width: 4, cursor: 'col-resize', background: 'transparent', transition: 'background 0.2s', borderRadius: 2 }}
                onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(59, 130, 246, 0.4)'}
                onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
            />

            {/* RIGHT COLUMN: DESIGN OPTIONS */}
            <div style={{
                flex: `0 0 ${rightColWidth}px`,
                display: 'flex',
                flexDirection: 'column',
                gap: 20,
                overflowY: 'auto',
                padding: 20,
                background: '#0a0a0c',
                borderRadius: 24,
                border: '1px solid rgba(255,255,255,0.08)',
                boxShadow: '0 10px 30px rgba(0,0,0,0.2)'
            }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                        <div style={{ width: 2, height: 16, background: '#3b82f6', borderRadius: 2 }} />
                        <h4 style={{ fontSize: 11, color: '#eee', fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                            Design Options
                        </h4>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        {!isGeneratingOptions && (
                            <button onClick={generateSmartOptions} style={{ background: 'none', border: 'none', cursor: 'pointer', opacity: 0.7 }}><RefreshCw size={12} color="#3b82f6" /></button>
                        )}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        {isGeneratingOptions && (
                            <div style={{ padding: 30, textAlign: 'center', color: '#666', fontSize: 11, background: 'rgba(255,255,255,0.02)', borderRadius: 16, border: '1px solid rgba(255,255,255,0.05)' }}>
                                <Loader2 className="animate-spin" style={{ margin: '0 auto 12px', color: '#3b82f6' }} size={20} />
                                <div>Simulating spatial outcomes...</div>
                            </div>
                        )}

                        {!isGeneratingOptions && massingOptions.length === 0 && (
                            <div style={{ padding: 20, textAlign: 'center', color: '#555', fontSize: 10, background: 'rgba(255,255,255,0.02)', borderRadius: 12, border: '1px dashed rgba(255,255,255,0.1)' }}>
                                No AI-scored strategies yet. Trigger simulation to see optimal massing.
                            </div>
                        )}

                        {massingOptions.map((opt) => (
                            <div
                                key={opt.id}
                                onClick={() => handleSelectOption(opt)}
                                style={{
                                    padding: '16px',
                                    background: selectedOptionId === opt.id ? 'rgba(59,130,246,0.15)' : 'rgba(255,255,255,0.03)',
                                    borderRadius: 16,
                                    border: 'none',
                                    cursor: 'pointer',
                                    transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: 12
                                }}
                            >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                        <div style={{ fontSize: 13, fontWeight: 800, color: selectedOptionId === opt.id ? '#fff' : '#ccc' }}>{opt.name}</div>
                                        <div style={{ fontSize: 9, color: '#666', fontWeight: 600 }}>STRATEGY: {opt.strategy?.name?.toUpperCase() || 'CUSTOM'}</div>
                                    </div>
                                    {selectedOptionId === opt.id && <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#3b82f6', boxShadow: '0 0 10px rgba(59,130,246,0.5)' }} />}
                                </div>

                                {/* INTENT / ANALYSIS ICONS */}
                                {selectedOptionId === opt.id && (
                                    <div style={{ display: 'flex', gap: 8, paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                                        <button
                                            onClick={(e) => { e.stopPropagation(); setActiveAnalysisMode(m => m === 'sun' ? 'none' : 'sun'); }}
                                            style={{
                                                flex: 1, padding: '6px 0', borderRadius: 8,
                                                background: activeAnalysisMode === 'sun' ? 'rgba(251, 191, 36, 0.3)' : 'rgba(255,255,255,0.05)',
                                                color: activeAnalysisMode === 'sun' ? '#fbbf24' : '#666',
                                                border: 'none',
                                                fontSize: 9, fontWeight: 800,
                                                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, cursor: 'pointer',
                                                transition: 'all 0.2s'
                                            }}
                                        >
                                            <Sun size={12} /> SOLAR
                                        </button>
                                        <button
                                            onClick={(e) => { e.stopPropagation(); setActiveAnalysisMode(m => m === 'wind' ? 'none' : 'wind'); }}
                                            style={{
                                                flex: 1, padding: '6px 0', borderRadius: 8,
                                                background: activeAnalysisMode === 'wind' ? 'rgba(14, 165, 233, 0.3)' : 'rgba(255,255,255,0.05)',
                                                color: activeAnalysisMode === 'wind' ? '#0ea5e9' : '#666',
                                                border: 'none',
                                                fontSize: 9, fontWeight: 800,
                                                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, cursor: 'pointer',
                                                transition: 'all 0.2s'
                                            }}
                                        >
                                            <Wind size={12} /> WIND
                                        </button>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}
