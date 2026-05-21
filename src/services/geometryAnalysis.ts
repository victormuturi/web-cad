/**
 * geometryAnalysis.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Bridges ArchitecturalClassifier results to L.U.C.A. CLD delta weights.
 *
 * Workflow:
 *   1. User attaches a 3D model (GLB/OBJ/IFC)
 *   2. Model is loaded via Three.js GLTFLoader
 *   3. ArchitecturalClassifier.analyze() runs on the root scene
 *   4. Metrics are extracted (floor area, wall area, façade ratio, etc.)
 *   5. Metrics are normalized to 0–1 weights keyed by CLD cluster IDs
 *   6. Caller injects these as "design weights" into urbanAnalysisStore
 *
 * This file intentionally does NOT import Three.js directly —
 * callers pass in an already-loaded THREE.Group to keep bundle splitting clean.
 */

import type { SemanticCategory } from '../utils/ArchitecturalClassifier';

// ─── Types ─────────────────────────────────────────────────────────────────────

export interface GeometryMetrics {
    totalFloorArea: number;       // m² (all Floor meshes)
    totalWallArea: number;        // m²
    totalRoofArea: number;        // m²
    windowTofacadeRatio: number;  // 0–1 (transparency / permeability signal)
    furnitureCount: number;       // proxy for interior program density
    storeyCount: number;          // detected from classifier context
    groundFloorRatio: number;     // ground floor area / total floor area
    buildingVolume: number;       // m³ (bounding box approximation)
}

export interface DesignEvaluationResult {
    metrics: GeometryMetrics;
    /** Normalized CLD weights derived from geometry (0–1). */
    designWeights: Record<string, number>;
    /** Human-readable deltas from current fusion weights. */
    deltas: Array<{
        clusterId: string;
        label: string;
        direction: 'positive' | 'negative' | 'neutral';
        magnitude: number;    // absolute change 0–1
        explanation: string;
    }>;
    evaluatedAt: number;
}

// ─── Metric Extraction ─────────────────────────────────────────────────────────

/**
 * Given the raw ArchitecturalClassifier results map and associated mesh
 * descriptors (OBB surface areas + centroid elevations), compute GeometryMetrics.
 *
 * @param results - Map<meshUUID, { category, confidence }> from classifier
 * @param meshData - Lightweight descriptor array for surface area calculations
 * @param storeyCount - From classifier's context.storeyLevels.length
 * @param boundingVolume - Pre-computed scene bounding box volume (m³)
 */
export function extractGeometryMetrics(
    results: Map<string, { category: SemanticCategory; confidence: number }>,
    meshData: Array<{ uuid: string; surfaceArea: number; centroidY: number; dimX: number; dimZ: number }>,
    storeyCount: number,
    boundingVolume: number,
): GeometryMetrics {
    let totalFloorArea = 0;
    let totalWallArea = 0;
    let totalRoofArea = 0;
    let windowArea = 0;
    let furnitureCount = 0;

    // Determine ground floor elevation threshold (lowest storey + 0.5m)
    const allY = meshData.map(m => m.centroidY);
    const minY = Math.min(...allY);
    const groundThreshold = minY + 0.5;

    let groundFloorArea = 0;

    meshData.forEach(m => {
        const res = results.get(m.uuid);
        if (!res || res.confidence < 0.5) return;
        const area = m.surfaceArea;

        switch (res.category) {
            case 'Floor':
                totalFloorArea += area;
                if (m.centroidY <= groundThreshold) groundFloorArea += area;
                break;
            case 'Wall':
                totalWallArea += area;
                break;
            case 'Roof':
                totalRoofArea += area;
                break;
            case 'Window':
                windowArea += area;
                break;
            case 'Furniture':
                furnitureCount += 1;
                break;
        }
    });

    const facadeArea = totalWallArea || 1;
    const windowTofacadeRatio = Math.min(1, windowArea / facadeArea);
    const groundFloorRatio = totalFloorArea > 0 ? groundFloorArea / totalFloorArea : 0;

    return {
        totalFloorArea,
        totalWallArea,
        totalRoofArea,
        windowTofacadeRatio,
        furnitureCount,
        storeyCount: Math.max(1, storeyCount),
        groundFloorRatio,
        buildingVolume: boundingVolume,
    };
}

// ─── CLD Weight Derivation ─────────────────────────────────────────────────────

/**
 * Translates geometry metrics into CLD cluster weights.
 * High windowTofacadeRatio → high uf_street (visual permeability)
 * High groundFloorRatio    → high m_access (ground floor activation)
 * High storeyCount         → high population (density signal)
 * Low window/facade        → high uf_bldg weight (solid / opaque form)
 */
export function deriveDesignWeights(metrics: GeometryMetrics): Record<string, number> {
    const {
        windowTofacadeRatio, groundFloorRatio, storeyCount,
        totalFloorArea, furnitureCount, totalRoofArea,
    } = metrics;

    const maxStoreys = 40; // normalisation cap

    // Clamp utility
    const clamp = (v: number) => Math.max(0, Math.min(1, v));

    return {
        // Urban Features: transparency = legibility + visual permeability
        uf_street: clamp(windowTofacadeRatio * 1.2),
        uf_bldg: clamp(1 - windowTofacadeRatio),
        uf_pub: clamp(groundFloorRatio * 1.5),
        uf_land: clamp(totalRoofArea > 0 ? Math.min(1, totalRoofArea / (totalFloorArea || 1)) : 0.2),

        // Mobility: ground floor activation = pedestrian access signal
        m_access: clamp(groundFloorRatio * 1.4),
        m_behavior: clamp(groundFloorRatio * furnitureCount / 20),

        // Demographics: storeys = density proxy
        population: clamp(storeyCount / maxStoreys),
        household: clamp((storeyCount / maxStoreys) * 0.8),

        // Sustainability: roof coverage = green roof / solar potential
        s_ecol: clamp(totalRoofArea / (totalFloorArea || 1) * 0.7),
        solar: clamp(0.4 + totalRoofArea / (totalFloorArea || 1) * 0.6),
    };
}

// ─── Delta Computation ─────────────────────────────────────────────────────────

const CLUSTER_LABELS: Record<string, string> = {
    uf_street: 'Street Character',
    uf_bldg: 'Building Form',
    uf_pub: 'Public Space Activation',
    uf_land: 'Landscape / Roof',
    m_access: 'Ground-Floor Access',
    m_behavior: 'Movement Behaviour',
    population: 'Population Density',
    household: 'Household Intensity',
    s_ecol: 'Ecological Performance',
    solar: 'Solar Exposure',
};

const DELTA_EXPLANATIONS: Record<string, (dir: string, mag: number) => string> = {
    uf_street: (d, m) => d === 'positive'
        ? `Façade transparency (${(m * 100).toFixed(0)}% change) improves street legibility`
        : `Opaque façade reduces visual permeability by ${(m * 100).toFixed(0)}%`,
    uf_pub: (d, m) => d === 'positive'
        ? `Activated ground floor (+${(m * 100).toFixed(0)}%) increases public realm quality`
        : `Reduced ground floor activation (${(m * 100).toFixed(0)}%) weakens public interface`,
    m_access: (d, m) => d === 'positive'
        ? `Ground floor openings improve pedestrian access by ${(m * 100).toFixed(0)}%`
        : `Enclosed ground floor reduces access score by ${(m * 100).toFixed(0)}%`,
    population: (d, m) => `Storey count implies ${d === 'positive' ? 'increased' : 'reduced'} density (${(m * 100).toFixed(0)}% delta)`,
};

export function computeDeltas(
    designWeights: Record<string, number>,
    currentFusedWeights: Record<string, number>,
): DesignEvaluationResult['deltas'] {
    return Object.entries(designWeights).map(([clusterId, dw]) => {
        const cw = currentFusedWeights[clusterId] ?? 0.3;
        const raw = dw - cw;
        const magnitude = Math.abs(raw);
        const direction = magnitude < 0.05 ? 'neutral' : raw > 0 ? 'positive' : 'negative';
        const label = CLUSTER_LABELS[clusterId] ?? clusterId;
        const explFn = DELTA_EXPLANATIONS[clusterId];
        const explanation = explFn
            ? explFn(direction, magnitude)
            : `${label} ${direction === 'positive' ? 'improves' : direction === 'negative' ? 'reduces' : 'unchanged'} by ${(magnitude * 100).toFixed(0)}%`;
        return { clusterId, label, direction: direction as 'positive' | 'negative' | 'neutral', magnitude, explanation };
    }).filter(d => d.magnitude > 0.02)
        .sort((a, b) => b.magnitude - a.magnitude);
}
