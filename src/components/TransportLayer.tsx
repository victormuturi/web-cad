import { useMemo } from 'react';
import { Marker, Source, Layer } from 'react-map-gl/mapbox';
import { useAnalysisStore, type RoadFeature } from '../store/analysisStore';

interface TransportLayerProps {
    roads: RoadFeature[];
    transitStops?: any[];
    toggles: {
        road: boolean;
        rail: boolean;
        ferry: boolean;
        [key: string]: boolean;
    };
    showLabels: boolean;
}

const getCategoryColor = (cat: string) => {
    if (cat === 'rail') return '#f97316';
    if (cat === 'water') return '#3b82f6';
    if (cat === 'air') return '#a855f7';
    return '#00ffff';
};

export function TransportLayer({ roads, transitStops = [], toggles, showLabels }: TransportLayerProps) {
    const selectedRoads = useAnalysisStore(s => s.selectedRoads);

    const geojsonData = useMemo(() => {
        const visibleRoads = roads.filter(r => {
            if (!r.points || r.points.length === 0) return false;
            const cat = r.category === 'water' ? 'ferry' : r.category as 'road' | 'rail' | 'ferry';
            if (toggles[cat] !== undefined) return toggles[cat];
            return true;
        });

        return {
            type: 'FeatureCollection' as const,
            features: visibleRoads.map(road => ({
                type: 'Feature' as const,
                id: road.id,
                geometry: {
                    type: 'LineString' as const,
                    coordinates: road.points?.map((p: any) => [p.lng, p.lat]) || []
                },
                properties: {
                    id: road.id,
                    name: road.name,
                    category: road.category,
                    type: road.type,
                    oneway: road.oneway,
                    lanes: road.lanes,
                    speed: road.speed_limit,
                    isSelected: selectedRoads.some(r => r.id === road.id),
                    color: road.type === 'inferred' ? '#d946ef' : getCategoryColor(road.category as string)
                }
            }))
        };
    }, [roads, toggles, selectedRoads]);



    const labelFeatures = useMemo(() => {
        return roads.filter(r => {
            const cat = r.category === 'water' ? 'ferry' : r.category;
            return toggles[cat] !== false && r.name && r.points && r.points.length > 0;
        });
    }, [roads, toggles]);

    return (
        <>
            <Source id="transport-roads" type="geojson" data={geojsonData}>
                <Layer
                    id="roads-glow"
                    type="line"
                    paint={{
                        'line-color': ['get', 'color'],
                        'line-width': ['case', ['get', 'isSelected'], 8, 4],
                        'line-opacity': ['case', ['get', 'isSelected'], 0.4, 0.1],
                        'line-blur': 4
                    }}
                />
                <Layer
                    id="roads-main"
                    type="line"
                    paint={{
                        'line-color': ['case', ['get', 'isSelected'], '#3b82f6', ['get', 'color']],
                        'line-width': ['case', ['get', 'isSelected'], 4, 2],
                        'line-opacity': ['case', ['get', 'isSelected'], 1.0, 0.8]
                    }}
                />
                <Layer
                    id="roads-direction"
                    type="symbol"
                    filter={['==', ['get', 'oneway'], true]}
                    layout={{
                        'symbol-placement': 'line',
                        'symbol-spacing': 100,
                        'text-field': '▶', // Using a standard triangle character as icon
                        'text-size': 12,
                        'text-keep-upright': false,
                        'text-rotation-alignment': 'map',
                        'text-allow-overlap': true,
                        'text-ignore-placement': true
                    }}
                    paint={{
                        'text-color': '#fff',
                        'text-opacity': 0.8
                    }}
                />
                <Layer
                    id="roads-hit-detect"
                    type="line"
                    paint={{
                        'line-color': 'rgba(0,0,0,0)',
                        'line-width': 20
                    }}
                />
            </Source>

            {showLabels && labelFeatures.map((feature: any) => {
                const color = getCategoryColor(feature.category as string);
                const midPoint = feature.points[Math.floor(feature.points.length / 2)];

                return (
                    <Marker key={`label-${feature.id}`} longitude={midPoint.lng} latitude={midPoint.lat} anchor="bottom">
                        <div style={{
                            background: 'rgba(0, 0, 0, 0.7)',
                            color: color,
                            padding: '4px 8px',
                            borderRadius: '6px',
                            fontSize: '10px',
                            fontWeight: 600,
                            border: `1px solid ${color}`,
                            whiteSpace: 'nowrap',
                            pointerEvents: 'none',
                            marginBottom: '6px',
                            display: 'flex', flexDirection: 'column', alignItems: 'center',
                            boxShadow: '0 2px 4px rgba(0,0,0,0.5)',
                            backdropFilter: 'blur(4px)'
                        }}>
                            <div style={{ textTransform: 'uppercase', letterSpacing: '0.5px' }}>{feature.name}</div>
                            {feature.estimated_capacity ? (
                                <div style={{ fontSize: '9px', color: '#fff', opacity: 0.8, marginTop: 1 }}>
                                    {feature.estimated_capacity.toLocaleString()} PCU/hr
                                </div>
                            ) : null}
                        </div>
                    </Marker>
                );
            })}

            {toggles['rail'] !== false && transitStops.map((stop, i) => {
                const isTrain = stop.type?.includes('train') || stop.type?.includes('subway') || stop.type?.includes('station');
                const color = isTrain ? '#ef4444' : '#3b82f6';
                return (
                    <Marker key={`transit-${stop.id || i}`} longitude={stop.lng} latitude={stop.lat} anchor="center">
                        <div style={{
                            width: isTrain ? 18 : 14,
                            height: isTrain ? 18 : 14,
                            borderRadius: isTrain ? '4px' : '50%',
                            background: color,
                            border: '2px solid white',
                            boxShadow: '0 2px 4px rgba(0,0,0,0.3)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            color: 'white', fontSize: 10, fontWeight: 'bold'
                        }}>
                            {isTrain ? 'T' : 'B'}
                        </div>
                    </Marker>
                );
            })}
        </>
    );
}

