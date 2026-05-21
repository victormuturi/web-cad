# Causal Loop Diagram × Hex Grid Integration — Implementation Plan

## Overview

Connect the four porosity analyses (physical, visual, programmatic, softness) to named
CLD nodes from the diagram. Each hex receives not just a raw score but a **CLD node
decomposition**: how much of its score comes from each causal pathway. This drives:

1. **Hex fill colour** — unchanged (driven by active mode's aggregate score).
2. **Hex tooltip** — shows each CLD node score for this hex, with propagation arrows.
3. **Mid-block inference** — hexes not adjacent to a street but within the site boundary
   receive propagated scores from their neighbours along the CLD edges.

---

## 1. The CLD Graph (Porosity Sub-graph)

Extracted from the user's diagram. Only the nodes that the four analyses can directly
feed are modelled. All others are derived.

```
Nodes
─────
VISUAL_PERM      Visual Permeability        (fed by: visual analysis)
STREET_ACT       Street Activation          (fed by: programmatic / signage)
PED_CONT         Pedestrian Continuity      (fed by: physical road network)
PUB_SPACE        Public-Space Occupation    (fed by: softness / edge openness)
MID_BLOCK        Mid-block Passages         (derived)
BLOCK_EDGE       Block-edge Openings        (derived)
THROUGH_BLOCK    Through-block Routes       (derived)
ZERO_ACCESS      Zero-accessibility         (derived, negative node)
CROSS_BLOCK      Cross-block Permeability   (final output node)

Directed Edges (source → target, polarity, weight)
───────────────────────────────────────────────────
VISUAL_PERM  → MID_BLOCK       +  0.55
VISUAL_PERM  → BLOCK_EDGE      +  0.40
VISUAL_PERM  → STREET_ACT      +  0.30   (feedback reinforcement)
STREET_ACT   → PUB_SPACE       +  0.50
STREET_ACT   → VISUAL_PERM     +  0.25   (feedback: active ground floor → openness)
PED_CONT     → THROUGH_BLOCK   +  0.65
PED_CONT     → ZERO_ACCESS     -  0.45   (good continuity reduces dead ends)
PED_CONT     → MID_BLOCK       +  0.35
PUB_SPACE    → STREET_ACT      +  0.30   (feedback: dwellers attract amenity)
MID_BLOCK    → CROSS_BLOCK     +  0.60
BLOCK_EDGE   → CROSS_BLOCK     +  0.50
THROUGH_BLOCK→ CROSS_BLOCK     +  0.45
ZERO_ACCESS  → CROSS_BLOCK     -  0.70   (dead ends suppress cross-block movement)
```

### Analysis → CLD Node Mapping

| Analysis        | Primary CLD Node | Source Metrics                         |
|-----------------|-----------------|----------------------------------------|
| **visual**      | VISUAL_PERM     | aggregate_score (sky + road openness)  |
| **programmatic**| STREET_ACT      | normalized POI density per hex         |
| **physical**    | PED_CONT        | intersection density + path options    |
| **softness**    | PUB_SPACE       | soft_ratio (soft / (soft + hard))      |

---

## 2. Full Math Specification

### 2.1 Primary Node Scores (direct, per-hex)

```
VISUAL_PERM(h) = gfti_nearest(h)
  where gfti_nearest(h) is the GFTI of the closest GSV sample to hex centroid h

STREET_ACT(h) = min(1, poi_count(h) / max_hex_poi_count)
  poi weight: commercial ×1.0, cultural ×0.85, institutional ×0.60

PED_CONT(h) = roadAdjacency×0.40 + intersectionDensity×0.35 + (1−bottlenecks)×0.25
  (these are the existing seeds already stored in hex properties)

PUB_SPACE(h) = softness_ratio_global × edge_prox(h)
  softness_ratio = soft_count / (soft_count + hard_count)   [from softness analysis]
  edge_prox(h)   = exp(−dist_to_boundary(h) / 30.0)
  → hexes near the site boundary get the full softness signal;
    interior hexes decay exponentially (σ = 30 m)
```

### 2.2 Feedback Resolution (single relaxation pass)

Because VISUAL_PERM ↔ STREET_ACT form a feedback pair, we resolve with one pass
of averaging before propagation (avoids circular dependency):

```
VP₀ = VISUAL_PERM(h)    # from analysis
SA₀ = STREET_ACT(h)     # from analysis

VISUAL_PERM(h) = clamp(VP₀ + SA₀ × 0.25 × 0.5, 0, 1)   # half-weight feedback
STREET_ACT(h)  = clamp(SA₀ + VP₀ × 0.30 × 0.5, 0, 1)
```

### 2.3 Derived Node Scores

```
MID_BLOCK(h)     = clamp(VISUAL_PERM(h)×0.55 + PED_CONT(h)×0.35, 0, 1)
BLOCK_EDGE(h)    = clamp(VISUAL_PERM(h)×0.40, 0, 1)
THROUGH_BLOCK(h) = clamp(PED_CONT(h)×0.65, 0, 1)
ZERO_ACCESS(h)   = clamp(1 − PED_CONT(h)×0.45, 0, 1)

CROSS_BLOCK(h) = clamp(
  MID_BLOCK(h)×0.60
  + BLOCK_EDGE(h)×0.50
  + THROUGH_BLOCK(h)×0.45
  − ZERO_ACCESS(h)×0.70
  , 0, 1)
```

### 2.4 Mid-block Interior Propagation

After computing CLD scores for all data-bearing hexes, propagate to interior hexes:

```
For each hex h with NO direct analysis data (is_inferred = true):
  neighbours = all hexes within 1 ring (≤ 2 × hex_size distance) that HAVE data

  if len(neighbours) == 0:
    all CLD scores = 0   # genuinely isolated, no signal
  else:
    σ = hex_size_m × 1.5
    w_i = exp(−dist(h, nᵢ) / σ)   for each neighbour nᵢ
    W   = Σ w_i

    For each CLD node N:
      N(h) = Σ (N(nᵢ) × w_i) / W

    # Mid-block boost: if cross_block is high in neighbours,
    # then the interior hex likely serves a mid-block function
    mid_block_boost = 1.0 + (CROSS_BLOCK(h) × 0.30)
    MID_BLOCK(h) = clamp(MID_BLOCK(h) × mid_block_boost, 0, 1)

    # Recompute cross-block with updated mid-block
    CROSS_BLOCK(h) = clamp(
      MID_BLOCK(h)×0.60 + BLOCK_EDGE(h)×0.50
      + THROUGH_BLOCK(h)×0.45 - ZERO_ACCESS(h)×0.70, 0, 1)
```

---

## 3. New File: `cldEngine.ts`

```ts
// src/components/lab/map/cldEngine.ts

export interface CLDNodeScores {
  visual_perm:   number;  // 0–1
  street_act:    number;
  ped_cont:      number;
  pub_space:     number;
  mid_block:     number;  // derived
  block_edge:    number;  // derived
  through_block: number;  // derived
  zero_access:   number;  // derived (negative contributor)
  cross_block:   number;  // final output
  is_inferred:   boolean; // true = propagated, not directly measured
}

export interface CLDEngineInput {
  hexFeatures:     GeoJSON.Feature[];  // from turf hexGrid (clipped to site)
  visualSamples:   any[];              // porosityResults.visual.per_image
  pois:            any[];              // porosityResults.programmatic.pois
  physicalHexes:   any[];             // porosityModeScores.physical
  softnessResult:  any;               // porosityResults.softness
  hexSizeM:        number;
}

export function computeHexCLDScores(input: CLDEngineInput): Map<number, CLDNodeScores>
// Returns: Map<hexIndex, CLDNodeScores>
```

---

## 4. HexTooltip Redesign

### New sections (added below existing mode rows):

```
── CAUSAL PATHWAYS ──────────────────────────────

  CROSS-BLOCK PERMEABILITY                  61%
  ████████████░░░░░░░░░░░░  (prominent bar, coloured)

  ↳ Mid-block Passages          60%   [via VP + PC]
  ↳ Block-edge Openings         52%   [via VP]
  ↳ Through-block Routes        70%   [via PC]
  ↳ Zero-accessibility          19%   [suppressing −]

── INPUT NODES ──────────────────────────────────

  Visual Permeability           65%   (visual)
  Street Activation             44%   (programmatic)
  Pedestrian Continuity         81%   (physical)
  Public-Space Occupation       38%   (softness)

  [INFERRED FROM NEIGHBOURS]  ← badge if is_inferred === true
```

- `↳` rows indent by 8px, shown in mode colour at 70% opacity
- Negative contributor (`ZERO_ACCESS`) shown in red with `⊗` prefix
- Tooltip width expands from 220px → 260px to accommodate new section
- Active mode section still expands its own breakdown first (unchanged)

---

## 5. New File: `CldMiniPanel.tsx`

A 180×220px SVG panel, positioned `bottom: 28, right: 260` in porosity mode.

```
Nodes rendered as circles, sized by site-average score:
  VISUAL_PERM  (blue #60a5fa)
  STREET_ACT   (amber #f59e0b)
  PED_CONT     (purple #a78bfa)
  PUB_SPACE    (emerald #34d399)
  MID_BLOCK    (sky #38bdf8)    derived, smaller
  BLOCK_EDGE   (sky #38bdf8)    derived, smaller
  THROUGH_BLOCK(sky #38bdf8)    derived, smaller
  ZERO_ACCESS  (red #ef4444)    derived, smaller
  CROSS_BLOCK  (white #fff)     output, largest

Edges:
  Positive (+): animated dashed line in source colour
  Negative (−): dotted red line with ⊗ at target

Data source for node sizes: siteCLDSummary.site_avg from store
Clicking a node → highlights hexes where that node's score > 0.5
```

---

## 6. Store Additions

```ts
// analysisStore.ts additions

siteCLDSummary: {
  site_avg: CLDNodeScores;
  measured_count: number;
  inferred_count: number;
} | null;

setSiteCLDSummary: (s: typeof siteCLDSummary) => void;
```

CLD scores per-hex are **not** stored globally — they live entirely in the GeoJSON
`properties` of each hex feature returned by `useMemo` in `SitePorosityHexLayer`.
Only the site-wide averages are stored for the mini-panel.

---

## 7. Implementation Order

1. **`cldEngine.ts`** — pure math module. No React, no store. Fully unit-testable.
2. **`analysisStore.ts`** — add `siteCLDSummary` + setter (< 10 lines).
3. **`SitePorosityHexLayer.tsx`** — import `computeHexCLDScores`, call in `useMemo`,
   embed CLD properties into GeoJSON, dispatch `setSiteCLDSummary`.
4. **`HexTooltip.tsx`** — read `p.cld_*` properties, render CLD Pathways section.
5. **`CldMiniPanel.tsx`** — new SVG component reading `siteCLDSummary`.
6. **`ModelMapPreview.tsx`** — mount `<CldMiniPanel />` inside the porosity mode block.

---

> **AWAITING USER APPROVAL — Do not implement until confirmed.**
