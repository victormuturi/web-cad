// import React from 'react'; // Unused
import { useUIStore } from '../../store/uiStore';
import { useCadStore } from '../../store/store';
import { Eye, EyeOff, Lock, Unlock, CheckSquare, Square, Trash2, Plus } from 'lucide-react';
import { DraggablePanel } from './DraggablePanel';
import { v4 as uuidv4 } from 'uuid';

export function LayerPanel() {
    // const leftPanelOpen = useUIStore(s => s.leftPanelOpen); // Handled in render check or inside DraggablePanel parent check
    const {
        graph,
        activeLayerId,
        setActiveLayer,
        updateLayer,
        addLayer,
        deleteLayer
    } = useCadStore();

    const layers = Object.values(graph.layers);

    if (!useUIStore(s => s.panels.layers.open)) return null; // Controlled by store now

    const handleAddLayer = () => {
        const id = `layer-${uuidv4().slice(0, 8)}`;
        addLayer({
            id,
            name: 'New Layer',
            visible: true,
            locked: false,
            color: '#ffffff'
        });
    };

    return (
        <DraggablePanel
            panelId="layers"
            title="Layers"
        >
            <div style={{
                display: 'flex',
                justifyContent: 'center',
                width: '100%',
                height: '100%',
                overflowY: 'auto'
            }}>
                <div style={{
                    padding: 8,
                    display: 'flex',
                    flexDirection: 'column',
                    width: '100%',
                    maxWidth: 'fit-content'
                }}>
                    {/* Header / Tools */}
                    <div style={{
                        paddingBottom: 8,
                        marginBottom: 8,
                        borderBottom: '1px solid rgba(255,255,255,0.1)',
                        display: 'flex',
                        gap: 8,
                        width: 268
                    }}>
                        <button
                            onClick={handleAddLayer}
                            style={{
                                background: 'rgba(255,255,255,0.1)',
                                border: 'none',
                                borderRadius: 4,
                                color: 'white',
                                padding: '4px 8px',
                                fontSize: '0.8rem',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 4
                            }}
                        >
                            <Plus size={12} /> New Layer
                        </button>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', width: 268 }}>
                        {layers.map(layer => (
                            <div
                                key={layer.id}
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 8,
                                    padding: '6px 8px',
                                    borderRadius: 4,
                                    marginBottom: 2,
                                    background: activeLayerId === layer.id ? 'rgba(74, 105, 189, 0.2)' : 'rgba(255,255,255,0.03)',
                                    border: activeLayerId === layer.id ? '1px solid rgba(74, 105, 189, 0.5)' : '1px solid transparent'
                                }}
                            >
                                {/* Active Checkbox */}
                                <div
                                    onClick={() => setActiveLayer(layer.id)}
                                    style={{ cursor: 'pointer', display: 'flex', alignItems: 'center' }}
                                    title="Set Active"
                                >
                                    {activeLayerId === layer.id ?
                                        <CheckSquare size={16} color="#4a69bd" /> :
                                        <Square size={16} color="#666" />
                                    }
                                </div>

                                {/* Color Picker (Primitive) */}
                                <input
                                    type="color"
                                    value={layer.color}
                                    onChange={(e) => updateLayer(layer.id, { color: e.target.value })}
                                    style={{
                                        width: 16,
                                        height: 16,
                                        border: 'none',
                                        padding: 0,
                                        background: 'none',
                                        cursor: 'pointer'
                                    }}
                                />

                                {/* Name (Editable) */}
                                <input
                                    value={layer.name}
                                    onChange={(e) => updateLayer(layer.id, { name: e.target.value })}
                                    style={{
                                        background: 'transparent',
                                        border: 'none',
                                        color: '#ddd',
                                        fontSize: '0.85rem',
                                        flex: 1,
                                        minWidth: 0,
                                        outline: 'none'
                                    }}
                                />

                                {/* Toggles */}
                                <div style={{ display: 'flex', gap: 6 }}>
                                    <div onClick={() => updateLayer(layer.id, { visible: !layer.visible })} style={{ cursor: 'pointer' }}>
                                        {layer.visible ?
                                            <Eye size={14} color="#aaa" /> :
                                            <EyeOff size={14} color="#666" />
                                        }
                                    </div>
                                    <div onClick={() => updateLayer(layer.id, { locked: !layer.locked })} style={{ cursor: 'pointer' }}>
                                        {layer.locked ?
                                            <Lock size={14} color="#e55039" /> :
                                            <Unlock size={14} color="#444" />
                                        }
                                    </div>
                                </div>

                                {/* Delete (if not active/default?) */}
                                {layer.id !== 'layer-0' && (
                                    <div onClick={() => deleteLayer(layer.id)} style={{ cursor: 'pointer', marginLeft: 4 }}>
                                        <Trash2 size={12} color="#666" />
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </DraggablePanel>
    );
}
