/**
 * V2 simulation layer: variable intrinsic deltas + per-link scenario multipliers,
 * layered propagation through the causal graph (does not mutate registry data).
 */

export function edgeKey(source, target) {
  return `${source}\0${target}`
}

/**
 * @param {Array<{ id: string } | string>} nodes
 * @returns {Map<string, number>}
 */
export function initializeSimulationState(nodes) {
  const intrinsic = new Map()
  for (const n of nodes) {
    const id = typeof n === 'string' ? n : n.id
    intrinsic.set(id, 0)
  }
  return intrinsic
}

/**
 * Per-edge scenario multiplier (slider 0–2 in UI). Default 1 when unset.
 * React state map stores multiplier only; not the graph recurrence weight.
 * @param {Map<string, number>} overrides
 */
export function getManualMultiplier(source, target, overrides) {
  const k = edgeKey(source, target)
  if (overrides.has(k)) return overrides.get(k)
  return 1
}

/** Effective arc weight for one propagation step: recurrenceWeight × manualMultiplier */
export function getFinalPropagationWeight(recurrenceWeight, source, target, overrides) {
  return recurrenceWeight * getManualMultiplier(source, target, overrides)
}

/**
 * Layered propagation: each hop applies `decay`. Hop 0 seeds from intrinsic adjustments only.
 * Per edge: contribution = sourceLayerValue * sign * getWeight(source,target) * decay
 * where getWeight should return recurrenceWeight * manualMultiplier for that arc.
 *
 * @param {Map<string, number>} intrinsicMap
 * @param {{ source: string, target: string, sign: number }[]} edges
 * @param {(source: string, target: string) => number} getWeight
 * @param {number} [maxDepth=3]
 * @param {number} [decay=0.5]
 * @returns {Record<string, number>} accumulated propagated contribution at each node (excludes intrinsic)
 */
export function propagateChanges(intrinsicMap, edges, getWeight, maxDepth = 3, decay = 0.5) {
  const propagatedTotal = {}
  const outAdj = new Map()
  for (const e of edges) {
    if (!outAdj.has(e.source)) outAdj.set(e.source, [])
    outAdj.get(e.source).push(e)
  }

  let layer = new Map()
  for (const [id, v] of intrinsicMap) {
    if (v) layer.set(id, (layer.get(id) || 0) + v)
  }

  for (let hop = 0; hop < maxDepth; hop++) {
    const nextLayer = new Map()
    for (const [u, val] of layer) {
      if (!val) continue
      for (const edge of outAdj.get(u) || []) {
        const w = getWeight(edge.source, edge.target)
        const contrib = val * edge.sign * w * decay
        if (!contrib) continue
        propagatedTotal[edge.target] = (propagatedTotal[edge.target] || 0) + contrib
        nextLayer.set(edge.target, (nextLayer.get(edge.target) || 0) + contrib)
      }
    }
    layer = nextLayer
  }
  return propagatedTotal
}

export function createResetSimulationState(nodes) {
  return {
    intrinsic: initializeSimulationState(nodes),
    /** Directed edge key → manual multiplier in [0, 2]; omitted edges use multiplier 1 */
    linkOverrides: new Map(),
  }
}

/** Alias for callers that expect `resetSimulation` naming. */
export function resetSimulation(nodes) {
  return createResetSimulationState(nodes)
}
