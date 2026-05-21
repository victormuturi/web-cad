import { useMemo } from 'react';
import { Line, Sphere } from '@react-three/drei';
import { useAnalysisStore } from '../store/analysisStore';
import { getSunPath, getSunPosition } from '../utils/weather';

export function SunPath() {
    const { isWindAnalysisEnabled, weatherData, solarTime, solarDate } = useAnalysisStore();

    // Default location (Nairobi) if no weather data
    const lat = weatherData?.metadata.lat || -1.29;
    const lng = weatherData?.metadata.lon || 36.82;

    const paths = useMemo(() => getSunPath(lat, lng), [lat, lng]);

    // Calculate current sun position based on store date/time
    const sunPos = useMemo(() => {
        // Create a date object combining solarDate (year/month/day) and solarTime (hours)
        const date = new Date(solarDate);
        date.setHours(Math.floor(solarTime));
        date.setMinutes(Math.floor((solarTime % 1) * 60));
        return getSunPosition(date, lat, lng);
    }, [solarDate, solarTime, lat, lng]);

    const r = 100; // Radius
    const radAlt = sunPos.altitude * Math.PI / 180;
    const radAz = (sunPos.azimuth - 180) * Math.PI / 180; // Azimuth: 0 is North. In 3D XZ, -Z is usually North.
    // If we want North to be -Z:
    // x = r * cos(alt) * sin(az)
    // z = r * cos(alt) * cos(az)
    // y = r * sin(alt)

    // Check coordinate system:
    // X is East, -Z is North.
    // Azimuth 0 (North) -> should be (0, 0, -r)
    // sin(0) = 0, cos(0) = 1 -> z = r. Wait, cos(0) is 1. We want -1.
    // So z = - r * cos(alt) * cos(az)

    const x = r * Math.cos(radAlt) * Math.sin(radAz);
    const y = r * Math.sin(radAlt);
    const z = r * Math.cos(radAlt) * Math.cos(radAz);

    if (!isWindAnalysisEnabled) return null;

    return (
        <group>
            {/* Sun Paths (Solstices + Equinox) */}
            {paths.map((path, i) => (
                <Line
                    key={i}
                    points={path.map(p => [p.x, p.y, p.z])}
                    color={i === 1 ? 'yellow' : 'orange'} // Equinox yellow, Solstices orange
                    lineWidth={1}
                    dashed={true}
                    dashScale={2}
                    opacity={0.5}
                    transparent
                />
            ))}

            {/* Current Sun Position */}
            {sunPos.altitude > -10 && ( // Show even if slightly below horizon for dusk/dawn effect
                <group position={[x, y, z]}>
                    <Sphere args={[2, 16, 16]}>
                        <meshBasicMaterial color="#fbbf24" toneMapped={false} />
                    </Sphere>
                    {/* Sun light coming from this position */}
                    <directionalLight
                        intensity={2}
                        castShadow
                        shadow-mapSize={[2048, 2048]}
                        shadow-camera-left={-500}
                        shadow-camera-right={500}
                        shadow-camera-top={500}
                        shadow-camera-bottom={-500}
                        shadow-bias={-0.0005}
                    />
                </group>
            )}

            {/* Ambient light boost for when sun is low/off to prevent total darkness (optional) */}
            <ambientLight intensity={0.2} />
        </group>
    );
}
