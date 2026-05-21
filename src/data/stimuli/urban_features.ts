import type { StimulusData, EdgeDef, NodeDef, GoalConfig } from './types';

const CLUSTER_COLORS: Record<string, string> = {
    street: '#3b82f6',       // Blue
    building: '#8b5cf6',     // Purple
    public_space: '#ec4899', // Pink
    material: '#10b981',     // Green
    signage: '#f59e0b',      // Amber
    lighting: '#06b6d4',     // Cyan
    landscape: '#84cc16',    // Lime
    infrastructure: '#64748b',// Slate
    urban_behavior: '#a3a3a3',// Gray (Tier 4)
    pressure: '#14b8a6',      // Teal (Tier 4)
};

const CLUSTERS = [
    { id: 'uf_street', label: 'Street Structure', color: CLUSTER_COLORS.street, members: ['uf_st_width', 'uf_sw_width', 'uf_block_size', 'uf_intersec_den', 'uf_st_hier', 'uf_st_orient', 'uf_ped_cross', 'uf_traffic_ln'] },
    { id: 'uf_bldg', label: 'Building Morphology', color: CLUSTER_COLORS.building, members: ['uf_bldg_ht', 'uf_bldg_den', 'uf_plot_size', 'uf_setbacks', 'uf_frontage', 'uf_gf_trans', 'uf_ent_freq', 'uf_mx_use'] },
    { id: 'uf_pub', label: 'Public Space Elements', color: CLUSTER_COLORS.public_space, members: ['uf_plazas', 'uf_benches', 'uf_seat_edge', 'uf_shade_str', 'uf_fountains', 'uf_play', 'uf_pub_art', 'uf_inf_sit'] },
    { id: 'uf_mat', label: 'Materiality & Surfaces', color: CLUSTER_COLORS.material, members: ['uf_pavement', 'uf_surf_tex', 'uf_color', 'uf_reflect', 'uf_maint', 'uf_drain_surf'] },
    { id: 'uf_sign', label: 'Signage & Info', color: CLUSTER_COLORS.signage, members: ['uf_wayfind', 'uf_comm_sign', 'uf_inf_sign', 'uf_digi_disp', 'uf_st_names', 'uf_ads'] },
    { id: 'uf_light', label: 'Lighting Environment', color: CLUSTER_COLORS.lighting, members: ['uf_st_light', 'uf_bldg_light', 'uf_sign_light', 'uf_amb_light', 'uf_light_col', 'uf_light_den'] },
    { id: 'uf_land', label: 'Vegetation & Landscape', color: CLUSTER_COLORS.landscape, members: ['uf_st_trees', 'uf_planters', 'uf_grn_buf', 'uf_parks', 'uf_grass', 'uf_water', 'uf_bio_zones'] },
    { id: 'uf_infra', label: 'Urban Infrastructure', color: CLUSTER_COLORS.infrastructure, members: ['uf_drain_sys', 'uf_elec_pole', 'uf_telecom', 'uf_waste', 'uf_pub_toilet', 'uf_bike_park', 'uf_bus_shelter'] },
];

const ALL_NODES: NodeDef[] = [
    // Tier 2: Clusters
    ...CLUSTERS.map(c => ({ id: c.id, label: c.label, clusterId: c.id, tier: 2 as const, baseRadius: 38 })),

    // Tier 3: Street Structure
    { id: 'uf_st_width', label: 'Street Width', clusterId: 'uf_street', tier: 3, baseRadius: 22 },
    { id: 'uf_sw_width', label: 'Sidewalk Width', clusterId: 'uf_street', tier: 3, baseRadius: 20 },
    { id: 'uf_block_size', label: 'Block Size', clusterId: 'uf_street', tier: 3, baseRadius: 24 },
    { id: 'uf_intersec_den', label: 'Intersection Density', clusterId: 'uf_street', tier: 3, baseRadius: 18 },
    { id: 'uf_st_hier', label: 'Street Hierarchy', clusterId: 'uf_street', tier: 3, baseRadius: 18 },
    { id: 'uf_st_orient', label: 'Street Orientation', clusterId: 'uf_street', tier: 3, baseRadius: 16 },
    { id: 'uf_ped_cross', label: 'Pedestrian Crossings', clusterId: 'uf_street', tier: 3, baseRadius: 20 },
    { id: 'uf_traffic_ln', label: 'Traffic Lanes', clusterId: 'uf_street', tier: 3, baseRadius: 22 },

    // Tier 3: Building Morphology
    { id: 'uf_bldg_ht', label: 'Building Height', clusterId: 'uf_bldg', tier: 3, baseRadius: 24 },
    { id: 'uf_bldg_den', label: 'Building Density', clusterId: 'uf_bldg', tier: 3, baseRadius: 22 },
    { id: 'uf_plot_size', label: 'Plot Size', clusterId: 'uf_bldg', tier: 3, baseRadius: 20 },
    { id: 'uf_setbacks', label: 'Setbacks', clusterId: 'uf_bldg', tier: 3, baseRadius: 18 },
    { id: 'uf_frontage', label: 'Building Frontage', clusterId: 'uf_bldg', tier: 3, baseRadius: 22 },
    { id: 'uf_gf_trans', label: 'GF Transparency', clusterId: 'uf_bldg', tier: 3, baseRadius: 24 },
    { id: 'uf_ent_freq', label: 'Entrance Frequency', clusterId: 'uf_bldg', tier: 3, baseRadius: 20 },
    { id: 'uf_mx_use', label: 'Mixed-Use Dist.', clusterId: 'uf_bldg', tier: 3, baseRadius: 22 },

    // Tier 3: Public Space Elements
    { id: 'uf_plazas', label: 'Plazas', clusterId: 'uf_pub', tier: 3, baseRadius: 24 },
    { id: 'uf_benches', label: 'Benches', clusterId: 'uf_pub', tier: 3, baseRadius: 18 },
    { id: 'uf_seat_edge', label: 'Seating Edges', clusterId: 'uf_pub', tier: 3, baseRadius: 16 },
    { id: 'uf_shade_str', label: 'Shade Structures', clusterId: 'uf_pub', tier: 3, baseRadius: 20 },
    { id: 'uf_fountains', label: 'Fountains', clusterId: 'uf_pub', tier: 3, baseRadius: 18 },
    { id: 'uf_play', label: 'Playgrounds', clusterId: 'uf_pub', tier: 3, baseRadius: 22 },
    { id: 'uf_pub_art', label: 'Public Art', clusterId: 'uf_pub', tier: 3, baseRadius: 16 },
    { id: 'uf_inf_sit', label: 'Informal Sitting Areas', clusterId: 'uf_pub', tier: 3, baseRadius: 18 },

    // Tier 3: Materiality & Surfaces
    { id: 'uf_pavement', label: 'Pavement Type', clusterId: 'uf_mat', tier: 3, baseRadius: 20 },
    { id: 'uf_surf_tex', label: 'Surface Texture', clusterId: 'uf_mat', tier: 3, baseRadius: 16 },
    { id: 'uf_color', label: 'Color', clusterId: 'uf_mat', tier: 3, baseRadius: 16 },
    { id: 'uf_reflect', label: 'Reflectivity', clusterId: 'uf_mat', tier: 3, baseRadius: 18 },
    { id: 'uf_maint', label: 'Maintenance Cond.', clusterId: 'uf_mat', tier: 3, baseRadius: 20 },
    { id: 'uf_drain_surf', label: 'Drainage Surfaces', clusterId: 'uf_mat', tier: 3, baseRadius: 18 },

    // Tier 3: Signage & Information
    { id: 'uf_wayfind', label: 'Wayfinding Signage', clusterId: 'uf_sign', tier: 3, baseRadius: 20 },
    { id: 'uf_comm_sign', label: 'Commercial Signs', clusterId: 'uf_sign', tier: 3, baseRadius: 18 },
    { id: 'uf_inf_sign', label: 'Informal Signs', clusterId: 'uf_sign', tier: 3, baseRadius: 16 },
    { id: 'uf_digi_disp', label: 'Digital Displays', clusterId: 'uf_sign', tier: 3, baseRadius: 20 },
    { id: 'uf_st_names', label: 'Street Names', clusterId: 'uf_sign', tier: 3, baseRadius: 16 },
    { id: 'uf_ads', label: 'Advertisements', clusterId: 'uf_sign', tier: 3, baseRadius: 18 },

    // Tier 3: Lighting Environment
    { id: 'uf_st_light', label: 'Street Lighting', clusterId: 'uf_light', tier: 3, baseRadius: 22 },
    { id: 'uf_bldg_light', label: 'Building Lighting', clusterId: 'uf_light', tier: 3, baseRadius: 20 },
    { id: 'uf_sign_light', label: 'Sign Lighting', clusterId: 'uf_light', tier: 3, baseRadius: 18 },
    { id: 'uf_amb_light', label: 'Ambient Light Levels', clusterId: 'uf_light', tier: 3, baseRadius: 22 },
    { id: 'uf_light_col', label: 'Light Color', clusterId: 'uf_light', tier: 3, baseRadius: 16 },
    { id: 'uf_light_den', label: 'Lighting Density', clusterId: 'uf_light', tier: 3, baseRadius: 20 },

    // Tier 3: Vegetation & Landscape
    { id: 'uf_st_trees', label: 'Street Trees', clusterId: 'uf_land', tier: 3, baseRadius: 22 },
    { id: 'uf_planters', label: 'Planters', clusterId: 'uf_land', tier: 3, baseRadius: 18 },
    { id: 'uf_grn_buf', label: 'Green Buffers', clusterId: 'uf_land', tier: 3, baseRadius: 20 },
    { id: 'uf_parks', label: 'Parks', clusterId: 'uf_land', tier: 3, baseRadius: 24 },
    { id: 'uf_grass', label: 'Grass Areas', clusterId: 'uf_land', tier: 3, baseRadius: 18 },
    { id: 'uf_water', label: 'Water Features', clusterId: 'uf_land', tier: 3, baseRadius: 20 },
    { id: 'uf_bio_zones', label: 'Biodiversity Zones', clusterId: 'uf_land', tier: 3, baseRadius: 18 },

    // Tier 3: Urban Infrastructure
    { id: 'uf_drain_sys', label: 'Drainage Systems', clusterId: 'uf_infra', tier: 3, baseRadius: 20 },
    { id: 'uf_elec_pole', label: 'Electrical Poles', clusterId: 'uf_infra', tier: 3, baseRadius: 16 },
    { id: 'uf_telecom', label: 'Telecom Infra', clusterId: 'uf_infra', tier: 3, baseRadius: 16 },
    { id: 'uf_waste', label: 'Waste Bins', clusterId: 'uf_infra', tier: 3, baseRadius: 18 },
    { id: 'uf_pub_toilet', label: 'Public Toilets', clusterId: 'uf_infra', tier: 3, baseRadius: 18 },
    { id: 'uf_bike_park', label: 'Bike Parking', clusterId: 'uf_infra', tier: 3, baseRadius: 20 },
    { id: 'uf_bus_shelter', label: 'Bus Shelters', clusterId: 'uf_infra', tier: 3, baseRadius: 20 },

    // Tier 4: Urban Behaviors
    { id: 'u_ped_circ', label: 'Pedestrian Circulation', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_traf_flow', label: 'Traffic Flow', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_st_life', label: 'Street Life Intensity', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_inf_vend', label: 'Informal Vending', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_pub_gath', label: 'Public Gathering', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_st_encl', label: 'Street Enclosure', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_comm_vib', label: 'Commercial Vibrancy', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_ped_comf', label: 'Pedestrian Comfort', clusterId: 'urban_behavior', tier: 4, baseRadius: 24 },
    { id: 'u_den_clust', label: 'Density Clustering', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_vis_act', label: 'Visibility of Activity', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_lingering', label: 'Lingering', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_soc_int', label: 'Social Interaction', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_st_perf', label: 'Street Performances', clusterId: 'urban_behavior', tier: 4, baseRadius: 16 },
    { id: 'u_child_play', label: 'Children’s Play', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_heat_abs', label: 'Heat Absorption', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_maint_perc', label: 'Maintenance Perception', clusterId: 'urban_behavior', tier: 4, baseRadius: 16 },
    { id: 'u_accessib', label: 'Accessibility', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_navig', label: 'Navigation', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_ret_attr', label: 'Retail Attraction', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_vis_clut', label: 'Visual Clutter', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_brand', label: 'Brand Presence', clusterId: 'urban_behavior', tier: 4, baseRadius: 16 },
    { id: 'u_cult_exp', label: 'Cultural Expression', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_night_act', label: 'Nighttime Activity', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_perc_safe', label: 'Perceived Safety', clusterId: 'urban_behavior', tier: 4, baseRadius: 24 },
    { id: 'u_night_econ', label: 'Nightlife Economy', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_ext_pub', label: 'Extended space use', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_resting', label: 'Resting', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_shade_seek', label: 'Shade Seeking', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_cool_eff', label: 'Cooling Effects', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },

    // Tier 4: Design Pressures
    { id: 'p_walk', label: 'Walkability Pressure', clusterId: 'pressure', tier: 4, baseRadius: 24 },
    { id: 'p_st_act', label: 'Street Activation Pressure', clusterId: 'pressure', tier: 4, baseRadius: 22 },
    { id: 'p_pub_comf', label: 'Public Comfort Pressure', clusterId: 'pressure', tier: 4, baseRadius: 22 },
    { id: 'p_vis_ord', label: 'Visual Order Pressure', clusterId: 'pressure', tier: 4, baseRadius: 20 },
    { id: 'p_env_comf', label: 'Environmental Comfort', clusterId: 'pressure', tier: 4, baseRadius: 24 },
];

const EDGES: EdgeDef[] = [
    // Causal
    { source: 'uf_sw_width', target: 'u_ped_comf', type: 'causal', strength: 0.9 },
    { source: 'u_ped_comf', target: 'u_st_life', type: 'causal', strength: 0.85 },
    { source: 'uf_gf_trans', target: 'u_vis_act', type: 'causal', strength: 0.85 },
    { source: 'u_vis_act', target: 'u_ret_attr', type: 'causal', strength: 0.8 },
    { source: 'uf_st_trees', target: 'u_cool_eff', type: 'causal', strength: 0.9 },
    { source: 'u_cool_eff', target: 'u_lingering', type: 'causal', strength: 0.8 },
    { source: 'uf_benches', target: 'u_soc_int', type: 'causal', strength: 0.85 },
    { source: 'uf_seat_edge', target: 'u_soc_int', type: 'causal', strength: 0.75 },

    // Inverse
    { source: 'uf_traffic_ln', target: 'u_ped_comf', type: 'inverse', strength: 0.8 },
    { source: 'u_vis_clut', target: 'u_navig', type: 'inverse', strength: 0.75 },
    { source: 'uf_comm_sign', target: 'u_vis_clut', type: 'causal', strength: 0.8 }, // density of signs causes clutter
    { source: 'uf_st_light', target: 'u_night_act', type: 'reinforcing', strength: 0.85 }, // good lighting reinforces activity. Poor lighting -> inverse, but we model presence of lighting.

    // Reinforcing
    { source: 'uf_gf_trans', target: 'u_ped_circ', type: 'reinforcing', strength: 0.8 },
    { source: 'u_ped_circ', target: 'u_ret_attr', type: 'reinforcing', strength: 0.85 },
    { source: 'uf_st_trees', target: 'u_accessib', type: 'reinforcing', strength: 0.7 },
    { source: 'u_ped_circ', target: 'uf_st_trees', type: 'reinforcing', strength: 0.6 }, // Demand for more trees

    // Pressures
    { source: 'uf_sw_width', target: 'p_walk', type: 'causal', strength: 0.9 },
    { source: 'uf_ped_cross', target: 'p_walk', type: 'causal', strength: 0.85 },
    { source: 'uf_st_trees', target: 'p_walk', type: 'causal', strength: 0.8 },
    { source: 'uf_frontage', target: 'p_walk', type: 'causal', strength: 0.75 },

    { source: 'uf_gf_trans', target: 'p_st_act', type: 'causal', strength: 0.95 },
    { source: 'uf_ent_freq', target: 'p_st_act', type: 'causal', strength: 0.85 },
    { source: 'u_ped_circ', target: 'p_st_act', type: 'causal', strength: 0.8 },

    { source: 'uf_benches', target: 'p_pub_comf', type: 'causal', strength: 0.9 },
    { source: 'uf_shade_str', target: 'p_pub_comf', type: 'causal', strength: 0.85 },
    { source: 'uf_st_trees', target: 'p_pub_comf', type: 'causal', strength: 0.8 },

    { source: 'uf_comm_sign', target: 'p_vis_ord', type: 'causal', strength: 0.85 },
    { source: 'uf_digi_disp', target: 'p_vis_ord', type: 'causal', strength: 0.8 },
    { source: 'uf_light_col', target: 'p_vis_ord', type: 'causal', strength: 0.75 },

    { source: 'uf_pavement', target: 'p_env_comf', type: 'causal', strength: 0.9 },
    { source: 'uf_reflect', target: 'p_env_comf', type: 'causal', strength: 0.85 },
    { source: 'uf_st_trees', target: 'p_env_comf', type: 'causal', strength: 0.95 },
];

const GOAL_CONFIG: Record<string, GoalConfig> = {
    'Spatial Character': {
        focus: ['uf_st_width', 'uf_bldg_ht', 'uf_frontage', 'uf_st_trees', 'uf_pavement', 'u_st_encl', 'p_vis_ord'],
        weights: { uf_st_width: 0.9, uf_bldg_ht: 0.95, uf_frontage: 0.8, uf_st_trees: 0.85, uf_pavement: 0.75, u_st_encl: 0.9, p_vis_ord: 0.8 },
        path: ['uf_bldg_ht', 'uf_st_width', 'u_st_encl', 'uf_frontage', 'p_vis_ord'],
    },
    'Architectural Form': {
        focus: ['uf_bldg_ht', 'uf_setbacks', 'uf_gf_trans', 'uf_ent_freq', 'uf_mx_use', 'u_vis_act', 'p_st_act'],
        weights: { uf_bldg_ht: 0.95, uf_setbacks: 0.9, uf_gf_trans: 0.95, uf_ent_freq: 0.85, uf_mx_use: 0.8, u_vis_act: 0.9, p_st_act: 0.85 },
        path: ['uf_bldg_ht', 'uf_setbacks', 'uf_gf_trans', 'u_vis_act', 'p_st_act'],
    },
    'Public Realm Design': {
        focus: ['uf_sw_width', 'uf_plazas', 'uf_seat_edge', 'uf_pub_art', 'uf_ped_cross', 'u_pub_gath', 'p_pub_comf'],
        weights: { uf_sw_width: 0.95, uf_plazas: 0.9, uf_seat_edge: 0.85, uf_pub_art: 0.7, uf_ped_cross: 0.8, u_pub_gath: 0.95, p_pub_comf: 0.9 },
        path: ['uf_sw_width', 'uf_ped_cross', 'uf_plazas', 'u_pub_gath', 'p_pub_comf'],
    },
    'Environmental Comfort': {
        focus: ['uf_st_trees', 'uf_shade_str', 'uf_pavement', 'uf_reflect', 'uf_water', 'u_cool_eff', 'p_env_comf'],
        weights: { uf_st_trees: 0.95, uf_shade_str: 0.9, uf_pavement: 0.85, uf_reflect: 0.8, uf_water: 0.75, u_cool_eff: 0.9, p_env_comf: 0.95 },
        path: ['uf_st_trees', 'uf_shade_str', 'u_cool_eff', 'uf_pavement', 'p_env_comf'],
    },
    'Legibility of the City': {
        focus: ['uf_wayfind', 'uf_st_names', 'uf_st_hier', 'uf_light_den', 'uf_comm_sign', 'u_navig', 'p_vis_ord'],
        weights: { uf_wayfind: 0.95, uf_st_names: 0.9, uf_st_hier: 0.85, uf_light_den: 0.8, uf_comm_sign: 0.75, u_navig: 0.9, p_vis_ord: 0.85 },
        path: ['uf_st_hier', 'uf_st_names', 'uf_wayfind', 'u_navig', 'p_vis_ord'],
    },
};

const DATA_MODULES = [
    { nodeId: 'uf_st_width', label: 'Street Geometry', sources: ['Municipal GIS', 'OpenStreetMap'] },
    { nodeId: 'uf_bldg_ht', label: 'Building Morphology', sources: ['Lidar Scans', '3D Cadastre', 'Google Earth Engine'] },
    { nodeId: 'uf_gf_trans', label: 'Facade Analysis', sources: ['Street View Imagery', 'Computer Vision Extraction'] },
    { nodeId: 'uf_st_trees', label: 'Urban Canopy', sources: ['Satellite NDVI', 'Municipal Tree Census'] },
    { nodeId: 'uf_pavement', label: 'Surface Materials', sources: ['Thermal Satellite Imaging', 'Material Surveys'] },
    { nodeId: 'uf_comm_sign', label: 'Signage Density', sources: ['Street View Object Detection', 'Commercial Registries'] },
    { nodeId: 'uf_st_light', label: 'Nighttime Illumination', sources: ['VIIRS Nighttime Lights', 'Streetlight Inventories'] },
    { nodeId: 'p_env_comf', label: 'Microclimate', sources: ['Weather Station Network', 'CFD Simulations'] },
];

export const urbanFeaturesData: StimulusData = {
    id: 'urban_features',
    label: 'Urban Features',
    description: 'The physical elements that structure everyday urban experience.',
    clusterColors: CLUSTER_COLORS,
    clusters: CLUSTERS,
    nodes: ALL_NODES,
    edges: EDGES,
    designGoals: Object.keys(GOAL_CONFIG),
    goalConfigs: GOAL_CONFIG,
    dataModules: DATA_MODULES,
};
