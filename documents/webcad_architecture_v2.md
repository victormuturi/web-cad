# WebCAD v2 — Architecture & Cleanup Implementation Plan

> **Directive**: Do not proceed with implementation until explicitly approved.

---

## What the Diagnostic Found (Ground Truth)

### File Size Audit
| File | Lines | Problem |
|---|---|---|
| `backend/main.py` | 3,756 | Monolith: routes, ML streaming, persistence, store — all in one file |
| `src/store/analysisStore.ts` | 4,299 | God-store: color, porosity, city archive, H3, weather, terrain, massing — all merged |
| `src/components/lab/StreetColorAnalysis.tsx` | 3,011 | Engine + UI + export + results in one file |
| `backend/modules/ground_floor_porosity/porosity_service.py` | 1,536 | Network fetch + sampling + GSV + segmentation + scoring all coupled |
| `src/components/UrbanAnalysisLab.tsx` | 1,954 | Workspace socket carrying CLD, session, routing, UI, and module dispatch |
| `backend/urban_analysis_service.py` | 1,500 | OSMnx, POI, GIS, H3, translation — fully monolithic |

### Critical Bottlenecks Identified

**1. Three separate GSV/segmentation caches, not one:**
- `backend/data/sam_retail_images/sam_cache.db` — used by `main.py` segment endpoint AND `StreetFacadeAnalysisModule`
- `backend/data/gsv_cache/` — flat-file cache used by `gsv_service.py` and `modules/color_analysis/gsv_service.py`
- There is a **duplicate** `gsv_service.py` at `backend/gsv_service.py` AND `backend/modules/color_analysis/gsv_service.py`
- Result: Porosity and Color modules can fetch and segment the **same image twice** because their caches don't share a key space

**2. OSMnx vs. OSM Overpass conflation:**
The codebase uses **both** simultaneously with no clear policy:
- `workspace_utils.get_osmnx_graph()` — correct, disk-cached, shared LRU
- Direct `requests.post(overpass-api.de)` — in `analyze_edge_softness()` (porosity), `_fetch_pois()` (street facade), `vision_service.py`, `analyze_programmatic_permeability()`, `airport_planning/data_ingestion.py`
- The Overpass direct calls have **no disk cache**, causing repeat rate-limit hits and timeouts
- `ox.features_from_point` (OSMnx POI fetch) and raw Overpass are called **for the same data** in `porosity_service.py`

**3. H3 is used superficially — not deeply integrated into the DB or data pipeline:**
- `h3_service.py` exists and is well-designed (resolution scales, smooth buckets, adjacency)
- The `Site` table in `database.py` stores only `lat/lng` as floats — **no H3 cell ID column**
- GSV cache (`sam_cache.db`) stores only `lat/lng/heading` — **no H3 key**
- `porosity_causal.py` builds its own `build_hex_adjacency()` using brute-force Euclidean distance instead of H3's native `grid_disk()` neighbor lookup
- `analysisStore.ts` imports `latLngToCell` from h3-js but only uses it in one place (map recenter)
- There is **no H3-keyed lookup** in any DB or cache — spatial queries use raw bounding-box SQL (`lat BETWEEN ? AND ?`), which is slow and imprecise

**4. The Causal Loop Engine is split and confused:**
- `backend/modules/ground_floor_porosity/porosity_causal.py` — the correct, self-contained propagation engine for hex scoring
- `backend/causal_engine.py` (root level, 1.6 KB) — a stub, vestigial
- `src/components/lab/map/cldEngine.ts` — frontend CLD graph engine
- `src/components/lab/map/CldMiniPanel.tsx` — frontend CLD visualization
- `src/data/stimuli/spatial_structure.ts` — hardcoded CLD stimulus data (frontend-only)
- Currently: the CLD only drives **visualization**. The `porosity_causal.py` propagation that actually governs heatmap scores is **not connected** to the frontend CLD graph — they are entirely separate codepaths using the same concepts but no shared schema

**5. `analysisStore.ts` is a single god-store:**
- It manages color analysis state, porosity state, city archive, GIS layers, H3, weather, terrain, massing, road analysis, and workspace navigation — 4,299 lines
- Modules cannot be independently loaded without pulling in the entire store
- There is no module-specific state isolation

**6. Naming: DATUM still lives in 12+ locations:**
- `LandingPage.tsx`, `AppHeader.tsx`, custom events (`datum:map-recenter`, `datum:external-model-attached`), console logs, and comments

**7. `RetailStreetAnalysis` / `StorefrontAnalysisPanel` / `LogisticsModulePanel` / `VerticalTypologyPanel`:**
- All imported into `UrbanAnalysisLab.tsx`
- `RetailStreetAnalysis` import is commented out but left as a note
- `LogisticsModulePanel` and `VerticalTypologyPanel` are rendered in the workspace but have **no backend module counterparts** — they are dormant UI shells
- `StorefrontAnalysisPanel` is rendered but the workspace treats it as an inline sub-panel, not as a registered module

**8. `porosity_service.py` has a broken fallback:**
- `analyze_physical_permeability()` references `site_id` and `_ev()` which are only defined inside `run_porosity_analysis()` — this function **will raise a NameError** if called standalone

**9. `analysis_modules/` vs `modules/` — two separate backend module directories with no clear contract:**
- `analysis_modules/` contains `registry.py`, `street_facade_analysis.py`, `workspace_utils.py`
- `modules/` contains `ground_floor_porosity/`, `color_analysis/`, `street_facade_analysis/` (empty — just a manifest), `informal-logistics-detector/` (just a manifest)
- The Color Analysis module has logic split between `analysis_modules/street_facade_analysis.py` (the real engine) and `modules/color_analysis/` (only a `gsv_service.py` and `orchestrator.py`)

---

## Target Architecture

```
backend/
├── main.py                          # Slim: startup + CORS only (< 100 lines)
├── database.py                      # + h3_cell_id columns
├── routers/                         # NEW — FastAPI routers
│   ├── persistence.py               # Sites, Bookmarks, Folders
│   ├── analysis.py                  # Generic module runner + segment endpoint
│   ├── store.py                     # WebCAD Package Store
│   └── workspace.py                 # Walkshed preview, adjacent streets, grid
├── services/                        # SHARED — model-agnostic
│   ├── segmentation_pipeline.py     # (exists, keep)
│   ├── color_capital_engine.py      # (exists, keep)
│   ├── gsv_service.py               # ONE canonical GSV service (consolidate)
│   ├── gsv_cache.py                 # NEW — unified H3-keyed SQLite cache
│   └── osm_service.py               # NEW — all OSMnx + Overpass, one entry point
├── engines/                         # NEW — core analytical engines
│   └── causal_loop_engine.py        # Extracted from porosity_causal.py, generalized
├── modules/                         # Plugin modules (each self-contained)
│   ├── registry.py                  # (move from analysis_modules/)
│   ├── color_analysis/              # Color / Street Facade module
│   │   ├── __init__.py
│   │   ├── manifest.json
│   │   ├── module.py                # Thin runner (run() generator)
│   │   ├── walkshed.py              # Walkshed + sampling logic
│   │   └── geojson_builder.py      # Output builder
│   ├── porosity/                    # Ground Floor Porosity module
│   │   ├── __init__.py
│   │   ├── manifest.json
│   │   ├── module.py                # Thin runner
│   │   ├── network.py               # Street network + sampling
│   │   ├── scoring.py               # GFTI + heatmap scoring
│   │   └── causal.py               # PF1–PF5 propagation (from porosity_causal.py)
│   ├── retail_storefront/           # StorefrontAnalysisPanel as a real module
│   │   ├── manifest.json
│   │   └── module.py
│   └── informal_logistics/          # LogisticsModulePanel as a real module
│       ├── manifest.json
│       └── module.py
└── analysis_modules/                # DEPRECATED — emptied and removed after migration

src/
├── workspace/                       # NEW — the WebCAD socket
│   ├── UrbanAnalysisLab.tsx         # Slim orchestrator (< 400 lines)
│   ├── useWorkspaceSession.ts       # Session init, project load, auto-save
│   ├── useModuleDispatch.ts         # luca:run-module listener, module routing
│   └── WorkspaceShell.tsx           # Layout (left panel, map, right panel)
├── modules/                         # Plugin module frontends
│   ├── color-analysis/
│   │   ├── index.ts                 # Module manifest
│   │   ├── ColorAnalysisPanel.tsx   # Main UI (from StreetColorAnalysis.tsx)
│   │   ├── ColorAnalysisEngine.ts   # State machine + API calls
│   │   ├── ColorAnalysisStats.tsx   # UVOI, chromogram, entropy cards
│   │   └── ColorAnalysisExport.ts   # PDF + CSV (from utils/)
│   ├── porosity/
│   │   ├── index.ts
│   │   ├── PorosityPanel.tsx        # Main UI (from GroundFloorPorosity.tsx)
│   │   ├── PorosityEngine.ts        # State machine + API calls
│   │   ├── HexGrid.tsx              # Hex overlay component
│   │   └── CausalPanel.tsx          # CLD mini panel (from CldMiniPanel.tsx)
│   ├── retail-storefront/
│   │   ├── index.ts
│   │   └── StorefrontPanel.tsx
│   └── informal-logistics/
│       ├── index.ts
│       └── LogisticsPanel.tsx
├── engines/                         # NEW — frontend engine layer
│   └── causalLoopEngine.ts          # Generalized CLD engine (from cldEngine.ts)
├── store/                           # Decomposed stores
│   ├── workspaceStore.ts            # Session, navigation, active module
│   ├── colorAnalysisStore.ts        # Color module state (from analysisStore.ts)
│   ├── porosityStore.ts             # Porosity module state (exists, keep)
│   ├── analysisStore.ts             # Site, roads, GIS, H3 — workspace-level only
│   └── projectStore.ts              # (exists, keep)
└── services/
    └── gsvCache.ts                  # Frontend GSV cache awareness (H3 keys)
```

---

## Phase 1 — Backend Router Decomposition
**Goal**: Slim `main.py` from 3,756 lines to under 150. No logic changes — pure extraction.

### 1.1 Create `backend/routers/persistence.py`
Extract all Site, Bookmark, Folder CRUD endpoints from `main.py`:
- `GET/POST /analysis/sites`
- `DELETE /analysis/sites/{site_id}`
- `GET/POST/PATCH/DELETE /analysis/folders/{folder_id}`
- `GET/POST/DELETE /analysis/bookmarks`
- `GET/POST /analysis/searches`

Each router uses `APIRouter` and is mounted in `main.py` with `app.include_router(...)`.

### 1.2 Create `backend/routers/analysis.py`
Extract:
- `POST /analysis/modules/{module_id}/run` (generic runner)
- `POST /analysis/modules/ground_floor_porosity/run` (specific streaming runner)
- `POST /analysis/modules/street_facade_analysis/segment` (the 130-line segmentation stream — this is the most impactful extraction)
- `POST /analysis/clear-segmentation`
- `GET /analysis/debug/segformer`
- All porosity-specific category/grid/adjacent-streets endpoints

### 1.3 Create `backend/routers/workspace.py`
Extract:
- `POST /analysis/modules/workspace/preview_walkshed`
- `POST /analysis/modules/street_facade_analysis/preview_walkshed` (duplicate — consolidate into workspace)

### 1.4 Create `backend/routers/store.py`
Extract:
- `GET /store/packages`
- `POST /store/packages/{pkg_id}/install`
- `POST /store/packages/{pkg_id}/uninstall`

**Deliverable**: `main.py` becomes ~100 lines of startup + router registration only.

---

## Phase 2 — Unified GSV Cache (H3-Keyed)
**Goal**: One cache. Both modules share results. No double inference.

### 2.1 The Problem (Current State)
- `backend/data/sam_retail_images/sam_cache.db` — keyed by `md5(lat_lng_heading_side)`
- `backend/data/gsv_cache/` — flat JSON files keyed by filename
- Two separate `gsv_service.py` files (`backend/gsv_service.py` and `backend/modules/color_analysis/gsv_service.py`)
- Result: Color Analysis and Porosity can process the **same image independently**, running Mask2Former twice

### 2.2 Design: `backend/services/gsv_cache.py`
```python
# Unified GSV + Segmentation Cache
# Primary key: H3 cell (res=12, ~9m) + heading_bucket (rounded to 10°)
# This means any sample within ~9m looking in the same direction hits the same cache row
# BOTH modules (color and porosity) write and read from this single table

# Schema:
CREATE TABLE IF NOT EXISTS gsv_unified_cache (
    h3_key TEXT NOT NULL,         -- h3.latlng_to_cell(lat, lng, 12)
    heading_bucket INTEGER NOT NULL, -- int(heading / 10) * 10
    lat REAL, lng REAL,
    raw_b64 TEXT,
    masked_b64 TEXT,
    -- Mask2Former results (used by BOTH modules)
    mask2former_json TEXT,        -- segments_info, h, w
    -- Color Capital results (Color Analysis module only)
    color_features_json TEXT,
    -- Porosity scores (Porosity module only)
    porosity_scores_json TEXT,
    created_at TEXT,
    PRIMARY KEY (h3_key, heading_bucket)
)
```

### 2.3 H3 Key Advantage
- `h3.latlng_to_cell(lat, lng, res=12)` gives a ~9m hexagon
- Any sample within that hex at the same heading hits the same cache row
- Spatial queries replace `lat BETWEEN ? AND ?` with `WHERE h3_key IN (SELECT h3_key FROM h3_neighbors)`
- `h3.grid_disk(center_cell, k)` gives all neighbors — used for cache pre-warming

### 2.4 Consolidate GSV Service
Delete `backend/modules/color_analysis/gsv_service.py`.
Keep `backend/gsv_service.py` as the canonical service.
Move to `backend/services/gsv_service.py`.

---

## Phase 3 — OSM Service Consolidation
**Goal**: One entry point for all geographic data. Policy: OSMnx (disk-cached) for networks; OSMnx `features_from_point` for POIs. No raw Overpass HTTP calls in module code.

### 3.1 Create `backend/services/osm_service.py`

**Wraps and centralizes:**
- `get_osmnx_graph()` — from `workspace_utils.py` (keep disk-cache LRU)
- `get_pois_at_point(lat, lng, radius_m, tags)` — replaces all `ox.features_from_point` calls in porosity, facade analysis
- `get_edge_softness_data(bbox)` — replaces the raw Overpass call in `analyze_edge_softness()`
- `get_adjacent_waterways(bbox)` — replaces the Overpass waterway query

**Policy**: Only `osm_service.py` is allowed to call Overpass or OSMnx. All modules import from it.

### 3.2 Site-Specific Services to Flag
The following are **Boston-specific** and should be generalized or clearly marked:
- `BOSTON_BBOX` hardcoded in `analysis_modules/street_facade_analysis.py` (line 76)
- `POI_PRESETS` (`whole_foods`, `dollar_tree`) — Boston pilot data
- `backend/data/archive/boston/` — site-specific archive structure, currently the only city with data
- `_STATIC_STREETS_PATH` pointing to `shinagawa_streets.geojson` in `porosity_service.py` — Shinagawa-specific static data loaded on import

**Action**: Wrap `BOSTON_BBOX` and `POI_PRESETS` in a `SiteConfig` object passed at runtime. Mark `shinagawa_streets.geojson` as a legacy static dataset and gate it behind a config flag.

---

## Phase 4 — Causal Loop Engine (Backend + Cross-Module)
**Goal**: Extract the causal engine as a first-class backend service accessible by all modules and the frontend via API.

### 4.1 The Current State
| File | Role | Problem |
|---|---|---|
| `backend/modules/ground_floor_porosity/porosity_causal.py` | Propagation engine for PF1–PF5 | Porosity-only, not exposed via API |
| `backend/causal_engine.py` | Root-level stub | 1.6 KB, vestigial, does nothing |
| `src/components/lab/map/cldEngine.ts` | Frontend CLD graph | Drives visualization only |
| `src/data/stimuli/spatial_structure.ts` | CLD node/edge data | Frontend-only, not computed |

### 4.2 Design: `backend/engines/causal_loop_engine.py`
Generalized propagation engine — not porosity-specific:

```python
class CausalLoopEngine:
    def propagate(self, seeds, edges, max_depth=2, decay=0.6) -> dict
    def score_hex(self, seeds, mode, edges) -> float
    def apply_spatial_coupling(self, hex_scores, adjacency, weight) -> list
    def get_porosity_edges(self, mode: str) -> list   # PF1-PF5
    def get_city_edges(self) -> list                   # L1-L26 (from frontend data.js)
```

### 4.3 New API Endpoint: `POST /engines/causal/propagate`
```json
// Request
{
  "seeds": {"intersectionDensity": 0.8, "frontageTransparency": 0.6},
  "mode": "physical",
  "hex_scores": [{"h3_key": "...", "score": 0.7}]
}
// Response
{
  "propagated": {"crossBlockPermeability": 0.72, ...},
  "hex_scores_updated": [{"h3_key": "...", "score": 0.74}]
}
```

### 4.4 Frontend `engines/causalLoopEngine.ts`
- Merge `cldEngine.ts` functionality into a generalized engine
- Connect to the backend propagation endpoint (not local-only simulation)
- **Drives both**: the CLD visualization panel AND the hex heatmap color values
- **Cross-module bridge**: Color Analysis vibrancy scores can seed `frontageTransparency` into the porosity causal graph when both modules run on the same site

### 4.5 `build_hex_adjacency()` Fix
Replace the O(n²) Euclidean loop in `porosity_causal.py` with H3's native:
```python
import h3
adjacency = {cell: list(h3.grid_disk(cell, 1) - {cell}) for cell in hex_cells}
```

---

## Phase 5 — Frontend Module Independence & Store Decomposition

### 5.1 Module Folder Structure (Frontend)
Each module lives in `src/modules/{module-id}/` and exports a standard interface:
```typescript
// Every module exports this shape
export interface WebCadModule {
  id: string;
  name: string;
  Panel: React.FC<ModuleProps>;
  store: StoreApi;        // Zustand slice — module-owned state
  onActivate?: () => void;
  onDeactivate?: () => void;
}
```

**Color Analysis** (`src/modules/color-analysis/`):
- `ColorAnalysisPanel.tsx` — full UI from `StreetColorAnalysis.tsx` (3,011 lines → ~600 per file)
- `ColorAnalysisEngine.ts` — API calls, streaming handler, state machine
- `ColorAnalysisStats.tsx` — UVOI, chromogram, entropy display
- `ColorAnalysisExport.ts` — PDF + CSV (from `src/utils/exportColorAnalysis*`)
- `colorAnalysisStore.ts` — module-scoped Zustand slice

**Porosity** (`src/modules/porosity/`):
- `PorosityPanel.tsx` — from `GroundFloorPorosity.tsx` (1,778 lines → ~500 per file)
- `PorosityEngine.ts` — API calls, streaming handler
- `HexGrid.tsx` — H3 hex visualization (from `HexMapOverlay.tsx`, `SitePorosityHexLayer.tsx`)
- `CausalPanel.tsx` — from `CldMiniPanel.tsx`
- `porosityStore.ts` — (already exists, keep)

**Retail Storefront** (`src/modules/retail-storefront/`):
- `StorefrontPanel.tsx` — from `StorefrontAnalysisPanel.tsx`
- Module now registers with the workspace and listens for workspace events

**Informal Logistics** (`src/modules/informal-logistics/`):
- `LogisticsPanel.tsx` — from `LogisticsModulePanel.tsx`
- Connects to workspace's GSV fetch service (not its own)

### 5.2 `analysisStore.ts` Decomposition
The 4,299-line god-store splits into slices:

| New Store | Contents | Lines (est.) |
|---|---|---|
| `workspaceStore.ts` | active module, lab screen, session init, theme | ~200 |
| `siteStore.ts` | sites, drawing, selected site, finishDrawing | ~400 |
| `gisStore.ts` | GIS layers, boundaries, H3 grid, map center/zoom | ~300 |
| `colorAnalysisStore.ts` | all `retail*` state, GSV cache, pooling config | ~600 |
| `porosityStore.ts` | (exists) porosity state | keep |
| `analysisStore.ts` (residual) | roads, transport, weather, terrain, massing, POI | ~800 |

### 5.3 `UrbanAnalysisLab.tsx` Refactor
Target: under 400 lines. Becomes a pure socket/orchestrator.

Extract to hooks:
- `useWorkspaceSession(projectId)` — init, reset, project load logic
- `useModuleDispatch()` — `luca:run-module` listener, module routing
- `useHypothesisFlow()` — hypothesis submit, geocoding, graph focus

The component itself only:
1. Renders `WorkspaceShell` (layout)
2. Plugs in the active module's `Panel`
3. Passes workspace-level props (map center, theme, city)

---

## Phase 6 — H3 Deep Integration & Database Migration

### 6.1 Database Schema Update
```sql
-- Add to Site table
ALTER TABLE sites ADD COLUMN h3_cell_res8 TEXT;   -- district scale (~460m)
ALTER TABLE sites ADD COLUMN h3_cell_res11 TEXT;  -- neighborhood scale (~25m)

-- New: module analysis results table (replaces JSON blob in analysis_data)
CREATE TABLE site_analysis_results (
    id INTEGER PRIMARY KEY,
    site_id TEXT NOT NULL,
    module_id TEXT NOT NULL,         -- 'color_analysis' | 'porosity' | ...
    h3_key TEXT,                     -- optional: result for a specific hex
    result_json TEXT,
    created_at TEXT,
    FOREIGN KEY (site_id) REFERENCES sites(id)
);
```

### 6.2 H3 as the Spatial Index for GSV Cache
When storing a GSV result:
```python
h3_key = h3.latlng_to_cell(lat, lng, res=12)  # ~9m cell
heading_bucket = (int(heading) // 10) * 10
# This is the primary key — any fetch within 9m at same heading is a cache hit
```

When querying for cached results near a site:
```python
site_h3_cells = h3.polygon_to_cells(site_polygon_h3, res=12)
buffered = set()
for cell in site_h3_cells:
    buffered.update(h3.grid_disk(cell, 2))  # ~2 cell ring = ~18m buffer
# Query: WHERE h3_key IN (buffered) — O(1) index lookup
```

### 6.3 Porosity Hex Grid — Store H3 IDs
Currently `generate_porosity_grid()` generates hex centers as lat/lng.
Change: use `h3.polygon_to_cells(site_polygon, res=12)` as the authoritative hex set.
Store hex IDs in `site_analysis_results` table so they survive page refresh.

### 6.4 Frontend H3 Store Integration
`gisStore.ts` should:
- Compute `latLngToCell(lat, lng, 11)` whenever map center changes — use as context key
- Cache context results by H3 cell (not raw lat/lng)
- `fetchHexContext(h3_key)` becomes the canonical context fetch, replacing the lat/lng-based call

---

## Phase 7 — Branding & Nomenclature (WebCAD)

### Files to Update
- `src/LandingPage.tsx` — replace `DATUM` wordmark, `datum-wordmark` CSS class, plugin desc text
- `src/components/ui/AppHeader.tsx` — replace `DATUM` text
- Custom events: `datum:map-recenter` → `webcad:map-recenter`, `datum:external-model-attached` → `webcad:model-attached`
- `backend/main.py` line 36: `FastAPI(title="Web CAD API")` — already correct
- Comments in `UrbanAnalysisLab.tsx`, `LucaModelDropzone.tsx`, `analysisStore.ts`
- `console.info('[DATUM]')` logs → `console.info('[WebCAD]')`

### Preserve (Do Not Change)
- Landing page layout and structure
- Project saving structure (Folder/Site DB schema — only adding columns, not restructuring)
- Existing URL routing (`/lab/:projectId`)

---

## Execution Order & Dependencies

```
Phase 1 (Routers)         → no dependencies, safe to start
Phase 2 (GSV Cache)       → depends on Phase 1 (router for segment endpoint)
Phase 3 (OSM Service)     → no dependencies, parallel with Phase 1
Phase 4 (Causal Engine)   → depends on Phase 2 (H3 keys for hex adjacency)
Phase 5 (Frontend)        → depends on Phase 1 + Phase 2 (new APIs must exist first)
Phase 6 (H3 DB)           → depends on Phase 2 + Phase 5 (store changes needed)
Phase 7 (Branding)        → no dependencies, can be done anytime
```

---

## Open Questions for Your Review

1. **Causal Engine API**: Should the propagation endpoint be stateless (seeds-in, scores-out) or stateful (session-based, streaming updates as hex scores change)?

2. **`analyze_physical_permeability()` standalone bug**: This function references `site_id` and `_ev()` that are scoped to `run_porosity_analysis()`. It will crash if called directly via `/analyze/physical`. Should we fix it in-place or delete the standalone endpoint entirely (since the streaming runner already covers all modes)?

3. **`informal_logistics` and `retail_storefront`**: These are currently dormant UI panels. Do you want them as placeholder modules that show a "Coming Soon" state, or should they be hidden from the module selector until they have real backend logic?

4. **Boston-specific data**: The `data/archive/boston/` structure is a single-city pilot. As we generalize, should city archives be stored under `data/archive/{city_slug}/` (already done) with a proper city registry, or do you want a different naming convention?

5. **Mask2Former vs SAM 3**: Mask2Former is confirmed as the active segmentation model in both modules. SAM 3 is installed in the venv (via Ultralytics) but has no active code path calling it. Is SAM 3 intended for **object detection** (bounding boxes, e.g. detecting specific storefront elements) vs. Mask2Former for **semantic segmentation** (class labels)? Clarifying this will determine whether they need separate cache columns (currently planned) or a unified inference result.
