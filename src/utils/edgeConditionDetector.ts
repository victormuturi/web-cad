import type { SiteProfile, EdgeCondition } from './urbanReasoningEngine';
import { calculateBearing } from './math';

export function detectEdgeConditions(site: SiteProfile, context: any): EdgeCondition[] {
    const edges: EdgeCondition[] = [];
    const points = site.points;
    const roads = context?.roads || [];
    // context might specifically have neighbors later

    for (let i = 0; i < points.length; i++) {
        const p1 = points[i];
        const p2 = points[(i + 1) % points.length];

        // Length
        const dx = (p1.lng - p2.lng) * 111000;
        const dy = (p1.lat - p2.lat) * 111000;
        const length = Math.sqrt(dx * dx + dy * dy);

        // Orientation
        const bearing = calculateBearing(p1, p2);

        // Classify
        // Heuristic: Check distance of midpoint to nearest road
        const midLat = (p1.lat + p2.lat) / 2;
        const midLng = (p1.lng + p2.lng) / 2;

        let type: EdgeCondition['type'] = 'party_wall'; // Default assumption
        let requirements: string[] = [];

        // Check roads
        // Rough check: is midpoint close to any road node?
        // Real implementation would use point-to-line distance
        let minRoadDist = Infinity;
        let roadCapacity = 0;

        for (const r of roads) {
            // Simplified: check distance to road nodes (not accurate but sufficient for skeleton)
            // Ideally we check distance to the road definition geometry
            if (r.points) {
                for (const rp of r.points) {
                    const rdx = (rp.lng - midLng) * 111000;
                    const rdy = (rp.lat - midLat) * 111000;
                    const d = Math.sqrt(rdx * rdx + rdy * rdy);
                    if (d < minRoadDist) {
                        minRoadDist = d;
                        roadCapacity = r.capacity || 0;
                    }
                }
            }
        }

        if (minRoadDist < 15) { // Within 15m of a road definition
            if (roadCapacity > 1000) {
                type = 'primary_street';
                requirements.push("street_wall", "active_frontage");
            } else {
                type = 'secondary_street';
                requirements.push("setback_3m");
            }
        } else {
            // Check for park? (Need park data, skipping for now)
            // Default to party wall or service
        }

        edges.push({
            type,
            length,
            orientation: bearing,
            requirements
        });
    }

    return edges;
}
