import type { SiteProfile, SiteGeometryAnalysis } from './urbanReasoningEngine';


export function analyzeSiteGeometry(site: SiteProfile): SiteGeometryAnalysis {
    const points = site.points;
    const area = site.area;

    // 1. Calculate Perimeter
    let perimeter = 0;
    for (let i = 0; i < points.length; i++) {
        const p1 = points[i];
        const p2 = points[(i + 1) % points.length];
        const dx = (p1.lng - p2.lng) * 111000; // rough meters approximation
        const dy = (p1.lat - p2.lat) * 111000;
        perimeter += Math.sqrt(dx * dx + dy * dy);
    }

    // 2. Compactness (P²/A) - Circle is ~12.6 (4π)
    // Square is 16. Rectangles are higher.
    const compactness = (perimeter * perimeter) / area;

    // 3. Orientation & Aspect Ratio (Simplified OBB)
    // We'll test a few angles to find the tightest bounding box
    let minWidth = Infinity;
    let minDepth = Infinity;
    let bestAngle = 0;
    let bestAspectRatio = 1;

    // Test every 10 degrees
    for (let ang = 0; ang < 180; ang += 10) {
        const rad = (ang * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);

        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;

        for (const p of points) {
            // Project relative to center
            const x = (p.lng - site.center.lng) * 111000;
            const y = (p.lat - site.center.lat) * 111000;

            // Rotate
            const rx = x * cos - y * sin;
            const ry = x * sin + y * cos;

            minX = Math.min(minX, rx);
            maxX = Math.max(maxX, rx);
            minY = Math.min(minY, ry);
            maxY = Math.max(maxY, ry);
        }

        const width = maxX - minX;
        const depth = maxY - minY;
        // const currentArea = width * depth; // Bounding box area

        // We want the box that "fits" best -> usually smallest area, 
        // but here we just want dimensions for aspect ratio.
        // Let's assume the "orientation" is the angle that minimizes bounding box area.
        if (width * depth < minWidth * minDepth) {
            minWidth = width;
            minDepth = depth;
            bestAngle = ang;
            bestAspectRatio = Math.max(width, depth) / Math.min(width, depth);
        }
    }

    // 4. Determine Output Bias
    let recommended_bias: SiteGeometryAnalysis['recommended_bias'] = 'tower';

    if (bestAspectRatio > 3.0) {
        recommended_bias = 'slab'; // Long narrow site
    } else if (bestAspectRatio < 1.5 && area > 2000) {
        recommended_bias = 'courtyard'; // Square-ish and large enough
    } else if (area < 1000) {
        recommended_bias = 'tower'; // Small site
    } else if (area > 8000) {
        recommended_bias = 'cluster'; // Huge site
    }

    return {
        area,
        aspect_ratio: parseFloat(bestAspectRatio.toFixed(2)),
        compactness: parseFloat(compactness.toFixed(2)),
        orientation: bestAngle,
        recommended_bias
    };
}

/**
 * Finds roads that are geographically closest to the site boundary.
 * Uses a point-to-segment distance threshold.
 */
export function findClosestRoads(
    site: { points: { x: number, y: number }[] },
    roads: { id: string, points: { x: number, y: number }[] }[],
    thresholdMeters: number = 30
): { road: any, distance: number, closestPointOnRoad: { x: number, y: number }, accessPointOnSite: { x: number, y: number } }[] {

    // Very naive implementation for prototype:
    // Check distance from site centroid to road segments (simpler than poly-to-poly for now)
    // For better accuracy, we should check site *edge* to road segment.

    // Let's do Site Points -> Road Segments

    const results: any[] = [];

    roads.forEach(road => {
        let minDist = Infinity;
        let bestRoadPoint = { x: 0, y: 0 };
        let bestSitePoint = { x: 0, y: 0 };

        // For every segment in the road
        for (let i = 0; i < road.points.length - 1; i++) {
            const p1 = road.points[i];
            const p2 = road.points[i + 1];

            // For every point in the site
            site.points.forEach(sp => {
                const { distance, closest } = distPointToSegment(sp, p1, p2);
                if (distance < minDist) {
                    minDist = distance;
                    bestRoadPoint = closest;
                    bestSitePoint = sp;
                }
            });
        }

        if (minDist <= thresholdMeters) {
            results.push({
                road,
                distance: minDist,
                closestPointOnRoad: bestRoadPoint,
                accessPointOnSite: bestSitePoint
            });
        }
    });

    return results.sort((a, b) => a.distance - b.distance);
}

/**
 * Calculates the "Access Grain" vector.
 * This vector represents the flow entering the site from the main access road.
 * Returns: { angle: degrees, origin: Point (on site edge) }
 */
export function calculateAccessGrain(
    siteCenter: { x: number, y: number },
    accessInfo: { closestPointOnRoad: { x: number, y: number }, accessPointOnSite: { x: number, y: number } }
): { angle: number, origin: { x: number, y: number } } {

    // Vector from Access Point (Site Edge) -> Site Center
    // This represents "Moving into the site"
    const dx = siteCenter.x - accessInfo.accessPointOnSite.x;
    const dy = siteCenter.y - accessInfo.accessPointOnSite.y;

    // Calculate angle in degrees
    let angle = Math.atan2(dy, dx) * (180 / Math.PI);

    return {
        angle,
        origin: accessInfo.accessPointOnSite
    };
}

// Helpers
function distPointToSegment(p: { x: number, y: number }, v: { x: number, y: number }, w: { x: number, y: number }) {
    const l2 = distSq(v, w);
    if (l2 === 0) return { distance: Math.sqrt(distSq(p, v)), closest: v };
    let t = ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / l2;
    t = Math.max(0, Math.min(1, t));
    const closest = { x: v.x + t * (w.x - v.x), y: v.y + t * (w.y - v.y) };
    return { distance: Math.sqrt(distSq(p, closest)), closest };
}

function distSq(p1: { x: number, y: number }, p2: { x: number, y: number }) {
    return (p1.x - p2.x) * (p1.x - p2.x) + (p1.y - p2.y) * (p1.y - p2.y);
}
