import { useMemo } from 'react';
import { parseWindData } from '../utils/weather';
import { useAnalysisStore } from '../store/analysisStore';

export function WindRose({ id = "wind-rose-svg" }: { id?: string }) {
    const { weatherData, windDirection } = useAnalysisStore();

    const bins = useMemo(() => {
        if (!weatherData) {
            // If no weather data, show a single arrow for the manual setting
            return null;
        }
        return parseWindData(weatherData.content);
    }, [weatherData]);

    const size = 200;
    const center = size / 2;
    const radius = size / 2 - 20;

    return (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <svg id={id} width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
                {/* Background Circles */}
                <circle cx={center} cy={center} r={radius} fill="none" stroke="#333" strokeWidth="1" />
                <circle cx={center} cy={center} r={radius * 0.66} fill="none" stroke="#222" strokeDasharray="4 4" />
                <circle cx={center} cy={center} r={radius * 0.33} fill="none" stroke="#222" strokeDasharray="4 4" />

                {/* Compass Labels */}
                <text x={center} y={15} fill="#666" fontSize="10" textAnchor="middle">N</text>
                <text x={size - 10} y={center + 4} fill="#666" fontSize="10" textAnchor="middle">E</text>
                <text x={center} y={size - 5} fill="#666" fontSize="10" textAnchor="middle">S</text>
                <text x={10} y={center + 4} fill="#666" fontSize="10" textAnchor="middle">W</text>

                {bins ? (
                    // Render Wind Frequency Wedges
                    bins.map((bin, i) => {
                        const angle = i * 22.5 - 90; // Starting North (-90 deg)
                        const percentage = bin / Math.max(...bins);
                        const r = radius * percentage;

                        // Wedge path implementation would go here
                        // For simplicity in this iteration, let's draw lines
                        const rad = (angle * Math.PI) / 180;
                        const x2 = center + r * Math.cos(rad);
                        const y2 = center + r * Math.sin(rad);

                        return (
                            <line
                                key={i}
                                x1={center} y1={center}
                                x2={x2} y2={y2}
                                stroke="#3b82f6"
                                strokeWidth={Math.max(2, percentage * 10)}
                                opacity={0.6}
                                strokeLinecap="round"
                            />
                        );
                    })
                ) : (
                    // Manual Wind Arrow
                    <g transform={`translate(${center}, ${center}) rotate(${windDirection - 90})`}>
                        <line x1={0} y1={0} x2={radius} y2={0} stroke="#3b82f6" strokeWidth="4" markerEnd="url(#arrow)" />
                        <defs>
                            <marker id="arrow" markerWidth="10" markerHeight="10" refX="9" refY="3" orient="auto" markerUnits="strokeWidth">
                                <path d="M0,0 L0,6 L9,3 z" fill="#3b82f6" />
                            </marker>
                        </defs>
                    </g>
                )}
            </svg>
            <div style={{ fontSize: 10, color: '#666', marginTop: 4 }}>
                {bins ? 'Annual Wind Frequency' : 'Manual Wind Direction'}
            </div>
        </div>
    );
}
