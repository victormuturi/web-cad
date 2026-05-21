import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

export const CollapsibleSection = ({ title, icon, children, defaultOpen = false, variant = 'card', headerRight }: { title: string, icon: React.ReactNode, children: React.ReactNode, defaultOpen?: boolean, variant?: 'card' | 'transparent', headerRight?: React.ReactNode }) => {
    const [isOpen, setIsOpen] = useState(defaultOpen);
    const isCard = variant === 'card';
    return (
        <div style={{
            background: isCard ? 'rgba(255,255,255,0.02)' : 'transparent',
            borderRadius: isCard ? 16 : 0,
            border: isCard ? '1px solid rgba(255,255,255,0.08)' : 'none',
            borderBottom: !isCard ? '1px solid rgba(255,255,255,0.05)' : 'none', // Divider for transparent
            overflow: 'hidden',
            boxShadow: isCard ? '0 4px 20px rgba(0,0,0,0.2)' : 'none',
            backdropFilter: isCard ? 'blur(10px)' : 'none',
            transition: 'all 0.3s ease'
        }}>
            <div
                onClick={() => setIsOpen(!isOpen)}
                style={{
                    padding: '14px 18px',
                    background: isOpen ? 'rgba(255,255,255,0.04)' : 'transparent',
                    borderBottom: isOpen ? '1px solid rgba(255,255,255,0.08)' : 'none',
                    fontWeight: 700,
                    fontSize: 10,
                    color: isOpen ? '#fff' : '#888',
                    letterSpacing: '0.12em',
                    textTransform: 'uppercase',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                }}
                onMouseEnter={e => {
                    e.currentTarget.style.background = 'rgba(255,255,255,0.06)';
                    e.currentTarget.style.color = '#fff';
                }}
                onMouseLeave={e => {
                    e.currentTarget.style.background = isOpen ? 'rgba(255,255,255,0.04)' : 'transparent';
                    if (!isOpen) e.currentTarget.style.color = '#888';
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{
                        width: 20, height: 20,
                        borderRadius: 6,
                        background: 'rgba(255,255,255,0.03)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        border: '1px solid rgba(255,255,255,0.05)'
                    }}>
                        {icon}
                    </div>
                    {title}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    {headerRight}
                    <div style={{ transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275)', opacity: 0.4 }}>
                        <ChevronDown size={14} />
                    </div>
                </div>
            </div>
            {isOpen && (
                <div style={{
                    padding: 18,
                    background: 'rgba(0,0,0,0.1)',
                    animation: 'fadeIn 0.3s ease-out'
                }}>
                    {children}
                </div>
            )}
        </div>
    );
};
