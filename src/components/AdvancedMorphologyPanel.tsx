import React from 'react';
import { DraggablePanel } from './ui/DraggablePanel';
import { History, LayoutGrid, Timer, Shapes, Info, Network } from 'lucide-react';

interface AdvancedMorphologyPanelProps {
    isOpen: boolean;
    onClose: () => void;
    mode: 'type' | 'age' | 'typology' | 'lot';
    setMode: (m: 'type' | 'age' | 'typology' | 'lot') => void;
    targetYear: number;
    setTargetYear: (y: number) => void;
}

export function AdvancedMorphologyPanel({
    isOpen,
    onClose,
    mode,
    setMode,
    targetYear,
    setTargetYear
}: AdvancedMorphologyPanelProps) {
    if (!isOpen) return null;

    return (
        <DraggablePanel
            panelId="morphology_panel"
            title="Urban Morphology"
            onClose={onClose}
            unified={true}
        >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                {/* Mode Switcher - Segmented Control Style */}
                <div style={{
                    padding: '4px',
                    backgroundColor: 'rgba(255,255,255,0.05)',
                    borderRadius: '16px',
                    border: '1px solid rgba(255,255,255,0.1)',
                    display: 'flex',
                    alignItems: 'center',
                    boxShadow: 'inset 0 2px 4px 0 rgba(0, 0, 0, 0.06)'
                }}>
                    <ModeToggle active={mode === 'type'} onClick={() => setMode('type')} icon={<LayoutGrid size={14} />} label="Usage" />
                    <ModeToggle active={mode === 'age'} onClick={() => setMode('age')} icon={<History size={14} />} label="Epochs" />
                    <ModeToggle active={mode === 'typology'} onClick={() => setMode('typology')} icon={<Shapes size={14} />} label="Typology" />
                    <ModeToggle active={mode === 'lot'} onClick={() => setMode('lot')} icon={<Network size={14} />} label="Connectivity" />
                </div>

                {/* Content Area */}
                <div style={{ minHeight: '180px', paddingLeft: '4px', paddingRight: '4px' }}>
                    {mode === 'type' && (
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <SectionHeader icon={<LayoutGrid size={12} />} label="Functional Grains" />
                            <div style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                                columnGap: '24px',
                                rowGap: '16px',
                                paddingTop: '16px',
                                paddingLeft: '8px',
                                paddingRight: '8px'
                            }}>
                                <LegendItem color="#fbbf24" label="Residential" />
                                <LegendItem color="#f87171" label="Commercial" />
                                <LegendItem color="#60a5fa" label="Office" />
                                <LegendItem color="#a855f7" label="Industrial" />
                                <LegendItem color="#34d399" label="Education" />
                                <LegendItem color="#94a3b8" label="Public" />
                            </div>
                        </div>
                    )}

                    {mode === 'age' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                            <SectionHeader icon={<Timer size={12} />} label="Temporal Filter" />

                            <div style={{ paddingLeft: '8px', paddingRight: '8px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '4px' }}>
                                    <span style={{ fontSize: '10px', color: 'rgba(255,255,255,0.4)', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Active Year</span>
                                    <span style={{ fontSize: '30px', fontWeight: 900, color: '#60a5fa', fontFamily: 'monospace', letterSpacing: '-0.05em', fontVariantNumeric: 'tabular-nums' }}>{targetYear}</span>
                                </div>
                                <div style={{ position: 'relative', paddingTop: '8px' }}>
                                    <input
                                        type="range"
                                        min="1900"
                                        max="2026"
                                        step="1"
                                        value={targetYear}
                                        onChange={(e) => setTargetYear(parseInt(e.target.value))}
                                        style={{
                                            width: '100%',
                                            height: '4px',
                                            backgroundColor: 'rgba(255,255,255,0.1)',
                                            borderRadius: '9999px',
                                            appearance: 'none',
                                            cursor: 'pointer',
                                            accentColor: '#3b82f6'
                                        }}
                                    />
                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '8px', fontWeight: 900, color: 'rgba(255,255,255,0.2)', marginTop: '12px', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                                        <span>1900</span>
                                        <span>1960</span>
                                        <span>2026</span>
                                    </div>
                                </div>
                            </div>

                            <div style={{ paddingTop: '16px', borderTop: '1px solid rgba(255,255,255,0.05)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                <SectionHeader icon={<History size={12} />} label="Evolution Timeline" />
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', paddingLeft: '8px', paddingRight: '8px' }}>
                                    <HistoryBar color="#78350f" label="Historic" sub="Pre-1900" />
                                    <HistoryBar color="#b45309" label="Modernist" sub="1900-1940" />
                                    <HistoryBar color="#71717a" label="Functional" sub="1940-1980" />
                                    <HistoryBar color="#3b82f6" label="Contemporary" sub="1980+" />
                                </div>
                            </div>
                        </div>
                    )}

                    {mode === 'typology' && (
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <SectionHeader icon={<Shapes size={12} />} label="Physical Typology" />
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', paddingTop: '16px', paddingLeft: '8px', paddingRight: '8px' }}>
                                <TypologyItem color="#818cf8" label="Apartment" desc="Multi-unit residential block" icon={<div style={{ width: '6px', height: '6px', border: '1px solid rgba(255,255,255,0.3)', borderRadius: '50%' }} />} />
                                <TypologyItem color="#c084fc" label="Townhouse" desc="Row-house configuration" icon={<div style={{ width: '6px', height: '6px', borderTop: '1px solid rgba(255,255,255,0.5)', borderRight: '1px solid rgba(255,255,255,0.5)' }} />} />
                                <TypologyItem color="#f472b6" label="Duplex" desc="Semi-detached dwelling" icon={<div style={{ width: '12px', height: '1px', backgroundColor: 'rgba(255,255,255,0.3)' }} />} />
                            </div>
                        </div>
                    )}

                    {mode === 'lot' && (
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <SectionHeader icon={<Shapes size={12} />} label="Site Connectivity" />
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', paddingTop: '16px', paddingLeft: '8px', paddingRight: '8px', maxHeight: '300px', overflowY: 'auto' }}>
                                <TypologyItem color="#3b82f6" label="Island" desc="Frontage on 3+ roads" icon={<div style={{ width: '10px', height: '10px', border: '2px solid rgba(255,255,255,0.4)', borderRadius: '2px' }} />} />
                                <TypologyItem color="#c084fc" label="Corner" desc="Adjacency to road intersection" icon={<div style={{ width: '10px', height: '10px', borderTop: '2px solid rgba(255,255,255,0.4)', borderRight: '2px solid rgba(255,255,255,0.4)' }} />} />
                                <TypologyItem color="#f472b6" label="Through" desc="Frontage on dual streets" icon={<div style={{ width: '10px', height: '2px', backgroundColor: 'rgba(255,255,255,0.4)' }} />} />
                                <TypologyItem color="#94a3b8" label="Standard" desc="Single frontage access" icon={<div style={{ width: '1px', height: '10px', backgroundColor: 'rgba(255,255,255,0.4)' }} />} />
                                <TypologyItem color="#818cf8" label="Interior" desc="No direct street frontage" icon={<div style={{ width: '6px', height: '6px', border: '1px solid rgba(255,255,255,0.2)', borderRadius: '50%' }} />} />
                            </div>
                        </div>
                    )}
                </div>

                {/* Minimal Footer */}
                <div style={{ marginTop: '8px', display: 'flex', alignItems: 'center', gap: '8px', padding: '12px', backgroundColor: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.03)', borderRadius: '16px' }}>
                    <Info size={12} style={{ color: 'rgba(255,255,255,0.2)' }} />
                    <p style={{ fontSize: '10px', color: 'rgba(255,255,255,0.3)', fontWeight: 500, lineHeight: 1.25 }}>
                        Synthesis of OpenSource geospatial layers and inferred morphology.
                    </p>
                </div>
            </div>
        </DraggablePanel>
    );
}

function ModeToggle({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
    return (
        <button
            onClick={onClick}
            style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '6px',
                paddingTop: '12px',
                paddingBottom: '12px',
                borderRadius: '12px',
                transition: 'all 0.3s',
                border: 'none',
                cursor: 'pointer',
                backgroundColor: active ? 'rgba(37, 99, 235, 0.9)' : 'transparent',
                color: active ? 'white' : 'rgba(255,255,255,0.4)',
                boxShadow: active ? '0 10px 15px -3px rgba(59, 130, 246, 0.2)' : 'none',
                transform: active ? 'translateY(-1px)' : 'none'
            }}
        >
            <div style={{ transition: 'transform 0.3s', transform: active ? 'scale(1.1)' : 'scale(1)' }}>{icon}</div>
            <span style={{ fontSize: '9px', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.1em' }}>{label}</span>
        </button>
    );
}

function SectionHeader({ icon, label }: { icon: React.ReactNode; label: string }) {
    return (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '10px', fontWeight: 900, color: 'rgba(255,255,255,0.3)', textTransform: 'uppercase', letterSpacing: '0.2em', paddingLeft: '8px', paddingRight: '8px', marginBottom: '8px' }}>
            {icon}
            {label}
        </div>
    );
}

function LegendItem({ color, label }: { color: string; label: string }) {
    return (
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', paddingLeft: '4px', paddingRight: '4px' }}>
            <div style={{ position: 'relative' }}>
                <div style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: color }}></div>
                <div style={{ position: 'absolute', inset: 0, filter: 'blur(4px)', borderRadius: '50%', opacity: 0.4, backgroundColor: color }}></div>
            </div>
            <span style={{ fontSize: '11px', fontWeight: 'bold', color: 'rgba(255,255,255,0.6)' }}>{label}</span>
        </div>
    );
}

function HistoryBar({ color, label, sub }: { color: string; label: string; sub: string }) {
    return (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: '10px', fontWeight: 'bold', color: 'rgba(255,255,255,0.7)', lineHeight: 1, marginBottom: '2px' }}>{label}</span>
                <span style={{ fontSize: '8px', fontWeight: 500, color: 'rgba(255,255,255,0.3)', letterSpacing: '0.05em', textTransform: 'uppercase' }}>{sub}</span>
            </div>
            <div style={{ width: '80px', height: '4px', borderRadius: '9999px', backgroundColor: 'rgba(255,255,255,0.05)', overflow: 'hidden' }}>
                <div style={{ height: '100%', borderRadius: '9999px', opacity: 0.6, backgroundColor: color, width: '100%' }}></div>
            </div>
        </div>
    );
}

function TypologyItem({ color, label, desc, icon }: { color: string; label: string; desc: string; icon: React.ReactNode }) {
    return (
        <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '16px',
            backgroundColor: 'rgba(255,255,255,0.03)',
            padding: '12px',
            borderRadius: '12px',
            border: '1px solid rgba(255,255,255,0.03)',
            transition: 'all 0.2s'
        }}>
            <div style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.3s',
                backgroundColor: `${color}20`,
                border: `1px solid ${color}40`
            }}>
                <div style={{ color }}>{icon}</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: '11px', fontWeight: 900, color: 'rgba(255,255,255,0.8)', textTransform: 'uppercase', letterSpacing: '0.025em' }}>{label}</span>
                <span style={{ fontSize: '9px', color: 'rgba(255,255,255,0.4)', fontWeight: 500 }}>{desc}</span>
            </div>
        </div>
    );
}
