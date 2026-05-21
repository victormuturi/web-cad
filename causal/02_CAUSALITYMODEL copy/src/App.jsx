import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ALL_FACTORS,
  CAUSAL_LOOPS,
  buildGraphFromLoops,
  directedEdgeKey,
  factorDomainById,
  factorLabelById,
  getLayer3LinksForParent,
  getMicroLinksForLayer2Edge,
  labelForMicroOrFactorId,
} from './data.js'
import { collectAllLayer3Links, LAYER3_BY_ID } from './layer3Pilot.js'
import {
  adjustLinkOpacityForMono,
  getBackgroundColor,
  getDomainHaloStyle,
  getCalloutStroke,
  getDomainLabelFill,
  getDomainLabelStrokeMono,
  getExpandedParentRingStroke,
  getGhostMicroStyle,
  getLabelFill,
  getLinkColor,
  getMicroLinkStroke,
  getMicroRadialStroke,
  getMonoNodeImportanceOpacity,
  getNodeColor,
  getRingGlowStroke,
  getSimRingDash,
  getSimRingStroke,
  getSubVariableLabelFill,
  getSubVariableStroke,
  getVariableCoreStroke,
  getVariableLabelColorOpacity,
  getMarkerStroke,
  getVariableLabelMonoStyle,
} from './visualTheme.js'
import {
  edgeKey,
  getFinalPropagationWeight,
  getManualMultiplier,
  initializeSimulationState,
  propagateChanges,
  resetSimulation as resetSimulationState,
} from './simulation.js'

const WIDTH = 1000
const HEIGHT = 580

const CENTER = { x: WIDTH / 2, y: HEIGHT / 2 + 6 }
/** Domain anchors always live here in both atlas and link-selected mode (variables may move inward). */
const DOMAIN_RING_CENTER = CENTER
const DOMAIN_RING_RADIUS = Math.min(WIDTH, HEIGHT) * 0.37
const RING_R = DOMAIN_RING_RADIUS
const HALO_R = Math.min(WIDTH, HEIGHT) * 0.092
/** Distance from domain anchor for variable nodes (static atlas). */
const VARIABLE_ORBIT = 54

/** Dimmed opacity for unrelated graph elements in focus modes (matches user spec). */
const DIM = 0.04
/** Monochrome loop/link presentation focus: narrative path vs one-hop context vs background field. */
const MONO_PRES_BG = 0.055
const MONO_PRES_CTX = 0.3

const VIEW_MIN_K = 0.35
const VIEW_MAX_K = 3.5
const VIEW_ZOOM_STEP = 1.18
/** Layer 3 indicator cluster radius in screen px (scaled by inverse zoom in graph space). */
const SUB_INDICATOR_CLUSTER_PX = 76

/** Label visibility: Key ≈ top-importance only in atlas view; All = full hierarchy; Off = diagram-clean. */
const LABEL_MODE_KEY_TOP_FRAC = 0.32

function filterIdsForKeyMode(ids, keyIdSet, nodeImportanceMap, minEnsure = 1) {
  const uniq = [...new Set(ids)]
  const hit = uniq.filter((id) => keyIdSet.has(id))
  if (hit.length >= minEnsure) return hit
  if (hit.length > 0) return hit
  return uniq
    .sort((a, b) => (nodeImportanceMap.get(b) || 0) - (nodeImportanceMap.get(a) || 0))
    .slice(0, Math.min(Math.max(minEnsure, 4), uniq.length))
}

/**
 * Systemic domain field (presentation-only): exactly one undirected edge per domain pair,
 * full connectivity via a weight floor, merged bidirectional Layer 2 links, registry-loop boost.
 */
function buildDomainFieldEdges(links, domainOf, domainNames, causalLoops) {
  const orderIndex = new Map(domainNames.map((d, i) => [d, i]))
  const orderedPair = (d1, d2) => {
    const i1 = orderIndex.get(d1) ?? 0
    const i2 = orderIndex.get(d2) ?? 0
    return i1 < i2 ? { a: d1, b: d2 } : { a: d2, b: d1 }
  }
  const pairKey = (d1, d2) => {
    const { a, b } = orderedPair(d1, d2)
    return `${a}|${b}`
  }

  const pairMap = new Map()
  for (const L of links) {
    const sd = domainOf[L.source]
    const td = domainOf[L.target]
    if (!sd || !td || sd === td) continue
    const rw = L.recurrenceWeight ?? 0.25
    const key = pairKey(sd, td)
    if (!pairMap.has(key)) {
      const { a, b } = orderedPair(sd, td)
      pairMap.set(key, {
        key,
        domainA: a,
        domainB: b,
        sourceDomain: a,
        targetDomain: b,
        weightSumAToB: 0,
        weightSumBToA: 0,
        posCount: 0,
        negCount: 0,
        supportCount: 0,
        supporting: [],
      })
    }
    const rec = pairMap.get(key)
    rec.supportCount += 1
    rec.supporting.push({
      source: L.source,
      target: L.target,
      sign: L.sign ?? 1,
      recurrenceWeight: rw,
    })
    const { a, b } = orderedPair(sd, td)
    if (sd === a && td === b) rec.weightSumAToB += rw
    else rec.weightSumBToA += rw
    if ((L.sign ?? 1) >= 0) rec.posCount += 1
    else rec.negCount += 1
  }

  const loopBoost = new Map()
  for (const loop of causalLoops) {
    const domSet = new Set()
    for (const e of loop.links) {
      domSet.add(domainOf[e.source])
      domSet.add(domainOf[e.target])
    }
    const arr = [...domSet].filter(Boolean)
    const confMul =
      loop.confidence === 'high' ? 1.15 : loop.confidence === 'low' ? 0.75 : 1
    const boost = 0.14 * ((loop.urgency ?? 3) / 5) * confMul
    for (let i = 0; i < arr.length; i++) {
      for (let j = i + 1; j < arr.length; j++) {
        const pk = pairKey(arr[i], arr[j])
        loopBoost.set(pk, (loopBoost.get(pk) || 0) + boost)
      }
    }
  }

  const FREQ_COEFF = 0.045
  const FIELD_FLOOR = 0.06

  const out = []
  for (let i = 0; i < domainNames.length; i++) {
    for (let j = i + 1; j < domainNames.length; j++) {
      const d1 = domainNames[i]
      const d2 = domainNames[j]
      const key = `${d1}|${d2}`
      const base = pairMap.get(key)
      const weightSumAToB = base?.weightSumAToB ?? 0
      const weightSumBToA = base?.weightSumBToA ?? 0
      const posCount = base?.posCount ?? 0
      const negCount = base?.negCount ?? 0
      const supportCount = base?.supportCount ?? 0
      const supporting = base?.supporting ?? []
      const linkWeightSum = weightSumAToB + weightSumBToA
      const loopRecurrenceScore = loopBoost.get(key) || 0
      let rawWeight = linkWeightSum + loopRecurrenceScore + FREQ_COEFF * supportCount
      rawWeight = Math.max(rawWeight, FIELD_FLOOR)

      const domainA = d1
      const domainB = d2
      const net = weightSumAToB - weightSumBToA
      const gross = weightSumAToB + weightSumBToA + 1e-12
      const directionalBias = Math.abs(net) / gross
      let netTargetDomain = null
      if (net > 1e-8) netTargetDomain = domainB
      else if (net < -1e-8) netTargetDomain = domainA
      const directionalHint = directionalBias >= 0.58 && gross > 1e-9

      let dominantKind = 'positive'
      if (posCount > 0 && negCount > 0) dominantKind = 'mixed'
      else if (negCount >= posCount && negCount > 0) dominantKind = 'negative'

      supporting.sort((x, y) => y.recurrenceWeight - x.recurrenceWeight)

      out.push({
        key,
        domainA,
        domainB,
        sourceDomain: domainA,
        targetDomain: domainB,
        weightSumAToB,
        weightSumBToA,
        posCount,
        negCount,
        supportCount,
        supporting,
        linkWeightSum,
        loopRecurrenceScore,
        relationshipFrequency: supportCount,
        rawWeight,
        dominantKind,
        netTargetDomain,
        directionalBias,
        directionalHint,
        netScore: net,
        sumRecurrence: linkWeightSum,
        avgRecurrence: linkWeightSum / Math.max(1, supportCount || 1),
      })
    }
  }

  let maxW = 0
  for (const e of out) maxW = Math.max(maxW, e.rawWeight)
  maxW = Math.max(maxW, 1e-12)
  for (const e of out) {
    e.normWeight = e.rawWeight / maxW
  }
  out.sort((a, b) => b.rawWeight - a.rawWeight)
  return out
}

/** Layer 2 links wholly inside one domain — for side panel only (not drawn in domain field). */
function intraDomainLayer2Stats(links, domainOf, dom) {
  let supportCount = 0
  let sumR = 0
  for (const L of links) {
    if (domainOf[L.source] === dom && domainOf[L.target] === dom) {
      supportCount += 1
      sumR += L.recurrenceWeight ?? 0.25
    }
  }
  if (!supportCount) return null
  return {
    supportCount,
    sumRecurrence: sumR,
    avgRecurrence: sumR / supportCount,
  }
}

function scoreLoopsBySupportingEdges(supporting, limit = 14) {
  const keys = new Set(supporting.map((s) => directedEdgeKey(s.source, s.target)))
  return CAUSAL_LOOPS.map((loop) => {
    let hits = 0
    for (const e of loop.links) {
      if (keys.has(directedEdgeKey(e.source, e.target))) hits += 1
    }
    return { loop, hits }
  })
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits || b.loop.title.localeCompare(a.loop.title))
    .slice(0, limit)
}
const SUB_INDICATOR_R_SCALE = 0.52

function clampViewK(k) {
  return Math.min(VIEW_MAX_K, Math.max(VIEW_MIN_K, k))
}

function clientToSvgPoint(svgEl, clientX, clientY) {
  if (!svgEl) return { x: 0, y: 0 }
  const pt = svgEl.createSVGPoint()
  pt.x = clientX
  pt.y = clientY
  const p = pt.matrixTransform(svgEl.getScreenCTM().inverse())
  return { x: p.x, y: p.y }
}

/**
 * Tier default link opacity by recurrence rank: strongest tier 1.0, mid band ≤0.5, tail faint but visible.
 */
function buildLinkDefaultOpacityMap(links) {
  const entries = links.map((L) => ({
    key: directedEdgeKey(L.source, L.target),
    rw: L.recurrenceWeight ?? 0.25,
  }))
  entries.sort((a, b) => b.rw - a.rw)
  const n = entries.length
  const m = new Map()
  if (!n) return m
  const topEnd = Math.max(0, Math.ceil(n * 0.18) - 1)
  const midEnd = Math.max(topEnd, Math.ceil(n * 0.55) - 1)
  entries.forEach((e, rank) => {
    let op = 0.14
    if (rank <= topEnd) op = 1
    else if (rank <= midEnd) op = 0.48
    else op = 0.14
    m.set(e.key, op)
  })
  return m
}

/** Undirected neighbors in the aggregated graph (for label / emphasis rules). */
function buildNeighborSet(links, nodeId) {
  const s = new Set()
  for (const L of links) {
    if (L.source === nodeId) s.add(L.target)
    if (L.target === nodeId) s.add(L.source)
  }
  return s
}

/** Axis-aligned rectangle overlap with optional gap. */
function rectsOverlapGap(a, b, gap) {
  return (
    Math.abs(a.cx - b.cx) * 2 < a.w + b.w + gap * 2 &&
    Math.abs(a.cy - b.cy) * 2 < a.h + b.h + gap * 2
  )
}

/** True if open segments AB and CD strictly cross (excludes shared endpoints / parallel). */
function segmentsCross(ax, ay, bx, by, cx, cy, dx, dy) {
  const d1x = bx - ax
  const d1y = by - ay
  const d2x = dx - cx
  const d2y = dy - cy
  const denom = d1x * d2y - d1y * d2x
  if (Math.abs(denom) < 1e-9) return false
  const s = ((cx - ax) * d2y - (cy - ay) * d2x) / denom
  const t = ((cx - ax) * d1y - (cy - ay) * d1x) / denom
  return s > 0 && s < 1 && t > 0 && t < 1
}

/** Liang-Barsky line vs rectangle intersection (rect = {cx, cy, w, h}). */
function rectIntersectsSegment(rect, x1, y1, x2, y2) {
  const xmin = rect.cx - rect.w / 2
  const xmax = rect.cx + rect.w / 2
  const ymin = rect.cy - rect.h / 2
  const ymax = rect.cy + rect.h / 2
  if (x1 >= xmin && x1 <= xmax && y1 >= ymin && y1 <= ymax) return true
  if (x2 >= xmin && x2 <= xmax && y2 >= ymin && y2 <= ymax) return true
  const dx = x2 - x1
  const dy = y2 - y1
  let t0 = 0
  let t1 = 1
  const p = [-dx, dx, -dy, dy]
  const q = [x1 - xmin, xmax - x1, y1 - ymin, ymax - y1]
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return false
    } else {
      const r = q[i] / p[i]
      if (p[i] < 0) {
        if (r > t1) return false
        if (r > t0) t0 = r
      } else {
        if (r < t0) return false
        if (r < t1) t1 = r
      }
    }
  }
  return true
}

/** Approximate label box in graph space: 13px Inter ~6.55px/char on average; height + ascent padding. */
function estimateLabelDimsGraph(label, invScreen, fontSizePx = 13) {
  const text = String(label ?? '')
  const screenW = Math.max(text.length * 6.55, 28) + 6
  const screenH = fontSizePx + 4
  return { w: screenW * invScreen, h: screenH * invScreen }
}

/**
 * Greedy callout-aware label placement. Tries baseline anchor (just below the node), then 8 directions
 * × 4 radii around the node center (in screen px → graph units via `invScreen`). Picks the lowest-cost
 * candidate from: distance, label/label overlap, label/link overlap (weighted by salience), node overlap,
 * and a soft viewport bias. Marks ids whose chosen radius exceeds `calloutMinRadiusPx` for leader lines.
 */
function computeLabelPlacementWithCallouts({
  requestedIds,
  importanceMap,
  getBaseCenter,
  getNodeCenter,
  getNodeRadius,
  getLabelDims,
  salientSegments,
  invScreen,
  bounds,
  /** Immutable rectangles (e.g. domain labels, already-placed Layer 2 labels) treated as obstacles. */
  fixedRects = [],
  /** Penalty multiplier for overlapping a fixed rect (domain labels = unmovable, so much higher). */
  fixedOverlapPenalty = 220,
  /** All visible node circles `{cx, cy, r}` in graph space — labels avoid foreign nodes too. */
  nodeCircles = [],
  /** Pre-existing leader lines from a prior pass (e.g. L2 callouts when placing L3). */
  fixedCalloutLines = [],
  /** Minimum gap (graph units) between any two label rectangles. */
  labelLabelGap = null,
  /** Ids that must remain visible even if multi-pass relaxation cannot resolve their overlap. */
  mustShowIds = null,
  /** When true, low-priority labels still overlapping after relaxation are hidden (presentation). */
  screenshotHide = false,
  /** Number of relaxation passes after initial greedy placement. */
  relaxationPasses = 8,
  calloutMinRadiusPx = 28,
}) {
  const sorted = [...new Set(requestedIds)].sort(
    (a, b) => (importanceMap.get(b) || 0) - (importanceMap.get(a) || 0),
  )
  const placedRects = []
  const placedCalloutLines = []
  const offsets = new Map()
  const callouts = new Set()
  const shown = new Set()
  /** ~10px gap (in the 8–14px band). Tighter than 12 so the smaller callout radii can fit cleanly. */
  const llGap = labelLabelGap ?? 10 * invScreen
  /** Per-id metadata used by the relaxation pass below. */
  const meta = new Map()

  /** Compass slots: bottom → bottom-left → left → top-left → top → top-right → right → bottom-right. */
  const angList = [
    Math.PI / 2,
    (3 * Math.PI) / 4,
    Math.PI,
    -(3 * Math.PI) / 4,
    -Math.PI / 2,
    -Math.PI / 4,
    0,
    Math.PI / 4,
  ]
  /**
   * Compass radii (screen px). Tight, annotation-style ladder: start near (~22), bump in small
   * steps, and cap at 80 so labels never fly across the canvas. If even 80 still collides, the
   * relaxation + screenshot-hide passes below resolve it (or drop the lower-priority label).
   */
  const radii = [22, 30, 40, 54, 70, 84]
  /** Baseline (centered just under node) is candidate 0; rest are screen-stable callout slots. */
  const candidates = [{ ang: Math.PI / 2, r: 0 }]
  for (const r of radii) {
    for (const ang of angList) candidates.push({ ang, r })
  }

  /** Quick rect-vs-circle overlap check (axis-aligned rect + circle). */
  const rectOverlapsCircle = (rect, c, gap) => {
    const dx = Math.max(rect.cx - rect.w / 2 - c.cx, c.cx - (rect.cx + rect.w / 2), 0)
    const dy = Math.max(rect.cy - rect.h / 2 - c.cy, c.cy - (rect.cy + rect.h / 2), 0)
    const d2 = dx * dx + dy * dy
    const rg = c.r + gap
    return d2 < rg * rg
  }

  for (const id of sorted) {
    const base = getBaseCenter(id)
    const node = getNodeCenter(id)
    const nodeR = getNodeRadius(id)
    const dim = getLabelDims(id)

    let bestScore = Infinity
    let bestOffset = { ox: 0, oy: 0 }
    let bestRect = null
    let bestRadius = 0
    let bestNodeOverlap = false
    let bestLine = null

    for (const cand of candidates) {
      let cx
      let cy
      if (cand.r === 0) {
        cx = base.x
        cy = base.y
      } else {
        const dx = cand.r * Math.cos(cand.ang) * invScreen
        const dy = cand.r * Math.sin(cand.ang) * invScreen
        cx = node.x + dx
        cy = node.y + dy
      }
      const rect = { cx, cy, w: dim.w, h: dim.h }
      const distScore = cand.r * 0.05

      let viewportPenalty = 0
      if (bounds) {
        const xmin = cx - dim.w / 2
        const xmax = cx + dim.w / 2
        const ymin = cy - dim.h / 2
        const ymax = cy + dim.h / 2
        if (xmin < bounds.minX) viewportPenalty += (bounds.minX - xmin) * 6
        if (xmax > bounds.maxX) viewportPenalty += (xmax - bounds.maxX) * 6
        if (ymin < bounds.minY) viewportPenalty += (bounds.minY - ymin) * 6
        if (ymax > bounds.maxY) viewportPenalty += (ymax - bounds.maxY) * 6
      }

      /** Own-node clearance with extra breathing room (~7px gap so labels never sit tangent). */
      const distToNode = Math.hypot(cx - node.x, cy - node.y)
      const minNodeDist = nodeR + Math.max(dim.w * 0.16, dim.h * 0.55) + 7 * invScreen
      const nodePenalty =
        distToNode < minNodeDist ? 110 + (minNodeDist - distToNode) * 7 : 0

      /**
       * Foreign-node collision: even if no link overlaps, sitting on top of another node circle
       * is unreadable. Flag it so we both penalize the candidate and (if it's the best we get)
       * force the label into a callout.
       */
      let foreignNodePenalty = 0
      let candNodeOverlap = false
      for (const c of nodeCircles) {
        if (c.cx === node.x && c.cy === node.y) continue
        if (rectOverlapsCircle(rect, c, 3 * invScreen)) {
          foreignNodePenalty += 95
          candNodeOverlap = true
        }
      }

      /** Strong label-vs-label penalty with ~8–14px gap so callouts never stack. */
      let labelPenalty = 0
      for (const placed of placedRects) {
        if (rectsOverlapGap(rect, placed, llGap)) labelPenalty += 180
      }

      let fixedPenalty = 0
      for (const fr of fixedRects) {
        if (rectsOverlapGap(rect, fr, llGap)) fixedPenalty += fixedOverlapPenalty
      }

      let linkPenalty = 0
      for (const seg of salientSegments) {
        if (rectIntersectsSegment(rect, seg.x1, seg.y1, seg.x2, seg.y2)) {
          linkPenalty += 14 * (seg.weight || 1)
          if (linkPenalty > 800) break
        }
      }

      /**
       * Leader-line crossing penalty. Compute the would-be leader for this candidate (only if
       * it is a callout, r > 0) and check intersection against already-placed leader lines and
       * any fixed (prior-pass) leader lines. Crossings produce visual clutter even when label
       * rectangles do not overlap directly.
       */
      let leaderPenalty = 0
      let candLine = null
      if (cand.r > 0) {
        const vx = cx - node.x
        const vy = cy - node.y
        const vlen = Math.hypot(vx, vy)
        if (vlen > 1e-3) {
          const ux = vx / vlen
          const uy = vy / vlen
          const startR = nodeR + 1.6 * invScreen
          const endGap = 5 * invScreen
          if (vlen > startR + endGap + 1 * invScreen) {
            candLine = {
              x1: node.x + ux * startR,
              y1: node.y + uy * startR,
              x2: cx - ux * endGap,
              y2: cy - uy * endGap,
            }
            for (const ln of placedCalloutLines) {
              if (
                segmentsCross(
                  candLine.x1,
                  candLine.y1,
                  candLine.x2,
                  candLine.y2,
                  ln.x1,
                  ln.y1,
                  ln.x2,
                  ln.y2,
                )
              ) {
                leaderPenalty += 55
              }
            }
            for (const ln of fixedCalloutLines) {
              if (
                segmentsCross(
                  candLine.x1,
                  candLine.y1,
                  candLine.x2,
                  candLine.y2,
                  ln.x1,
                  ln.y1,
                  ln.x2,
                  ln.y2,
                )
              ) {
                leaderPenalty += 70
              }
            }
          }
        }
      }

      const total =
        distScore +
        viewportPenalty +
        nodePenalty +
        foreignNodePenalty +
        labelPenalty +
        fixedPenalty +
        linkPenalty +
        leaderPenalty
      if (total < bestScore) {
        bestScore = total
        bestRect = rect
        bestRadius = cand.r
        bestOffset = { ox: cx - base.x, oy: cy - base.y }
        bestNodeOverlap = candNodeOverlap || nodePenalty > 0
        bestLine = candLine
      }
    }

    if (bestRect) {
      placedRects.push(bestRect)
      offsets.set(id, bestOffset)
      shown.add(id)
      /** Force a callout when label is offset OR when even the best slot still touches a node. */
      const isCallout = bestRadius >= calloutMinRadiusPx || bestNodeOverlap
      if (isCallout) {
        callouts.add(id)
        if (bestLine) placedCalloutLines.push(bestLine)
      }
      meta.set(id, {
        rect: bestRect,
        baseCenter: base,
        nodeCenter: node,
        nodeR,
        dim,
        isCallout,
        priority: importanceMap.get(id) ?? 0,
      })
    } else {
      const fallback = { cx: base.x, cy: base.y, w: dim.w, h: dim.h }
      offsets.set(id, { ox: 0, oy: 0 })
      placedRects.push(fallback)
      shown.add(id)
      meta.set(id, {
        rect: fallback,
        baseCenter: base,
        nodeCenter: node,
        nodeR,
        dim,
        isCallout: false,
        priority: importanceMap.get(id) ?? 0,
      })
    }
  }

  /**
   * Multi-pass relaxation. Iteratively separates overlapping pairs by pushing the lower-priority
   * label outward (radial-from-center bias + minimum translation along the cheaper axis). Domain
   * labels and any obstacle in `fixedRects` never move. Stops early once a pass produces no moves.
   */
  let centerHint
  if (nodeCircles.length) {
    let sx = 0
    let sy = 0
    for (const c of nodeCircles) {
      sx += c.cx
      sy += c.cy
    }
    centerHint = { x: sx / nodeCircles.length, y: sy / nodeCircles.length }
  } else if (bounds) {
    centerHint = { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 }
  } else {
    centerHint = { x: 0, y: 0 }
  }

  const ids = sorted.filter((id) => meta.has(id))

  /** Minimum-translation vector to separate two AABBs with the configured `llGap`. */
  const mtvForGap = (a, b, gap) => {
    const overlapX = (a.w + b.w) / 2 + gap - Math.abs(a.cx - b.cx)
    const overlapY = (a.h + b.h) / 2 + gap - Math.abs(a.cy - b.cy)
    if (overlapX <= 0 || overlapY <= 0) return null
    if (overlapX < overlapY) {
      return { dx: b.cx >= a.cx ? overlapX : -overlapX, dy: 0 }
    }
    return { dx: 0, dy: b.cy >= a.cy ? overlapY : -overlapY }
  }

  /** Hard distance cap for callouts (screen px): labels past this are hidden, not pushed further. */
  const MAX_CALLOUT_PX = 88
  const maxCalloutDist = MAX_CALLOUT_PX * invScreen

  /**
   * Push helper: applies translation, blends in a small radial-outward bias, clamps to bounds,
   * avoids node circles, and clamps the resulting offset to the maximum callout distance from
   * the source node so labels stay tight to their cluster.
   */
  const pushLabel = (target, mtv) => {
    if (!mtv) return false
    const radDx = target.rect.cx - centerHint.x
    const radDy = target.rect.cy - centerHint.y
    const radLen = Math.hypot(radDx, radDy) || 1
    /** Lower blend (was 0.35) keeps relaxation tight rather than radial-flinging. */
    const blend = 0.18
    const mtvLen = Math.hypot(mtv.dx, mtv.dy) || 1
    const dx = mtv.dx + (radDx / radLen) * mtvLen * blend
    const dy = mtv.dy + (radDy / radLen) * mtvLen * blend
    target.rect.cx += dx
    target.rect.cy += dy
    if (bounds) {
      const halfW = target.rect.w / 2
      const halfH = target.rect.h / 2
      if (target.rect.cx - halfW < bounds.minX) target.rect.cx = bounds.minX + halfW
      if (target.rect.cx + halfW > bounds.maxX) target.rect.cx = bounds.maxX - halfW
      if (target.rect.cy - halfH < bounds.minY) target.rect.cy = bounds.minY + halfH
      if (target.rect.cy + halfH > bounds.maxY) target.rect.cy = bounds.maxY - halfH
    }
    /** If the push lands on a node circle, nudge further along the same direction. */
    for (const c of nodeCircles) {
      const ddx = Math.max(target.rect.cx - target.rect.w / 2 - c.cx, c.cx - (target.rect.cx + target.rect.w / 2), 0)
      const ddy = Math.max(target.rect.cy - target.rect.h / 2 - c.cy, c.cy - (target.rect.cy + target.rect.h / 2), 0)
      if (ddx * ddx + ddy * ddy < (c.r + 6 * invScreen) ** 2) {
        const nx = target.rect.cx - c.cx
        const ny = target.rect.cy - c.cy
        const nlen = Math.hypot(nx, ny) || 1
        const push = c.r + Math.max(target.rect.w * 0.5, target.rect.h * 0.6) + 6 * invScreen
        target.rect.cx = c.cx + (nx / nlen) * push
        target.rect.cy = c.cy + (ny / nlen) * push
      }
    }
    /** Final clamp: limit distance from the source node so labels stay tight to their cluster. */
    const sx = target.nodeCenter.x
    const sy = target.nodeCenter.y
    const ovx = target.rect.cx - sx
    const ovy = target.rect.cy - sy
    const olen = Math.hypot(ovx, ovy)
    if (olen > maxCalloutDist) {
      const scale = maxCalloutDist / olen
      target.rect.cx = sx + ovx * scale
      target.rect.cy = sy + ovy * scale
    }
    return true
  }

  for (let pass = 0; pass < relaxationPasses; pass++) {
    let moves = 0
    /** Compare every pair; lower-priority moves. Higher-priority labels are also stationary against fixedRects. */
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = meta.get(ids[i])
        const b = meta.get(ids[j])
        const mtv = mtvForGap(a.rect, b.rect, llGap)
        if (!mtv) continue
        const aPri = a.priority
        const bPri = b.priority
        const target = aPri >= bPri ? b : a
        const fixed = aPri >= bPri ? a : b
        const dirMtv = target === b ? mtv : { dx: -mtv.dx, dy: -mtv.dy }
        if (pushLabel(target, dirMtv)) moves += 1
        void fixed
      }
    }
    /** Also separate from fixed rects (domain labels, prior-pass placements). */
    for (const id of ids) {
      const t = meta.get(id)
      for (const fr of fixedRects) {
        const mtv = mtvForGap(fr, t.rect, llGap)
        if (mtv) {
          if (pushLabel(t, mtv)) moves += 1
        }
      }
    }
    if (moves === 0) break
  }

  /** Sync offsets and placedRects from the relaxed metadata. */
  for (const id of ids) {
    const m = meta.get(id)
    const base = m.baseCenter
    offsets.set(id, { ox: m.rect.cx - base.x, oy: m.rect.cy - base.y })
    /** Promote to callout if relaxation moved the label far from baseline. */
    if (!callouts.has(id)) {
      const dxp = (m.rect.cx - base.x) / invScreen
      const dyp = (m.rect.cy - base.y) / invScreen
      if (Math.hypot(dxp, dyp) >= calloutMinRadiusPx) callouts.add(id)
    }
  }
  /** Rebuild placedRects to match relaxed positions (used by downstream passes). */
  placedRects.length = 0
  for (const id of ids) placedRects.push(meta.get(id).rect)

  /** Recompute callout leader lines from final positions so downstream consumers stay in sync. */
  placedCalloutLines.length = 0
  for (const id of ids) {
    if (!callouts.has(id)) continue
    const m = meta.get(id)
    const vx = m.rect.cx - m.nodeCenter.x
    const vy = m.rect.cy - m.nodeCenter.y
    const vlen = Math.hypot(vx, vy)
    if (vlen < 1e-3) continue
    const ux = vx / vlen
    const uy = vy / vlen
    const startR = m.nodeR + 1.6 * invScreen
    const endGap = 5 * invScreen
    if (vlen <= startR + endGap + 1 * invScreen) continue
    placedCalloutLines.push({
      x1: m.nodeCenter.x + ux * startR,
      y1: m.nodeCenter.y + uy * startR,
      x2: m.rect.cx - ux * endGap,
      y2: m.rect.cy - uy * endGap,
    })
  }

  /**
   * Screenshot mode: hide low-priority labels that still collide with anything higher-priority
   * (or with `mustShow` items, or fixed rects). `mustShowIds` are immune from hiding.
   */
  if (screenshotHide) {
    const sortedDesc = ids.slice().sort((a, b) => meta.get(b).priority - meta.get(a).priority)
    const kept = []
    const keptRects = []
    const dropped = new Set()
    for (const id of sortedDesc) {
      const m = meta.get(id)
      const mustKeep = mustShowIds?.has(id)
      const dx = m.rect.cx - m.nodeCenter.x
      const dy = m.rect.cy - m.nodeCenter.y
      const distFromNode = Math.hypot(dx, dy)
      let collides = false
      for (const kr of keptRects) {
        if (rectsOverlapGap(m.rect, kr, llGap * 0.5)) {
          collides = true
          break
        }
      }
      if (!collides) {
        for (const fr of fixedRects) {
          if (rectsOverlapGap(m.rect, fr, llGap * 0.5)) {
            collides = true
            break
          }
        }
      }
      /** Even without overlap, drop labels pegged at the max distance — they were "fleeing the city". */
      const tooFar = distFromNode >= maxCalloutDist - 0.5 * invScreen
      if ((collides || tooFar) && !mustKeep) {
        dropped.add(id)
        continue
      }
      kept.push(id)
      keptRects.push(m.rect)
    }
    if (dropped.size > 0) {
      for (const id of dropped) {
        shown.delete(id)
        callouts.delete(id)
        offsets.delete(id)
      }
      placedRects.length = 0
      for (const id of kept) placedRects.push(meta.get(id).rect)
      placedCalloutLines.length = 0
      for (const id of kept) {
        if (!callouts.has(id)) continue
        const m = meta.get(id)
        const vx = m.rect.cx - m.nodeCenter.x
        const vy = m.rect.cy - m.nodeCenter.y
        const vlen = Math.hypot(vx, vy)
        if (vlen < 1e-3) continue
        const ux = vx / vlen
        const uy = vy / vlen
        const startR = m.nodeR + 1.6 * invScreen
        const endGap = 5 * invScreen
        if (vlen <= startR + endGap + 1 * invScreen) continue
        placedCalloutLines.push({
          x1: m.nodeCenter.x + ux * startR,
          y1: m.nodeCenter.y + uy * startR,
          x2: m.rect.cx - ux * endGap,
          y2: m.rect.cy - uy * endGap,
        })
      }
    }
  }

  return { shown, offsets, callouts, placedRects, placedCalloutLines }
}

const SOURCE_GROUP_LABEL = {
  current_event: 'Current events / news',
  user_local: 'Users / developers / local',
  academic_research: 'Academic / research',
  historical_layer: 'Historical / larger-area',
}

/** Compact uppercase labels for registry badges (matches sourceGroup keys). */
const SOURCE_GROUP_BADGE = {
  current_event: 'CURRENT EVENT',
  user_local: 'USER LOCAL',
  academic_research: 'ACADEMIC',
  historical_layer: 'HISTORICAL',
}

function loopRegistryConfidenceAbbrev(confidence) {
  const c = String(confidence ?? '').toLowerCase()
  if (c === 'high') return 'HIGH'
  if (c === 'low') return 'LOW'
  if (c === 'medium') return 'MED'
  return String(confidence ?? '')
    .toUpperCase()
    .slice(0, 3)
}

/** Target minimum straight chord between link endpoints after trimming (px); short links get extra bend. */
const MIN_LINK_CHORD_PX = 54

const DOMAIN_ORDER = [
  ['MOBILITY', 'Mobility'],
  ['LAND', 'Land'],
  ['DEVELOPMENT', 'Development'],
  ['PROGRAM', 'Program'],
  ['SOCIAL', 'Social'],
  ['GOVERNANCE', 'Governance'],
  ['ENVIRONMENT', 'Environment'],
]

const DOMAIN_DATA_NAMES = DOMAIN_ORDER.map(([, n]) => n)

/** Regular polygon on a circle — Domain View only; variable atlas keeps its own anchors. */
function computeDomainFieldPositions(domainNames, center, ringFrac) {
  const r = Math.min(WIDTH, HEIGHT) * ringFrac
  const out = {}
  const N = domainNames.length
  for (let i = 0; i < N; i++) {
    const name = domainNames[i]
    const theta = -Math.PI / 2 + (i * 2 * Math.PI) / N
    out[name] = {
      x: center.x + r * Math.cos(theta),
      y: center.y + r * Math.sin(theta),
    }
  }
  return out
}

const DOMAIN_FIELD_RING_FRAC = 0.31
const DOMAIN_FIELD_POSITIONS = computeDomainFieldPositions(
  DOMAIN_DATA_NAMES,
  DOMAIN_RING_CENTER,
  DOMAIN_FIELD_RING_FRAC,
)

const DOMAIN_UPPER = Object.fromEntries(DOMAIN_ORDER.map(([u, d]) => [d, u]))

const DOMAIN_COLORS = {
  Mobility: '#38bdf8',
  Land: '#fbbf24',
  Development: '#a78bfa',
  Program: '#f472b6',
  Social: '#34d399',
  Governance: '#94a3b8',
  Environment: '#2dd4bf',
}

/**
 * Deterministic layout: domain anchors on a fixed ring, variables on an orbit inside each domain.
 * A few synchronous separation passes reduce overlap (no continuous simulation).
 */
function computeStaticAtlasLayout() {
  const domainAnchors = {}
  DOMAIN_ORDER.forEach(([, name], i) => {
    const theta = -Math.PI / 2 + (i / DOMAIN_ORDER.length) * 2 * Math.PI
    domainAnchors[name] = {
      x: CENTER.x + RING_R * Math.cos(theta),
      y: CENTER.y + RING_R * Math.sin(theta),
    }
  })

  const byDomain = new Map()
  for (const f of ALL_FACTORS) {
    if (!byDomain.has(f.domain)) byDomain.set(f.domain, [])
    byDomain.get(f.domain).push(f)
  }

  const nodes = []
  for (const [, domainName] of DOMAIN_ORDER) {
    const factors = [...(byDomain.get(domainName) || [])].sort((a, b) => a.id.localeCompare(b.id))
    const ac = domainAnchors[domainName]
    const nf = factors.length
    factors.forEach((f, i) => {
      const angle = -Math.PI / 2 + (i / Math.max(nf, 1)) * 2 * Math.PI + i * 0.07
      nodes.push({
        id: f.id,
        domain: domainName,
        x: ac.x + VARIABLE_ORBIT * Math.cos(angle),
        y: ac.y + VARIABLE_ORBIT * Math.sin(angle),
      })
    })
  }

  const maxReach = VARIABLE_ORBIT + 8
  for (let iter = 0; iter < 18; iter++) {
    for (const [, dom] of DOMAIN_ORDER) {
      const arr = nodes.filter((q) => q.domain === dom)
      const ac = domainAnchors[dom]
      for (let i = 0; i < arr.length; i++) {
        for (let j = i + 1; j < arr.length; j++) {
          const a = arr[i]
          const b = arr[j]
          const dx = b.x - a.x
          const dy = b.y - a.y
          const dist = Math.hypot(dx, dy) || 1e-6
          const min = 26
          if (dist < min) {
            const push = (min - dist) / 2
            const ux = dx / dist
            const uy = dy / dist
            a.x -= ux * push
            a.y -= uy * push
            b.x += ux * push
            b.y += uy * push
          }
        }
      }
      for (const q of arr) {
        const dx = q.x - ac.x
        const dy = q.y - ac.y
        const d = Math.hypot(dx, dy)
        if (d > maxReach) {
          const s = maxReach / d
          q.x = ac.x + dx * s
          q.y = ac.y + dy * s
        }
      }
    }
  }

  const variablePositions = new Map(nodes.map((n) => [n.id, { x: n.x, y: n.y }]))
  return { domainAnchors, variablePositions }
}

/** Immutable default atlas snapshot builder (deep clones); link mode must never write into the cached original. */
function snapshotFromAtlasLayout(atlas) {
  return {
    variables: new Map(
      [...atlas.variablePositions.entries()].map(([id, p]) => [id, { x: p.x, y: p.y }]),
    ),
    domains: Object.fromEntries(
      Object.entries(atlas.domainAnchors).map(([k, v]) => [k, { x: v.x, y: v.y }]),
    ),
    linkLayoutHaloR: HALO_R,
  }
}

/** Recompute when factor ids change so dev HMR / data edits cannot leave stale atlas coordinates. */
function allFactorsLayoutKey() {
  return `${ALL_FACTORS.length}:${ALL_FACTORS.map((f) => f.id).sort().join(',')}`
}

let cachedAtlasLayoutKey = null
let cachedDefaultAtlasSnapshot = null

function getDefaultAtlasSnapshot() {
  const k = allFactorsLayoutKey()
  if (cachedAtlasLayoutKey !== k) {
    cachedAtlasLayoutKey = k
    cachedDefaultAtlasSnapshot = snapshotFromAtlasLayout(computeStaticAtlasLayout())
  }
  return cachedDefaultAtlasSnapshot
}

function cloneStaticSnapshot() {
  const base = getDefaultAtlasSnapshot()
  return {
    variables: new Map([...base.variables.entries()].map(([id, p]) => [id, { ...p }])),
    domains: Object.fromEntries(Object.entries(base.domains).map(([k, v]) => [k, { ...v }])),
    linkLayoutHaloR: base.linkLayoutHaloR,
  }
}

const LINK_LAYOUT_DURATION_MS = 780

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

function lerpPt(a, b, t) {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  }
}

function angleFromCenter(p) {
  return Math.atan2(p.y - DOMAIN_RING_CENTER.y, p.x - DOMAIN_RING_CENTER.x)
}

function pointOnDomainRing(theta) {
  return {
    x: DOMAIN_RING_CENTER.x + DOMAIN_RING_RADIUS * Math.cos(theta),
    y: DOMAIN_RING_CENTER.y + DOMAIN_RING_RADIUS * Math.sin(theta),
  }
}

/** Interpolate angles along the shortest arc (beads on a fixed circular track). */
function lerpAngleShortest(a0, a1, t) {
  let d = a1 - a0
  while (d > Math.PI) d -= 2 * Math.PI
  while (d < -Math.PI) d += 2 * Math.PI
  return a0 + d * t
}

function lerpSnapshot(a, b, t) {
  const variables = new Map()
  const defVars = getDefaultAtlasSnapshot().variables
  for (const f of ALL_FACTORS) {
    const va = a.variables.get(f.id)
    const vb = b.variables.get(f.id)
    const vbFallback = defVars.get(f.id) ?? CENTER
    variables.set(f.id, lerpPt(va ?? vbFallback, vb ?? vbFallback, t))
  }
  const domains = {}
  for (const [, name] of DOMAIN_ORDER) {
    const pa = a.domains[name]
    const pb = b.domains[name]
    const ta = angleFromCenter(pa)
    const tb = angleFromCenter(pb)
    const tAng = lerpAngleShortest(ta, tb, t)
    domains[name] = pointOnDomainRing(tAng)
  }
  const ha = a.linkLayoutHaloR ?? HALO_R
  const hb = b.linkLayoutHaloR ?? HALO_R
  return { variables, domains, linkLayoutHaloR: ha + (hb - ha) * t }
}

function mergeAtlasAndLoop(loopLayout) {
  const def = getDefaultAtlasSnapshot()
  const variables = new Map([...def.variables.entries()].map(([id, p]) => [id, { ...p }]))
  for (const [id, pos] of loopLayout.variablePositions.entries()) {
    variables.set(id, { ...pos })
  }
  const domains = Object.fromEntries(Object.entries(def.domains).map(([k, v]) => [k, { ...v }]))
  for (const [d, pos] of Object.entries(loopLayout.domainAnchors)) {
    domains[d] = { ...pos }
  }
  return {
    variables,
    domains,
    linkLayoutHaloR: loopLayout.linkLayoutHaloR ?? HALO_R,
  }
}

function clampVariableToDomainDisk(q, anchor, maxRadius) {
  const dx = q.x - anchor.x
  const dy = q.y - anchor.y
  const d = Math.hypot(dx, dy)
  if (d <= maxRadius || d < 1e-9) return
  const s = maxRadius / d
  q.x = anchor.x + dx * s
  q.y = anchor.y + dy * s
}

/** Start angle for slot index 0 on the domain ring (same convention as `computeStaticAtlasLayout`). */
const DOMAIN_RING_START_ANGLE = -Math.PI / 2

/**
 * Build a permutation of all domain names for link-selected mode: loop-involved domains appear
 * in loop traversal order at roughly evenly spaced indices; remaining domains fill other slots in
 * `DOMAIN_ORDER` sequence. Used only to assign angles — spacing is always uniform on the ring.
 */
function computeLinkSelectedDomainRingOrder(loop) {
  const allNames = DOMAIN_ORDER.map(([, n]) => n)
  const N = allNames.length

  const nodeIds = orderedLoopNodeIds(loop)
  const seenDom = new Set()
  const loopDomains = []
  for (const id of nodeIds) {
    const dom = factorDomainById[id]
    if (dom && !seenDom.has(dom)) {
      seenDom.add(dom)
      loopDomains.push(dom)
    }
  }

  const loopSet = new Set(loopDomains)
  const nonLoop = allNames.filter((d) => !loopSet.has(d))
  const k = loopDomains.length

  if (k === 0) {
    return [...allNames]
  }
  if (k === N) {
    return [...loopDomains]
  }

  const ringOrder = new Array(N).fill(null)
  const slots = []
  if (k === 1) {
    slots.push(0)
  } else {
    for (let j = 0; j < k; j++) {
      let s = Math.round((j * (N - 1)) / (k - 1))
      if (j > 0 && s <= slots[j - 1]) s = slots[j - 1] + 1
      slots.push(s)
    }
    if (slots[k - 1] >= N) {
      slots.length = 0
      for (let j = 0; j < k; j++) {
        slots.push(Math.floor((j * N) / k))
      }
    }
  }

  for (let j = 0; j < k; j++) {
    ringOrder[slots[j]] = loopDomains[j]
  }

  let oi = 0
  for (let i = 0; i < N; i++) {
    if (ringOrder[i] == null) {
      ringOrder[i] = nonLoop[oi++]
    }
  }
  return ringOrder
}

/**
 * Link-selected layout priority:
 * 1) Domain anchors: uniform spacing on fixed ring; angular order follows loop when useful.
 * 2) All variables translate with domainDelta; loop vars get readability tweak + clamp.
 * 3) Same-domain collision for every variable in the domain.
 */
function buildDomainAwareLoopLayout(loop) {
  const nodeIds = orderedLoopNodeIds(loop)
  const defSnap = getDefaultAtlasSnapshot()

  const N = DOMAIN_ORDER.length
  const ringOrder = computeLinkSelectedDomainRingOrder(loop)
  const domainAnchors = {}
  for (let i = 0; i < N; i++) {
    const name = ringOrder[i]
    const theta = DOMAIN_RING_START_ANGLE + (i * (2 * Math.PI)) / N
    domainAnchors[name] = pointOnDomainRing(theta)
  }
  const linkLayoutHaloR = HALO_R

  const effMaxR = Math.min(
    VARIABLE_ORBIT * 0.93,
    Math.max(22, linkLayoutHaloR - 11),
  )

  /** Every variable follows its domain anchor: translate default atlas by anchor displacement. */
  const domainDelta = Object.fromEntries(
    DOMAIN_ORDER.map(([, name]) => {
      const defA = defSnap.domains[name]
      const newA = domainAnchors[name]
      return [name, { x: newA.x - defA.x, y: newA.y - defA.y }]
    }),
  )

  const loopIdSet = new Set(nodeIds)
  const n = nodeIds.length
  const mutable = []

  for (const f of ALL_FACTORS) {
    const dom = f.domain
    const ac = domainAnchors[dom]
    const d = domainDelta[dom]
    const defV = defSnap.variables.get(f.id) ?? { x: ac.x, y: ac.y }

    const baseX = defV.x + d.x
    const baseY = defV.y + d.y
    const q = { id: f.id, domain: dom, x: baseX, y: baseY }

    if (loopIdSet.has(f.id)) {
      const pathIdx = nodeIds.indexOf(f.id)
      let vx = baseX - ac.x
      let vy = baseY - ac.y
      let omag = Math.hypot(vx, vy)
      let ang = Math.atan2(vy, vx)

      if (omag < 1e-4) {
        ang = Math.atan2(DOMAIN_RING_CENTER.y - ac.y, DOMAIN_RING_CENTER.x - ac.x)
        omag = effMaxR * 0.42
      }

      ang += Math.sin((pathIdx / Math.max(n, 1)) * 2 * Math.PI) * 0.11
      omag = Math.min(omag, effMaxR * 0.99)
      q.x = ac.x + Math.cos(ang) * omag
      q.y = ac.y + Math.sin(ang) * omag
    }

    clampVariableToDomainDisk(q, ac, effMaxR)
    mutable.push(q)
  }

  const minSepSameDomain = 24
  for (let iter = 0; iter < 18; iter++) {
    for (const [, domName] of DOMAIN_ORDER) {
      const ac = domainAnchors[domName]
      const group = mutable.filter((q) => q.domain === domName)
      if (group.length < 2) {
        for (const q of group) clampVariableToDomainDisk(q, ac, effMaxR)
        continue
      }
      for (let i = 0; i < group.length; i++) {
        for (let j = i + 1; j < group.length; j++) {
          const a = group[i]
          const b = group[j]
          const dx = b.x - a.x
          const dy = b.y - a.y
          const dist = Math.hypot(dx, dy) || 1e-6
          if (dist < minSepSameDomain) {
            const push = (minSepSameDomain - dist) / 2
            const nx = dx / dist
            const ny = dy / dist
            a.x -= nx * push
            a.y -= ny * push
            b.x += nx * push
            b.y += ny * push
          }
        }
      }
      for (const q of group) {
        clampVariableToDomainDisk(q, ac, effMaxR)
      }
    }
  }

  const variablePositions = new Map(mutable.map((q) => [q.id, { x: q.x, y: q.y }]))
  return { variablePositions, domainAnchors, linkLayoutHaloR }
}

function edgeLane(source, target, linkIndex) {
  let h = linkIndex * 17
  for (let i = 0; i < source.length; i++) h = (h + source.charCodeAt(i) * (i + 1)) % 251
  for (let i = 0; i < target.length; i++) h = (h + target.charCodeAt(i) * (i + 3)) % 251
  return ((h % 9) - 4) * 0.35
}

function curvedLinkPath(x1, y1, r1, x2, y2, r2, lane = 0, bendScale = 1) {
  const dx = x2 - x1
  const dy = y2 - y1
  const len = Math.hypot(dx, dy) || 1
  const ux = dx / len
  const uy = dy / len
  const sx = x1 + ux * r1
  const sy = y1 + uy * r1
  const tx = x2 - ux * r2
  const ty = y2 - uy * r2
  const mx = (sx + tx) / 2
  const my = (sy + ty) / 2
  const chord = Math.hypot(tx - sx, ty - sy) || 1
  const shortfall = Math.max(0, MIN_LINK_CHORD_PX - chord)
  const extraBend = shortfall * 0.95
  const base = Math.min(78, chord * 0.22 + extraBend * 0.35 + shortfall * 0.12) * bendScale
  const bend = base + lane * 11 * bendScale + extraBend
  const cx = mx - uy * bend
  const cy = my + ux * bend
  return `M${sx},${sy} Q${cx},${cy} ${tx},${ty}`
}

function getLoopsContainingVariable(variableId) {
  return CAUSAL_LOOPS.filter((loop) =>
    loop.links.some((l) => l.source === variableId || l.target === variableId),
  )
}

function getLoopsContainingLink(source, target) {
  return CAUSAL_LOOPS.filter((loop) =>
    loop.links.some((l) => l.source === source && l.target === target),
  )
}

function collectNodesFromLoops(loops) {
  const s = new Set()
  for (const lp of loops) {
    for (const e of lp.links) {
      s.add(e.source)
      s.add(e.target)
    }
  }
  return s
}

function collectDirectedEdgesFromLoops(loops) {
  const s = new Set()
  for (const lp of loops) {
    for (const e of lp.links) {
      s.add(directedEdgeKey(e.source, e.target))
    }
  }
  return s
}

/** Ordered unique variable ids following the loop link sequence. */
function orderedLoopNodeIds(loop) {
  const links = loop.links
  if (!links.length) return []
  const path = [links[0].source]
  for (const e of links) path.push(e.target)
  const seen = new Set()
  const out = []
  for (const id of path) {
    if (!seen.has(id)) {
      seen.add(id)
      out.push(id)
    }
  }
  return out
}

function getDistanceWithinSelectedLoops(variableId, selectedLoops) {
  const adj = new Map()
  const addEdge = (a, b) => {
    if (!adj.has(a)) adj.set(a, new Set())
    if (!adj.has(b)) adj.set(b, new Set())
    adj.get(a).add(b)
    adj.get(b).add(a)
  }
  for (const loop of selectedLoops) {
    for (const l of loop.links) {
      addEdge(l.source, l.target)
    }
  }
  const dist = new Map()
  const queue = [variableId]
  dist.set(variableId, 0)
  let qi = 0
  while (qi < queue.length) {
    const u = queue[qi++]
    const d = dist.get(u)
    for (const v of adj.get(u) || []) {
      if (!dist.has(v)) {
        dist.set(v, d + 1)
        queue.push(v)
      }
    }
  }
  return dist
}

function getOrderedPathLabelsForLoop(loop) {
  if (Array.isArray(loop.path) && loop.path.length) return loop.path
  const links = loop.links
  if (!links.length) return []
  const labels = [factorLabelById[links[0].source] || links[0].source]
  for (const l of links) {
    labels.push(factorLabelById[l.target] || l.target)
  }
  return labels
}

function searchHaystackIncludes(haystack, qLower) {
  return String(haystack ?? '')
    .toLowerCase()
    .includes(qLower)
}

/** Match loop metadata and path labels for search (qLower = trimmed lowercase query). */
function loopMatchesSearchQuery(loop, qLower) {
  if (!qLower) return false
  if (searchHaystackIncludes(loop.title, qLower) || searchHaystackIncludes(loop.summary, qLower)) return true
  if (
    loop.sourceGroup &&
    (searchHaystackIncludes(loop.sourceGroup, qLower) ||
      searchHaystackIncludes(SOURCE_GROUP_LABEL[loop.sourceGroup], qLower))
  ) {
    return true
  }
  if (searchHaystackIncludes(loop.sourceType, qLower)) return true
  return getOrderedPathLabelsForLoop(loop).some((lab) => searchHaystackIncludes(lab, qLower))
}

function nodeOpacityVariableMode(distMap, id, selectedNodeId) {
  if (!distMap) return 1
  if (id === selectedNodeId) return 1
  if (!distMap.has(id)) return DIM
  const d = distMap.get(id)
  if (d === 1) return 1
  if (d === 2) return 0.5
  if (d === 3) return 0.3
  return 0.15
}

function linkVisualVariableMode(L, ctx, selectedNodeId, isMonochromeMode) {
  const { dist, loopsWithVar } = ctx
  const loopTitleSet = new Set(loopsWithVar.map((lp) => lp.title))
  const relevant = (L.loopTitles || []).some((t) => loopTitleSet.has(t))
  if (!relevant) {
    return {
      opacity: DIM,
      strokeW: L.strokeWidth * 0.35,
      stroke: getLinkColor(L.sign, 'varOff', isMonochromeMode),
      hi: false,
      selectedLink: false,
      markerSel: false,
    }
  }

  const incident = L.source === selectedNodeId || L.target === selectedNodeId
  if (incident) {
    return {
      opacity: 1,
      strokeW: L.strokeWidth * 2.15,
      stroke: getLinkColor(L.sign, 'incident', isMonochromeMode),
      hi: true,
      selectedLink: false,
      markerSel: false,
    }
  }

  const ds = dist.get(L.source)
  const dt = dist.get(L.target)
  if (ds === undefined || dt === undefined) {
    return {
      opacity: DIM,
      strokeW: L.strokeWidth * 0.35,
      stroke: getLinkColor(L.sign, 'varOff', isMonochromeMode),
      hi: false,
      selectedLink: false,
      markerSel: false,
    }
  }

  const mx = Math.max(ds, dt)
  let op = 0.15
  if (mx <= 2) op = 0.5
  else if (mx === 3) op = 0.3

  return {
    opacity: op,
    strokeW: L.strokeWidth * (mx <= 2 ? 1.15 : 1),
    stroke: getLinkColor(L.sign, mx <= 2 ? 'hopNear' : 'hopFar', isMonochromeMode),
    hi: false,
    selectedLink: false,
    markerSel: false,
  }
}

/** Link mode: uniform highlight for every arc in the relevant loop(s); clicked arc slightly thicker. */
function linkVisualLinkMode(L, selectedLink, loopsWithLink, isMonochromeMode) {
  if (!selectedLink || !loopsWithLink?.length) {
    return {
      opacity: 1,
      strokeW: L.strokeWidth,
      stroke: getLinkColor(L.sign, 'linkDefault', isMonochromeMode),
      hi: false,
      selectedLink: false,
      markerSel: false,
    }
  }

  const edgeSet = collectDirectedEdgesFromLoops(loopsWithLink)
  const ek = directedEdgeKey(L.source, L.target)
  if (!edgeSet.has(ek)) {
    return {
      opacity: DIM,
      strokeW: L.strokeWidth * 0.35,
      stroke: getLinkColor(L.sign, 'linkDim', isMonochromeMode),
      hi: false,
      selectedLink: false,
      markerSel: false,
    }
  }

  const clicked =
    L.source === selectedLink.source && L.target === selectedLink.target
  return {
    opacity: 1,
    strokeW: L.strokeWidth * (clicked ? 2.15 : 1.42),
    stroke: clicked
      ? getLinkColor(L.sign, 'linkSel', isMonochromeMode)
      : getLinkColor(L.sign, L.sign >= 0 ? 'linkHiPos' : 'linkHiNeg', isMonochromeMode),
    hi: !clicked,
    selectedLink: clicked,
    markerSel: clicked,
  }
}

/** Loop registry inspection: highlight arcs in the chosen loop; dim the rest (no layout change). */
function linkVisualLoopRegistryHighlight(L, edgeKeySet, isMonochromeMode) {
  const ek = directedEdgeKey(L.source, L.target)
  if (edgeKeySet.has(ek)) {
    return {
      opacity: 1,
      strokeW: L.strokeWidth * 2,
      stroke: getLinkColor(L.sign, 'loopOn', isMonochromeMode),
      hi: true,
      selectedLink: false,
      markerSel: false,
    }
  }
  return {
    opacity: DIM,
    strokeW: L.strokeWidth * 0.35,
    stroke: getLinkColor(L.sign, 'loopOff', isMonochromeMode),
    hi: false,
    selectedLink: false,
    markerSel: false,
  }
}

function distanceTierClass(distMap, id, selectedNodeId) {
  if (!distMap || id === selectedNodeId) return ''
  if (!distMap.has(id)) return ' variable-node--unrelated'
  const d = distMap.get(id)
  if (d === 1) return ' variable-node--d1'
  if (d === 2) return ' variable-node--d2'
  if (d === 3) return ' variable-node--d3'
  return ' variable-node--dfar'
}

/** Full loop metadata + path + directed links + back/clear control (registry or related-loop focus). */
function LoopFocusInspect({ inspection, backLabel, onBack }) {
  if (!inspection) return null
  return (
    <section className="inspect-section inspect-section--loop-focus">
      <p className="inspect-kicker">
        {inspection.context === 'registry' ? 'Selected loop' : 'Loop focus'}
      </p>
      {inspection.contextSummary ? (
        <p className="inspect-context-banner">{inspection.contextSummary}</p>
      ) : null}
      <h2 className="inspect-title">{inspection.title}</h2>
      <p className="inspect-loop-pick">
        <span className="inspect-loop-id">{inspection.id}</span>
      </p>
      <dl className="inspect-loop-meta inspect-loop-meta--stack">
        <div>
          <dt>Type</dt>
          <dd>{inspection.type === 'R' ? 'Reinforcing (R)' : 'Balancing (B)'}</dd>
        </div>
        <div>
          <dt>Evidence source</dt>
          <dd>{inspection.sourceType}</dd>
        </div>
        {inspection.sourceGroup ? (
          <div>
            <dt>Source group</dt>
            <dd>{SOURCE_GROUP_LABEL[inspection.sourceGroup] ?? inspection.sourceGroup}</dd>
          </div>
        ) : null}
        <div>
          <dt>Urgency</dt>
          <dd>{inspection.urgency} / 5</dd>
        </div>
        <div>
          <dt>Confidence</dt>
          <dd>{inspection.confidence}</dd>
        </div>
      </dl>
      <p className="inspect-loop-summary">{inspection.summary}</p>
      <div className="inspect-loop-nested">
        <h3 className="inspect-h">Ordered path</h3>
        <ol className="inspect-loop-path">
          {inspection.pathLabels.map((lab, i) => (
            <li key={`${inspection.id}-path-${i}-${lab}`}>{lab}</li>
          ))}
        </ol>
      </div>
      <div className="inspect-loop-nested">
        <h3 className="inspect-h">Directed links</h3>
        <ul className="inspect-loop-link-list">
          {inspection.linkRows.map((row) => (
            <li key={`${inspection.id}-${row.sourceId}->${row.targetId}`}>
              <span className="inspect-loop-link-pair">
                {row.sourceLabel} → {row.targetLabel}
              </span>
              <span className={`edge-sign edge-sign--${row.sign >= 0 ? 'pos' : 'neg'}`}>
                {row.sign >= 0 ? '+' : '−'}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <button type="button" className="btn-clear-loop" onClick={onBack}>
        {backLabel}
      </button>
    </section>
  )
}

export default function App() {
  const [selectedNodeId, setSelectedNodeId] = useState(null)
  const [selectedLink, setSelectedLink] = useState(null)
  const [selectedLoopId, setSelectedLoopId] = useState(null)
  const [simIntrinsic, setSimIntrinsic] = useState(() => initializeSimulationState(ALL_FACTORS))
  const [simLinkOverrides, setSimLinkOverrides] = useState(() => new Map())
  const [snapshotOverride, setSnapshotOverride] = useState(null)
  /** When set, single-loop link mode has finished transitioning into the loop layout. */
  const [settledLinkSnapshot, setSettledLinkSnapshot] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  /** Print / thesis / presentation monochrome palette (presentation-only). */
  const [isMonochromeMode, setIsMonochromeMode] = useState(false)
  /** Variable label density for screenshots / publications (presentation-only). */
  const [labelVisibilityMode, setLabelVisibilityMode] = useState(
    /** @type {'key' | 'all' | 'off'} */ ('key'),
  )
  /** Zoomed-out domain abstraction vs full variable atlas (presentation-only). */
  const [viewMode, setViewMode] = useState(/** @type {'variables' | 'domains'} */ ('variables'))
  const [selectedDomainName, setSelectedDomainName] = useState(null)
  /** @type {{ key: string, sourceDomain: string, targetDomain: string } | null} */
  const [selectedDomainLink, setSelectedDomainLink] = useState(null)
  /** Single expanded parent for Layer 3 indicators (double-click). */
  const [expandedSubVariableParentId, setExpandedSubVariableParentId] = useState(null)
  const [highlightedSubVariableId, setHighlightedSubVariableId] = useState(null)
  /** Selected Layer 3 micro-variable (pilot); Layer 2 selection stays on parent when set. */
  const [selectedLayer3Id, setSelectedLayer3Id] = useState(null)

  const transitionRafRef = useRef(null)
  const lastRenderedSnapshotRef = useRef(cloneStaticSnapshot())

  const graph = useMemo(() => {
    const g = buildGraphFromLoops(null)
    /**
     * Presentation-only stroke compression: keep the recurrence-based hierarchy but flatten the
     * default-view range into a fainter relational field. Selected/active branches multiply this
     * value (×2.0–2.15) elsewhere, restoring narrative weight (~2.0–3.0px) for the active layer.
     * weak (rec≈0.25) → ~0.40px, strong (rec≈1.0) → ~1.40px.
     */
    for (const L of g.links) {
      const rec = L.recurrenceWeight ?? 0.25
      L.strokeWidth = 0.07 + 1.33 * rec
    }
    return g
  }, [])

  const domainAggregateLinks = useMemo(
    () => buildDomainFieldEdges(graph.links, factorDomainById, DOMAIN_DATA_NAMES, CAUSAL_LOOPS),
    [graph.links],
  )
  /** Paint faint systemic ties first; stronger edges on top (continuous field read). */
  const domainFieldPaintOrder = useMemo(
    () => [...domainAggregateLinks].sort((a, b) => a.normWeight - b.normWeight),
    [domainAggregateLinks],
  )

  const searchDerived = useMemo(() => {
    const raw = searchQuery.trim()
    if (!raw) {
      return {
        direct: { variables: [], loops: [] },
        related: { variables: [], loops: [] },
        subVariableHits: [],
        glowVariableIds: new Set(),
        registryLoopIds: new Set(),
      }
    }
    const q = raw.toLowerCase()

    // Hand-tuned search expansions to avoid overly generic “related” floods.
    const PROFILE = (() => {
      if (q.includes('porosity')) {
        return {
          directTerms: ['porosity', 'permeability', 'openness'],
          related: [
            { term: 'pedestrian continuity', reason: 'related: pedestrian continuity' },
            { term: 'cross-block permeability', reason: 'related: cross-block permeability' },
            { term: 'micro-accessibility', reason: 'related: micro-accessibility' },
            { term: 'visual permeability', reason: 'related: visual permeability' },
            { term: 'perceived openness', reason: 'related: social openness' },
            { term: 'wind corridor continuity', reason: 'related: climate flow' },
            { term: 'stormwater permeability', reason: 'related: stormwater flow' },
            { term: 'walking comfort', reason: 'related: walkability' },
            { term: 'public space demand', reason: 'related: public space' },
            { term: 'mixed-use intensity', reason: 'related: fine-grain permeability' },
          ],
        }
      }
      if (q.includes('walking') || q.includes('walk') || q.includes('pedestrian')) {
        return {
          directTerms: ['walking', 'pedestrian', q],
          related: [
            { term: 'walking distance', reason: 'related: walking distance' },
            { term: 'walking comfort', reason: 'related: walking comfort' },
            { term: 'pedestrian continuity', reason: 'related: pedestrian continuity' },
            { term: 'micro-accessibility', reason: 'related: micro-accessibility' },
            { term: 'wayfinding', reason: 'related: wayfinding' },
          ],
        }
      }
      if (q.includes('waterfront')) {
        return {
          directTerms: ['waterfront', q],
          related: [
            { term: 'waterfront proximity', reason: 'related: proximity' },
            { term: 'waterfront amenity', reason: 'related: amenity' },
            { term: 'flood risk', reason: 'related: flood risk' },
            { term: 'climate exposure', reason: 'related: climate exposure' },
          ],
        }
      }
      return { directTerms: [q], related: [] }
    })()

    const directTerms = [...new Set(PROFILE.directTerms.filter(Boolean).map((t) => t.toLowerCase()))]
    const relatedTerms = PROFILE.related

    const domainDirect = DOMAIN_ORDER.map(([, name]) => name).filter((d) =>
      searchHaystackIncludes(d, q) || searchHaystackIncludes(DOMAIN_UPPER[d] || '', q),
    )

    const directVarRows = []
    const relatedVarRows = []
    for (const f of ALL_FACTORS) {
      const labelLower = String(f.label || '').toLowerCase()
      const domainLower = String(f.domain || '').toLowerCase()
      const idLower = String(f.id || '').toLowerCase()
      const domainUpper = (DOMAIN_UPPER[f.domain] || '').toLowerCase()

      const exactTerm = directTerms.find((t) => t && labelLower.includes(t))
      if (exactTerm) {
        directVarRows.push({
          factor: f,
          reason: `exact: ${exactTerm}`,
        })
        continue
      }
      if (domainDirect.includes(f.domain)) {
        directVarRows.push({
          factor: f,
          reason: `exact: domain ${DOMAIN_UPPER[f.domain] || f.domain}`,
        })
        continue
      }
      if (labelLower.includes(q) || domainLower.includes(q) || idLower.includes(q) || domainUpper.includes(q)) {
        directVarRows.push({ factor: f, reason: `exact: ${raw}` })
        continue
      }

      const rel = relatedTerms.find((r) => r.term && labelLower.includes(r.term))
      if (rel) {
        relatedVarRows.push({ factor: f, reason: rel.reason })
      }
    }

    const subVariableHits = []
    for (const f of ALL_FACTORS) {
      const subs = f.subVariables
      if (!subs?.length) continue
      for (const sub of subs) {
        const lab = String(sub.label || '').toLowerCase()
        const desc = String(sub.description || '').toLowerCase()
        const sid = String(sub.id || '').toLowerCase()
        const mType = String(sub.metricType || '').toLowerCase()
        const evMatch = (sub.evidence || []).some((ev) => {
          const en = String(ev?.note || '').toLowerCase()
          const es = String(ev?.sourceHint || '').toLowerCase()
          const et = String(ev?.type || '').toLowerCase()
          return en.includes(q) || es.includes(q) || et.includes(q)
        })
        const src = String(sub.sourceHint || '').toLowerCase()
        if (
          lab.includes(q) ||
          desc.includes(q) ||
          sid.includes(q) ||
          mType.includes(q) ||
          src.includes(q) ||
          evMatch
        ) {
          subVariableHits.push({
            factor: f,
            sub,
            reason: `indicator: ${sub.label}`,
          })
        }
      }
    }
    subVariableHits.sort((a, b) => a.sub.label.localeCompare(b.sub.label))

    const loopDirectRows = []
    const loopRelatedRows = []
    for (const lp of CAUSAL_LOOPS) {
      const titleLower = String(lp.title || '').toLowerCase()
      const summaryLower = String(lp.summary || '').toLowerCase()
      const pathLower = getOrderedPathLabelsForLoop(lp)
        .join(' ')
        .toLowerCase()
      const sgLower = String(lp.sourceGroup || '').toLowerCase()
      const sgLabelLower = String(lp.sourceGroup ? SOURCE_GROUP_LABEL[lp.sourceGroup] : '').toLowerCase()
      const stLower = String(lp.sourceType || '').toLowerCase()

      const findDirectTerm = () =>
        directTerms.find((t) => t && (titleLower.includes(t) || summaryLower.includes(t) || pathLower.includes(t)))

      const dt = findDirectTerm()
      if (dt) {
        const why = titleLower.includes(dt)
          ? `exact: ${dt} in title`
          : summaryLower.includes(dt)
            ? `summary: ${dt}`
            : `path: ${dt}`
        loopDirectRows.push({ loop: lp, reason: why })
        continue
      }
      if (q && (sgLower.includes(q) || sgLabelLower.includes(q))) {
        loopDirectRows.push({ loop: lp, reason: 'exact: sourceGroup' })
        continue
      }
      if (q && stLower.includes(q)) {
        loopDirectRows.push({ loop: lp, reason: 'exact: sourceType' })
        continue
      }

      const rel = relatedTerms.find(
        (r) =>
          r.term &&
          (titleLower.includes(r.term) || summaryLower.includes(r.term) || pathLower.includes(r.term)),
      )
      if (rel) {
        loopRelatedRows.push({ loop: lp, reason: rel.reason })
      }
    }

    const byLabel = (a, b) => a.factor.label.localeCompare(b.factor.label)
    directVarRows.sort(byLabel)
    relatedVarRows.sort(byLabel)
    loopDirectRows.sort((a, b) => a.loop.title.localeCompare(b.loop.title))
    loopRelatedRows.sort((a, b) => a.loop.title.localeCompare(b.loop.title))

    const cap = (arr, n) => (arr.length > n ? arr.slice(0, n) : arr)
    const direct = {
      variables: cap(directVarRows, 18),
      loops: cap(loopDirectRows, 12),
    }
    const related = {
      variables: cap(relatedVarRows, 18),
      loops: cap(loopRelatedRows, 12),
    }

    const glowVariableIds = new Set(
      [...direct.variables, ...related.variables].map((r) => r.factor.id),
    )
    const cappedSubHits = cap(subVariableHits, 18)
    for (const h of cappedSubHits) glowVariableIds.add(h.factor.id)

    const registryLoopIds = new Set(
      [...direct.loops, ...related.loops].map((r) => r.loop.id),
    )

    return { direct, related, subVariableHits: cappedSubHits, glowVariableIds, registryLoopIds }
  }, [searchQuery, graph.links])

  const linkDefaultOpacityByEdge = useMemo(() => buildLinkDefaultOpacityMap(graph.links), [graph.links])

  const [viewTransform, setViewTransform] = useState({ k: 1, tx: 0, ty: 0 })
  const [hoveredNodeId, setHoveredNodeId] = useState(null)
  const svgRef = useRef(null)
  const panPointerRef = useRef(null)
  const panPanMovedRef = useRef(false)

  /** Registry-derived recurrence weight per directed arc (same as graph rendering). */
  const recurrenceByDirectedEdge = useMemo(() => {
    const m = new Map()
    for (const L of graph.links) {
      m.set(directedEdgeKey(L.source, L.target), L.recurrenceWeight ?? 0.25)
    }
    return m
  }, [graph.links])

  const propagationEdges = useMemo(
    () => graph.links.map((L) => ({ source: L.source, target: L.target, sign: L.sign })),
    [graph.links],
  )

  const simulationTotals = useMemo(() => {
    const getW = (s, t) => {
      const rw = recurrenceByDirectedEdge.get(directedEdgeKey(s, t)) ?? 0.25
      return getFinalPropagationWeight(rw, s, t, simLinkOverrides)
    }
    const propagated = propagateChanges(simIntrinsic, propagationEdges, getW, 3, 0.5)
    const totals = new Map()
    for (const f of ALL_FACTORS) {
      totals.set(f.id, (simIntrinsic.get(f.id) || 0) + (propagated[f.id] || 0))
    }
    return { propagated, totals }
  }, [simIntrinsic, simLinkOverrides, recurrenceByDirectedEdge, propagationEdges])

  const freqById = useMemo(
    () => new Map(graph.nodes.map((n) => [n.id, n.frequency])),
    [graph],
  )
  const maxFreq = useMemo(
    () => Math.max(1, ...graph.nodes.map((n) => n.frequency)),
    [graph],
  )

  const variableRadii = useMemo(() => {
    const m = new Map()
    for (const f of ALL_FACTORS) {
      const fr = freqById.get(f.id) || 0
      if (fr === 0) m.set(f.id, 6.5)
      else m.set(f.id, 6.5 + 8.5 * (fr / maxFreq))
    }
    return m
  }, [freqById, maxFreq])

  const nodeImportanceMap = useMemo(() => {
    const m = new Map()
    for (const f of ALL_FACTORS) {
      const fr = freqById.get(f.id) || 0
      let rwSum = 0
      let deg = 0
      for (const L of graph.links) {
        if (L.source === f.id || L.target === f.id) {
          deg++
          rwSum += L.recurrenceWeight ?? 0.25
        }
      }
      m.set(f.id, fr * 100 + rwSum * 45 + deg * 12)
    }
    return m
  }, [graph.links, freqById])

  /** Default-map variable opacity by importance rank (frequency-weighted). */
  const variableImportanceOpacity = useMemo(() => {
    const sorted = [...nodeImportanceMap.entries()].sort((a, b) => b[1] - a[1])
    const n = sorted.length || 1
    const m = new Map()
    sorted.forEach(([id], rank) => {
      const p = rank / n
      let op = 0.12
      if (p < 0.3) op = 1
      else if (p < 0.6) op = 0.45
      else if (p < 0.85) op = 0.25
      else op = 0.12
      m.set(id, op)
    })
    return m
  }, [nodeImportanceMap])

  const labelModeKeyIdSet = useMemo(() => {
    const sorted = [...nodeImportanceMap.entries()].sort((a, b) => b[1] - a[1])
    const n = sorted.length || 1
    const take = Math.max(1, Math.ceil(n * LABEL_MODE_KEY_TOP_FRAC))
    return new Set(sorted.slice(0, take).map(([id]) => id))
  }, [nodeImportanceMap])

  const loopsWithLink = useMemo(
    () => (selectedLink ? getLoopsContainingLink(selectedLink.source, selectedLink.target) : null),
    [selectedLink],
  )

  const selectedLoopHighlight = useMemo(() => {
    if (!selectedLoopId) return null
    const loop = CAUSAL_LOOPS.find((l) => l.id === selectedLoopId)
    if (!loop) return null
    const nodes = new Set()
    const edges = new Set()
    for (const link of loop.links) {
      nodes.add(link.source)
      nodes.add(link.target)
      edges.add(directedEdgeKey(link.source, link.target))
    }
    return { loop, nodes, edges }
  }, [selectedLoopId])

  const atlasLayoutKey = useMemo(() => allFactorsLayoutKey(), [ALL_FACTORS])

  const idleSnapshot = useMemo(() => {
    if (selectedLink && loopsWithLink?.length === 1 && settledLinkSnapshot) {
      return settledLinkSnapshot
    }
    return cloneStaticSnapshot()
  }, [selectedLink, loopsWithLink, settledLinkSnapshot, atlasLayoutKey])

  const displaySnapshot = snapshotOverride ?? idleSnapshot

  const centerVariableInView = useCallback(
    (id) => {
      const p = displaySnapshot.variables.get(id) ?? CENTER
      setViewTransform((prev) => ({
        k: prev.k,
        tx: WIDTH / 2 - prev.k * p.x,
        ty: HEIGHT / 2 - prev.k * p.y,
      }))
    },
    [displaySnapshot.variables],
  )

  const fitLoopInView = useCallback(
    (loopId) => {
      const loop = CAUSAL_LOOPS.find((l) => l.id === loopId)
      if (!loop) return
      const ids = collectNodesFromLoops([loop])
      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      for (const vid of ids) {
        const pos = displaySnapshot.variables.get(vid)
        if (!pos) continue
        minX = Math.min(minX, pos.x)
        minY = Math.min(minY, pos.y)
        maxX = Math.max(maxX, pos.x)
        maxY = Math.max(maxY, pos.y)
      }
      if (!Number.isFinite(minX)) return
      const pad = 52
      const bw = Math.max(88, maxX - minX)
      const bh = Math.max(72, maxY - minY)
      const kFit = clampViewK(0.92 * Math.min((WIDTH - 2 * pad) / bw, (HEIGHT - 2 * pad) / bh))
      const cx = (minX + maxX) / 2
      const cy = (minY + maxY) / 2
      setViewTransform({
        k: kFit,
        tx: WIDTH / 2 - kFit * cx,
        ty: HEIGHT / 2 - kFit * cy,
      })
    },
    [displaySnapshot.variables],
  )

  const cancelLayoutTransition = useCallback(() => {
    if (transitionRafRef.current != null) {
      cancelAnimationFrame(transitionRafRef.current)
      transitionRafRef.current = null
    }
  }, [])

  const runLayoutTransition = useCallback(
    (from, to, onComplete) => {
      cancelLayoutTransition()
      setSnapshotOverride(from)
      const start = performance.now()
      const tick = (now) => {
        const u = Math.min(1, (now - start) / LINK_LAYOUT_DURATION_MS)
        const t = easeInOutCubic(u)
        setSnapshotOverride(lerpSnapshot(from, to, t))
        if (u < 1) {
          transitionRafRef.current = requestAnimationFrame(tick)
        } else {
          transitionRafRef.current = null
          setSnapshotOverride(null)
          onComplete?.()
        }
      }
      transitionRafRef.current = requestAnimationFrame(tick)
    },
    [cancelLayoutTransition],
  )

  useEffect(() => () => cancelLayoutTransition(), [cancelLayoutTransition])

  useEffect(() => {
    if (!selectedLink || loopsWithLink?.length !== 1) return
    setSettledLinkSnapshot(null)
    const to = mergeAtlasAndLoop(buildDomainAwareLoopLayout(loopsWithLink[0]))
    const from = lastRenderedSnapshotRef.current
    runLayoutTransition(from, to, () => setSettledLinkSnapshot(to))
    return () => cancelLayoutTransition()
  }, [selectedLink?.source, selectedLink?.target, loopsWithLink?.length, runLayoutTransition, cancelLayoutTransition])

  useEffect(() => {
    if (selectedLink && loopsWithLink && loopsWithLink.length !== 1) {
      setSettledLinkSnapshot(null)
    }
  }, [selectedLink, loopsWithLink])

  useLayoutEffect(() => {
    lastRenderedSnapshotRef.current = displaySnapshot
  })

  const linkHighlightNodes = useMemo(
    () => (loopsWithLink?.length ? collectNodesFromLoops(loopsWithLink) : null),
    [loopsWithLink],
  )

  const presentationFocusDirectedEdges = useMemo(() => {
    if (selectedLoopHighlight) return selectedLoopHighlight.edges
    if (selectedLink && loopsWithLink?.length)
      return collectDirectedEdgesFromLoops(loopsWithLink)
    return null
  }, [selectedLoopHighlight, selectedLink, loopsWithLink])

  const presentationFocusCoreNodes = useMemo(() => {
    if (selectedLoopHighlight) return selectedLoopHighlight.nodes
    if (loopsWithLink?.length) return collectNodesFromLoops(loopsWithLink)
    return null
  }, [selectedLoopHighlight, loopsWithLink])

  const presentationNeighborRing = useMemo(() => {
    if (!presentationFocusCoreNodes) return null
    const ring = new Set()
    for (const L of graph.links) {
      const s = presentationFocusCoreNodes.has(L.source)
      const t = presentationFocusCoreNodes.has(L.target)
      if (s && !t) ring.add(L.target)
      if (!s && t) ring.add(L.source)
    }
    return ring
  }, [presentationFocusCoreNodes, graph.links])

  const monoPresentationFocus =
    isMonochromeMode &&
    Boolean(
      presentationFocusDirectedEdges &&
        presentationFocusCoreNodes &&
        presentationFocusCoreNodes.size > 0,
    )

  const selectionNeighborIds = useMemo(() => {
    if (!selectedNodeId || selectedLink || selectedLoopId) return null
    return buildNeighborSet(graph.links, selectedNodeId)
  }, [selectedNodeId, selectedLink, selectedLoopId, graph.links])

  const selectionGraph = useMemo(() => {
    if (!selectedNodeId || selectedLink) return null
    const loopsWithVar = getLoopsContainingVariable(selectedNodeId)
    const dist = getDistanceWithinSelectedLoops(selectedNodeId, loopsWithVar)
    return { loopsWithVar, dist }
  }, [selectedNodeId, selectedLink])

  const loopInspection = useMemo(() => {
    if (!selectedLoopId) return null
    const loop = CAUSAL_LOOPS.find((l) => l.id === selectedLoopId)
    if (!loop) return null
    const pathLabels = getOrderedPathLabelsForLoop(loop)
    const linkRows = loop.links.map((l) => ({
      sourceId: l.source,
      targetId: l.target,
      sourceLabel: factorLabelById[l.source] || l.source,
      targetLabel: factorLabelById[l.target] || l.target,
      sign: l.sign,
    }))
    const context = selectedLink ? 'link' : selectedNodeId ? 'node' : 'registry'
    const contextSummary =
      context === 'node'
        ? `This loop was selected from variable “${factorLabelById[selectedNodeId] || selectedNodeId}”.`
        : context === 'link'
          ? `This loop was selected from the arc “${factorLabelById[selectedLink.source] || selectedLink.source} → ${factorLabelById[selectedLink.target] || selectedLink.target}”.`
          : null
    return {
      id: loop.id,
      title: loop.title,
      type: loop.type,
      sourceType: loop.sourceType,
      sourceGroup: loop.sourceGroup,
      urgency: loop.urgency,
      confidence: loop.confidence,
      summary: loop.summary,
      pathLabels,
      linkRows,
      context,
      contextSummary,
    }
  }, [selectedLoopId, selectedNodeId, selectedLink])

  const nodeInspection = useMemo(() => {
    if (!selectedNodeId || selectedLink) return null
    const f = ALL_FACTORS.find((x) => x.id === selectedNodeId)
    if (!f) return null
    const loopsWithVar = getLoopsContainingVariable(selectedNodeId)
    const loopsDetail = loopsWithVar.map((loop) => ({
      id: loop.id,
      title: loop.title,
      type: loop.type,
      sourceType: loop.sourceType,
      sourceGroup: loop.sourceGroup,
      urgency: loop.urgency,
      confidence: loop.confidence,
      summary: loop.summary,
      pathLabels: getOrderedPathLabelsForLoop(loop),
    }))
    const neighborIds = new Set()
    for (const L of graph.links) {
      if (L.source === selectedNodeId) neighborIds.add(L.target)
      if (L.target === selectedNodeId) neighborIds.add(L.source)
    }
    const connectedVariables = [...neighborIds]
      .map((id) => factorLabelById[id] || id)
      .sort((a, b) => a.localeCompare(b))
    const simTotal = simulationTotals.totals.get(selectedNodeId) || 0
    const simIntrinsicOnly = simIntrinsic.get(selectedNodeId) || 0
    const subVariables = f.subVariables ?? []
    return {
      mode: 'node',
      label: f.label,
      domainUpper: DOMAIN_UPPER[f.domain] || f.domain.toUpperCase(),
      connectedVariables,
      loopsDetail,
      simTotal,
      simIntrinsicOnly,
      subVariables,
      hasSubVariables: subVariables.length > 0,
    }
  }, [selectedNodeId, selectedLink, graph.links, simulationTotals, simIntrinsic])

  const linkInspection = useMemo(() => {
    if (!selectedLink) return null
    const loops = getLoopsContainingLink(selectedLink.source, selectedLink.target)
    const loopsDetail = loops.map((loop) => ({
      id: loop.id,
      title: loop.title,
      type: loop.type,
      sourceType: loop.sourceType,
      sourceGroup: loop.sourceGroup,
      urgency: loop.urgency,
      confidence: loop.confidence,
      summary: loop.summary,
      pathLabels: getOrderedPathLabelsForLoop(loop),
    }))
    const srcLabel = factorLabelById[selectedLink.source] || selectedLink.source
    const tgtLabel = factorLabelById[selectedLink.target] || selectedLink.target
    const graphL = graph.links.find(
      (L) => L.source === selectedLink.source && L.target === selectedLink.target,
    )
    const modelAvg = graphL?.count ? graphL.strengthSum / graphL.count : 1
    const recurrenceWeight = graphL?.recurrenceWeight ?? 0.25
    const manualMultiplier = getManualMultiplier(
      selectedLink.source,
      selectedLink.target,
      simLinkOverrides,
    )
    const finalWeight = recurrenceWeight * manualMultiplier
    const sign = graphL?.sign ?? 1
    const supportingMicroLinks = getMicroLinksForLayer2Edge(selectedLink.source, selectedLink.target)
    return {
      mode: 'link',
      sourceId: selectedLink.source,
      targetId: selectedLink.target,
      sourceLabel: srcLabel,
      targetLabel: tgtLabel,
      loopsDetail,
      sign,
      modelAvgStrength: modelAvg,
      recurrenceWeight,
      manualMultiplier,
      finalWeight,
      loopRecurrenceCount: graphL?.loopRecurrenceCount ?? null,
      supportingMicroLinks,
    }
  }, [selectedLink, graph.links, simLinkOverrides])

  /** Top propagation footprint elsewhere on the graph while a variable is selected (V2 panel). */
  const nodeTopPropagationRows = useMemo(() => {
    if (!selectedNodeId || selectedLink) return []
    const { totals } = simulationTotals
    return ALL_FACTORS.map((f) => ({ id: f.id, label: f.label, total: totals.get(f.id) || 0 }))
      .filter((r) => r.id !== selectedNodeId && Math.abs(r.total) > 1e-8)
      .sort((a, b) => Math.abs(b.total) - Math.abs(a.total))
      .slice(0, 12)
  }, [simulationTotals, selectedNodeId, selectedLink])

  /** Side panel: aggregated domain→domain edge (domain view only). */
  const domainLinkPanel = useMemo(() => {
    if (viewMode !== 'domains' || !selectedDomainLink) return null
    const agg = domainAggregateLinks.find((a) => a.key === selectedDomainLink.key)
    if (!agg) return null
    return {
      agg,
      topSupporting: agg.supporting.slice(0, 10),
      loopScores: scoreLoopsBySupportingEdges(agg.supporting, 12),
    }
  }, [viewMode, selectedDomainLink, domainAggregateLinks])

  /** Side panel: single domain summary (domain view only). */
  const domainNodePanel = useMemo(() => {
    if (viewMode !== 'domains' || !selectedDomainName || selectedDomainLink) return null
    const dom = selectedDomainName
    const upper = DOMAIN_UPPER[dom] || dom.toUpperCase()
    const varsInDomain = ALL_FACTORS.filter((f) => f.domain === dom)
      .sort((a, b) => (nodeImportanceMap.get(b.id) || 0) - (nodeImportanceMap.get(a.id) || 0))
      .slice(0, 14)
    const intraStats = intraDomainLayer2Stats(graph.links, factorDomainById, dom)
    const neighborEdges = domainAggregateLinks
      .filter((e) => e.domainA === dom || e.domainB === dom)
      .sort((a, b) => b.normWeight - a.normWeight)
    const relatedDomains = DOMAIN_DATA_NAMES.filter((d) => d !== dom).sort((a, b) =>
      (DOMAIN_UPPER[a] || a).localeCompare(DOMAIN_UPPER[b] || b),
    )
    return {
      upper,
      dom,
      varsInDomain,
      intraStats,
      neighborEdges,
      relatedDomains,
    }
  }, [
    viewMode,
    selectedDomainName,
    selectedDomainLink,
    domainAggregateLinks,
    nodeImportanceMap,
    graph.links,
  ])

  const syncLayoutToDefaultAtlas = useCallback(() => {
    cancelLayoutTransition()
    setSnapshotOverride(null)
    setSettledLinkSnapshot(null)
    lastRenderedSnapshotRef.current = cloneStaticSnapshot()
  }, [cancelLayoutTransition])

  const beginExitToAtlasIfLoopLink = useCallback(() => {
    if (!selectedLink) return
    const loops = getLoopsContainingLink(selectedLink.source, selectedLink.target)
    if (loops.length === 1) {
      runLayoutTransition(lastRenderedSnapshotRef.current, cloneStaticSnapshot(), () => {
        setSettledLinkSnapshot(null)
        lastRenderedSnapshotRef.current = cloneStaticSnapshot()
      })
    }
  }, [selectedLink, runLayoutTransition])

  const clearSelection = useCallback(() => {
    if (selectedLink) {
      const loops = getLoopsContainingLink(selectedLink.source, selectedLink.target)
      if (loops.length === 1) {
        beginExitToAtlasIfLoopLink()
      } else {
        syncLayoutToDefaultAtlas()
      }
    } else {
      syncLayoutToDefaultAtlas()
    }
    setSelectedNodeId(null)
    setSelectedLink(null)
    setSelectedLoopId(null)
    setExpandedSubVariableParentId(null)
    setHighlightedSubVariableId(null)
    setSelectedLayer3Id(null)
    setSelectedDomainName(null)
    setSelectedDomainLink(null)
  }, [selectedLink, beginExitToAtlasIfLoopLink, syncLayoutToDefaultAtlas])

  const resetView = useCallback(() => {
    setViewTransform({ k: 1, tx: 0, ty: 0 })
  }, [])

  const zoomAtCenter = useCallback((factor) => {
    const cx = WIDTH / 2
    const cy = HEIGHT / 2
    setViewTransform((prev) => {
      const newK = clampViewK(prev.k * factor)
      const wx = (cx - prev.tx) / prev.k
      const wy = (cy - prev.ty) / prev.k
      return {
        k: newK,
        tx: cx - wx * newK,
        ty: cy - wy * newK,
      }
    })
  }, [])

  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const wheel = (e) => {
      e.preventDefault()
      const p = clientToSvgPoint(el, e.clientX, e.clientY)
      setViewTransform((prev) => {
        const delta = -e.deltaY * 0.0017
        const factor = Math.exp(delta)
        const newK = clampViewK(prev.k * factor)
        const wx = (p.x - prev.tx) / prev.k
        const wy = (p.y - prev.ty) / prev.k
        return {
          k: newK,
          tx: p.x - wx * newK,
          ty: p.y - wy * newK,
        }
      })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  const handlePanPointerDown = useCallback((e) => {
    if (e.button !== 0 || e.target !== e.currentTarget) return
    panPointerRef.current = {
      id: e.pointerId,
      last: clientToSvgPoint(svgRef.current, e.clientX, e.clientY),
    }
    panPanMovedRef.current = false
    e.currentTarget.setPointerCapture(e.pointerId)
  }, [])

  const handlePanPointerMove = useCallback((e) => {
    const st = panPointerRef.current
    if (!st || e.pointerId !== st.id) return
    const p = clientToSvgPoint(svgRef.current, e.clientX, e.clientY)
    const dx = p.x - st.last.x
    const dy = p.y - st.last.y
    if (Math.abs(dx) > 0.35 || Math.abs(dy) > 0.35) panPanMovedRef.current = true
    setViewTransform((v) => ({ ...v, tx: v.tx + dx, ty: v.ty + dy }))
    st.last = p
  }, [])

  const handlePanPointerUp = useCallback((e) => {
    const st = panPointerRef.current
    if (!st || e.pointerId !== st.id) return
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch (_) {}
    panPointerRef.current = null
  }, [])

  const handlePanClick = useCallback(
    (e) => {
      if (e.detail !== 1) return
      if (panPanMovedRef.current) return
      clearSelection()
    },
    [clearSelection],
  )

  const handlePanDoubleClick = useCallback(
    (e) => {
      e.stopPropagation()
      resetView()
    },
    [resetView],
  )

  const selectLoopFromRegistry = useCallback(
    (loopId) => {
      if (selectedLink) {
        const loops = getLoopsContainingLink(selectedLink.source, selectedLink.target)
        if (loops.length === 1) beginExitToAtlasIfLoopLink()
        else syncLayoutToDefaultAtlas()
      }
      setSelectedLink(null)
      setSelectedNodeId(null)
      setSelectedLoopId(loopId)
      setExpandedSubVariableParentId(null)
      setHighlightedSubVariableId(null)
      setSelectedLayer3Id(null)
      setSelectedDomainName(null)
      setSelectedDomainLink(null)
    },
    [selectedLink, beginExitToAtlasIfLoopLink, syncLayoutToDefaultAtlas],
  )

  const selectRelatedLoop = useCallback((loopId) => {
    setSelectedLoopId(loopId)
    setSelectedDomainName(null)
    setSelectedDomainLink(null)
  }, [])

  const clearSearchQuery = useCallback(() => {
    setSearchQuery('')
  }, [])

  const pickVariableFromSearch = useCallback(
    (id) => {
      if (selectedLink) {
        const loops = getLoopsContainingLink(selectedLink.source, selectedLink.target)
        if (loops.length === 1) beginExitToAtlasIfLoopLink()
        else syncLayoutToDefaultAtlas()
      }
      setSelectedNodeId(id)
      setSelectedLink(null)
      setSelectedLoopId(null)
      setExpandedSubVariableParentId(null)
      setHighlightedSubVariableId(null)
      setSelectedLayer3Id(null)
      setSelectedDomainName(null)
      setSelectedDomainLink(null)
      setViewMode('variables')
      centerVariableInView(id)
    },
    [selectedLink, beginExitToAtlasIfLoopLink, syncLayoutToDefaultAtlas, centerVariableInView],
  )

  const pickSubIndicatorFromSearch = useCallback(
    (parentId, subId) => {
      if (selectedLink) {
        const loops = getLoopsContainingLink(selectedLink.source, selectedLink.target)
        if (loops.length === 1) beginExitToAtlasIfLoopLink()
        else syncLayoutToDefaultAtlas()
      }
      setSelectedNodeId(parentId)
      setSelectedLink(null)
      setSelectedLoopId(null)
      setExpandedSubVariableParentId(parentId)
      setHighlightedSubVariableId(subId)
      setSelectedLayer3Id(subId)
      setSelectedDomainName(null)
      setSelectedDomainLink(null)
      setViewMode('variables')
      centerVariableInView(parentId)
    },
    [selectedLink, beginExitToAtlasIfLoopLink, syncLayoutToDefaultAtlas, centerVariableInView],
  )

  const pickLoopFromSearch = useCallback(
    (loopId) => {
      selectLoopFromRegistry(loopId)
      fitLoopInView(loopId)
    },
    [selectLoopFromRegistry, fitLoopInView],
  )

  const resetSimulation = useCallback(() => {
    const next = resetSimulationState(ALL_FACTORS)
    setSimIntrinsic(next.intrinsic)
    setSimLinkOverrides(next.linkOverrides)
  }, [])

  const adjustIntrinsic = useCallback((id, delta) => {
    setSimIntrinsic((prev) => {
      const next = new Map(prev)
      next.set(id, (next.get(id) || 0) + delta)
      return next
    })
  }, [])

  const resetVariableIntrinsic = useCallback((id) => {
    setSimIntrinsic((prev) => {
      const next = new Map(prev)
      next.set(id, 0)
      return next
    })
  }, [])

  const setLinkManualMultiplier = useCallback((source, target, value) => {
    const k = edgeKey(source, target)
    setSimLinkOverrides((prev) => {
      const next = new Map(prev)
      if (Math.abs(value - 1) < 0.001) next.delete(k)
      else next.set(k, value)
      return next
    })
  }, [])

  const getVariablePosition = (id) => displaySnapshot.variables.get(id) ?? CENTER

  const labelLayout = useMemo(() => {
    const kClamp = Math.max(VIEW_MIN_K, Math.min(VIEW_MAX_K, viewTransform.k))
    const inv = 1 / kClamp
    /** Bezier bend factor must mirror the renderer (App.jsx render path) for accurate collision. */
    const loopLinkFocusLocal =
      Boolean(selectedLink && loopsWithLink?.length === 1)
    const transitionActiveLocal = snapshotOverride != null
    const bs = loopLinkFocusLocal ? 1.34 : transitionActiveLocal ? 1.22 : 1

    const getNodeCenter = (id) => displaySnapshot.variables.get(id) ?? CENTER
    /** Match the renderer's swelled core radius so collision math reflects what's drawn. */
    const rCoreOf = (id) => {
      const r = variableRadii.get(id) ?? 7
      const sim = simulationTotals.totals.get(id) || 0
      const mg = Math.min(Math.abs(sim) / 3, 1)
      return r * (1 + 0.11 * mg)
    }
    const getNodeRadius = (id) => rCoreOf(id) * inv
    const getBase = (id) => {
      const p = getNodeCenter(id)
      return { x: p.x, y: p.y + (rCoreOf(id) + 11) * inv }
    }
    const labelDimsCache = new Map()
    const getLabelDims = (id) => {
      let d = labelDimsCache.get(id)
      if (!d) {
        const f = ALL_FACTORS.find((x) => x.id === id)
        const fontPx = monoPresentationFocus && presentationFocusCoreNodes?.has(id) ? 14 : 13
        d = estimateLabelDimsGraph(f?.label || id, inv, fontPx)
        labelDimsCache.set(id, d)
      }
      return d
    }

    /**
     * Build segment list for label-vs-link collision avoidance. Active path edges are weighted
     * heavily so labels strongly prefer to step away from selected/loop paths.
     */
    const segs = []
    const activePathEdges =
      monoPresentationFocus && presentationFocusDirectedEdges
        ? presentationFocusDirectedEdges
        : selectedLoopHighlight
          ? selectedLoopHighlight.edges
          : null
    graph.links.forEach((L, idx) => {
      const p0 = getNodeCenter(L.source)
      const p1 = getNodeCenter(L.target)
      const r0 = (variableRadii.get(L.source) ?? 7) * inv
      const r1 = (variableRadii.get(L.target) ?? 7) * inv
      const dx = p1.x - p0.x
      const dy = p1.y - p0.y
      const len = Math.hypot(dx, dy) || 1
      const ux = dx / len
      const uy = dy / len
      const sx = p0.x + ux * r0
      const sy = p0.y + uy * r0
      const tx = p1.x - ux * r1
      const ty = p1.y - uy * r1
      const mx = (sx + tx) / 2
      const my = (sy + ty) / 2
      const chord = Math.hypot(tx - sx, ty - sy) || 1
      const shortfall = Math.max(0, MIN_LINK_CHORD_PX - chord)
      const extraBend = shortfall * 0.95
      const lane = edgeLane(L.source, L.target, idx)
      const baseB =
        Math.min(78, chord * 0.22 + extraBend * 0.35 + shortfall * 0.12) * bs
      const bend = baseB + lane * 11 * bs + extraBend
      const cpx = mx - uy * bend
      const cpy = my + ux * bend
      const ek = directedEdgeKey(L.source, L.target)
      const isActive = activePathEdges?.has(ek)
      const baseW = (L.recurrenceWeight ?? 0.25) * 0.8 + 0.2
      const weight = isActive ? 5 : baseW
      const N = 4
      let prevX = sx
      let prevY = sy
      for (let i = 1; i <= N; i++) {
        const t = i / N
        const u = 1 - t
        const px = u * u * sx + 2 * u * t * cpx + t * t * tx
        const py = u * u * sy + 2 * u * t * cpy + t * t * ty
        segs.push({ x1: prevX, y1: prevY, x2: px, y2: py, weight })
        prevX = px
        prevY = py
      }
    })

    /**
     * Domain labels are immovable obstacles for variable labels. Approximate each rect from the
     * uppercase domain string + 16px font + 0.18em letter spacing (≈ 11.5 px/char on screen).
     */
    const domainFixedRects = []
    for (const [upper, dataName] of DOMAIN_ORDER) {
      const a =
        viewMode === 'domains'
          ? DOMAIN_FIELD_POSITIONS[dataName]
          : displaySnapshot.domains[dataName]
      if (!a) continue
      const screenW = upper.length * 11.6 + 14
      const screenH = 22
      domainFixedRects.push({
        cx: a.x,
        cy: a.y,
        w: screenW * inv,
        h: screenH * inv,
      })
    }

    /** All visible variable-node circles (graph-space). Used for label-vs-node collision avoidance. */
    const allNodeCircles = []
    for (const f of ALL_FACTORS) {
      const p = displaySnapshot.variables.get(f.id)
      if (!p) continue
      allNodeCircles.push({ cx: p.x, cy: p.y, r: rCoreOf(f.id) * inv })
    }

    const requested = []
    const mustShow = new Set()
    const mode = labelVisibilityMode

    /** Mono screenshot narrative: always label variables on the active loop/link path. */
    if (monoPresentationFocus && presentationFocusCoreNodes) {
      for (const nid of presentationFocusCoreNodes) {
        requested.push(nid)
        mustShow.add(nid)
      }
    }

    /** Priority boosts: selected loop > selected node/link > intrinsic importance. */
    const priority = new Map(nodeImportanceMap)
    const boost = (id, amt) => priority.set(id, (priority.get(id) ?? 0) + amt)
    if (selectedLoopHighlight) for (const id of selectedLoopHighlight.nodes) boost(id, 2000)
    if (selectedLink) {
      boost(selectedLink.source, 1500)
      boost(selectedLink.target, 1500)
    }
    if (selectedNodeId) boost(selectedNodeId, 1200)
    if (hoveredNodeId) boost(hoveredNodeId, 1100)
    if (monoPresentationFocus && presentationFocusCoreNodes)
      for (const id of presentationFocusCoreNodes) boost(id, 2500)

    const callBounds = { minX: 4, maxX: WIDTH - 4, minY: 4, maxY: HEIGHT - 4 }

    if (mode === 'off') {
      if (hoveredNodeId) {
        requested.push(hoveredNodeId)
        mustShow.add(hoveredNodeId)
      }
      return computeLabelPlacementWithCallouts({
        requestedIds: requested,
        importanceMap: priority,
        getBaseCenter: getBase,
        getNodeCenter,
        getNodeRadius,
        getLabelDims,
        salientSegments: segs,
        invScreen: inv,
        bounds: callBounds,
        fixedRects: domainFixedRects,
        nodeCircles: allNodeCircles,
        mustShowIds: mustShow,
        screenshotHide: isMonochromeMode || mode === 'key',
      })
    }

    if (hoveredNodeId) {
      requested.push(hoveredNodeId)
      mustShow.add(hoveredNodeId)
    }

    if (selectedNodeId && !selectedLink && !selectedLoopId) {
      requested.push(selectedNodeId)
      mustShow.add(selectedNodeId)
      if (selectionNeighborIds?.size) {
        const neighbors = [...selectionNeighborIds]
        const neighborPick =
          mode === 'all'
            ? neighbors
            : filterIdsForKeyMode(neighbors, labelModeKeyIdSet, nodeImportanceMap, 4)
        for (const nid of neighborPick) {
          requested.push(nid)
          mustShow.add(nid)
        }
      }
    }

    if (selectedLink && linkHighlightNodes && selectedLink && !monoPresentationFocus) {
      const raw = [...linkHighlightNodes]
      const picked =
        mode === 'all'
          ? raw
          : [
              ...new Set([
                selectedLink.source,
                selectedLink.target,
                ...filterIdsForKeyMode(raw, labelModeKeyIdSet, nodeImportanceMap, 4),
              ]),
            ]
      for (const nid of picked) {
        requested.push(nid)
        mustShow.add(nid)
      }
    }

    if (selectedLoopHighlight && !monoPresentationFocus) {
      const raw = [...selectedLoopHighlight.nodes]
      const picked =
        mode === 'all' ? raw : filterIdsForKeyMode(raw, labelModeKeyIdSet, nodeImportanceMap, 6)
      for (const nid of picked) {
        requested.push(nid)
        mustShow.add(nid)
      }
    }

    const defaultExplore = !selectedNodeId && !selectedLink && !selectedLoopId
    if (defaultExplore) {
      if (mode === 'all') {
        for (const f of ALL_FACTORS) requested.push(f.id)
      } else {
        for (const id of labelModeKeyIdSet) requested.push(id)
      }
    }

    return computeLabelPlacementWithCallouts({
      requestedIds: requested,
      importanceMap: priority,
      getBaseCenter: getBase,
      getNodeCenter,
      getNodeRadius,
      getLabelDims,
      salientSegments: segs,
      invScreen: inv,
      bounds: callBounds,
      fixedRects: domainFixedRects,
      nodeCircles: allNodeCircles,
      mustShowIds: mustShow,
      screenshotHide: isMonochromeMode || mode === 'key',
    })
  }, [
    displaySnapshot.variables,
    displaySnapshot.domains,
    viewMode,
    variableRadii,
    simulationTotals,
    graph.links,
    hoveredNodeId,
    selectedNodeId,
    selectedLink,
    selectedLoopId,
    selectionNeighborIds,
    linkHighlightNodes,
    selectedLoopHighlight,
    nodeImportanceMap,
    labelVisibilityMode,
    labelModeKeyIdSet,
    viewTransform.k,
    monoPresentationFocus,
    presentationFocusCoreNodes,
    presentationFocusDirectedEdges,
    loopsWithLink,
    snapshotOverride,
    isMonochromeMode,
  ])

  const variableRenderOrder = useMemo(() => {
    if (!hoveredNodeId) return ALL_FACTORS
    const rest = ALL_FACTORS.filter((f) => f.id !== hoveredNodeId)
    const hi = ALL_FACTORS.find((f) => f.id === hoveredNodeId)
    return hi ? [...rest, hi] : ALL_FACTORS
  }, [hoveredNodeId])

  const nodeOpacity = (id) => {
    if (hoveredNodeId === id) return 1
    if (
      monoPresentationFocus &&
      presentationFocusCoreNodes &&
      presentationNeighborRing
    ) {
      if (presentationFocusCoreNodes.has(id)) return 1
      if (presentationNeighborRing.has(id)) return MONO_PRES_CTX
      return MONO_PRES_BG
    }
    if (selectedLoopHighlight) {
      return selectedLoopHighlight.nodes.has(id) ? 1 : DIM
    }
    if (selectedLink && linkHighlightNodes) {
      return linkHighlightNodes.has(id) ? 1 : DIM
    }
    if (selectedNodeId && selectionGraph) {
      return nodeOpacityVariableMode(selectionGraph.dist ?? null, id, selectedNodeId)
    }
    const baseOp = variableImportanceOpacity.get(id) ?? 0.12
    /** Mono default-view feels too inky when every node is near-black; lighten the baseline. */
    if (isMonochromeMode) return getMonoNodeImportanceOpacity(baseOp)
    return baseOp
  }

  const resolveLinkVisual = (L) => {
    const mono = isMonochromeMode
    let vis
    if (selectedLoopHighlight) {
      vis = linkVisualLoopRegistryHighlight(L, selectedLoopHighlight.edges, mono)
    } else if (selectedLink) {
      vis = linkVisualLinkMode(L, selectedLink, loopsWithLink, mono)
    } else if (selectedNodeId && selectionGraph) {
      vis = linkVisualVariableMode(L, selectionGraph, selectedNodeId, mono)
    } else {
      const baseOp = linkDefaultOpacityByEdge.get(directedEdgeKey(L.source, L.target)) ?? 0.14
      vis = {
        opacity: baseOp,
        strokeW: L.strokeWidth,
        stroke: getLinkColor(L.sign, 'explore', mono),
        hi: false,
        selectedLink: false,
        markerSel: false,
      }
    }
    if (
      monoPresentationFocus &&
      presentationFocusDirectedEdges &&
      presentationFocusCoreNodes?.size
    ) {
      const ek = directedEdgeKey(L.source, L.target)
      const onPath = presentationFocusDirectedEdges.has(ek)
      const sIn = presentationFocusCoreNodes.has(L.source)
      const tIn = presentationFocusCoreNodes.has(L.target)
      let tierOp = MONO_PRES_BG
      if (onPath) tierOp = 1
      else if ((sIn && !tIn) || (!sIn && tIn) || (sIn && tIn)) tierOp = MONO_PRES_CTX
      if (!onPath) {
        vis = {
          ...vis,
          opacity: tierOp,
          strokeW: vis.strokeW * (tierOp >= MONO_PRES_CTX ? 0.72 : 0.38),
          stroke: getLinkColor(L.sign, 'linkDim', mono),
          hi: false,
          markerSel: false,
          selectedLink: false,
        }
      } else {
        vis = { ...vis, opacity: 1 }
      }
      return {
        ...vis,
        opacity: vis.opacity,
      }
    }
    return { ...vis, opacity: adjustLinkOpacityForMono(vis.opacity, mono) }
  }

  const viewportTransformStr = `translate(${viewTransform.tx}, ${viewTransform.ty}) scale(${viewTransform.k})`
  /** Counteract viewport scale so strokes, nodes, markers, and labels stay constant on screen. */
  const invScreen = 1 / Math.max(VIEW_MIN_K, Math.min(VIEW_MAX_K, viewTransform.k))
  /** Thinner apparent links when zoomed in (presentation); clamps avoid extremes. */
  const linkStrokeZoomMul = Math.min(
    1.28,
    Math.max(0.58, 1 / Math.sqrt(Math.max(VIEW_MIN_K, Math.min(VIEW_MAX_K, viewTransform.k)))),
  )
  const linkScreenScale = invScreen * linkStrokeZoomMul

  const markerForLinkMode = (sign, vis) => {
    const suf = isMonochromeMode ? '-mono' : ''
    if (vis.markerSel) {
      return sign >= 0 ? `url(#arrow-open-pos-sel${suf})` : `url(#arrow-open-neg-sel${suf})`
    }
    if (sign >= 0) return vis.hi ? `url(#arrow-open-pos-hi${suf})` : `url(#arrow-open-pos${suf})`
    return vis.hi ? `url(#arrow-open-neg-hi${suf})` : `url(#arrow-open-neg${suf})`
  }

  const loopLinkFocus = Boolean(selectedLink && loopsWithLink?.length === 1)
  const transitionActive = snapshotOverride != null
  const loopVisualEnhancement = loopLinkFocus || transitionActive
  const linkBendScale = loopLinkFocus ? 1.34 : transitionActive ? 1.22 : 1

  const baseLinkHaloR = displaySnapshot.linkLayoutHaloR ?? HALO_R
  const HALO_R_DISPLAY = loopVisualEnhancement ? baseLinkHaloR * 1.14 : baseLinkHaloR

  const expandedSubLayout = useMemo(() => {
    if (!expandedSubVariableParentId) return null
    const parentFactor = ALL_FACTORS.find((x) => x.id === expandedSubVariableParentId)
    const subs = parentFactor?.subVariables
    if (!subs?.length) return null
    const pp = displaySnapshot.variables.get(expandedSubVariableParentId) ?? CENTER
    const inv = 1 / Math.max(VIEW_MIN_K, Math.min(VIEW_MAX_K, viewTransform.k))
    const clusterR = SUB_INDICATOR_CLUSTER_PX * inv
    const n = subs.length
    const items = subs.map((sub, i) => {
      const ang = -Math.PI / 2 + (i / Math.max(n, 1)) * 2 * Math.PI + i * 0.07
      return {
        ...sub,
        x: pp.x + clusterR * Math.cos(ang),
        y: pp.y + clusterR * Math.sin(ang),
      }
    })
    const itemById = new Map(items.map((it) => [it.id, it]))
    return { parentId: expandedSubVariableParentId, parentPos: pp, items, itemById }
  }, [expandedSubVariableParentId, displaySnapshot.variables, viewTransform.k])

  /**
   * Layer 3 (sub-variable) label placement. Runs AFTER `labelLayout` so Layer 2 labels are treated
   * as fixed obstacles — i.e. when a sub-var label collides with a Layer 2 label, the sub-var moves
   * via a callout. Domain labels are also fixed obstacles (never move). Sub-vars never push Layer 2.
   */
  const subLabelLayout = useMemo(() => {
    if (!expandedSubLayout || labelVisibilityMode === 'off') {
      return { offsets: new Map(), callouts: new Set() }
    }
    const inv = 1 / Math.max(VIEW_MIN_K, Math.min(VIEW_MAX_K, viewTransform.k))
    const parentR = variableRadii.get(expandedSubLayout.parentId) ?? 7
    const rSubScreen = parentR * SUB_INDICATOR_R_SCALE
    const subRadiusGraph = rSubScreen * inv
    const itemPosById = new Map(
      expandedSubLayout.items.map((it) => [it.id, { x: it.x, y: it.y, label: it.label }]),
    )
    const subImportance = new Map()
    /** Sub-var importance: tiebreak by index so ordering is deterministic. */
    expandedSubLayout.items.forEach((it, i) => subImportance.set(it.id, 100 - i))

    const subGetNodeCenter = (id) => itemPosById.get(id) ?? CENTER
    const subGetNodeRadius = () => subRadiusGraph
    const subGetBase = (id) => {
      const p = itemPosById.get(id) ?? CENTER
      return { x: p.x, y: p.y + subRadiusGraph + 7 * inv }
    }
    const dimsCache = new Map()
    const subGetLabelDims = (id) => {
      let d = dimsCache.get(id)
      if (!d) {
        const it = itemPosById.get(id)
        d = estimateLabelDimsGraph(it?.label || id, inv, 10.75)
        dimsCache.set(id, d)
      }
      return d
    }

    /** Domain label rects (fixed obstacles for sub-vars too). */
    const domRects = []
    for (const [upper, dataName] of DOMAIN_ORDER) {
      const a =
        viewMode === 'domains'
          ? DOMAIN_FIELD_POSITIONS[dataName]
          : displaySnapshot.domains[dataName]
      if (!a) continue
      const screenW = upper.length * 11.6 + 14
      const screenH = 22
      domRects.push({ cx: a.x, cy: a.y, w: screenW * inv, h: screenH * inv })
    }
    const fixed = [...domRects, ...(labelLayout.placedRects ?? [])]

    /** Layer 2 node circles + sibling sub-circles are obstacles for L3 labels. */
    const subNodeCircles = []
    for (const f of ALL_FACTORS) {
      const p = displaySnapshot.variables.get(f.id)
      if (!p) continue
      const sim = simulationTotals.totals.get(f.id) || 0
      const mg = Math.min(Math.abs(sim) / 3, 1)
      const r = (variableRadii.get(f.id) ?? 7) * (1 + 0.11 * mg)
      subNodeCircles.push({ cx: p.x, cy: p.y, r: r * inv })
    }
    for (const it of expandedSubLayout.items) {
      subNodeCircles.push({ cx: it.x, cy: it.y, r: subRadiusGraph })
    }

    return computeLabelPlacementWithCallouts({
      requestedIds: expandedSubLayout.items.map((it) => it.id),
      importanceMap: subImportance,
      getBaseCenter: subGetBase,
      getNodeCenter: subGetNodeCenter,
      getNodeRadius: subGetNodeRadius,
      getLabelDims: subGetLabelDims,
      salientSegments: [],
      invScreen: inv,
      bounds: { minX: 4, maxX: WIDTH - 4, minY: 4, maxY: HEIGHT - 4 },
      fixedRects: fixed,
      fixedOverlapPenalty: 260,
      nodeCircles: subNodeCircles,
      /** Avoid crossing leader lines that L2 already drew. */
      fixedCalloutLines: labelLayout.placedCalloutLines ?? [],
      /** Tighter minimum gap for sub-cluster (sub-vars are inherently close together). */
      labelLabelGap: 7 * inv,
      /** Sub-vars: highlight target and current selection are kept; others are droppable in mono. */
      mustShowIds:
        highlightedSubVariableId || selectedLayer3Id
          ? new Set(
              [highlightedSubVariableId, selectedLayer3Id].filter(Boolean),
            )
          : null,
      screenshotHide: isMonochromeMode,
      calloutMinRadiusPx: 24,
    })
  }, [
    expandedSubLayout,
    labelLayout,
    labelVisibilityMode,
    viewTransform.k,
    variableRadii,
    viewMode,
    displaySnapshot.domains,
    displaySnapshot.variables,
    simulationTotals,
    highlightedSubVariableId,
    selectedLayer3Id,
    isMonochromeMode,
  ])

  const microLinkSegments = useMemo(() => {
    if (!expandedSubVariableParentId || !expandedSubLayout?.itemById) return []
    const parentId = expandedSubVariableParentId
    const links = getLayer3LinksForParent(parentId)
    const itemById = expandedSubLayout.itemById
    const inv = 1 / Math.max(VIEW_MIN_K, Math.min(VIEW_MAX_K, viewTransform.k))
    const ghostPosForMicro = (mid) => {
      const v = LAYER3_BY_ID.get(mid)
      if (!v) return { x: CENTER.x, y: CENTER.y, ghost: true }
      const anchor = displaySnapshot.variables.get(v.parentId) ?? CENTER
      let h = 0
      for (let i = 0; i < mid.length; i++) h += mid.charCodeAt(i)
      const ang = ((h * 0.6180339887) % 1) * 2 * Math.PI
      const dist = 58 * inv
      return {
        x: anchor.x + dist * Math.cos(ang),
        y: anchor.y + dist * Math.sin(ang),
        ghost: true,
      }
    }
    const resolve = (nodeId) => {
      if (itemById.has(nodeId)) {
        const it = itemById.get(nodeId)
        return { x: it.x, y: it.y, ghost: false }
      }
      if (LAYER3_BY_ID.has(nodeId)) return ghostPosForMicro(nodeId)
      const p = displaySnapshot.variables.get(nodeId) ?? CENTER
      return { x: p.x, y: p.y, ghost: false }
    }
    return links.map((L) => ({
      key: `${L.source}->${L.target}`,
      L,
      p0: resolve(L.source),
      p1: resolve(L.target),
    }))
  }, [expandedSubVariableParentId, expandedSubLayout, displaySnapshot.variables, viewTransform.k])

  const ghostMicroEndpoints = useMemo(() => {
    const m = new Map()
    for (const seg of microLinkSegments) {
      if (seg.p0.ghost && LAYER3_BY_ID.has(seg.L.source)) m.set(seg.L.source, seg.p0)
      if (seg.p1.ghost && LAYER3_BY_ID.has(seg.L.target)) m.set(seg.L.target, seg.p1)
    }
    return [...m.entries()]
  }, [microLinkSegments])

  const layer3Detail = useMemo(() => {
    if (!selectedLayer3Id || selectedLink) return null
    const v = LAYER3_BY_ID.get(selectedLayer3Id)
    if (!v) return null
    const incoming = collectAllLayer3Links().filter((l) => l.target === selectedLayer3Id)
    return { v, incoming }
  }, [selectedLayer3Id, selectedLink])

  /** Presentation-only: single systemic edge per pair; thickness/opacity from normalized field weight. */
  function resolveDomainAggLinkDrawing(agg, idx) {
    const rel = agg.normWeight ?? 0
    const sign = agg.dominantKind === 'negative' ? -1 : 1
    const isSelLink = selectedDomainLink?.key === agg.key
    const touchesDomainSel =
      selectedDomainName &&
      (agg.domainA === selectedDomainName || agg.domainB === selectedDomainName)
    let opacityMul = 1
    if (selectedDomainLink) opacityMul = isSelLink ? 1 : DIM
    else if (selectedDomainName) opacityMul = touchesDomainSel ? 1 : DIM
    const baseOp = 0.026 + 0.974 * Math.pow(Math.min(1, rel), 0.9)
    const opacity = adjustLinkOpacityForMono(baseOp * opacityMul, isMonochromeMode)
    let preset = 'linkDefault'
    if (isSelLink) preset = 'linkSel'
    else if (selectedDomainName && !selectedDomainLink && touchesDomainSel) {
      preset = sign >= 0 ? 'linkHiPos' : 'linkHiNeg'
    }
    const stroke = getLinkColor(sign, preset, isMonochromeMode)
    const strokeW =
      (0.38 + 5.4 * Math.pow(Math.min(1, rel), 0.95)) * invScreen * (isSelLink ? 1.48 : 1)
    let strokeDasharray
    if (agg.dominantKind === 'mixed') {
      strokeDasharray = `${2 * invScreen} ${3 * invScreen}`
    } else if (agg.dominantKind === 'negative') {
      strokeDasharray = `${8 * invScreen} ${5 * invScreen}`
    }
    const showArrow = Boolean(agg.directionalHint && agg.netTargetDomain)
    const visMarker = {
      markerSel: isSelLink,
      hi: Boolean(
        !isSelLink && selectedDomainName && !selectedDomainLink && touchesDomainSel,
      ),
    }
    const markerEnd = showArrow ? markerForLinkMode(sign, visMarker) : undefined
    const lane = edgeLane(agg.domainA, agg.domainB, idx)
    const pos = DOMAIN_FIELD_POSITIONS
    let startDom = agg.domainA
    let endDom = agg.domainB
    if (showArrow && agg.netTargetDomain) {
      if (agg.netTargetDomain === agg.domainA) {
        startDom = agg.domainB
        endDom = agg.domainA
      }
    }
    const ps = pos[startDom]
    const pe = pos[endDom]
    let dPath = ''
    if (ps && pe) {
      dPath = curvedLinkPath(
        ps.x,
        ps.y,
        HALO_R_DISPLAY,
        pe.x,
        pe.y,
        HALO_R_DISPLAY,
        lane,
        linkBendScale,
      )
    }
    return { stroke, strokeW, opacity, strokeDasharray, markerEnd, dPath }
  }

  return (
    <div className={`app${isMonochromeMode ? ' app--mono' : ' app--dark'}`}>
      <header className="header">
        <div className="header-row">
          <h1>Shinagawa causal network</h1>
          <div className="header-actions">
            <button
              type="button"
              className="btn-label-mode"
              onClick={() =>
                setLabelVisibilityMode((m) => (m === 'key' ? 'all' : m === 'all' ? 'off' : 'key'))
              }
              title="Cycle variable labels: Key (important only), All, or Off — domain labels stay on"
            >
              Labels: {labelVisibilityMode === 'key' ? 'Key' : labelVisibilityMode === 'all' ? 'All' : 'Off'}
            </button>
            <button
              type="button"
              className="btn-view-mode"
              onClick={() => {
                setViewMode((m) => {
                  const next = m === 'variables' ? 'domains' : 'variables'
                  if (next === 'domains') {
                    setSelectedNodeId(null)
                    setSelectedLink(null)
                    setSelectedLoopId(null)
                    setExpandedSubVariableParentId(null)
                    setHighlightedSubVariableId(null)
                    setSelectedLayer3Id(null)
                  } else {
                    setSelectedDomainName(null)
                    setSelectedDomainLink(null)
                  }
                  return next
                })
              }}
              aria-pressed={viewMode === 'domains'}
              title="Variables: full Layer 2 atlas. Domains: zoomed-out domain-level rollup (Layer 2 links aggregated)."
            >
              View: {viewMode === 'variables' ? 'Variables' : 'Domains'}
            </button>
            <button
              type="button"
              className="btn-visual-mode"
              onClick={() => setIsMonochromeMode((v) => !v)}
              aria-pressed={isMonochromeMode}
              title="Toggle monochrome diagram mode for print and figures"
            >
              Black / White
            </button>
            <button type="button" className="btn-reset-sim" onClick={resetSimulation}>
              Reset simulation
            </button>
          </div>
        </div>
        <p className="subtitle">
          Static domain atlas: select a variable for hop-based emphasis, or a link to highlight every arc in
          the causal loops that contain that relationship (single-loop links animate into a domain-clustered
          loop view). Solid = net positive, dashed = net negative.
        </p>
      </header>

      <div className="network-search-wrap">
        <div className="network-search">
          <div className="network-search__field">
            <input
              type="search"
              className="network-search__input"
              placeholder="Search variables or causal loops..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              aria-label="Search variables or causal loops"
              aria-autocomplete="list"
              aria-controls="network-search-results"
              aria-expanded={Boolean(searchQuery.trim())}
            />
            {searchQuery.trim() ? (
              <button
                type="button"
                className="network-search__clear"
                onClick={clearSearchQuery}
                aria-label="Clear search"
              >
                ×
              </button>
            ) : null}
          </div>
          {searchQuery.trim() ? (
            <div id="network-search-results" className="network-search__dropdown" role="listbox">
              {searchDerived.direct.variables.length === 0 &&
              searchDerived.direct.loops.length === 0 &&
              searchDerived.subVariableHits.length === 0 &&
              searchDerived.related.variables.length === 0 &&
              searchDerived.related.loops.length === 0 ? (
                <p className="network-search__empty">No matching variables or loops.</p>
              ) : (
                <>
                  <div className="network-search__group">
                    <div className="network-search__group-label">Direct matches</div>
                    {searchDerived.direct.variables.length > 0 ? (
                      <ul className="network-search__list">
                        {searchDerived.direct.variables.map(({ factor, reason }) => (
                          <li key={`direct-var-${factor.id}`}>
                            <button
                              type="button"
                              className="network-search__hit"
                              role="option"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => pickVariableFromSearch(factor.id)}
                            >
                              <span className="network-search__hit-title">{factor.label}</span>
                              <span className="network-search__hit-meta">
                                <span className="network-search__domain">
                                  {DOMAIN_UPPER[factor.domain] || factor.domain}
                                </span>
                                <span className="network-search__reason network-search__reason--direct">
                                  {reason}
                                </span>
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {searchDerived.direct.loops.length > 0 ? (
                      <ul className="network-search__list">
                        {searchDerived.direct.loops.map(({ loop, reason }) => (
                          <li key={`direct-loop-${loop.id}`}>
                            <button
                              type="button"
                              className="network-search__hit network-search__hit--loop"
                              role="option"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => pickLoopFromSearch(loop.id)}
                            >
                              <span className="network-search__hit-title">{loop.title}</span>
                              <span className="network-search__hit-meta">
                                <span className="network-search__loop-id">
                                  {loop.sourceGroup
                                    ? SOURCE_GROUP_BADGE[loop.sourceGroup] ?? loop.sourceGroup
                                    : loop.sourceType ?? loop.id}
                                </span>
                                <span className="network-search__reason network-search__reason--direct">
                                  {reason}
                                </span>
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {searchDerived.subVariableHits.length > 0 ? (
                      <ul className="network-search__list">
                        {searchDerived.subVariableHits.map(({ factor, sub, reason }) => (
                          <li key={`direct-sub-${factor.id}-${sub.id}`}>
                            <button
                              type="button"
                              className="network-search__hit"
                              role="option"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => pickSubIndicatorFromSearch(factor.id, sub.id)}
                            >
                              <span className="network-search__hit-title">{sub.label}</span>
                              <span className="network-search__hit-meta">
                                <span className="network-search__domain">
                                  under {factor.label} · {DOMAIN_UPPER[factor.domain] || factor.domain}
                                </span>
                                <span className="network-search__reason network-search__reason--direct">
                                  {reason}
                                </span>
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>

                  {searchDerived.related.variables.length > 0 || searchDerived.related.loops.length > 0 ? (
                    <div className="network-search__group">
                      <div className="network-search__group-label">Related matches</div>
                      {searchDerived.related.variables.length > 0 ? (
                        <ul className="network-search__list">
                          {searchDerived.related.variables.map(({ factor, reason }) => (
                            <li key={`rel-var-${factor.id}`}>
                              <button
                                type="button"
                                className="network-search__hit"
                                role="option"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => pickVariableFromSearch(factor.id)}
                              >
                                <span className="network-search__hit-title">{factor.label}</span>
                                <span className="network-search__hit-meta">
                                  <span className="network-search__domain">
                                    {DOMAIN_UPPER[factor.domain] || factor.domain}
                                  </span>
                                  <span className="network-search__reason network-search__reason--related">
                                    {reason}
                                  </span>
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {searchDerived.related.loops.length > 0 ? (
                        <ul className="network-search__list">
                          {searchDerived.related.loops.map(({ loop, reason }) => (
                            <li key={`rel-loop-${loop.id}`}>
                              <button
                                type="button"
                                className="network-search__hit network-search__hit--loop"
                                role="option"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => pickLoopFromSearch(loop.id)}
                              >
                                <span className="network-search__hit-title">{loop.title}</span>
                                <span className="network-search__hit-meta">
                                  <span className="network-search__loop-id">
                                    {loop.sourceGroup
                                      ? SOURCE_GROUP_BADGE[loop.sourceGroup] ?? loop.sourceGroup
                                      : loop.sourceType ?? loop.id}
                                  </span>
                                  <span className="network-search__reason network-search__reason--related">
                                    {reason}
                                  </span>
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  ) : null}
                </>
              )}
            </div>
          ) : null}
        </div>
      </div>

      <div className="main-layout">
        <main className="canvas-wrap canvas-wrap--atlas canvas-wrap--zoom">
          <div className="zoom-toolbar" aria-label="Zoom controls">
            <button type="button" className="zoom-toolbar__btn" onClick={() => zoomAtCenter(VIEW_ZOOM_STEP)} title="Zoom in">
              +
            </button>
            <button type="button" className="zoom-toolbar__btn" onClick={() => zoomAtCenter(1 / VIEW_ZOOM_STEP)} title="Zoom out">
              −
            </button>
            <button type="button" className="zoom-toolbar__btn zoom-toolbar__btn--text" onClick={resetView} title="Reset view / fit">
              ⊙
            </button>
          </div>
          <svg
            ref={svgRef}
            className={`network-svg${loopVisualEnhancement ? ' network-svg--loop-focus' : ''}${
              isMonochromeMode ? ' network-svg--mono' : ''
            }${monoPresentationFocus ? ' network-svg--mono-present-focus' : ''}`}
            style={{ background: getBackgroundColor(isMonochromeMode) }}
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            width="100%"
            height={HEIGHT}
            role="img"
            aria-label="Shinagawa causal network"
          >
            <defs>
              <marker
                id="arrow-open-pos"
                markerUnits="userSpaceOnUse"
                viewBox="0 -5 10 10"
                refX={9}
                refY={0}
                markerWidth={10 * linkScreenScale}
                markerHeight={10 * linkScreenScale}
                orient="auto"
                overflow="visible"
              >
                <path
                  d="M0,-4.5 L8.5,0 L0,4.5"
                  fill="none"
                  stroke="#94a3b8"
                  strokeWidth={1.35 * linkScreenScale}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </marker>
              <marker
                id="arrow-open-neg"
                markerUnits="userSpaceOnUse"
                viewBox="0 -5 10 10"
                refX={9}
                refY={0}
                markerWidth={10 * linkScreenScale}
                markerHeight={10 * linkScreenScale}
                orient="auto"
                overflow="visible"
              >
                <path
                  d="M0,-4.5 L8.5,0 L0,4.5"
                  fill="none"
                  stroke="#cbd5e1"
                  strokeWidth={1.35 * linkScreenScale}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </marker>
              <marker
                id="arrow-open-pos-hi"
                markerUnits="userSpaceOnUse"
                viewBox="0 -5 10 10"
                refX={9}
                refY={0}
                markerWidth={10 * linkScreenScale}
                markerHeight={10 * linkScreenScale}
                orient="auto"
                overflow="visible"
              >
                <path
                  d="M0,-4.5 L8.5,0 L0,4.5"
                  fill="none"
                  stroke="#f8fafc"
                  strokeWidth={1.4 * linkScreenScale}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </marker>
              <marker
                id="arrow-open-neg-hi"
                markerUnits="userSpaceOnUse"
                viewBox="0 -5 10 10"
                refX={9}
                refY={0}
                markerWidth={10 * linkScreenScale}
                markerHeight={10 * linkScreenScale}
                orient="auto"
                overflow="visible"
              >
                <path
                  d="M0,-4.5 L8.5,0 L0,4.5"
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth={1.4 * linkScreenScale}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </marker>
              <marker
                id="arrow-open-pos-sel"
                markerUnits="userSpaceOnUse"
                viewBox="0 -5 10 10"
                refX={9}
                refY={0}
                markerWidth={10 * linkScreenScale}
                markerHeight={10 * linkScreenScale}
                orient="auto"
                overflow="visible"
              >
                <path
                  d="M0,-4.5 L8.5,0 L0,4.5"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth={1.45 * linkScreenScale}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </marker>
              <marker
                id="arrow-open-neg-sel"
                markerUnits="userSpaceOnUse"
                viewBox="0 -5 10 10"
                refX={9}
                refY={0}
                markerWidth={10 * linkScreenScale}
                markerHeight={10 * linkScreenScale}
                orient="auto"
                overflow="visible"
              >
                <path
                  d="M0,-4.5 L8.5,0 L0,4.5"
                  fill="none"
                  stroke="#f1f5f9"
                  strokeWidth={1.45 * linkScreenScale}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </marker>
              <marker
                id="arrow-open-pos-mono"
                markerUnits="userSpaceOnUse"
                viewBox="0 -5 10 10"
                refX={9}
                refY={0}
                markerWidth={10 * linkScreenScale}
                markerHeight={10 * linkScreenScale}
                orient="auto"
                overflow="visible"
              >
                <path
                  d="M0,-4.5 L8.5,0 L0,4.5"
                  fill="none"
                  stroke={getMarkerStroke(1, 'normal', true, invScreen)}
                  strokeWidth={1.35 * linkScreenScale}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </marker>
              <marker
                id="arrow-open-neg-mono"
                markerUnits="userSpaceOnUse"
                viewBox="0 -5 10 10"
                refX={9}
                refY={0}
                markerWidth={10 * linkScreenScale}
                markerHeight={10 * linkScreenScale}
                orient="auto"
                overflow="visible"
              >
                <path
                  d="M0,-4.5 L8.5,0 L0,4.5"
                  fill="none"
                  stroke={getMarkerStroke(-1, 'normal', true, invScreen)}
                  strokeWidth={1.35 * linkScreenScale}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </marker>
              <marker
                id="arrow-open-pos-hi-mono"
                markerUnits="userSpaceOnUse"
                viewBox="0 -5 10 10"
                refX={9}
                refY={0}
                markerWidth={10 * linkScreenScale}
                markerHeight={10 * linkScreenScale}
                orient="auto"
                overflow="visible"
              >
                <path
                  d="M0,-4.5 L8.5,0 L0,4.5"
                  fill="none"
                  stroke={getMarkerStroke(1, 'hi', true, invScreen)}
                  strokeWidth={1.4 * linkScreenScale}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </marker>
              <marker
                id="arrow-open-neg-hi-mono"
                markerUnits="userSpaceOnUse"
                viewBox="0 -5 10 10"
                refX={9}
                refY={0}
                markerWidth={10 * linkScreenScale}
                markerHeight={10 * linkScreenScale}
                orient="auto"
                overflow="visible"
              >
                <path
                  d="M0,-4.5 L8.5,0 L0,4.5"
                  fill="none"
                  stroke={getMarkerStroke(-1, 'hi', true, invScreen)}
                  strokeWidth={1.4 * linkScreenScale}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </marker>
              <marker
                id="arrow-open-pos-sel-mono"
                markerUnits="userSpaceOnUse"
                viewBox="0 -5 10 10"
                refX={9}
                refY={0}
                markerWidth={10 * linkScreenScale}
                markerHeight={10 * linkScreenScale}
                orient="auto"
                overflow="visible"
              >
                <path
                  d="M0,-4.5 L8.5,0 L0,4.5"
                  fill="none"
                  stroke={getMarkerStroke(1, 'sel', true, invScreen)}
                  strokeWidth={1.45 * linkScreenScale}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </marker>
              <marker
                id="arrow-open-neg-sel-mono"
                markerUnits="userSpaceOnUse"
                viewBox="0 -5 10 10"
                refX={9}
                refY={0}
                markerWidth={10 * linkScreenScale}
                markerHeight={10 * linkScreenScale}
                orient="auto"
                overflow="visible"
              >
                <path
                  d="M0,-4.5 L8.5,0 L0,4.5"
                  fill="none"
                  stroke={getMarkerStroke(-1, 'sel', true, invScreen)}
                  strokeWidth={1.45 * linkScreenScale}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </marker>
            </defs>

            <g className="viewport" transform={viewportTransformStr}>
              <rect
                width={WIDTH}
                height={HEIGHT}
                fill={getBackgroundColor(isMonochromeMode)}
                pointerEvents="none"
              />
              <rect
                className="viewport-pan-hit"
                width={WIDTH}
                height={HEIGHT}
                fill="transparent"
                onPointerDown={handlePanPointerDown}
                onPointerMove={handlePanPointerMove}
                onPointerUp={handlePanPointerUp}
                onPointerCancel={handlePanPointerUp}
                onClick={handlePanClick}
                onDoubleClick={handlePanDoubleClick}
              />
            <g className="atlas-domain-halos" aria-hidden="true">
              {DOMAIN_ORDER.map(([upper, dataName]) => {
                const a =
                  viewMode === 'domains'
                    ? DOMAIN_FIELD_POSITIONS[dataName]
                    : displaySnapshot.domains[dataName]
                const baseFill = DOMAIN_COLORS[dataName] || '#64748b'
                const halo = getDomainHaloStyle(baseFill, dataName, isMonochromeMode)
                const domainViewOn = viewMode === 'domains'
                const selectedDom = domainViewOn && selectedDomainName === dataName
                const unrelatedDim =
                  domainViewOn &&
                  selectedDomainName &&
                  selectedDomainName !== dataName &&
                  !selectedDomainLink
                const anchorOp = unrelatedDim ? 0.26 : 1
                return (
                  <g key={`halo-${upper}`} className="domain-anchor" opacity={anchorOp}>
                    <circle
                      className={`domain-halo${loopVisualEnhancement ? ' domain-halo--loop-focus' : ''}${
                        isMonochromeMode ? ' domain-halo--mono' : ''
                      }${selectedDom ? ' domain-halo--domain-selected' : ''}`}
                      cx={a.x}
                      cy={a.y}
                      r={HALO_R_DISPLAY}
                      fill={halo.fill}
                      fillOpacity={halo.fillOpacity}
                      stroke={
                        selectedDom
                          ? isMonochromeMode
                            ? 'rgba(0,0,0,0.55)'
                            : 'rgba(248,250,252,0.5)'
                          : halo.stroke
                      }
                      strokeWidth={selectedDom ? 2.1 : 1}
                      style={{
                        pointerEvents: domainViewOn ? 'auto' : 'none',
                        cursor: domainViewOn ? 'pointer' : undefined,
                      }}
                      onClick={
                        domainViewOn
                          ? (e) => {
                              e.stopPropagation()
                              setSelectedDomainName(dataName)
                              setSelectedDomainLink(null)
                              setSelectedNodeId(null)
                              setSelectedLink(null)
                              setSelectedLoopId(null)
                              setExpandedSubVariableParentId(null)
                              setHighlightedSubVariableId(null)
                              setSelectedLayer3Id(null)
                            }
                          : undefined
                      }
                    />
                  </g>
                )
              })}
            </g>

            {viewMode === 'domains' ? (
              <g className="atlas-domain-rollup-links" fill="none" strokeLinecap="round">
                {domainFieldPaintOrder.map((agg, idx) => {
                  const dw = resolveDomainAggLinkDrawing(agg, idx)
                  if (!dw.dPath) return null
                  const hitW = Math.max(dw.strokeW / invScreen + 12, 14) * invScreen
                  return (
                    <g
                      key={agg.key}
                      className="atlas-domain-rollup-link-wrap"
                      style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
                      onClick={(e) => {
                        e.stopPropagation()
                        setSelectedDomainLink({
                          key: agg.key,
                          sourceDomain: agg.domainA,
                          targetDomain: agg.domainB,
                        })
                        setSelectedDomainName(null)
                        setSelectedNodeId(null)
                        setSelectedLink(null)
                        setSelectedLoopId(null)
                        setExpandedSubVariableParentId(null)
                        setHighlightedSubVariableId(null)
                        setSelectedLayer3Id(null)
                      }}
                    >
                      <path
                        className="atlas-domain-rollup-hit"
                        d={dw.dPath}
                        stroke="transparent"
                        strokeWidth={hitW}
                        fill="none"
                      />
                      <path
                        className={`atlas-domain-rollup-link${dw.opacity < 0.09 ? ' atlas-domain-rollup-link--faint' : ''}`}
                        d={dw.dPath}
                        stroke={dw.stroke}
                        strokeWidth={dw.strokeW}
                        opacity={dw.opacity}
                        strokeDasharray={dw.strokeDasharray}
                        fill="none"
                        markerEnd={dw.markerEnd}
                      />
                    </g>
                  )
                })}
              </g>
            ) : null}

            <g className="atlas-domain-labels" pointerEvents="none" aria-hidden="true">
              {DOMAIN_ORDER.map(([upper, dataName]) => {
                const a =
                  viewMode === 'domains'
                    ? DOMAIN_FIELD_POSITIONS[dataName]
                    : displaySnapshot.domains[dataName]
                const domainViewOn = viewMode === 'domains'
                const isSelectedDomain = selectedDomainName === dataName
                /**
                 * Mono mode: keep domains as a soft organizational layer, not foreground text.
                 * Selected domain gets a small visibility bump but never returns to full opacity
                 * (variable labels should always dominate over domain labels).
                 */
                const labelOpacity = isMonochromeMode
                  ? domainViewOn
                    ? isSelectedDomain
                      ? 0.55
                      : 0.32
                    : isSelectedDomain
                      ? 0.42
                      : 0.15
                  : domainViewOn
                    ? 1
                    : undefined
                return (
                  <g key={`lab-${upper}`} transform={`translate(${a.x}, ${a.y}) scale(${invScreen})`}>
                    <text
                      className={`domain-label${isMonochromeMode ? ' domain-label--mono' : ''}${
                        domainViewOn ? ' domain-label--domain-view' : ''
                      }`}
                      x={0}
                      y={0}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill={domainViewOn ? undefined : getDomainLabelFill(isMonochromeMode)}
                      opacity={labelOpacity}
                      {...(isMonochromeMode && !domainViewOn
                        ? {
                            stroke: getDomainLabelStrokeMono(),
                            strokeWidth: 2.4,
                            paintOrder: 'stroke fill',
                            strokeLinejoin: 'round',
                            strokeLinecap: 'round',
                          }
                        : isMonochromeMode && domainViewOn
                          ? {
                              stroke: getDomainLabelStrokeMono(),
                              strokeWidth: 2.5,
                              paintOrder: 'stroke fill',
                              strokeLinejoin: 'round',
                              strokeLinecap: 'round',
                            }
                          : {})}
                    >
                      {upper}
                    </text>
                  </g>
                )
              })}
            </g>

            {viewMode === 'variables' ? (
              <>
            <g className="atlas-links" fill="none" strokeLinecap="round">
              {graph.links.map((L, idx) => {
                const p0 = getVariablePosition(L.source)
                const p1 = getVariablePosition(L.target)
                const trimR = (id) => {
                  const rb = variableRadii.get(id) ?? 7
                  const sim = simulationTotals.totals.get(id) || 0
                  const mg = Math.min(Math.abs(sim) / 3, 1)
                  return rb * (1 + 0.11 * mg) * invScreen
                }
                const r0 = trimR(L.source)
                const r1 = trimR(L.target)
                const lane = edgeLane(L.source, L.target, idx)
                const dPath = curvedLinkPath(
                  p0.x,
                  p0.y,
                  r0,
                  p1.x,
                  p1.y,
                  r1,
                  lane,
                  linkBendScale,
                )
                const vis = resolveLinkVisual(L)
                const markerEnd = markerForLinkMode(L.sign, vis)
                return (
                  <g
                    key={`${L.source}->${L.target}`}
                    className="atlas-link-wrap"
                    style={{ pointerEvents: 'stroke' }}
                    onClick={(e) => {
                      e.stopPropagation()
                      setSelectedLink({ source: L.source, target: L.target })
                      setSelectedNodeId(null)
                      setSelectedLoopId(null)
                      setExpandedSubVariableParentId(null)
                      setHighlightedSubVariableId(null)
                      setSelectedLayer3Id(null)
                      setSelectedDomainName(null)
                      setSelectedDomainLink(null)
                    }}
                  >
                    <path
                      className="atlas-link-hit"
                      d={dPath}
                      stroke="transparent"
                      strokeWidth={linkScreenScale * Math.max(vis.strokeW + 10, 14)}
                      fill="none"
                    />
                    <path
                      className={`atlas-link${vis.hi ? ' atlas-link--hi' : ''}${vis.selectedLink ? ' atlas-link--selected-edge' : ''}`}
                      d={dPath}
                      stroke={vis.stroke}
                      strokeWidth={vis.strokeW * linkScreenScale}
                      opacity={vis.opacity}
                      strokeDasharray={
                        L.dash
                          ? L.dash
                              .trim()
                              .split(/\s+/)
                              .map((u) => Number(u) * linkScreenScale)
                              .join(' ')
                          : undefined
                      }
                      fill="none"
                      markerEnd={markerEnd}
                    />
                  </g>
                )
              })}
            </g>

            {labelLayout.callouts && labelLayout.callouts.size > 0 ? (
              <g className="atlas-label-callouts" pointerEvents="none" aria-hidden="true">
                {[...labelLayout.callouts].map((id) => {
                  const off = labelLayout.offsets.get(id)
                  if (!off) return null
                  const p = getVariablePosition(id)
                  const r = variableRadii.get(id) ?? 7
                  const sim = simulationTotals.totals.get(id) || 0
                  const mg = Math.min(Math.abs(sim) / 3, 1)
                  const rCore = r * (1 + 0.11 * mg)
                  const lcx = p.x + off.ox
                  const lcy = p.y + off.oy + (rCore + 11) * invScreen
                  const vx = lcx - p.x
                  const vy = lcy - p.y
                  const vlen = Math.hypot(vx, vy)
                  if (vlen < 1e-3) return null
                  const ux = vx / vlen
                  const uy = vy / vlen
                  const startR = (rCore + 1.6) * invScreen
                  const endGap = 5 * invScreen
                  if (vlen <= startR + endGap + 1 * invScreen) return null
                  const sx = p.x + ux * startR
                  const sy = p.y + uy * startR
                  const ex = lcx - ux * endGap
                  const ey = lcy - uy * endGap
                  const isHi = monoPresentationFocus && presentationFocusCoreNodes?.has(id)
                  return (
                    <line
                      key={`callout-${id}`}
                      x1={sx}
                      y1={sy}
                      x2={ex}
                      y2={ey}
                      stroke={getCalloutStroke(isMonochromeMode, isHi)}
                      strokeWidth={0.78 * invScreen}
                      strokeDasharray={`${2 * invScreen} ${3 * invScreen}`}
                      strokeLinecap="butt"
                      opacity={isMonochromeMode ? (isHi ? 0.6 : 0.5) : isHi ? 0.7 : 0.55}
                    />
                  )
                })}
              </g>
            ) : null}

            <g className="atlas-variables">
              {variableRenderOrder.map((f) => {
                const p = getVariablePosition(f.id)
                const r = variableRadii.get(f.id) ?? 7
                const fill = getNodeColor(f.domain, DOMAIN_COLORS, DOMAIN_DATA_NAMES, isMonochromeMode)
                const selected = f.id === selectedNodeId
                const distVal = selectionGraph?.dist?.get(f.id)
                const inSelectedLoop = Boolean(selectedLoopHighlight?.nodes.has(f.id))
                const ringGlow =
                  !selectedLink &&
                  (selected ||
                    (distVal === 1 && f.id !== selectedNodeId) ||
                    (Boolean(selectedLoopHighlight) && inSelectedLoop))
                const op = nodeOpacity(f.id)
                const simTotal = simulationTotals.totals.get(f.id) || 0
                const mag = Math.min(Math.abs(simTotal) / 3, 1)
                const simWarm = simTotal > 0.001
                const simCool = simTotal < -0.001
                const rCore = r * (1 + 0.11 * mag)
                const rDraw = rCore * invScreen
                const coreStrokeW = ((selected ? 2.85 : 1.6) + 1.35 * mag) * invScreen
                const loff = labelLayout.offsets.get(f.id) ?? { ox: 0, oy: 0 }
                const showLabel = labelLayout.shown.has(f.id)
                const monoLoopCallout =
                  monoPresentationFocus && presentationFocusCoreNodes?.has(f.id)
                const monoVarLbl = getVariableLabelMonoStyle(
                  variableImportanceOpacity.get(f.id) ?? 0.12,
                  hoveredNodeId === f.id || selected,
                )
                return (
                  <g
                    key={f.id}
                    className={`variable-node${selected ? ' variable-node--selected' : ''}${hoveredNodeId === f.id ? ' variable-node--hover-front' : ''}${searchQuery.trim() && searchDerived.glowVariableIds.has(f.id) ? ' variable-node--search-glow' : ''}${distanceTierClass(selectedLoopHighlight ? null : (selectionGraph?.dist ?? null), f.id, selectedNodeId)}`}
                    opacity={op}
                    style={{ cursor: 'pointer' }}
                    title={`${f.label} · ${f.domain}`}
                    onPointerEnter={() => setHoveredNodeId(f.id)}
                    onPointerLeave={() => setHoveredNodeId(null)}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (selectedLink) {
                        const loops = getLoopsContainingLink(selectedLink.source, selectedLink.target)
                        if (loops.length === 1) {
                          beginExitToAtlasIfLoopLink()
                        } else {
                          syncLayoutToDefaultAtlas()
                        }
                      }
                      setHighlightedSubVariableId(null)
                      setSelectedLayer3Id(null)
                      setExpandedSubVariableParentId((prev) => (prev && prev !== f.id ? null : prev))
                      setSelectedNodeId(f.id)
                      setSelectedLink(null)
                      setSelectedLoopId(null)
                      setSelectedDomainName(null)
                      setSelectedDomainLink(null)
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      const subs = f.subVariables
                      if (!subs?.length) return
                      setHighlightedSubVariableId(null)
                      setSelectedLayer3Id(null)
                      setExpandedSubVariableParentId((prev) => (prev === f.id ? null : f.id))
                      setSelectedNodeId(f.id)
                      setSelectedLink(null)
                      setSelectedLoopId(null)
                      setSelectedDomainName(null)
                      setSelectedDomainLink(null)
                    }}
                  >
                    {(simWarm || simCool) && (() => {
                      /**
                       * Mono encoding is purely diagrammatic:
                       *   positive → solid ring, slightly thicker stroke
                       *   negative → dashed ring, slightly thinner stroke
                       * Magnitude still drives ring radius + base width in both modes.
                       */
                      const ringR = (rCore + 5 + mag * 7) * invScreen
                      const baseW = 1.15 + mag * 2.2
                      const monoExtraW = isMonochromeMode ? (simWarm ? 0.55 : -0.15) : 0
                      const ringW = (baseW + monoExtraW) * invScreen
                      const dash = getSimRingDash(simWarm, isMonochromeMode, invScreen)
                      return (
                        <circle
                          className="variable-node-sim-ring"
                          cx={p.x}
                          cy={p.y}
                          r={ringR}
                          fill="none"
                          stroke={getSimRingStroke(simWarm, mag, isMonochromeMode)}
                          strokeWidth={ringW}
                          strokeDasharray={dash}
                        />
                      )
                    })()}
                    {expandedSubVariableParentId === f.id && (f.subVariables?.length ?? 0) > 0 ? (
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r={(rCore + 10 + mag * 6) * invScreen}
                        fill="none"
                        stroke={getExpandedParentRingStroke(isMonochromeMode)}
                        strokeWidth={1.45 * invScreen}
                        pointerEvents="none"
                      />
                    ) : null}
                    {ringGlow && (
                      <circle
                        className="variable-node-glow"
                        cx={p.x}
                        cy={p.y}
                        r={(r + 5) * invScreen}
                        fill="none"
                        stroke={getRingGlowStroke(selected, inSelectedLoop, isMonochromeMode)}
                        strokeWidth={(selected ? 2.6 : inSelectedLoop ? 2.1 : 1.75) * invScreen}
                      />
                    )}
                    <circle
                      className="variable-node-core"
                      cx={p.x}
                      cy={p.y}
                      r={rDraw}
                      fill={fill}
                      style={{
                        stroke: getVariableCoreStroke(selected, simWarm, simCool, mag, isMonochromeMode),
                        strokeWidth: coreStrokeW,
                      }}
                    />
                    {showLabel ? (() => {
                      /** Active-path labels stay full opacity; default-explore labels follow tier hierarchy. */
                      const isActivePathLabel =
                        selected ||
                        hoveredNodeId === f.id ||
                        Boolean(selectedLoopHighlight?.nodes.has(f.id)) ||
                        Boolean(linkHighlightNodes?.has(f.id)) ||
                        (selectedLink &&
                          (selectedLink.source === f.id || selectedLink.target === f.id))
                      const colorOpacity = isActivePathLabel
                        ? 1
                        : getVariableLabelColorOpacity(
                            variableImportanceOpacity.get(f.id) ?? 0.12,
                            hoveredNodeId === f.id,
                          )
                      return (
                      <g
                        className="variable-label-wrap"
                        transform={`translate(${p.x + loff.ox}, ${p.y + loff.oy + (rCore + 11) * invScreen}) scale(${invScreen})`}
                        opacity={
                          isMonochromeMode && monoPresentationFocus && !monoLoopCallout
                            ? MONO_PRES_BG
                            : undefined
                        }
                      >
                        <text
                          x={0}
                          y={0}
                          textAnchor="middle"
                          dominantBaseline="central"
                          className={`variable-label${
                            isMonochromeMode
                              ? ` variable-label--mono-tier${monoLoopCallout ? ' variable-label--mono-loop-callout' : ''}`
                              : hoveredNodeId === f.id
                                ? ' variable-label--emphasis'
                                : ''
                          }`}
                          fill={
                            isMonochromeMode
                              ? monoLoopCallout
                                ? '#111111'
                                : monoVarLbl.fill
                              : getLabelFill(isMonochromeMode, hoveredNodeId === f.id)
                          }
                          opacity={
                            isMonochromeMode
                              ? monoLoopCallout
                                ? 0.92
                                : isActivePathLabel
                                  ? Math.max(monoVarLbl.opacity, 0.92)
                                  : monoVarLbl.opacity
                              : colorOpacity
                          }
                          style={{
                            fontWeight: isMonochromeMode
                              ? monoLoopCallout
                                ? 800
                                : monoVarLbl.fontWeight
                              : isActivePathLabel
                                ? 600
                                : undefined,
                          }}
                        >
                          {f.label}
                        </text>
                      </g>
                      )
                    })() : null}
                  </g>
                )
              })}
            </g>

            {microLinkSegments.length > 0 ? (
              <g className="atlas-micro-links" pointerEvents="none">
                {microLinkSegments.map(({ key, L, p0, p1 }) => (
                  <line
                    key={key}
                    x1={p0.x}
                    y1={p0.y}
                    x2={p1.x}
                    y2={p1.y}
                    stroke={getMicroLinkStroke(L.sign, isMonochromeMode)}
                    strokeWidth={0.78 * invScreen}
                    strokeDasharray={L.sign >= 0 ? undefined : `${3 * invScreen} ${2 * invScreen}`}
                  />
                ))}
              </g>
            ) : null}

            {ghostMicroEndpoints.length > 0 ? (
              <g className="atlas-micro-ghosts" pointerEvents="none" aria-hidden="true">
                {ghostMicroEndpoints.map(([id, pos]) => {
                  const gs = getGhostMicroStyle(isMonochromeMode)
                  return (
                  <circle
                    key={`ghost-${id}`}
                    cx={pos.x}
                    cy={pos.y}
                    r={4.2 * invScreen}
                    fill={gs.fill}
                    stroke={gs.stroke}
                    strokeWidth={0.65 * invScreen}
                  />
                  )
                })}
              </g>
            ) : null}

            {expandedSubLayout ? (
              <g className="atlas-sub-indicators" pointerEvents="auto">
                {expandedSubLayout.items.map((sub) => {
                  const pp = expandedSubLayout.parentPos
                  const parentFactor = ALL_FACTORS.find((x) => x.id === expandedSubLayout.parentId)
                  const domainFill = getNodeColor(
                    parentFactor?.domain,
                    DOMAIN_COLORS,
                    DOMAIN_DATA_NAMES,
                    isMonochromeMode,
                  )
                  const pr = variableRadii.get(expandedSubLayout.parentId) ?? 7
                  const rSub = pr * SUB_INDICATOR_R_SCALE * invScreen
                  const hi = highlightedSubVariableId === sub.id || selectedLayer3Id === sub.id
                  return (
                    <g key={`sub-${sub.id}`} style={{ cursor: 'pointer' }}>
                      <line
                        x1={pp.x}
                        y1={pp.y}
                        x2={sub.x}
                        y2={sub.y}
                        stroke={getMicroRadialStroke(isMonochromeMode)}
                        strokeWidth={0.85 * invScreen}
                        pointerEvents="none"
                      />
                      <circle
                        cx={sub.x}
                        cy={sub.y}
                        r={rSub}
                        fill={domainFill}
                        opacity={0.72}
                        style={{
                          stroke: getSubVariableStroke(hi, isMonochromeMode),
                          strokeWidth: (hi ? 2.1 : 1.15) * invScreen,
                        }}
                        onClick={(e) => {
                          e.stopPropagation()
                          if (selectedLink) {
                            const loops = getLoopsContainingLink(selectedLink.source, selectedLink.target)
                            if (loops.length === 1) beginExitToAtlasIfLoopLink()
                            else syncLayoutToDefaultAtlas()
                          }
                          setSelectedNodeId(expandedSubLayout.parentId)
                          setExpandedSubVariableParentId(expandedSubLayout.parentId)
                          setHighlightedSubVariableId(sub.id)
                          setSelectedLayer3Id(sub.id)
                          setSelectedLink(null)
                          setSelectedLoopId(null)
                          setSelectedDomainName(null)
                          setSelectedDomainLink(null)
                        }}
                      />
                      {labelVisibilityMode !== 'off' ? (() => {
                        const subOff = subLabelLayout.offsets.get(sub.id) ?? { ox: 0, oy: 0 }
                        const isCallout = subLabelLayout.callouts?.has(sub.id)
                        /** Sub-label center in graph space (offset is relative to base anchor below sub). */
                        const lcx = sub.x + subOff.ox
                        const lcy = sub.y + rSub + 7 * invScreen + subOff.oy
                        return (
                          <>
                            {isCallout ? (() => {
                              const vx = lcx - sub.x
                              const vy = lcy - sub.y
                              const vlen = Math.hypot(vx, vy)
                              const startR = rSub + 0.8 * invScreen
                              const endGap = 4 * invScreen
                              if (vlen <= startR + endGap + 1 * invScreen) return null
                              const ux = vx / vlen
                              const uy = vy / vlen
                              const ssx = sub.x + ux * startR
                              const ssy = sub.y + uy * startR
                              const sex = lcx - ux * endGap
                              const sey = lcy - uy * endGap
                              return (
                                <line
                                  x1={ssx}
                                  y1={ssy}
                                  x2={sex}
                                  y2={sey}
                                  stroke={getCalloutStroke(isMonochromeMode, hi)}
                                  strokeWidth={0.7 * invScreen}
                                  strokeDasharray={`${1.5 * invScreen} ${2.5 * invScreen}`}
                                  strokeLinecap="butt"
                                  opacity={isMonochromeMode ? (hi ? 0.55 : 0.45) : hi ? 0.6 : 0.5}
                                  pointerEvents="none"
                                />
                              )
                            })() : null}
                            <g
                              transform={`translate(${lcx}, ${lcy}) scale(${invScreen})`}
                              pointerEvents="none"
                            >
                              <text
                                x={0}
                                y={0}
                                textAnchor="middle"
                                dominantBaseline="central"
                                className={`variable-label${isMonochromeMode ? ' variable-label--mono-tier-sub' : ''}`}
                                fill={getSubVariableLabelFill(isMonochromeMode)}
                                opacity={isMonochromeMode ? 0.88 : 0.92}
                                style={{ fontSize: isMonochromeMode ? '10.75px' : '10.5px' }}
                              >
                                {sub.label}
                              </text>
                            </g>
                          </>
                        )
                      })() : null}
                    </g>
                  )
                })}
              </g>
            ) : null}
              </>
            ) : null}
            </g>
          </svg>
        </main>

        <aside className="inspect-panel" aria-label="Inspection">
          <div className="inspect-panel-scroll">
          {!nodeInspection &&
          !linkInspection &&
          !selectedLoopId &&
          !domainLinkPanel &&
          !domainNodePanel ? (
            <p className="inspect-placeholder">
              {viewMode === 'domains'
                ? 'Click a domain halo or a domain-level link, or pick a loop from the registry below.'
                : 'Click a variable, link, or a loop in the registry below to inspect the causal model.'}
            </p>
          ) : linkInspection ? (
            <>
              <p className="inspect-kicker">Directed relationship</p>
              <h2 className="inspect-title inspect-title--link">
                {linkInspection.sourceLabel}
                <span className="inspect-arrow"> → </span>
                {linkInspection.targetLabel}
              </h2>
                  <p className="inspect-recurrence">
                Arc recurrence: {linkInspection.loopRecurrenceCount ?? 0} loop(s) · baseline weight{' '}
                {linkInspection.recurrenceWeight.toFixed(2)}
              </p>
              {linkInspection.supportingMicroLinks.length > 0 ? (
                <section className="inspect-section">
                  <h3 className="inspect-h">Supporting micro-links</h3>
                  <p className="inspect-sim-hint">
                    Pilot Layer 3 operative links that roll up to this Layer 2 relationship (same directed pair).
                  </p>
                  <ul className="inspect-connected">
                    {linkInspection.supportingMicroLinks.map((ml) => (
                      <li key={`${ml.source}->${ml.target}`}>
                        <span className="inspect-loop-link-pair">
                          {labelForMicroOrFactorId(ml.source)} → {labelForMicroOrFactorId(ml.target)}
                        </span>{' '}
                        <span className={`edge-sign edge-sign--${ml.sign >= 0 ? 'pos' : 'neg'}`}>
                          {ml.sign >= 0 ? '+' : '−'}
                        </span>
                        <span className="inspect-sim-dim">
                          {' '}
                          · strength {ml.strength ?? 1} · {ml.relationType ?? 'link'}
                        </span>
                        {ml.summary ? (
                          <p className="inspect-empty" style={{ marginTop: '0.35rem', marginBottom: 0 }}>
                            {ml.summary}
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              <section className="inspect-section">
                <h3 className="inspect-h">Loops containing this arc</h3>
                {linkInspection.loopsDetail.length === 0 ? (
                  <p className="inspect-empty">No loop in the model defines this exact arc.</p>
                ) : (
                  <ul className="related-loops-list">
                    {linkInspection.loopsDetail.map((block) => (
                      <li key={block.id}>
                        <button
                          type="button"
                          className={`related-loop-row${selectedLoopId === block.id ? ' related-loop-row--active' : ''}`}
                          title={
                            block.sourceGroup
                              ? `${SOURCE_GROUP_LABEL[block.sourceGroup] ?? block.sourceGroup}`
                              : undefined
                          }
                          onClick={() => selectRelatedLoop(block.id)}
                        >
                          <span className="related-loop-row__id">{block.id}</span>
                          <span className="related-loop-row__title">{block.title}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              {loopInspection && selectedLoopId ? (
                <LoopFocusInspect
                  inspection={loopInspection}
                  backLabel="Back to selected link"
                  onBack={() => setSelectedLoopId(null)}
                />
              ) : null}
              <section className="inspect-section inspect-section--sim">
                <h3 className="inspect-h">Simulation (V2) — this link</h3>
                <p className="inspect-sim-meta">
                  <span className="inspect-sim-dim">Source</span> {linkInspection.sourceLabel}
                  <span className="inspect-sim-dim"> → </span>
                  {linkInspection.targetLabel}
                </p>
                <p className="inspect-sim-meta">
                  Sign:{' '}
                  <span className={linkInspection.sign >= 0 ? 'edge-sign edge-sign--pos' : 'edge-sign edge-sign--neg'}>
                    {linkInspection.sign >= 0 ? '+' : '−'}
                  </span>
                  <span className="inspect-sim-dim">
                    {' '}
                    · Recurrence weight {linkInspection.recurrenceWeight.toFixed(2)} (from graph)
                  </span>
                </p>
                <p className="inspect-sim-meta inspect-sim-meta--tight">
                  <span className="inspect-sim-dim">Model avg link strength (data, reference):</span>{' '}
                  {linkInspection.modelAvgStrength.toFixed(2)}
                </p>
                <label className="inspect-slider-label" htmlFor="link-manual-mult-slider">
                  Manual multiplier: {linkInspection.manualMultiplier.toFixed(2)}
                </label>
                <input
                  id="link-manual-mult-slider"
                  className="inspect-slider"
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={linkInspection.manualMultiplier}
                  onChange={(e) =>
                    setLinkManualMultiplier(
                      linkInspection.sourceId,
                      linkInspection.targetId,
                      Number(e.target.value),
                    )
                  }
                />
                <p className="inspect-sim-value inspect-sim-value--inline">
                  Final propagation weight:{' '}
                  <strong>{linkInspection.finalWeight.toFixed(3)}</strong>
                  <span className="inspect-sim-dim"> = recurrence × multiplier</span>
                </p>
              </section>
            </>
          ) : domainLinkPanel ? (
            <>
              <p className="inspect-kicker">Systemic domain pair</p>
              <h2 className="inspect-title inspect-title--link">
                {DOMAIN_UPPER[domainLinkPanel.agg.domainA] || domainLinkPanel.agg.domainA}
                <span className="inspect-arrow"> ⇄ </span>
                {DOMAIN_UPPER[domainLinkPanel.agg.domainB] || domainLinkPanel.agg.domainB}
              </h2>
              <p className="inspect-recurrence">
                Normalized field weight: <strong>{domainLinkPanel.agg.normWeight.toFixed(2)}</strong> · raw{' '}
                {domainLinkPanel.agg.rawWeight.toFixed(2)} · L2 Σ rw {domainLinkPanel.agg.linkWeightSum.toFixed(2)} ·
                loop boost {domainLinkPanel.agg.loopRecurrenceScore.toFixed(2)} · L2 links{' '}
                <strong>{domainLinkPanel.agg.supportCount}</strong>
              </p>
              {domainLinkPanel.agg.directionalHint && domainLinkPanel.agg.netTargetDomain ? (
                <p className="inspect-sim-hint">
                  Net directed mass favors{' '}
                  <strong>{DOMAIN_UPPER[domainLinkPanel.agg.netTargetDomain]}</strong> (bias{' '}
                  {(domainLinkPanel.agg.directionalBias * 100).toFixed(0)}% · arrow on diagram when strong).
                </p>
              ) : (
                <p className="inspect-sim-hint">Bidirectional balance: no arrow on this pair.</p>
              )}
              <p className="inspect-sim-hint">
                Polarity style:{' '}
                <strong>
                  {domainLinkPanel.agg.dominantKind === 'mixed'
                    ? 'mixed (dotted)'
                    : domainLinkPanel.agg.dominantKind === 'negative'
                      ? 'mostly negative (dashed)'
                      : 'mostly positive (solid)'}
                </strong>
              </p>
              <section className="inspect-section">
                <h3 className="inspect-h">Top variable-level links</h3>
                <ul className="inspect-connected">
                  {domainLinkPanel.topSupporting.map((s) => (
                    <li key={`${s.source}->${s.target}`}>
                      <span className="inspect-loop-link-pair">
                        {factorLabelById[s.source] || s.source} → {factorLabelById[s.target] || s.target}
                      </span>{' '}
                      <span className={`edge-sign edge-sign--${s.sign >= 0 ? 'pos' : 'neg'}`}>
                        {s.sign >= 0 ? '+' : '−'}
                      </span>
                      <span className="inspect-sim-dim"> · rw {s.recurrenceWeight.toFixed(2)}</span>
                    </li>
                  ))}
                </ul>
              </section>
              <section className="inspect-section">
                <h3 className="inspect-h">Strongest related causal loops</h3>
                {domainLinkPanel.loopScores.length === 0 ? (
                  <p className="inspect-empty">No registry loops overlap these directed pairs.</p>
                ) : (
                  <ul className="related-loops-list">
                    {domainLinkPanel.loopScores.map(({ loop, hits }) => (
                      <li key={loop.id}>
                        <button
                          type="button"
                          className={`related-loop-row${selectedLoopId === loop.id ? ' related-loop-row--active' : ''}`}
                          title={
                            loop.sourceGroup
                              ? `${SOURCE_GROUP_LABEL[loop.sourceGroup] ?? loop.sourceGroup}`
                              : undefined
                          }
                          onClick={() => selectRelatedLoop(loop.id)}
                        >
                          <span className="related-loop-row__id">{loop.id}</span>
                          <span className="related-loop-row__title">
                            {loop.title}
                            <span className="inspect-sim-dim"> · {hits} edge overlap</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : domainNodePanel ? (
            <>
              <p className="inspect-kicker">Domain</p>
              <h2 className="inspect-title">{domainNodePanel.upper}</h2>
              <p className="inspect-empty" style={{ marginTop: '0.35rem' }}>
                Systemic field view: every domain pair stays visible as a weighted tie (weak ties are faint). Variable
                relationships are unchanged in data — this is an abstraction layer only.
              </p>
              <section className="inspect-section">
                <h3 className="inspect-h">Top variables in this domain</h3>
                {domainNodePanel.varsInDomain.length === 0 ? (
                  <p className="inspect-empty">No variables mapped to this domain.</p>
                ) : (
                  <ul className="inspect-connected">
                    {domainNodePanel.varsInDomain.map((f) => (
                      <li key={f.id}>
                        <button
                          type="button"
                          className="related-loop-row"
                          style={{
                            textAlign: 'left',
                            width: '100%',
                            border: 'none',
                            background: 'transparent',
                            padding: 0,
                            cursor: 'pointer',
                          }}
                          onClick={() => pickVariableFromSearch(f.id)}
                        >
                          {f.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              {domainNodePanel.intraStats ? (
                <section className="inspect-section">
                  <h3 className="inspect-h">Within-domain ties (Layer 2 only)</h3>
                  <p className="inspect-recurrence">
                    <strong>{domainNodePanel.intraStats.supportCount}</strong> variable-level links inside this domain ·
                    avg rw {domainNodePanel.intraStats.avgRecurrence.toFixed(2)}
                  </p>
                  <p className="inspect-sim-hint" style={{ marginTop: '0.35rem', marginBottom: 0 }}>
                    Not drawn as a domain self-loop — intra-domain feedback stays in Variable View.
                  </p>
                </section>
              ) : null}
              <section className="inspect-section">
                <h3 className="inspect-h">Connections to every other domain</h3>
                <p className="inspect-sim-hint" style={{ marginTop: 0 }}>
                  Sorted by systemic field strength (normalized). Weak ties remain as background in the diagram.
                </p>
                <ul className="inspect-connected">
                  {domainNodePanel.neighborEdges.map((e) => {
                    const other = e.domainA === domainNodePanel.dom ? e.domainB : e.domainA
                    return (
                      <li key={e.key}>
                        <button
                          type="button"
                          className="related-loop-row"
                          style={{
                            textAlign: 'left',
                            width: '100%',
                            border: 'none',
                            background: 'transparent',
                            padding: 0,
                            cursor: 'pointer',
                          }}
                          onClick={() => {
                            setSelectedDomainLink({
                              key: e.key,
                              sourceDomain: e.domainA,
                              targetDomain: e.domainB,
                            })
                            setSelectedDomainName(null)
                          }}
                        >
                          ⇄ {DOMAIN_UPPER[other] || other}
                          <span className="inspect-sim-dim">
                            {' '}
                            · w {e.normWeight.toFixed(2)} · L2 Σ {e.linkWeightSum.toFixed(2)}
                            {e.supportCount ? ` · ${e.supportCount} arcs` : ''}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </section>
              <section className="inspect-section">
                <h3 className="inspect-h">All other domains</h3>
                {domainNodePanel.relatedDomains.length === 0 ? (
                  <p className="inspect-empty">No adjacent domains in the rollup graph.</p>
                ) : (
                  <ul className="inspect-connected">
                    {domainNodePanel.relatedDomains.map((d) => (
                      <li key={d}>
                        <button
                          type="button"
                          className="related-loop-row"
                          style={{
                            textAlign: 'left',
                            width: '100%',
                            border: 'none',
                            background: 'transparent',
                            padding: 0,
                            cursor: 'pointer',
                          }}
                          onClick={() => {
                            setSelectedDomainName(d)
                            setSelectedDomainLink(null)
                          }}
                        >
                          {DOMAIN_UPPER[d] || d}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : nodeInspection ? (
            <>
              <h2 className="inspect-title">{nodeInspection.label}</h2>
              <p className="inspect-domain">{nodeInspection.domainUpper}</p>

              {layer3Detail && layer3Detail.v.parentId === selectedNodeId ? (
                <section className="inspect-section">
                  <h3 className="inspect-h">Micro-variable (Layer 3)</h3>
                  <p className="inspect-title" style={{ fontSize: '1.05rem', marginBottom: '0.35rem' }}>
                    {layer3Detail.v.label}
                  </p>
                  <p className="inspect-empty">{layer3Detail.v.description}</p>
                  <h4 className="inspect-h" style={{ fontSize: '0.82rem', marginTop: '0.75rem' }}>
                    Evidence (Layer 4)
                  </h4>
                  {layer3Detail.v.evidence?.length ? (
                    <ul className="inspect-connected">
                      {layer3Detail.v.evidence.map((ev, i) => (
                        <li key={`ev-${i}`}>
                          <span className="inspect-sim-dim">{ev.type}</span>: {ev.note}
                          <p className="inspect-sim-dim" style={{ marginTop: '0.2rem', marginBottom: 0 }}>
                            {ev.sourceHint}
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="inspect-empty">No evidence notes.</p>
                  )}
                  <h4 className="inspect-h" style={{ fontSize: '0.82rem', marginTop: '0.65rem' }}>
                    Outgoing micro-links
                  </h4>
                  {layer3Detail.v.links?.length ? (
                    <ul className="inspect-connected">
                      {layer3Detail.v.links.map((lk, i) => (
                        <li key={`out-${i}`}>
                          → {labelForMicroOrFactorId(lk.target)}{' '}
                          <span className={`edge-sign edge-sign--${lk.sign >= 0 ? 'pos' : 'neg'}`}>
                            {lk.sign >= 0 ? '+' : '−'}
                          </span>
                          <span className="inspect-sim-dim">
                            {' '}
                            · {lk.strength ?? 1} · {lk.summary || lk.relationType || ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="inspect-empty">None.</p>
                  )}
                  <h4 className="inspect-h" style={{ fontSize: '0.82rem', marginTop: '0.65rem' }}>
                    Incoming micro-links
                  </h4>
                  {layer3Detail.incoming.length ? (
                    <ul className="inspect-connected">
                      {layer3Detail.incoming.map((lk, i) => (
                        <li key={`in-${i}`}>
                          {labelForMicroOrFactorId(lk.source)} →{' '}
                          <span className={`edge-sign edge-sign--${lk.sign >= 0 ? 'pos' : 'neg'}`}>
                            {lk.sign >= 0 ? '+' : '−'}
                          </span>
                          <span className="inspect-sim-dim"> · {lk.summary || ''}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="inspect-empty">None.</p>
                  )}
                </section>
              ) : null}

              {nodeInspection.hasSubVariables ? (
                <section className="inspect-section">
                  <h3 className="inspect-h">Micro-variables (Layer 3)</h3>
                  <p className="inspect-sim-hint">
                    Double-click this variable on the graph to expand operative micro-variables and their links.
                  </p>
                  {expandedSubVariableParentId === selectedNodeId ? (
                    <>
                      <button
                        type="button"
                        className="btn-sim btn-sim--secondary"
                        onClick={() => {
                          setExpandedSubVariableParentId(null)
                          setHighlightedSubVariableId(null)
                          setSelectedLayer3Id(null)
                        }}
                      >
                        Collapse micro-variables
                      </button>
                      <ul className="inspect-connected" style={{ marginTop: '0.65rem' }}>
                        {nodeInspection.subVariables.map((sub) => (
                          <li
                            key={sub.id}
                            style={
                              highlightedSubVariableId === sub.id
                                ? { borderLeft: '3px solid rgba(251,191,36,0.75)', paddingLeft: '0.5rem' }
                                : undefined
                            }
                          >
                            <strong>{sub.label}</strong>
                            {sub.evidence?.[0] ? (
                              <span className="inspect-sim-dim"> · {sub.evidence[0].type}</span>
                            ) : null}
                            <p className="inspect-empty" style={{ marginTop: '0.35rem', marginBottom: 0 }}>
                              {sub.description}
                            </p>
                            {sub.evidence?.map((ev, j) => (
                              <p key={`evl-${sub.id}-${j}`} className="inspect-sim-dim" style={{ marginTop: '0.25rem', marginBottom: 0 }}>
                                {ev.note} ({ev.sourceHint})
                              </p>
                            ))}
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <ul className="inspect-connected">
                      {nodeInspection.subVariables.map((sub) => (
                        <li
                          key={sub.id}
                          style={
                            highlightedSubVariableId === sub.id
                              ? { borderLeft: '3px solid rgba(251,191,36,0.75)', paddingLeft: '0.5rem' }
                              : undefined
                          }
                        >
                          {sub.label}
                          {sub.evidence?.[0] ? (
                            <span className="inspect-sim-dim"> · {sub.evidence[0].type}</span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ) : null}

              <section className="inspect-section">
                <h3 className="inspect-h">Connected variables</h3>
                {nodeInspection.connectedVariables.length === 0 ? (
                  <p className="inspect-empty">No adjacent factors in the aggregated graph.</p>
                ) : (
                  <ul className="inspect-connected">
                    {nodeInspection.connectedVariables.map((lab) => (
                      <li key={lab}>{lab}</li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="inspect-section">
                <h3 className="inspect-h">Causal loops (registry)</h3>
                {nodeInspection.loopsDetail.length === 0 ? (
                  <p className="inspect-empty">No registered loop contains this variable.</p>
                ) : (
                  <ul className="related-loops-list">
                    {nodeInspection.loopsDetail.map((block) => (
                      <li key={block.id}>
                        <button
                          type="button"
                          className={`related-loop-row${selectedLoopId === block.id ? ' related-loop-row--active' : ''}`}
                          title={
                            block.sourceGroup
                              ? `${SOURCE_GROUP_LABEL[block.sourceGroup] ?? block.sourceGroup}`
                              : undefined
                          }
                          onClick={() => selectRelatedLoop(block.id)}
                        >
                          <span className="related-loop-row__id">{block.id}</span>
                          <span className="related-loop-row__title">{block.title}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              {loopInspection && selectedLoopId ? (
                <LoopFocusInspect
                  inspection={loopInspection}
                  backLabel="Back to selected variable"
                  onBack={() => setSelectedLoopId(null)}
                />
              ) : null}

              <section className="inspect-section inspect-section--sim">
                <h3 className="inspect-h">Simulation (V2)</h3>
                <p className="inspect-sim-value">
                  Simulated total: <strong>{nodeInspection.simTotal.toFixed(2)}</strong>
                  <span className="inspect-sim-dim"> (direct adjustment {nodeInspection.simIntrinsicOnly.toFixed(2)})</span>
                </p>
                <p className="inspect-sim-hint">
                  +/− change this variable by 1. Effects accumulate until you reset the simulation or this
                  variable.
                </p>
                <div className="inspect-sim-actions">
                  <button
                    type="button"
                    className="btn-sim"
                    aria-label="Decrease variable by one"
                    onClick={() => adjustIntrinsic(selectedNodeId, -1)}
                  >
                    −
                  </button>
                  <button
                    type="button"
                    className="btn-sim"
                    aria-label="Increase variable by one"
                    onClick={() => adjustIntrinsic(selectedNodeId, 1)}
                  >
                    +
                  </button>
                  <button
                    type="button"
                    className="btn-sim btn-sim--secondary"
                    onClick={() => resetVariableIntrinsic(selectedNodeId)}
                  >
                    Reset this variable
                  </button>
                </div>
              </section>

              <section className="inspect-section">
                <h3 className="inspect-h">Top affected variables (elsewhere)</h3>
                {nodeTopPropagationRows.length === 0 ? (
                  <p className="inspect-empty">
                    No propagated effect to other variables yet. Use +/− here or on other variables, or adjust
                    link multipliers.
                  </p>
                ) : (
                  <>
                    <ul className="inspect-sim-affected">
                      {nodeTopPropagationRows.map((row) => {
                        const isPos = row.total >= 0
                        return (
                          <li
                            key={row.id}
                            className={`inspect-sim-affected-row inspect-sim-affected-row--${isPos ? 'pos' : 'neg'}`}
                            title={isPos ? 'Net positive' : 'Net negative'}
                          >
                            <span className="inspect-sim-affected-label">{row.label}</span>
                            <span className="inspect-sim-affected-val">{row.total.toFixed(2)}</span>
                          </li>
                        )
                      })}
                    </ul>
                    {isMonochromeMode ? (
                      <div className="inspect-sim-legend" aria-label="Monochrome simulation legend">
                        <span className="inspect-sim-legend__title">Monochrome key</span>
                        <span className="inspect-sim-legend__row">
                          <svg
                            className="inspect-sim-legend__swatch"
                            width="22"
                            height="14"
                            viewBox="0 0 22 14"
                            aria-hidden="true"
                          >
                            <circle cx="11" cy="7" r="5" fill="none" stroke="#111111" strokeWidth="1.6" />
                          </svg>
                          <span>Solid ring · positive increase</span>
                        </span>
                        <span className="inspect-sim-legend__row">
                          <svg
                            className="inspect-sim-legend__swatch"
                            width="22"
                            height="14"
                            viewBox="0 0 22 14"
                            aria-hidden="true"
                          >
                            <circle
                              cx="11"
                              cy="7"
                              r="5"
                              fill="none"
                              stroke="#444444"
                              strokeWidth="1.2"
                              strokeDasharray="2.4 1.8"
                            />
                          </svg>
                          <span>Dashed ring · negative decrease</span>
                        </span>
                        <span className="inspect-sim-legend__row">
                          <svg
                            className="inspect-sim-legend__swatch"
                            width="34"
                            height="14"
                            viewBox="0 0 34 14"
                            aria-hidden="true"
                          >
                            <circle cx="9" cy="7" r="3" fill="none" stroke="#111111" strokeWidth="1.1" />
                            <circle cx="25" cy="7" r="6" fill="none" stroke="#111111" strokeWidth="1.7" />
                          </svg>
                          <span>Ring size · effect magnitude</span>
                        </span>
                      </div>
                    ) : null}
                  </>
                )}
              </section>

            </>
          ) : loopInspection ? (
            <LoopFocusInspect
              inspection={loopInspection}
              backLabel="Clear loop selection"
              onBack={() => setSelectedLoopId(null)}
            />
          ) : null}
          </div>
          <section className="loop-registry" aria-label="Loop registry">
            <h3 className="loop-registry__title">Loop registry</h3>
            <ul className="loop-registry__list">
              {CAUSAL_LOOPS.map((loop) => (
                <li key={loop.id}>
                  <button
                    type="button"
                    className={`loop-registry__btn${selectedLoopId === loop.id ? ' loop-registry__btn--active' : ''}${searchQuery.trim() && searchDerived.registryLoopIds.has(loop.id) ? ' loop-registry__btn--search-hit' : ''}`}
                    title={
                      loop.sourceGroup
                        ? `${SOURCE_GROUP_LABEL[loop.sourceGroup] ?? loop.sourceGroup}`
                        : undefined
                    }
                    onClick={() => selectLoopFromRegistry(loop.id)}
                  >
                    <span className="loop-registry__badges">
                      {loop.sourceGroup ? (
                        <span
                          className="loop-registry__badge loop-registry__badge--sg"
                          data-sg={loop.sourceGroup}
                        >
                          [{SOURCE_GROUP_BADGE[loop.sourceGroup] ?? loop.sourceGroup}]
                        </span>
                      ) : null}
                      <span className="loop-registry__badge loop-registry__badge--meta">
                        [{loop.type}]
                      </span>
                      <span className="loop-registry__badge loop-registry__badge--meta">
                        [U{loop.urgency}]
                      </span>
                      <span className="loop-registry__badge loop-registry__badge--meta">
                        [{loopRegistryConfidenceAbbrev(loop.confidence)}]
                      </span>
                    </span>
                    <span className="loop-registry__body">
                      <span className="loop-registry__id">{loop.id}</span>
                      <span className="loop-registry__label">{loop.title}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>

      <footer className="domain-legend" aria-label="Domain colors">
        {DOMAIN_ORDER.map(([upper, dataName]) => (
          <span key={upper} className="legend-item">
            <span
              className="legend-swatch"
              style={{
                background: getNodeColor(dataName, DOMAIN_COLORS, DOMAIN_DATA_NAMES, isMonochromeMode),
              }}
            />
            {upper}
          </span>
        ))}
      </footer>
    </div>
  )
}
