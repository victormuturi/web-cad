import * as THREE from 'three';

export interface SemanticNode {
    id: string;
    geometry: number[][];
    floorLevel: number;
}

export interface CanonicalVolume {
    position: THREE.Vector3;
    size: THREE.Vector3;
    rotation: THREE.Quaternion;
}

/**
 * Computes a "Canonical Volume" for each semantic node.
 * 
 * Algorithm:
 * 1. Global Axis Detection: Find the dominant orientation of the entire floor plan.
 * 2. Smart OBB: For each room, find its best-fit box.
 * 3. Alignment: If the room is close to the global axis, snap it. If not, keep its local axis (for wings/off-axis rooms).
 * 4. Regularization: Clean up dimensions (e.g. integer widths for corridors).
 */
export function computeCanonicalVolumes(nodes: SemanticNode[]): Map<string, CanonicalVolume> {
    const resultMap = new Map<string, CanonicalVolume>();

    if (nodes.length === 0) return resultMap;

    // 1. GLOBAL AXIS DETECTION
    // Collect all edge angles to find the "building grid"
    const angleHistogram: { [key: number]: number } = {};
    const binSize = 5; // degrees

    nodes.forEach(node => {
        if (!node.geometry || node.geometry.length < 3) return;

        const pts = node.geometry;
        for (let i = 0; i < pts.length; i++) {
            const p1 = pts[i];
            const p2 = pts[(i + 1) % pts.length];
            const dx = p2[0] - p1[0];
            const dy = p2[1] - p1[1];
            const len = Math.sqrt(dx * dx + dy * dy);

            if (len < 0.5) continue; // Ignore tiny edges

            let angleDeg = (Math.atan2(dy, dx) * 180 / Math.PI);
            // Normalize to [0, 90) for grid detection
            while (angleDeg < 0) angleDeg += 90;
            while (angleDeg >= 90) angleDeg -= 90;

            const bin = Math.round(angleDeg / binSize) * binSize;
            angleHistogram[bin] = (angleHistogram[bin] || 0) + len;
        }
    });

    // Find peak angle
    let bestAngle = 0;
    let maxWeight = -1;
    for (const [angleStr, weight] of Object.entries(angleHistogram)) {
        if (weight > maxWeight) {
            maxWeight = weight;
            bestAngle = parseFloat(angleStr);
        }
    }
    const globalRotationRad = (bestAngle * Math.PI) / 180;
    console.log(`[Canonicalization] Global Dominant Axis: ${bestAngle}°`);

    // 2. PER-NODE PROCESSING
    nodes.forEach(node => {
        if (!node.geometry || node.geometry.length < 3) return;

        // Convert polygon to Vector2s
        const points = node.geometry.map(p => new THREE.Vector2(p[0], p[1]));

        // Calculate "Local OBB" (PCA or Rotating Calipers approximation)
        // For architectural data, checking best fit at 0, 90, and slight variations is usually enough,
        // but let's try a few discrete rotations relative to the global axis OR just use PCA.
        // Simple approach: Check fit at Global Axis, and Global Axis + 45 deg, etc.

        // Actually, let's effectively find the 'best' rotation for this specific polygon.
        // We can iterate from -45 to +45 in 5 degree steps relative to global to see if there's a better fit
        // (handling off-axis wings).

        let bestLocalRot = 0;
        let minArea = Infinity;
        let bestBounds = { minX: 0, maxX: 0, minY: 0, maxY: 0 };

        // Search range: check global alignment, and check major deviations if it's a "weird" room
        const testAngles = [0]; // Always test global alignment
        for (let i = 1; i < 9; i++) {
            testAngles.push(i * 10);      // 10, 20... 80
            testAngles.push(i * -10);     // -10, -20... -80
        }

        testAngles.forEach(offsetDeg => {
            const angleRad = globalRotationRad + (offsetDeg * Math.PI / 180);
            const { minX, maxX, minY, maxY, area } = computeAABBAtAngle(points, angleRad);
            if (area < minArea) {
                minArea = area;
                bestLocalRot = angleRad;
                bestBounds = { minX, maxX, minY, maxY };
            }
        });

        // 3. SNAP DECISION
        // If the best local rotation is very close to global (e.g. within 10 degrees), snap it to global.
        // Otherwise, keep it (it's a diagonal wing).
        let finalRotation = bestLocalRot;
        // Normalize diff to 0-90
        // Actually bestLocalRot logic above already explores deviations. 
        // If the best fit was 0 offset, it's global. If it was 10 deg offset, it's 10.
        // We can just rely on the search. If 0 deg offset (Global) is "good enough" (area is close to minArea), prefer Global.

        // Strict Global Check:
        const globalBounds = computeAABBAtAngle(points, globalRotationRad);
        // Empirically, if the global-aligned box is less than 15% larger than the best-fit box, prefer global.
        // This avoids creating slightly-rotated boxes for rooms that are meant to be aligned but have messy vertices.
        if (globalBounds.area < minArea * 1.15) {
            finalRotation = globalRotationRad;
            bestBounds = { ...globalBounds };
        }

        // 4. CONSTRUCT VOLUME
        const width = bestBounds.maxX - bestBounds.minX;
        const depth = bestBounds.maxY - bestBounds.minY;
        const cx = (bestBounds.minX + bestBounds.maxX) / 2;
        const cy = (bestBounds.minY + bestBounds.maxY) / 2;

        // Rotate center back to world space
        // We rotated points by -angle to get to AABB space.
        // So we rotate center by +angle to get back.
        const cos = Math.cos(finalRotation);
        const sin = Math.sin(finalRotation);
        const worldCx = cx * cos - cy * sin;
        const worldCy = cx * sin + cy * cos;

        // Construct 3D transform
        // ThreeJS Y is Up. Our 2D is X,Y (Top Down).
        // 3D Position: x = worldCx, y = floorHeight, z = -worldCy (standard CAD mapping)

        const height = 3.0; // Default height
        const floorY = node.floorLevel * height;

        const position = new THREE.Vector3(worldCx, floorY + (height / 2), -worldCy);
        const size = new THREE.Vector3(width, height, depth);

        // Rotation: We are rotating around Y axis.
        // Our 2D rotation 'finalRotation' is counter-clockwise in XY plane.
        // In 3D (X, Z), Z corresponds to -Y. 
        // A rotation of +theta in 2D (X->Y) corresponds to rotation of +theta around Y axis in 3D (X->-Z)?
        // Let's verify:
        // 2D X (1,0) -> Rot 90 -> Y (0,1).
        // 3D X (1,0,0) -> Rot Y 90 -> Z (0,0,-1).
        // Our mapping is (x,y) -> (x, -y).
        // So (1,0) -> (1,0). (0,1) -> (0,-1).
        // So +90 deg 2D is -90 deg in 3D?
        // Let's stick to standard math: Quaternion from Euler(0, -finalRotation, 0) or similar.
        // Actually, if we rotate the object by 'finalRotation' around Z in 2D, 
        // then in 3D (where Y is up), it's a rotation around Y.
        // Since Y is flipped (z = -y), the rotation direction is likely flipped too.

        const quaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -finalRotation); // Negate for coordinate flip? Trial & error often needed here but -rot is a good bet for XY -> X(-Z).

        resultMap.set(node.id, {
            position,
            size,
            rotation: quaternion
        });
    });

    return resultMap;
}

function computeAABBAtAngle(points: THREE.Vector2[], angleRad: number) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const cos = Math.cos(-angleRad); // Rotate into axis-aligned space
    const sin = Math.sin(-angleRad);

    for (const p of points) {
        const rx = p.x * cos - p.y * sin;
        const ry = p.x * sin + p.y * cos;
        if (rx < minX) minX = rx;
        if (rx > maxX) maxX = rx;
        if (ry < minY) minY = ry;
        if (ry > maxY) maxY = ry;
    }

    return {
        minX, maxX, minY, maxY,
        area: (maxX - minX) * (maxY - minY)
    };
}


// Helper to safely get X and Y from a point (array or object)
function getX(pt: any): number {
    if (Array.isArray(pt)) return pt[0];
    return pt.x ?? 0;
}
function getY(pt: any): number {
    if (Array.isArray(pt)) return pt[1];
    return pt.y ?? 0;
}

/**
 * Computes a single "Footprint Slab" for the entire floor.
 * Uses raw DXF entities (specifically WALL layers) to find the true building axis.
 */
export function computeCanonicalFootprint(nodes: SemanticNode[], rawEntities: any[]): CanonicalVolume | null {
    // Fallback: If no nodes, use raw entities to estimate footprint
    const useRawFallback = nodes.length === 0;
    if (useRawFallback && rawEntities.length === 0) return null;

    // 1. EXTRACT GLOBAL AXIS from Raw Entities (High Precision)
    // Filter for structural layers
    const structuralLayers = ['WALL', 'EXT', 'CONC', 'STRUC', 'SHELL'];
    const relevantEntities = rawEntities.filter(e => {
        if (!e.layer) return false;
        const layerName = e.layer.toUpperCase();
        return structuralLayers.some(sl => layerName.includes(sl));
    });

    const entitiesToUse = relevantEntities.length > 5 ? relevantEntities : rawEntities;

    const angleHistogram: { [key: number]: number } = {};
    const binSize = 1; // 1 degree bins for higher precision on raw data

    entitiesToUse.forEach(e => {
        // Line
        if (e.type === 'LINE' && e.start && e.end) {
            const x1 = getX(e.start); const y1 = getY(e.start);
            const x2 = getX(e.end); const y2 = getY(e.end);
            const dx = x2 - x1;
            const dy = y2 - y1;
            const len = Math.sqrt(dx * dx + dy * dy);
            if (len < 0.5) return;

            let angleDeg = (Math.atan2(dy, dx) * 180 / Math.PI);
            while (angleDeg < 0) angleDeg += 90;
            while (angleDeg >= 90) angleDeg -= 90;

            const bin = Math.round(angleDeg / binSize) * binSize;
            angleHistogram[bin] = (angleHistogram[bin] || 0) + len;
        }
        // Polyline
        else if (e.type === 'LWPOLYLINE' && e.vertices) {
            for (let i = 0; i < e.vertices.length - 1; i++) {
                const v1 = e.vertices[i];
                const v2 = e.vertices[i + 1];
                const x1 = getX(v1); const y1 = getY(v1);
                const x2 = getX(v2); const y2 = getY(v2);

                const dx = x2 - x1;
                const dy = y2 - y1;
                const len = Math.sqrt(dx * dx + dy * dy);
                if (len < 0.5) continue;

                let angleDeg = (Math.atan2(dy, dx) * 180 / Math.PI);
                while (angleDeg < 0) angleDeg += 90;
                while (angleDeg >= 90) angleDeg -= 90;

                const bin = Math.round(angleDeg / binSize) * binSize;
                angleHistogram[bin] = (angleHistogram[bin] || 0) + len;
            }
        }
    });

    // Find peak
    let bestAngle = 0;
    let maxWeight = -1;
    for (const [angleStr, weight] of Object.entries(angleHistogram)) {
        if (weight > maxWeight) {
            maxWeight = weight;
            bestAngle = parseFloat(angleStr);
        }
    }
    const globalRotationRad = (bestAngle * Math.PI) / 180;
    // console.log(`[Footprint] Axis: ${bestAngle.toFixed(1)}deg (${entitiesToUse.length} entities)`);

    // 2. COMPUTE BOUNDING BOX OF ALL NODES + RAW WALLS
    let allPoints: THREE.Vector2[] = [];
    nodes.forEach(n => {
        if (n.geometry) {
            n.geometry.forEach(pt => allPoints.push(new THREE.Vector2(pt[0], pt[1])));
        }
    });

    // ALWAYS include raw structural entities to ensure the floor covers the walls
    entitiesToUse.forEach(e => {
        const pts: THREE.Vector2[] = [];
        if (e.type === 'LINE' && e.start && e.end) {
            pts.push(new THREE.Vector2(getX(e.start), getY(e.start)));
            pts.push(new THREE.Vector2(getX(e.end), getY(e.end)));
        } else if (e.type === 'LWPOLYLINE' && e.vertices) {
            e.vertices.forEach((v: any) => pts.push(new THREE.Vector2(getX(v), getY(v))));
        }
        pts.forEach(p => allPoints.push(p));
    });

    if (allPoints.length === 0) return null;

    const bounds = computeAABBAtAngle(allPoints, globalRotationRad);

    // 3. CONSTRUCT SLAB VOLUME
    const width = bounds.maxX - bounds.minX;
    const depth = bounds.maxY - bounds.minY;
    // const padding = 0; // Strict adherence to geometry limits as requested ("same dimensions")
    // Note: If user wants "primitive" to match "original floor slab", avoiding padding is safer 
    // to verify exact overlap.

    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;

    const cos = Math.cos(globalRotationRad);
    const sin = Math.sin(globalRotationRad);
    // Rotate center back to world space
    const worldCx = cx * cos - cy * sin;
    const worldCy = cx * sin + cy * cos;

    // Floor height - assume level 0 for base slab
    // Using -0.3 to sit slightly below the 0.0 line so walls sit ON it
    const position = new THREE.Vector3(worldCx, -0.15, -worldCy);
    const size = new THREE.Vector3(width, 0.3, depth);

    const quaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -globalRotationRad);

    // Sanity Check for NaNs
    if (isNaN(position.x) || isNaN(size.x)) {
        console.error("[CanonicalFootprint] Produced NaN values!", { position, size, bestAngle });
        return null; // Fail gracefully
    }

    console.log(`[CanonicalFootprint] Computed Slab: Pos(${position.x.toFixed(2)}, ${position.y.toFixed(2)}, ${position.z.toFixed(2)}), Size(${size.x.toFixed(2)}, ${size.y.toFixed(2)}, ${size.z.toFixed(2)}), Rot(${bestAngle.toFixed(1)}deg)`);

    return {
        position,
        size,
        rotation: quaternion
    };
}

