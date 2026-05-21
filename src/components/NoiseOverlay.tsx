import { useMemo } from 'react';
import { Source, Layer } from 'react-map-gl/mapbox';

interface NoiseOverlayProps {
    noiseData: any[]; // Assuming array of { lat, lng, value }
}

export function NoiseOverlay({ noiseData }: NoiseOverlayProps) {
    const noiseGeoJson = useMemo(() => {
        if (!noiseData || noiseData.length === 0) return null;

        return {
            type: 'FeatureCollection' as const,
            features: noiseData.map((d, idx) => ({
                type: 'Feature' as const,
                id: `noise-${idx}`,
                geometry: {
                    type: 'Point' as const,
                    coordinates: [d.lng, d.lat]
                },
                properties: {
                    value: d.value
                }
            }))
        };
    }, [noiseData]);

    if (!noiseGeoJson) return null;

    return (
        <Source id="analysis-noise" type="geojson" data={noiseGeoJson}>
            <Layer
                id="noise-heatmap"
                type="heatmap"
                paint={{
                    'heatmap-weight': ['interpolate', ['linear'], ['get', 'value'], 0, 0, 100, 1],
                    'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 10, 1, 18, 3],
                    'heatmap-color': [
                        'interpolate',
                        ['linear'],
                        ['heatmap-density'],
                        0, 'rgba(0,0,255,0)',
                        0.2, 'rgba(0,255,255,0.5)',
                        0.4, 'rgba(0,255,0,0.5)',
                        0.6, 'rgba(255,255,0,0.5)',
                        0.8, 'rgba(255,0,0,0.5)',
                        1, 'rgba(255,0,0,0.8)'
                    ],
                    'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 10, 20, 18, 100],
                    'heatmap-opacity': 0.6
                }}
            />
        </Source>
    );
}
