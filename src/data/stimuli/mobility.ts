import type { StimulusData, EdgeDef, NodeDef, GoalConfig } from './types';

const CLUSTER_COLORS: Record<string, string> = {
    volume: '#f59e0b',       // Amber
    type: '#ec4899',         // Pink
    infrastructure: '#3b82f6',// Blue
    accessibility: '#10b981', // Green
    behavior: '#8b5cf6',      // Purple
    temporal: '#06b6d4',      // Cyan
    logistics: '#ef4444',     // Red
    friction: '#6366f1',      // Indigo
    urban_behavior: '#a3a3a3',// Gray (Tier 4)
    pressure: '#14b8a6',      // Teal (Tier 4)
};

const CLUSTERS = [
    { id: 'm_volume', label: 'Movement Volume', color: CLUSTER_COLORS.volume, members: ['m_foot', 'm_vehicular', 'm_transit_riders', 'm_bike_vol', 'm_ped_dens', 'm_peak_flow'] },
    { id: 'm_type', label: 'Movement Type', color: CLUSTER_COLORS.type, members: ['m_walking', 'm_cycling', 'm_private_veh', 'm_pub_transit', 'm_micro', 'm_freight_veh'] },
    { id: 'm_infra', label: 'Transport Info', color: CLUSTER_COLORS.infrastructure, members: ['m_road_hier', 'm_bus_routes', 'm_train_lines', 'm_metro_stn', 'm_bike_lanes', 'm_sidewalk_w', 'm_intersec', 'm_parking'] },
    { id: 'm_access', label: 'Accessibility', color: CLUSTER_COLORS.accessibility, members: ['m_travel_time', 'm_dist_transit', 'm_walk_score', 'm_connect_idx', 'm_last_mile', 'm_transit_freq'] },
    { id: 'm_behavior', label: 'Travel Behavior', color: CLUSTER_COLORS.behavior, members: ['m_commute_pat', 'm_trip_purp', 'm_mode_choice', 'm_trip_freq', 'm_transfers', 'm_informal_tr'] },
    { id: 'm_temporal', label: 'Temporal Patterns', color: CLUSTER_COLORS.temporal, members: ['m_am_peak', 'm_pm_peak', 'm_night_act', 'm_weekend', 'm_events'] },
    { id: 'm_logistics', label: 'Goods & Logistics', color: CLUSTER_COLORS.logistics, members: ['m_delivery', 'm_freight_rt', 'm_load_zones', 'm_informal_del', 'm_warehouse'] },
    { id: 'm_friction', label: 'Friction', color: CLUSTER_COLORS.friction, members: ['m_congestion', 'm_poor_sidewalk', 'm_safety', 'm_topo', 'm_physical_bar', 'm_infra_gaps'] },
];

const ALL_NODES: NodeDef[] = [
    // Tier 2: Clusters
    ...CLUSTERS.map(c => ({ id: c.id, label: c.label, clusterId: c.id, tier: 2 as const, baseRadius: 38 })),

    // Tier 3: Movement Volume
    { id: 'm_foot', label: 'Foot Traffic', clusterId: 'm_volume', tier: 3, baseRadius: 20 },
    { id: 'm_vehicular', label: 'Vehicular Traffic', clusterId: 'm_volume', tier: 3, baseRadius: 22 },
    { id: 'm_transit_riders', label: 'Transit Ridership', clusterId: 'm_volume', tier: 3, baseRadius: 24 },
    { id: 'm_bike_vol', label: 'Bicycle Traffic', clusterId: 'm_volume', tier: 3, baseRadius: 16 },
    { id: 'm_ped_dens', label: 'Pedestrian Density', clusterId: 'm_volume', tier: 3, baseRadius: 18 },
    { id: 'm_peak_flow', label: 'Peak Flow Rate', clusterId: 'm_volume', tier: 3, baseRadius: 20 },

    // Tier 3: Movement Type
    { id: 'm_walking', label: 'Walking', clusterId: 'm_type', tier: 3, baseRadius: 18 },
    { id: 'm_cycling', label: 'Cycling', clusterId: 'm_type', tier: 3, baseRadius: 16 },
    { id: 'm_private_veh', label: 'Private Vehicles', clusterId: 'm_type', tier: 3, baseRadius: 22 },
    { id: 'm_pub_transit', label: 'Public Transit', clusterId: 'm_type', tier: 3, baseRadius: 24 },
    { id: 'm_micro', label: 'Micro-mobility', clusterId: 'm_type', tier: 3, baseRadius: 14 },
    { id: 'm_freight_veh', label: 'Freight Vehicles', clusterId: 'm_type', tier: 3, baseRadius: 18 },

    // Tier 3: Transport Infrastructure
    { id: 'm_road_hier', label: 'Road Hierarchy', clusterId: 'm_infra', tier: 3, baseRadius: 20 },
    { id: 'm_bus_routes', label: 'Bus Routes', clusterId: 'm_infra', tier: 3, baseRadius: 18 },
    { id: 'm_train_lines', label: 'Train Lines', clusterId: 'm_infra', tier: 3, baseRadius: 22 },
    { id: 'm_metro_stn', label: 'Metro Stations', clusterId: 'm_infra', tier: 3, baseRadius: 24 },
    { id: 'm_bike_lanes', label: 'Bike Lanes', clusterId: 'm_infra', tier: 3, baseRadius: 16 },
    { id: 'm_sidewalk_w', label: 'Sidewalk Width', clusterId: 'm_infra', tier: 3, baseRadius: 18 },
    { id: 'm_intersec', label: 'Intersections', clusterId: 'm_infra', tier: 3, baseRadius: 16 },
    { id: 'm_parking', label: 'Parking Supply', clusterId: 'm_infra', tier: 3, baseRadius: 20 },

    // Tier 3: Accessibility
    { id: 'm_travel_time', label: 'Travel Time', clusterId: 'm_access', tier: 3, baseRadius: 22 },
    { id: 'm_dist_transit', label: 'Distance to Transit', clusterId: 'm_access', tier: 3, baseRadius: 20 },
    { id: 'm_walk_score', label: 'Walkability Score', clusterId: 'm_access', tier: 3, baseRadius: 24 },
    { id: 'm_connect_idx', label: 'Connectivity Index', clusterId: 'm_access', tier: 3, baseRadius: 18 },
    { id: 'm_last_mile', label: 'Last Mile Distance', clusterId: 'm_access', tier: 3, baseRadius: 18 },
    { id: 'm_transit_freq', label: 'Transit Frequency', clusterId: 'm_access', tier: 3, baseRadius: 22 },

    // Tier 3: Travel Behavior
    { id: 'm_commute_pat', label: 'Commuting Patterns', clusterId: 'm_behavior', tier: 3, baseRadius: 22 },
    { id: 'm_trip_purp', label: 'Trip Purpose', clusterId: 'm_behavior', tier: 3, baseRadius: 18 },
    { id: 'm_mode_choice', label: 'Mode Choice', clusterId: 'm_behavior', tier: 3, baseRadius: 20 },
    { id: 'm_trip_freq', label: 'Trip Frequency', clusterId: 'm_behavior', tier: 3, baseRadius: 16 },
    { id: 'm_transfers', label: 'Multi-modal Transfers', clusterId: 'm_behavior', tier: 3, baseRadius: 18 },
    { id: 'm_informal_tr', label: 'Informal Transport', clusterId: 'm_behavior', tier: 3, baseRadius: 16 },

    // Tier 3: Temporal Patterns
    { id: 'm_am_peak', label: 'Morning Peak', clusterId: 'm_temporal', tier: 3, baseRadius: 20 },
    { id: 'm_pm_peak', label: 'Evening Peak', clusterId: 'm_temporal', tier: 3, baseRadius: 20 },
    { id: 'm_night_act', label: 'Nighttime Activity', clusterId: 'm_temporal', tier: 3, baseRadius: 18 },
    { id: 'm_weekend', label: 'Weekend Patterns', clusterId: 'm_temporal', tier: 3, baseRadius: 16 },
    { id: 'm_events', label: 'Event Surges', clusterId: 'm_temporal', tier: 3, baseRadius: 14 },

    // Tier 3: Goods & Logistics
    { id: 'm_delivery', label: 'Delivery Vehicles', clusterId: 'm_logistics', tier: 3, baseRadius: 18 },
    { id: 'm_freight_rt', label: 'Freight Routes', clusterId: 'm_logistics', tier: 3, baseRadius: 20 },
    { id: 'm_load_zones', label: 'Loading Zones', clusterId: 'm_logistics', tier: 3, baseRadius: 16 },
    { id: 'm_informal_del', label: 'Informal Delivery', clusterId: 'm_logistics', tier: 3, baseRadius: 14 },
    { id: 'm_warehouse', label: 'Warehouse Proximity', clusterId: 'm_logistics', tier: 3, baseRadius: 18 },

    // Tier 3: Friction / Barriers
    { id: 'm_congestion', label: 'Traffic Congestion', clusterId: 'm_friction', tier: 3, baseRadius: 24 },
    { id: 'm_poor_sidewalk', label: 'Poor Sidewalk Quality', clusterId: 'm_friction', tier: 3, baseRadius: 18 },
    { id: 'm_safety', label: 'Safety Risks', clusterId: 'm_friction', tier: 3, baseRadius: 22 },
    { id: 'm_topo', label: 'Topography', clusterId: 'm_friction', tier: 3, baseRadius: 16 },
    { id: 'm_physical_bar', label: 'Physical Barriers', clusterId: 'm_friction', tier: 3, baseRadius: 20 },
    { id: 'm_infra_gaps', label: 'Infrastructure Gaps', clusterId: 'm_friction', tier: 3, baseRadius: 18 },

    // Tier 4: Urban Behaviors
    { id: 'u_crowding', label: 'Crowding', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_street_int', label: 'Street Intensity', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_comm_act', label: 'Commercial Activity', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_spillover', label: 'Sidewalk Spillover', clusterId: 'urban_behavior', tier: 4, baseRadius: 16 },
    { id: 'u_ped_str', label: 'Pedestrian Streets', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_bike_lane_d', label: 'Bike Lane Demand', clusterId: 'urban_behavior', tier: 4, baseRadius: 16 },
    { id: 'u_park_press', label: 'Parking Pressure', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_transit_cor', label: 'Transit Corridor Dev', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_tod', label: 'Transit-Oriented Dev', clusterId: 'urban_behavior', tier: 4, baseRadius: 24 },
    { id: 'u_inter_cong', label: 'Intersection Congestion', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_ped_safe', label: 'Pedestrian Safety', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_road_dom', label: 'Road Dominance', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_act_cluster', label: 'Activity Clustering', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_re_value', label: 'Real Estate Value', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_high_pub', label: 'High-Use Public Space', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_retail_conc', label: 'Retail Concentration', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_rush_hr', label: 'Rush Hour Crowding', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_inf_transit_n', label: 'Informal Transit Nodes', clusterId: 'urban_behavior', tier: 4, baseRadius: 16 },
    { id: 'u_street_vend', label: 'Street Vendors', clusterId: 'urban_behavior', tier: 4, baseRadius: 16 },
    { id: 'u_transit_hubs', label: 'Transit Hubs', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_day_night', label: 'Day/Night Street Life', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_temp_cong', label: 'Temporary Congestion', clusterId: 'urban_behavior', tier: 4, baseRadius: 16 },
    { id: 'u_night_econ', label: 'Night Economy', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_street_blk', label: 'Street Blockage', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_back_hs', label: 'Back-of-house Activity', clusterId: 'urban_behavior', tier: 4, baseRadius: 14 },
    { id: 'u_log_corr', label: 'Logistics Corridors', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_route_avoid', label: 'Route Avoidance', clusterId: 'urban_behavior', tier: 4, baseRadius: 16 },
    { id: 'u_inf_paths', label: 'Informal Paths', clusterId: 'urban_behavior', tier: 4, baseRadius: 16 },
    { id: 'u_mobil_ineq', label: 'Mobility Inequality', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },

    // Tier 4: Design Pressures
    { id: 'p_pedestrian', label: 'Pedestrian Pressure', clusterId: 'pressure', tier: 4, baseRadius: 24 },
    { id: 'p_transit_hub', label: 'Transit Hub Pressure', clusterId: 'pressure', tier: 4, baseRadius: 24 },
    { id: 'p_congestion', label: 'Congestion Pressure', clusterId: 'pressure', tier: 4, baseRadius: 22 },
    { id: 'p_last_mile', label: 'Last Mile Pressure', clusterId: 'pressure', tier: 4, baseRadius: 20 },
    { id: 'p_logistics', label: 'Logistics Pressure', clusterId: 'pressure', tier: 4, baseRadius: 20 },
];

const EDGES: EdgeDef[] = [
    // Internal relationships from the prompt
    { source: 'm_transit_freq', target: 'm_transit_riders', type: 'causal', strength: 0.85 },
    { source: 'm_transit_riders', target: 'u_crowding', type: 'causal', strength: 0.8 },
    { source: 'm_walk_score', target: 'm_foot', type: 'causal', strength: 0.9 },
    { source: 'm_foot', target: 'u_comm_act', type: 'causal', strength: 0.85 },
    { source: 'm_bike_lanes', target: 'm_cycling', type: 'causal', strength: 0.8 },
    { source: 'm_cycling', target: 'm_vehicular', type: 'inverse', strength: 0.6 },

    // Inverse
    { source: 'm_travel_time', target: 'm_access', type: 'inverse', strength: 0.9 }, // Note: m_access is a cluster, but we conceptually mean walkscore/connect_idx. Using walk_score as proxy here
    { source: 'm_travel_time', target: 'm_walk_score', type: 'inverse', strength: 0.7 },
    { source: 'm_congestion', target: 'm_walking', type: 'inverse', strength: 0.65 },

    // Reinforcing (Transit loop)
    { source: 'm_metro_stn', target: 'u_tod', type: 'reinforcing', strength: 0.9 },
    { source: 'u_tod', target: 'm_transit_riders', type: 'reinforcing', strength: 0.85 },
    { source: 'm_transit_riders', target: 'm_metro_stn', type: 'reinforcing', strength: 0.7 },

    // Pressures
    { source: 'm_foot', target: 'p_pedestrian', type: 'causal', strength: 0.9 },
    { source: 'm_walk_score', target: 'p_pedestrian', type: 'causal', strength: 0.8 },
    { source: 'm_metro_stn', target: 'p_pedestrian', type: 'causal', strength: 0.7 },

    { source: 'm_transit_riders', target: 'p_transit_hub', type: 'causal', strength: 0.9 },
    { source: 'm_transfers', target: 'p_transit_hub', type: 'causal', strength: 0.85 },
    { source: 'm_peak_flow', target: 'p_transit_hub', type: 'causal', strength: 0.8 },

    { source: 'm_vehicular', target: 'p_congestion', type: 'causal', strength: 0.95 },
    { source: 'm_freight_rt', target: 'p_congestion', type: 'causal', strength: 0.8 },
    { source: 'm_intersec', target: 'p_congestion', type: 'causal', strength: 0.75 },

    { source: 'm_dist_transit', target: 'p_last_mile', type: 'causal', strength: 0.9 },
    { source: 'm_walk_score', target: 'p_last_mile', type: 'inverse', strength: 0.8 },
    { source: 'm_infra_gaps', target: 'p_last_mile', type: 'causal', strength: 0.85 },

    { source: 'm_delivery', target: 'p_logistics', type: 'causal', strength: 0.9 },
    { source: 'm_warehouse', target: 'p_logistics', type: 'causal', strength: 0.85 },
    { source: 'm_load_zones', target: 'p_logistics', type: 'causal', strength: 0.8 },
];

const GOAL_CONFIG: Record<string, GoalConfig> = {
    'Building Placement': {
        focus: ['m_foot', 'm_dist_transit', 'm_walk_score', 'm_road_hier', 'u_street_int', 'p_pedestrian', 'u_route_avoid'],
        weights: { m_foot: 0.95, m_dist_transit: 0.85, m_walk_score: 0.9, m_road_hier: 0.75, u_street_int: 0.8, p_pedestrian: 0.9, u_route_avoid: 0.7 },
        path: ['m_road_hier', 'm_dist_transit', 'm_walk_score', 'm_foot', 'p_pedestrian'],
    },
    'Ground Floor Programs': {
        focus: ['m_foot', 'm_ped_dens', 'u_comm_act', 'u_spillover', 'u_street_int', 'm_walk_score', 'u_retail_conc'],
        weights: { m_foot: 0.95, m_ped_dens: 0.9, u_comm_act: 0.95, u_spillover: 0.8, u_street_int: 0.85, m_walk_score: 0.8, u_retail_conc: 0.9 },
        path: ['m_walk_score', 'm_foot', 'm_ped_dens', 'u_comm_act', 'u_retail_conc'],
    },
    'Public Space Design': {
        focus: ['m_foot', 'm_walk_score', 'm_sidewalk_w', 'u_high_pub', 'u_day_night', 'p_pedestrian', 'm_night_act'],
        weights: { m_foot: 0.85, m_walk_score: 0.9, m_sidewalk_w: 0.95, u_high_pub: 0.9, u_day_night: 0.75, p_pedestrian: 0.85, m_night_act: 0.7 },
        path: ['m_sidewalk_w', 'm_walk_score', 'm_foot', 'u_high_pub', 'p_pedestrian'],
    },
    'Density Placement': {
        focus: ['m_transit_riders', 'm_metro_stn', 'u_tod', 'm_connect_idx', 'p_transit_hub', 'u_re_value'],
        weights: { m_transit_riders: 0.9, m_metro_stn: 0.95, u_tod: 0.95, m_connect_idx: 0.8, p_transit_hub: 0.9, u_re_value: 0.85 },
        path: ['m_metro_stn', 'm_transit_riders', 'm_connect_idx', 'u_tod', 'p_transit_hub'],
    },
    'Safety & Calming': {
        focus: ['m_vehicular', 'm_intersec', 'm_ped_dens', 'm_safety', 'u_ped_safe', 'p_congestion', 'm_speed'],
        weights: { m_vehicular: 0.9, m_intersec: 0.95, m_ped_dens: 0.85, m_safety: 0.95, u_ped_safe: 0.9, p_congestion: 0.8 },
        path: ['m_intersec', 'm_vehicular', 'p_congestion', 'm_safety', 'u_ped_safe'],
    },
};

const DATA_MODULES = [
    { nodeId: 'm_foot', label: 'Pedestrian Flow', sources: ['Mobile Location Data', 'Street Sensors'] },
    { nodeId: 'm_vehicular', label: 'Vehicular Traffic', sources: ['Traffic Cameras', 'Navigation Apps', 'DOT Data'] },
    { nodeId: 'm_transit_riders', label: 'Transit Ridership', sources: ['Transit Agency API', 'Smart Card Tap Data'] },
    { nodeId: 'm_walk_score', label: 'Walkability', sources: ['WalkScore API', 'OSM Sidewalk Maps'] },
    { nodeId: 'm_intersec', label: 'Intersection Safety', sources: ['Crash Reports', 'Vision Zero Network'] },
    { nodeId: 'm_delivery', label: 'Logistics Volume', sources: ['Commercial Freight Data', 'Delivery App Heatmaps'] },
    { nodeId: 'm_metro_stn', label: 'Transit Infrastructure', sources: ['Municipal GIS', 'GTFS Feeds'] },
    { nodeId: 'p_congestion', label: 'Congestion Patterns', sources: ['TomTom Index', 'StreetLight Data'] },
];

export const mobilityData: StimulusData = {
    id: 'mobility',
    label: 'Mobility',
    description: 'How movement happens across space — people, goods, services.',
    clusterColors: CLUSTER_COLORS,
    clusters: CLUSTERS,
    nodes: ALL_NODES,
    edges: EDGES,
    designGoals: Object.keys(GOAL_CONFIG),
    goalConfigs: GOAL_CONFIG,
    dataModules: DATA_MODULES,
};
