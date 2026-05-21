
import type { RoadFeature } from '../store/analysisStore';

export interface RoadBlock {
    id: string;
    name: string;
    points: { lat: number, lng: number }[];
    color: string;
}

export class RoadAnalysisEngine {
    /**
     * Segments a road into blocks based on intersections with other major roads.
     */
    static segmentRoadByIntersections(roadName: string, allRoads: RoadFeature[], hotspots: any[] = []): RoadBlock[] {
        if (!roadName) return [];
        const normName = roadName.toLowerCase().replace(/ (st|street|ave|avenue|rd|road|dr|drive|pl|place)$/, '').trim();
        
        // 1. Get all segments belonging to this road (normalized match)
        const targetSegments = allRoads.filter(r => {
            if (!r.name) return false;
            const rNorm = r.name.toLowerCase().replace(/ (st|street|ave|avenue|rd|road|dr|drive|pl|place)$/, '').trim();
            return rNorm === normName || r.name.toLowerCase() === roadName.toLowerCase();
        });

        if (targetSegments.length === 0) {
            console.warn(`[RoadAnalysisEngine] No segments found for road: ${roadName} (normalized: ${normName})`);
            return [];
        }

        // 2. Stitch them together
        const stitchedPath = this.stitchRoads(targetSegments);

        // 3. Find topological intersections leveraging backend hotspots
        const splitIndices: number[] = [0];
        let lastSplitIdx = 0;

        if (hotspots && hotspots.length > 0) {
            stitchedPath.forEach((p, idx) => {
                if (idx === 0 || idx === stitchedPath.length - 1) return;

                // Match with an intersection node (tol ~15m)
                const isNearHotspot = hotspots.some(h =>
                    Math.abs(h.lat - p.lat) < 0.00015 && Math.abs(h.lng - p.lng) < 0.00015
                );

                if (isNearHotspot && (idx - lastSplitIdx > 2)) {
                    splitIndices.push(idx);
                    lastSplitIdx = idx;
                }
            });
        } else {
            // Fallback purely geometric method if no hotspots loaded
            const roadNamesByPoint: Record<string, Set<string>> = {};
            allRoads.forEach(road => {
                if (!road.name) return;
                road.points.forEach(p => {
                    const key = `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
                    if (!roadNamesByPoint[key]) roadNamesByPoint[key] = new Set();
                    roadNamesByPoint[key].add(road.name!);
                });
            });

            stitchedPath.forEach((p, idx) => {
                if (idx === 0 || idx === stitchedPath.length - 1) return;
                const key = `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
                const names = roadNamesByPoint[key];
                if (names && names.size > 1 && Array.from(names).some(n => n.toLowerCase() !== roadName.toLowerCase())) {
                    if (idx - lastSplitIdx > 2) {
                        splitIndices.push(idx);
                        lastSplitIdx = idx;
                    }
                }
            });
        }

        // 4. Ensure at least one block is created if we have a path
        if (splitIndices.length === 1 && stitchedPath.length > 1) {
            splitIndices.push(stitchedPath.length - 1);
        } else if (splitIndices[splitIndices.length - 1] !== stitchedPath.length - 1) {
            splitIndices.push(stitchedPath.length - 1);
        }

        // 5. Create blocks from split indices
        const blocks: RoadBlock[] = [];
        const colors = ['#FF3B30', '#FF9500', '#FFCC00', '#4CD964', '#5AC8FA', '#007AFF', '#5856D6', '#AF52DE'];

        for (let i = 0; i < splitIndices.length - 1; i++) {
            const start = splitIndices[i];
            const end = splitIndices[i + 1];
            if (start === end) continue;

            const blockPoints = stitchedPath.slice(start, end + 1);
            if (blockPoints.length < 2) continue;

            blocks.push({
                id: `${roadName}_block_${i}`,
                name: `${roadName} Block ${i + 1}`,
                points: blockPoints,
                color: colors[i % colors.length]
            });
        }

        return blocks;
    }

    private static stitchRoads(allSegments: RoadFeature[]): { lat: number, lng: number }[] {
        if (allSegments.length === 0) return [];
        if (allSegments.length === 1) return allSegments[0].points;

        let stitchedPath = [...allSegments[0].points];
        const usedIds = new Set([allSegments[0].id]);

        let expanded = true;
        while (expanded) {
            let foundMatch = false;

            for (const road of allSegments) {
                if (usedIds.has(road.id)) continue;

                const head = stitchedPath[0];
                const tail = stitchedPath[stitchedPath.length - 1];

                const rHead = road.points[0];
                const rTail = road.points[road.points.length - 1];

                // Increased tolerance for matching points (0.00005 ≈ 5 meters)
                const isMatch = (p1: any, p2: any) =>
                    Math.abs(p1.lat - p2.lat) < 0.00005 && Math.abs(p1.lng - p2.lng) < 0.00005;

                if (isMatch(tail, rHead)) {
                    stitchedPath = [...stitchedPath, ...road.points.slice(1)];
                    usedIds.add(road.id);
                    foundMatch = true;
                    break;
                } else if (isMatch(tail, rTail)) {
                    stitchedPath = [...stitchedPath, ...[...road.points].reverse().slice(1)];
                    usedIds.add(road.id);
                    foundMatch = true;
                    break;
                } else if (isMatch(head, rTail)) {
                    stitchedPath = [...road.points.slice(0, -1), ...stitchedPath];
                    usedIds.add(road.id);
                    foundMatch = true;
                    break;
                } else if (isMatch(head, rHead)) {
                    stitchedPath = [...[...road.points].reverse().slice(0, -1), ...stitchedPath];
                    usedIds.add(road.id);
                    foundMatch = true;
                    break;
                }
            }
            if (!foundMatch) break;
        }

        return stitchedPath;
    }
}
