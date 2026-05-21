import { useAnalysisStore } from '../store/analysisStore';

export function WindProfileChart({ id = "wind-profile-chart" }: { id?: string }) {
    const { windSpeed } = useAnalysisStore();

    // Urban boundary layer parameters
    // v = v_met * (h / h_met)^alpha
    // h_met usually 10m
    const h_met = 10;
    const v_met = windSpeed; // User set speed or weather data speed
    const alpha = 0.33; // Urban terrain

    // Generate profile points
    const points: { v: number, h: number }[] = [];
    const step = 5;
    const maxH = 100;

    // SVG Layout
    const width = 140;
    const height = 180;
    const paddingLeft = 35;
    const paddingRight = 15;
    const paddingTop = 20;
    const paddingBottom = 30;

    const plotWidth = width - paddingLeft - paddingRight;
    const plotHeight = height - paddingTop - paddingBottom;

    // Max speed estimate for X axis scaling
    const maxV = v_met * Math.pow(maxH / h_met, alpha);
    const scaleX = plotWidth / (maxV * 1.1);
    const scaleY = plotHeight / maxH;

    for (let h = 0; h <= maxH; h += step) {
        const v = h === 0 ? 0 : v_met * Math.pow(h / h_met, alpha);
        points.push({ v, h });
    }

    return (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', background: 'rgba(0,0,0,0.3)', borderRadius: 12, padding: 12, border: '1px solid rgba(255,255,255,0.05)' }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: '#60a5fa', marginBottom: 12, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Urban Wind Profile</div>
            <svg id={id} width={width} height={height} style={{ overflow: 'visible' }}>
                {/* Axes */}
                <line x1={paddingLeft} y1={paddingTop} x2={paddingLeft} y2={height - paddingBottom} stroke="#444" strokeWidth="1" />
                <line x1={paddingLeft} y1={height - paddingBottom} x2={width - paddingRight} y2={height - paddingBottom} stroke="#444" strokeWidth="1" />

                {/* Y-Axis Labels (Height) */}
                {[0, 25, 50, 75, 100].map(h => (
                    <text key={`y-${h}`} x={paddingLeft - 5} y={height - paddingBottom - h * scaleY} fill="#888" fontSize="8" textAnchor="end" alignmentBaseline="middle">{h}m</text>
                ))}

                {/* X-Axis Labels (Speed) */}
                {[0, Math.round(maxV / 2), Math.round(maxV)].map(v => (
                    <text key={`x-${v}`} x={paddingLeft + v * scaleX} y={height - paddingBottom + 12} fill="#888" fontSize="8" textAnchor="middle">{v}</text>
                ))}

                {/* Axis Titles */}
                <text x={paddingLeft / 2} y={height / 2} fill="#666" fontSize="8" textAnchor="middle" transform={`rotate(-90, ${paddingLeft / 2}, ${height / 2})`}>Height (m)</text>
                <text x={paddingLeft + plotWidth / 2} y={height - paddingBottom + 25} fill="#666" fontSize="8" textAnchor="middle">Velocity (m/s)</text>

                {/* Profile Bars */}
                {points.map((p, i) => {
                    const barWidth = p.v * scaleX;
                    const barY = height - paddingBottom - p.h * scaleY;
                    return (
                        <rect
                            key={i}
                            x={paddingLeft}
                            y={barY - 1}
                            width={barWidth}
                            height={2}
                            fill={p.h === 10 ? "#fbbf24" : "#34d399"}
                            opacity={0.8}
                        />
                    );
                })}

                {/* Reference Indicator (10m) */}
                <line
                    x1={paddingLeft}
                    y1={height - paddingBottom - 10 * scaleY}
                    x2={width - paddingRight}
                    y2={height - paddingBottom - 10 * scaleY}
                    stroke="#fbbf24"
                    strokeWidth="0.5"
                    strokeDasharray="2 2"
                    opacity={0.5}
                />
            </svg>
        </div>
    );
}
