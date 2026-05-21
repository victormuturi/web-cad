import * as turf from '@turf/turf';

// Define the shape interface compatible with the application
export interface SiteShape {
    id?: string;
    type: 'square' | 'circle' | 'triangle' | 'polyline' | 'slice' | 'path' | 'void' | 'landscape' | 'flow_line';
    geo?: { lat: number, lng: number, width: number, height: number };
    geoPoints?: { lat: number, lng: number }[];
    holes?: { lat: number, lng: number }[][];
    rotation?: number;
    title?: string;
    program?: string;
    floors?: number;
    color?: string;
    opacity?: number;
    subType?: string; // 'plaza', 'buffer', 'service', 'path', 'access', 'setback', 'field', 'ribbon'
    isSuggestion?: boolean;
    distance?: number;
    normal?: { x: number, y: number }; // Direction for access triangles
    intensity?: number; // For field strength
}

/**
 * Robustly calculates the "Void Space" by subtracting all "solid" shapes from the site boundary.
 */
export function calculateVoidSpace(
    sitePoints: { lat: number, lng: number }[],
    existingShapes: SiteShape[]
): SiteShape[] {
    if (!sitePoints || sitePoints.length < 3) return [];

    const siteCoords = sitePoints.map(p => [p.lng, p.lat]);
    if (siteCoords[0][0] !== siteCoords[siteCoords.length - 1][0]) siteCoords.push(siteCoords[0]);

    let sitePoly: any;
    try {
        sitePoly = turf.polygon([siteCoords]);
    } catch (e) {
        return [];
    }

    const obstaclePolys: any[] = [];
    existingShapes.forEach(s => {
        if (s.type === 'slice' || s.type === 'path' || s.type === 'void' || s.type === 'landscape' || s.isSuggestion) return;
        let poly: any = null;
        try {
            if (s.type === 'square' && s.geo) {
                const { lat, lng, width, height } = s.geo;
                const wDeg = (width / 111320) / Math.cos(lat * Math.PI / 180);
                const hDeg = height / 111320;
                poly = turf.bboxPolygon([lng - wDeg / 2, lat - hDeg / 2, lng + wDeg / 2, lat + hDeg / 2]);
                if (s.rotation) poly = turf.transformRotate(poly, s.rotation);
            } else if (s.type === 'circle' && s.geo) {
                poly = turf.circle([s.geo.lng, s.geo.lat], Math.min(s.geo.width, s.geo.height) / 2 / 1000, { steps: 32, units: 'kilometers' });
            } else if ((s.type === 'triangle' || s.type === 'polyline') && s.geoPoints) {
                const c = s.geoPoints.map(p => [p.lng, p.lat]);
                if (c.length >= 3) {
                    if (c[0][0] !== c[c.length - 1][0]) c.push(c[0]);
                    poly = turf.polygon([c]);
                }
            }
            if (poly) obstaclePolys.push(poly);
        } catch (e) { }
    });

    let currentVoid = sitePoly;
    for (const obstacle of obstaclePolys) {
        try {
            if (!currentVoid) break;
            const diffResult = turf.difference(turf.featureCollection([currentVoid, obstacle]));
            if (diffResult) currentVoid = diffResult;
        } catch (e) { }
    }

    if (!currentVoid) return [];
    const newShapes: SiteShape[] = [];

    const processGeometry = (geom: any) => {
        if (geom.type === 'Polygon') {
            const geoPoints = geom.coordinates[0].map((c: any) => ({ lng: c[0], lat: c[1] }));
            let holes: any = undefined;
            if (geom.coordinates.length > 1) {
                holes = geom.coordinates.slice(1).map((ring: any) => ring.map((c: any) => ({ lng: c[0], lat: c[1] })));
            }
            newShapes.push({ type: 'void', geoPoints, holes, color: '#FFFFFF', opacity: 0.0, title: 'Open Space' });
        } else if (geom.type === 'MultiPolygon') {
            geom.coordinates.forEach((p: any) => {
                const geoPoints = p[0].map((c: any) => ({ lng: c[0], lat: c[1] }));
                let holes: any = undefined;
                if (p.length > 1) {
                    holes = p.slice(1).map((ring: any) => ring.map((c: any) => ({ lng: c[0], lat: c[1] })));
                }
                newShapes.push({ type: 'void', geoPoints, holes, color: '#FFFFFF', opacity: 0.0, title: 'Open Space' });
            });
        }
    };

    processGeometry(currentVoid.geometry);
    return newShapes;
}

/**
 * SEMANTIC POI ENGINE: Mapping facility types to Field Forces
 */
/**
 * FIELD THEORY: MUTUAL PRESSURE ANALYSIS
 * Replaces linear paths with "Pressure Zones" and "Force Blobs".
 * Focuses on immediate boundary context pressing onto the site.
 */
export function analyzePedestrianAttractors(
    _siteCenter: { lat: number, lng: number },
    pois: any[],
    sitePoints: { lat: number, lng: number }[]
): SiteShape[] {
    if (!pois || !sitePoints || sitePoints.length < 3) return [];
    const fields: SiteShape[] = [];

    // Create Turf LineString for Boundary
    const siteCoords = sitePoints.map(p => [p.lng, p.lat]);
    if (siteCoords[0][0] !== siteCoords[siteCoords.length - 1][0]) siteCoords.push(siteCoords[0]);
    const boundaryLine = turf.lineString(siteCoords);

    pois.forEach(poi => {
        const poiPt = turf.point([poi.coords.lng, poi.coords.lat]);

        // 1. Proximity Check (Immediate Context Only - e.g. < 40m from boundary)
        const snap = turf.nearestPointOnLine(boundaryLine, poiPt);
        const distToBoundary = turf.distance(poiPt, snap) * 1000;

        if (distToBoundary < 40) {
            // It's acting on the boundary!
            // Snap to boundary
            let intensity = 0.6;
            let color = '#fbbf24'; // Amber (Generic Pressure)
            let title = poi.name || "External Force";

            // Semantic Classification
            const t = (poi.type || "").toLowerCase();

            if (t.includes('worship') || t.includes('chapel') || t.includes('library') || t.includes('hospital')) {
                // QUIET / REPULSIVE FORCE (Pushing noise away, or creating a void)
                intensity = 0.8;
                color = '#818cf8'; // Indigo Pressure
                title = `Quiet Pressure: ${title}`;
            } else if (t.includes('shop') || t.includes('retail') || t.includes('transit') || t.includes('station')) {
                // ACTIVE / ATTRACTIVE FORCE (Pulling flow in, high compression)
                intensity = 0.9;
                color = '#f472b6'; // Pink Pressure
                title = `Active Pressure: ${title}`;
            }

            // Create a "Pressure Blob" at the boundary interface
            // NOT A LINE. A Zone.
            fields.push({
                type: 'circle',
                subType: 'pressure_zone', // NEW SUBTYPE
                title,
                program: `Boundary Force: ${Math.round(distToBoundary)}m`,
                geo: {
                    lat: snap.geometry.coordinates[1],
                    lng: snap.geometry.coordinates[0],
                    width: 35, // Size represents intensity
                    height: 35
                },
                color,
                opacity: 0.2 + (0.3 * intensity),
                intensity, // Used for pattern density
                isSuggestion: true
            });
        }
    });

    return fields;
}

export function analyzeInterBuildingSpaces(buildings: SiteShape[]): SiteShape[] {
    // RIBBONS ARE REMOVED.
    // Instead, we check for "Tension" between close buildings.
    const suggestions: SiteShape[] = [];
    const solid = buildings.filter(s => (s.type === 'square' || s.type === 'circle' || s.type === 'triangle') && s.geo);

    for (let i = 0; i < solid.length; i++) {
        for (let j = i + 1; j < solid.length; j++) {
            const b1 = solid[i];
            const b2 = solid[j];

            const c1 = turf.point([b1.geo!.lng, b1.geo!.lat]);
            const c2 = turf.point([b2.geo!.lng, b2.geo!.lat]);
            const distM = turf.distance(c1, c2) * 1000;
            const r1 = Math.max(b1.geo!.width, b1.geo!.height) / 2;
            const r2 = Math.max(b2.geo!.width, b2.geo!.height) / 2;
            const gap = distM - (r1 + r2);

            // If buildings are VERY close, create a "Compression Zone" (Hatched Area)
            if (gap > 2 && gap < 20) {
                const mid = turf.midpoint(c1, c2);
                suggestions.push({
                    type: 'circle',
                    subType: 'pressure_zone',
                    title: 'Spatial Compression',
                    geo: {
                        lat: mid.geometry.coordinates[1],
                        lng: mid.geometry.coordinates[0],
                        width: Math.max(10, gap),
                        height: Math.max(10, gap)
                    },
                    color: '#ef4444', // Red tension
                    opacity: 0.5,
                    isSuggestion: true
                });
            }
        }
    }
    return suggestions;
}

export function generateAccessPoints(
    sitePoints: { lat: number, lng: number }[],
    roads: any[],
    buildings: SiteShape[] = []
): SiteShape[] {
    const accessShapes: SiteShape[] = [];
    if (!sitePoints || sitePoints.length < 3 || !roads || roads.length === 0) return [];

    const siteCoords = sitePoints.map(p => [p.lng, p.lat]);
    if (siteCoords[0][0] !== siteCoords[siteCoords.length - 1][0]) siteCoords.push(siteCoords[0]);
    const sitePoly = turf.polygon([siteCoords]);

    let primaryEdgeIndex = -1;

    const findAccess = (roadList: any[], type: 'primary' | 'secondary' | 'gap') => {
        let bestPoint = null;
        let minDist = Infinity;
        let bestName = "Road";
        let bestEdge = -1;
        let bestNormal = { x: 0, y: 0 };

        roadList.forEach(road => {
            let roadGeom = road.geometry;
            if (!roadGeom) {
                const c = road.points.map((p: any) => [p.lng, p.lat]);
                if (c.length < 2) return;
                roadGeom = turf.lineString(c);
            }

            for (let i = 0; i < siteCoords.length - 1; i++) {
                if (type === 'secondary' && i === primaryEdgeIndex) continue;

                const p1 = siteCoords[i];
                const p2 = siteCoords[i + 1];
                const mid = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
                const pt = turf.point(mid);

                // If type is 'gap', ensure this point is NOT right behind a building
                if (type === 'gap' && buildings.length > 0) {
                    const isBlocked = buildings.some(b => {
                        if (!b.geo) return false;
                        const bPt = turf.point([b.geo.lng, b.geo.lat]);
                        return turf.distance(pt, bPt) * 1000 < (Math.max(b.geo.width, b.geo.height) / 1.5);
                    });
                    if (isBlocked) continue;
                }

                const d = turf.pointToLineDistance(pt, roadGeom, { units: 'meters' });

                if (d < minDist) {
                    minDist = d;
                    bestPoint = mid;
                    bestName = road.name || "Road";
                    bestEdge = i;

                    const dx = p2[0] - p1[0];
                    const dy = p2[1] - p1[1];
                    const len = Math.sqrt(dx * dx + dy * dy);
                    bestNormal = { x: -dy / len, y: dx / len };
                }
            }
        });

        if (bestPoint && minDist < 300) {
            if (type === 'primary') primaryEdgeIndex = bestEdge;

            accessShapes.push({
                type: 'triangle',
                subType: 'access',
                title: type === 'primary' ? 'Primary Access' : (type === 'gap' ? 'Secondary Entry' : 'Service Entry'),
                program: `Entry from ${bestName}${type === 'gap' ? ' (Gap)' : ''}`,
                geo: { lat: bestPoint[1], lng: bestPoint[0], width: 16, height: 16 },
                normal: bestNormal,
                color: type === 'primary' ? '#0ea5e9' : (type === 'gap' ? '#38bdf8' : '#94a3b8'),
                opacity: 1.0,
                isSuggestion: true
            });
        }
    };

    const primaryRoads = roads.filter(r => r.category === 'Highway' || r.category === 'Arterial' || r.category === 'Primary' || (r.estimated_capacity > 800));
    findAccess(primaryRoads.length > 0 ? primaryRoads : roads, 'primary');

    const secondaryRoads = roads.filter(r => !primaryRoads.includes(r));
    if (secondaryRoads.length > 0) {
        findAccess(secondaryRoads, 'secondary');
        // Add a "Gap" access point if site is large
        if (turf.area(sitePoly) > 5000) {
            findAccess(secondaryRoads, 'gap');
        }
    }

    return accessShapes;
}

/**
 * Analyzes the "Void" shapes and generates context-aware zones (buffers, plazas)
 * mapped to "Field Pressure" visuals.
 */
export function generateContextAwareZones(
    voidShapes: SiteShape[],
    roads: any[]
): SiteShape[] {
    const zoningShapes: SiteShape[] = [];
    const getMinDist = (pt: number[]) => {
        let minDist = Infinity;
        let nearest = null;
        const ptPoint = turf.point(pt);
        for (const road of roads) {
            if (!road.geometry) {
                const coords = road.points.map((p: any) => [p.lng, p.lat]);
                if (coords.length < 2) continue;
                road.geometry = turf.lineString(coords);
            }
            const dist = turf.pointToLineDistance(ptPoint, road.geometry) * 1000;
            if (dist < minDist) { minDist = dist; nearest = road; }
        }
        return { minDist, nearestRoad: nearest };
    };

    voidShapes.forEach(voidShape => {
        if (!voidShape.geoPoints) return;
        const coords = voidShape.geoPoints.map(p => [p.lng, p.lat]);
        if (coords.length < 3) return;
        if (coords[0][0] !== coords[coords.length - 1][0]) coords.push(coords[0]);

        for (let i = 0; i < coords.length - 1; i++) {
            const mid = [(coords[i][0] + coords[i + 1][0]) / 2, (coords[i][1] + coords[i + 1][1]) / 2];
            const { minDist, nearestRoad } = getMinDist(mid);

            if (nearestRoad && minDist < 30) {
                const isHighway = nearestRoad.category === 'Highway' || nearestRoad.estimated_capacity > 2000;
                const isPrimary = nearestRoad.category === 'Arterial' || nearestRoad.category === 'Primary';

                if (isHighway) {
                    zoningShapes.push({
                        type: 'landscape',
                        subType: 'field', // FIELD THEORY: Buffers are pressure zones
                        title: 'Noise Pressure Field',
                        program: 'Dense acoustic shielding recommended.',
                        geoPoints: [{ lng: coords[i][0], lat: coords[i][1] }, { lng: coords[i + 1][0], lat: coords[i + 1][1] }],
                        color: '#4ade80',
                        opacity: 0.6,
                        intensity: 0.8,
                        isSuggestion: true
                    });
                } else if (isPrimary || minDist < 10) {
                    zoningShapes.push({
                        type: 'square',
                        subType: 'plaza',
                        title: 'Suggested Context Node',
                        program: 'Active frontage & social field.',
                        geo: { lat: mid[1], lng: mid[0], width: 25, height: 25 },
                        rotation: Math.atan2(coords[i + 1][1] - coords[i][1], coords[i + 1][0] - coords[i][0]) * 180 / Math.PI,
                        color: '#f59e0b',
                        opacity: 0.4,
                        isSuggestion: true
                    });
                }
            }
        }
    });

    return zoningShapes;
}

export function analyzeBoundarySetbacks(
    sitePoints: { lat: number, lng: number }[],
    buildings: SiteShape[]
): SiteShape[] {
    const setbackShapes: SiteShape[] = [];
    if (!sitePoints || sitePoints.length < 3) return [];

    const siteCoords = sitePoints.map(p => [p.lng, p.lat]);
    if (siteCoords[0][0] !== siteCoords[siteCoords.length - 1][0]) siteCoords.push(siteCoords[0]);
    const siteBoundary = turf.lineString(siteCoords);

    const solid = buildings.filter(s => (s.type === 'square' || s.type === 'circle' || s.type === 'triangle') && s.geo);

    solid.forEach(b => {
        const bPt = turf.point([b.geo!.lng, b.geo!.lat]);
        const snap = turf.nearestPointOnLine(siteBoundary, bPt);
        const distM = turf.distance(bPt, snap) * 1000;
        const radius = Math.max(b.geo!.width, b.geo!.height) / 2;
        const actualSetback = Math.max(0, distM - radius);

        if (actualSetback < 12) {
            // Represent as a FIELD / PRESSURE map
            setbackShapes.push({
                type: 'landscape',
                subType: 'field',
                title: actualSetback < 4 ? 'Setback Pressure (Critical)' : 'Setback Pressure',
                program: `Distance: ${actualSetback.toFixed(1)}m`,
                intensity: 1.0 - (actualSetback / 12),
                color: actualSetback < 4 ? '#ef4444' : '#3b82f6',
                opacity: 0.6,
                isSuggestion: true,
                geoPoints: [
                    { lat: b.geo!.lat, lng: b.geo!.lng },
                    { lat: snap.geometry.coordinates[1], lng: snap.geometry.coordinates[0] }
                ]
            });
        }
    });

    return setbackShapes;
}

/**
 * Generates a "Flow Field" of vector lines.
 * Uses a grid of particles and traces their path through a force field.
 * Forces: 
 *  - Attractors: Access Points, Plazas
 *  - Repulsors: Noise buffers, Boundaries (inward pressure)
 */
export function generateFlowField(
    sitePoints: { lat: number, lng: number }[],
    sources: { lat: number, lng: number, strength: number }[],
    options: {
        density: number; // grid spacing or number of bundles
        segmentLength: number; // length of flow line in meters
        curvature: number; // 0=straight, 1=very curvy (steps)
        color: string;
    },
    context?: { footprints?: any[] }
): SiteShape[] {
    if (!sitePoints || sitePoints.length < 3) return [];

    const flowShapes: SiteShape[] = [];
    const { density, segmentLength, curvature, color } = options;

    const siteCoords = sitePoints.map(p => [p.lng, p.lat]);
    if (siteCoords[0][0] !== siteCoords[siteCoords.length - 1][0]) siteCoords.push(siteCoords[0]);
    const sitePoly = turf.polygon([siteCoords]);
    const bbox = turf.bbox(sitePoly);
    const [minLng, minLat, maxLng, maxLat] = bbox;

    // Convert meters to degrees approx
    const midLat = (minLat + maxLat) / 2;
    const mPerDegLat = 111320;
    const mPerDegLng = 111320 * Math.cos(midLat * Math.PI / 180);

    // Prepare Building Repulsors
    const buildingPolys = (context?.footprints || []).map(f => {
        const coords = f.points.map((p: any) => [p.lng, p.lat]);
        if (coords[0][0] !== coords[coords.length - 1][0]) coords.push(coords[0]);
        return turf.polygon([coords]);
    });

    // Determine Emitters
    let emitters: { lat: number, lng: number, strength: number }[] = [];
    if (sources && sources.length > 0) {
        emitters = sources;
    } else {
        // Fallback to grid if no sources
        const stepLng = density / mPerDegLng;
        const stepLat = density / mPerDegLat;
        for (let lng = minLng; lng <= maxLng; lng += stepLng) {
            for (let lat = minLat; lat <= maxLat; lat += stepLat) {
                if (turf.booleanPointInPolygon(turf.point([lng, lat]), sitePoly)) {
                    emitters.push({ lat, lng, strength: 0.5 });
                }
            }
        }
    }

    const siteCenter = turf.center(sitePoly).geometry.coordinates;

    // 2. Compute Vectors & Trace
    emitters.forEach((emitter, eIdx) => {
        // Bundling: Spawn multiple lines per emitter
        const bundleSize = sources.length > 0 ? 8 : 1;

        for (let b = 0; b < bundleSize; b++) {
            const start = {
                lat: emitter.lat + (Math.random() - 0.5) * (0.0001),
                lng: emitter.lng + (Math.random() - 0.5) * (0.0001)
            };
            const path: { lat: number, lng: number }[] = [start];
            let curr = { ...start };

            const steps = curvature > 0.5 ? 12 : 6;
            const stepLenM = (segmentLength / steps) * (0.8 + Math.random() * 0.4);

            for (let i = 0; i < steps; i++) {
                let vx = 0;
                let vy = 0;

                // -- INWARD PULL (Toward Site Center) --
                const dxCenter = (siteCenter[0] - curr.lng) * mPerDegLng;
                const dyCenter = (siteCenter[1] - curr.lat) * mPerDegLat;
                const distCenter = Math.sqrt(dxCenter * dxCenter + dyCenter * dyCenter);
                if (distCenter > 1) {
                    vx += (dxCenter / distCenter) * 1.5;
                    vy += (dyCenter / distCenter) * 1.5;
                }

                // -- BUILDING REPULSION --
                buildingPolys.forEach(bp => {
                    const cp = turf.point([curr.lng, curr.lat]);
                    const distB = turf.pointToLineDistance(cp, turf.polygonToLine(bp) as any, { units: 'meters' });

                    if (distB < 15) {
                        // Strong push away from building
                        const bCenter = turf.center(bp).geometry.coordinates;
                        const rDX = (curr.lng - bCenter[0]) * mPerDegLng;
                        const rDY = (curr.lat - bCenter[1]) * mPerDegLat;
                        const rDist = Math.sqrt(rDX * rDX + rDY * rDY);
                        const force = (20 / (distB + 2));
                        vx += (rDX / rDist) * force;
                        vy += (rDY / rDist) * force;
                    }
                });

                // -- TURBULENCE / FLOW COHERENCE --
                vx += (Math.sin(eIdx + i * 0.5) * 0.2);
                vy += (Math.cos(eIdx + i * 0.5) * 0.2);

                // Normalize
                const vLen = Math.sqrt(vx * vx + vy * vy);
                if (vLen > 0.001) {
                    vx /= vLen;
                    vy /= vLen;
                }

                // Move
                const dLng = (vx * stepLenM) / mPerDegLng;
                const dLat = (vy * stepLenM) / mPerDegLat;
                const next = { lat: curr.lat + dLat, lng: curr.lng + dLng };

                // Stay within site or slightly outside if it came from boundary
                if (i > 0 && !turf.booleanPointInPolygon(turf.point([next.lng, next.lat]), sitePoly)) {
                    break;
                }

                path.push(next);
                curr = next;
            }

            if (path.length > 1) {
                flowShapes.push({
                    type: 'flow_line',
                    subType: 'path',
                    geoPoints: path,
                    color: color,
                    opacity: 0.4 + Math.random() * 0.3,
                    isSuggestion: true,
                    title: 'Flow Vector'
                });
            }
        }
    });

    return flowShapes;
}
