import type { StimulusData, EdgeDef, NodeDef, GoalConfig } from './types';

const CLUSTER_COLORS: Record<string, string> = {
    mobility: '#3b82f6',    // Blue
    land: '#8b5cf6',        // Purple
    development: '#ec4899', // Pink
    program: '#10b981',     // Green
    social: '#f59e0b',       // Amber
    governance: '#06b6d4',   // Cyan
    environment: '#84cc16',  // Lime
};

const CLUSTERS = [
    { id: 'vd_mobility', label: 'Mobility', color: CLUSTER_COLORS.mobility, members: ['vd_accessibility', 'vd_commuter_flow', 'vd_walk_dist'] },
    { id: 'vd_land', label: 'Land', color: CLUSTER_COLORS.land, members: ['vd_land_value', 'vd_parcel_size'] },
    { id: 'vd_dev', label: 'Development', color: CLUSTER_COLORS.development, members: ['vd_dev_pressure', 'vd_dev_scale'] },
    { id: 'vd_prog', label: 'Program', color: CLUSTER_COLORS.program, members: ['vd_prog_div', 'vd_retail_struct', 'vd_food_type'] },
    { id: 'vd_social', label: 'Social', color: CLUSTER_COLORS.social, members: ['vd_pop_density', 'vd_user_demand', 'vd_housing_afford'] },
    { id: 'vd_gov', label: 'Governance', color: CLUSTER_COLORS.governance, members: ['vd_plan_control', 'vd_invest_priority'] },
    { id: 'vd_env', label: 'Environment', color: CLUSTER_COLORS.environment, members: ['vd_waterfront_prox', 'vd_flood_risk', 'vd_fire_risk'] },
];

const ALL_NODES: NodeDef[] = [
    // Tier 2: Clusters
    ...CLUSTERS.map(c => ({ id: c.id, label: c.label, clusterId: c.id, tier: 2 as const, baseRadius: 38 })),

    // Tier 3 nodes
    { id: 'vd_accessibility', label: 'Accessibility', clusterId: 'vd_mobility', tier: 3, baseRadius: 24 },
    { id: 'vd_commuter_flow', label: 'Commuter Flow', clusterId: 'vd_mobility', tier: 3, baseRadius: 22 },
    { id: 'vd_walk_dist', label: 'Walking Distance', clusterId: 'vd_mobility', tier: 3, baseRadius: 20 },
    
    { id: 'vd_land_value', label: 'Land Value', clusterId: 'vd_land', tier: 3, baseRadius: 24 },
    { id: 'vd_parcel_size', label: 'Parcel Size', clusterId: 'vd_land', tier: 3, baseRadius: 22 },
    
    { id: 'vd_dev_pressure', label: 'Development Pressure', clusterId: 'vd_dev', tier: 3, baseRadius: 24 },
    { id: 'vd_dev_scale', label: 'Development Scale', clusterId: 'vd_dev', tier: 3, baseRadius: 22 },
    
    { id: 'vd_prog_div', label: 'Program Diversity', clusterId: 'vd_prog', tier: 3, baseRadius: 22 },
    { id: 'vd_retail_struct', label: 'Retail Structure', clusterId: 'vd_prog', tier: 3, baseRadius: 20 },
    { id: 'vd_food_type', label: 'Food Supply Type', clusterId: 'vd_prog', tier: 3, baseRadius: 18 },
    
    { id: 'vd_pop_density', label: 'Population Density', clusterId: 'vd_social', tier: 3, baseRadius: 22 },
    { id: 'vd_user_demand', label: 'User Demand', clusterId: 'vd_social', tier: 3, baseRadius: 24 },
    { id: 'vd_housing_afford', label: 'Housing Affordability', clusterId: 'vd_social', tier: 3, baseRadius: 20 },
    
    { id: 'vd_plan_control', label: 'Planning Control', clusterId: 'vd_gov', tier: 3, baseRadius: 24 },
    { id: 'vd_invest_priority', label: 'Investment Priority', clusterId: 'vd_gov', tier: 3, baseRadius: 22 },
    
    { id: 'vd_waterfront_prox', label: 'Waterfront Proximity', clusterId: 'vd_env', tier: 3, baseRadius: 22 },
    { id: 'vd_flood_risk', label: 'Flood Risk', clusterId: 'vd_env', tier: 3, baseRadius: 22 },
    { id: 'vd_fire_risk', label: 'Fire Risk', clusterId: 'vd_env', tier: 3, baseRadius: 22 },
];

const EDGES: EdgeDef[] = [
    // ── [1] Waterfront Value Loop (R) ──
    { source: 'vd_waterfront_prox', target: 'vd_land_value', type: 'causal', strength: 0.8 },
    { source: 'vd_land_value', target: 'vd_dev_pressure', type: 'causal', strength: 0.85 },
    { source: 'vd_dev_pressure', target: 'vd_dev_scale', type: 'causal', strength: 0.9 },
    { source: 'vd_dev_scale', target: 'vd_user_demand', type: 'causal', strength: 0.8 },
    { source: 'vd_user_demand', target: 'vd_waterfront_prox', type: 'reinforcing', strength: 0.75 },

    // ── [2] Gateway Hub Loop (R) ──
    { source: 'vd_accessibility', target: 'vd_commuter_flow', type: 'causal', strength: 0.9 },
    { source: 'vd_commuter_flow', target: 'vd_user_demand', type: 'causal', strength: 0.85 },
    { source: 'vd_user_demand', target: 'vd_invest_priority', type: 'causal', strength: 0.9 },
    { source: 'vd_invest_priority', target: 'vd_accessibility', type: 'reinforcing', strength: 0.85 },

    // ── [3] Mega Development Loop (R) ──
    { source: 'vd_dev_scale', target: 'vd_land_value', type: 'causal', strength: 0.9 },
    { source: 'vd_land_value', target: 'vd_dev_pressure', type: 'causal', strength: 0.85 },
    { source: 'vd_dev_pressure', target: 'vd_dev_scale', type: 'reinforcing', strength: 0.9 },

    // ── [4] Office Demand Loop (R) ──
    { source: 'vd_accessibility', target: 'vd_land_value', type: 'causal', strength: 0.85 },
    { source: 'vd_land_value', target: 'vd_dev_scale', type: 'causal', strength: 0.8 },
    { source: 'vd_dev_scale', target: 'vd_user_demand', type: 'causal', strength: 0.85 },
    { source: 'vd_user_demand', target: 'vd_accessibility', type: 'reinforcing', strength: 0.75 },

    // ── [11] Flood Control Loop (B) ──
    { source: 'vd_flood_risk', target: 'vd_plan_control', type: 'causal', strength: 0.9 },
    { source: 'vd_plan_control', target: 'vd_dev_scale', type: 'inverse', strength: 0.85 },
    { source: 'vd_dev_scale', target: 'vd_flood_risk', type: 'balancing', strength: 0.8 },

    // ── [12] Fire Regulation Loop (B) ──
    { source: 'vd_fire_risk', target: 'vd_plan_control', type: 'causal', strength: 0.9 },
    { source: 'vd_plan_control', target: 'vd_dev_scale', type: 'inverse', strength: 0.85 },
    { source: 'vd_dev_scale', target: 'vd_fire_risk', type: 'balancing', strength: 0.8 },

    // ── [13] Infrastructure Stress Loop (B) ──
    { source: 'vd_pop_density', target: 'vd_user_demand', type: 'causal', strength: 0.85 },
    { source: 'vd_user_demand', target: 'vd_plan_control', type: 'causal', strength: 0.8 },
    { source: 'vd_plan_control', target: 'vd_dev_scale', type: 'inverse', strength: 0.9 },

    // ── [14] Land Price Correction Loop (B) ──
    { source: 'vd_land_value', target: 'vd_dev_pressure', type: 'causal', strength: 0.9 },
    { source: 'vd_dev_pressure', target: 'vd_dev_scale', type: 'causal', strength: 0.85 },
    { source: 'vd_dev_scale', target: 'vd_land_value', type: 'inverse', strength: 0.75 },

    // ── [15] Walkability Control Loop (B) ──
    { source: 'vd_walk_dist', target: 'vd_accessibility', type: 'inverse', strength: 0.85 },
    { source: 'vd_accessibility', target: 'vd_user_demand', type: 'causal', strength: 0.8 },
    { source: 'vd_user_demand', target: 'vd_dev_pressure', type: 'causal', strength: 0.75 },

    // ── [21] Smart City Loop (R) ──
    { source: 'vd_invest_priority', target: 'vd_accessibility', type: 'causal', strength: 0.85 },
    { source: 'vd_accessibility', target: 'vd_user_demand', type: 'causal', strength: 0.8 },
    { source: 'vd_user_demand', target: 'vd_invest_priority', type: 'reinforcing', strength: 0.9 },

    // ── [26] Mixed-use Loop (R) ──
    { source: 'vd_dev_scale', target: 'vd_prog_div', type: 'causal', strength: 0.85 },
    { source: 'vd_prog_div', target: 'vd_user_demand', type: 'causal', strength: 0.8 },
    { source: 'vd_user_demand', target: 'vd_dev_scale', type: 'reinforcing', strength: 0.85 },

    // ── [51] Crowding Loop (R) ──
    { source: 'vd_commuter_flow', target: 'vd_user_demand', type: 'causal', strength: 0.8 },
    { source: 'vd_user_demand', target: 'vd_commuter_flow', type: 'reinforcing', strength: 0.75 },

    // ── [54] Chain Store Loop (R) ──
    { source: 'vd_land_value', target: 'vd_retail_struct', type: 'causal', strength: 0.8 },
    { source: 'vd_retail_struct', target: 'vd_prog_div', type: 'inverse', strength: 0.85 },
    { source: 'vd_prog_div', target: 'vd_land_value', type: 'reinforcing', strength: 0.7 },

    // ── [98] Fragment Loss Loop (R) ──
    { source: 'vd_parcel_size', target: 'vd_prog_div', type: 'inverse', strength: 0.9 },
    { source: 'vd_prog_div', target: 'vd_user_demand', type: 'causal', strength: 0.8 },
    { source: 'vd_user_demand', target: 'vd_parcel_size', type: 'causal', strength: 0.85 },

    // ── [99] Fine Grain Survival Loop (R) ──
    { source: 'vd_parcel_size', target: 'vd_prog_div', type: 'inverse', strength: 0.95 },
    { source: 'vd_prog_div', target: 'vd_user_demand', type: 'causal', strength: 0.9 },
    { source: 'vd_user_demand', target: 'vd_parcel_size', type: 'inverse', strength: 0.85 },
];

const GOAL_CONFIG: Record<string, GoalConfig> = {
    'Urban Dynamics': {
        focus: ['vd_accessibility', 'vd_land_value', 'vd_dev_scale', 'vd_prog_div', 'vd_user_demand', 'vd_pop_density'],
        weights: { vd_accessibility: 0.9, vd_land_value: 0.95, vd_dev_scale: 0.85, vd_prog_div: 0.9, vd_user_demand: 0.9, vd_pop_density: 0.8 },
        path: ['vd_accessibility', 'vd_user_demand', 'vd_dev_pressure', 'vd_dev_scale', 'vd_land_value'],
    },
};

export const victorDynamicsData: StimulusData = {
    id: 'victor_dynamics',
    label: 'Urban Dynamics',
    description: 'Complex feedback loops of urban growth, value, and accessibility.',
    clusterColors: CLUSTER_COLORS,
    clusters: CLUSTERS,
    nodes: ALL_NODES,
    edges: EDGES,
    designGoals: Object.keys(GOAL_CONFIG),
    goalConfigs: GOAL_CONFIG,
    dataModules: [
        { nodeId: 'vd_accessibility', label: 'Mobility Index', sources: ['OSM Network', 'Transit APIs'] },
        { nodeId: 'vd_land_value', label: 'Property Values', sources: ['Zillow', 'Tax Assessment'] },
        { nodeId: 'vd_pop_density', label: 'Demographics', sources: ['Census Bureau'] },
    ],
};
