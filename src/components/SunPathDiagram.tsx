import { useMemo } from 'react';
import { useAnalysisStore } from '../store/analysisStore';
import { getSunPath, getSunPosition } from '../utils/weather';

export function SunPathDiagram({ id = "sun-path-diagram" }: { id?: string }) {
    const { weatherData, solarTime, solarDate } = useAnalysisStore();

    // Default to Nairobi if missing
    const lat = weatherData?.metadata.lat ?? -1.29;
    const lng = weatherData?.metadata.lon ?? 36.82;

    const paths = useMemo(() => getSunPath(lat, lng), [lat, lng]);

    // Calculate current sun position
    const current = useMemo(() => {
        const d = new Date(solarDate);
        d.setHours(Math.floor(solarTime), (solarTime % 1) * 60);
        return getSunPosition(d, lat, lng);
    }, [solarDate, solarTime, lat, lng]);

    const width = 200;
    const height = 180;
    const padding = 20;
    const r = (Math.min(width, height) - padding * 2) / 2;
    const cx = width / 2;
    const cy = height / 2;

    // Helper to project Alt/Az to x/y
    // Polar projection: center is Zenith (90 deg alt), edge is Horizon (0 deg alt)
    const project = (alt: number, az: number) => {
        const dist = r * (1 - (alt / 90));
        // Azimuth 0 is North (Top). SVG Top is Y=0.
        // So North (0 deg) -> -90 deg trig angle
        const theta = (az - 90) * Math.PI / 180;

        return {
            x: cx + dist * Math.cos(theta),
            y: cy + dist * Math.sin(theta)
        };
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', background: 'rgba(0,0,0,0.2)', borderRadius: 8, padding: 8 }}>
            <div style={{ fontSize: 10, color: '#aaa', marginBottom: 4 }}>Sun Path Diagram</div>
            <svg id={id} width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
                {/* Horizon Circle */}
                <circle cx={cx} cy={cy} r={r} fill="none" stroke="#444" strokeWidth="1" />
                <circle cx={cx} cy={cy} r={r * 0.66} fill="none" stroke="#333" strokeDasharray="2 2" />
                <circle cx={cx} cy={cy} r={r * 0.33} fill="none" stroke="#333" strokeDasharray="2 2" />

                {/* Cardinal Lines */}
                <line x1={cx} y1={cy - r} x2={cx} y2={cy + r} stroke="#333" />
                <line x1={cx - r} y1={cy} x2={cx + r} y2={cy} stroke="#333" />

                {/* Labels */}
                <text x={cx} y={cy - r - 5} fill="#666" fontSize="9" textAnchor="middle">N</text>
                <text x={cx + r + 5} y={cy + 3} fill="#666" fontSize="9" textAnchor="middle">E</text>
                <text x={cx} y={cy + r + 10} fill="#666" fontSize="9" textAnchor="middle">S</text>
                <text x={cx - r - 8} y={cy + 3} fill="#666" fontSize="9" textAnchor="middle">W</text>

                {/* Sun Paths */}
                {paths.map((_, i) => {
                    // Generate paths for Solstices/Equinox
                    const date = new Date(2023, i === 0 ? 5 : (i === 1 ? 2 : 11), 21); // Jun, Mar, Dec
                    const points = [];
                    for (let h = 6; h <= 18; h += 0.5) {
                        date.setHours(h, 30);
                        const pos = getSunPosition(date, lat, lng);
                        if (pos.altitude > 0) {
                            points.push(project(pos.altitude, pos.azimuth));
                        }
                    }

                    const pathD = points.map((pt, idx) => (idx === 0 ? 'M' : 'L') + `${pt.x},${pt.y}`).join(' ');

                    return (
                        <path
                            key={i}
                            d={pathD}
                            fill="none"
                            stroke={i === 1 ? '#fbbf24' : '#f97316'}
                            strokeWidth="1.5"
                            opacity="0.7"
                        />
                    );
                })}

                {/* Current Sun */}
                {current.altitude > 0 && (
                    <circle
                        cx={project(current.altitude, current.azimuth).x}
                        cy={project(current.altitude, current.azimuth).y}
                        r={4}
                        fill="#facc15"
                        stroke="white"
                        strokeWidth="1"
                    />
                )}
            </svg>
        </div>
    );
}
