/**
 * Pilot Layer 3 operative micro-variables + Layer 4 evidence notes.
 * Layer 3 micro-links roll up to Layer 2 via aggregateLayer3LinksToLayer2 (see helpers).
 */

export const PILOT_LAYER3_PARENT_IDS = [
  'crossBlockPermeability',
  'walkingComfort',
  'publicSpaceOccupation',
  'groundFloorVacancy',
  'groundFloorActivation',
  'pedestrianContinuity',
  'visualPermeability',
  'residentialProgramRatio',
]

/** @typedef {{ type: string, note: string, sourceHint: string }} Layer4Evidence */
/** @typedef {{ target: string, sign: number, strength: number, relationType: string, summary: string }} Layer3Link */

function ev(type, note, sourceHint) {
  return { type, note, sourceHint }
}

function micro(row) {
  const [parentId, domain, id, label, description, evidence, links = []] = row
  return {
    id,
    label,
    parentId,
    domain,
    layer: 3,
    description,
    evidence,
    links,
  }
}

/** Pilot-only directed micro-links (source is always a Layer 3 id). Built after defs; targets may be L3 or L2. */
export const PILOT_LAYER3_LINK_ROWS = [
  ['midBlockPassages', 'routeChoiceDiversity', 1, 1, 'operational', 'Route choice reflects passage options'],
  ['blockEdgeOpenings', 'entranceFrequency', 1, 1, 'operational', 'Edges feed ground-floor entries'],
  ['railUnderpassAccess', 'uninterruptedWalkingRoute', 1, 1, 'operational', 'Underpass continuity'],
  ['throughBlockRoutes', 'pedestrianBottlenecks', -1, 1, 'operational', 'Shortcuts can concentrate conflict'],
  ['groundFloorPorosity', 'transparentEdges', 1, 1, 'operational', 'Porosity aligns with visible edges'],

  ['shadeContinuity', 'thermalComfort', 1, 1, 'operational', 'Shade reduces heat stress'],
  ['sidewalkWidth', 'perceivedWalkingEase', 1, 1, 'operational', 'Width supports ease'],
  ['pedestrianNoiseExposure', 'perceivedWalkingEase', -1, 1, 'operational', 'Noise degrades comfort'],
  ['thermalComfort', 'lingerTime', 1, 1, 'operational', 'Comfort extends dwell'],
  ['perceivedWalkingEase', 'pedestrianBottlenecks', -1, 1, 'operational', 'Ease reduces bottleneck friction perception coupling'],

  ['seatingAvailability', 'lingerTime', 1, 1, 'operational', 'Seating enables staying'],
  ['informalGathering', 'publicSpaceVisibility', 1, 1, 'operational', 'Gathering signals occupation'],
  ['eventProgramming', 'informalGathering', 1, 1, 'operational', 'Events seed informal use'],
  ['publicSpaceVisibility', 'perceivedWalkingEase', 1, 1, 'operational', 'Visible space invites walking'],
  ['lingerTime', 'spilloverActivity', 1, 1, 'operational', 'Dwell feeds spillover'],

  ['emptyStorefronts', 'inactiveFrontage', 1, 1, 'operational', 'Empties cluster as inactive frontage'],
  ['inactiveFrontage', 'perceivedWalkingEase', -1, 1, 'operational', 'Dead frontage hurts walk ease'],
  ['leaseTurnover', 'vacancyCluster', 1, 1, 'operational', 'Churn clusters vacancy'],
  ['lowRetailDemand', 'emptyStorefronts', 1, 1, 'operational', 'Weak demand produces empties'],
  ['vacancyCluster', 'publicSpaceVisibility', -1, 1, 'operational', 'Vacancy dulls visible life'],

  ['activeFrontage', 'visibleInteriorActivity', 1, 1, 'operational', 'Activity shows inside'],
  ['transparentFacade', 'frontageTransparency', 1, 1, 'operational', 'Glass increases transparency'],
  ['smallRetailUnits', 'entranceFrequency', 1, 1, 'operational', 'Fine grain adds doors'],
  ['spilloverActivity', 'publicSpaceOccupation', 1, 1, 'operational', 'Spillover fills public space'],
  ['entranceFrequency', 'pedestrianContinuity', 1, 1, 'operational', 'Entries stitch walking routes'],

  ['uninterruptedWalkingRoute', 'pedestrianContinuity', 1, 1, 'operational', 'Continuity of route'],
  ['crossingFrequency', 'routeChoiceDiversity', 1, 1, 'operational', 'Crossings diversify paths'],
  ['routeChoiceDiversity', 'perceivedWalkingEase', 1, 1, 'operational', 'Choice supports ease'],
  ['pedestrianBottlenecks', 'walkingComfort', -1, 1, 'operational', 'Bottlenecks harm comfort'],
  ['stationExitConnectivity', 'microAccessibility', 1, 1, 'operational', 'Station exits feed micro-access'],

  ['sightlineDepth', 'perceivedSafety', 1, 1, 'operational', 'Depth supports prospect'],
  ['transparentEdges', 'visualPermeability', 1, 1, 'operational', 'Edges aggregate to visual permeability'],
  ['visibleInteriorActivity', 'perceivedSafety', 1, 1, 'operational', 'Activity signals safety'],
  ['cornerVisibility', 'routeChoiceDiversity', 1, 1, 'operational', 'Corners clarify choice'],
  ['frontageTransparency', 'visualPermeability', 1, 1, 'operational', 'Transparency rolls up'],

  ['residentialFloorAreaShare', 'eveningResidentPresence', 1, 1, 'operational', 'Floor share supports presence'],
  ['eveningResidentPresence', 'dailyLocalDemand', 1, 1, 'operational', 'Residents generate demand'],
  ['dailyLocalDemand', 'groundFloorActivation', 1, 1, 'operational', 'Demand activates ground floor'],
  ['residentServiceNeed', 'smallRetailUnits', 1, 1, 'operational', 'Services fit fine grain'],
  ['longTermOccupancy', 'residentRetention', 1, 1, 'operational', 'Stability feeds retention'],
]

const RAW_MICROS = [
  micro([
    'crossBlockPermeability',
    'Mobility',
    'midBlockPassages',
    'Mid-block passages',
    'Physical passages through large blocks that shorten walking paths.',
    [ev('observation', 'Count mid-block connections per 500 m corridor.', 'GIS / site survey')],
  ]),
  micro([
    'crossBlockPermeability',
    'Mobility',
    'blockEdgeOpenings',
    'Block-edge openings',
    'Accessible openings along block perimeters.',
    [ev('observation', 'Ground-floor accessible openings per block face.', 'Figure-ground study')],
  ]),
  micro([
    'crossBlockPermeability',
    'Mobility',
    'railUnderpassAccess',
    'Rail underpass access',
    'Quality and permeability of rail-related underpasses.',
    [ev('audit', 'Lighting, width, and vertical clearance checks.', 'field audit')],
  ]),
  micro([
    'crossBlockPermeability',
    'Mobility',
    'throughBlockRoutes',
    'Through-block routes',
    'Formalized routes stitching blocks across private edges.',
    [ev('mapping', 'Route continuity versus dead ends.', 'movement traces')],
  ]),
  micro([
    'crossBlockPermeability',
    'Mobility',
    'groundFloorPorosity',
    'Ground-floor porosity',
    'Visual and physical porosity at building ground floors.',
    [ev('survey', 'Transparent vs opaque frontage share.', 'street photography')],
  ]),

  micro([
    'walkingComfort',
    'Mobility',
    'shadeContinuity',
    'Shade continuity',
    'Continuous shade along walking paths.',
    [ev('observation', 'Shade coverage along midday transects.', 'summer walks')],
  ]),
  micro([
    'walkingComfort',
    'Mobility',
    'sidewalkWidth',
    'Sidewalk width',
    'Effective clear width for walking.',
    [ev('measurement', 'Clear width after obstacles.', 'street sections')],
  ]),
  micro([
    'walkingComfort',
    'Mobility',
    'pedestrianNoiseExposure',
    'Pedestrian noise exposure',
    'Noise exposure along pedestrian routes.',
    [ev('measurement', 'LAeq along sidewalks.', 'noise meter')],
  ]),
  micro([
    'walkingComfort',
    'Mobility',
    'thermalComfort',
    'Thermal comfort',
    'Perceived heat stress while walking.',
    [ev('survey', 'Thermal comfort votes along routes.', 'intercept survey')],
  ]),
  micro([
    'walkingComfort',
    'Mobility',
    'perceivedWalkingEase',
    'Perceived walking ease',
    'Subjective ease of walking the area.',
    [ev('survey', 'Likert ease ratings.', 'PED questionnaire')],
  ]),

  micro([
    'publicSpaceOccupation',
    'Social',
    'seatingAvailability',
    'Seating availability',
    'Public seating supply versus crowding.',
    [ev('inventory', 'Seats per 100 m public frontage.', 'public space audit')],
  ]),
  micro([
    'publicSpaceOccupation',
    'Social',
    'informalGathering',
    'Informal gathering',
    'Small-group lingering in public space.',
    [ev('observation', 'Duration-weighted stationary groups.', 'video / spot counts')],
  ]),
  micro([
    'publicSpaceOccupation',
    'Social',
    'lingerTime',
    'Linger time',
    'Average dwell in programmed public spaces.',
    [ev('measurement', 'Dwell time distributions.', 'Wi-Fi / observation')],
  ]),
  micro([
    'publicSpaceOccupation',
    'Social',
    'eventProgramming',
    'Event programming',
    'Frequency and diversity of public events.',
    [ev('desk research', 'Events calendar density.', 'municipal data')],
  ]),
  micro([
    'publicSpaceOccupation',
    'Social',
    'publicSpaceVisibility',
    'Public-space visibility',
    'Visibility of occupation from surrounding routes.',
    [ev('observation', 'Lines of sight into plaza cores.', 'photo survey')],
  ]),

  micro([
    'groundFloorVacancy',
    'Program',
    'emptyStorefronts',
    'Empty storefronts',
    'Count or share of vacant ground-floor units.',
    [ev('inventory', 'Vacant units per block.', 'parcel survey')],
  ]),
  micro([
    'groundFloorVacancy',
    'Program',
    'inactiveFrontage',
    'Inactive frontage',
    'Frontage without active use or display.',
    [ev('survey', 'Opaque / blank frontage length.', 'street audit')],
  ]),
  micro([
    'groundFloorVacancy',
    'Program',
    'leaseTurnover',
    'Lease turnover',
    'Rate of tenant churn at street level.',
    [ev('data', 'Lease events per year.', 'broker / registry')],
  ]),
  micro([
    'groundFloorVacancy',
    'Program',
    'lowRetailDemand',
    'Low retail demand',
    'Weak spending catchment for retail.',
    [ev('proxy', 'Sales tax / footfall proxies.', 'economic layer')],
  ]),
  micro([
    'groundFloorVacancy',
    'Program',
    'vacancyCluster',
    'Vacancy cluster',
    'Spatial clustering of contiguous vacancy.',
    [ev('spatial', 'Moran / cluster metrics on vacancy.', 'GIS')],
  ]),

  micro([
    'groundFloorActivation',
    'Program',
    'activeFrontage',
    'Active frontage',
    'Frontage with visible activity or commerce.',
    [ev('observation', 'Active frontage ratio.', 'street survey')],
  ]),
  micro([
    'groundFloorActivation',
    'Program',
    'transparentFacade',
    'Transparent facade',
    'Share of transparent shopfront glazing.',
    [ev('survey', 'Glazing ratio along frontage.', 'photo coding')],
  ]),
  micro([
    'groundFloorActivation',
    'Program',
    'smallRetailUnits',
    'Small retail units',
    'Mean frontage width of street-level retail.',
    [ev('GIS', 'Unit width distribution.', 'parcel data')],
  ]),
  micro([
    'groundFloorActivation',
    'Program',
    'spilloverActivity',
    'Spillover activity',
    'Outdoor seating / displays spilling from interiors.',
    [ev('observation', 'Spillover seats and displays.', 'walk audit')],
  ]),
  micro([
    'groundFloorActivation',
    'Program',
    'entranceFrequency',
    'Entrance frequency',
    'Accessible pedestrian entries per 100 m.',
    [ev('count', 'Door density along corridors.', 'site plan')],
  ]),

  micro([
    'pedestrianContinuity',
    'Mobility',
    'uninterruptedWalkingRoute',
    'Uninterrupted walking route',
    'Share of trips without major detours or barriers.',
    [ev('routing', 'Detour factor versus Euclidean.', 'network analysis')],
  ]),
  micro([
    'pedestrianContinuity',
    'Mobility',
    'crossingFrequency',
    'Crossing frequency',
    'Crossings required per origin–destination pair.',
    [ev('routing', 'Crossings per km.', 'routing model')],
  ]),
  micro([
    'pedestrianContinuity',
    'Mobility',
    'routeChoiceDiversity',
    'Route choice diversity',
    'Entropy of feasible routes between anchors.',
    [ev('network', 'Route set cardinality / entropy.', 'GIS')],
  ]),
  micro([
    'pedestrianContinuity',
    'Mobility',
    'pedestrianBottlenecks',
    'Pedestrian bottlenecks',
    'Narrow or congested choke points.',
    [ev('observation', 'Level of service at pinch points.', 'peak counts')],
  ]),
  micro([
    'pedestrianContinuity',
    'Mobility',
    'stationExitConnectivity',
    'Station exit connectivity',
    'Directness from station exits to local network.',
    [ev('audit', 'Exit-to-destination detour.', 'station plans')],
  ]),

  micro([
    'visualPermeability',
    'Environment',
    'sightlineDepth',
    'Sightline depth',
    'Depth of visible space along corridors.',
    [ev('photo', 'Depth of field in street photos.', 'image analysis')],
  ]),
  micro([
    'visualPermeability',
    'Environment',
    'transparentEdges',
    'Transparent edges',
    'Transparent or visually open block edges.',
    [ev('survey', 'Transparent edge length.', 'street survey')],
  ]),
  micro([
    'visualPermeability',
    'Environment',
    'visibleInteriorActivity',
    'Visible interior activity',
    'Activity visible from the sidewalk.',
    [ev('observation', 'Activity coding through glazing.', 'photo survey')],
  ]),
  micro([
    'visualPermeability',
    'Environment',
    'cornerVisibility',
    'Corner visibility',
    'Open sight triangles at key corners.',
    [ev('plan check', 'Sight triangle maintenance.', 'CAD overlay')],
  ]),
  micro([
    'visualPermeability',
    'Environment',
    'frontageTransparency',
    'Frontage transparency',
    'Aggregate transparency of ground-floor frontage.',
    [ev('metric', 'Glazing ratio weighted by width.', 'street audit')],
  ]),

  micro([
    'residentialProgramRatio',
    'Development',
    'residentialFloorAreaShare',
    'Residential floor area share',
    'Residential GFA share in mixed blocks.',
    [ev('data', 'Use mix from building permits.', 'city open data')],
  ]),
  micro([
    'residentialProgramRatio',
    'Development',
    'eveningResidentPresence',
    'Evening resident presence',
    'Observed residential activity in evenings.',
    [ev('activity', 'Evening lit-window / presence counts.', 'observation')],
  ]),
  micro([
    'residentialProgramRatio',
    'Development',
    'dailyLocalDemand',
    'Daily local demand',
    'Routine demand from residents for local retail.',
    [ev('proxy', 'Trip generation from housing units.', 'survey')],
  ]),
  micro([
    'residentialProgramRatio',
    'Development',
    'residentServiceNeed',
    'Resident service need',
    'Need for daily services within walk distance.',
    [ev('survey', 'Service gaps reported by residents.', 'survey')],
  ]),
  micro([
    'residentialProgramRatio',
    'Development',
    'longTermOccupancy',
    'Long-term occupancy',
    'Stability of residency / low churn.',
    [ev('data', 'Tenure length distribution.', 'registry')],
  ]),
]

function attachLinksFromRows(micros, rows) {
  const byId = new Map(micros.map((m) => [m.id, { ...m, links: [...m.links] }]))
  for (const [source, target, sign, strength, relationType, summary] of rows) {
    const node = byId.get(source)
    if (!node) continue
    node.links.push({ target, sign, strength, relationType, summary })
  }
  return [...byId.values()]
}

export const ALL_LAYER3_VARIABLES = attachLinksFromRows(RAW_MICROS, PILOT_LAYER3_LINK_ROWS)

export const LAYER3_BY_ID = new Map(ALL_LAYER3_VARIABLES.map((v) => [v.id, v]))

export function collectAllLayer3Links() {
  const out = []
  for (const v of ALL_LAYER3_VARIABLES) {
    for (const link of v.links) {
      out.push({ source: v.id, ...link })
    }
  }
  return out
}

/**
 * @param {string} id
 * @param {Set<string>} mainFactorIds - all Layer 2 / main graph variable ids
 */
export function resolveLayer2ParentForNodeId(id, mainFactorIds) {
  const v = LAYER3_BY_ID.get(id)
  if (v) return v.parentId
  if (mainFactorIds.has(id)) return id
  return null
}

export function getLayer3VariablesForParent(parentId) {
  return ALL_LAYER3_VARIABLES.filter((v) => v.parentId === parentId)
}

/**
 * Layer 3 links incident to any micro-variable under this Layer 2 parent (for expansion drawing / lists).
 */
export function getLayer3LinksForParent(parentId, mainFactorIds) {
  return collectAllLayer3Links().filter((L) => {
    const ps = resolveLayer2ParentForNodeId(L.source, mainFactorIds)
    const pt = resolveLayer2ParentForNodeId(L.target, mainFactorIds)
    return ps === parentId || pt === parentId
  })
}

/**
 * Roll up cross-parent Layer 3 links to directed Layer 2 pairs.
 * @returns {Array<{
 *   sourceParent: string,
 *   targetParent: string,
 *   supportCount: number,
 *   strengthSum: number,
 *   avgStrength: number,
 *   sign: number | 'mixed',
 *   supportingLinks: typeof collectAllLayer3Links
 * }>}
 */
export function aggregateLayer3LinksToLayer2(mainFactorIds) {
  const flat = collectAllLayer3Links()
  /** @type {Map<string, { signs: Set<number>, strengthSum: number, summaries: string[], links: typeof flat }>} */
  const map = new Map()
  for (const L of flat) {
    const sp = resolveLayer2ParentForNodeId(L.source, mainFactorIds)
    const tp = resolveLayer2ParentForNodeId(L.target, mainFactorIds)
    if (!sp || !tp || sp === tp) continue
    const key = `${sp}|${tp}`
    if (!map.has(key)) {
      map.set(key, { signs: new Set(), strengthSum: 0, summaries: [], links: [] })
    }
    const agg = map.get(key)
    agg.signs.add(L.sign >= 0 ? 1 : -1)
    agg.strengthSum += L.strength ?? 1
    if (L.summary) agg.summaries.push(L.summary)
    agg.links.push(L)
  }
  const out = []
  for (const [key, agg] of map) {
    const [sourceParent, targetParent] = key.split('|')
    const supportCount = agg.links.length
    const avgStrength = supportCount ? agg.strengthSum / supportCount : 0
    let sign = 1
    if (agg.signs.size > 1) sign = 'mixed'
    else sign = agg.signs.has(1) ? 1 : -1
    out.push({
      sourceParent,
      targetParent,
      supportCount,
      strengthSum: agg.strengthSum,
      avgStrength,
      sign,
      supportingLinks: agg.links,
    })
  }
  out.sort((a, b) => `${a.sourceParent}->${a.targetParent}`.localeCompare(`${b.sourceParent}->${b.targetParent}`))
  return out
}

export function getMicroLinksForLayer2Edge(sourceLayer2Id, targetLayer2Id, mainFactorIds) {
  return collectAllLayer3Links().filter((L) => {
    const sp = resolveLayer2ParentForNodeId(L.source, mainFactorIds)
    const tp = resolveLayer2ParentForNodeId(L.target, mainFactorIds)
    return sp === sourceLayer2Id && tp === targetLayer2Id
  })
}

/** Labels for graph / panel (micro or main factor). */
export function labelForNodeId(id, factorLabelById) {
  const v = LAYER3_BY_ID.get(id)
  if (v) return v.label
  return factorLabelById[id] || id
}
