import type { StimulusData, EdgeDef, NodeDef, GoalConfig } from './types';

const CLUSTER_COLORS: Record<string, string> = {
    food: '#f59e0b',         // Amber
    social: '#ec4899',       // Pink
    rituals: '#8b5cf6',      // Purple
    informal: '#10b981',     // Green
    identity: '#3b82f6',     // Blue
    leisure: '#06b6d4',      // Cyan
    community: '#84cc16',    // Lime
    institutions: '#64748b', // Slate
    urban_behavior: '#a3a3a3',// Gray (Tier 4)
    pressure: '#14b8a6',      // Teal (Tier 4)
};

const CLUSTERS = [
    { id: 'c_food', label: 'Food Culture', color: CLUSTER_COLORS.food, members: ['c_st_food', 'c_rest_den', 'c_out_dine', 'c_food_mkt', 'c_inf_food', 'c_share_eat'] },
    { id: 'c_social', label: 'Social Interaction', color: CLUSTER_COLORS.social, members: ['c_grp_size', 'c_pub_gath', 'c_out_soc', 'c_fam_gath', 'c_com_events', 'c_st_soc'] },
    { id: 'c_rituals', label: 'Rituals & Traditions', color: CLUSTER_COLORS.rituals, members: ['c_rel_gath', 'c_ceremony', 'c_festival', 'c_seasonal', 'c_wedding', 'c_funeral'] },
    { id: 'c_informal', label: 'Informal Economies', color: CLUSTER_COLORS.informal, members: ['c_st_vend', 'c_inf_mkt', 'c_mob_vend', 'c_pop_up', 'c_repair'] },
    { id: 'c_identity', label: 'Identity & Expression', color: CLUSTER_COLORS.identity, members: ['c_murals', 'c_pub_art', 'c_cult_sign', 'c_lang_pres', 'c_loc_sym', 'c_arch_orn'] },
    { id: 'c_leisure', label: 'Leisure & Ent.', color: CLUSTER_COLORS.leisure, members: ['c_night_den', 'c_music_ven', 'c_sports', 'c_pub_perf', 'c_gaming'] },
    { id: 'c_community', label: 'Community Structure', color: CLUSTER_COLORS.community, members: ['c_fam_net', 'c_rel_com', 'c_age_grp', 'c_eth_com', 'c_coop_org'] },
    { id: 'c_inst', label: 'Cultural Institutions', color: CLUSTER_COLORS.institutions, members: ['c_rel_bldg', 'c_cult_ctr', 'c_museum', 'c_theater', 'c_library', 'c_com_hall'] },
];

const ALL_NODES: NodeDef[] = [
    // Tier 2: Clusters
    ...CLUSTERS.map(c => ({ id: c.id, label: c.label, clusterId: c.id, tier: 2 as const, baseRadius: 38 })),

    // Tier 3: Food Culture
    { id: 'c_st_food', label: 'Street Food', clusterId: 'c_food', tier: 3, baseRadius: 22 },
    { id: 'c_rest_den', label: 'Restaurant Density', clusterId: 'c_food', tier: 3, baseRadius: 20 },
    { id: 'c_out_dine', label: 'Outdoor Dining', clusterId: 'c_food', tier: 3, baseRadius: 24 },
    { id: 'c_food_mkt', label: 'Food Markets', clusterId: 'c_food', tier: 3, baseRadius: 18 },
    { id: 'c_inf_food', label: 'Informal Food Vendors', clusterId: 'c_food', tier: 3, baseRadius: 18 },
    { id: 'c_share_eat', label: 'Shared Eating', clusterId: 'c_food', tier: 3, baseRadius: 16 },

    // Tier 3: Social Interaction Patterns
    { id: 'c_grp_size', label: 'Group Size Norms', clusterId: 'c_social', tier: 3, baseRadius: 16 },
    { id: 'c_pub_gath', label: 'Public Gathering Freq.', clusterId: 'c_social', tier: 3, baseRadius: 22 },
    { id: 'c_out_soc', label: 'Outdoor Socializing', clusterId: 'c_social', tier: 3, baseRadius: 24 },
    { id: 'c_fam_gath', label: 'Family Gatherings', clusterId: 'c_social', tier: 3, baseRadius: 20 },
    { id: 'c_com_events', label: 'Community Events', clusterId: 'c_social', tier: 3, baseRadius: 18 },
    { id: 'c_st_soc', label: 'Street Socializing', clusterId: 'c_social', tier: 3, baseRadius: 18 },

    // Tier 3: Rituals & Traditions
    { id: 'c_rel_gath', label: 'Religious Gatherings', clusterId: 'c_rituals', tier: 3, baseRadius: 20 },
    { id: 'c_ceremony', label: 'Ceremonies', clusterId: 'c_rituals', tier: 3, baseRadius: 16 },
    { id: 'c_festival', label: 'Festivals', clusterId: 'c_rituals', tier: 3, baseRadius: 24 },
    { id: 'c_seasonal', label: 'Seasonal Events', clusterId: 'c_rituals', tier: 3, baseRadius: 20 },
    { id: 'c_wedding', label: 'Wedding Processions', clusterId: 'c_rituals', tier: 3, baseRadius: 16 },
    { id: 'c_funeral', label: 'Funeral Gatherings', clusterId: 'c_rituals', tier: 3, baseRadius: 16 },

    // Tier 3: Informal Economies
    { id: 'c_st_vend', label: 'Street Vendors', clusterId: 'c_informal', tier: 3, baseRadius: 22 },
    { id: 'c_inf_mkt', label: 'Informal Markets', clusterId: 'c_informal', tier: 3, baseRadius: 24 },
    { id: 'c_mob_vend', label: 'Mobile Vendors', clusterId: 'c_informal', tier: 3, baseRadius: 18 },
    { id: 'c_pop_up', label: 'Pop-up Shops', clusterId: 'c_informal', tier: 3, baseRadius: 16 },
    { id: 'c_repair', label: 'Repair Stalls', clusterId: 'c_informal', tier: 3, baseRadius: 16 },

    // Tier 3: Identity & Expression
    { id: 'c_murals', label: 'Murals', clusterId: 'c_identity', tier: 3, baseRadius: 20 },
    { id: 'c_pub_art', label: 'Public Art', clusterId: 'c_identity', tier: 3, baseRadius: 22 },
    { id: 'c_cult_sign', label: 'Cultural Signage', clusterId: 'c_identity', tier: 3, baseRadius: 18 },
    { id: 'c_lang_pres', label: 'Language Presence', clusterId: 'c_identity', tier: 3, baseRadius: 16 },
    { id: 'c_loc_sym', label: 'Local Symbols', clusterId: 'c_identity', tier: 3, baseRadius: 18 },
    { id: 'c_arch_orn', label: 'Arch. Ornament', clusterId: 'c_identity', tier: 3, baseRadius: 16 },

    // Tier 3: Leisure & Entertainment
    { id: 'c_night_den', label: 'Nightlife Density', clusterId: 'c_leisure', tier: 3, baseRadius: 24 },
    { id: 'c_music_ven', label: 'Music Venues', clusterId: 'c_leisure', tier: 3, baseRadius: 20 },
    { id: 'c_sports', label: 'Sports Spaces', clusterId: 'c_leisure', tier: 3, baseRadius: 22 },
    { id: 'c_pub_perf', label: 'Public Performances', clusterId: 'c_leisure', tier: 3, baseRadius: 18 },
    { id: 'c_gaming', label: 'Gaming Spaces', clusterId: 'c_leisure', tier: 3, baseRadius: 16 },

    // Tier 3: Community Structure
    { id: 'c_fam_net', label: 'Family Networks', clusterId: 'c_community', tier: 3, baseRadius: 24 },
    { id: 'c_rel_com', label: 'Religious Communities', clusterId: 'c_community', tier: 3, baseRadius: 22 },
    { id: 'c_age_grp', label: 'Age-Based Groups', clusterId: 'c_community', tier: 3, baseRadius: 18 },
    { id: 'c_eth_com', label: 'Ethnic Communities', clusterId: 'c_community', tier: 3, baseRadius: 20 },
    { id: 'c_coop_org', label: 'Co-op Organizations', clusterId: 'c_community', tier: 3, baseRadius: 16 },

    // Tier 3: Cultural Institutions
    { id: 'c_rel_bldg', label: 'Religious Buildings', clusterId: 'c_inst', tier: 3, baseRadius: 24 },
    { id: 'c_cult_ctr', label: 'Cultural Centers', clusterId: 'c_inst', tier: 3, baseRadius: 22 },
    { id: 'c_museum', label: 'Museums', clusterId: 'c_inst', tier: 3, baseRadius: 20 },
    { id: 'c_theater', label: 'Theaters', clusterId: 'c_inst', tier: 3, baseRadius: 18 },
    { id: 'c_library', label: 'Libraries', clusterId: 'c_inst', tier: 3, baseRadius: 18 },
    { id: 'c_com_hall', label: 'Community Halls', clusterId: 'c_inst', tier: 3, baseRadius: 16 },

    // Tier 4: Urban Behaviors
    { id: 'u_night_mkt', label: 'Night Markets', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_st_cong', label: 'Street Congregation', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_food_tour', label: 'Food Tourism', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_eve_st_life', label: 'Evening Street Life', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_plaza_occ', label: 'Plaza Occupation', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_inf_seat', label: 'Informal Seating', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_soc_clust', label: 'Social Clustering', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_temp_close', label: 'Temp Street Closures', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_crowd_surge', label: 'Crowd Surges', clusterId: 'urban_behavior', tier: 4, baseRadius: 24 },
    { id: 'u_cerem_rt', label: 'Ceremonial Routes', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_sw_comm', label: 'Sidewalk Commerce', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_temp_mkt', label: 'Temporary Markets', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_den_ret', label: 'Dense Retail Clusters', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_tour_attr', label: 'Tourism Attraction', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_nbhd_id', label: 'Neighborhood Identity', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_cult_land', label: 'Cultural Landmarks', clusterId: 'urban_behavior', tier: 4, baseRadius: 24 },
    { id: 'u_nt_st_act', label: 'Nighttime St. Activity', clusterId: 'urban_behavior', tier: 4, baseRadius: 24 },
    { id: 'u_youth_gath', label: 'Youth Gatherings', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_events', label: 'Event Crowds', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_clust_hsg', label: 'Clustered Housing', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_share_crt', label: 'Shared Courtyards', clusterId: 'urban_behavior', tier: 4, baseRadius: 20 },
    { id: 'u_com_spc', label: 'Community Spaces', clusterId: 'urban_behavior', tier: 4, baseRadius: 22 },
    { id: 'u_cult_dist', label: 'Cultural Districts', clusterId: 'urban_behavior', tier: 4, baseRadius: 24 },
    { id: 'u_edu_gath', label: 'Educational Gathering', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },
    { id: 'u_civic_part', label: 'Civic Participation', clusterId: 'urban_behavior', tier: 4, baseRadius: 18 },

    // Tier 4: Design Pressures
    { id: 'p_gather', label: 'Gathering Pressure', clusterId: 'pressure', tier: 4, baseRadius: 24 },
    { id: 'p_st_life', label: 'Street Life Pressure', clusterId: 'pressure', tier: 4, baseRadius: 24 },
    { id: 'p_identity', label: 'Identity Pressure', clusterId: 'pressure', tier: 4, baseRadius: 22 },
    { id: 'p_festival', label: 'Festival Pressure', clusterId: 'pressure', tier: 4, baseRadius: 22 },
];

const EDGES: EdgeDef[] = [
    // Causal
    { source: 'c_st_food', target: 'u_eve_st_life', type: 'causal', strength: 0.9 },
    { source: 'u_eve_st_life', target: 'u_night_mkt', type: 'causal', strength: 0.85 },
    { source: 'c_festival', target: 'u_crowd_surge', type: 'causal', strength: 0.95 },
    { source: 'c_festival', target: 'u_temp_close', type: 'causal', strength: 0.8 },
    { source: 'c_out_soc', target: 'p_gather', type: 'causal', strength: 0.85 },
    { source: 'c_com_events', target: 'p_gather', type: 'causal', strength: 0.8 },

    // Reinforcing
    { source: 'c_loc_sym', target: 'u_tour_attr', type: 'reinforcing', strength: 0.85 },
    { source: 'u_tour_attr', target: 'c_cult_bldg', type: 'reinforcing', strength: 0.75 }, // using an implicit node concept but mapped to u_cult_land
    { source: 'u_cult_land', target: 'c_loc_sym', type: 'reinforcing', strength: 0.8 },

    // Pressures
    { source: 'c_out_soc', target: 'p_gather', type: 'causal', strength: 0.9 },
    { source: 'c_pub_gath', target: 'p_gather', type: 'causal', strength: 0.85 },
    { source: 'c_com_events', target: 'p_gather', type: 'causal', strength: 0.8 },

    { source: 'c_st_vend', target: 'p_st_life', type: 'causal', strength: 0.95 },
    { source: 'c_out_dine', target: 'p_st_life', type: 'causal', strength: 0.85 },
    { source: 'c_night_den', target: 'p_st_life', type: 'causal', strength: 0.9 },

    { source: 'c_loc_sym', target: 'p_identity', type: 'causal', strength: 0.9 },
    { source: 'c_murals', target: 'p_identity', type: 'causal', strength: 0.85 },
    { source: 'c_lang_pres', target: 'p_identity', type: 'causal', strength: 0.8 },

    { source: 'c_festival', target: 'p_festival', type: 'causal', strength: 0.95 },
    { source: 'c_ceremony', target: 'p_festival', type: 'causal', strength: 0.85 },
    { source: 'c_seasonal', target: 'p_festival', type: 'causal', strength: 0.8 },
];

const GOAL_CONFIG: Record<string, GoalConfig> = {
    'Public Space Design': {
        focus: ['c_pub_gath', 'c_out_soc', 'c_festival', 'p_gather', 'p_festival', 'u_plaza_occ', 'u_crowd_surge'],
        weights: { c_pub_gath: 0.95, c_out_soc: 0.9, c_festival: 0.85, p_gather: 0.95, p_festival: 0.9, u_plaza_occ: 0.85, u_crowd_surge: 0.8 },
        path: ['c_festival', 'c_pub_gath', 'u_plaza_occ', 'p_gather', 'p_festival'],
    },
    'Ground Floor Programs': {
        focus: ['c_st_food', 'c_out_dine', 'c_st_vend', 'c_night_den', 'p_st_life', 'u_sw_comm', 'u_nt_st_act'],
        weights: { c_st_food: 0.9, c_out_dine: 0.95, c_st_vend: 0.85, c_night_den: 0.8, p_st_life: 0.95, u_sw_comm: 0.9, u_nt_st_act: 0.85 },
        path: ['c_st_vend', 'c_st_food', 'u_sw_comm', 'u_nt_st_act', 'p_st_life'],
    },
    'Architectural Form': {
        focus: ['c_murals', 'c_pub_art', 'c_arch_orn', 'c_loc_sym', 'p_identity', 'u_nbhd_id', 'u_cult_land'],
        weights: { c_murals: 0.8, c_pub_art: 0.85, c_arch_orn: 0.9, c_loc_sym: 0.95, p_identity: 0.9, u_nbhd_id: 0.85, u_cult_land: 0.8 },
        path: ['c_pub_art', 'c_arch_orn', 'c_loc_sym', 'u_nbhd_id', 'p_identity'],
    },
    'Identity & Expression': { // Alternative name to map to the user's intent for Identity
        focus: ['c_rel_bldg', 'c_cult_ctr', 'c_museum', 'c_theater', 'u_cult_dist', 'u_civic_part', 'u_tour_attr'],
        weights: { c_rel_bldg: 0.9, c_cult_ctr: 0.95, c_museum: 0.85, c_theater: 0.8, u_cult_dist: 0.95, u_civic_part: 0.8, u_tour_attr: 0.85 },
        path: ['c_cult_ctr', 'c_museum', 'u_cult_dist', 'u_civic_part', 'u_tour_attr'],
    },
    'Housing Typology': {
        focus: ['c_grp_size', 'c_fam_net', 'c_fam_gath', 'c_share_eat', 'u_clust_hsg', 'u_share_crt'],
        weights: { c_grp_size: 0.85, c_fam_net: 0.95, c_fam_gath: 0.9, c_share_eat: 0.8, u_clust_hsg: 0.9, u_share_crt: 0.85 },
        path: ['c_fam_net', 'c_fam_gath', 'c_share_eat', 'u_share_crt', 'u_clust_hsg'],
    },
};

const DATA_MODULES = [
    { nodeId: 'c_st_vend', label: 'Informal Economy Mapping', sources: ['Field Surveys', 'Mobile Payment Trace'] },
    { nodeId: 'c_night_den', label: 'Nighttime Actvity', sources: ['Social Media Check-ins', 'Event Registries'] },
    { nodeId: 'c_fam_net', label: 'Household Demographics', sources: ['Census Bureau', 'Sociological Surveys'] },
    { nodeId: 'c_festival', label: 'Event Calendars', sources: ['Municipal Event Permits', 'Tourism Board'] },
    { nodeId: 'u_tour_attr', label: 'Cultural Tourism', sources: ['TripAdvisor Data', 'Hotel Occupancy'] },
    { nodeId: 'c_cult_ctr', label: 'Institutional Mapping', sources: ['Cultural Ministry Data', 'OSM Amenities'] },
];

export const cultureData: StimulusData = {
    id: 'culture',
    label: 'Culture',
    description: 'How people live, gather, express identity, and perform daily rituals.',
    clusterColors: CLUSTER_COLORS,
    clusters: CLUSTERS,
    nodes: ALL_NODES,
    edges: EDGES,
    designGoals: Object.keys(GOAL_CONFIG),
    goalConfigs: GOAL_CONFIG,
    dataModules: DATA_MODULES,
};
