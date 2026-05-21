import type { StimulusData, EdgeDef, NodeDef, GoalConfig } from './types';

const CLUSTER_COLORS: Record<string, string> = {
    terrain: '#8b5cf6', // purple
    solar: '#facc15', // yellow
    wind: '#06b6d4', // cyan
    water: '#3b82f6', // blue
    microclimate: '#ef4444', // red
    vegetation: '#10b981', // green
    risk: '#f97316', // orange
    behavior: '#a3a3a3', // neutral gray
    design: '#6366f1', // indigo
};

const CLUSTERS = [
    { id: 'terrain', label: 'Terrain', color: CLUSTER_COLORS.terrain, members: ['n_topo', 'n_stability', 'n_soil', 'n_drainage'] },
    { id: 'solar', label: 'Solar Conditions', color: CLUSTER_COLORS.solar, members: ['n_sun_path', 'n_solar_int', 'n_shade'] },
    { id: 'wind', label: 'Wind', color: CLUSTER_COLORS.wind, members: ['n_wind_dir', 'n_wind_spd', 'n_wind_block'] },
    { id: 'water', label: 'Water', color: CLUSTER_COLORS.water, members: ['n_rainfall', 'n_flood_risk', 'n_water_table', 'n_runoff'] },
    { id: 'microclimate', label: 'Microclimate', color: CLUSTER_COLORS.microclimate, members: ['n_uhi', 'n_humidity', 'n_temp_var'] },
    { id: 'vegetation', label: 'Vegetation', color: CLUSTER_COLORS.vegetation, members: ['n_trees', 'n_ecosystem', 'n_biodiv'] },
    { id: 'risk', label: 'Environmental Risk', color: CLUSTER_COLORS.risk, members: ['n_seismic', 'n_landslide', 'n_surge', 'n_fire'] },
];

const ALL_NODES: NodeDef[] = [
    // tier 2 — cluster hubs
    ...CLUSTERS.map(c => ({ id: c.id, label: c.label, clusterId: c.id, tier: 2 as const, baseRadius: 36 })),

    // tier 3 — variables (Layer 1)
    // Terrain
    { id: 'n_topo', label: 'Topography', clusterId: 'terrain', tier: 3, baseRadius: 22 },
    { id: 'n_stability', label: 'Ground Stability', clusterId: 'terrain', tier: 3, baseRadius: 18 },
    { id: 'n_soil', label: 'Soil Type', clusterId: 'terrain', tier: 3, baseRadius: 16 },
    { id: 'n_drainage', label: 'Drainage Cond.', clusterId: 'terrain', tier: 3, baseRadius: 20 },
    // Solar
    { id: 'n_sun_path', label: 'Sun Path', clusterId: 'solar', tier: 3, baseRadius: 20 },
    { id: 'n_solar_int', label: 'Solar Intensity', clusterId: 'solar', tier: 3, baseRadius: 22 },
    { id: 'n_shade', label: 'Shade Patterns', clusterId: 'solar', tier: 3, baseRadius: 18 },
    // Wind
    { id: 'n_wind_dir', label: 'Prevailing Wind', clusterId: 'wind', tier: 3, baseRadius: 20 },
    { id: 'n_wind_spd', label: 'Wind Speed', clusterId: 'wind', tier: 3, baseRadius: 18 },
    { id: 'n_wind_block', label: 'Wind Corridors', clusterId: 'wind', tier: 3, baseRadius: 22 },
    // Water
    { id: 'n_rainfall', label: 'Rainfall Patterns', clusterId: 'water', tier: 3, baseRadius: 20 },
    { id: 'n_flood_risk', label: 'Flood Risk', clusterId: 'water', tier: 3, baseRadius: 24 },
    { id: 'n_water_table', label: 'Water Table', clusterId: 'water', tier: 3, baseRadius: 16 },
    { id: 'n_runoff', label: 'Runoff Flows', clusterId: 'water', tier: 3, baseRadius: 18 },
    // Microclimate
    { id: 'n_uhi', label: 'Urban Heat Island', clusterId: 'microclimate', tier: 3, baseRadius: 24 },
    { id: 'n_humidity', label: 'Humidity', clusterId: 'microclimate', tier: 3, baseRadius: 16 },
    { id: 'n_temp_var', label: 'Temp Variations', clusterId: 'microclimate', tier: 3, baseRadius: 18 },
    // Vegetation
    { id: 'n_trees', label: 'Existing Trees', clusterId: 'vegetation', tier: 3, baseRadius: 22 },
    { id: 'n_ecosystem', label: 'Natural Ecosystems', clusterId: 'vegetation', tier: 3, baseRadius: 20 },
    { id: 'n_biodiv', label: 'Biodiversity', clusterId: 'vegetation', tier: 3, baseRadius: 18 },
    // Risk
    { id: 'n_seismic', label: 'Seismic Risk', clusterId: 'risk', tier: 3, baseRadius: 20 },
    { id: 'n_landslide', label: 'Landslide Risk', clusterId: 'risk', tier: 3, baseRadius: 18 },
    { id: 'n_surge', label: 'Coastal Surge', clusterId: 'risk', tier: 3, baseRadius: 20 },
    { id: 'n_fire', label: 'Fire Risk', clusterId: 'risk', tier: 3, baseRadius: 18 },

    // tier 4 — behaviors / design extractions (Layer 2 & 5)
    { id: 'u_shade_occ', label: 'Occupy Shaded Areas', clusterId: 'behavior', tier: 4, baseRadius: 18 },
    { id: 'u_avoid_plaza', label: 'Avoid Open Plazas', clusterId: 'behavior', tier: 4, baseRadius: 16 },
    { id: 'u_night_act', label: 'Night-time Activity', clusterId: 'behavior', tier: 4, baseRadius: 20 },
    { id: 'u_tree_gather', label: 'Gathering Under Trees', clusterId: 'behavior', tier: 4, baseRadius: 18 },
    { id: 'u_walkability', label: 'Walkability', clusterId: 'behavior', tier: 4, baseRadius: 22 },

    { id: 'd_terraced', label: 'Terraced Buildings', clusterId: 'design', tier: 4, baseRadius: 20 },
    { id: 'd_elevated', label: 'Elevated Structures', clusterId: 'design', tier: 4, baseRadius: 22 },
    { id: 'd_arcades', label: 'Arcades / Overhangs', clusterId: 'design', tier: 4, baseRadius: 18 },
    { id: 'd_wind_buf', label: 'Wind Buffers', clusterId: 'design', tier: 4, baseRadius: 18 },
    { id: 'd_narrow_st', label: 'Narrow Shaded Streets', clusterId: 'design', tier: 4, baseRadius: 20 },
];

const EDGES: EdgeDef[] = [
    // Layer 3 - Internal Relationships
    { source: 'n_topo', target: 'n_drainage', type: 'causal', strength: 0.9 },
    { source: 'n_trees', target: 'n_uhi', type: 'balancing', strength: 0.8 },
    { source: 'n_runoff', target: 'n_humidity', type: 'causal', strength: 0.6 },
    { source: 'n_uhi', target: 'u_night_act', type: 'proxy', strength: 0.85 },
    { source: 'n_rainfall', target: 'n_runoff', type: 'causal', strength: 0.9 },
    { source: 'n_topo', target: 'n_landslide', type: 'reinforcing', strength: 0.75 },
    { source: 'n_trees', target: 'n_biodiv', type: 'reinforcing', strength: 0.85 },
    { source: 'n_solar_int', target: 'n_uhi', type: 'causal', strength: 0.8 },

    // Layer 2 - Evidence in Urban Behavior
    { source: 'n_solar_int', target: 'u_shade_occ', type: 'causal', strength: 0.9 },
    { source: 'n_wind_block', target: 'u_avoid_plaza', type: 'causal', strength: 0.8 },
    { source: 'n_uhi', target: 'u_night_act', type: 'causal', strength: 0.85 },
    { source: 'n_trees', target: 'u_tree_gather', type: 'causal', strength: 0.8 },
    { source: 'n_topo', target: 'u_walkability', type: 'inverse', strength: 0.75 },

    // Causal Chain Example
    { source: 'n_solar_int', target: 'n_shade', type: 'causal', strength: 0.95 },
    { source: 'n_shade', target: 'd_arcades', type: 'causal', strength: 0.8 },
    { source: 'd_arcades', target: 'u_walkability', type: 'reinforcing', strength: 0.85 },

    // Layer 5 - What the Designer Extracts
    { source: 'n_topo', target: 'd_terraced', type: 'causal', strength: 0.85 },
    { source: 'n_flood_risk', target: 'd_elevated', type: 'causal', strength: 0.9 },
    { source: 'n_wind_block', target: 'd_wind_buf', type: 'causal', strength: 0.8 },
    { source: 'n_uhi', target: 'd_narrow_st', type: 'causal', strength: 0.75 },
    { source: 'n_solar_int', target: 'd_arcades', type: 'causal', strength: 0.8 },
];

const GOAL_CONFIG: Record<string, GoalConfig> = {
    'Climate Adaptation': {
        focus: ['n_solar_int', 'n_uhi', 'n_trees', 'd_narrow_st', 'd_arcades', 'u_shade_occ'],
        weights: { n_solar_int: 0.9, n_uhi: 0.95, n_trees: 0.85, d_narrow_st: 0.8, d_arcades: 0.75, u_shade_occ: 0.8 },
        path: ['n_solar_int', 'n_uhi', 'd_narrow_st', 'u_shade_occ'],
    },
    'Resilience Planning': {
        focus: ['n_flood_risk', 'n_rainfall', 'n_runoff', 'n_drainage', 'd_elevated', 'n_surge'],
        weights: { n_flood_risk: 0.95, n_rainfall: 0.8, n_drainage: 0.85, d_elevated: 0.9, n_surge: 0.75, n_runoff: 0.8 },
        path: ['n_rainfall', 'n_runoff', 'n_flood_risk', 'd_elevated'],
    },
    'Topographic Massing': {
        focus: ['n_topo', 'n_drainage', 'n_stability', 'n_landslide', 'd_terraced', 'u_walkability'],
        weights: { n_topo: 0.95, n_stability: 0.85, n_landslide: 0.8, d_terraced: 0.9, u_walkability: 0.75, n_drainage: 0.7 },
        path: ['n_topo', 'n_stability', 'n_landslide', 'd_terraced'],
    },
    'Public Space Comfort': {
        focus: ['n_trees', 'u_tree_gather', 'n_wind_block', 'u_avoid_plaza', 'n_shade', 'u_night_act'],
        weights: { n_trees: 0.9, u_tree_gather: 0.85, n_wind_block: 0.8, u_avoid_plaza: 0.75, n_shade: 0.9, u_night_act: 0.8 },
        path: ['n_trees', 'n_shade', 'u_tree_gather', 'u_night_act'],
    },
};

const DATA_MODULES = [
    { nodeId: 'n_topo', label: 'Topography', sources: ['LiDAR Scans', 'USGS Elevation Data'] },
    { nodeId: 'n_flood_risk', label: 'Flood Zones', sources: ['FEMA Flood Maps', 'Hydrological Models'] },
    { nodeId: 'n_uhi', label: 'Surface Temperature', sources: ['Landsat Thermal', 'Local Sensors'] },
    { nodeId: 'n_trees', label: 'Tree Canopy', sources: ['Aerial Imagery', 'NDVI Analysis'] },
    { nodeId: 'n_wind_spd', label: 'Wind Patterns', sources: ['NOAA Weather Stations', 'CFD Sims'] },
    { nodeId: 'n_solar_int', label: 'Solar Radiation', sources: ['Solar Insolation Models', 'EPW Weather Data'] },
];

export const environmentalData: StimulusData = {
    id: 'environmental',
    label: 'Environmental Conditions',
    description: 'Physical environmental forces shaping spatial decisions.',
    clusterColors: CLUSTER_COLORS,
    clusters: CLUSTERS,
    nodes: ALL_NODES,
    edges: EDGES,
    designGoals: Object.keys(GOAL_CONFIG),
    goalConfigs: GOAL_CONFIG,
    dataModules: DATA_MODULES,
};
