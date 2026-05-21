import * as THREE from 'three';


export type SemanticCategory = 'Wall' | 'Floor' | 'Roof' | 'Window' | 'Furniture' | 'Other';

interface MeshDescriptor {
    mesh: THREE.Mesh;
    worldMatrix: THREE.Matrix4;
    geometry: THREE.BufferGeometry; // Normalized world-space geometry

    // Geometric Properties
    centroid: THREE.Vector3;
    volume: number;
    surfaceArea: number;

    // PCA Directed Bounding Box
    obb: {
        center: THREE.Vector3;
        axes: [THREE.Vector3, THREE.Vector3, THREE.Vector3]; // Normalized Principal Axes
        extents: [number, number, number]; // Half-widths along axes
    };

    // Derived Dimensions
    dimX: number; // Length along local X
    dimY: number; // Length along local Y
    dimZ: number; // Length along local Z (Thickness often)

    principalNormal: THREE.Vector3; // Normal of largest face
    thickness: number; // Smallest dimension
    isTransparent: boolean;
    materialName: string;
}

interface ArchitecturalContext {
    verticalExtent: { min: number, max: number };
    storeyLevels: number[]; // Y-coordinates of detected storeys
    storeyHeight: number; // Dominant storey height

    thicknessClusters: {
        slabs: number; // Dominant slab thickness
        walls: number; // Dominant wall thickness
    };

    globalBounds: THREE.Box3;
}

export class ArchitecturalClassifier {
    private originalRoot: THREE.Group | THREE.Object3D;
    private descriptors: Map<string, MeshDescriptor> = new Map();
    private context: ArchitecturalContext = {
        verticalExtent: { min: 0, max: 0 },
        storeyLevels: [],
        storeyHeight: 3.0,
        thicknessClusters: { slabs: 0.2, walls: 0.15 },
        globalBounds: new THREE.Box3()
    };

    // New Hierarchy Roots
    private taxonomy = {
        Walls: new THREE.Group(),
        Floors: new THREE.Group(),
        Roofs: new THREE.Group(),
        Windows: new THREE.Group(),
        Furniture: new THREE.Group(),
        Other: new THREE.Group()
    };

    public results: Map<string, { category: SemanticCategory; confidence: number }> = new Map();

    // PERFORMANCE CACHING
    private geometryCache: Map<string, {
        baseCentroid: THREE.Vector3;
        baseArea: number;
        baseOBB: {
            center: THREE.Vector3;
            axes: [THREE.Vector3, THREE.Vector3, THREE.Vector3];
            extents: [number, number, number];
        };
    }> = new Map();


    constructor(root: THREE.Group | THREE.Object3D) {
        this.originalRoot = root;
        // Initialize names
        this.taxonomy.Walls.name = 'Walls';
        this.taxonomy.Floors.name = 'Floors';
        this.taxonomy.Roofs.name = 'Roofs';
        this.taxonomy.Windows.name = 'Windows';
        this.taxonomy.Furniture.name = 'Furniture';
        this.taxonomy.Other.name = 'Other';
    }

    public async analyze(onProgress?: (msg: string) => void): Promise<Map<string, { category: SemanticCategory; confidence: number }>> {
        console.time('ArchitecturalAnalysis');

        // 1. Measure: Compute Descriptors for all meshes
        if (onProgress) onProgress("Measuring Geometry...");
        await this.computeDescriptors();

        // 2. Global Scan: Establish Building Context
        if (onProgress) onProgress("Analyzing Context...");
        this.analyzeContext();

        // 3. Classify: Probabilistic logic
        if (onProgress) onProgress("Classifying Elements...");
        await this.classifyMeshes();

        // 3.5 Propagate: Phase 2 - Gather "Other" pieces that are part of floors/walls
        if (onProgress) onProgress("Refining Layers...");
        await this.propagateLabels();

        // 3.6 Refine: Phase 3 - Advanced gates for Furniture and Windows
        this.refineFurnitureAndWindows();

        // 3.7 Refine: Phase 4 - Advanced multi-pass Roof logic
        this.refineRoofs();

        // 4. Restructure: Build new hierarchy
        // Optimization: We don't necessarily need to return the new hierarchy to the caller 
        // if the caller just wants the map, but the prompt implies we should "construct a new semantic hierarchy".
        // We will perform the reparenting on the scene.
        this.reconstructHierarchy();

        console.timeEnd('ArchitecturalAnalysis');
        return this.results;
    }

    private async yieldToMain() {
        await new Promise(resolve => setTimeout(resolve, 0));
    }

    // --- Phase 1: Measurement ---

    private async computeDescriptors() {
        const meshes: THREE.Mesh[] = [];
        this.originalRoot.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
                meshes.push(obj as THREE.Mesh);
            }
        });

        const globalBounds = new THREE.Box3();
        let processCount = 0;

        for (const mesh of meshes) {
            processCount++;
            if (processCount % 200 === 0) await this.yieldToMain(); // Yield less frequently but with faster code

            mesh.updateWorldMatrix(true, false);
            const worldMatrix = mesh.matrixWorld.clone();
            const geometry = mesh.geometry;
            const geoId = geometry.uuid;

            // 1. Check Cache
            let baseData = this.geometryCache.get(geoId);
            if (!baseData) {
                // Compute base descriptors in local space
                const baseOBB = this.computePCA_OBB(geometry); // No matrix = local space
                const baseArea = this.computeSurfaceArea(geometry);
                const baseCentroid = baseOBB.center.clone();
                baseData = { baseCentroid, baseArea, baseOBB };
                this.geometryCache.set(geoId, baseData);
            }

            // 2. Project to World Space
            // Centroid
            const centroid = baseData.baseCentroid.clone().applyMatrix4(worldMatrix);

            // Bounding Box (AABB) - efficient world space compute
            if (!geometry.boundingBox) geometry.computeBoundingBox();
            const worldBBox = geometry.boundingBox!.clone().applyMatrix4(worldMatrix);
            globalBounds.union(worldBBox);

            // Area (scaled by world matrix determinant? approximation)
            // For nonuniform scale, we should ideally recompute or use a scaling factor.
            // Simplified: use scaling from matrix
            const scale = new THREE.Vector3();
            worldMatrix.decompose(new THREE.Vector3(), new THREE.Quaternion(), scale);
            const areaFactor = Math.abs(scale.x * scale.y + scale.y * scale.z + scale.z * scale.x) / 3; // Approx
            const surfaceArea = baseData.baseArea * areaFactor * areaFactor;

            const size = new THREE.Vector3();
            worldBBox.getSize(size);
            const volume = size.x * size.y * size.z;

            // Transformed OBB
            // We can transform the local OBB center and rotate the axes
            const worldOBBCenter = baseData.baseOBB.center.clone().applyMatrix4(worldMatrix);
            const worldAxes = baseData.baseOBB.axes.map(axis => {
                const a = axis.clone().applyMatrix4(worldMatrix).sub(new THREE.Vector3().setFromMatrixPosition(worldMatrix)).normalize();
                return a;
            }) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
            const worldExtents = [
                baseData.baseOBB.extents[0] * scale.x,
                baseData.baseOBB.extents[1] * scale.y,
                baseData.baseOBB.extents[2] * scale.z
            ] as [number, number, number];

            const obb = { center: worldOBBCenter, axes: worldAxes, extents: worldExtents };

            // 4. Sorted Dimensions
            const dims = [obb.extents[0] * 2, obb.extents[1] * 2, obb.extents[2] * 2].sort((a, b) => a - b);
            const thickness = dims[0];

            let minExtentIdx = 0;
            if (obb.extents[1] < obb.extents[minExtentIdx]) minExtentIdx = 1;
            if (obb.extents[2] < obb.extents[minExtentIdx]) minExtentIdx = 2;
            const principalNormal = obb.axes[minExtentIdx].clone();

            // 5. Material
            let isTransparent = false;
            let materialName = "";
            if (mesh.material) {
                const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                isTransparent = mats.some(m => m.transparent || (m.opacity !== undefined && m.opacity < 1.0));
                materialName = mats[0].name ? mats[0].name.toLowerCase() : "";
                if (materialName.includes('glass') || materialName.includes('glaz')) isTransparent = true;
            }

            this.results.set(mesh.uuid, { category: 'Other', confidence: 0.0 });
            this.descriptors.set(mesh.uuid, {
                mesh,
                worldMatrix,
                geometry,
                centroid,
                volume,
                surfaceArea,
                obb,
                dimX: obb.extents[0] * 2,
                dimY: obb.extents[1] * 2,
                dimZ: obb.extents[2] * 2,
                principalNormal,
                thickness,
                isTransparent,
                materialName
            });
        }

        this.context.globalBounds = globalBounds;
        this.context.verticalExtent = { min: globalBounds.min.y, max: globalBounds.max.y };
    }

    private computeSurfaceArea(geometry: THREE.BufferGeometry): number {
        let surfaceArea = 0;
        const posAttr = geometry.attributes.position;
        const index = geometry.index;
        const samplingStep = posAttr.count > 5000 ? 10 : (posAttr.count > 1000 ? 2 : 1);

        if (index) {
            for (let i = 0; i < index.count; i += 3 * samplingStep) {
                surfaceArea += this.triangleArea(posAttr, index.getX(i), index.getX(i + 1), index.getX(i + 2));
            }
        } else {
            for (let i = 0; i < posAttr.count; i += 3 * samplingStep) {
                surfaceArea += this.triangleArea(posAttr, i, i + 1, i + 2);
            }
        }
        return surfaceArea * samplingStep;
    }


    // Minimal PCA implementation using position buffer
    private computePCA_OBB(geometry: THREE.BufferGeometry) {
        // 1. Gather points (use a stride to save time if high poly)
        const positions = geometry.attributes.position;
        const count = positions.count;

        // OPTIMIZATION: STRIDE for high poly
        const stride = count > 1000 ? 4 : 1;

        // Compute Mean
        let mx = 0, my = 0, mz = 0;
        let sampledCount = 0;
        for (let i = 0; i < count; i += stride) {
            mx += positions.getX(i);
            my += positions.getY(i);
            mz += positions.getZ(i);
            sampledCount++;
        }
        mx /= sampledCount; my /= sampledCount; mz /= sampledCount;
        const center = new THREE.Vector3(mx, my, mz);

        // Compute Covariance Matrix (3x3 symmetric)
        let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
        for (let i = 0; i < count; i += stride) {
            const x = positions.getX(i) - mx;
            const y = positions.getY(i) - my;
            const z = positions.getZ(i) - mz;
            xx += x * x;
            xy += x * y;
            xz += x * z;
            yy += y * y;
            yz += y * z;
            zz += z * z;
        }
        xx /= sampledCount; xy /= sampledCount; xz /= sampledCount; yy /= sampledCount; yz /= sampledCount; zz /= sampledCount;

        // Solve Eigenvalues (Jacobi or simple closed form for 3x3 not easy, but 3x3 diagonalization is solvable)
        // For architectural models, axes are usually mostly orthogonal. 
        // We can use a simplified iterative approach or a library.
        // Since we can't import 'numeric', let's use a robust approximation: Power Iteration or just standard Axis if covariance is diagonal-ish.
        // Actually, for this task, accurate PCA is requested. 
        // Let's implement a standard Jacobi Cyclic method for 3x3 real symmetric matrix.

        const eigen = this.jacobi3x3(xx, xy, xz, yy, yz, zz);

        // Project all points onto axes to find extents
        let min0 = Infinity, max0 = -Infinity, min1 = Infinity, max1 = -Infinity, min2 = Infinity, max2 = -Infinity;

        const axis0 = eigen.vectors[0];
        const axis1 = eigen.vectors[1];
        const axis2 = eigen.vectors[2];

        for (let i = 0; i < count; i++) {
            const x = positions.getX(i) - mx;
            const y = positions.getY(i) - my;
            const z = positions.getZ(i) - mz;

            const d0 = x * axis0.x + y * axis0.y + z * axis0.z;
            const d1 = x * axis1.x + y * axis1.y + z * axis1.z;
            const d2 = x * axis2.x + y * axis2.y + z * axis2.z;

            if (d0 < min0) min0 = d0; if (d0 > max0) max0 = d0;
            if (d1 < min1) min1 = d1; if (d1 > max1) max1 = d1;
            if (d2 < min2) min2 = d2; if (d2 > max2) max2 = d2;
        }

        return {
            center: center.clone().add(axis0.clone().multiplyScalar((min0 + max0) / 2)).add(axis1.clone().multiplyScalar((min1 + max1) / 2)).add(axis2.clone().multiplyScalar((min2 + max2) / 2)),
            axes: [axis0, axis1, axis2] as [THREE.Vector3, THREE.Vector3, THREE.Vector3],
            extents: [(max0 - min0) / 2, (max1 - min1) / 2, (max2 - min2) / 2] as [number, number, number]
        };
    }

    private jacobi3x3(xx: number, xy: number, xz: number, yy: number, yz: number, zz: number) {
        // Identity rotation
        const V = [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1]
        ];
        // Matrix elements
        let d = [xx, yy, zz];
        let od = [xy, xz, yz]; // off-diagonals: 0->(0,1), 1->(0,2), 2->(1,2)

        // Iterations
        for (let iter = 0; iter < 50; iter++) {
            // Find max off-diagonal
            let m = 0;
            let idx = -1;
            for (let i = 0; i < 3; i++) {
                if (Math.abs(od[i]) > m) { m = Math.abs(od[i]); idx = i; }
            }
            if (m < 1e-9) break; // Converged

            // Indices (p, q)
            let p, q;
            if (idx === 0) { p = 0; q = 1; }
            else if (idx === 1) { p = 0; q = 2; }
            else { p = 1; q = 2; }

            // Compute rotation
            // let phi = 0.5 * Math.atan2(2 * od[idx], d[p] - d[q]); // Using atan2 for stability
            // If d[p] == d[q], phi = pi/4 which is correct

            // const c = Math.cos(phi);
            // const s = Math.sin(phi);

            // Update diagonal elements
            // Not strictly necessary to update full matrix if we just want vectors, but easier to track
            // Actually, we just need to accumulate V.
            // Standard formulas for Jacobi update...

            // Let's rely on the fact that V accumulates rotations.
            // We need to update d and od to pick next pivot.
            // This is getting complex to implement perfectly from scratch without errors. 
            // Simplified approach: Three.js objects are usually axis aligned or rotated on one axis.
            // Falling back to a robust approximation if this fails? No, let's persevere.

            // Ref: Numerical Recipes or standard linear algebra
            const theta = (d[q] - d[p]) / (2 * od[idx]);
            const t = 1.0 / (Math.abs(theta) + Math.sqrt(1.0 + theta * theta));
            const tan = theta >= 0 ? t : -t; // Sign match
            const cos = 1.0 / Math.sqrt(1.0 + tan * tan);
            const sin = tan * cos;

            // Update eigenvalues d
            const tau = sin / (1.0 + cos);
            const t_od = tan * od[idx]; // contribution to diagonal
            d[p] -= t_od;
            d[q] += t_od;
            od[idx] = 0;

            // Update off-diagonals
            // Matrix A indices: 00 01 02; 10 11 12; 20 21 22
            // We rotated p, q. The other index is r.
            let r = 0;
            if (p === 0 && q === 1) r = 2;
            if (p === 0 && q === 2) r = 1;
            if (p === 1 && q === 2) r = 0;

            // map (r, p) -> index in od array is tricky.
            // od has (0,1), (0,2), (1,2)
            const getOD = (r: number, c: number) => {
                if (r > c) [r, c] = [c, r];
                if (r === 0 && c === 1) return 0;
                if (r === 0 && c === 2) return 1;
                return 2;
            }

            const arp = od[getOD(r, p)];
            const arq = od[getOD(r, q)];

            od[getOD(r, p)] = arp - sin * (arq + arp * tau);
            od[getOD(r, q)] = arq + sin * (arp - arq * tau);

            // Accumulate Vectors
            for (let i = 0; i < 3; i++) {
                const cip = V[i][p];
                const ciq = V[i][q];
                V[i][p] = cip - sin * (ciq + cip * tau);
                V[i][q] = ciq + sin * (cip - ciq * tau);
            }
        }

        return {
            vectors: [
                new THREE.Vector3(V[0][0], V[1][0], V[2][0]).normalize(),
                new THREE.Vector3(V[0][1], V[1][1], V[2][1]).normalize(),
                new THREE.Vector3(V[0][2], V[1][2], V[2][2]).normalize()
            ]
        };
    }

    private triangleArea(pos: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, a: number, b: number, c: number) {
        const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
        const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b);
        const cx = pos.getX(c), cy = pos.getY(c), cz = pos.getZ(c);

        // AB
        const abx = bx - ax, aby = by - ay, abz = bz - az;
        // AC
        const acx = cx - ax, acy = cy - ay, acz = cz - az;

        // Cross
        const crx = aby * acz - abz * acy;
        const cry = abz * acx - abx * acz;
        const crz = abx * acy - aby * acx;

        return 0.5 * Math.sqrt(crx * crx + cry * cry + crz * crz);
    }

    // --- Phase 2: Context ---

    private analyzeContext() {
        // 1. Storey Detection (Area-Elevation Histogram)
        // Bin size = 0.2m
        const bins: Record<number, number> = {};
        const BIN_SIZE = 0.1;

        this.descriptors.forEach(d => {
            // Add horizontal area to bins covered by Y-extent
            // Note: Use Centroid Y or OBB Y-extent
            // For Storey detection, we want "walkable surface" levels.
            // Slabs usually have a flat top.
            // If normal is UP (0,1,0), add area.
            if (Math.abs(d.principalNormal.y) > 0.9) {
                const y = d.centroid.y;
                const bin = Math.round(y / BIN_SIZE);
                bins[bin] = (bins[bin] || 0) + d.surfaceArea;
            }
        });

        // Find Peaks
        const sortedBins = Object.keys(bins).map(Number).sort((a, b) => a - b);
        const peaks: number[] = [];
        for (const bin of sortedBins) {
            const area = bins[bin];
            // Simple local maxima check or threshold
            if (area > 10) { // arbitrary area threshold for "significant floor"
                // Check if it's a peak (basic)
                peaks.push(bin * BIN_SIZE);
            }
        }

        // Clustering peaks (merge close ones)
        if (peaks.length > 0) {
            this.context.storeyLevels = this.clusterValues(peaks, 0.5); // 0.5m tolerance
            console.log("[Classifier] Detected Storeys (Y levels):", this.context.storeyLevels);
        } else {
            console.warn("[Classifier] No horizontal peaks detected for story levels! Building might be tilted or missing floors.");
            // Fallback: use global min and max
            this.context.storeyLevels = [this.context.verticalExtent.min, this.context.verticalExtent.min + 3.0];
        }

        // 2. Thickness Clustering
        // Collect all thicknesses (smallest dims)
        const thicknesses: number[] = [];
        this.descriptors.forEach(d => thicknesses.push(d.thickness));

        // k-means or simple histogram peak detection
        const tBins: Record<number, number> = {};
        const T_BIN = 0.01; // 1cm bins
        thicknesses.forEach(t => {
            const b = Math.round(t / T_BIN);
            tBins[b] = (tBins[b] || 0) + 1;
        });

        // Identify dominant clusters
        // We expect: ~0.1-0.3 for walls/slabs
        // Let's just find the two most common ranges in 0.1-0.5m
        // let slabMode = 0.3;     // default
        // let wallMode = 0.15;    // default

        // Heuristic: Thicker one is usually slab, thinner is wall? Not always.
        // Wall thickness is usually < 0.3. Slabs can be thicker.
        // Let's refine based on orientation later. 
        // For now, simple statistical capture.

        const sortedThickness = thicknesses.sort((a, b) => a - b);
        const p50 = sortedThickness[Math.floor(sortedThickness.length * 0.5)];

        // Dynamic assignment based on median
        this.context.thicknessClusters.walls = p50 < 0.2 ? p50 : 0.15;
        this.context.thicknessClusters.slabs = p50 > 0.2 ? p50 : 0.3;

        console.log("Thickness Stats:", this.context.thicknessClusters);
    }

    private clusterValues(values: number[], tolerance: number): number[] {
        if (values.length === 0) return [];
        const sorted = [...values].sort((a, b) => a - b);
        const clusters: number[] = [];
        let currentCluster: number[] = [sorted[0]];
        for (let i = 1; i < sorted.length; i++) {
            if (sorted[i] - sorted[i - 1] < tolerance) {
                currentCluster.push(sorted[i]);
            } else {
                clusters.push(this.average(currentCluster));
                currentCluster = [sorted[i]];
            }
        }
        clusters.push(this.average(currentCluster));
        return clusters;
    }

    private average(arr: number[]) { return arr.reduce((a, b) => a + b, 0) / arr.length; }

    // --- Phase 3: Classification ---

    private async classifyMeshes() {
        let processCount = 0;
        // Need to iterate map/keys which is sync, but we can await inside loop if we extract keys first
        const keys = Array.from(this.descriptors.keys());

        for (const uuid of keys) {
            processCount++;
            if (processCount % 100 === 0) await this.yieldToMain();

            const d = this.descriptors.get(uuid)!;

            let category: SemanticCategory = 'Other';
            let confidence = 0.0;

            const isHorizontal = Math.abs(d.principalNormal.y) > 0.85;
            const isVertical = Math.abs(d.principalNormal.y) < 0.2;

            const { storeyLevels, thicknessClusters } = this.context;

            // Level Proximity
            const nearestLevel = storeyLevels.reduce((prev, curr) =>
                Math.abs(curr - d.centroid.y) < Math.abs(prev - d.centroid.y) ? curr : prev
                , storeyLevels[0] || 0);

            const distToLevel = Math.abs(d.centroid.y - nearestLevel);

            // 1. SLABS
            if (isHorizontal && (d.surfaceArea > 0.5 || d.dimX > 1.0 || d.dimZ > 1.0) && d.thickness < 1.0) {
                // Is it on a level?
                if (distToLevel < 1.0) { // Broadened from 0.5 to 1.0
                    // Check if it's the top-most level -> Roof?
                    const isTop = (nearestLevel === storeyLevels[storeyLevels.length - 1]);
                    if (isTop && d.centroid.y > this.context.verticalExtent.max - 2.5) {
                        category = 'Roof';
                        confidence = 0.8;
                    } else {
                        category = 'Floor';
                        confidence = 0.9;
                    }
                } else if (d.centroid.y > this.context.verticalExtent.max - 1.5) {
                    category = 'Roof';
                    confidence = 0.9;
                }
            }

            // 2. WALLS
            else if (isVertical && d.dimY > 1.0 && d.thickness < 1.0) { // Broadened dimY (2.0->1.0) and thickness (0.8->1.0)
                category = 'Wall';
                confidence = 0.8;
                // Boost if matching thickness
                if (Math.abs(d.thickness - thicknessClusters.walls) < 0.1) {
                    confidence += 0.1;
                }
            }

            // 3. FURNITURE (Small, valid volume)
            else if (d.volume < 4.0 && d.dimY < 2.0) { // Broadened volume/height
                category = 'Furniture';
                confidence = 0.6;
            }

            // 4. WINDOWS
            else if (isVertical && d.volume < 1.0 && d.dimY < 3.0) {
                category = 'Window';
                confidence = 0.7;
            }

            this.results.set(uuid, { category, confidence });
        }
        console.log(`[Classifier] Analysis complete. Results map size: ${this.results.size}`);
        const tally: Record<string, number> = {};
        this.results.forEach(r => tally[r.category] = (tally[r.category] || 0) + 1);
        console.log(`[Classifier] Category Tally:`, tally);
    }

    /**
     * Phase 2 Propagation:
     * Find "Other" meshes that are topologically or spatially part of a larger component.
     * Specifically targeting floor slab thickness (vertical edges).
     */
    private async propagateLabels() {
        console.log("[Classifier] Pass 2: Propagating labels...");
        let floorPropagations = 0;

        // 1. Collect all "Anchors" (Floors)
        const anchors: { uuid: string, desc: MeshDescriptor }[] = [];
        this.results.forEach((res, uuid) => {
            if (res.category === 'Floor') {
                const desc = this.descriptors.get(uuid);
                if (desc) anchors.push({ uuid, desc });
            }
        });

        // 2. Scan "Other" meshes for proximity
        const otherKeys = Array.from(this.results.keys());
        let processCount = 0;

        for (const uuid of otherKeys) {
            processCount++;
            if (processCount % 200 === 0) await this.yieldToMain();

            const res = this.results.get(uuid)!;
            if (res.category === 'Other') {
                const d = this.descriptors.get(uuid);
                if (!d) continue;

                // Check if this "Other" mesh is actually a vertical edge of a floor
                const isVerticalEdge = Math.abs(d.principalNormal.y) < 0.2;

                if (isVerticalEdge) {
                    for (const anchor of anchors) {
                        // Spatial check: horizontal distance (XZ plane)
                        const horizontalDist = new THREE.Vector2(d.centroid.x, d.centroid.z)
                            .distanceTo(new THREE.Vector2(anchor.desc.centroid.x, anchor.desc.centroid.z));

                        // Use a more generous radius check
                        const maxRadius = Math.max(anchor.desc.dimX, anchor.desc.dimZ) * 0.5 + 2.0;

                        if (horizontalDist < maxRadius) {
                            // Vertical proximity check
                            const yDiff = Math.abs(d.centroid.y - anchor.desc.centroid.y);

                            // Floor thickness edges should be very close vertically to the main slab mesh
                            if (yDiff < 1.0) {
                                this.results.set(uuid, { category: 'Floor', confidence: 0.7 });
                                floorPropagations++;
                                break;
                            }
                        }
                    }
                }
            }
        }

        if (floorPropagations > 0) {
            console.log(`[Classifier] Propagated Floor label to ${floorPropagations} meshes (thickness edges).`);
        }
    }

    // --- Phase 4: Restructure ---

    /**
     * Phase 3 Refinement:
     * Implements advanced gates for Furniture and Windows based on structural context.
     */
    private refineFurnitureAndWindows() {
        console.log("[Classifier] Pass 3: Refining Furniture and Windows...");

        const { storeyLevels } = this.context;

        // Collect Walls for dependency checks
        const wallDescs: MeshDescriptor[] = [];
        this.results.forEach((res, uuid) => {
            if (res.category === 'Wall') {
                const d = this.descriptors.get(uuid);
                if (d) wallDescs.push(d);
            }
        });

        this.results.forEach((res, uuid) => {
            const d = this.descriptors.get(uuid);
            if (!d) return;

            // --- WINDOW GATES ---
            if (res.category === 'Window' || (res.category === 'Other' && Math.abs(d.principalNormal.y) < 0.2)) {
                let isWindow = false;
                let wallDependency = false;
                let parentWallThickness = 0.2;

                // 1. Wall Dependency Gate: Must be near a wall
                for (const w of wallDescs) {
                    const dist = d.centroid.distanceTo(w.centroid);
                    const wallRadius = Math.max(w.dimX, w.dimZ) * 0.5 + 1.5; // slightly more generous
                    if (dist < wallRadius) {
                        wallDependency = true;
                        parentWallThickness = w.thickness || 0.2;
                        break;
                    }
                }

                const floorBelow = storeyLevels
                    .filter(lv => lv <= d.centroid.y + 0.1)
                    .sort((a, b) => b - a)[0] ?? (storeyLevels[0] || 0);

                const sillHeight = (d.centroid.y - d.dimY * 0.5) - floorBelow;
                const thicknessRatio = d.thickness / (parentWallThickness || 0.2);
                const isVertical = Math.abs(d.principalNormal.y) < 0.2;

                // Pass 3: Material Override
                // If it's transparent/glass and vertical, it's ALMOST CERTAINLY a window or door.
                // We'll prioritize it as Window if it's not a full-height passage.
                const materialBoost = d.isTransparent;

                if (materialBoost && isVertical) {
                    // Even if wall dependency is weak, transparency is a strong architectural signal
                    isWindow = true;
                } else if (wallDependency && isVertical) {
                    // Geometric gates
                    const sillPass = sillHeight > 0.05;
                    const thicknessPass = thicknessRatio < 1.0;
                    if (thicknessPass && sillPass) isWindow = true;
                }

                if (isWindow) {
                    this.results.set(uuid, { category: 'Window', confidence: materialBoost ? 0.95 : 0.8 });
                } else if (res.category === 'Window') {
                    this.results.set(uuid, { category: 'Other', confidence: 0.1 });
                }
            }

            // --- FURNITURE GATES ---
            // Only consider things not already structural/spatial
            const updatedRes = this.results.get(uuid);
            if (updatedRes?.category === 'Other' || updatedRes?.category === 'Furniture') {
                const nearestFloor = storeyLevels.reduce((prev, curr) =>
                    Math.abs(curr - d.centroid.y) < Math.abs(prev - d.centroid.y) ? curr : prev
                    , storeyLevels[0] || 0);

                const elevationAboveFloor = d.centroid.y - nearestFloor;

                // 1. Volume Gate: 0.02 - 2.0 m3
                const passVolume = d.volume > 0.01 && d.volume < 3.0;

                // 2. Height Gate: 0.2 - 2.5m above floor
                const passHeight = elevationAboveFloor > 0.1 && elevationAboveFloor < 2.5;

                // 3. Diversity Gate: Furniture is not a perfectly thin plate
                const isPlate = d.thickness < 0.05 && (d.dimX > 1.0 || d.dimZ > 1.0);

                if (passVolume && passHeight && !isPlate) {
                    this.results.set(uuid, { category: 'Furniture', confidence: 0.75 });
                } else if (updatedRes?.category === 'Furniture') {
                    // Reclassify as Other if it fails strict furniture gates
                    this.results.set(uuid, { category: 'Other', confidence: 0.2 });
                }
            }
        });

        // Tally check
        const tally: Record<string, number> = {};
        this.results.forEach(r => tally[r.category] = (tally[r.category] || 0) + 1);
        console.log(`[Classifier] Final refined Category Tally:`, tally);
    }

    /**
     * Phase 4 Roof Refinement:
     * Multi-pass instructional definition for roofs.
     */
    private refineRoofs() {
        console.log("[Classifier] Pass 4: Refining Roofs...");

        const wallDescs: MeshDescriptor[] = [];
        this.results.forEach((res, uuid) => {
            if (res.category === 'Wall') {
                const d = this.descriptors.get(uuid);
                if (d) wallDescs.push(d);
            }
        });

        // Compute Building Envelope (highest wall top)
        let maxWallTop = -Infinity;
        wallDescs.forEach(w => {
            const top = w.centroid.y + w.dimY * 0.5;
            if (top > maxWallTop) maxWallTop = top;
        });

        // Footprint (simplified: union of wall bounds + overhang margin)
        const wallFootprint = new THREE.Box2();
        wallDescs.forEach(w => {
            wallFootprint.expandByPoint(new THREE.Vector2(w.centroid.x - w.dimX * 0.5, w.centroid.z - w.dimZ * 0.5));
            wallFootprint.expandByPoint(new THREE.Vector2(w.centroid.x + w.dimX * 0.5, w.centroid.z + w.dimZ * 0.5));
        });
        const roofEnvelope = wallFootprint.clone().expandByScalar(2.0); // 2m Margin

        const roofCandidates: string[] = [];
        this.results.forEach((res, uuid) => {
            const d = this.descriptors.get(uuid);
            if (!d) return;

            // PASS 1: Elevation Gate - generous for sloped roofs/parapets
            const isAtTop = d.centroid.y > maxWallTop - 1.5;

            // PASS 2: Footprint Gate
            const p2 = new THREE.Vector2(d.centroid.x, d.centroid.z);
            const isInFootprint = roofEnvelope.containsPoint(p2);

            // Allow re-evaluating everything high up
            const isCandidate = (res.category === 'Floor' || res.category === 'Other' || res.category === 'Roof' || res.category === 'Wall');

            if (isCandidate && isAtTop && isInFootprint) {
                // PASS 4: Thickness Gate
                const passThickness = d.thickness < 1.0;

                if (passThickness) {
                    roofCandidates.push(uuid);
                    this.results.set(uuid, { category: 'Roof', confidence: 0.9 });
                }
            }
        });

        // PASS 6: Assembly Gate (Secondary components)
        // Find small meshes near confirmed roofs that might be gutters, parapets
        this.results.forEach((res, uuid) => {
            if (res.category === 'Other' || (res.category === 'Wall' && this.descriptors.get(uuid)!.dimY < 1.5)) {
                const d = this.descriptors.get(uuid);
                if (!d) return;

                for (const rUuid of roofCandidates) {
                    const rDesc = this.descriptors.get(rUuid);
                    if (!rDesc) continue;

                    const dist = d.centroid.distanceTo(rDesc.centroid);
                    if (dist < (rDesc.dimX + rDesc.dimZ) * 0.5 + 3.0) { // expanded radius
                        // Vertical proximity
                        const yDiff = Math.abs(d.centroid.y - rDesc.centroid.y);
                        if (yDiff < 2.0) { // expanded height
                            this.results.set(uuid, { category: 'Roof', confidence: 0.75 });
                            break;
                        }
                    }
                }
            }
        });

        // PASS 7: Cladding Gate
        // For each confirmed roof, tag the topmost surface as Cladding
        // (Simplified: find highest centroid mesh in the roof set per area)
        // Group by horizontal proximity
        const roofGroups: string[][] = [];
        const processed = new Set<string>();

        this.results.forEach((res, uuid) => {
            if (res.category === 'Roof' && !processed.has(uuid)) {
                const group = [uuid];
                processed.add(uuid);
                const d = this.descriptors.get(uuid)!;

                this.results.forEach((res2, uuid2) => {
                    if (res2.category === 'Roof' && !processed.has(uuid2)) {
                        const d2 = this.descriptors.get(uuid2)!;
                        if (d.centroid.distanceTo(d2.centroid) < 5.0) {
                            group.push(uuid2);
                            processed.add(uuid2);
                        }
                    }
                });
                roofGroups.push(group);
            }
        });

        roofGroups.forEach(group => {
            let topMeshUuid = group[0];
            let topY = -Infinity;
            group.forEach(uuid => {
                const d = this.descriptors.get(uuid)!;
                if (d.centroid.y > topY) {
                    topY = d.centroid.y;
                    topMeshUuid = uuid;
                }
            });
            const topDesc = this.descriptors.get(topMeshUuid)!;
            topDesc.mesh.userData.isCladding = true;
            topDesc.mesh.userData.semanticSubCategory = 'Cladding';
        });

        console.log(`[Classifier] Roof Refinement complete. Groups created: ${roofGroups.length}`);
    }

    private reconstructHierarchy() {
        // Clear old children (virtual operation, we clone needed parts)
        // or we just move the meshes? Moving meshes is destructive to original scene graph.
        // Prompt says: "The original imported hierarchy may be retained for reference but is no longer used"
        // Prompt says: "system constructs a new semantic hierarchy. Canonical parent groups... meshes are reparented accordingly."
        // "Meshes are reparented" implies moving them.

        // We will move the meshes to our new root groups.

        // Add groups to scene
        // We can't add to this.originalRoot without messiness if we iterate it.
        // Best practice: Create a new Root container, add to original parent? 
        // Or inject these groups into the originalRoot and move children into them.

        const semanticRoot = new THREE.Group();
        semanticRoot.name = "SemanticModel_Restructured";

        Object.values(this.taxonomy).forEach(g => semanticRoot.add(g));

        this.originalRoot.add(semanticRoot);

        console.log(`[Classifier] Restructuring hierarchy for ${this.descriptors.size} meshes...`);

        this.descriptors.forEach((d, uuid) => {
            const res = this.results.get(uuid);
            const category = res ? res.category : 'Other';

            // Map category to Group
            let targetGroup = this.taxonomy.Other;
            if (category === 'Wall') targetGroup = this.taxonomy.Walls;
            else if (category === 'Floor') targetGroup = this.taxonomy.Floors;
            else if (category === 'Roof') targetGroup = this.taxonomy.Roofs;
            else if (category === 'Window') targetGroup = this.taxonomy.Windows;
            else if (category === 'Furniture') targetGroup = this.taxonomy.Furniture;

            // CRITICAL: Ensure the mesh knows its category for the Visibility Effect
            d.mesh.userData.semanticCategory = category;
            d.mesh.userData.semanticLayer = category; // Redundancy for robustness
            d.mesh.userData.confidence = res?.confidence;

            // Bake transform
            try {
                d.mesh.geometry.applyMatrix4(d.mesh.matrixWorld);
                d.mesh.position.set(0, 0, 0);
                d.mesh.rotation.set(0, 0, 0);
                d.mesh.scale.set(1, 1, 1);
                d.mesh.updateMatrix();

                targetGroup.add(d.mesh);
            } catch (e) {
                console.error(`[Classifier] Failed to reparent mesh ${d.mesh.name}`, e);
            }
        });
        console.log(`[Classifier] Restructuring complete.`);

        // Clean up empty original nodes? 
        // Optional. Leaving them effectively empty is fine.
    }
}
