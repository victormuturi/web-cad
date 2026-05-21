/**
 * Shinagawa causal model — domains, factors, and an expanded causal loop registry.
 * Use `buildGraphFromLoops(selectedTitles)` to derive D3-ready nodes/links.
 */

import {
  getLayer3VariablesForParent,
  aggregateLayer3LinksToLayer2 as aggregateLayer3LinksToLayer2Inner,
  getMicroLinksForLayer2Edge as getMicroLinksForLayer2EdgeInner,
  getLayer3LinksForParent as getLayer3LinksForParentInner,
  labelForNodeId,
} from './layer3Pilot.js'

export const DOMAINS = [
  {
    domain: 'Mobility',
    factors: [
      { id: 'accessibility', label: 'Accessibility' },
      { id: 'commuterFlow', label: 'Commuter flow' },
      { id: 'walkingDistance', label: 'Walking distance' },
      { id: 'stationProximity', label: 'Station proximity' },
      {
        id: 'pedestrianContinuity',
        label: 'Pedestrian continuity',
        subVariables: getLayer3VariablesForParent('pedestrianContinuity'),
      },
      {
        id: 'crossBlockPermeability',
        label: 'Cross-block permeability',
        subVariables: getLayer3VariablesForParent('crossBlockPermeability'),
      },
      { id: 'transitTransferFriction', label: 'Transit transfer friction' },
      { id: 'microAccessibility', label: 'Micro-accessibility' },
      { id: 'wayfindingClarity', label: 'Wayfinding clarity' },
      {
        id: 'walkingComfort',
        label: 'Walking comfort',
        subVariables: getLayer3VariablesForParent('walkingComfort'),
      },
      { id: 'pedestrianCongestion', label: 'Pedestrian congestion' },
      { id: 'transitConnectivity', label: 'Transit connectivity' },
      { id: 'dwellTime', label: 'Dwell time' },
    ],
  },
  {
    domain: 'Land',
    factors: [
      { id: 'landValue', label: 'Land value' },
      { id: 'parcelSize', label: 'Parcel size' },
      { id: 'landAssembly', label: 'Land assembly' },
      { id: 'ownershipFragmentation', label: 'Ownership fragmentation' },
      { id: 'redevelopmentIncentive', label: 'Redevelopment incentive' },
      { id: 'vacancyPressure', label: 'Vacancy pressure' },
      { id: 'parcelConsolidation', label: 'Parcel consolidation' },
      { id: 'speculativeHolding', label: 'Speculative holding' },
    ],
  },
  {
    domain: 'Development',
    factors: [
      { id: 'developmentPressure', label: 'Development pressure' },
      { id: 'developmentScale', label: 'Development scale' },
      { id: 'towerTypology', label: 'Tower typology' },
      { id: 'mixedUseIntensity', label: 'Mixed-use intensity' },
      { id: 'constructionDisruption', label: 'Construction disruption' },
      { id: 'infrastructureInvestment', label: 'Infrastructure investment' },
      { id: 'developerConcentration', label: 'Developer concentration' },
      {
        id: 'residentialProgramRatio',
        label: 'Residential program ratio',
        subVariables: getLayer3VariablesForParent('residentialProgramRatio'),
      },
      { id: 'decliningOfficeDemand', label: 'Declining office demand' },
      { id: 'underusedBuildingStock', label: 'Underused building stock' },
      { id: 'redevelopmentFlexibility', label: 'Redevelopment flexibility' },
    ],
  },
  {
    domain: 'Program',
    factors: [
      { id: 'programDiversity', label: 'Program diversity' },
      { id: 'retailStructure', label: 'Retail structure' },
      { id: 'foodSupplyType', label: 'Food supply type' },
      { id: 'temporalDiversity', label: 'Temporal diversity' },
      { id: 'nightActivity', label: 'Night activity' },
      { id: 'publicProgramIntensity', label: 'Public program intensity' },
      { id: 'culturalProgramDiversity', label: 'Cultural program diversity' },
      { id: 'retailAffordability', label: 'Retail affordability' },
      { id: 'chainRetailDominance', label: 'Chain retail dominance' },
      { id: 'fineGrainRetail', label: 'Fine-grain retail' },
      {
        id: 'groundFloorActivation',
        label: 'Ground-floor activation',
        subVariables: getLayer3VariablesForParent('groundFloorActivation'),
      },
      {
        id: 'groundFloorVacancy',
        label: 'Ground-floor vacancy',
        subVariables: getLayer3VariablesForParent('groundFloorVacancy'),
      },
      { id: 'commercialViability', label: 'Commercial viability' },
      { id: 'retailDiscoverability', label: 'Retail discoverability' },
      { id: 'spilloverRetail', label: 'Spillover retail' },
      { id: 'commercialStability', label: 'Commercial stability' },
      { id: 'commercialTenancyDiversity', label: 'Commercial tenancy diversity' },
      { id: 'healthcareProgramExpansion', label: 'Healthcare program expansion' },
      { id: 'publicProgramExpansion', label: 'Public program expansion' },
      { id: 'mixedUseConversion', label: 'Mixed-use conversion' },
      { id: 'commercialResilience', label: 'Commercial resilience' },
      { id: 'undergroundCommercialVacancy', label: 'Underground commercial vacancy' },
    ],
  },
  {
    domain: 'Social',
    factors: [
      { id: 'populationDensity', label: 'Population density' },
      { id: 'userDemand', label: 'User demand' },
      { id: 'housingAffordability', label: 'Housing affordability' },
      { id: 'residentRetention', label: 'Resident retention' },
      { id: 'visitorPressure', label: 'Visitor pressure' },
      { id: 'socialMixing', label: 'Social mixing' },
      { id: 'perceivedOpenness', label: 'Perceived openness' },
      { id: 'communityAttachment', label: 'Community attachment' },
      { id: 'publicSpaceDemand', label: 'Public space demand' },
      { id: 'pedestrianActivity', label: 'Pedestrian activity' },
      { id: 'perceivedSafety', label: 'Perceived safety' },
      {
        id: 'publicSpaceOccupation',
        label: 'Public-space occupation',
        subVariables: getLayer3VariablesForParent('publicSpaceOccupation'),
      },
      { id: 'dailyPublicActivity', label: 'Daily public activity' },
      { id: 'passiveSurveillance', label: 'Passive surveillance' },
      { id: 'placeIdentity', label: 'Place identity' },
      { id: 'publicAttachment', label: 'Public attachment' },
      { id: 'eveningActivity', label: 'Evening activity' },
      { id: 'voluntaryOccupation', label: 'Voluntary occupation' },
      { id: 'dailyLocalOccupation', label: 'Daily local occupation' },
      { id: 'neighborhoodServiceDependency', label: 'Neighborhood service dependency' },
      { id: 'temporalOccupation', label: 'Temporal occupation' },
    ],
  },
  {
    domain: 'Governance',
    factors: [
      { id: 'planningControl', label: 'Planning control' },
      { id: 'investmentPriority', label: 'Investment priority' },
      { id: 'zoningFlexibility', label: 'Zoning flexibility' },
      { id: 'publicPrivatePartnership', label: 'Public-private partnership' },
      { id: 'redevelopmentRegulation', label: 'Redevelopment regulation' },
      { id: 'disasterMitigationPolicy', label: 'Disaster mitigation policy' },
      { id: 'infrastructureSubsidy', label: 'Infrastructure subsidy' },
    ],
  },
  {
    domain: 'Environment',
    factors: [
      { id: 'waterfrontProximity', label: 'Waterfront proximity' },
      {
        id: 'floodRisk',
        label: 'Flood risk',
        subVariables: [
          {
            id: 'pluvialExposureScore',
            label: 'Pluvial exposure score',
            parentId: 'floodRisk',
            domain: 'Environment',
            layer: 3,
            description: 'Relative exposure to ponding or sheet flow under intense rainfall.',
            evidence: [
              {
                type: 'hazard',
                note: 'Relative rank vs catchment peers.',
                sourceHint: 'hydrology overlays / historical flood marks',
              },
            ],
            links: [],
          },
          {
            id: 'drainageCapacityGap',
            label: 'Drainage capacity gap',
            parentId: 'floodRisk',
            domain: 'Environment',
            layer: 3,
            description: 'Mismatch between conveyance capacity and upstream contributing runoff.',
            evidence: [
              {
                type: 'infrastructure',
                note: 'Capacity vs contributing area.',
                sourceHint: 'catchment studies / maintenance records',
              },
            ],
            links: [],
          },
        ],
      },
      { id: 'fireRisk', label: 'Fire risk' },
      { id: 'windCorridorContinuity', label: 'Wind corridor continuity' },
      { id: 'heatIslandIntensity', label: 'Heat island intensity' },
      { id: 'stormwaterPermeability', label: 'Stormwater permeability' },
      { id: 'climateExposure', label: 'Climate exposure' },
      { id: 'waterfrontAmenity', label: 'Waterfront amenity' },
      { id: 'openSpaceProvision', label: 'Open space provision' },
      {
        id: 'visualPermeability',
        label: 'Visual permeability',
        subVariables: getLayer3VariablesForParent('visualPermeability'),
      },
      { id: 'streetActivation', label: 'Street activation' },
      { id: 'spatialFragmentation', label: 'Spatial fragmentation' },
    ],
  },
]

/** Map factor id → domain name (for styling / legend). */
export const factorDomainById = Object.fromEntries(
  DOMAINS.flatMap((d) => d.factors.map((f) => [f.id, d.domain])),
)

/** Flat list of all factors with domain (reference). */
export const ALL_FACTORS = DOMAINS.flatMap((d) =>
  d.factors.map((f) => ({ ...f, domain: d.domain })),
)

export const factorLabelById = Object.fromEntries(ALL_FACTORS.map((f) => [f.id, f.label]))

/** All Layer 2 / main graph variable ids (for Layer 3 parent resolution). */
export const MAIN_FACTOR_ID_SET = new Set(ALL_FACTORS.map((f) => f.id))

export function aggregateLayer3LinksToLayer2() {
  return aggregateLayer3LinksToLayer2Inner(MAIN_FACTOR_ID_SET)
}

export function getMicroLinksForLayer2Edge(sourceLayer2Id, targetLayer2Id) {
  return getMicroLinksForLayer2EdgeInner(sourceLayer2Id, targetLayer2Id, MAIN_FACTOR_ID_SET)
}

export function getLayer3LinksForParent(parentId) {
  return getLayer3LinksForParentInner(parentId, MAIN_FACTOR_ID_SET)
}

export function labelForMicroOrFactorId(id) {
  return labelForNodeId(id, factorLabelById)
}

function linkPathLabels(links) {
  if (!links.length) return []
  const out = [factorLabelById[links[0].source] || links[0].source]
  for (const l of links) {
    out.push(factorLabelById[l.target] || l.target)
  }
  return out
}

function withLoopField(links, loopTitle) {
  return links.map((l) => ({ ...l, loop: loopTitle }))
}

/**
 * @param {object} meta - registry fields except path/links
 * @param {Array<{ source: string, target: string, sign: number, strength: number }>} rawLinks
 */
function defineLoop(meta, rawLinks) {
  const title = meta.title
  const links = withLoopField(rawLinks, title)
  return {
    ...meta,
    path: linkPathLabels(rawLinks),
    links,
  }
}

/**
 * Causal loop registry: each entry has evidence metadata, `sourceGroup`, and ordered `path` (variable labels).
 * `links` use factor ids for the graph; `path` uses human-readable names.
 */
export const CAUSAL_LOOPS = [
  defineLoop(
    {
      id: 'L1',
      title: 'Waterfront Value Loop',
      type: 'R',
      sourceType: 'planning',
      sourceGroup: 'current_event',
      urgency: 4,
      confidence: 'medium',
      summary:
        'Waterfront proximity lifts land value and investment, feeding back into larger-scale development pressure around Shinagawa.',
    },
    [
      { source: 'waterfrontProximity', target: 'landValue', sign: 1, strength: 2.5 },
      { source: 'landValue', target: 'developmentPressure', sign: 1, strength: 2 },
      { source: 'developmentPressure', target: 'developmentScale', sign: 1, strength: 2 },
      { source: 'developmentScale', target: 'investmentPriority', sign: 1, strength: 1.5 },
      { source: 'investmentPriority', target: 'waterfrontProximity', sign: 1, strength: 2 },
    ],
  ),
  defineLoop(
    {
      id: 'L2',
      title: 'Flood Constraint Loop',
      type: 'B',
      sourceType: 'observation',
      sourceGroup: 'user_local',
      urgency: 5,
      confidence: 'high',
      summary:
        'Flood exposure tightens planning and dampens land-driven investment, partially countering runaway development and exposure.',
    },
    [
      { source: 'floodRisk', target: 'planningControl', sign: 1, strength: 2.5 },
      { source: 'planningControl', target: 'developmentPressure', sign: -1, strength: 2 },
      { source: 'developmentPressure', target: 'developmentScale', sign: 1, strength: 1.5 },
      { source: 'developmentScale', target: 'floodRisk', sign: 1, strength: 2 },
      { source: 'floodRisk', target: 'landValue', sign: -1, strength: 1.5 },
      { source: 'landValue', target: 'investmentPriority', sign: -1, strength: 1 },
      { source: 'investmentPriority', target: 'planningControl', sign: 1, strength: 1.5 },
    ],
  ),
  defineLoop(
    {
      id: 'L3',
      title: 'Retail Homogenization Loop',
      type: 'B',
      sourceType: 'user',
      sourceGroup: 'user_local',
      urgency: 3,
      confidence: 'medium',
      summary:
        'Large development scale correlates with more homogeneous retail and food supply, which erodes diversity and eventually feeds back on development appetite.',
    },
    [
      { source: 'developmentScale', target: 'retailStructure', sign: -1, strength: 2 },
      { source: 'retailStructure', target: 'foodSupplyType', sign: -1, strength: 2 },
      { source: 'foodSupplyType', target: 'programDiversity', sign: -1, strength: 1.5 },
      { source: 'programDiversity', target: 'userDemand', sign: -1, strength: 2 },
      { source: 'userDemand', target: 'developmentPressure', sign: -1, strength: 1.5 },
      { source: 'developmentPressure', target: 'developmentScale', sign: 1, strength: 1.5 },
    ],
  ),
  defineLoop(
    {
      id: 'L4',
      title: 'Housing Displacement Loop',
      type: 'R',
      sourceType: 'history',
      sourceGroup: 'historical_layer',
      urgency: 4,
      confidence: 'high',
      summary:
        'Rising land values squeeze affordability and reshape who can live nearby, which changes density and demand in ways that push land values further.',
    },
    [
      { source: 'landValue', target: 'housingAffordability', sign: -1, strength: 2.5 },
      { source: 'housingAffordability', target: 'populationDensity', sign: -1, strength: 2 },
      { source: 'populationDensity', target: 'userDemand', sign: -1, strength: 1.5 },
      { source: 'userDemand', target: 'developmentPressure', sign: 1, strength: 2 },
      { source: 'developmentPressure', target: 'landValue', sign: 1, strength: 2 },
    ],
  ),
  defineLoop(
    {
      id: 'L5',
      title: 'Fire Clearance Loop',
      type: 'B',
      sourceType: 'news',
      sourceGroup: 'current_event',
      urgency: 4,
      confidence: 'medium',
      summary:
        'Fire risk elevates regulatory attention and investment trade-offs, altering parcel patterns until risk and development reach a contested balance.',
    },
    [
      { source: 'fireRisk', target: 'planningControl', sign: 1, strength: 2 },
      { source: 'planningControl', target: 'investmentPriority', sign: 1, strength: 1.5 },
      { source: 'investmentPriority', target: 'developmentPressure', sign: 1, strength: 2 },
      { source: 'developmentPressure', target: 'developmentScale', sign: 1, strength: 2 },
      { source: 'developmentScale', target: 'parcelSize', sign: 1, strength: 1.5 },
      { source: 'parcelSize', target: 'fireRisk', sign: -1, strength: 1.5 },
    ],
  ),
  defineLoop(
    {
      id: 'L6',
      title: 'Walkability Decay Loop',
      type: 'B',
      sourceType: 'observation',
      sourceGroup: 'user_local',
      urgency: 3,
      confidence: 'medium',
      summary:
        'Bigger built form stretches walking distances and weakens fine-grained program mix, which erodes accessibility and commuter vitality that had supported scale.',
    },
    [
      { source: 'developmentScale', target: 'walkingDistance', sign: 1, strength: 2 },
      { source: 'walkingDistance', target: 'programDiversity', sign: -1, strength: 2 },
      { source: 'programDiversity', target: 'accessibility', sign: -1, strength: 1.5 },
      { source: 'accessibility', target: 'commuterFlow', sign: -1, strength: 1.5 },
      { source: 'commuterFlow', target: 'developmentPressure', sign: 1, strength: 2 },
      { source: 'developmentPressure', target: 'developmentScale', sign: 1, strength: 2 },
    ],
  ),
  defineLoop(
    {
      id: 'L7',
      title: 'Transit-Oriented Development Loop',
      type: 'R',
      sourceType: 'planning',
      sourceGroup: 'current_event',
      urgency: 3,
      confidence: 'high',
      summary:
        'Better station-area accessibility draws ridership and demand, reinforcing pressure to intensify development that funds further access improvements.',
    },
    [
      { source: 'accessibility', target: 'commuterFlow', sign: 1, strength: 2 },
      { source: 'commuterFlow', target: 'userDemand', sign: 1, strength: 2 },
      { source: 'userDemand', target: 'developmentPressure', sign: 1, strength: 2 },
      { source: 'developmentPressure', target: 'developmentScale', sign: 1, strength: 2 },
      { source: 'developmentScale', target: 'accessibility', sign: 1, strength: 1.5 },
    ],
  ),
  defineLoop(
    {
      id: 'L8',
      title: 'Fine Grain Loss Loop',
      type: 'B',
      sourceType: 'planning',
      sourceGroup: 'current_event',
      urgency: 3,
      confidence: 'low',
      summary:
        'Consolidated parcels and large floorplates correlate with coarser urban grain, which reshapes retail and walking experience until it constrains the next wave of development.',
    },
    [
      { source: 'developmentScale', target: 'parcelSize', sign: 1, strength: 2 },
      { source: 'parcelSize', target: 'programDiversity', sign: -1, strength: 2.5 },
      { source: 'programDiversity', target: 'retailStructure', sign: -1, strength: 1.5 },
      { source: 'retailStructure', target: 'walkingDistance', sign: 1, strength: 1.5 },
      { source: 'walkingDistance', target: 'userDemand', sign: -1, strength: 1.5 },
      { source: 'userDemand', target: 'developmentPressure', sign: -1, strength: 1 },
      { source: 'developmentPressure', target: 'developmentScale', sign: 1, strength: 1.5 },
    ],
  ),
  defineLoop(
    {
      id: 'L9',
      title: 'Gateway Hub Intensification Loop',
      type: 'R',
      sourceType: 'planning',
      sourceGroup: 'current_event',
      urgency: 5,
      confidence: 'high',
      summary:
        'Station-area redevelopment increases accessibility, demand, and further investment around Shinagawa.',
    },
    [
      { source: 'accessibility', target: 'userDemand', sign: 1, strength: 1 },
      { source: 'userDemand', target: 'investmentPriority', sign: 1, strength: 1 },
      { source: 'investmentPriority', target: 'developmentScale', sign: 1, strength: 1 },
      { source: 'developmentScale', target: 'accessibility', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L10',
      title: 'Station Core Land Value Loop',
      type: 'R',
      sourceType: 'planning',
      sourceGroup: 'current_event',
      urgency: 5,
      confidence: 'high',
      summary:
        'High station accessibility increases land value, which reinforces larger-scale redevelopment.',
    },
    [
      { source: 'accessibility', target: 'landValue', sign: 1, strength: 1 },
      { source: 'landValue', target: 'developmentPressure', sign: 1, strength: 1 },
      { source: 'developmentPressure', target: 'developmentScale', sign: 1, strength: 1 },
      { source: 'developmentScale', target: 'landValue', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L11',
      title: 'Pedestrian Distance Suppression Loop',
      type: 'B',
      sourceType: 'observation',
      sourceGroup: 'user_local',
      urgency: 4,
      confidence: 'medium',
      summary: 'Long walking distance weakens perceived accessibility and reduces local demand.',
    },
    [
      { source: 'walkingDistance', target: 'accessibility', sign: -1, strength: 1 },
      { source: 'accessibility', target: 'userDemand', sign: 1, strength: 1 },
      { source: 'userDemand', target: 'retailStructure', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L12',
      title: 'Waterfront Leisure Demand Loop',
      type: 'R',
      sourceType: 'planning',
      sourceGroup: 'current_event',
      urgency: 4,
      confidence: 'medium',
      summary:
        'Waterfront proximity increases leisure demand and encourages more diverse public programs.',
    },
    [
      { source: 'waterfrontProximity', target: 'userDemand', sign: 1, strength: 1 },
      { source: 'userDemand', target: 'programDiversity', sign: 1, strength: 1 },
      { source: 'programDiversity', target: 'landValue', sign: 1, strength: 1 },
      { source: 'landValue', target: 'developmentPressure', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L13',
      title: 'Flood Risk Constraint Loop',
      type: 'B',
      sourceType: 'planning',
      sourceGroup: 'current_event',
      urgency: 5,
      confidence: 'medium',
      summary: 'Waterfront flood risk increases planning control and can constrain development scale.',
    },
    [
      { source: 'waterfrontProximity', target: 'floodRisk', sign: 1, strength: 1 },
      { source: 'floodRisk', target: 'planningControl', sign: 1, strength: 1 },
      { source: 'planningControl', target: 'developmentScale', sign: -1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L14',
      title: 'Fire Risk Clearance Loop',
      type: 'R',
      sourceType: 'planning',
      sourceGroup: 'current_event',
      urgency: 4,
      confidence: 'medium',
      summary:
        'Fire risk in small-scale residential fabric can justify stronger planning control and larger redevelopment.',
    },
    [
      { source: 'parcelSize', target: 'fireRisk', sign: -1, strength: 1 },
      { source: 'fireRisk', target: 'planningControl', sign: 1, strength: 1 },
      { source: 'planningControl', target: 'developmentScale', sign: 1, strength: 1 },
      { source: 'developmentScale', target: 'parcelSize', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L15',
      title: 'Affordable Housing Pressure Loop',
      type: 'R',
      sourceType: 'observation',
      sourceGroup: 'user_local',
      urgency: 5,
      confidence: 'medium',
      summary: 'Rising land value and redevelopment pressure reduce housing affordability.',
    },
    [
      { source: 'landValue', target: 'developmentPressure', sign: 1, strength: 1 },
      { source: 'developmentPressure', target: 'developmentScale', sign: 1, strength: 1 },
      { source: 'developmentScale', target: 'housingAffordability', sign: -1, strength: 1 },
      { source: 'housingAffordability', target: 'populationDensity', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L16',
      title: 'Tower Cluster Reinforcement Loop',
      type: 'R',
      sourceType: 'planning',
      sourceGroup: 'current_event',
      urgency: 4,
      confidence: 'high',
      summary: 'Large-scale towers increase land value and reinforce additional tower development.',
    },
    [
      { source: 'developmentScale', target: 'landValue', sign: 1, strength: 1 },
      { source: 'landValue', target: 'investmentPriority', sign: 1, strength: 1 },
      { source: 'investmentPriority', target: 'developmentPressure', sign: 1, strength: 1 },
      { source: 'developmentPressure', target: 'developmentScale', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L17',
      title: 'Fine Grain Loss Loop',
      type: 'R',
      sourceType: 'observation',
      sourceGroup: 'user_local',
      urgency: 4,
      confidence: 'medium',
      summary: 'Larger parcels and development scale can reduce fine-grain program diversity.',
    },
    [
      { source: 'developmentScale', target: 'parcelSize', sign: 1, strength: 1 },
      { source: 'parcelSize', target: 'programDiversity', sign: -1, strength: 1 },
      { source: 'programDiversity', target: 'userDemand', sign: 1, strength: 1 },
      { source: 'userDemand', target: 'developmentScale', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L18',
      title: 'Retail Homogenization Loop',
      type: 'R',
      sourceType: 'user',
      sourceGroup: 'user_local',
      urgency: 3,
      confidence: 'medium',
      summary:
        'Higher land value shifts retail structure toward larger or chain tenants, reducing program diversity.',
    },
    [
      { source: 'landValue', target: 'retailStructure', sign: 1, strength: 1 },
      { source: 'retailStructure', target: 'programDiversity', sign: -1, strength: 1 },
      { source: 'programDiversity', target: 'userDemand', sign: 1, strength: 1 },
      { source: 'userDemand', target: 'landValue', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L19',
      title: 'Commuter Overload Loop',
      type: 'B',
      sourceType: 'user',
      sourceGroup: 'user_local',
      urgency: 4,
      confidence: 'medium',
      summary: 'Higher commuter flow can reduce perceived accessibility through congestion.',
    },
    [
      { source: 'accessibility', target: 'commuterFlow', sign: 1, strength: 1 },
      { source: 'commuterFlow', target: 'userDemand', sign: -1, strength: 1 },
      { source: 'userDemand', target: 'accessibility', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L20',
      title: 'Construction Fatigue Loop',
      type: 'B',
      sourceType: 'observation',
      sourceGroup: 'user_local',
      urgency: 3,
      confidence: 'medium',
      summary: 'Continuous construction can temporarily reduce demand and slow development pressure.',
    },
    [
      { source: 'developmentPressure', target: 'developmentScale', sign: 1, strength: 1 },
      { source: 'developmentScale', target: 'userDemand', sign: -1, strength: 1 },
      { source: 'userDemand', target: 'developmentPressure', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L21',
      title: 'Food Program Specialization Loop',
      type: 'R',
      sourceType: 'history',
      sourceGroup: 'historical_layer',
      urgency: 2,
      confidence: 'low',
      summary:
        'Waterfront conditions can support seafood-oriented food programming and retail specialization.',
    },
    [
      { source: 'waterfrontProximity', target: 'foodSupplyType', sign: 1, strength: 1 },
      { source: 'foodSupplyType', target: 'retailStructure', sign: 1, strength: 1 },
      { source: 'retailStructure', target: 'userDemand', sign: 1, strength: 1 },
      { source: 'userDemand', target: 'foodSupplyType', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L22',
      title: 'Peripheral Isolation Loop',
      type: 'R',
      sourceType: 'observation',
      sourceGroup: 'user_local',
      urgency: 4,
      confidence: 'medium',
      summary:
        'Station-core development can intensify contrast with surrounding fine-grain residential areas.',
    },
    [
      { source: 'accessibility', target: 'developmentScale', sign: 1, strength: 1 },
      { source: 'developmentScale', target: 'landValue', sign: 1, strength: 1 },
      { source: 'landValue', target: 'housingAffordability', sign: -1, strength: 1 },
      { source: 'housingAffordability', target: 'userDemand', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L23',
      title: 'Public Realm Demand Loop',
      type: 'R',
      sourceType: 'planning',
      sourceGroup: 'current_event',
      urgency: 4,
      confidence: 'medium',
      summary:
        'Higher population and commuter demand increase pressure for more diverse public programs.',
    },
    [
      { source: 'populationDensity', target: 'userDemand', sign: 1, strength: 1 },
      { source: 'userDemand', target: 'programDiversity', sign: 1, strength: 1 },
      { source: 'programDiversity', target: 'accessibility', sign: 1, strength: 1 },
      { source: 'accessibility', target: 'populationDensity', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L24',
      title: 'Planning Control Feedback Loop',
      type: 'B',
      sourceType: 'planning',
      sourceGroup: 'current_event',
      urgency: 3,
      confidence: 'medium',
      summary: 'Rising development pressure triggers stronger planning control, limiting development scale.',
    },
    [
      { source: 'developmentPressure', target: 'planningControl', sign: 1, strength: 1 },
      { source: 'planningControl', target: 'developmentScale', sign: -1, strength: 1 },
      { source: 'developmentScale', target: 'developmentPressure', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L25',
      title: 'Investment Priority Loop',
      type: 'R',
      sourceType: 'news',
      sourceGroup: 'current_event',
      urgency: 5,
      confidence: 'high',
      summary: 'Major investment reinforces development scale and land value around the station.',
    },
    [
      { source: 'investmentPriority', target: 'developmentScale', sign: 1, strength: 1 },
      { source: 'developmentScale', target: 'landValue', sign: 1, strength: 1 },
      { source: 'landValue', target: 'developmentPressure', sign: 1, strength: 1 },
      { source: 'developmentPressure', target: 'investmentPriority', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L26',
      title: 'Night Desert Loop',
      type: 'R',
      sourceType: 'user',
      sourceGroup: 'user_local',
      urgency: 3,
      confidence: 'low',
      summary:
        'Low program diversity outside office hours can reduce user demand and further weaken local retail structure.',
    },
    [
      { source: 'programDiversity', target: 'userDemand', sign: 1, strength: 1 },
      { source: 'userDemand', target: 'retailStructure', sign: 1, strength: 1 },
      { source: 'retailStructure', target: 'programDiversity', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L27',
      title: 'Micro-Accessibility Loop',
      type: 'R',
      sourceType: 'observation',
      sourceGroup: 'user_local',
      urgency: 4,
      confidence: 'medium',
      summary: 'Shorter walking distance improves perceived accessibility and supports local demand.',
    },
    [
      { source: 'walkingDistance', target: 'accessibility', sign: -1, strength: 1 },
      { source: 'accessibility', target: 'userDemand', sign: 1, strength: 1 },
      { source: 'userDemand', target: 'retailStructure', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L28',
      title: 'Risk Pricing Loop',
      type: 'B',
      sourceType: 'planning',
      sourceGroup: 'current_event',
      urgency: 4,
      confidence: 'medium',
      summary:
        'Flood risk can reduce land value or redirect development pressure through planning constraints.',
    },
    [
      { source: 'floodRisk', target: 'planningControl', sign: 1, strength: 1 },
      { source: 'planningControl', target: 'landValue', sign: -1, strength: 1 },
      { source: 'landValue', target: 'developmentPressure', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L29',
      title: 'Station Redevelopment Porosity Loop',
      type: 'B',
      sourceType: 'planning',
      sourceGroup: 'current_event',
      urgency: 5,
      confidence: 'medium',
      summary:
        'Station-area redevelopment increases macro-accessibility but can reduce fine-grain pedestrian porosity through larger parcels and tower typologies.',
    },
    [
      { source: 'accessibility', target: 'userDemand', sign: 1, strength: 1 },
      { source: 'userDemand', target: 'developmentPressure', sign: 1, strength: 1 },
      { source: 'developmentPressure', target: 'parcelConsolidation', sign: 1, strength: 1 },
      { source: 'parcelConsolidation', target: 'towerTypology', sign: 1, strength: 1 },
      { source: 'towerTypology', target: 'crossBlockPermeability', sign: -1, strength: 1 },
      { source: 'crossBlockPermeability', target: 'pedestrianContinuity', sign: 1, strength: 1 },
      { source: 'pedestrianContinuity', target: 'accessibility', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L30',
      title: 'Construction Barrier Loop',
      type: 'B',
      sourceType: 'news',
      sourceGroup: 'current_event',
      urgency: 4,
      confidence: 'medium',
      summary:
        'Construction disruption temporarily weakens walking comfort and pedestrian continuity, reducing local user demand.',
    },
    [
      { source: 'constructionDisruption', target: 'walkingComfort', sign: -1, strength: 1 },
      { source: 'walkingComfort', target: 'pedestrianContinuity', sign: 1, strength: 1 },
      { source: 'pedestrianContinuity', target: 'userDemand', sign: 1, strength: 1 },
      { source: 'userDemand', target: 'developmentPressure', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L31',
      title: 'Gateway Public Flow Loop',
      type: 'R',
      sourceType: 'planning',
      sourceGroup: 'current_event',
      urgency: 5,
      confidence: 'medium',
      summary:
        'Increased station proximity and transfer activity generate pressure for clearer public circulation and stronger public programs.',
    },
    [
      { source: 'stationProximity', target: 'commuterFlow', sign: 1, strength: 1 },
      { source: 'commuterFlow', target: 'pedestrianCongestion', sign: 1, strength: 1 },
      { source: 'pedestrianCongestion', target: 'wayfindingClarity', sign: 1, strength: 1 },
      { source: 'wayfindingClarity', target: 'publicProgramIntensity', sign: 1, strength: 1 },
      { source: 'publicProgramIntensity', target: 'userDemand', sign: 1, strength: 1 },
      { source: 'userDemand', target: 'commuterFlow', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L32',
      title: 'Waterfront Amenity Development Loop',
      type: 'R',
      sourceType: 'planning',
      sourceGroup: 'current_event',
      urgency: 4,
      confidence: 'medium',
      summary:
        'Waterfront amenity increases user demand and land value, reinforcing development pressure along the waterfront edge.',
    },
    [
      { source: 'waterfrontProximity', target: 'waterfrontAmenity', sign: 1, strength: 1 },
      { source: 'waterfrontAmenity', target: 'userDemand', sign: 1, strength: 1 },
      { source: 'userDemand', target: 'landValue', sign: 1, strength: 1 },
      { source: 'landValue', target: 'developmentPressure', sign: 1, strength: 1 },
      { source: 'developmentPressure', target: 'waterfrontAmenity', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L33',
      title: 'Transit Transfer Friction Loop',
      type: 'B',
      sourceType: 'observation',
      sourceGroup: 'current_event',
      urgency: 4,
      confidence: 'medium',
      summary: 'Transfer friction weakens perceived accessibility even in a highly connected station district.',
    },
    [
      { source: 'transitTransferFriction', target: 'microAccessibility', sign: -1, strength: 1 },
      { source: 'microAccessibility', target: 'userDemand', sign: 1, strength: 1 },
      { source: 'userDemand', target: 'retailStructure', sign: 1, strength: 1 },
      { source: 'retailStructure', target: 'microAccessibility', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L34',
      title: 'Everyday Shortcut Loop',
      type: 'R',
      sourceType: 'user',
      sourceGroup: 'user_local',
      urgency: 4,
      confidence: 'medium',
      summary:
        'Pedestrian shortcuts and continuous routes increase walking comfort, everyday demand, and perceived openness.',
    },
    [
      { source: 'pedestrianContinuity', target: 'walkingComfort', sign: 1, strength: 1 },
      { source: 'walkingComfort', target: 'userDemand', sign: 1, strength: 1 },
      { source: 'userDemand', target: 'fineGrainRetail', sign: 1, strength: 1 },
      { source: 'fineGrainRetail', target: 'perceivedOpenness', sign: 1, strength: 1 },
      { source: 'perceivedOpenness', target: 'pedestrianContinuity', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L35',
      title: 'Chain Retail Homogenization Loop',
      type: 'B',
      sourceType: 'user',
      sourceGroup: 'user_local',
      urgency: 3,
      confidence: 'medium',
      summary:
        'Rising land value can shift retail toward chain tenants, reducing affordability, cultural diversity, and perceived openness.',
    },
    [
      { source: 'landValue', target: 'chainRetailDominance', sign: 1, strength: 1 },
      { source: 'chainRetailDominance', target: 'retailAffordability', sign: -1, strength: 1 },
      { source: 'retailAffordability', target: 'culturalProgramDiversity', sign: 1, strength: 1 },
      { source: 'culturalProgramDiversity', target: 'perceivedOpenness', sign: 1, strength: 1 },
      { source: 'perceivedOpenness', target: 'userDemand', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L36',
      title: 'Micro Alley Survival Loop',
      type: 'R',
      sourceType: 'observation',
      sourceGroup: 'user_local',
      urgency: 4,
      confidence: 'medium',
      summary: 'Ownership fragmentation and small parcels can support fine-grain retail and pedestrian exploration.',
    },
    [
      { source: 'ownershipFragmentation', target: 'parcelSize', sign: -1, strength: 1 },
      { source: 'parcelSize', target: 'fineGrainRetail', sign: -1, strength: 1 },
      { source: 'fineGrainRetail', target: 'programDiversity', sign: 1, strength: 1 },
      { source: 'programDiversity', target: 'pedestrianActivity', sign: 1, strength: 1 },
      { source: 'pedestrianActivity', target: 'userDemand', sign: 1, strength: 1 },
      { source: 'userDemand', target: 'ownershipFragmentation', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L37',
      title: 'Local Resident Retention Loop',
      type: 'B',
      sourceType: 'user',
      sourceGroup: 'user_local',
      urgency: 4,
      confidence: 'medium',
      summary:
        'Rising development pressure weakens housing affordability and resident retention, reducing local community attachment.',
    },
    [
      { source: 'developmentPressure', target: 'landValue', sign: 1, strength: 1 },
      { source: 'landValue', target: 'housingAffordability', sign: -1, strength: 1 },
      { source: 'housingAffordability', target: 'residentRetention', sign: 1, strength: 1 },
      { source: 'residentRetention', target: 'communityAttachment', sign: 1, strength: 1 },
      { source: 'communityAttachment', target: 'perceivedOpenness', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L38',
      title: 'Visitor Pressure Loop',
      type: 'R',
      sourceType: 'user',
      sourceGroup: 'user_local',
      urgency: 3,
      confidence: 'medium',
      summary:
        'Visitor pressure can increase demand for retail and programs while weakening resident-oriented uses.',
    },
    [
      { source: 'visitorPressure', target: 'userDemand', sign: 1, strength: 1 },
      { source: 'userDemand', target: 'retailStructure', sign: 1, strength: 1 },
      { source: 'retailStructure', target: 'chainRetailDominance', sign: 1, strength: 1 },
      { source: 'chainRetailDominance', target: 'residentRetention', sign: -1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L39',
      title: 'Perceived Safety Porosity Loop',
      type: 'R',
      sourceType: 'user',
      sourceGroup: 'user_local',
      urgency: 3,
      confidence: 'medium',
      summary: 'Visual permeability and active streets support perceived safety and pedestrian activity.',
    },
    [
      { source: 'visualPermeability', target: 'perceivedSafety', sign: 1, strength: 1 },
      { source: 'perceivedSafety', target: 'pedestrianActivity', sign: 1, strength: 1 },
      { source: 'pedestrianActivity', target: 'streetActivation', sign: 1, strength: 1 },
      { source: 'streetActivation', target: 'perceivedOpenness', sign: 1, strength: 1 },
      { source: 'perceivedOpenness', target: 'visualPermeability', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L40',
      title: 'Climatic Porosity Loop',
      type: 'R',
      sourceType: 'academic',
      sourceGroup: 'academic_research',
      urgency: 4,
      confidence: 'medium',
      summary:
        'Wind corridor continuity reduces heat stress and improves walking comfort, reinforcing public space demand.',
    },
    [
      { source: 'windCorridorContinuity', target: 'heatIslandIntensity', sign: -1, strength: 1 },
      { source: 'heatIslandIntensity', target: 'walkingComfort', sign: -1, strength: 1 },
      { source: 'walkingComfort', target: 'pedestrianActivity', sign: 1, strength: 1 },
      { source: 'pedestrianActivity', target: 'publicSpaceDemand', sign: 1, strength: 1 },
      { source: 'publicSpaceDemand', target: 'openSpaceProvision', sign: 1, strength: 1 },
      { source: 'openSpaceProvision', target: 'windCorridorContinuity', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L41',
      title: 'Programmatic Porosity Loop',
      type: 'R',
      sourceType: 'academic',
      sourceGroup: 'academic_research',
      urgency: 4,
      confidence: 'medium',
      summary: 'Mixed-use intensity supports temporal diversity and night activity, increasing perceived openness.',
    },
    [
      { source: 'mixedUseIntensity', target: 'temporalDiversity', sign: 1, strength: 1 },
      { source: 'temporalDiversity', target: 'nightActivity', sign: 1, strength: 1 },
      { source: 'nightActivity', target: 'perceivedOpenness', sign: 1, strength: 1 },
      { source: 'perceivedOpenness', target: 'userDemand', sign: 1, strength: 1 },
      { source: 'userDemand', target: 'mixedUseIntensity', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L42',
      title: 'Cross-Block Permeability Loop',
      type: 'R',
      sourceType: 'academic',
      sourceGroup: 'academic_research',
      urgency: 4,
      confidence: 'medium',
      summary: 'Cross-block permeability improves micro-accessibility and supports pedestrian activity.',
    },
    [
      { source: 'crossBlockPermeability', target: 'microAccessibility', sign: 1, strength: 1 },
      { source: 'microAccessibility', target: 'walkingComfort', sign: 1, strength: 1 },
      { source: 'walkingComfort', target: 'pedestrianActivity', sign: 1, strength: 1 },
      { source: 'pedestrianActivity', target: 'streetActivation', sign: 1, strength: 1 },
      { source: 'streetActivation', target: 'crossBlockPermeability', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L43',
      title: 'Stormwater Porosity Loop',
      type: 'B',
      sourceType: 'academic',
      sourceGroup: 'academic_research',
      urgency: 4,
      confidence: 'medium',
      summary: 'Stormwater permeability reduces flood risk and supports more flexible waterfront public space.',
    },
    [
      { source: 'stormwaterPermeability', target: 'floodRisk', sign: -1, strength: 1 },
      { source: 'floodRisk', target: 'planningControl', sign: 1, strength: 1 },
      { source: 'planningControl', target: 'openSpaceProvision', sign: 1, strength: 1 },
      { source: 'openSpaceProvision', target: 'stormwaterPermeability', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L44',
      title: 'Public Space Demand Loop',
      type: 'R',
      sourceType: 'academic',
      sourceGroup: 'academic_research',
      urgency: 4,
      confidence: 'medium',
      summary:
        'Pedestrian activity produces demand for public space, which can improve openness and further support activity.',
    },
    [
      { source: 'pedestrianActivity', target: 'publicSpaceDemand', sign: 1, strength: 1 },
      { source: 'publicSpaceDemand', target: 'openSpaceProvision', sign: 1, strength: 1 },
      { source: 'openSpaceProvision', target: 'perceivedOpenness', sign: 1, strength: 1 },
      { source: 'perceivedOpenness', target: 'pedestrianActivity', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L45',
      title: 'Waterfront Industrial Legacy Loop',
      type: 'R',
      sourceType: 'history',
      sourceGroup: 'historical_layer',
      urgency: 3,
      confidence: 'medium',
      summary:
        'Historical infrastructure and large parcel geometry reinforce large-scale development patterns around the waterfront.',
    },
    [
      { source: 'infrastructureInvestment', target: 'parcelSize', sign: 1, strength: 1 },
      { source: 'parcelSize', target: 'developmentScale', sign: 1, strength: 1 },
      { source: 'developmentScale', target: 'landValue', sign: 1, strength: 1 },
      { source: 'landValue', target: 'infrastructureInvestment', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L46',
      title: 'Rail Segmentation Loop',
      type: 'B',
      sourceType: 'history',
      sourceGroup: 'historical_layer',
      urgency: 4,
      confidence: 'medium',
      summary:
        'Rail infrastructure historically segments the district, reducing cross-block permeability and pedestrian continuity.',
    },
    [
      { source: 'transitTransferFriction', target: 'crossBlockPermeability', sign: -1, strength: 1 },
      { source: 'crossBlockPermeability', target: 'pedestrianContinuity', sign: 1, strength: 1 },
      { source: 'pedestrianContinuity', target: 'microAccessibility', sign: 1, strength: 1 },
      { source: 'infrastructureInvestment', target: 'transitTransferFriction', sign: -1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L47',
      title: 'Post-Industrial Parcel Consolidation Loop',
      type: 'R',
      sourceType: 'history',
      sourceGroup: 'historical_layer',
      urgency: 3,
      confidence: 'medium',
      summary:
        'Industrial and infrastructural land histories make parcel consolidation easier, enabling larger redevelopment.',
    },
    [
      { source: 'landAssembly', target: 'parcelConsolidation', sign: 1, strength: 1 },
      { source: 'parcelConsolidation', target: 'developmentScale', sign: 1, strength: 1 },
      { source: 'developmentScale', target: 'towerTypology', sign: 1, strength: 1 },
      { source: 'towerTypology', target: 'landValue', sign: 1, strength: 1 },
      { source: 'landValue', target: 'landAssembly', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L48',
      title: 'Policy-Led Redevelopment Loop',
      type: 'R',
      sourceType: 'history',
      sourceGroup: 'historical_layer',
      urgency: 4,
      confidence: 'medium',
      summary:
        'Infrastructure subsidy and public-private partnership reinforce redevelopment incentives and large-scale development.',
    },
    [
      { source: 'infrastructureSubsidy', target: 'publicPrivatePartnership', sign: 1, strength: 1 },
      { source: 'publicPrivatePartnership', target: 'redevelopmentIncentive', sign: 1, strength: 1 },
      { source: 'redevelopmentIncentive', target: 'developmentPressure', sign: 1, strength: 1 },
      { source: 'developmentPressure', target: 'developmentScale', sign: 1, strength: 1 },
      { source: 'developmentScale', target: 'infrastructureSubsidy', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L49',
      title: 'Small Fabric Overwrite Loop',
      type: 'B',
      sourceType: 'history',
      sourceGroup: 'historical_layer',
      urgency: 4,
      confidence: 'medium',
      summary:
        'Redevelopment pressure can overwrite small-scale fabric, weakening fine-grain retail and local openness.',
    },
    [
      { source: 'redevelopmentIncentive', target: 'parcelConsolidation', sign: 1, strength: 1 },
      { source: 'parcelConsolidation', target: 'fineGrainRetail', sign: -1, strength: 1 },
      { source: 'fineGrainRetail', target: 'culturalProgramDiversity', sign: 1, strength: 1 },
      { source: 'culturalProgramDiversity', target: 'communityAttachment', sign: 1, strength: 1 },
      { source: 'communityAttachment', target: 'residentRetention', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L50',
      title: 'Waterfront Climate Legacy Loop',
      type: 'B',
      sourceType: 'history',
      sourceGroup: 'historical_layer',
      urgency: 4,
      confidence: 'medium',
      summary:
        'Waterfront exposure links historical land formation with contemporary climate risk and planning control.',
    },
    [
      { source: 'waterfrontProximity', target: 'climateExposure', sign: 1, strength: 1 },
      { source: 'climateExposure', target: 'floodRisk', sign: 1, strength: 1 },
      { source: 'floodRisk', target: 'disasterMitigationPolicy', sign: 1, strength: 1 },
      { source: 'disasterMitigationPolicy', target: 'planningControl', sign: 1, strength: 1 },
      { source: 'planningControl', target: 'developmentScale', sign: -1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L51',
      title: 'Ground Floor Activation Loop',
      type: 'R',
      sourceType: 'user_local',
      sourceGroup: 'user_local',
      urgency: 5,
      confidence: 'high',
      summary:
        'Higher pedestrian continuity activates ground-floor programs, increasing public occupation and reinforcing urban porosity.',
    },
    [
      { source: 'pedestrianContinuity', target: 'groundFloorActivation', sign: 1, strength: 1 },
      { source: 'groundFloorActivation', target: 'publicSpaceOccupation', sign: 1, strength: 1 },
      { source: 'publicSpaceOccupation', target: 'perceivedOpenness', sign: 1, strength: 1 },
      { source: 'perceivedOpenness', target: 'pedestrianContinuity', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L52',
      title: 'Vacancy Isolation Loop',
      type: 'R',
      sourceType: 'current_event',
      sourceGroup: 'current_event',
      urgency: 5,
      confidence: 'high',
      summary:
        'Ground-floor vacancy reduces public activity and visual engagement, reinforcing urban isolation and further vacancy.',
    },
    [
      { source: 'groundFloorVacancy', target: 'publicActivity', sign: -1, strength: 1 },
      { source: 'publicActivity', target: 'visualPermeability', sign: 1, strength: 1 },
      { source: 'visualPermeability', target: 'pedestrianContinuity', sign: 1, strength: 1 },
      { source: 'pedestrianContinuity', target: 'commercialViability', sign: 1, strength: 1 },
      { source: 'commercialViability', target: 'groundFloorVacancy', sign: -1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L53',
      title: 'Residential Presence Stabilization Loop',
      type: 'B',
      sourceType: 'academic_research',
      sourceGroup: 'academic_research',
      urgency: 4,
      confidence: 'medium',
      summary:
        'A stronger residential presence stabilizes public-space use throughout the day, balancing mono-functional vacancy cycles.',
    },
    [
      { source: 'residentialProgramRatio', target: 'residentRetention', sign: 1, strength: 1 },
      { source: 'residentRetention', target: 'dailyPublicActivity', sign: 1, strength: 1 },
      { source: 'dailyPublicActivity', target: 'groundFloorActivation', sign: 1, strength: 1 },
      { source: 'groundFloorActivation', target: 'commercialStability', sign: 1, strength: 1 },
      { source: 'commercialStability', target: 'groundFloorVacancy', sign: -1, strength: 1 },
      { source: 'groundFloorVacancy', target: 'residentialProgramRatio', sign: -1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L54',
      title: 'Porosity Safety Loop',
      type: 'B',
      sourceType: 'user_local',
      sourceGroup: 'user_local',
      urgency: 4,
      confidence: 'medium',
      summary:
        'Moderate porosity increases visibility and passive surveillance, but excessive fragmentation can reduce perceived safety.',
    },
    [
      { source: 'crossBlockPermeability', target: 'visualPermeability', sign: 1, strength: 1 },
      { source: 'visualPermeability', target: 'passiveSurveillance', sign: 1, strength: 1 },
      { source: 'passiveSurveillance', target: 'perceivedSafety', sign: 1, strength: 1 },
      { source: 'perceivedSafety', target: 'pedestrianContinuity', sign: 1, strength: 1 },
      { source: 'pedestrianContinuity', target: 'crossBlockPermeability', sign: -1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L55',
      title: 'Public Space Spillover Loop',
      type: 'R',
      sourceType: 'academic_research',
      sourceGroup: 'academic_research',
      urgency: 4,
      confidence: 'high',
      summary:
        'Public-space occupation spills into adjacent retail and semi-public edges, increasing urban continuity and social mixing.',
    },
    [
      { source: 'publicSpaceOccupation', target: 'spilloverRetail', sign: 1, strength: 1 },
      { source: 'spilloverRetail', target: 'groundFloorActivation', sign: 1, strength: 1 },
      { source: 'groundFloorActivation', target: 'socialMixing', sign: 1, strength: 1 },
      { source: 'socialMixing', target: 'pedestrianContinuity', sign: 1, strength: 1 },
      { source: 'pedestrianContinuity', target: 'publicSpaceOccupation', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L56',
      title: 'Tower Isolation Loop',
      type: 'R',
      sourceType: 'historical',
      sourceGroup: 'historical_layer',
      urgency: 3,
      confidence: 'medium',
      summary:
        'Large isolated tower developments reduce fine-grain porosity and weaken street-level continuity.',
    },
    [
      { source: 'towerTypology', target: 'crossBlockPermeability', sign: -1, strength: 1 },
      { source: 'crossBlockPermeability', target: 'pedestrianContinuity', sign: 1, strength: 1 },
      { source: 'pedestrianContinuity', target: 'groundFloorActivation', sign: 1, strength: 1 },
      { source: 'groundFloorActivation', target: 'publicActivity', sign: 1, strength: 1 },
      { source: 'publicActivity', target: 'towerTypology', sign: -1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L57',
      title: 'Micro-Porosity Comfort Loop',
      type: 'R',
      sourceType: 'academic_research',
      sourceGroup: 'academic_research',
      urgency: 3,
      confidence: 'medium',
      summary:
        'Small-scale permeability and shortcut access improve walking comfort and encourage repeated pedestrian use.',
    },
    [
      { source: 'microAccessibility', target: 'walkingComfort', sign: 1, strength: 1 },
      { source: 'walkingComfort', target: 'pedestrianActivity', sign: 1, strength: 1 },
      { source: 'pedestrianActivity', target: 'publicSpaceOccupation', sign: 1, strength: 1 },
      { source: 'publicSpaceOccupation', target: 'pedestrianContinuity', sign: 1, strength: 1 },
      { source: 'pedestrianContinuity', target: 'microAccessibility', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L58',
      title: 'Retail Visibility Loop',
      type: 'R',
      sourceType: 'current_event',
      sourceGroup: 'current_event',
      urgency: 4,
      confidence: 'high',
      summary:
        'Higher visual permeability increases retail discoverability, supporting occupancy and reducing storefront vacancy.',
    },
    [
      { source: 'visualPermeability', target: 'retailDiscoverability', sign: 1, strength: 1 },
      { source: 'retailDiscoverability', target: 'commercialViability', sign: 1, strength: 1 },
      { source: 'commercialViability', target: 'groundFloorActivation', sign: 1, strength: 1 },
      { source: 'groundFloorActivation', target: 'retailAffordability', sign: -1, strength: 1 },
      { source: 'retailAffordability', target: 'groundFloorVacancy', sign: -1, strength: 1 },
      { source: 'groundFloorVacancy', target: 'visualPermeability', sign: -1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L59',
      title: 'Over-Porosity Fragmentation Loop',
      type: 'B',
      sourceType: 'academic_research',
      sourceGroup: 'academic_research',
      urgency: 2,
      confidence: 'low',
      summary:
        'Excessive fragmentation and shortcut density can weaken spatial identity and reduce coherent public gathering.',
    },
    [
      { source: 'crossBlockPermeability', target: 'spatialFragmentation', sign: 1, strength: 1 },
      { source: 'spatialFragmentation', target: 'placeIdentity', sign: -1, strength: 1 },
      { source: 'placeIdentity', target: 'publicAttachment', sign: 1, strength: 1 },
      { source: 'publicAttachment', target: 'publicSpaceOccupation', sign: 1, strength: 1 },
      { source: 'publicSpaceOccupation', target: 'crossBlockPermeability', sign: -1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L60',
      title: 'Evening Activity Retention Loop',
      type: 'R',
      sourceType: 'user_local',
      sourceGroup: 'user_local',
      urgency: 4,
      confidence: 'medium',
      summary:
        'Residential population near active ground floors helps sustain evening activity and informal public occupation.',
    },
    [
      { source: 'residentialProgramRatio', target: 'eveningActivity', sign: 1, strength: 1 },
      { source: 'eveningActivity', target: 'perceivedSafety', sign: 1, strength: 1 },
      { source: 'perceivedSafety', target: 'publicSpaceOccupation', sign: 1, strength: 1 },
      { source: 'publicSpaceOccupation', target: 'groundFloorActivation', sign: 1, strength: 1 },
      { source: 'groundFloorActivation', target: 'residentRetention', sign: 1, strength: 1 },
      { source: 'residentRetention', target: 'residentialProgramRatio', sign: 1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L61',
      title: 'Porosity as an Urban Catalyst',
      type: 'B',
      sourceType: 'academic',
      sourceGroup: 'academic_research',
      urgency: 5,
      confidence: 'medium',
      summary:
        'Increased porosity may initially improve accessibility and pedestrian movement, but over time it can also trigger commercial viability, redevelopment pressure, parcel consolidation, and the loss of fine-grain urban conditions, ultimately reducing the perceived openness it first produced.',
    },
    [
      { source: 'crossBlockPermeability', target: 'pedestrianContinuity', sign: 1, strength: 1 },
      { source: 'pedestrianContinuity', target: 'pedestrianActivity', sign: 1, strength: 1 },
      { source: 'pedestrianActivity', target: 'commercialViability', sign: 1, strength: 1 },
      { source: 'commercialViability', target: 'redevelopmentIncentive', sign: 1, strength: 1 },
      { source: 'redevelopmentIncentive', target: 'landValue', sign: 1, strength: 1 },
      { source: 'landValue', target: 'parcelConsolidation', sign: 1, strength: 1 },
      { source: 'parcelConsolidation', target: 'fineGrainRetail', sign: -1, strength: 1 },
      { source: 'fineGrainRetail', target: 'programDiversity', sign: 1, strength: 1 },
      { source: 'programDiversity', target: 'placeIdentity', sign: 1, strength: 1 },
      { source: 'placeIdentity', target: 'perceivedOpenness', sign: 1, strength: 1 },
      { source: 'perceivedOpenness', target: 'publicSpaceOccupation', sign: 1, strength: 1 },
      { source: 'publicSpaceOccupation', target: 'streetActivation', sign: 1, strength: 1 },
      { source: 'streetActivation', target: 'redevelopmentIncentive', sign: -1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L62',
      title: 'Transit Efficiency and Commercial Emptiness',
      type: 'B',
      sourceType: 'observation',
      sourceGroup: 'field_observation',
      urgency: 4,
      confidence: 'medium',
      summary:
        'High transit efficiency may increase commuter throughput while simultaneously reducing dwell time and weakening local occupation, eventually contributing to underused underground commercial space.',
    },
    [
      { source: 'transitConnectivity', target: 'commuterFlow', sign: 1, strength: 1 },
      { source: 'commuterFlow', target: 'dwellTime', sign: -1, strength: 1 },
      { source: 'dwellTime', target: 'publicSpaceOccupation', sign: 1, strength: 1 },
      { source: 'publicSpaceOccupation', target: 'streetActivation', sign: 1, strength: 1 },
      { source: 'streetActivation', target: 'commercialViability', sign: 1, strength: 1 },
      { source: 'commercialViability', target: 'commercialTenancyDiversity', sign: 1, strength: 1 },
      { source: 'commercialTenancyDiversity', target: 'placeIdentity', sign: 1, strength: 1 },
      { source: 'placeIdentity', target: 'voluntaryOccupation', sign: 1, strength: 1 },
      { source: 'voluntaryOccupation', target: 'undergroundCommercialVacancy', sign: -1, strength: 1 },
      { source: 'undergroundCommercialVacancy', target: 'transitConnectivity', sign: 0.2, strength: 0.3 },
    ],
  ),
  defineLoop(
    {
      id: 'L63',
      title: 'Aging Urban Adaptation Loop',
      type: 'B',
      sourceType: 'research',
      sourceGroup: 'demographic_analysis',
      urgency: 5,
      confidence: 'medium',
      summary:
        'Declining residential and office demand may trigger programmatic adaptation toward healthcare, public services, and mixed-use occupation, stabilizing neighborhood activity under demographic transition.',
    },
    [
      { source: 'decliningOfficeDemand', target: 'underusedBuildingStock', sign: 1, strength: 1 },
      { source: 'underusedBuildingStock', target: 'redevelopmentFlexibility', sign: 1, strength: 1 },
      { source: 'redevelopmentFlexibility', target: 'healthcareProgramExpansion', sign: 1, strength: 1 },
      { source: 'redevelopmentFlexibility', target: 'publicProgramExpansion', sign: 1, strength: 1 },
      { source: 'healthcareProgramExpansion', target: 'dailyLocalOccupation', sign: 1, strength: 1 },
      { source: 'publicProgramExpansion', target: 'dailyLocalOccupation', sign: 1, strength: 1 },
      { source: 'dailyLocalOccupation', target: 'neighborhoodServiceDependency', sign: 1, strength: 1 },
      { source: 'neighborhoodServiceDependency', target: 'streetActivation', sign: 1, strength: 1 },
      { source: 'streetActivation', target: 'programDiversity', sign: 1, strength: 1 },
      { source: 'programDiversity', target: 'residentRetention', sign: 1, strength: 1 },
      { source: 'residentRetention', target: 'decliningOfficeDemand', sign: -1, strength: 1 },
    ],
  ),
  defineLoop(
    {
      id: 'L64',
      title: 'Mixed-Use Hybridization Loop',
      type: 'R',
      sourceType: 'urban_research',
      sourceGroup: 'mixed_use_analysis',
      urgency: 4,
      confidence: 'medium',
      summary:
        'Reduced office demand may encourage mixed-use conversion, increasing temporal occupation and street activation, while also intensifying redevelopment pressure over time.',
    },
    [
      { source: 'decliningOfficeDemand', target: 'mixedUseConversion', sign: 1, strength: 1 },
      { source: 'mixedUseConversion', target: 'programDiversity', sign: 1, strength: 1 },
      { source: 'programDiversity', target: 'temporalOccupation', sign: 1, strength: 1 },
      { source: 'temporalOccupation', target: 'streetActivation', sign: 1, strength: 1 },
      { source: 'streetActivation', target: 'commercialResilience', sign: 1, strength: 1 },
      { source: 'commercialResilience', target: 'redevelopmentIncentive', sign: 1, strength: 1 },
      { source: 'redevelopmentIncentive', target: 'landValue', sign: 1, strength: 1 },
      { source: 'landValue', target: 'parcelConsolidation', sign: 1, strength: 1 },
      { source: 'parcelConsolidation', target: 'decliningOfficeDemand', sign: -1, strength: 0.7 },
    ],
  ),
]

export const LOOP_TITLES = CAUSAL_LOOPS.map((l) => l.title)

export const LOOP_IDS = CAUSAL_LOOPS.map((l) => l.id)

export function directedEdgeKey(source, target) {
  return `${source}\0${target}`
}

/**
 * For each directed edge present in `loops`, count how many distinct loops include that arc.
 * `recurrenceWeight = 0.25 + 0.75 * (count / maxCount)` in [0.25, 1].
 *
 * @param {typeof CAUSAL_LOOPS} loops
 * @returns {Map<string, { count: number, maxCount: number, recurrenceWeight: number }>}
 */
export function calculateLinkWeights(loops) {
  const edgeLoopCount = new Map()
  for (const loop of loops) {
    const seen = new Set()
    for (const link of loop.links) {
      const key = directedEdgeKey(link.source, link.target)
      if (seen.has(key)) continue
      seen.add(key)
      edgeLoopCount.set(key, (edgeLoopCount.get(key) || 0) + 1)
    }
  }
  const maxCount = Math.max(1, ...edgeLoopCount.values())
  const result = new Map()
  for (const [key, count] of edgeLoopCount) {
    const recurrenceWeight = 0.25 + 0.75 * (count / maxCount)
    result.set(key, { count, maxCount, recurrenceWeight })
  }
  return result
}

/**
 * Build D3 force-graph data from selected loops.
 *
 * @param {string[] | null | undefined} selectedLoopTitles - Loop titles to include. Omit, empty, or `['all']` uses every loop.
 * @returns {{ nodes: object[], links: object[] }}
 *
 * Nodes: `{ id, label, domain, frequency }` — `frequency` = appearances across selected links (endpoint count).
 * Links: `{ source, target, sign, count, strengthSum, strokeWidth, recurrenceWeight, dash, loopTitles }` —
 * `strokeWidth` from `recurrenceWeight` via `calculateLinkWeights`; solid vs dashed from aggregated `sign`.
 */
export function buildGraphFromLoops(selectedLoopTitles) {
  const useAll =
    !selectedLoopTitles ||
    selectedLoopTitles.length === 0 ||
    (selectedLoopTitles.length === 1 && selectedLoopTitles[0] === 'all')

  const loops = useAll
    ? CAUSAL_LOOPS
    : CAUSAL_LOOPS.filter((l) => selectedLoopTitles.includes(l.title))

  const recurrenceByKey = calculateLinkWeights(loops)

  const nodeFreq = new Map()
  const edgeAgg = new Map()

  for (const loop of loops) {
    for (const raw of loop.links) {
      const { source, target, sign, strength } = raw
      nodeFreq.set(source, (nodeFreq.get(source) || 0) + 1)
      nodeFreq.set(target, (nodeFreq.get(target) || 0) + 1)

      const key = directedEdgeKey(source, target)
      let agg = edgeAgg.get(key)
      if (!agg) {
        agg = {
          source,
          target,
          count: 0,
          signedStrength: 0,
          strengthSum: 0,
          loops: new Set(),
        }
        edgeAgg.set(key, agg)
      }
      agg.count += 1
      const s = Number(strength) || 1
      agg.signedStrength += sign * s
      agg.strengthSum += s
      agg.loops.add(raw.loop || loop.title)
    }
  }

  const nodes = [...nodeFreq.keys()].map((id) => ({
    id,
    label: factorLabelById[id] || id,
    domain: factorDomainById[id] || 'Other',
    frequency: nodeFreq.get(id),
  }))

  const baseW = 1.2
  const links = [...edgeAgg.values()].map((a) => {
    const sign = a.signedStrength === 0 ? 1 : a.signedStrength > 0 ? 1 : -1
    const key = directedEdgeKey(a.source, a.target)
    const rec = recurrenceByKey.get(key)
    const recurrenceWeight = rec?.recurrenceWeight ?? 0.25
    const width = baseW + 2.2 * recurrenceWeight
    return {
      source: a.source,
      target: a.target,
      sign,
      count: a.count,
      strengthSum: a.strengthSum,
      recurrenceWeight,
      loopRecurrenceCount: rec?.count ?? 0,
      strokeWidth: width,
      dash: sign < 0 ? '8 5' : null,
      loopTitles: [...a.loops],
    }
  })

  return { nodes, links }
}
