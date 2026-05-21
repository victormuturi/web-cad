import React from 'react';
import { Wind, Sun, ArrowUpCircle, Footprints, Bus } from 'lucide-react';

interface IndicatorProps {
    value: number | null; // Angle in degrees or other metric
    label: string;
    subLabel?: string;
    color: string;
    type: 'wind' | 'sun' | 'transport' | 'walkability' | 'connectivity';
}

export const EnvironmentalIndicator: React.FC<IndicatorProps> = ({ value, label, subLabel, color, type }) => {
    return (
        <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            background: 'rgba(255,255,255,0.03)',
            border: '1px solid rgba(255,255,255,0.05)',
            borderRadius: 12,
            padding: '12px 8px',
            flex: 1,
            gap: 8,
            minWidth: 0
        }}>
            <div style={{ position: 'relative', width: 40, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {/* Background Ring */}
                <div style={{
                    position: 'absolute',
                    inset: 0,
                    borderRadius: '50%',
                    border: `2px solid ${color}20`
                }} />

                {/* Dynamic Icon */}
                <div style={{
                    transform: type === 'wind' || (type === 'transport' && typeof value === 'number') ? `rotate(${value}deg)` : undefined,
                    transition: 'transform 0.5s ease-out',
                    color: color,
                    display: 'flex', alignItems: 'center', justifyContent: 'center'
                }}>
                    {type === 'wind' && <Wind size={20} />}
                    {type === 'sun' && <Sun size={20} />}
                    {type === 'transport' && <ArrowUpCircle size={20} />}
                    {type === 'walkability' && <Footprints size={20} />}
                    {type === 'connectivity' && <Bus size={20} />}
                </div>

                {/* Sun Path Arc (Only for Sun) */}
                {type === 'sun' && value !== null && (
                    <svg style={{ position: 'absolute', inset: -2, width: 44, height: 44, transform: 'rotate(-90deg)' }}>
                        <circle
                            cx="22" cy="22" r="20"
                            fill="none"
                            stroke={color}
                            strokeWidth="2"
                            strokeDasharray={`${(value / 24) * 125} 125`}
                            strokeLinecap="round"
                            style={{ transition: 'stroke-dasharray 0.5s' }}
                        />
                    </svg>
                )}
            </div>

            <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: 10, fontWeight: 700, color: '#aaa', letterSpacing: '0.02em' }}>{label}</span>
                {subLabel && <span style={{ fontSize: 9, color: color, fontWeight: 600 }}>{subLabel}</span>}
                {/* Numeric Fallback if subLabel specific isn't passed but value is useful */}
                {!subLabel && value !== null && type !== 'sun' && type !== 'wind' && type !== 'transport' && (
                    <span style={{ fontSize: 9, color: color, fontWeight: 600 }}>{value}</span>
                )}
            </div>
        </div>
    );
};
