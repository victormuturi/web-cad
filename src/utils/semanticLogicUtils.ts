import * as THREE from 'three';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';

// Add BVH capabilities to Three.js classes
(THREE.BufferGeometry.prototype as any).computeBoundsTree = computeBoundsTree;
(THREE.BufferGeometry.prototype as any).disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

export interface BoxPrimitive {
    position: THREE.Vector3;
    size: THREE.Vector3;
    id: string;
}

/**
 * Generates a grid of boxes covering the area of the provided floor meshes.
 * Each box is size x size in floor area.
 * Uses BVH acceleration for significantly faster performance on large models.
 */
export function generateFloorGrid(floorMeshes: THREE.Mesh[], gridSpacing: number = 0.4): BoxPrimitive[] {
    if (floorMeshes.length === 0) return [];

    console.time('FloorGridGeneration');

    // 1. Prepare BVH for all floor meshes
    floorMeshes.forEach(mesh => {
        if (!mesh.geometry.boundsTree) {
            mesh.geometry.computeBoundsTree();
        }
    });

    // 2. Compute aggregate bounds
    const aggregateBounds = new THREE.Box3();
    const tempBox = new THREE.Box3();
    floorMeshes.forEach(mesh => {
        mesh.updateWorldMatrix(true, false);
        tempBox.setFromObject(mesh);
        aggregateBounds.union(tempBox);
    });

    if (aggregateBounds.isEmpty()) {
        console.timeEnd('FloorGridGeneration');
        return [];
    }

    const primitives: BoxPrimitive[] = [];
    const min = aggregateBounds.min;
    const max = aggregateBounds.max;

    // Use a Raycaster with BVH first-hit optimization
    const raycaster = new THREE.Raycaster();
    (raycaster as any).firstHitOnly = true;

    const down = new THREE.Vector3(0, -1, 0);
    const halfSpacing = gridSpacing / 2;
    const boxHeight = 0.2;

    // Start ray slightly above the highest floor point
    const originY = max.y + 1.0;

    // Iterate through the bounding box in grid increments
    for (let x = min.x + halfSpacing; x < max.x; x += gridSpacing) {
        for (let z = min.z + halfSpacing; z < max.z; z += gridSpacing) {
            raycaster.set(new THREE.Vector3(x, originY, z), down);

            // Find ALL intersections to capture multiple levels (e.g. Floor and Roof)
            (raycaster as any).firstHitOnly = false;
            const intersections = raycaster.intersectObjects(floorMeshes, false);

            // Track used Y levels to avoid duplicate boxes at the same spot (e.g. top/bottom of a slab)
            const usedY = new Set<string>();

            intersections.forEach(hit => {
                const yLevel = Math.round(hit.point.y * 10) / 10; // 0.1m precision
                const yKey = yLevel.toFixed(1);

                if (!usedY.has(yKey)) {
                    primitives.push({
                        position: new THREE.Vector3(x, hit.point.y + boxHeight / 2, z),
                        size: new THREE.Vector3(gridSpacing * 0.9, boxHeight, gridSpacing * 0.9),
                        id: `floor-box-${x.toFixed(1)}-${z.toFixed(1)}-${yKey}`
                    });
                    usedY.add(yKey);
                }
            });
        }
    }

    console.timeEnd('FloorGridGeneration');
    console.log(`[Optimized] Generated ${primitives.length} floor grid primitives using BVH.`);
    return primitives;
}

/**
 * Generates boxes along the surfaces of wall meshes.
 */
export function generateWallGrid(wallMeshes: THREE.Mesh[], gridSpacing: number = 0.1): BoxPrimitive[] {
    if (wallMeshes.length === 0) return [];
    console.time('WallGridGeneration');

    // 1. Prepare BVH
    wallMeshes.forEach(mesh => {
        if (!mesh.geometry.boundsTree) {
            mesh.geometry.computeBoundsTree();
        }
    });

    const primitives: BoxPrimitive[] = [];
    const boxSize = 0.1;
    const raycaster = new THREE.Raycaster();
    (raycaster as any).firstHitOnly = true;

    // To avoid over-sampling, we can use a spatial hash or just sample per mesh
    wallMeshes.forEach(mesh => {
        mesh.updateWorldMatrix(true, false);
        const bounds = new THREE.Box3().setFromObject(mesh);
        const size = new THREE.Vector3();
        bounds.getSize(size);

        // Determine major axes of the wall (e.g. if it's along X or Z)
        const isAlongX = size.z < size.x;

        // We'll sample the "faces" of the wall box
        if (isAlongX) {
            for (let x = bounds.min.x + gridSpacing / 2; x < bounds.max.x; x += gridSpacing) {
                for (let y = bounds.min.y + gridSpacing / 2; y < bounds.max.y; y += gridSpacing) {
                    // Raycast from both sides to find the surface
                    const origins = [
                        new THREE.Vector3(x, y, bounds.max.z + 0.5),
                        new THREE.Vector3(x, y, bounds.min.z - 0.5)
                    ];
                    const dirs = [new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 0, 1)];

                    origins.forEach((origin, i) => {
                        raycaster.set(origin, dirs[i]);
                        const hits = raycaster.intersectObject(mesh, false);
                        if (hits.length > 0) {
                            const hit = hits[0];
                            primitives.push({
                                position: hit.point.clone().add(hit.face!.normal.clone().multiplyScalar(boxSize / 2)),
                                size: new THREE.Vector3(gridSpacing * 0.9, gridSpacing * 0.9, boxSize),
                                id: `wall-box-${hit.point.x.toFixed(1)}-${hit.point.y.toFixed(1)}-${hit.point.z.toFixed(1)}`
                            });
                        }
                    });
                }
            }
        } else {
            for (let z = bounds.min.z + gridSpacing / 2; z < bounds.max.z; z += gridSpacing) {
                for (let y = bounds.min.y + gridSpacing / 2; y < bounds.max.y; y += gridSpacing) {
                    const origins = [
                        new THREE.Vector3(bounds.max.x + 0.5, y, z),
                        new THREE.Vector3(bounds.min.x - 0.5, y, z)
                    ];
                    const dirs = [new THREE.Vector3(-1, 0, 0), new THREE.Vector3(1, 0, 0)];

                    origins.forEach((origin, i) => {
                        raycaster.set(origin, dirs[i]);
                        const hits = raycaster.intersectObject(mesh, false);
                        if (hits.length > 0) {
                            const hit = hits[0];
                            primitives.push({
                                position: hit.point.clone().add(hit.face!.normal.clone().multiplyScalar(boxSize / 2)),
                                size: new THREE.Vector3(boxSize, gridSpacing * 0.9, gridSpacing * 0.9),
                                id: `wall-box-${hit.point.x.toFixed(1)}-${hit.point.y.toFixed(1)}-${hit.point.z.toFixed(1)}`
                            });
                        }
                    });
                }
            }
        }
    });

    console.timeEnd('WallGridGeneration');
    console.log(`Generated ${primitives.length} wall grid primitives.`);
    return primitives;
}

