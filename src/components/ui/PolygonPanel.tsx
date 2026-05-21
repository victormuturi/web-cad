import { useState, useEffect } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { useCadStore } from '../../store/store';
import { useUIStore } from '../../store/uiStore';
import { DraggablePanel } from './DraggablePanel';
import { Box, Circle, Cylinder, Triangle, Cone, Disc, Square, ChevronRight, ChevronLeft } from 'lucide-react';
import type { Polygon } from '../../types/schema';

export function PolygonPanel() {
    const { addPolygon } = useCadStore();
    const isOpen = useUIStore(s => s.panels.polygons.open);
    const updatePanel = useUIStore(s => s.updatePanel);
    const [isExpanded, setIsExpanded] = useState(false);

    // Sync expanded state with store width to ensure DraggablePanel boundaries match
    useEffect(() => {
        if (isExpanded) {
            updatePanel('polygons', { width: 400 });
        } else {
            updatePanel('polygons', { width: 120 });
        }
    }, [isExpanded, updatePanel]);

    if (!isOpen) return null;

    const shapes = [
        { id: 'CUBE', label: 'Cube', icon: <Box size={18} /> },
        { id: 'SPHERE', label: 'Sphere', icon: <Circle size={18} /> },
        { id: 'CYLINDER', label: 'Cylinder', icon: <Cylinder size={18} /> },
        { id: 'PYRAMID', label: 'Pyramid', icon: <Triangle size={18} /> },
        { id: 'CONE', label: 'Cone', icon: <Cone size={18} /> },
        { id: 'TORUS', label: 'Torus', icon: <Disc size={18} /> },
        { id: 'PLANE', label: 'Plane', icon: <Square size={18} /> },
    ];

    const handleCreateShape = (shapeType: Polygon['shape']) => {
        const newPolygon: Polygon = {
            id: uuidv4(),
            type: 'polygon',
            shape: shapeType,
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
            color: '#3b82f6',
            levelId: 'level-1',
            layerId: 'layer-0',
            selected: true
        };
        addPolygon(newPolygon);
    };

    return (
        <DraggablePanel
            panelId="polygons"
            title="Polygons"
            minHeight={32}
            headerless={true}
            overflowVisible={true}
        >
            <div
                onClick={() => {
                    if (!isExpanded) setIsExpanded(true);
                }}
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    height: '100%',
                    background: 'rgba(20, 20, 20, 0.7)',
                    backdropFilter: 'blur(20px)',
                    borderRadius: 8,
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    padding: '0 8px',
                    boxShadow: '0 4px 15px rgba(0,0,0,0.3)',
                    cursor: isExpanded ? 'default' : 'pointer',
                    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                    width: isExpanded ? 'auto' : 120,
                    minWidth: isExpanded ? 340 : 120,
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%' }}>
                    {/* Header Label */}
                    <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        color: 'white',
                        fontWeight: 600,
                        fontSize: '0.8rem',
                        userSelect: 'none',
                        whiteSpace: 'nowrap'
                    }}>
                        <Box size={14} color="#3b82f6" />
                        Polygons
                    </div>

                    {isExpanded && (
                        <div style={{
                            display: 'flex',
                            gap: 4,
                            borderLeft: '1px solid rgba(255,255,255,0.1)',
                            paddingLeft: 8,
                            animation: 'fadeIn 0.2s ease-out'
                        }}>
                            {shapes.map(shape => (
                                <div
                                    key={shape.id}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        handleCreateShape(shape.id as Polygon['shape']);
                                    }}
                                    style={{
                                        width: 32,
                                        height: 32,
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        borderRadius: 6,
                                        cursor: 'pointer',
                                        color: '#888',
                                        transition: 'all 0.2s'
                                    }}
                                    onMouseEnter={(e) => {
                                        e.currentTarget.style.background = 'rgba(59, 130, 246, 0.2)';
                                        e.currentTarget.style.color = '#3b82f6';
                                    }}
                                    onMouseLeave={(e) => {
                                        e.currentTarget.style.background = 'transparent';
                                        e.currentTarget.style.color = '#888';
                                    }}
                                    title={shape.label}
                                >
                                    {shape.icon}
                                </div>
                            ))}
                        </div>
                    )}

                    <div
                        onClick={(e) => {
                            if (isExpanded) {
                                e.stopPropagation();
                                setIsExpanded(false);
                            }
                        }}
                        style={{
                            marginLeft: 'auto',
                            padding: '4px',
                            cursor: 'pointer',
                            display: 'flex',
                            color: '#666'
                        }}
                    >
                        {isExpanded ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
                    </div>
                </div>
            </div>
            <style>{`
                @keyframes fadeIn {
                    from { opacity: 0; transform: translateX(10px); }
                    to { opacity: 1; transform: translateX(0); }
                }
            `}</style>
        </DraggablePanel>
    );
}
