import type { StimulusData, EdgeDef, NodeDef } from './types';

const CLUSTER_ID = 'land_development';

const FACTORS = [
    { id: 'land_ownership', label: 'Land Ownership', members: ['land_own_pattern', 'land_own_frag', 'land_own_type'] },
    { id: 'land_regime',    label: 'Development Regime', members: ['land_regime_cons', 'land_regime_freq', 'land_regime_assembly'] },
    { id: 'land_re',        label: 'Real Estate', members: ['land_re_value', 'land_re_finance', 'land_re_model'] },
];

const FACTOR_COLORS: Record<string, string> = {
    land_ownership: '#f472b6',
    land_regime:    '#ec4899',
    land_re:        '#db2777',
};

const ALL_NODES: NodeDef[] = [
    // Tier 2: Factors
    ...FACTORS.map(f => ({ id: f.id, label: f.label, clusterId: f.id, parentId: CLUSTER_ID, tier: 2 as const, baseRadius: 36 })),

    // Tier 3: Subfactors
    { id: 'land_own_pattern',         label: 'Ownership Pattern',        clusterId: 'land_ownership', parentId: 'land_ownership', tier: 3, baseRadius: 22 },
    { id: 'land_own_frag',            label: 'Parcel Fragmentation',      clusterId: 'land_ownership', parentId: 'land_ownership', tier: 3, baseRadius: 20 },
    { id: 'land_own_type',            label: 'Public vs Private',         clusterId: 'land_ownership', parentId: 'land_ownership', tier: 3, baseRadius: 22 },

    { id: 'land_regime_cons',         label: 'Incremental vs Consolidated', clusterId: 'land_regime', parentId: 'land_regime', tier: 3, baseRadius: 24 },
    { id: 'land_regime_freq',         label: 'Redevelopment Frequency',  clusterId: 'land_regime', parentId: 'land_regime', tier: 3, baseRadius: 22 },
    { id: 'land_regime_assembly',     label: 'Land Assembly',             clusterId: 'land_regime', parentId: 'land_regime', tier: 3, baseRadius: 22 },

    { id: 'land_re_value',            label: 'Land Value',                clusterId: 'land_re', parentId: 'land_re', tier: 3, baseRadius: 24 },
    { id: 'land_re_finance',          label: 'Finance',                   clusterId: 'land_re', parentId: 'land_re', tier: 3, baseRadius: 20 },
    { id: 'land_re_model',            label: 'Business Model',            clusterId: 'land_re', parentId: 'land_re', tier: 3, baseRadius: 20 },
];

// Expert-based causal relationships within Land & Property Development
const EDGES: EdgeDef[] = [
    // Ownership → Development Regime
    // Fragmented ownership makes land assembly very difficult
    { source: 'land_own_frag',       target: 'land_regime_assembly', type: 'inverse',     strength: 0.85 },
    // Ownership pattern shapes whether development is incremental or consolidated
    { source: 'land_own_pattern',    target: 'land_regime_cons',     type: 'causal',      strength: 0.80 },
    // Public ownership supports reservation and strategic land assembly
    { source: 'land_own_type',       target: 'land_regime_assembly', type: 'reinforcing', strength: 0.70 },

    // Development Regime → Real Estate
    // Higher redevelopment frequency drives land value up (speculation loop)
    { source: 'land_regime_freq',    target: 'land_re_value',        type: 'reinforcing', strength: 0.80 },
    // Consolidated assembly enables larger-scale finance vehicles
    { source: 'land_regime_assembly', target: 'land_re_finance',     type: 'causal',      strength: 0.75 },
    // Redevelopment approach shapes viable business models
    { source: 'land_regime_cons',    target: 'land_re_model',        type: 'causal',      strength: 0.70 },

    // Real Estate feedback loops
    // Rising land value can trigger further fragmentation (heirs sell off parcels)
    { source: 'land_re_value',       target: 'land_own_frag',        type: 'reinforcing', strength: 0.55 },
    // Finance availability drives redevelopment frequency
    { source: 'land_re_finance',     target: 'land_regime_freq',     type: 'reinforcing', strength: 0.75 },
    // Business model choice affects finance options (e.g. REITs vs family)
    { source: 'land_re_model',       target: 'land_re_finance',      type: 'causal',      strength: 0.70 },

    // Factor-level
    { source: 'land_ownership', target: 'land_regime', type: 'causal',      strength: 0.80 },
    { source: 'land_regime',    target: 'land_re',     type: 'reinforcing', strength: 0.75 },
    { source: 'land_re',        target: 'land_regime', type: 'reinforcing', strength: 0.55 }, // feedback
];

export const landDevelopmentData: StimulusData = {
    id: CLUSTER_ID,
    label: 'Land & Property Development',
    description: 'The economic and legal mechanics of land transformation — from ownership to value capture.',
    clusterColors: Object.fromEntries(FACTORS.map(f => [f.id, FACTOR_COLORS[f.id]])),
    clusters: FACTORS.map(f => ({ id: f.id, label: f.label, color: FACTOR_COLORS[f.id], members: f.members })),
    nodes: ALL_NODES,
    edges: EDGES,
    designGoals: ['Affordable Land Access', 'Anti-Speculation', 'Community Land Trust'],
    goalConfigs: {
        'Affordable Land Access': {
            focus: ['land_own_type', 'land_re_value', 'land_regime_assembly'],
            weights: { land_ownership: 0.9, land_re: 0.85, land_regime: 0.7 },
            path: ['land_own_type', 'land_regime_assembly', 'land_re_value'],
        },
        'Anti-Speculation': {
            focus: ['land_re_value', 'land_regime_freq', 'land_own_frag'],
            weights: { land_re: 0.95, land_regime: 0.80 },
            path: ['land_re_value', 'land_regime_freq', 'land_own_frag'],
        },
    },
    dataModules: [
        { nodeId: 'land_re_value', label: 'Land Value Index', sources: ['Cadaster', 'OpenStreetMap', 'LLM'] },
        { nodeId: 'land_own_frag', label: 'Parcel Fragmentation Analysis', sources: ['Cadaster'] },
    ],
};
