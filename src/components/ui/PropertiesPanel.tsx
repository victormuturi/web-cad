
import React from 'react';
import { useUIStore } from '../../store/uiStore';
import { useCadStore } from '../../store/store';
import { useSettingsStore } from '../../store/settingsStore';
// import { Info } from 'lucide-react'; // Unused
import { DraggablePanel } from './DraggablePanel';

export function PropertiesPanel() {
    const rightPanelOpen = useUIStore(s => s.panels.properties.open);
    const selectedIds = useCadStore(s => s.selectedIds);
    const { toDisplay, gridSize } = useSettingsStore();

    // Mock for now
    const selectionCount = selectedIds.length;

    if (!rightPanelOpen) return null;

    return (
        <DraggablePanel
            panelId="properties"
            title="Properties"
        >
            <div style={{
                display: 'flex',
                justifyContent: 'center',
                width: '100%',
                height: '100%',
                overflowY: 'auto'
            }}>
                <div style={{
                    padding: 16,
                    display: 'flex',
                    flexDirection: 'column',
                    width: '100%',
                    maxWidth: 'fit-content'
                }}>
                    <div style={{ width: 268 }}>
                        {selectionCount === 0 ? (
                            <div style={{ color: '#888', fontStyle: 'italic', fontSize: '0.9rem', textAlign: 'center', marginTop: 40 }}>
                                No objects selected.
                                <br /><br />
                                Scene Settings:
                                <div style={{ textAlign: 'left', marginTop: 20 }}>
                                    <PropertyRow label="Grid Size" value={toDisplay(gridSize)} />
                                    <PropertyRow label="Snap" value="Enabled" />
                                    <PropertyRow label="Hardware" value="WebGL 2.0" />
                                </div>
                            </div>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                <div style={{ fontSize: '0.9rem', color: '#ff9f43', fontWeight: 600 }}>
                                    {selectionCount} Object{selectionCount > 1 ? 's' : ''} Selected
                                </div>
                                <div style={{ height: 1, background: 'rgba(255,255,255,0.1)' }}></div>

                                <PropertyGroup title="General">
                                    <PropertyRow label="Type" value="Wall (Standard)" />
                                    <PropertyRow label="Layer" value="Walls" />
                                    <PropertyRow label="Name" value="Wall_023" />
                                </PropertyGroup>

                                <PropertyGroup title="Geometry">
                                    <PropertyRow label="Height" value={<input style={inputStyle} defaultValue={toDisplay(3.0)} />} />
                                    <PropertyRow label="Thickness" value={<input style={inputStyle} defaultValue={toDisplay(0.2)} />} />
                                    <PropertyRow label="Length" value={toDisplay(5.4)} />
                                </PropertyGroup>

                                <PropertyGroup title="Material">
                                    <PropertyRow label="Type" value="Masonry" />
                                    <PropertyRow label="Finish" value="Plaster" />
                                </PropertyGroup>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </DraggablePanel>
    );
}

const inputStyle: React.CSSProperties = {
    background: 'rgba(0,0,0,0.3)',
    border: '1px solid #444',
    borderRadius: 4,
    color: 'white',
    padding: '2px 6px',
    width: '60px',
    fontSize: '0.8rem'
};

function PropertyGroup({ title, children }: { title: string, children: React.ReactNode }) {
    return (
        <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: '0.8rem', color: '#888', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 }}>{title}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {children}
            </div>
        </div>
    );
}

function PropertyRow({ label, value }: { label: string, value: React.ReactNode }) {
    return (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem' }}>
            <span style={{ color: '#aaa' }}>{label}</span>
            <span style={{ color: '#fff' }}>{value}</span>
        </div>
    );
}
