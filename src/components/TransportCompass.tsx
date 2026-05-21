import React, { useMemo } from 'react';
import type { CompassSegment } from '../store/analysisStore';
import { useUIStore } from '../store/uiStore';

interface TransportCompassProps {
    data: CompassSegment[];
}

export const TransportCompass: React.FC<TransportCompassProps> = ({ data }) => {
    const { setHoveredFlowAngle, hoveredFlowAngle, selectedFlowAngle, setSelectedFlowAngle } = useUIStore();

    const size = 180;
    const center = size / 2;
    const radius = size * 0.38;

    const toRad = (deg: number) => (deg - 90) * (Math.PI / 180);

    // Generate the shrinkwrapped boundary points (Bubbly/Smooth)
    const { polygonPath } = useMemo(() => {
        if (!data || !data.length) return { polygonPath: '' };

        const points: { x: number, y: number, angle: number }[] = [];
        const resolution = 10; // Finer resolution for smoothness

        for (let a = 0; a < 360; a += resolution) {
            let intensity = 0;
            // Check if we have data near this angle
            const matchingData = data.find(d => Math.abs(d.angle - a) < 10);
            if (matchingData) intensity = matchingData.intensity;

            // Bubbly Effect: Cardinals dip less deep to feel rounder
            const isCardinal = a % 90 === 0;
            const minIntensity = isCardinal ? 0.3 : 0.2;
            const finalIntensity = Math.max(intensity, minIntensity);

            const rad = toRad(a);
            points.push({
                angle: a,
                x: center + Math.cos(rad) * radius * finalIntensity,
                y: center + Math.sin(rad) * radius * finalIntensity
            });
        }

        // Create smooth cubic bezier path
        if (points.length < 3) return { polygonPath: '' };

        let path = `M ${points[0].x} ${points[0].y}`;
        for (let i = 0; i < points.length; i++) {
            const p0 = points[i];
            const p1 = points[(i + 1) % points.length];
            // const p2 = points[(i + 2) % points.length];
            const midX = (p0.x + p1.x) / 2;
            const midY = (p0.y + p1.y) / 2;
            path += ` Q ${p0.x} ${p0.y} ${midX} ${midY}`;
            // Note: Simplistic smoothing, effectively a quadratic bezier through midpoints
        }
        path += " Z";

        return { polygonPath: path };
    }, [data, center, radius]);

    if (!data || !data.length) return null;

    return (
        <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '16px',
            backgroundColor: 'rgba(255,255,255,0.05)',
            backdropFilter: 'blur(12px)',
            borderRadius: '16px',
            padding: '20px',
            border: '1px solid rgba(255,255,255,0.1)',
            marginTop: '8px',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)'
        }}>
            <h4 style={{
                fontSize: '10px',
                textTransform: 'uppercase',
                fontWeight: 900,
                letterSpacing: '0.2em',
                color: 'rgba(96,165,250,0.8)'
            }}>Directional Flow Vector</h4>

            <div style={{ position: 'relative' }}>
                <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ overflow: 'visible' }}>
                    {/* Glow Filter */}
                    <defs>
                        <filter id="compass-glow">
                            <feGaussianBlur stdDeviation="3" result="blur" />
                            <feComposite in="SourceGraphic" in2="blur" operator="over" />
                        </filter>
                    </defs>

                    {/* Background Grid */}
                    <circle cx={center} cy={center} r={radius} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
                    <circle cx={center} cy={center} r={radius * 0.66} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="1" />

                    {/* Shrinkwrapped Boundary (Bubbly & Low Opacity) */}
                    <path
                        d={polygonPath}
                        fill="rgba(59, 130, 246, 0.05)" // Very low opacity
                        stroke="rgba(59, 130, 246, 0.3)"
                        strokeWidth="1.5"
                        style={{ transition: 'all 0.7s ease-in-out' }}
                    />

                    {/* Data Vectors */}
                    {data.map((seg, i) => {
                        const angleRad = toRad(seg.angle);
                        const intensity = Math.max(seg.intensity, 0.1);
                        const x = center + Math.cos(angleRad) * radius * intensity;
                        const y = center + Math.sin(angleRad) * radius * intensity;

                        const isHovered = hoveredFlowAngle !== null && Math.abs(hoveredFlowAngle - seg.angle) < 5;
                        const isSelected = selectedFlowAngle !== null && Math.abs(selectedFlowAngle - seg.angle) < 5;
                        const isActive = isHovered || isSelected;

                        return (
                            <g
                                key={i}
                                onMouseEnter={() => setHoveredFlowAngle(seg.angle)}
                                onMouseLeave={() => setHoveredFlowAngle(null)}
                                onClick={() => setSelectedFlowAngle(isSelected ? null : seg.angle)}
                                style={{ cursor: 'pointer' }}
                            >
                                <line
                                    x1={center}
                                    y1={center}
                                    x2={x}
                                    y2={y}
                                    stroke={isActive ? '#60a5fa' : seg.intensity > 0.6 ? '#3b82f6' : '#1e40af'}
                                    strokeWidth={isActive ? "8" : "6"}
                                    strokeLinecap="round"
                                    opacity={isActive ? 1 : 0.6}
                                    style={{ transition: 'all 0.3s' }}
                                    filter={isActive ? "url(#compass-glow)" : undefined}
                                />
                                {/* Invisible hit area */}
                                <line
                                    x1={center}
                                    y1={center}
                                    x2={x}
                                    y2={y}
                                    stroke="transparent"
                                    strokeWidth="20"
                                />
                            </g>
                        );
                    })}

                    {/* Labels */}
                    <g opacity="0.4" fontSize="9" fontWeight="900">
                        <text x={center} y={center - radius - 8} textAnchor="middle" fill="white">N</text>
                        <text x={center + radius + 8} y={center + 3} textAnchor="start" fill="white">E</text>
                        <text x={center} y={center + radius + 14} textAnchor="middle" fill="white">S</text>
                        <text x={center - radius - 8} y={center + 3} textAnchor="end" fill="white">W</text>
                    </g>
                </svg>

                {/* Center Core */}
                <div style={{
                    position: 'absolute',
                    top: '50%',
                    left: '50%',
                    transform: 'translate(-50%, -50%)',
                    width: '16px',
                    height: '16px',
                    backgroundColor: 'white',
                    borderRadius: '50%',
                    border: '2px solid #3b82f6',
                    boxShadow: '0 0 20px rgba(59,130,246,0.8)',
                    zIndex: 10
                }} />
            </div>

            {/* Legend / Status */}
            <div style={{
                display: 'flex',
                gap: '16px',
                fontSize: '9px',
                textTransform: 'uppercase',
                letterSpacing: '0.1em',
                color: '#6b7280',
                fontWeight: 'bold'
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div style={{
                        width: '8px',
                        height: '8px',
                        borderRadius: '2px',
                        backgroundColor: '#3b82f6',
                        boxShadow: '0 0 5px rgba(59,130,246,0.5)'
                    }} />
                    <span>Inbound</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div style={{
                        width: '8px',
                        height: '8px',
                        borderRadius: '2px',
                        backgroundColor: '#1e3a8a'
                    }} />
                    <span>Outbound</span>
                </div>
            </div>
        </div>
    );
};
