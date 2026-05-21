
import { useUIStore } from '../../store/uiStore';
import { useAnalysisStore } from '../../store/analysisStore';
import { useSettingsStore } from '../../store/settingsStore';
import { Grid, Maximize, MousePointer2, Lock } from 'lucide-react';
import React, { useState, useEffect, useMemo, useRef } from 'react';

type StatusBarMode = 'CAD' | 'Architectural';

interface StatusBarProps {
    mode?: StatusBarMode;
}

export function StatusBar({ mode = 'CAD' }: StatusBarProps) {
    const { statusText, mainMode, setMainMode } = useUIStore();
    const { isWindAnalysisEnabled } = useAnalysisStore();

    // CAD Store Settings
    const {
        snapEnabled, toggleSnap,
        gridEnabled, toggleGrid,
        orthoEnabled, toggleOrtho
    } = useSettingsStore();

    const debugLogs = useAnalysisStore(state => state.debugLogs);
    const clearDebugLogs = useAnalysisStore(state => state.clearDebugLogs);

    const [isLogPanelOpen, setIsLogPanelOpen] = useState(false);
    const logEndRef = useRef<HTMLDivElement>(null);

    // Auto-scroll logs
    useEffect(() => {
        if (isLogPanelOpen) {
            logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        }
    }, [debugLogs, isLogPanelOpen]);

    const [containerWidth, setContainerWidth] = useState(window.innerWidth);

    useEffect(() => {
        const handleResize = () => setContainerWidth(window.innerWidth);
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const architecturalCategories = useMemo(() => [
        { id: 'Floor', label: 'FLOOR' },
        { id: 'Furniture', label: 'FURNITURE' },
        { id: 'Roof', label: 'ROOF' },
        { id: 'Wall', label: 'WALL' },
        { id: 'Window', label: 'WINDOW' },
        { id: 'Other', label: 'OTHER' },
    ], []);

    const cadCategories = useMemo(() => [
        { id: 'grid', label: 'GRID', icon: <Grid size={12} />, active: gridEnabled, onClick: toggleGrid },
        { id: 'ortho', label: 'ORTHO', icon: <Maximize size={12} />, active: orthoEnabled, onClick: toggleOrtho },
        { id: 'osnap', label: 'OSNAP', icon: <MousePointer2 size={12} />, active: snapEnabled, onClick: toggleSnap },
        { id: 'lock', label: 'LOCK', icon: <Lock size={12} />, active: false, onClick: () => { } },
    ], [gridEnabled, orthoEnabled, snapEnabled, toggleGrid, toggleOrtho, toggleSnap]);

    const { panels, togglePanel } = useUIStore();

    const analyzeCategories = useMemo(() => [
        { id: 'draw', label: 'SITE' },
        { id: 'zoning', label: 'ZONING' },
        { id: 'building_design', label: 'BUILDING DESIGN' },
        { id: 'luca', label: 'L.U.C.A.' },
        { id: 'location', label: 'LOCATION' },
        { id: 'sustainability', label: 'ECO' },
        { id: 'metrics', label: 'DATA' },
        { id: 'typology_panel', label: 'TYPOLOGY' },
    ] as const, []);

    const getVisibility = (index: number) => {
        if (mode === 'CAD') return true; // CAD toggles always visible for now

        // Approximate width needed for 6 items is ~600px (100px per item)
        // This is a heuristic, in a real app we'd measure the container vs available space
        if (containerWidth < 450) {
            return index === 2 || index === 3; // Only Roof and Wall
        }
        if (containerWidth < 650) {
            return index !== 0 && index !== 5; // Hide Floor and Other
        }
        return true;
    };

    const [isModeDropdownOpen, setIsModeDropdownOpen] = useState(false);

    return (
        <div style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            background: 'rgba(15, 15, 15, 0.9)',
            backdropFilter: 'blur(20px) saturate(180%)',
            borderTop: '1px solid rgba(255, 255, 255, 0.1)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 16px',
            fontSize: '0.75rem',
            color: '#aaa',
            zIndex: 1000
        }}>
            {/* Left: Mode & Prompt */}
            <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexShrink: 0 }}>
                <div style={{ position: 'relative', display: mode === 'CAD' ? 'flex' : 'none' }}>
                    <div
                        onClick={() => setIsModeDropdownOpen(!isModeDropdownOpen)}
                        style={{ color: '#fff', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                    >
                        {mainMode}
                        <span style={{ fontSize: '0.6rem', color: '#666' }}>▼</span>
                    </div>

                    {isModeDropdownOpen && (
                        <div style={{
                            position: 'absolute',
                            bottom: '100%',
                            left: 0,
                            background: '#222',
                            border: '1px solid #444',
                            borderRadius: 4,
                            padding: 4,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 2,
                            minWidth: 100,
                            zIndex: 1000,
                            marginBottom: 4,
                            boxShadow: '0 -4px 12px rgba(0,0,0,0.5)'
                        }}>
                            {(['EDIT', 'ANALYZE', 'SYSTEMS', 'DESIGN'] as const).map(m => (
                                <div
                                    key={m}
                                    onClick={() => {
                                        setMainMode(m);
                                        setIsModeDropdownOpen(false);
                                    }}
                                    style={{
                                        padding: '4px 8px',
                                        cursor: 'pointer',
                                        background: mainMode === m ? '#444' : 'transparent',
                                        color: mainMode === m ? '#fff' : '#aaa',
                                        fontSize: '0.75rem',
                                        borderRadius: 2
                                    }}
                                    className="mode-item"
                                >
                                    {m}
                                </div>
                            ))}
                        </div>
                    )}
                </div>
                <div
                    className="status-text"
                    onClick={() => setIsLogPanelOpen(!isLogPanelOpen)}
                    style={{
                        color: isWindAnalysisEnabled ? '#3b82f6' : '#aaa',
                        cursor: 'pointer',
                        padding: '2px 6px',
                        background: isLogPanelOpen ? '#333' : 'transparent',
                        borderRadius: 3
                    }}
                >
                    {isWindAnalysisEnabled ? 'Wind Analysis Active' : statusText}
                </div>

                {/* LOG PANEL OVERLAY */}
                {isLogPanelOpen && (
                    <div style={{
                        position: 'absolute',
                        bottom: 40,
                        left: 16,
                        width: 450,
                        maxHeight: 300,
                        background: '#111',
                        border: '1px solid #333',
                        borderRadius: 6,
                        display: 'flex',
                        flexDirection: 'column',
                        zIndex: 1001,
                        boxShadow: '0 8px 32px rgba(0,0,0,0.8)',
                        overflow: 'hidden'
                    }}>
                        <div style={{
                            padding: '8px 12px',
                            background: '#1a1a1a',
                            borderBottom: '1px solid #333',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center'
                        }}>
                            <span style={{ fontSize: 9, fontWeight: 800, color: '#666', letterSpacing: '0.1em' }}>CONSOLE_LOGS</span>
                            <div style={{ display: 'flex', gap: 8 }}>
                                <span
                                    onClick={() => clearDebugLogs()}
                                    style={{ fontSize: 9, color: '#f87171', cursor: 'pointer', fontWeight: 600 }}
                                >
                                    CLEAR
                                </span>
                                <span
                                    onClick={() => setIsLogPanelOpen(false)}
                                    style={{ fontSize: 9, color: '#666', cursor: 'pointer', fontWeight: 600 }}
                                >
                                    CLOSE
                                </span>
                            </div>
                        </div>
                        <div style={{
                            padding: '12px',
                            overflowY: 'auto',
                            fontFamily: '"JetBrains Mono", "Roboto Mono", monospace',
                            fontSize: 10,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 4
                        }}>
                            {debugLogs.length === 0 ? (
                                <div style={{ color: '#444', fontStyle: 'italic' }}>No logs recorded...</div>
                            ) : (
                                debugLogs.map((log, i) => (
                                    <div key={i} style={{
                                        color: log.includes('[BACKEND]') ? '#10b981' : (log.includes('Error') ? '#ef4444' : '#999'),
                                        lineHeight: 1.4,
                                        borderLeft: `2px solid ${log.includes('[BACKEND]') ? '#10b98144' : '#333'}`,
                                        paddingLeft: 8
                                    }}>
                                        {log}
                                    </div>
                                ))
                            )}
                            <div ref={logEndRef} />
                        </div>
                    </div>
                )}
            </div>

            {/* Middle Areas */}
            <div style={{
                display: 'flex',
                gap: mode === 'CAD' ? 4 : 8,
                position: 'absolute',
                left: '50%',
                transform: 'translateX(-50%)',
                height: '100%',
                alignItems: 'center'
            }}>
                {mode === 'Architectural' ? (
                    architecturalCategories.map((cat, index) => {
                        const isVisible = getVisibility(index);
                        if (!isVisible) return null;

                        const count = 0;
                        const isActive = true;

                        return (
                            <StatusToggle
                                key={cat.id}
                                label={`${cat.label} (${count})`}
                                active={isActive}
                                onClick={() => {}}
                            />
                        );
                    })
                ) : mainMode === 'ANALYZE' ? (
                    analyzeCategories.map((cat) => (
                        <StatusToggle
                            key={cat.id}
                            label={cat.label}
                            active={panels[cat.id]?.open}
                            onClick={() => {
                                if (cat.id === 'luca') {
                                    togglePanel('luca');
                                } else {
                                    togglePanel(cat.id as any);
                                }
                            }}
                        />
                    ))
                ) : (
                    cadCategories.map((cat) => (
                        <StatusToggle
                            key={cat.id}
                            label={cat.label}
                            active={cat.active}
                            icon={cat.icon}
                            onClick={cat.onClick}
                        />
                    ))
                )}
            </div>

            {/* Right: Info & Toggles */}
            <div style={{ display: 'flex', gap: 12, flexShrink: 0, alignItems: 'center' }}>
                <div style={{ cursor: 'pointer', color: '#fff', fontWeight: 600, fontSize: '0.65rem', opacity: 0.6 }}>
                    {mode === 'CAD' ? 'X: 0.00 Y: 0.00 Z: 0.00' : ''}
                </div>
                <div style={{ height: 12, width: 1, background: '#444' }} />
                <ViewModeToggle />
                <div style={{ height: 12, width: 1, background: '#444' }} />
                <UnitSelection />
            </div>

            <style>{`
                .mode-item:hover {
                    background: #333 !important;
                    color: white !important;
                }
                .status-text {
                    transition: all 0.2s;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    max-width: 300px;
                }
                .status-text:hover {
                    color: #fff !important;
                    background: #333;
                }
            `}</style>
        </div>
    );
}

function ViewModeToggle() {
    const { viewMode, setViewMode } = useUIStore();

    return (
        <span
            onClick={() => setViewMode(viewMode === '2D' ? '3D' : '2D')}
            style={{
                cursor: 'pointer',
                color: '#fff',
                fontWeight: 600,
                fontSize: '0.7rem',
                padding: '2px 8px',
                background: '#333',
                borderRadius: '3px',
                minWidth: '32px',
                textAlign: 'center',
                transition: 'background 0.2s'
            }}
        >
            {viewMode}
        </span>
    );
}

function UnitSelection() {
    const { displayUnit, setDisplayUnit } = useSettingsStore();

    const units: ('m' | 'cm' | 'ft' | 'in')[] = ['m', 'cm', 'ft', 'in'];

    const handleCycle = () => {
        const nextIdx = (units.indexOf(displayUnit as any) + 1) % units.length;
        setDisplayUnit(units[nextIdx]);
    };

    return (
        <span
            onClick={handleCycle}
            style={{
                cursor: 'pointer',
                color: '#fff',
                fontWeight: 600,
                fontSize: '0.7rem',
                padding: '2px 8px',
                background: '#333',
                borderRadius: '3px',
                minWidth: '32px',
                textAlign: 'center',
                transition: 'background 0.2s'
            }}
        >
            {displayUnit.toUpperCase()}
        </span>
    );
}

function StatusToggle({ label, active, icon, onClick }: { label: string, active: boolean, icon?: React.ReactNode, onClick?: () => void }) {
    return (
        <div
            onClick={onClick}
            style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                padding: '2px 10px',
                borderRadius: 12,
                background: active ? 'rgba(59, 130, 246, 0.15)' : 'transparent',
                color: active ? '#fff' : '#666',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'all 0.2s ease',
                fontSize: '0.65rem',
                border: active ? '1px solid rgba(59, 130, 246, 0.3)' : '1px solid transparent',
                boxShadow: active ? '0 0 10px rgba(59, 130, 246, 0.2)' : 'none'
            }}
        >
            {icon}
            <span style={{ fontWeight: active ? 700 : 500, letterSpacing: '0.03em' }}>{label}</span>
        </div>
    );
}
