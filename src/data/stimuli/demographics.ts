import type { StimulusData, EdgeDef, NodeDef, GoalConfig } from './types';

const CLUSTER_COLORS: Record<string, string> = {
    population: '#3b82f6',
    age: '#8b5cf6',
    household: '#ec4899',
    economics: '#10b981',
    education: '#06b6d4',
    migration: '#ef4444',
    class: '#f59e0b',
    behavior: '#a3a3a3',
    pressure: '#6366f1',
};

const CLUSTERS = [
    { id: 'population', label: 'Population', color: CLUSTER_COLORS.population, members: ['n_pop_size', 'n_density', 'n_growth'] },
    { id: 'age', label: 'Age', color: CLUSTER_COLORS.age, members: ['n_age_dist', 'n_youth', 'n_elderly'] },
    { id: 'household', label: 'Household', color: CLUSTER_COLORS.household, members: ['n_hh_size', 'n_hh_type'] },
    { id: 'economics', label: 'Economics', color: CLUSTER_COLORS.economics, members: ['n_income', 'n_emp_type', 'n_emp_stab'] },
    { id: 'education', label: 'Education', color: CLUSTER_COLORS.education, members: ['n_edu_level', 'n_literacy'] },
    { id: 'migration', label: 'Migration', color: CLUSTER_COLORS.migration, members: ['n_migrate', 'n_culture'] },
    { id: 'class', label: 'Social Class', color: CLUSTER_COLORS.class, members: ['n_class', 'n_mobility'] },
];

const ALL_NODES: NodeDef[] = [
    // tier 2 — cluster hubs
    ...CLUSTERS.map(c => ({ id: c.id, label: c.label, clusterId: c.id, tier: 2 as const, baseRadius: 38 })),
    // tier 3 — variables
    { id: 'n_pop_size', label: 'Population Size', clusterId: 'population', tier: 3, baseRadius: 18 },
    { id: 'n_density', label: 'Density', clusterId: 'population', tier: 3, baseRadius: 24 },
    { id: 'n_growth', label: 'Growth Rate', clusterId: 'population', tier: 3, baseRadius: 16 },
    { id: 'n_age_dist', label: 'Age Distribution', clusterId: 'age', tier: 3, baseRadius: 22 },
    { id: 'n_youth', label: 'Youth Share', clusterId: 'age', tier: 3, baseRadius: 16 },
    { id: 'n_elderly', label: 'Elderly Share', clusterId: 'age', tier: 3, baseRadius: 16 },
    { id: 'n_hh_size', label: 'Household Size', clusterId: 'household', tier: 3, baseRadius: 20 },
    { id: 'n_hh_type', label: 'Household Type', clusterId: 'household', tier: 3, baseRadius: 16 },
    { id: 'n_income', label: 'Income Level', clusterId: 'economics', tier: 3, baseRadius: 24 },
    { id: 'n_emp_type', label: 'Employment Type', clusterId: 'economics', tier: 3, baseRadius: 18 },
    { id: 'n_emp_stab', label: 'Emp. Stability', clusterId: 'economics', tier: 3, baseRadius: 16 },
    { id: 'n_edu_level', label: 'Education Level', clusterId: 'education', tier: 3, baseRadius: 20 },
    { id: 'n_literacy', label: 'Literacy Rate', clusterId: 'education', tier: 3, baseRadius: 16 },
    { id: 'n_migrate', label: 'Migration Flow', clusterId: 'migration', tier: 3, baseRadius: 22 },
    { id: 'n_culture', label: 'Cultural Mix', clusterId: 'migration', tier: 3, baseRadius: 18 },
    { id: 'n_class', label: 'Social Class', clusterId: 'class', tier: 3, baseRadius: 18 },
    { id: 'n_mobility', label: 'Social Mobility', clusterId: 'class', tier: 3, baseRadius: 16 },
    // tier 4 — behaviors / pressures
    { id: 'u_street', label: 'Street Intensity', clusterId: 'behavior', tier: 4, baseRadius: 20 },
    { id: 'u_crowding', label: 'Crowding', clusterId: 'behavior', tier: 4, baseRadius: 18 },
    { id: 'u_playground', label: 'Playground Use', clusterId: 'behavior', tier: 4, baseRadius: 16 },
    { id: 'u_nightlife', label: 'Nightlife', clusterId: 'behavior', tier: 4, baseRadius: 16 },
    { id: 'u_shared_hsg', label: 'Shared Housing', clusterId: 'behavior', tier: 4, baseRadius: 18 },
    { id: 'u_mobility', label: 'Daily Mobility', clusterId: 'behavior', tier: 4, baseRadius: 20 },
    { id: 'u_informal', label: 'Informal Settlements', clusterId: 'pressure', tier: 4, baseRadius: 22 },
    { id: 'sp_housing', label: 'Housing Demand', clusterId: 'pressure', tier: 4, baseRadius: 24 },
    { id: 'sp_subdiv', label: 'Unit Subdivision', clusterId: 'pressure', tier: 4, baseRadius: 18 },
    { id: 'sp_transit', label: 'Transit Pressure', clusterId: 'pressure', tier: 4, baseRadius: 18 },
];

const EDGES: EdgeDef[] = [
    { source: 'n_pop_size', target: 'n_density', type: 'causal', strength: 0.8 },
    { source: 'n_density', target: 'n_hh_size', type: 'reinforcing', strength: 0.7 },
    { source: 'n_income', target: 'n_edu_level', type: 'reinforcing', strength: 0.65 },
    { source: 'n_migrate', target: 'n_culture', type: 'reinforcing', strength: 0.85 },
    { source: 'n_income', target: 'n_hh_size', type: 'inverse', strength: 0.6 },
    { source: 'n_class', target: 'n_income', type: 'proxy', strength: 0.7 },
    { source: 'n_emp_stab', target: 'n_income', type: 'causal', strength: 0.75 },
    { source: 'n_emp_type', target: 'n_emp_stab', type: 'causal', strength: 0.55 },
    { source: 'n_density', target: 'u_street', type: 'causal', strength: 0.9 },
    { source: 'n_density', target: 'u_crowding', type: 'causal', strength: 0.85 },
    { source: 'n_age_dist', target: 'u_playground', type: 'causal', strength: 0.8 },
    { source: 'n_youth', target: 'u_nightlife', type: 'causal', strength: 0.7 },
    { source: 'n_hh_size', target: 'u_shared_hsg', type: 'causal', strength: 0.85 },
    { source: 'n_emp_type', target: 'u_mobility', type: 'causal', strength: 0.75 },
    { source: 'n_migrate', target: 'u_informal', type: 'causal', strength: 0.9 },
    { source: 'n_density', target: 'sp_housing', type: 'causal', strength: 0.9 },
    { source: 'u_informal', target: 'sp_subdiv', type: 'causal', strength: 0.85 },
    { source: 'sp_subdiv', target: 'n_hh_size', type: 'reinforcing', strength: 0.7 },
    { source: 'n_emp_type', target: 'sp_transit', type: 'causal', strength: 0.7 },
    { source: 'sp_housing', target: 'sp_subdiv', type: 'causal', strength: 0.7 },
];

const GOAL_CONFIG: Record<string, GoalConfig> = {
    'Housing Typology': {
        focus: ['n_density', 'n_hh_size', 'n_hh_type', 'n_income', 'n_migrate', 'u_informal', 'sp_housing', 'sp_subdiv'],
        weights: { n_density: 0.95, n_hh_size: 0.9, n_income: 0.75, n_migrate: 0.85, u_informal: 0.8, sp_housing: 0.9, sp_subdiv: 0.75, n_hh_type: 0.6 },
        path: ['n_migrate', 'u_informal', 'sp_housing', 'sp_subdiv', 'n_hh_size'],
    },
    'Program Distribution': {
        focus: ['n_age_dist', 'n_youth', 'n_elderly', 'n_edu_level', 'u_playground', 'n_income'],
        weights: { n_age_dist: 0.9, n_youth: 0.8, n_elderly: 0.75, n_edu_level: 0.7, u_playground: 0.8, n_income: 0.6 },
        path: ['n_age_dist', 'n_youth', 'u_playground', 'n_edu_level'],
    },
    'Public Space Design': {
        focus: ['n_age_dist', 'n_youth', 'n_elderly', 'u_playground', 'u_street', 'u_nightlife', 'n_density'],
        weights: { n_age_dist: 0.85, n_youth: 0.8, n_density: 0.75, u_playground: 0.9, u_street: 0.85, u_nightlife: 0.7, n_elderly: 0.65 },
        path: ['n_density', 'u_street', 'n_age_dist', 'u_playground'],
    },
    'Mobility Planning': {
        focus: ['n_emp_type', 'n_emp_stab', 'u_mobility', 'sp_transit', 'n_density', 'n_income'],
        weights: { n_emp_type: 0.9, n_emp_stab: 0.7, u_mobility: 0.95, sp_transit: 0.85, n_density: 0.7, n_income: 0.6 },
        path: ['n_emp_type', 'u_mobility', 'sp_transit'],
    },
    'Economic Activity': {
        focus: ['n_income', 'n_emp_type', 'n_emp_stab', 'n_class', 'n_edu_level', 'n_literacy'],
        weights: { n_income: 0.95, n_emp_type: 0.85, n_emp_stab: 0.8, n_class: 0.7, n_edu_level: 0.75, n_literacy: 0.6 },
        path: ['n_edu_level', 'n_emp_type', 'n_emp_stab', 'n_income'],
    },
    'Density Strategy': {
        focus: ['n_density', 'n_pop_size', 'n_growth', 'u_crowding', 'u_street', 'sp_housing', 'n_hh_size'],
        weights: { n_density: 0.95, n_pop_size: 0.85, n_growth: 0.8, u_crowding: 0.85, u_street: 0.8, sp_housing: 0.75, n_hh_size: 0.7 },
        path: ['n_growth', 'n_pop_size', 'n_density', 'u_crowding', 'sp_housing'],
    },
};

const DATA_MODULES = [
    { nodeId: 'n_density', label: 'Population Density', sources: ['Census Data', 'Satellite Estimate', 'Mobile Activity'] },
    { nodeId: 'n_hh_size', label: 'Household Size', sources: ['Household Survey', 'Municipal Records'] },
    { nodeId: 'n_income', label: 'Income Level', sources: ['Household Income Survey', 'Employment Data'] },
    { nodeId: 'n_edu_level', label: 'Education Level', sources: ['National Education Stats', 'School Enrollment'] },
    { nodeId: 'n_migrate', label: 'Migration Flow', sources: ['Migration Registry', 'Mobile Network', 'Satellite'] },
    { nodeId: 'n_emp_type', label: 'Employment Type', sources: ['Labor Force Survey', 'Business Registry'] },
    { nodeId: 'n_pop_size', label: 'Population Size', sources: ['Census Data', 'Urban Atlas'] },
    { nodeId: 'n_age_dist', label: 'Age Distribution', sources: ['Census Demographic Table', 'Population Registry'] },
    { nodeId: 'u_informal', label: 'Informal Settlements', sources: ['Satellite Imagery', 'OSM Mapping', 'Field Survey'] },
    { nodeId: 'sp_housing', label: 'Housing Demand', sources: ['Housing Authority Data', 'Real Estate Index'] },
];

export const demographicsData: StimulusData = {
    id: 'demographics',
    label: 'Demographics',
    description: 'Social and demographic forces shaping urban density.',
    clusterColors: CLUSTER_COLORS,
    clusters: CLUSTERS,
    nodes: ALL_NODES,
    edges: EDGES,
    designGoals: Object.keys(GOAL_CONFIG),
    goalConfigs: GOAL_CONFIG,
    dataModules: DATA_MODULES,
};
