import type { StimulusData, EdgeDef, NodeDef, GoalConfig } from './types';

const CLUSTER_COLORS: Record<string, string> = {
    gov: '#3b82f6',          // Blue
    investor: '#8b5cf6',     // Purple
    community: '#ec4899',    // Pink
    business: '#10b981',     // Green
    cultural: '#f59e0b',     // Amber
    ngo: '#06b6d4',          // Cyan
    contractor: '#64748b',   // Slate
    agenda: '#84cc16',       // Lime (Tier 4)
    pressure: '#14b8a6',     // Teal (Tier 4)
};

const CLUSTERS = [
    { id: 'sh_gov', label: 'Government & Public Agencies', color: CLUSTER_COLORS.gov, members: ['sh_muni', 'sh_plan_dept', 'sh_transit_auth', 'sh_env_reg', 'sh_pub_hs', 'sh_emer_srv'] },
    { id: 'sh_inv', label: 'Investors & Developers', color: CLUSTER_COLORS.investor, members: ['sh_priv_dev', 'sh_inst_inv', 'sh_vc', 'sh_com_land'] },
    { id: 'sh_com', label: 'Local Community', color: CLUSTER_COLORS.community, members: ['sh_res', 'sh_nbhd_asn', 'sh_inf_wrk', 'sh_cult_grp', 'sh_com_ldr'] },
    { id: 'sh_biz', label: 'Businesses & Econ Actors', color: CLUSTER_COLORS.business, members: ['sh_loc_ret', 'sh_rest', 'sh_srv_prov', 'sh_night_ven', 'sh_mfg'] },
    { id: 'sh_cult', label: 'Cultural & Instit. Actors', color: CLUSTER_COLORS.cultural, members: ['sh_uni', 'sh_museum', 'sh_theater', 'sh_lib', 'sh_rel_inst', 'sh_arts_col'] },
    { id: 'sh_ngo', label: 'NGOs & Advocacy', color: CLUSTER_COLORS.ngo, members: ['sh_env_ngo', 'sh_soc_ngo', 'sh_adv_org', 'sh_int_dev'] },
    { id: 'sh_con', label: 'Contractors & Advisors', color: CLUSTER_COLORS.contractor, members: ['sh_arch', 'sh_eng', 'sh_surv', 'sh_const_frm', 'sh_tech_con'] },
];

const ALL_NODES: NodeDef[] = [
    // Tier 2: Clusters
    ...CLUSTERS.map(c => ({ id: c.id, label: c.label, clusterId: c.id, tier: 2 as const, baseRadius: 38 })),

    // Tier 3: Government
    { id: 'sh_muni', label: 'Municipal Government', clusterId: 'sh_gov', tier: 3, baseRadius: 24 },
    { id: 'sh_plan_dept', label: 'Planning Depts', clusterId: 'sh_gov', tier: 3, baseRadius: 22 },
    { id: 'sh_transit_auth', label: 'Transport Authorities', clusterId: 'sh_gov', tier: 3, baseRadius: 20 },
    { id: 'sh_env_reg', label: 'Env. Regulators', clusterId: 'sh_gov', tier: 3, baseRadius: 18 },
    { id: 'sh_pub_hs', label: 'Public Housing Auth.', clusterId: 'sh_gov', tier: 3, baseRadius: 20 },
    { id: 'sh_emer_srv', label: 'Emergency Services', clusterId: 'sh_gov', tier: 3, baseRadius: 18 },

    // Tier 3: Investors
    { id: 'sh_priv_dev', label: 'Private Developers', clusterId: 'sh_inv', tier: 3, baseRadius: 24 },
    { id: 'sh_inst_inv', label: 'Institutional Investors', clusterId: 'sh_inv', tier: 3, baseRadius: 22 },
    { id: 'sh_vc', label: 'VC Funds', clusterId: 'sh_inv', tier: 3, baseRadius: 18 },
    { id: 'sh_com_land', label: 'Commercial Landlords', clusterId: 'sh_inv', tier: 3, baseRadius: 22 },

    // Tier 3: Community
    { id: 'sh_res', label: 'Residents', clusterId: 'sh_com', tier: 3, baseRadius: 24 },
    { id: 'sh_nbhd_asn', label: 'Neighborhood Assns', clusterId: 'sh_com', tier: 3, baseRadius: 20 },
    { id: 'sh_inf_wrk', label: 'Informal Workers', clusterId: 'sh_com', tier: 3, baseRadius: 22 },
    { id: 'sh_cult_grp', label: 'Cultural Groups', clusterId: 'sh_com', tier: 3, baseRadius: 18 },
    { id: 'sh_com_ldr', label: 'Community Leaders', clusterId: 'sh_com', tier: 3, baseRadius: 20 },

    // Tier 3: Business
    { id: 'sh_loc_ret', label: 'Local Retailers', clusterId: 'sh_biz', tier: 3, baseRadius: 22 },
    { id: 'sh_rest', label: 'Restaurants/Cafes', clusterId: 'sh_biz', tier: 3, baseRadius: 20 },
    { id: 'sh_srv_prov', label: 'Service Providers', clusterId: 'sh_biz', tier: 3, baseRadius: 18 },
    { id: 'sh_night_ven', label: 'Nightlife Venues', clusterId: 'sh_biz', tier: 3, baseRadius: 20 },
    { id: 'sh_mfg', label: 'Small Manufacturing', clusterId: 'sh_biz', tier: 3, baseRadius: 18 },

    // Tier 3: Cultural
    { id: 'sh_uni', label: 'Universities/Schools', clusterId: 'sh_cult', tier: 3, baseRadius: 24 },
    { id: 'sh_museum', label: 'Museums', clusterId: 'sh_cult', tier: 3, baseRadius: 20 },
    { id: 'sh_theater', label: 'Theaters', clusterId: 'sh_cult', tier: 3, baseRadius: 18 },
    { id: 'sh_lib', label: 'Libraries', clusterId: 'sh_cult', tier: 3, baseRadius: 18 },
    { id: 'sh_rel_inst', label: 'Religious Inst.', clusterId: 'sh_cult', tier: 3, baseRadius: 22 },
    { id: 'sh_arts_col', label: 'Arts Collectives', clusterId: 'sh_cult', tier: 3, baseRadius: 16 },

    // Tier 3: NGOs
    { id: 'sh_env_ngo', label: 'Environmental NGOs', clusterId: 'sh_ngo', tier: 3, baseRadius: 20 },
    { id: 'sh_soc_ngo', label: 'Social Welfare NGOs', clusterId: 'sh_ngo', tier: 3, baseRadius: 20 },
    { id: 'sh_adv_org', label: 'Advocacy Orgs', clusterId: 'sh_ngo', tier: 3, baseRadius: 22 },
    { id: 'sh_int_dev', label: 'Intl Dev Agencies', clusterId: 'sh_ngo', tier: 3, baseRadius: 18 },

    // Tier 3: Contractors
    { id: 'sh_arch', label: 'Architects', clusterId: 'sh_con', tier: 3, baseRadius: 22 },
    { id: 'sh_eng', label: 'Engineers', clusterId: 'sh_con', tier: 3, baseRadius: 22 },
    { id: 'sh_surv', label: 'Surveyors', clusterId: 'sh_con', tier: 3, baseRadius: 16 },
    { id: 'sh_const_frm', label: 'Construction Firms', clusterId: 'sh_con', tier: 3, baseRadius: 24 },
    { id: 'sh_tech_con', label: 'Technical Consultants', clusterId: 'sh_con', tier: 3, baseRadius: 18 },

    // Tier 4: Agendas / Leverage (Urban Behaviors in this context represent actions/leverages)
    { id: 'a_code_comp', label: 'Code Compliance', clusterId: 'agenda', tier: 4, baseRadius: 22 },
    { id: 'a_pub_safe', label: 'Public Safety', clusterId: 'agenda', tier: 4, baseRadius: 20 },
    { id: 'a_tax_rev', label: 'Tax Revenue', clusterId: 'agenda', tier: 4, baseRadius: 22 },
    { id: 'a_roi', label: 'Maximize ROI', clusterId: 'agenda', tier: 4, baseRadius: 24 },
    { id: 'a_brand_vis', label: 'Brand Visibility', clusterId: 'agenda', tier: 4, baseRadius: 18 },
    { id: 'a_fund_ctl', label: 'Funding Control', clusterId: 'agenda', tier: 4, baseRadius: 24 },
    { id: 'a_livability', label: 'Livability', clusterId: 'agenda', tier: 4, baseRadius: 22 },
    { id: 'a_cult_id', label: 'Cultural Identity', clusterId: 'agenda', tier: 4, baseRadius: 20 },
    { id: 'a_prop_val', label: 'Property Value', clusterId: 'agenda', tier: 4, baseRadius: 22 },
    { id: 'a_protest', label: 'Protest Power', clusterId: 'agenda', tier: 4, baseRadius: 18 },
    { id: 'a_cust_flow', label: 'Customer Flow', clusterId: 'agenda', tier: 4, baseRadius: 22 },
    { id: 'a_lease_ctl', label: 'Lease Control', clusterId: 'agenda', tier: 4, baseRadius: 20 },
    { id: 'a_edu_eng', label: 'Educational Engagement', clusterId: 'agenda', tier: 4, baseRadius: 18 },
    { id: 'a_grant_fund', label: 'Grant Funding', clusterId: 'agenda', tier: 4, baseRadius: 20 },
    { id: 'a_env_sus', label: 'Environmental Sust.', clusterId: 'agenda', tier: 4, baseRadius: 22 },
    { id: 'a_soc_eq', label: 'Social Equity', clusterId: 'agenda', tier: 4, baseRadius: 24 },
    { id: 'a_pol_lob', label: 'Political Lobbying', clusterId: 'agenda', tier: 4, baseRadius: 20 },
    { id: 'a_tech_feas', label: 'Technical Feasibility', clusterId: 'agenda', tier: 4, baseRadius: 22 },
    { id: 'a_cost_ctl', label: 'Cost Control', clusterId: 'agenda', tier: 4, baseRadius: 24 },

    // Tier 4: Design Pressures
    { id: 'p_compliance', label: 'Compliance Pressure', clusterId: 'pressure', tier: 4, baseRadius: 24 },
    { id: 'p_profit', label: 'Profitability Pressure', clusterId: 'pressure', tier: 4, baseRadius: 24 },
    { id: 'p_market_app', label: 'Market Appeal Pressure', clusterId: 'pressure', tier: 4, baseRadius: 22 },
    { id: 'p_program', label: 'Programming Pressure', clusterId: 'pressure', tier: 4, baseRadius: 20 },
    { id: 'p_timing', label: 'Timing Pressure', clusterId: 'pressure', tier: 4, baseRadius: 22 },
    { id: 'p_soc_coh', label: 'Social Cohesion Pressure', clusterId: 'pressure', tier: 4, baseRadius: 22 },
    { id: 'p_cult_pres', label: 'Cultural Preservation', clusterId: 'pressure', tier: 4, baseRadius: 20 },
    { id: 'p_access', label: 'Accessibility Pressure', clusterId: 'pressure', tier: 4, baseRadius: 22 },
    { id: 'p_foot_traf', label: 'Foot Traffic Pressure', clusterId: 'pressure', tier: 4, baseRadius: 24 },
    { id: 'p_equity', label: 'Social Equity Pressure', clusterId: 'pressure', tier: 4, baseRadius: 24 },
    { id: 'p_sustain', label: 'Sustainability Pressure', clusterId: 'pressure', tier: 4, baseRadius: 22 },
    { id: 'p_construct', label: 'Constructability', clusterId: 'pressure', tier: 4, baseRadius: 22 },
    { id: 'p_cost', label: 'Cost Pressure', clusterId: 'pressure', tier: 4, baseRadius: 24 },
];

const EDGES: EdgeDef[] = [
    // Causal
    { source: 'a_fund_ctl', target: 'a_roi', type: 'causal', strength: 0.9 },
    { source: 'a_roi', target: 'p_profit', type: 'causal', strength: 0.95 },
    { source: 'sh_res', target: 'a_protest', type: 'causal', strength: 0.85 },
    { source: 'a_protest', target: 'p_timing', type: 'causal', strength: 0.9 }, // Protests cause delays
    { source: 'a_protest', target: 'p_cost', type: 'causal', strength: 0.8 },
    { source: 'sh_adv_org', target: 'a_pol_lob', type: 'causal', strength: 0.85 },
    { source: 'a_pol_lob', target: 'p_sustain', type: 'causal', strength: 0.8 },
    { source: 'sh_uni', target: 'a_cult_id', type: 'causal', strength: 0.75 },
    { source: 'a_cult_id', target: 'p_market_app', type: 'causal', strength: 0.8 },
    { source: 'sh_muni', target: 'a_code_comp', type: 'causal', strength: 0.95 },

    // Inverse
    { source: 'a_protest', target: 'a_pol_lob', type: 'inverse', strength: 0.75 }, // Simplification: opposition lowers developer political capital
    { source: 'a_code_comp', target: 'sh_inf_wrk', type: 'inverse', strength: 0.85 }, // Enforcement reduces informal economy

    // Reinforcing
    { source: 'sh_loc_ret', target: 'a_cust_flow', type: 'reinforcing', strength: 0.85 },
    { source: 'a_cust_flow', target: 'sh_res', type: 'reinforcing', strength: 0.8 },
    { source: 'sh_res', target: 'sh_loc_ret', type: 'reinforcing', strength: 0.75 },

    { source: 'sh_transit_auth', target: 'sh_priv_dev', type: 'reinforcing', strength: 0.85 },
    { source: 'sh_priv_dev', target: 'a_tax_rev', type: 'reinforcing', strength: 0.8 },
    { source: 'a_tax_rev', target: 'sh_transit_auth', type: 'reinforcing', strength: 0.75 },

    // Pressures
    { source: 'sh_muni', target: 'p_compliance', type: 'causal', strength: 0.95 },
    { source: 'sh_plan_dept', target: 'p_compliance', type: 'causal', strength: 0.9 },
    { source: 'sh_priv_dev', target: 'p_profit', type: 'causal', strength: 0.95 },
    { source: 'sh_priv_dev', target: 'p_timing', type: 'causal', strength: 0.9 },
    { source: 'sh_res', target: 'p_soc_coh', type: 'causal', strength: 0.85 },
    { source: 'sh_cult_grp', target: 'p_cult_pres', type: 'causal', strength: 0.9 },
    { source: 'sh_loc_ret', target: 'p_foot_traf', type: 'causal', strength: 0.95 },
    { source: 'sh_soc_ngo', target: 'p_equity', type: 'causal', strength: 0.9 },
    { source: 'sh_env_ngo', target: 'p_sustain', type: 'causal', strength: 0.9 },
    { source: 'sh_const_frm', target: 'p_construct', type: 'causal', strength: 0.95 },
    { source: 'sh_eng', target: 'p_cost', type: 'causal', strength: 0.85 },
];

const GOAL_CONFIG: Record<string, GoalConfig> = {
    'Profitability Potential': {
        focus: ['sh_priv_dev', 'sh_inst_inv', 'a_roi', 'a_fund_ctl', 'p_profit', 'p_timing', 'sh_const_frm'],
        weights: { sh_priv_dev: 0.95, sh_inst_inv: 0.85, a_roi: 0.95, a_fund_ctl: 0.9, p_profit: 0.95, p_timing: 0.85, sh_const_frm: 0.8 },
        path: ['sh_inst_inv', 'a_fund_ctl', 'a_roi', 'sh_priv_dev', 'p_profit'],
    },
    'Project Approval Risk': {
        focus: ['sh_plan_dept', 'sh_muni', 'sh_res', 'sh_nbhd_asn', 'a_code_comp', 'a_protest', 'p_compliance'],
        weights: { sh_plan_dept: 0.95, sh_muni: 0.9, sh_res: 0.85, sh_nbhd_asn: 0.9, a_code_comp: 0.95, a_protest: 0.85, p_compliance: 0.9 },
        path: ['sh_nbhd_asn', 'a_protest', 'sh_muni', 'a_code_comp', 'p_compliance'],
    },
    'Participatory Design': {
        focus: ['sh_res', 'sh_com_ldr', 'sh_cult_grp', 'sh_adv_org', 'p_soc_coh', 'p_cult_pres', 'a_livability'],
        weights: { sh_res: 0.95, sh_com_ldr: 0.9, sh_cult_grp: 0.85, sh_adv_org: 0.8, p_soc_coh: 0.9, p_cult_pres: 0.85, a_livability: 0.95 },
        path: ['sh_adv_org', 'sh_com_ldr', 'sh_res', 'a_livability', 'p_soc_coh'],
    },
    'Economic Vibrancy': {
        focus: ['sh_loc_ret', 'sh_rest', 'sh_inf_wrk', 'a_cust_flow', 'p_foot_traf', 'a_brand_vis', 'a_tax_rev'],
        weights: { sh_loc_ret: 0.95, sh_rest: 0.9, sh_inf_wrk: 0.8, a_cust_flow: 0.95, p_foot_traf: 0.9, a_brand_vis: 0.85, a_tax_rev: 0.75 },
        path: ['sh_loc_ret', 'a_cust_flow', 'p_foot_traf', 'a_tax_rev'],
    },
    'Sustainability Integration': {
        focus: ['sh_env_ngo', 'sh_env_reg', 'sh_arch', 'sh_eng', 'p_sustain', 'a_env_sus', 'a_tech_feas'],
        weights: { sh_env_ngo: 0.95, sh_env_reg: 0.9, sh_arch: 0.85, sh_eng: 0.85, p_sustain: 0.95, a_env_sus: 0.9, a_tech_feas: 0.8 },
        path: ['sh_env_ngo', 'sh_env_reg', 'a_env_sus', 'p_sustain', 'a_tech_feas'],
    },
};

const DATA_MODULES = [
    { nodeId: 'sh_res', label: 'Community Sentiment', sources: ['Town Hall Transcripts', 'Public Comment DBs'] },
    { nodeId: 'sh_priv_dev', label: 'Pro Forma Extractor', sources: ['Market Comps', 'Bond Issuances'] },
    { nodeId: 'sh_plan_dept', label: 'Entitlement Risk', sources: ['Past Zoning Decisions', 'Permit Timelines'] },
    { nodeId: 'sh_loc_ret', label: 'Economic Impact', sources: ['Chamber of Commerce', 'Tax Receipts'] },
    { nodeId: 'sh_cult_grp', label: 'Cultural Asset Map', sources: ['Heritage Registries', 'Local Archiving'] },
    { nodeId: 'p_cost', label: 'Cost Estimation', sources: ['RSMeans Data', 'Supplier Quotes'] },
];

export const stakeholdersData: StimulusData = {
    id: 'stakeholders',
    label: 'Stakeholders',
    description: 'Human actors, their motivations, leverages, and political influence on outcomes.',
    clusterColors: CLUSTER_COLORS,
    clusters: CLUSTERS,
    nodes: ALL_NODES,
    edges: EDGES,
    designGoals: Object.keys(GOAL_CONFIG),
    goalConfigs: GOAL_CONFIG,
    dataModules: DATA_MODULES,
};
