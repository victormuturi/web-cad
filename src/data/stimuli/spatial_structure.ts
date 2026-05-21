import type { StimulusData, EdgeDef, NodeDef } from './types';

const CLUSTER_ID = 'spatial_structure';
const THEME_COLOR = '#8b5cf6'; // Purple

const FACTORS = [
    { id: 'ss_grain', label: 'Urban Grain', members: ['ss_grain_parcel', 'ss_grain_block', 'ss_grain_footprint'] },
    { id: 'ss_morph', label: 'Morphology', members: ['ss_morph_density', 'ss_morph_height', 'ss_morph_coverage'] },
    { id: 'ss_conn', label: 'Connectivity', members: ['ss_conn_network', 'ss_conn_permeability', 'ss_conn_barriers'] },
];

// Lighter shades per factor for visual distinction
const FACTOR_COLORS: Record<string, string> = {
    ss_grain: '#a78bfa',
    ss_morph: '#8b5cf6',
    ss_conn: '#7c3aed',
};

const ALL_NODES: NodeDef[] = [
    // Tier 2: Factors (clusterId = themselves, as cluster hubs)
    ...FACTORS.map(f => ({ id: f.id, label: f.label, clusterId: f.id, parentId: CLUSTER_ID, tier: 2 as const, baseRadius: 36 })),

    // Tier 3: Subfactors — clusterId = their parent factor
    { id: 'ss_grain_parcel', label: 'Parcel Size', clusterId: 'ss_grain', parentId: 'ss_grain', tier: 3, baseRadius: 22 },
    { id: 'ss_grain_block', label: 'Block Size', clusterId: 'ss_grain', parentId: 'ss_grain', tier: 3, baseRadius: 22 },
    { id: 'ss_grain_footprint', label: 'Building Footprint', clusterId: 'ss_grain', parentId: 'ss_grain', tier: 3, baseRadius: 22 },

    { id: 'ss_morph_density', label: 'Density', clusterId: 'ss_morph', parentId: 'ss_morph', tier: 3, baseRadius: 24 },
    { id: 'ss_morph_height', label: 'Height', clusterId: 'ss_morph', parentId: 'ss_morph', tier: 3, baseRadius: 22 },
    { id: 'ss_morph_coverage', label: 'Coverage', clusterId: 'ss_morph', parentId: 'ss_morph', tier: 3, baseRadius: 20 },

    { id: 'ss_conn_network', label: 'Street Network', clusterId: 'ss_conn', parentId: 'ss_conn', tier: 3, baseRadius: 24 },
    { id: 'ss_conn_permeability', label: 'Permeability', clusterId: 'ss_conn', parentId: 'ss_conn', tier: 3, baseRadius: 22 },
    { id: 'ss_conn_barriers', label: 'Barriers', clusterId: 'ss_conn', parentId: 'ss_conn', tier: 3, baseRadius: 20 },
];

// Expert-based causal relationships within Spatial Structure
const EDGES: EdgeDef[] = [
    // Urban Grain → Morphology (reinforcing): Finer grain → higher coverage density
    { source: 'ss_grain_parcel', target: 'ss_morph_density', type: 'reinforcing', strength: 0.75 },
    // Block size shapes footprint coverage
    { source: 'ss_grain_block', target: 'ss_morph_coverage', type: 'causal', strength: 0.7 },
    // Footprint → Height (balancing): larger footprints tend toward lower heights (setback rules)
    { source: 'ss_grain_footprint', target: 'ss_morph_height', type: 'balancing', strength: 0.5 },

    // Connectivity → Morphology
    // Permeable networks allow higher density due to access distribution
    { source: 'ss_conn_permeability', target: 'ss_morph_density', type: 'reinforcing', strength: 0.65 },
    // Physical barriers fragment connectivity
    { source: 'ss_conn_barriers', target: 'ss_conn_permeability', type: 'inverse', strength: 0.8 },
    // Street network structure drives permeability
    { source: 'ss_conn_network', target: 'ss_conn_permeability', type: 'causal', strength: 0.85 },

    // Factor-level links (cluster summaries)
    { source: 'ss_grain', target: 'ss_morph', type: 'reinforcing', strength: 0.7 },
    { source: 'ss_conn', target: 'ss_morph', type: 'causal', strength: 0.6 },
    { source: 'ss_grain', target: 'ss_conn', type: 'causal', strength: 0.55 },
];

export const spatialStructureData: StimulusData = {
    id: CLUSTER_ID,
    label: 'Spatial Structure',
    description: 'The physical form and connectivity of the urban fabric — from grain to morphology.',
    clusterColors: Object.fromEntries(FACTORS.map(f => [f.id, FACTOR_COLORS[f.id] ?? THEME_COLOR])),
    clusters: FACTORS.map(f => ({ id: f.id, label: f.label, color: FACTOR_COLORS[f.id] ?? THEME_COLOR, members: f.members })),
    nodes: ALL_NODES,
    edges: EDGES,
    designGoals: ['Walkable Density', 'Fine-Grain Diversity', 'Network Permeability'],
    goalConfigs: {
        'Walkable Density': {
            focus: ['ss_morph_density', 'ss_conn_permeability', 'ss_grain_block'],
            weights: { ss_morph: 0.9, ss_conn: 0.8, ss_grain: 0.6 },
            path: ['ss_grain_block', 'ss_conn_permeability', 'ss_morph_density'],
        },
        'Fine-Grain Diversity': {
            focus: ['ss_grain_parcel', 'ss_grain_footprint', 'ss_morph_coverage'],
            weights: { ss_grain: 0.95, ss_morph: 0.7 },
            path: ['ss_grain_parcel', 'ss_grain_footprint', 'ss_morph_coverage'],
        },
    },
    dataModules: [
        { nodeId: 'ss_morph_density', label: 'Building Density Index', sources: ['OSM', 'Corine'] },
        { nodeId: 'ss_conn_network', label: 'Street Network Connectivity', sources: ['OSM'] },
    ],
};
