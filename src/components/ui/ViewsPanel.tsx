import React from 'react';
import { useUIStore } from '../../store/uiStore';
import { useViewStore } from '../../store/viewStore';
import type { ViewType } from '../../store/viewStore';
import { Box, Square, ArrowUpFromLine, ArrowRightFromLine } from 'lucide-react';
import { DraggablePanel } from './DraggablePanel';

export function ViewsPanel() {
    const { activeView, setActiveView } = useViewStore();
    const isOpen = useUIStore(s => s.panels.scenes.open);

    if (!isOpen) return null;

    const views: { id: ViewType, label: string, icon: React.ReactNode }[] = [
        { id: 'TOP', label: 'Top', icon: <Square size={16} /> },
        { id: 'PERSPECTIVE', label: 'Perspective', icon: <Box size={16} /> },
        { id: 'FRONT', label: 'Front', icon: <ArrowUpFromLine size={16} /> },
        { id: 'RIGHT', label: 'Right', icon: <ArrowRightFromLine size={16} /> },
    ];

    return (
        <DraggablePanel
            panelId="scenes"
            title="Views"
            minHeight={32}
            headerless={true}
            overflowVisible={true}
        >
            <div style={{
                display: 'flex',
                alignItems: 'center',
                height: '100%',
                background: 'rgba(20, 20, 20, 0.7)', // Glass background
                backdropFilter: 'blur(20px)',
                borderRadius: 4,
                border: '1px solid rgba(255, 255, 255, 0.08)',
                padding: '0 4px',
                boxShadow: '0 4px 15px rgba(0,0,0,0.3)',
            }}>
                <div style={{ display: 'flex', flexDirection: 'row', gap: 2, width: '100%' }}>
                    {views.map(view => {
                        const isActive = activeView === view.id;
                        return (
                            <div
                                key={view.id}
                                onClick={() => setActiveView(view.id)}
                                style={{
                                    flex: 1,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: 6,
                                    padding: '4px 8px',
                                    borderRadius: 3,
                                    background: isActive ? 'rgba(59, 130, 246, 0.2)' : 'transparent',
                                    cursor: 'pointer',
                                    color: isActive ? '#3b82f6' : '#888',
                                    transition: 'all 0.15s ease-out',
                                    border: '1px solid transparent',
                                }}
                            >
                                {React.isValidElement(view.icon) && React.cloneElement(view.icon as React.ReactElement<any>, {
                                    size: 14,
                                    color: isActive ? '#3b82f6' : '#666'
                                })}
                                <span style={{ fontSize: '0.75rem', fontWeight: isActive ? 600 : 500 }}>
                                    {view.label}
                                </span>
                            </div>
                        );
                    })}
                </div>
            </div>
        </DraggablePanel>
    );
}
