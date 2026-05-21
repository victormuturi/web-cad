import React from 'react';
import type { AppMode } from '../store/modeStore';

interface BottomBarProps {
    currentMode: AppMode;
    setMode: (mode: AppMode) => void;
}

export function BottomBar({ currentMode, setMode }: BottomBarProps) {
    const containerStyle: React.CSSProperties = {
        position: 'absolute',
        bottom: '30px',
        left: '50%',
        transform: 'translateX(-50%)',
        display: 'flex',
        gap: '4px',
        padding: '6px',
        background: 'rgba(20, 20, 20, 0.4)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        borderRadius: '100px', // Pill shape
        border: '1px solid rgba(255, 255, 255, 0.08)',
        boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.3)',
        zIndex: 100,
    };

    const menuItems: { id: AppMode; label: string }[] = [
        { id: 'SELECT', label: 'Select' },
        { id: 'DRAW', label: 'Draw' },
        { id: 'EDIT', label: 'Edit' },
        { id: 'SYSTEMS', label: 'Systems' },
        { id: 'ANALYZE', label: 'Analyze' },
    ];

    return (
        <div style={{
            position: 'absolute',
            bottom: '30px',
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            zIndex: 100,
        }}>
            <div style={containerStyle}>
                {menuItems.map((item) => (
                    <OptionButton
                        key={item.id}
                        label={item.label}
                        isActive={currentMode === item.id}
                        onClick={() => setMode(item.id)}
                    />
                ))}
            </div>
        </div>
    );
}

// OptionButton component remains

function OptionButton({ label, isActive, onClick }: { label: string; isActive: boolean; onClick: () => void }) {
    const style: React.CSSProperties = {
        padding: '8px 24px',
        borderRadius: '100px',
        border: 'none',
        background: isActive ? 'rgba(255, 255, 255, 0.9)' : 'transparent',
        color: isActive ? '#000' : '#ccc',
        fontSize: '0.9rem',
        fontWeight: 500,
        cursor: 'pointer',
        transition: 'all 0.3s ease',
    };

    return (
        <button style={style} onClick={onClick}>
            {label}
        </button>
    );
}
