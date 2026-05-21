
import type { RoadFeature } from '../store/analysisStore';

export class RoadService {
    static async fetchNearbyRoads(lat: number, lng: number, radiusMeters: number = 500): Promise<RoadFeature[]> {
        // Simple bounding box query to Overpass API
        // radius in decimal degrees (approximate)
        const delta = radiusMeters / 111320;
        const bbox = `${lat - delta},${lng - delta},${lat + delta},${lng + delta}`;

        // Updated query to fetch highways, railways, and waterways
        const query = `
            [out:json][timeout:25];
            (
              way["highway"](${bbox});
              way["railway"](${bbox});
              way["waterway"](${bbox});
            );
            out body;
            >;
            out skel qt;
        `;

        const response = await fetch(`https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`);

        if (!response.ok) {
            throw new Error('Failed to fetch road data from OSM');
        }

        const data = await response.json();

        // Process OSM ways into RoadFeatures
        const nodes: Record<string, { lat: number; lng: number }> = {};
        data.elements.forEach((el: { type: string; id: number; lat: number; lon: number }) => {
            if (el.type === 'node') {
                nodes[el.id.toString()] = { lat: el.lat, lng: el.lon };
            }
        });

        const features: RoadFeature[] = [];
        data.elements.forEach((el: { type: string; id: number; nodes?: number[]; tags?: Record<string, string> }) => {
            if (el.type === 'way' && el.nodes) {
                const points = el.nodes
                    .map((nodeId: number) => nodes[nodeId.toString()])
                    .filter(Boolean);

                if (points.length > 1) {
                    let category: RoadFeature['category'] = 'other';
                    let type = 'unknown';

                    if (el.tags?.highway) {
                        category = 'road';
                        type = el.tags.highway;
                    } else if (el.tags?.railway) {
                        category = 'rail';
                        type = el.tags.railway;
                    } else if (el.tags?.waterway) {
                        category = 'water';
                        type = el.tags.waterway;
                    }

                    features.push({
                        id: el.id.toString(),
                        points: points,
                        type: type,
                        category: category,
                        name: el.tags?.name
                    });
                }
            }
        });

        return features;
    }
}
