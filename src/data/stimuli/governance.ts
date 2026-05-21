import type { StimulusData, EdgeDef, NodeDef } from './types';

const CLUSTER_ID = 'gov_institutions';

const FACTORS = [
    { id: 'gov_structure', label: 'Governance Structure', members: ['gov_auth', 'gov_agencies', 'gov_devs'] },
    { id: 'gov_policy', label: 'Planning Policy', members: ['gov_zoning', 'gov_redev_policy', 'gov_incentives', 'gov_reservation'] },
    { id: 'gov_history', label: 'Institutional History', members: ['gov_reforms', 'gov_postwar', 'gov_privatization'] },
];

const FACTOR_COLORS: Record<string, string> = {
    gov_structure: '#22d3ee',
    gov_policy:    '#06b6d4',
    gov_history:   '#0891b2',
};

const ALL_NODES: NodeDef[] = [
    // Tier 2: Factors
    ...FACTORS.map(f => ({ id: f.id, label: f.label, clusterId: f.id, parentId: CLUSTER_ID, tier: 2 as const, baseRadius: 36 })),

    // Tier 3: Subfactors
    { id: 'gov_auth',          label: 'Public Authorities',  clusterId: 'gov_structure', parentId: 'gov_structure', tier: 3, baseRadius: 22 },
    { id: 'gov_agencies',      label: 'Agencies',             clusterId: 'gov_structure', parentId: 'gov_structure', tier: 3, baseRadius: 20 },
    { id: 'gov_devs',          label: 'Private Developers',   clusterId: 'gov_structure', parentId: 'gov_structure', tier: 3, baseRadius: 20 },

    { id: 'gov_zoning',        label: 'Zoning Control',       clusterId: 'gov_policy', parentId: 'gov_policy', tier: 3, baseRadius: 24 },
    { id: 'gov_redev_policy',  label: 'Redevelopment Policy', clusterId: 'gov_policy', parentId: 'gov_policy', tier: 3, baseRadius: 22 },
    { id: 'gov_incentives',    label: 'Incentives',           clusterId: 'gov_policy', parentId: 'gov_policy', tier: 3, baseRadius: 20 },
    { id: 'gov_reservation',   label: 'Reservation Policy',   clusterId: 'gov_policy', parentId: 'gov_policy', tier: 3, baseRadius: 20 },

    { id: 'gov_reforms',       label: 'Major Reforms',        clusterId: 'gov_history', parentId: 'gov_history', tier: 3, baseRadius: 22 },
    { id: 'gov_postwar',       label: 'Post-war Decisions',   clusterId: 'gov_history', parentId: 'gov_history', tier: 3, baseRadius: 22 },
    { id: 'gov_privatization', label: 'Privatization Shifts', clusterId: 'gov_history', parentId: 'gov_history', tier: 3, baseRadius: 22 },
];

// Expert-based causal relationships within Governance & Institutions
const EDGES: EdgeDef[] = [
    // Institutional history → Governance Structure
    // Past reforms reshape the balance between public/private actors
    { source: 'gov_reforms',       target: 'gov_structure',     type: 'causal',       strength: 0.80 },
    { source: 'gov_postwar',       target: 'gov_auth',           type: 'reinforcing',  strength: 0.70 },
    { source: 'gov_privatization', target: 'gov_devs',           type: 'reinforcing',  strength: 0.85 },
    { source: 'gov_privatization', target: 'gov_auth',           type: 'inverse',      strength: 0.65 },

    // Governance Structure → Planning Policy
    // Who holds power determines what policies are enacted
    { source: 'gov_auth',    target: 'gov_zoning',       type: 'causal',      strength: 0.85 },
    { source: 'gov_auth',    target: 'gov_reservation',  type: 'causal',      strength: 0.75 },
    { source: 'gov_agencies', target: 'gov_incentives',  type: 'causal',      strength: 0.70 },
    { source: 'gov_devs',    target: 'gov_redev_policy', type: 'reinforcing', strength: 0.80 },

    // Planning Policy internal loops
    // Zoning controls redevelopment possibilities
    { source: 'gov_zoning',       target: 'gov_redev_policy',  type: 'balancing',   strength: 0.75 },
    { source: 'gov_incentives',   target: 'gov_redev_policy',  type: 'reinforcing', strength: 0.70 },
    { source: 'gov_reservation',  target: 'gov_zoning',        type: 'causal',      strength: 0.60 },

    // Factor-level
    { source: 'gov_history',   target: 'gov_structure', type: 'causal',      strength: 0.80 },
    { source: 'gov_structure', target: 'gov_policy',    type: 'causal',      strength: 0.85 },
];

export const governanceData: StimulusData = {
    id: CLUSTER_ID,
    label: 'Governance & Institutions',
    description: 'The political and policy frameworks that shape urban transformation over time.',
    clusterColors: Object.fromEntries(FACTORS.map(f => [f.id, FACTOR_COLORS[f.id]])),
    clusters: FACTORS.map(f => ({ id: f.id, label: f.label, color: FACTOR_COLORS[f.id], members: f.members })),
    nodes: ALL_NODES,
    edges: EDGES,
    designGoals: ['Policy Reform', 'Equitable Development', 'Public Ownership Retention'],
    goalConfigs: {
        'Policy Reform': {
            focus: ['gov_reforms', 'gov_zoning', 'gov_structure'],
            weights: { gov_history: 0.9, gov_structure: 0.85, gov_policy: 0.8 },
            path: ['gov_reforms', 'gov_structure', 'gov_zoning'],
        },
        'Equitable Development': {
            focus: ['gov_auth', 'gov_incentives', 'gov_reservation'],
            weights: { gov_policy: 0.9, gov_structure: 0.75 },
            path: ['gov_auth', 'gov_incentives', 'gov_reservation'],
        },
    },
    dataModules: [
        { nodeId: 'gov_zoning', label: 'Zoning Atlas', sources: ['Municipal GIS', 'OpenZoning'] },
        { nodeId: 'gov_reforms', label: 'Policy Timeline', sources: ['National Archives', 'LLM'] },
    ],
};
