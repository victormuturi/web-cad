import { useMemo } from 'react';
import { Source, Layer } from 'react-map-gl/mapbox';

interface ShadowOverlayProps {
    footprints: any[];
    solarPos: { azimuth: number; altitude: number };
}

export function ShadowOverlay({ footprints, solarPos }: ShadowOverlayProps) {
    const shadowGeoJson = useMemo(() => {
        if (!footprints || footprints.length === 0) return null;

        // Shadow projection logic
        const azimuthRad = (solarPos.azimuth - 180) * (Math.PI / 180);
        const altitudeRad = solarPos.altitude * (Math.PI / 180);
        const shadowLengthMult = 1 / Math.tan(altitudeRad);

        // Clamp shadow length to avoid infinite shadows
        const length = Math.min(shadowLengthMult, 5) * 0.0001; // Roughly meters to lat/lng

        const features = footprints.flatMap((fp, idx) => {
            if (!fp.points || fp.points.length === 0) return [];

            const height = fp.height || 10;
            const dx = Math.sin(azimuthRad) * length * height;
            const dy = Math.cos(azimuthRad) * length * height;

            // Simple shadow polygon by offsetting the footprint
            const shadowPoints = fp.points?.map((p: any) => [p.lng + dx, p.lat + dy]) || [];

            return [{
                type: 'Feature' as const,
                id: `shadow-${idx}`,
                geometry: {
                    type: 'Polygon' as const,
                    coordinates: [shadowPoints]
                },
                properties: {}
            }];
        });

        return {
            type: 'FeatureCollection' as const,
            features
        };
    }, [footprints, solarPos]);

    if (!shadowGeoJson) return null;

    return (
        <Source id="analysis-shadows" type="geojson" data={shadowGeoJson}>
            <Layer
                id="shadow-layer"
                type="fill"
                paint={{
                    'fill-color': '#000000',
                    'fill-opacity': 0.4
                }}
            />
        </Source>
    );
}
