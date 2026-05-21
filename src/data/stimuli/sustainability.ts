import type { StimulusData, EdgeDef, NodeDef, GoalConfig } from './types';

const CLUSTER_COLORS: Record<string, string> = {
    energy: '#f59e0b',       // Amber
    water: '#3b82f6',        // Blue
    climate: '#ef4444',      // Red
    material: '#8b5cf6',     // Purple
    ecology: '#10b981',      // Green
    waste: '#84cc16',        // Lime
    resource: '#06b6d4',     // Cyan
    resilience: '#6366f1',   // Indigo
    urban_behavior: '#a3a3a3',// Gray (Tier 4)
    pressure: '#14b8a6',      // Teal (Tier 4)
};

const CLUSTERS = [
    { id: 's_energy', label: 'Energy Systems', color: CLUSTER_COLORS.energy, members: ['s_bldg_eng', 's_solar_exp', 's_ren_eng', 's_grid_inf', 's_pass_eng'] },
    { id: 's_water', label: 'Water Systems', color: CLUSTER_COLORS.water, members: ['s_rain_col', 's_drain_cap', 's_flood_rsk', 's_greywtr', 's_irrigation'] },
    { id: 's_climate', label: 'Climate Response', color: CLUSTER_COLORS.climate, members: ['s_heat_isl', 's_wind_flow', 's_sol_gain', 's_shade_cov', 's_therm_comf'] },
    { id: 's_material', label: 'Material Lifecycle', color: CLUSTER_COLORS.material, members: ['s_mat_dur', 's_emb_carb', 's_recycle', 's_loc_mat', 's_const_wst'] },
    { id: 's_ecol', label: 'Urban Ecology', color: CLUSTER_COLORS.ecology, members: ['s_tree_can', 's_biodiv', 's_grn_cor', 's_soil_hlt', 's_habitat'] },
    { id: 's_waste', label: 'Waste Systems', color: CLUSTER_COLORS.waste, members: ['s_wst_gen', 's_rcy_inf', 's_compost', 's_wst_col'] },
    { id: 's_resource', label: 'Resource Efficiency', color: CLUSTER_COLORS.resource, members: ['s_land_use', 's_den_eff', 's_inf_share', 's_mix_use'] },
    { id: 's_resil', label: 'Env. Resilience', color: CLUSTER_COLORS.resilience, members: ['s_fld_adapt', 's_heat_adapt', 's_disast_pr', 's_red_inf'] },
];

const ALL_NODES: NodeDef[] = [
    // Tier 2: Clusters
    ...CLUSTERS.map(c => ({ id: c.id, label: c.label, clusterId: c.id, tier: 2 as const, baseRadius: 38 })),

    // Tier 3: Energy Systems
    { id: 's_bldg_eng', label: 'Building Energy Demand', clusterId: 's_energy', tier: 3, baseRadius: 24 },
    { id: 's_solar_exp', label: 'Solar Exposure', clusterId: 's_energy', tier: 3, baseRadius: 22 },
    { id: 's_ren_eng', label: 'Renewable Production', clusterId: 's_energy', tier: 3, baseRadius: 20 },
    { id: 's_grid_inf', label: 'Grid Infrastructure', clusterId: 's_energy', tier: 3, baseRadius: 18 },
    { id: 's_pass_eng', label: 'Passive Strategies', clusterId: 's_energy', tier: 3, baseRadius: 20 },

    // Tier 3: Water Systems
    { id: 's_rain_col', label: 'Rainwater Collection', clusterId: 's_water', tier: 3, baseRadius: 18 },
    { id: 's_drain_cap', label: 'Drainage Capacity', clusterId: 's_water', tier: 3, baseRadius: 22 },
    { id: 's_flood_rsk', label: 'Flood Risk', clusterId: 's_water', tier: 3, baseRadius: 24 },
    { id: 's_greywtr', label: 'Greywater Reuse', clusterId: 's_water', tier: 3, baseRadius: 16 },
    { id: 's_irrigation', label: 'Irrigation Systems', clusterId: 's_water', tier: 3, baseRadius: 16 },

    // Tier 3: Climate Response
    { id: 's_heat_isl', label: 'Heat Island Effect', clusterId: 's_climate', tier: 3, baseRadius: 24 },
    { id: 's_wind_flow', label: 'Wind Flow', clusterId: 's_climate', tier: 3, baseRadius: 20 },
    { id: 's_sol_gain', label: 'Solar Gain', clusterId: 's_climate', tier: 3, baseRadius: 22 },
    { id: 's_shade_cov', label: 'Shade Coverage', clusterId: 's_climate', tier: 3, baseRadius: 22 },
    { id: 's_therm_comf', label: 'Thermal Comfort', clusterId: 's_climate', tier: 3, baseRadius: 24 },

    // Tier 3: Material Lifecycle
    { id: 's_mat_dur', label: 'Material Durability', clusterId: 's_material', tier: 3, baseRadius: 18 },
    { id: 's_emb_carb', label: 'Embodied Carbon', clusterId: 's_material', tier: 3, baseRadius: 24 },
    { id: 's_recycle', label: 'Recyclability', clusterId: 's_material', tier: 3, baseRadius: 16 },
    { id: 's_loc_mat', label: 'Local Material Use', clusterId: 's_material', tier: 3, baseRadius: 20 },
    { id: 's_const_wst', label: 'Construction Waste', clusterId: 's_material', tier: 3, baseRadius: 22 },

    // Tier 3: Urban Ecology
    { id: 's_tree_can', label: 'Tree Canopy', clusterId: 's_ecol', tier: 3, baseRadius: 24 },
    { id: 's_biodiv', label: 'Biodiversity', clusterId: 's_ecol', tier: 3, baseRadius: 20 },
    { id: 's_grn_cor', label: 'Green Corridors', clusterId: 's_ecol', tier: 3, baseRadius: 22 },
    { id: 's_soil_hlt', label: 'Soil Health', clusterId: 's_ecol', tier: 3, baseRadius: 18 },
    { id: 's_habitat', label: 'Habitat Presence', clusterId: 's_ecol', tier: 3, baseRadius: 20 },

    // Tier 3: Waste Systems
    { id: 's_wst_gen', label: 'Waste Generation', clusterId: 's_waste', tier: 3, baseRadius: 24 },
    { id: 's_rcy_inf', label: 'Recycling Infra', clusterId: 's_waste', tier: 3, baseRadius: 20 },
    { id: 's_compost', label: 'Composting Systems', clusterId: 's_waste', tier: 3, baseRadius: 16 },
    { id: 's_wst_col', label: 'Waste Collection', clusterId: 's_waste', tier: 3, baseRadius: 18 },

    // Tier 3: Resource Efficiency
    { id: 's_land_use', label: 'Land Use Efficiency', clusterId: 's_resource', tier: 3, baseRadius: 22 },
    { id: 's_den_eff', label: 'Density Efficiency', clusterId: 's_resource', tier: 3, baseRadius: 24 },
    { id: 's_inf_share', label: 'Infrastructure Sharing', clusterId: 's_resource', tier: 3, baseRadius: 18 },
    { id: 's_mix_use', label: 'Mixed Use Dev.', clusterId: 's_resource', tier: 3, baseRadius: 22 },

    // Tier 3: Environmental Resilience
    { id: 's_fld_adapt', label: 'Flood Adaptation', clusterId: 's_resil', tier: 3, baseRadius: 22 },
    { id: 's_heat_adapt', label: 'Heat Adaptation', clusterId: 's_resil', tier: 3, baseRadius: 20 },
    { id: 's_disast_pr', label: 'Disaster Preparedness', clusterId: 's_resil', tier: 3, baseRadius: 24 },
    { id: 's_red_inf', label: 'Redundant Infra', clusterId: 's_resil', tier: 3, baseRadius: 20 },

    // Tier 4: Urban Behaviors
    { id: 'u_slr_adopt', label: 'Rooftop Solar Adoption', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_eff_bldg', label: 'Energy-Efficient Bldgs', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_strm_mgmt', label: 'Stormwater Mgmt', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_wtr_reuse', label: 'Water Reuse Systems', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_shd_gath', label: 'Shaded Gathering', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_seas_out', label: 'Seasonal Outdoor Use', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_bldg_mnt', label: 'Bldg Maintenance Patterns', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_reuse_cult', label: 'Reuse Culture', clusterId: 'urban_behavior', tier: 4, baseRadius: 16 },
    { id: 'u_nat_use', label: 'Recreational Nature Use', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_cool_zon', label: 'Cooling Zones', clusterId: 'urban_behavior', tier: 4, baseRadius: 24 },
    { id: 'u_wst_sort', label: 'Waste Sorting', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_inf_rcy', label: 'Informal Recycling', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_comp_liv', label: 'Compact Living', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_red_trv', label: 'Reduced Travel Dist.', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_emg_shlt', label: 'Emergency Sheltering', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_adpt_use', label: 'Adaptive Bldg Use', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_carb_em', label: 'Carbon Emissions', clusterId: 'urban_behavior', tier: 4, baseRadius: 24 },

    // Tier 4: Design Pressures
    { id: 'p_cooling', label: 'Cooling Pressure', clusterId: 'pressure', tier: 4, baseRadius: 24 },
    { id: 'p_water', label: 'Water Mgmt Pressure', clusterId: 'pressure', tier: 4, baseRadius: 22 },
    { id: 'p_energy', label: 'Energy Eff. Pressure', clusterId: 'pressure', tier: 4, baseRadius: 24 },
    { id: 'p_ecology', label: 'Ecological Pressure', clusterId: 'pressure', tier: 4, baseRadius: 22 },
];

const EDGES: EdgeDef[] = [
    // Causal
    { source: 's_tree_can', target: 's_heat_isl', type: 'inverse', strength: 0.9 },
    { source: 's_heat_isl', target: 's_therm_comf', type: 'inverse', strength: 0.85 },
    { source: 's_therm_comf', target: 'u_seas_out', type: 'causal', strength: 0.8 },

    { source: 's_mix_use', target: 'u_red_trv', type: 'causal', strength: 0.9 },
    { source: 'u_red_trv', target: 'u_carb_em', type: 'inverse', strength: 0.95 },

    { source: 's_solar_exp', target: 'u_slr_adopt', type: 'causal', strength: 0.85 },
    { source: 's_solar_exp', target: 's_sol_gain', type: 'causal', strength: 0.8 },

    // Inverse
    // Using simple proxy structure for IMPERMEABLE instead of creating new node. Poor drainage -> flood
    { source: 's_drain_cap', target: 's_flood_rsk', type: 'inverse', strength: 0.9 },

    // Reinforcing
    { source: 's_grn_cor', target: 'u_cool_zon', type: 'reinforcing', strength: 0.85 },
    { source: 'u_cool_zon', target: 'u_nat_use', type: 'reinforcing', strength: 0.8 },
    { source: 'u_nat_use', target: 's_grn_cor', type: 'reinforcing', strength: 0.7 },

    // Pressures
    { source: 's_heat_isl', target: 'p_cooling', type: 'causal', strength: 0.95 },
    { source: 's_solar_exp', target: 'p_cooling', type: 'causal', strength: 0.85 },

    { source: 's_flood_rsk', target: 'p_water', type: 'causal', strength: 0.95 },
    { source: 's_drain_cap', target: 'p_water', type: 'inverse', strength: 0.85 }, // Note target is p_water which represents stormwater

    { source: 's_bldg_eng', target: 'p_energy', type: 'causal', strength: 0.9 },
    { source: 's_sol_gain', target: 'p_energy', type: 'causal', strength: 0.8 },
    { source: 's_heat_isl', target: 'p_energy', type: 'causal', strength: 0.75 },

    { source: 's_biodiv', target: 'p_ecology', type: 'inverse', strength: 0.9 },
    { source: 's_habitat', target: 'p_ecology', type: 'inverse', strength: 0.95 },
];

const GOAL_CONFIG: Record<string, GoalConfig> = {
    'Public Space Design': {
        focus: ['s_tree_can', 's_shade_cov', 's_heat_isl', 'u_cool_zon', 'p_cooling', 's_therm_comf'],
        weights: { s_tree_can: 0.95, s_shade_cov: 0.9, s_heat_isl: 0.85, u_cool_zon: 0.9, p_cooling: 0.95, s_therm_comf: 0.9 },
        path: ['s_tree_can', 's_heat_isl', 'p_cooling', 'u_cool_zon'],
    },
    'Building Placement': {
        focus: ['s_solar_exp', 's_sol_gain', 's_wind_flow', 's_bldg_eng', 'p_energy', 's_pass_eng'],
        weights: { s_solar_exp: 0.95, s_sol_gain: 0.9, s_wind_flow: 0.8, s_bldg_eng: 0.85, p_energy: 0.9, s_pass_eng: 0.85 },
        path: ['s_solar_exp', 's_sol_gain', 's_bldg_eng', 'p_energy', 's_pass_eng'],
    },
    'Density Strategy': {
        focus: ['s_mix_use', 's_den_eff', 'u_comp_liv', 'u_red_trv', 'u_carb_em', 's_inf_share'],
        weights: { s_mix_use: 0.9, s_den_eff: 0.95, u_comp_liv: 0.85, u_red_trv: 0.95, u_carb_em: 0.9, s_inf_share: 0.8 },
        path: ['s_mix_use', 'u_comp_liv', 'u_red_trv', 'u_carb_em'],
    },
    'Housing Typology': {
        focus: ['s_rain_col', 's_drain_cap', 's_flood_rsk', 'p_water', 'u_strm_mgmt', 's_greywtr'],
        weights: { s_rain_col: 0.8, s_drain_cap: 0.9, s_flood_rsk: 0.95, p_water: 0.9, u_strm_mgmt: 0.85, s_greywtr: 0.75 },
        path: ['s_drain_cap', 's_flood_rsk', 'p_water', 'u_strm_mgmt'],
    },
    'Environmental Comfort': {
        focus: ['s_tree_can', 's_biodiv', 's_grn_cor', 's_habitat', 'p_ecology', 'u_nat_use'],
        weights: { s_tree_can: 0.95, s_biodiv: 0.95, s_grn_cor: 0.9, s_habitat: 0.95, p_ecology: 0.9, u_nat_use: 0.85 },
        path: ['s_tree_can', 's_grn_cor', 's_habitat', 's_biodiv', 'p_ecology'],
    },
};

const DATA_MODULES = [
    { nodeId: 's_tree_can', label: 'Canopy Coverage', sources: ['Satellite NDVI', 'Lidar Estimates'] },
    { nodeId: 's_heat_isl', label: 'Thermal Emissions', sources: ['Landsat Thermal IR', 'Sensor Networks'] },
    { nodeId: 's_solar_exp', label: 'Solar Potential', sources: ['3D Sun Path Models', 'Google Project Sunroof'] },
    { nodeId: 's_flood_rsk', label: 'Hydrology Maps', sources: ['FEMA Flood Zones', 'Topographic Runoff'] },
    { nodeId: 'u_carb_em', label: 'Carbon Inventory', sources: ['Building Energy Benchmarks', 'Transport Audits'] },
    { nodeId: 's_biodiv', label: 'Ecological Survey', sources: ['Local Ecologist Reports', 'Citizen Science Apps'] },
];

export const sustainabilityData: StimulusData = {
    id: 'sustainability',
    label: 'Sustainability',
    description: 'Long-term environmental performance, resilience, and resource systems.',
    clusterColors: CLUSTER_COLORS,
    clusters: CLUSTERS,
    nodes: ALL_NODES,
    edges: EDGES,
    designGoals: Object.keys(GOAL_CONFIG),
    goalConfigs: GOAL_CONFIG,
    dataModules: DATA_MODULES,
};
