import { useMemo } from 'react';
import { Source, Layer } from 'react-map-gl/mapbox';

interface ContourLinesProps {
    contours: any[]; // Assuming array of { points: {lat, lng}[], elevation: number }
}

export function ContourLines({ contours }: ContourLinesProps) {
    const contoursGeoJson = useMemo(() => {
        if (!contours || contours.length === 0) return null;

        return {
            type: 'FeatureCollection' as const,
            features: contours.map((c, idx) => ({
                type: 'Feature' as const,
                id: `contour-${idx}`,
                geometry: {
                    type: 'LineString' as const,
                    coordinates: c.points?.map((p: any) => [p.lng, p.lat]) || []
                },
                properties: {
                    elevation: c.elevation
                }
            }))
        };
    }, [contours]);

    if (!contoursGeoJson) return null;

    return (
        <Source id="analysis-contours" type="geojson" data={contoursGeoJson}>
            <Layer
                id="contour-lines"
                type="line"
                paint={{
                    'line-color': '#ffffff',
                    'line-width': 1,
                    'line-opacity': 0.3
                }}
            />
            <Layer
                id="contour-labels"
                type="symbol"
                layout={{
                    'text-field': ['concat', ['get', 'elevation'], 'm'],
                    'text-size': 10,
                    'symbol-placement': 'line',
                    'text-offset': [0, 1]
                }}
                paint={{
                    'text-color': '#ffffff',
                    'text-opacity': 0.5
                }}
            />
        </Source>
    );
}
