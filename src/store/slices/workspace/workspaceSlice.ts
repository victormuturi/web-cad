/**
 * src/store/slices/workspaceSlice.ts
 * WebCAD — Workspace, Map, H3 Grid & Universal POI State
 * Extracted from analysisStore.ts (Phase 5 store decomposition)
 *
 * "Workspace" = everything that affects what the MAP shows:
 * map position, H3 resolution, universal POI selection, GIS layers,
 * and the site drawing workflow.
 */
import type { Site, BoundaryFeature } from '../../analysisStore';
import type { AnalysisScale } from '../../moduleRegistryStore';

export interface WorkspaceSlice {
    // Map position
    mapZoom: number;
    setMapZoom: (zoom: number) => void;
    mapCenter: { lat: number; lng: number } | null;
    setMapCenter: (center: { lat: number; lng: number }) => void;

    // H3 Grid
    activeScale: AnalysisScale;
    setSystemScale: (scale: AnalysisScale) => void;
    h3Index: string | null;
    setH3Index: (index: string | null, fetchContext?: boolean) => void;
    centerH3Index: string | null;
    viewportH3Cells: string[];
    setViewportH3Data: (center: string, cells: string[]) => void;
    fetchHexContext: (index: string) => Promise<void>;
    showH3Grid: boolean;
    toggleH3Grid: () => void;

    // Site drawing workflow
    isDrawingSite: boolean;
    currentSitePoints: { lat: number; lng: number }[];
    drawingWorkflow: 'general' | 'urban-lab' | null;
    setDrawingWorkflow: (workflow: 'general' | 'urban-lab' | null) => void;
    toggleDrawingSite: (workflow?: 'general' | 'urban-lab') => void;
    addSitePoint: (point: { lat: number; lng: number }) => void;
    undoSitePoint: () => void;
    resetCurrentSite: () => void;
    finishDrawingSite: (name?: string) => void;
    addModelToSite: (siteId: string, model: any) => void;
    rotateSiteModel: (siteId: string, modelIndex: number) => void;
    pendingSiteModel: any | null;
    setPendingSiteModel: (model: any | null) => void;
    activeAnchorHex: string | null;
    setActiveAnchorHex: (hex: string | null) => void;

    // Universal multi-POI selection (shared across all modules)
    universalSelectedPois: import('../../../lib/poiSelection').SelectedPoi[];
    toggleUniversalPoi: (poi: import('../../../lib/poiSelection').SelectedPoi) => void;
    setUniversalSelectedPois: (pois: import('../../../lib/poiSelection').SelectedPoi[]) => void;
    removeUniversalPoi: (id: string) => void;
    clearUniversalPois: () => void;
    lookupPois: { lat: number; lng: number; name?: string; id?: string }[];
    setLookupPois: (pois: { lat: number; lng: number; name?: string; id?: string }[]) => void;

    // Walkshed preview (unified)
    highlightedRoads: any | null;
    setHighlightedRoads: (roads: any | null) => void;
    previewPoints: { lat: number; lng: number }[];
    setPreviewPoints: (pts: { lat: number; lng: number }[]) => void;
    fetchWalkshedPreview: (
        distance: number,
        pois: { lat: number; lng: number }[],
        interval: number,
        site_polygon?: { lat: number; lng: number }[],
    ) => Promise<void>;

    // GIS Layers
    gisLayers: {
        uhi: any | null;
        wind_micro: any | null;
        subsurface: any | null;
        section: any | null;
        infrastructure: any | null;
        cultural: any | null;
        income_polygons?: any | null;
    };
    gisData: any | null;
    activeGISLayer: string | null;
    setActiveGISLayer: (layer: string | null) => void;
    isFetchingGIS: boolean;
    fetchGISData: (lat: number, lng: number) => Promise<void>;
    sectionLine: { points: { lat: number; lng: number }[] } | null;
    setSectionLine: (line: WorkspaceSlice['sectionLine']) => void;
    fetchSectionAnalysis: (points: { lat: number; lng: number }[]) => Promise<void>;

    // Map layers toggles
    showPoliticalDivisions: boolean;
    togglePoliticalDivisions: () => void;
    showPlaceNames: boolean;
    togglePlaceNames: () => void;
    showFootprints: boolean;
    toggleFootprints: () => void;
    fetchBuildingFootprints: (lat: number, lng: number) => Promise<void>;
    boundaries: BoundaryFeature[];
    fetchingLevels: Set<number>;
    isFetchingBoundaries: boolean;
    fetchBoundaries: (lat: number, lng: number, level: number) => Promise<void>;
    clearBoundaries: () => void;
    showPOIs: boolean;
    setShowPOIs: (show: boolean) => void;

    // Debug logs
    debugLogs: string[];
    addDebugLog: (msg: string) => void;
    clearDebugLogs: () => void;

    // Theme
    theme: 'dark' | 'light';
    setTheme: (theme: 'dark' | 'light') => void;

    // Global reset
    resetAll: () => void;
}

export const workspaceDefaults: Omit<WorkspaceSlice,
    'setMapZoom' | 'setMapCenter' |
    'setSystemScale' | 'setH3Index' | 'setViewportH3Data' | 'fetchHexContext' | 'toggleH3Grid' |
    'setDrawingWorkflow' | 'toggleDrawingSite' | 'addSitePoint' | 'undoSitePoint' |
    'resetCurrentSite' | 'finishDrawingSite' | 'addModelToSite' | 'rotateSiteModel' |
    'setPendingSiteModel' | 'setActiveAnchorHex' |
    'toggleUniversalPoi' | 'setUniversalSelectedPois' | 'removeUniversalPoi' | 'clearUniversalPois' | 'setLookupPois' |
    'setHighlightedRoads' | 'setPreviewPoints' | 'fetchWalkshedPreview' |
    'setActiveGISLayer' | 'fetchGISData' | 'setSectionLine' | 'fetchSectionAnalysis' |
    'togglePoliticalDivisions' | 'togglePlaceNames' | 'toggleFootprints' | 'fetchBuildingFootprints' |
    'fetchBoundaries' | 'clearBoundaries' | 'setShowPOIs' |
    'addDebugLog' | 'clearDebugLogs' | 'setTheme' | 'resetAll'
> = {
    mapZoom: 14,
    mapCenter: null,
    activeScale: 'block' as AnalysisScale,
    h3Index: null,
    centerH3Index: null,
    viewportH3Cells: [],
    showH3Grid: false,
    isDrawingSite: false,
    currentSitePoints: [],
    drawingWorkflow: null,
    pendingSiteModel: null,
    activeAnchorHex: null,
    universalSelectedPois: [],
    lookupPois: [],
    highlightedRoads: null,
    previewPoints: [],
    gisLayers: { uhi: null, wind_micro: null, subsurface: null, section: null, infrastructure: null, cultural: null },
    gisData: null,
    activeGISLayer: null,
    isFetchingGIS: false,
    sectionLine: null,
    showPoliticalDivisions: false,
    showPlaceNames: true,
    showFootprints: true,
    boundaries: [],
    fetchingLevels: new Set(),
    isFetchingBoundaries: false,
    showPOIs: true,
    debugLogs: [],
    theme: 'dark',
};
