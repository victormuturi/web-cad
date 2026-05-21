import * as THREE from 'three';

export type SemanticLayer = 'Wall' | 'Floor' | 'Roof' | 'Window' | 'Furniture' | 'Other';

/**
 * Categorizes a mesh into a semantic layer based on its name and geometry.
 */
export function categorizeMesh(mesh: THREE.Mesh): SemanticLayer {
    // 1. Name Heuristics
    const name = (mesh.name || '').toLowerCase();
    const userDataLayer = (mesh.userData.layer || '').toLowerCase();
    const cleanName = name.replace(/_\d+$/, '').replace(/\./g, '_'); // Remove trailing IDs like Wall_001 -> Wall

    console.log(`[Categorizer] Inspecting mesh: "${mesh.name}" (layer: "${mesh.userData.layer}")`);

    const category = getCategory(mesh, userDataLayer, cleanName);
    console.log(`[Categorizer] Result for "${mesh.name}": ${category}`);
    return category;
}

function getCategory(mesh: THREE.Mesh, userDataLayer: string, cleanName: string): SemanticLayer {
    // 1. Initial Geometry Prep
    mesh.updateWorldMatrix(true, false);
    const geometry = mesh.geometry;
    if (!geometry) return 'Other';

    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const size = new THREE.Vector3();
    box.getSize(size);
    const scale = mesh.getWorldScale(new THREE.Vector3());
    size.multiply(scale);

    const worldBox = new THREE.Box3().setFromObject(mesh);
    const boxCenter = new THREE.Vector3();
    worldBox.getCenter(boxCenter);

    // 2. High-Confidence Geometry Heuristics (The "New Logic")

    // SLABS (Floor or Roof)
    const isHorizontal = size.y < 0.6; // Relatively flat
    if (isHorizontal && size.x > 1.0 && size.z > 1.0) {
        // Differentiation between Floor and Roof based on elevation
        if (boxCenter.y > 2.8) return 'Roof';
        return 'Floor';
    }

    // WALLS
    const isVertical = size.y > 2.0;
    if (isVertical) {
        const minHorz = Math.min(size.x, size.z);
        const maxHorz = Math.max(size.x, size.z);
        // Tall, thin, and elongated
        if (minHorz < 0.6 && maxHorz > 0.8) return 'Wall';
    }

    // WINDOWS
    // Often vertical, thin, and potentially smaller or subset of walls
    if (isVertical && size.y < 2.5 && (mesh.material as any)?.transparent) {
        return 'Window';
    }

    // 3. Name Heuristics (Second Pass/Fallback)
    const indicators = {
        wall: ['wall', 'int_', 'ext_'],
        floor: ['floor', 'slab', 'ground'],
        roof: ['roof', 'ceiling'],
        window: ['window', 'glass', 'pane', 'glaz'],
        furniture: ['furn', 'chair', 'table', 'bed', 'desk', 'sofa']
    };

    const searchStr = `${userDataLayer} ${cleanName}`.toLowerCase();

    if (indicators.wall.some(i => searchStr.includes(i))) return 'Wall';
    if (indicators.floor.some(i => searchStr.includes(i))) return 'Floor';
    if (indicators.roof.some(i => searchStr.includes(i))) return 'Roof';
    if (indicators.window.some(i => searchStr.includes(i))) return 'Window';
    if (indicators.furniture.some(i => searchStr.includes(i))) return 'Furniture';

    // 4. FURNITURE (Generic Geometry Check)
    // Small, likely sits on floor
    if (size.x < 2.5 && size.z < 2.5 && size.y < 2.0 && boxCenter.y < 2.0 && boxCenter.y > -0.1) {
        return 'Furniture';
    }

    // Default
    return 'Other';
}

