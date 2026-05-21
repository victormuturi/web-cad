import { useAnalysisStore } from '../store/analysisStore';

export function WindCharts({ id = "wind-speed-chart" }: { id?: string }) {
    const { weatherData } = useAnalysisStore();

    if (!weatherData) return null;

    // Simple histogram of wind speed
    const speeds = weatherData.metadata.wind_speed || [];
    if (!speeds || speeds.length === 0) return null;

    // Create bins 0-15 m/s
    const bins = new Array(8).fill(0);
    speeds.forEach(s => {
        const binIndex = Math.min(7, Math.floor(s / 2));
        bins[binIndex]++;
    });

    const maxVal = Math.max(...bins);
    const width = 200;
    const height = 100;
    const padding = 20;
    const barWidth = (width - padding * 2) / bins.length;
    const plotHeight = height - padding * 2;

    return (
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ fontSize: 10, color: '#aaa', marginBottom: 4 }}>Wind Speed Distribution (m/s)</div>
            <svg id={id} width={width} height={height}>
                {/* X Axis */}
                <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke="#666" strokeWidth="1" />

                {bins.map((count, i) => {
                    const h = (count / maxVal) * plotHeight;
                    const x = padding + i * barWidth;
                    const y = height - padding - h;
                    return (
                        <g key={i}>
                            <rect
                                x={x + 2}
                                y={y}
                                width={barWidth - 4}
                                height={h}
                                fill="#3b82f6"
                                opacity={0.7}
                            />
                            <text x={x + barWidth / 2} y={height - padding + 10} fill="#666" fontSize="8" textAnchor="middle">
                                {i * 2}
                            </text>
                        </g>
                    );
                })}
            </svg>
        </div>
    );
}
