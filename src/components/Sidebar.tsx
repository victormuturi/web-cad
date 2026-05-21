import React from 'react';
import { useModeStore } from '../store/modeStore';



export function Sidebar() {
    const { mode, activeTool, setTool } = useModeStore();

    if (mode !== 'DRAW') return null;

    const containerStyle: React.CSSProperties = {
        position: 'absolute',
        top: '20px',
        right: '20px',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        padding: '16px',
        background: 'rgba(20, 20, 20, 0.4)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        borderRadius: '16px',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.3)',
        width: '60px',
        alignItems: 'center',
        zIndex: 100,
    };

    return (
        <div style={containerStyle}>
            <ToolButton
                label="Wall"
                isActive={activeTool === 'WALL'}
                onClick={() => setTool('WALL')}
            />
            <ToolButton
                label="Slab"
                isActive={activeTool === 'SLAB'}
                onClick={() => setTool('SLAB')}
            />
            {/* Future tools */}
        </div>
    );
}

function ToolButton({ label, isActive, onClick }: { label: string; isActive: boolean; onClick: () => void }) {
    const btnStyle: React.CSSProperties = {
        width: '40px',
        height: '40px',
        borderRadius: '8px',
        border: isActive ? '1px solid #ff9f43' : '1px solid transparent',
        background: isActive ? 'rgba(255, 159, 67, 0.2)' : 'rgba(255, 255, 255, 0.1)',
        color: 'white',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: '0.7rem',
        fontWeight: 600,
        transition: 'all 0.2s',
    };

    return (
        <button
            style={btnStyle}
            onClick={onClick}
            title={`Select ${label}`}
        >
            {label}
        </button>
    );
}
