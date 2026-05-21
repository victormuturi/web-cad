/**
 * src/store/slices/index.ts
 * WebCAD — Store Slices Barrel
 *
 * Directory layout:
 *   slices/color/          → Street Color Analysis module
 *   slices/city-archive/   → City-Wide Archive & POI Scanning
 *   slices/persistence/    → Sites, Bookmarks, Folders, Site Drawing
 *   slices/workspace/      → Map, H3 Grid, GIS Layers, Weather, UI
 *   slices/site-analysis/  → Roads, GSV, Facade, Mobility, Terrain
 *
 * Import ONLY from this barrel — never import directly from subfolders
 * in application code. That keeps the public API stable when files move.
 */

// ── StateCreator functions (runtime — these power useAnalysisStore) ────────────
export { createColorAnalysisSlice } from './color/createColorAnalysisSlice';
export { createCityArchiveSlice }   from './city-archive/createCityArchiveSlice';
export { createPersistenceSlice }   from './persistence/createPersistenceSlice';
export { createWorkspaceSlice }     from './workspace/createWorkspaceSlice';
export { createSiteAnalysisSlice }  from './site-analysis/createSiteAnalysisSlice';

// ── Type-only slice interfaces (zero runtime cost) ─────────────────────────────
export type { ColorAnalysisSlice } from './color/colorAnalysisSlice';
export type { CityArchiveSlice }   from './city-archive/cityArchiveSlice';
export type { PersistenceSlice }   from './persistence/persistenceSlice';
export type { WorkspaceSlice }     from './workspace/workspaceSlice';
export type { SiteAnalysisSlice }  from './site-analysis/siteAnalysisSlice';
