export type MassingArchetype =
    | 'tower'      // Single extrusion
    | 'podium_tower' // Large base + smaller tower
    | 'courtyard'  // Perimeter block with center void
    | 'wings'      // Multiple radiating blocks
    | 'slabs'      // Parallel linear blocks
    | 'cascade'    // Stepped blocks
    | 'perimeter'  // Aligned to site edges
    | 'scatter'    // Multiple small distributed blocks
    | 'porous'     // Grid with internal voids/corridors
    | 'stepped_adjacency' // Recedes from site neighbors
    | 'adjacency_buffer'  // Buffers noise/heat from specific edges
    | 'bridge'            // Spans across the site
    | 'finger'            // Multiple radiating spurs
    | 'topographic'       // Responds to site levels
    | 'canyon'            // Carved central corridor
    | 'podium_slab'       // Hybrid: Podium + Slab
    | 'courtyard_wings'   // Hybrid: Perimeter + Spurs
    | 'stepped_tower';    // Hybrid: Terraced verticals

export type FootprintShape = 'site_fit' | 'rectangular' | 'circular' | 'l_shape' | 'u_shape';
export type CirculationType = 'central_core' | 'perimeter_cores' | 'atrium' | 'distributed' | 'external';

export interface CirculationElement {
    type: 'elevator' | 'stairs' | 'ramp' | 'corridor';
    width: number;
    count: number;
    service_level: 'passenger' | 'freight' | 'fire';
}

export type GeometricOperationType =
    | 'lift'           // Raise the entire mass off the ground (creating pilotis/plaza)
    | 'rotate'         // Rotate the mass or part of it
    | 'step'           // Create terraces/steps
    | 'taper'          // Shrink the footprint as it goes up
    | 'shift'          // Horizontally offset a block/floor
    | 'void'           // Carve out a space (boolean subtract)
    | 'cantilever'     // Extend a part outward
    | 'twist'          // Rotate progressively (Rhino: Twist)
    | 'scale'          // Resize (Rhino: Scale/Scale1D)
    | 'chamfer'        // Corner treatment (Rhino: ChamferEdge)
    | 'slice'          // Cut with plane (Rhino: Slice)
    | 'fragment'       // Break into smaller units
    | 'disperse'       // Spread units horizontally
    | 'extrude'        // Offset outward for depth
    | 'landscape'      // Designate vegetation/green zone
    | 'access_path'    // Designate pedestrian/car path
    | 'loading_dock'   // Designate loading zone
    | 'shrink';        // Offset inwards (Rhino: Offset)

export interface GeometricOperation {
    type: GeometricOperationType;
    axis?: 'x' | 'y' | 'z';
    value?: number | string | any;    // Generic value (degrees, meters, ratio 0-1, or 'units'/'clusters')
    count?: number;    // For steps or repeated items
    target?: 'all' | 'top' | 'bottom' | 'middle' | 'base' | 'tower' | 'unit';
    description?: string; // e.g. "Lift for public plaza"
    space_description?: string; // e.g. "Public Plaza" or "Sky Garden" - specific name of the created space
}

export interface ProgramDelta {
    space_name: string;
    count_adjustment: number;
    reason?: string;
}

export interface EnvironmentalConstraints {
    solar_priority?: 'shade_over_gain' | 'maximize_gain' | 'neutral';
    ventilation?: 'maximize_cross' | 'shielded' | 'neutral';
    noise_buffering?: 'high' | 'medium' | 'low';
    privacy?: 'high' | 'medium' | 'low';
}

export interface SolverWeights {
    orientation_weight?: number; // 0-1
    void_alignment_weight?: number; // 0-1
    green_ratio_target?: number; // 0-1
    public_ground_ratio?: number; // 0-1
    coverage_target?: number;    // 0-1
}

export interface VolumetricStrategy {
    id: string;
    name: string;
    description: string; // The "poetic" description

    // The Deterministic Grammar
    archetype: MassingArchetype;
    footprint_shape?: FootprintShape;
    circulation_strategy?: CirculationType;
    operations: GeometricOperation[];

    // Constraints & Reasoning (The "Why")
    constraints: EnvironmentalConstraints;
    weights: SolverWeights;

    // Skin / Facade Strategy
    skin?: {
        type: 'fabric' | 'geometric' | 'parametric';
        pattern: 'voronoi' | 'diagonal' | 'perforated' | 'drape';
        opacity?: number;
        color_hex?: string;
    };

    // Program Changes
    program_adjustments: ProgramDelta[];

    // fallback / legacy params can go here if needed, but we try to avoid them
}

export interface AIStrategyResponse {
    typology_recommendation: string;
    typology_reasoning: string;
    strategies: VolumetricStrategy[];
}
