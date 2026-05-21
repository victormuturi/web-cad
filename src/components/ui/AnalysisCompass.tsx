import React from 'react';

export const AnalysisCompass: React.FC = () => {
    const size = 64;
    const center = size / 2;
    const radius = size * 0.4;

    return (
        <div
            style={{
                position: 'absolute',
                bottom: '80px', // Above status bar
                left: '20px',
                width: size,
                height: size,
                borderRadius: '50%',
                background: 'rgba(20, 20, 20, 0.4)',
                backdropFilter: 'blur(12px)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 8px 32px rgba(0, 0, 0, 0.3)',
                pointerEvents: 'none', // Don't block clicks
                zIndex: 50
            }}
        >
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
                {/* Ring */}
                <circle
                    cx={center}
                    cy={center}
                    r={radius}
                    fill="none"
                    stroke="rgba(255, 255, 255, 0.1)"
                    strokeWidth="1"
                />

                {/* Cardinal Directions */}
                <text
                    x={center}
                    y={center - radius + 4}
                    textAnchor="middle"
                    fill="#ff4d4d"
                    fontSize="10"
                    fontWeight="900"
                    style={{ letterSpacing: '0.05em' }}
                >
                    N
                </text>
                <text
                    x={center}
                    y={center + radius + 4}
                    textAnchor="middle"
                    fill="rgba(255, 255, 255, 0.4)"
                    fontSize="8"
                    fontWeight="700"
                >
                    S
                </text>
                <text
                    x={center + radius - 2}
                    y={center + 3}
                    textAnchor="middle"
                    fill="rgba(255, 255, 255, 0.4)"
                    fontSize="8"
                    fontWeight="700"
                >
                    E
                </text>
                <text
                    x={center - radius + 2}
                    y={center + 3}
                    textAnchor="middle"
                    fill="rgba(255, 255, 255, 0.4)"
                    fontSize="8"
                    fontWeight="700"
                >
                    W
                </text>

                {/* Needle (Fixed North for now as map is fixed) */}
                <path
                    d={`M ${center} ${center - radius + 8} L ${center - 4} ${center} L ${center + 4} ${center} Z`}
                    fill="#ff4d4d"
                />
                <path
                    d={`M ${center} ${center + radius - 8} L ${center - 3} ${center} L ${center + 3} ${center} Z`}
                    fill="rgba(255, 255, 255, 0.2)"
                />

                {/* Center hub */}
                <circle cx={center} cy={center} r={2} fill="white" />
            </svg>
        </div>
    );
};
