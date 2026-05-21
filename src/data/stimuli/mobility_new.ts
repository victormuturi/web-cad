import type { StimulusData, EdgeDef, NodeDef } from './types';

const CLUSTER_ID = 'mobility_accessibility';

const FACTORS = [
    { id: 'mob_transit', label: 'Transit System',          members: ['mob_transit_hierarchy', 'mob_transit_quality', 'mob_transit_intensity'] },
    { id: 'mob_peds',    label: 'Pedestrian Mobility',     members: ['mob_peds_walkability', 'mob_peds_corridors', 'mob_peds_sidewalks'] },
    { id: 'mob_veh',     label: 'Vehicular & Logistics',  members: ['mob_veh_hierarchy', 'mob_veh_freight', 'mob_veh_access'] },
];

const FACTOR_COLORS: Record<string, string> = {
    mob_transit: '#60a5fa',
    mob_peds:    '#3b82f6',
    mob_veh:     '#2563eb',
};

const ALL_NODES: NodeDef[] = [
    // Tier 2: Factors
    ...FACTORS.map(f => ({ id: f.id, label: f.label, clusterId: f.id, parentId: CLUSTER_ID, tier: 2 as const, baseRadius: 36 })),

    // Tier 3: Subfactors
    { id: 'mob_transit_hierarchy',  label: 'Rail/Metro/Bus Hierarchy',    clusterId: 'mob_transit', parentId: 'mob_transit', tier: 3, baseRadius: 24 },
    { id: 'mob_transit_quality',    label: 'Frequency & Service Quality', clusterId: 'mob_transit', parentId: 'mob_transit', tier: 3, baseRadius: 22 },
    { id: 'mob_transit_intensity',  label: 'Transfer Intensity',          clusterId: 'mob_transit', parentId: 'mob_transit', tier: 3, baseRadius: 20 },

    { id: 'mob_peds_walkability',   label: 'Walkability',                 clusterId: 'mob_peds', parentId: 'mob_peds', tier: 3, baseRadius: 24 },
    { id: 'mob_peds_corridors',     label: 'Pedestrian Corridors',        clusterId: 'mob_peds', parentId: 'mob_peds', tier: 3, baseRadius: 22 },
    { id: 'mob_peds_sidewalks',     label: 'Sidewalk Quality',            clusterId: 'mob_peds', parentId: 'mob_peds', tier: 3, baseRadius: 20 },

    { id: 'mob_veh_hierarchy',      label: 'Road Hierarchy',              clusterId: 'mob_veh', parentId: 'mob_veh', tier: 3, baseRadius: 22 },
    { id: 'mob_veh_freight',        label: 'Freight Travel',              clusterId: 'mob_veh', parentId: 'mob_veh', tier: 3, baseRadius: 20 },
    { id: 'mob_veh_access',         label: 'Delivery Access',             clusterId: 'mob_veh', parentId: 'mob_veh', tier: 3, baseRadius: 20 },
];

// Expert-based causal relationships within Mobility & Accessibility
const EDGES: EdgeDef[] = [
    // Transit → Pedestrian (reinforcing): Better transit generates pedestrian activity around nodes
    { source: 'mob_transit_hierarchy', target: 'mob_peds_walkability',  type: 'reinforcing', strength: 0.85 },
    { source: 'mob_transit_intensity', target: 'mob_peds_corridors',    type: 'causal',      strength: 0.75 },
    { source: 'mob_transit_quality',   target: 'mob_peds_sidewalks',    type: 'reinforcing', strength: 0.65 },

    // Pedestrian → Transit (reinforcing): High walkability increases transit ridership & system viability
    { source: 'mob_peds_walkability',  target: 'mob_transit_quality',   type: 'reinforcing', strength: 0.70 },
    { source: 'mob_peds_corridors',    target: 'mob_transit_intensity', type: 'reinforcing', strength: 0.60 },

    // Vehicular → Pedestrian (inverse): Car-dominated infrastructure competes with walking
    { source: 'mob_veh_hierarchy',     target: 'mob_peds_walkability',  type: 'inverse',     strength: 0.75 },
    { source: 'mob_veh_freight',       target: 'mob_peds_sidewalks',    type: 'inverse',     strength: 0.60 },
    { source: 'mob_veh_access',        target: 'mob_peds_corridors',    type: 'balancing',   strength: 0.55 },

    // Vehicular → Transit (balancing): More road capacity competes with transit investment
    { source: 'mob_veh_hierarchy',     target: 'mob_transit_hierarchy', type: 'balancing',   strength: 0.65 },

    // Internal Transit loops
    { source: 'mob_transit_hierarchy', target: 'mob_transit_intensity', type: 'causal',      strength: 0.80 },
    { source: 'mob_transit_quality',   target: 'mob_transit_intensity', type: 'reinforcing', strength: 0.70 },

    // Factor-level
    { source: 'mob_transit', target: 'mob_peds', type: 'reinforcing', strength: 0.80 },
    { source: 'mob_veh',     target: 'mob_peds', type: 'inverse',     strength: 0.70 },
    { source: 'mob_veh',     target: 'mob_transit', type: 'balancing', strength: 0.60 },
    { source: 'mob_peds',    target: 'mob_transit', type: 'reinforcing', strength: 0.65 }, // feedback loop
];

export const mobilityNewData: StimulusData = {
    id: CLUSTER_ID,
    label: 'Mobility & Accessibility',
    description: 'The flow of people and goods — transit, walking, and vehicular logistics in the urban system.',
    clusterColors: Object.fromEntries(FACTORS.map(f => [f.id, FACTOR_COLORS[f.id]])),
    clusters: FACTORS.map(f => ({ id: f.id, label: f.label, color: FACTOR_COLORS[f.id], members: f.members })),
    nodes: ALL_NODES,
    edges: EDGES,
    designGoals: ['Transit-First City', 'Pedestrian Priority', 'Logistics Efficiency'],
    goalConfigs: {
        'Transit-First City': {
            focus: ['mob_transit_hierarchy', 'mob_transit_quality', 'mob_peds_walkability'],
            weights: { mob_transit: 0.95, mob_peds: 0.75, mob_veh: 0.3 },
            path: ['mob_transit_hierarchy', 'mob_transit_quality', 'mob_peds_walkability'],
        },
        'Pedestrian Priority': {
            focus: ['mob_peds_walkability', 'mob_peds_corridors', 'mob_veh_hierarchy'],
            weights: { mob_peds: 0.95, mob_veh: 0.3, mob_transit: 0.70 },
            path: ['mob_peds_walkability', 'mob_peds_corridors', 'mob_veh_hierarchy'],
        },
    },
    dataModules: [
        { nodeId: 'mob_transit_hierarchy', label: 'GTFS Transit Analysis', sources: ['GTFS', 'OSM'] },
        { nodeId: 'mob_peds_walkability',  label: 'Walkability Score',     sources: ['OSM', 'Walk Score API'] },
        { nodeId: 'mob_veh_hierarchy',     label: 'Road Network Analysis', sources: ['OSM'] },
    ],
};
