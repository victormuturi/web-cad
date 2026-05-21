import { create } from 'zustand';
import { latLngToCell } from 'h3-js';
import { useUIStore } from './uiStore';
import { getDominantWind } from '../utils/weather';
import type { TerrainAnalysis } from '../types/schema';
import type { MassingOption } from '../utils/massingGenerator';
import { type RoadBlock } from '../services/roadAnalysis';
// ── Slice StateCreators + type re-exports — all via barrel ───────────────────
import {
    createColorAnalysisSlice,
    createCityArchiveSlice,
    createPersistenceSlice,
    createWorkspaceSlice,
    createSiteAnalysisSlice,
} from './slices';
export type {
    ColorAnalysisSlice, CityArchiveSlice,
    PersistenceSlice, WorkspaceSlice, SiteAnalysisSlice,
} from './slices';

export interface StorefrontSampleImage {
    base64: string | null;
    url: string | null;
    heading: number;
    filename?: string;
}

export interface StorefrontSample {
    index: number;
    lat: number;
    lng: number;
    bearing: number;
    has_imagery: boolean;
    images: {
        forward: StorefrontSampleImage;
        backward: StorefrontSampleImage;
        left: StorefrontSampleImage;
        right: StorefrontSampleImage;
    };
}

// --- Helper Utils ---

/**
 * Greedily stitches connected road segments with the same name into a single continuous path.
 */
function stitchRoads(allSegments: RoadFeature[]): { lat: number, lng: number }[] {
    if (allSegments.length === 0) return [];
    if (allSegments.length === 1) return allSegments[0].points;

    let stitchedPath = [...allSegments[0].points];
    const usedIds = new Set([allSegments[0].id]);

    let expanded = true;
    while (expanded) {
        expanded = false;

        for (const road of allSegments) {
            if (usedIds.has(road.id)) continue;

            const head = stitchedPath[0];
            const tail = stitchedPath[stitchedPath.length - 1];

            const rHead = road.points[0];
            const rTail = road.points[road.points.length - 1];

            const isMatch = (p1: any, p2: any) =>
                Math.abs(p1.lat - p2.lat) < 0.00001 && Math.abs(p1.lng - p2.lng) < 0.00001;

            // Try to append to tail
            if (isMatch(tail, rHead)) {
                stitchedPath = [...stitchedPath, ...road.points.slice(1)];
                usedIds.add(road.id);
                expanded = true;
                break;
            } else if (isMatch(tail, rTail)) {
                stitchedPath = [...stitchedPath, ...[...road.points].reverse().slice(1)];
                usedIds.add(road.id);
                expanded = true;
                break;
            }
            // Try to prepend to head
            else if (isMatch(head, rTail)) {
                stitchedPath = [...road.points.slice(0, -1), ...stitchedPath];
                usedIds.add(road.id);
                expanded = true;
                break;
            } else if (isMatch(head, rHead)) {
                stitchedPath = [...[...road.points].reverse().slice(0, -1), ...stitchedPath];
                usedIds.add(road.id);
                expanded = true;
                break;
            }
        }
    }

    return stitchedPath;
}

export interface Site {
    id: string;
    points: { lat: number; lng: number }[];
    center: { lat: number; lng: number }; // Added center
    area: number;
    perimeter: number;
    name: string;
    // Persisted Analysis Data
    roads?: RoadFeature[];
    transportHotspots?: TransportHotspot[];
    transportCompassData?: CompassSegment[];
    siteContext?: SiteContext | null; // Buildings & POIs
    elevationGrid?: number[][] | null;
    elevationMetadata?: { latMin: number, lngMin: number, latMax: number, lngMax: number } | null;
    terrainAnalysis?: TerrainAnalysis | null;
    networkStats?: NetworkStats | null;
    programRequirements?: ProgramRequirement[];
    zoningRequirements?: ZoningRequirement[];
    walkabilityPolygon?: { lat: number; lng: number }[] | null;
    lastFetchTime?: number;
    models?: any[]; // Store metadata about placed 3D models
    workspace?: string;
    mapLabelLanguage?: string;
}

export interface RoadFeature {
    id: string;
    points: { lat: number; lng: number }[];
    type: string;
    category: 'road' | 'rail' | 'water' | 'air' | 'other' | string;
    name?: string;
    estimated_capacity?: number;
    oneway?: boolean;
    lanes?: number;
    speed_limit?: number;
    centrality?: number; // Normalized 0-1
}

export interface NetworkStats {
    orientation_entropy?: number;
    gridness?: number; // Normalized 0-1
    circuity?: number;
    avg_segment_length?: number;
}

export interface BoundaryFeature {
    id: string;
    name: string;
    level: number;
    points: { lat: number; lng: number }[][];
}

export interface TransportHotspot {
    id: string;
    lat: number;
    lng: number;
    type: 'convergence' | 'intersection';
    intensity: number;
}

export interface CompassSegment {
    angle: number;
    intensity: number;
}

export type ZoningType = 'Max Coverage' | 'Max FAR' | 'Max Height' | 'Min Open Space' | 'Side Setback' | 'Rear Setback' | 'Front Setback';

export interface ZoningRequirement {
    id: string;
    type: ZoningType;
    value: number;
    unit: string;
}

export interface ProgramRequirement {
    id: string;
    name: string;
    area: number;
    color: string;
}

export interface SiteContext {
    h3_index?: string;
    h3_buckets?: {
        cell_id: string;
        count: number;
        center: { lat: number; lng: number };
        boundary: { lat: number; lng: number }[];
    }[];
    density: {
        gsi: number;
        avg_footprint_area: number;
        grain: string;
    };
    program: {
        counts: Record<string, number>;
        total_pois: number;
        dominant_usage: string;
        vectors: Record<string, string>;
    };
    identity: {
        neighborhood_type: string;
        place_name?: string;
    };
    footprints?: {
        id: string;
        name?: string;
        levels?: number | string;
        height?: number | string;
        type?: string;
        points: { lat: number; lng: number }[];
        names?: Record<string, string>;
    }[];
    env?: {
        landuse: Record<string, number>;
        permeability: number;
        env_features: any[];
        walkability?: number; // km of paths in context
    };
    transit_stops?: TransitStop[];
    pois?: {
        id?: string;
        name: string;
        type: string;
        coords: { lat: number; lng: number };
        names?: Record<string, string>;
    }[];
    route_intensity?: {
        bus: number;
        rail: number;
        tram: number;
        bicycle: number;
    };
    network_stats?: NetworkStats;
}

export interface FacadeAnalysis {
    summary: string;
    images: string[];
    snapshots?: {
        left: string;
        right: string;
        position: { lat: number; lng: number };
        bearing: number;
    }[];
    panorama_left?: string;
    panorama_right?: string;
    traits: { label: string; value: string }[];
    deepAnalysis?: any; // Shape varies by provider: legacy = {left, right, summary}, segformer = {left, right, combined_typology, combined_classes, summary}
    path?: { lat: number; lng: number }[];
}

export interface AnimationState {
    isActive: boolean;
    progress: number; // 0 to 1
    currentPath: { lat: number; lng: number }[];
    snapshots: {
        left: string;
        right: string;
        position: { lat: number; lng: number };
        bearing: number;
    }[];
}

export interface SearchRecord {
    id: number;
    query: string;
    lat: number;
    lng: number;
    timestamp: string;
}

export interface DeepFacadeResult {
    materials: string;
    rhythm: string;
    permeability: string;
    typology: string;
    insights: string[];
    materials_list: string[];
    rhythm_peaks?: number[];
    window_boxes?: { x: number; y: number; w: number; h: number }[];
}

export interface Bookmark {
    id: number;
    name: string;
    address: string;
    lat: number;
    lng: number;
    folder_id?: number | null;
    site_id?: string | null;
    preview_url?: string;
    timestamp: string;
}

export interface Folder {
    id: number;
    name: string;
    phase: number;
    tool_ids?: string[];
    created_at: string;
}

export interface TransitStop {
    id: string;
    name: string;
    type: 'bus_stop' | 'train_station' | 'tram_stop' | 'station' | string;
    coords: { lat: number; lng: number };
    operator?: string;
}

export interface IncomeData {
    median_household_income: number;
    area_name: string;
    source: string;
}

export interface EVStation {
    id: string;
    title: string;
    lat: number;
    lng: number;
    address: string;
    connections: any[];
}

export interface MobilityOverlays {
    pedestrianInfra: boolean;
    cyclingInfra: boolean;
    activityHotspots: boolean;
    pedestrianFlow: boolean;
    cyclingFlow: boolean;
    gatewayFlows: boolean;
}

export interface MobilityData {
    infrastructure?: {
        pedestrian?: {
            quality_index: number;
            segments: { id: string; type: string; quality: number; points: { lat: number; lng: number }[] }[];
            crossings: { lat: number; lng: number; type: string }[];
            stats: Record<string, any>;
        };
        cycling?: {
            bike_score: number;
            segments: { id: string; road_type: string; infra_type: string; points: { lat: number; lng: number }[] }[];
            parking: { lat: number; lng: number; capacity?: number }[];
            stats: Record<string, any>;
        };
    };
    activity?: {
        hotspots?: {
            hotspots: { id: string; centroid: { lat: number; lng: number }; radius_m: number; intensity: number; poi_count: number; top_types: string[]; sample_names: string[] }[];
            stats: Record<string, any>;
        };
        temporal?: {
            hourly_profile: number[];
            peak_hour: number;
            morning_peak: number;
            evening_peak: number;
            dominant_types: [string, number][];
            data_source: string;
        };
    };
    flow?: {
        desire_lines: { id: string; origin: { lat: number; lng: number }; destination: { lat: number; lng: number }; origin_name: string; dest_name: string; volume: number; distance_m: number }[];
        corridors: { id: string; intensity: number; points: { lat: number; lng: number }[] }[];
        stats: Record<string, any>;
    };
    gateways?: {
        gateways: { id: string; name: string; type: string; coords: { lat: number; lng: number }; direction: string; bearing: number; flow_volume: number; is_primary: boolean }[];
        stats: Record<string, any>;
    };
    meta?: {
        lat: number;
        lng: number;
        radius_km: number;
        analysis_time_s: number;
    };
}

export interface AnalysisStore {
    // Income Map
    showIncomeMap: boolean;
    toggleIncomeMap: () => void;

    // Map Label Language Translation
    mapLabelLanguage: string; // '' = original, 'en', 'ja', 'zh', 'ko', 'es', 'fr', etc.
    isTranslating: boolean; // Added
    setMapLabelLanguage: (lang: string) => void;
    translatePOIs: (targetLang: string) => Promise<void>; // Added

    // Incremental Translation Cache
    incrementalTranslations: Record<string | number, { name: string, geometry: any, properties: any }>;
    hiddenNativePoiIds: (string | number)[];
    addIncrementalTranslations: (translations: Record<string | number, { name: string, geometry: any, properties: any }>) => void;
    addHiddenNativePoiIds: (ids: (string | number)[]) => void;

    // Place Identity (Lynchian Analysis)
    placeIdentity: any | null; // Added
    isSynthesizingIdentity: boolean; // Added
    synthesizeIdentity: (lat: number, lng: number) => Promise<void>; // Added

    // Generative UI State
    generativeUISchema: any | null;
    isGeneratingUI: boolean;
    requestGenerativeUI: (prompt: string) => Promise<void>;
    clearGenerativeUI: () => void;

    // Weather Analysis
    isWindAnalysisEnabled: boolean;
    windDirection: number; // Degrees 0-360, 0 = North
    windSpeed: number;
    toggleWindAnalysis: () => void;
    setWindDirection: (dir: number) => void;
    setWindSpeed: (speed: number) => void;

    // Solar Analysis
    solarTime: number; // 0-24
    setSolarTime: (val: number) => void;
    solarDate: Date;

    setSolarDate: (date: Date) => void;

    // Multi-Time Solar Analysis
    selectedTimes: any[];
    setSelectedTimes: (times: number[]) => void;
    isShadowOverlayActive: boolean;
    setShadowOverlayActive: (active: boolean) => void;
    toggleSeason: (season: string) => void;
    toggleTime: (time: number | string) => void;
    selectedSeasons: string[];

    // Weather Data Fetching
    weatherData: WeatherData | null;
    isFetchingWeather: boolean;
    fetchWeather: (lat: number, lng: number) => Promise<void>;

    // Site Analysis - Multiple Sites
    isDrawingSite: boolean;
    currentSitePoints: { lat: number; lng: number }[];
    drawingWorkflow: 'general' | 'urban-lab' | null;
    sites: Site[];
    setDrawingWorkflow: (workflow: 'general' | 'urban-lab' | null) => void;
    toggleDrawingSite: (workflow?: 'general' | 'urban-lab') => void;
    addSitePoint: (point: { lat: number; lng: number }) => void;
    undoSitePoint: () => void;
    addSite: (site: Site) => void;
    removeSite: (id: string) => void;
    deleteSite: (id: string) => Promise<void>;
    renameSite: (id: string, name: string) => void;
    resetCurrentSite: () => void;
    selectedSiteId: string | null;
    setSelectedSiteId: (id: string | null) => void;
    updateSitePoints: (id: string, points: { lat: number; lng: number }[]) => void;
    focusSelectedSite: () => void;
    addModelToSite: (siteId: string, model: any) => void;
    rotateSiteModel: (siteId: string, modelIndex: number) => void;
    finishDrawingSite: (name?: string) => void;
    pendingSiteModel: any | null;
    setPendingSiteModel: (model: any | null) => void;
    activeAnchorHex: string | null;
    setActiveAnchorHex: (hex: string | null) => void;

    // Zoning
    zoningRequirements: ZoningRequirement[];
    addZoningRequirement: (req: ZoningRequirement) => void;
    removeZoningRequirement: (id: string) => void;
    updateZoningRequirement: (id: string, val: number) => void;

    // Program
    programs: ProgramRequirement[];
    addProgramRequirement: (prog: ProgramRequirement) => void;
    removeProgramRequirement: (id: string) => void;

    // Massing Preview
    massingPreview: MassingOption | null;
    setMassingPreview: (option: MassingOption | null) => void;

    // Adjacencies & Semantics
    adjacencyRequirements: {
        adjacencies: any[];
        program_semantics: any[];
        buffers: any[];
        summary: string;
    } | null;
    setAdjacencyRequirements: (reqs: any) => void;

    // Roads
    roads: RoadFeature[];
    setRoads: (roads: RoadFeature[]) => void;
    clearRoads: () => void;
    showRoadLabels: boolean;
    toggleRoadLabels: () => void;
    addInferredRoads: (roads: RoadFeature[]) => void;
    isAnalyzingRoads: boolean;
    analysisStatus: string | null; // For user feedback (e.g. "Analyzing...", "No roads found")
    analyzeRoads: (lat: number, lng: number) => Promise<void>;

    // Color Research
    colorResearchConfig: { vibrancy_weight: number, chroma_min: number, hue_bias: number, diversity_threshold: number };
    setColorResearchConfig: (cfg: Partial<{ vibrancy_weight: number, chroma_min: number, hue_bias: number, diversity_threshold: number }>) => void;

    // Extended Transport Analysis
    transportToggles: { road: boolean, bus: boolean, rail: boolean, subway: boolean, ferry: boolean };
    setTransportToggle: (key: keyof AnalysisStore['transportToggles'], value: boolean) => void;
    transportHotspots: TransportHotspot[];
    selectedHotspotId: string | null;
    setSelectedHotspotId: (id: string | null) => void;

    // Morphology & History (New)
    showMorphology: boolean;
    morphologyMode: 'type' | 'age' | 'typology' | 'lot';
    morphologyYear: number;
    setShowMorphology: (show: boolean) => void;
    setMorphologyMode: (mode: 'type' | 'age' | 'typology' | 'lot') => void;
    setMorphologyYear: (year: number) => void;

    // Transport (remaining from original)
    transportCompassData: CompassSegment[];
    networkStats: NetworkStats | null;

    // Walkability
    walkabilityPolygon: { lat: number; lng: number }[] | null;
    isFetchingWalkability: boolean;
    showWalkability: boolean;
    toggleWalkability: () => void;
    fetchWalkability: (lat: number, lng: number) => Promise<void>;

    // Visual Analysis
    isAnalyzingMap: boolean;
    setIsAnalyzingMap: (analyzing: boolean) => void;

    // Map Layers
    showPoliticalDivisions: boolean;
    togglePoliticalDivisions: () => void;
    boundaries: BoundaryFeature[];
    fetchingLevels: Set<number>;
    isFetchingBoundaries: boolean;
    fetchBoundaries: (lat: number, lng: number, level: number) => Promise<void>;
    clearBoundaries: () => void;

    // Zoom Tracking
    mapZoom: number;
    setMapZoom: (zoom: number) => void;
    mapCenter: { lat: number; lng: number } | null;
    setMapCenter: (center: { lat: number; lng: number }) => void;

    // Airport Planning
    isPlanning: boolean;
    planningResults: PlanningResult | null;
    runAirportPlanning: (params: PlanningParams) => Promise<void>;

    showPlaceNames: boolean;
    togglePlaceNames: () => void;
    showFootprints: boolean;
    toggleFootprints: () => void;
    fetchBuildingFootprints: (lat: number, lng: number) => Promise<void>;

    // Context Data
    siteContext: SiteContext | null;
    isFetchingContext: boolean;
    fetchFullContext: (lat: number, lng: number, siteId?: string) => Promise<void>;
    fetchUrbanContext: (lat: number, lng: number, siteId?: string) => Promise<void>;

    // Places / POIs (Fast)
    fetchPlaces: (lat: number, lng: number) => Promise<void>;

    // Deprecated?
    poiData: any[]; // Keeping for backward compat
    fetchPOI: (lat: number, lng: number) => Promise<void>;

    isGeneratingBuildingType: boolean;
    recommendedBuildingType: any | null;
    generateBuildingType: (lat: number, lng: number) => Promise<void>;

    // Elevation & Contours
    showSiteContours: boolean;
    toggleSiteContours: () => void;
    show3DBuildings: boolean;
    toggle3DBuildings: () => void;
    elevationGrid: number[][] | null;
    elevationMetadata: { latMin: number; lngMin: number; latMax: number; lngMax: number } | null;
    isFetchingElevation: boolean;
    fetchElevationData: (siteId: string) => Promise<void>;

    // Terrain Analysis
    terrainAnalysis: TerrainAnalysis | null;
    isFetchingTerrain: boolean;
    fetchTerrainAnalysis: (siteId: string) => Promise<void>;

    // Design Inspiration
    inspirationPrompt: { style?: string, material?: string, feature?: string } | null;
    setInspirationPrompt: (prompt: { style?: string, material?: string, feature?: string } | null) => void;

    // Field-Based Massing Weights
    fieldWeights: { solar: number; view: number; noise: number; access: number };
    setFieldWeights: (weights: Partial<{ solar: number; view: number; noise: number; access: number }>) => void;

    // Visual Layers
    // Visual Layers
    showNoiseMap: boolean;
    toggleNoiseMap: () => void;
    showH3Grid: boolean;
    toggleH3Grid: () => void;

    // Facade Analysis
    facadeAnalysis: FacadeAnalysis | null;
    isFetchingFacade: boolean;
    facadeAnalysisAbortController: AbortController | null;
    abortFacadeAnalysis: () => void;
    isAnalyzingDeepFacade: boolean;
    deepFacadeAnalysis: any | null;
    analysisProvider: 'local' | 'gemini' | 'openai' | 'claude' | 'segformer';
    setAnalysisProvider: (provider: 'local' | 'gemini' | 'openai' | 'claude' | 'segformer') => void;
    selectedRoads: RoadFeature[];
    groupedAnalyses: Record<string, FacadeAnalysis>;
    focusedStreetName: string | null;
    setFocusedStreetName: (name: string | null) => void;
    toggleRoadSelection: (road: RoadFeature) => void;
    analyzeSelectedRoads: () => Promise<void>;
    fetchFacadeAnalysis: (groupName: string, options?: { maxSnapshots?: number, signal?: AbortSignal }) => Promise<void>;
    fetchDeepFacadeAnalysis: (groupName: string) => Promise<void>;
    setProgress: (progress: number) => void;
    findNearestProgress: (lat: number, lng: number) => number;
    handleStreetHover: (lat: number, lng: number, name: string) => void;

    showPOIs: boolean;
    setShowPOIs: (show: boolean) => void;

    // H3 Hex Grid Focus & Scalar Intelligence
    activeScale: import('./moduleRegistryStore').AnalysisScale;
    setSystemScale: (scale: import('./moduleRegistryStore').AnalysisScale) => void;

    h3Index: string | null; // This is now the PRIORITY selection (e.g. from tapping a POI)
    setH3Index: (index: string | null, fetchContext?: boolean) => void;

    centerH3Index: string | null; // Background focus (midpoint)
    viewportH3Cells: string[];   // Visible inventory
    setViewportH3Data: (center: string, cells: string[]) => void;

    fetchHexContext: (index: string) => Promise<void>;

    // Animation State
    animationState: AnimationState;
    setAnimationProgress: (progress: number) => void;
    startAnimation: (path: { lat: number; lng: number }[], snapshots?: any[]) => void;
    stopAnimation: () => void;

    // Debugging
    debugLogs: string[];
    addDebugLog: (msg: string) => void;
    clearDebugLogs: () => void;

    // City-Wide Batch Archive
    cityArchiveJobId: string | null;
    cityArchiveStatus: {
        status: string;
        progress: number;
        total_tracts: number;
        completed_tracts: number;
        images_archived?: number;
        estimated_total_images?: number;
        current_geoid: string | null;
        city_boundary_geojson?: any;
    } | null;
    citySamplesPerTract: number;
    setCitySamplesPerTract: (n: number) => void;
    isSmartSampling: boolean;
    setSmartSampling: (active: boolean) => void;
    startCityArchive: (city: string, interval_m?: number, job_id?: string, samples_per_tract?: number, cache_only?: boolean, max_tracts?: number) => Promise<void>;
    citySamplingDots: any | null; // Dedicated GeoJSON for preview points
    setCitySamplingDots: (dots: any | null) => void;
    commercialCorridorsGeoJSON: any | null; // GeoJSON FeatureCollection of corridor road LineStrings
    setCommercialCorridorsGeoJSON: (geojson: any | null) => void;

    // POI Scanning (Corridor Identification)
    poiScanJobId: string | null;
    cityPoiScanStatus: any | null;
    startPoiScan: (city: string) => Promise<void>;
    pollPoiScanStatus: () => Promise<void>;
    pollCityArchiveStatus: () => Promise<void>;

    // Live Streaming Status (from Color Analysis Slice)
    sampleIntervalM: number;
    setSampleIntervalM: (m: number) => void;

    // Color Research / Retail Analysis
    activeRetailMode: boolean;
    setActiveRetailMode: (active: boolean) => void;
    retailStep: 'selecting' | 'configuring' | 'running' | null;
    setRetailStep: (step: 'selecting' | 'configuring' | 'running' | null) => void;
    simulationMode: boolean;
    setSimulationMode: (active: boolean) => void;

    retailSelectionBox: { north: number, south: number, east: number, west: number } | null;
    retailWalkshedPreview: any | null;
    setRetailSelectionBox: (box: { north: number, south: number, east: number, west: number } | null) => void;
    setRetailWalkshedPreview: (geojson: any | null) => void;
    // Accumulated sample points during running analysis (multi-select while streaming)
    activeRetailSamples: { lat: number, lng: number, id?: string, name?: string }[];
    addActiveRetailSample: (sample: { lat: number, lng: number, id?: string, name?: string }) => void;
    clearActiveRetailSamples: () => void;
    // Active GSV dot index for map <-> panel sync
    activeRetailGSVDotIndex: number | null;
    setActiveRetailGSVDotIndex: (idx: number | null) => void;
    // Toggle between GSV-red-dot mode and dominant-color-dot mode on the map
    retailColorMapMode: boolean;
    setRetailColorMapMode: (active: boolean) => void;
    retailSignageHeatmapMode: boolean;
    setRetailSignageHeatmapMode: (active: boolean) => void;
    // Persist GSV images globally per POI
    retailGsvCache: Record<string, any[]>;
    cacheRetailGsvImages: (poiId: string, images: any[]) => void;
    // Dual-POI comparison navigation
    dualComparisonIndex: number;
    setDualComparisonIndex: (idx: number) => void;
    // Stitched street geometry for walkshed highlight layer
    retailWalkshedStreetGeometry: { type: string; geometry: { type: string; coordinates: number[][] } }[] | null;
    setRetailWalkshedStreetGeometry: (features: { type: string; geometry: { type: string; coordinates: number[][] } }[] | null) => void;
    pendingRetailAutoRun: { distance: number; pois: any[] } | null;
    setPendingRetailAutoRun: (payload: { distance: number; pois: any[] } | null) => void;
    retailShowResults: boolean;
    setRetailShowResults: (show: boolean) => void;
    // City-wide analysis cache mode (True = Cache, False = Live)
    cityAnalysisCacheMode: boolean;
    setCityAnalysisCacheMode: (active: boolean) => void;
    // Analysis view: 'image' (per-pair) or 'tract' (aggregated)
    cityAnalysisView: 'image' | 'tract';
    setCityAnalysisView: (view: 'image' | 'tract') => void;

    // Selected POI street highlight centre (10km ring around clicked POI)
    selectedPoiStreetCenter: { lat: number; lng: number } | null;
    setSelectedPoiStreetCenter: (center: { lat: number; lng: number } | null) => void;

    // Live walkshed distance driven by the PoiContextStrip slider (shared with map)
    poiWalkshedDistance: number;
    setPoiWalkshedDistance: (d: number) => void;

    // Pooling configuration (exposed in Stage I card)
    poolingConfig: {
        sample_m: number;
        gsv_pitch: number;
        gsv_size: '400x300' | '640x480' | '800x600';
        skip_segmentation: boolean;
        maxSamples: number | null;
        singleDirection: boolean; // New: fetch in one direction only
    };
    setPoolingConfig: (cfg: Partial<AnalysisStore['poolingConfig']>) => void;

    // Unified Preview & Sampling (Workspace Level)
    highlightedRoads: any | null; // GeoJSON of roads to highlight
    setHighlightedRoads: (roads: any | null) => void;
    previewPoints: { lat: number, lng: number }[]; // Dots on the map
    setPreviewPoints: (pts: { lat: number, lng: number }[]) => void;
    fetchWalkshedPreview: (distance: number, pois: { lat: number, lng: number }[], interval: number, site_polygon?: { lat: number, lng: number }[]) => Promise<void>;


    // ── Universal multi-POI selection (shared across all modules) ──────────────
    universalSelectedPois: import('../lib/poiSelection').SelectedPoi[];
    toggleUniversalPoi: (poi: import('../lib/poiSelection').SelectedPoi) => void;
    setUniversalSelectedPois: (pois: import('../lib/poiSelection').SelectedPoi[]) => void;
    removeUniversalPoi: (id: string) => void;
    clearUniversalPois: () => void;

    // Lookup POI caching for mapping
    lookupPois: { lat: number, lng: number, name?: string, id?: string }[];
    setLookupPois: (pois: { lat: number, lng: number, name?: string, id?: string }[]) => void;

    // GIS Layers (Phase 2)
    gisLayers: {
        uhi: any | null;
        wind_micro: any | null;
        subsurface: any | null;
        section: any | null;
        infrastructure: any | null; // Added
        cultural: any | null;       // Added
        income_polygons?: any | null;
    };
    gisData: any | null;
    activeGISLayer: string | null;
    setActiveGISLayer: (layer: string | null) => void;
    isFetchingGIS: boolean;
    fetchGISData: (lat: number, lng: number) => Promise<void>;
    sectionLine: { points: { lat: number; lng: number }[] } | null;
    setSectionLine: (line: { points: { lat: number; lng: number }[] } | null) => void;
    fetchSectionAnalysis: (points: { lat: number; lng: number }[]) => Promise<void>;

    // Lab Modes (e.g. Census Overlay)
    activeLabMode: 'census' | 'none' | string | null;
    setActiveLabMode: (mode: 'census' | 'none' | string | null) => void;

    // POI Analytics Internal State
    _poiAnalyticsPinCoords: { lat: number; lng: number } | null;
    _setPoiAnalyticsPinCoords: (coords: { lat: number; lng: number } | null) => void;
    _poiAnalyticsFeatures: Array<{id?:number|string;name:string;category:string;groupId:string;color:string;lat:number;lng:number;ownership?:string;website?:string}>;
    _setPoiAnalyticsFeatures: (feats: Array<{id?:number|string;name:string;category:string;groupId:string;color:string;lat:number;lng:number;ownership?:string;website?:string}>) => void;
    poiViewMode: 'category' | 'ownership' | 'website';
    setPoiViewMode: (mode: 'category' | 'ownership' | 'website') => void;


    // City Scale Parameters
    analysisScale: 'neighborhood' | 'city';
    setAnalysisScale: (scale: 'neighborhood' | 'city') => void;
    cityQuery: string;
    setCityQuery: (q: string) => void;

    // Orchestration
    lastFetchLocation: { lat: number, lng: number, timestamp: number } | null;


    // --- New Data Integrations ---
    infrastructureData: any | null;
    isFetchingInfrastructure: boolean;
    fetchInfrastructure: (lat: number, lng: number) => Promise<void>;

    culturalPulseData: any | null;
    isFetchingCulturalPulse: boolean;
    fetchCulturalPulse: (lat: number, lng: number) => Promise<void>;

    incomeData: any | null;
    fetchIncomeData: (lat: number, lng: number) => Promise<void>;

    selectedTract: { geoid: string; income: number; name?: string; commercial_count?: number } | null;
    setSelectedTract: (tract: { geoid: string; income: number; name?: string; commercial_count?: number } | null) => void;

    evStations: any[];
    showEVStations: boolean;
    toggleEVStations: () => void;
    fetchEVStations: (lat: number, lng: number) => Promise<void>;

    realSurfaceTemp: { value: number, unit: string, period: string } | null;
    fetchRealSurfaceTemp: (lat: number, lng: number, season?: string) => Promise<void>;

    // Mobility Analysis
    mobilityData: MobilityData | null;
    isFetchingMobility: boolean;
    mobilityOverlays: MobilityOverlays;
    toggleMobilityOverlay: (key: keyof MobilityOverlays) => void;
    fetchMobilityData: (lat: number, lng: number, radius?: number) => Promise<void>;

    // Persistence
    isFetchingPersistence: boolean;
    fetchSites: () => Promise<void>;
    saveSite: (site: Site) => Promise<void>;
    searches: SearchRecord[];
    fetchSearches: () => Promise<void>;
    logSearch: (query: string, lat: number, lng: number) => Promise<void>;

    // Global Search State
    locationSearchQuery: string;
    setLocationSearchQuery: (query: string) => void;
    projectSearchQuery: string;
    setProjectSearchQuery: (query: string) => void;
    projectSearches: string[]; // History of project search queries
    logProjectSearch: (query: string) => void;
    clearAllSearches: () => void;

    bookmarks: Bookmark[];
    folders: Folder[];
    activeFolderId: number | null;
    setActiveFolderId: (id: number | null) => void;
    fetchBookmarks: () => Promise<void>;
    fetchFolders: () => Promise<void>;
    addBookmark: (bookmark: Omit<Bookmark, 'id' | 'timestamp'>) => Promise<void>;
    addFolder: (name: string, phase?: number, tool_ids?: string[]) => Promise<Folder | undefined>;
    removeBookmark: (id: number) => Promise<void>;
    removeFolder: (id: number) => Promise<void>;
    loadProject: (projectId: number) => Promise<void>;

    // Road Analysis Module
    roadAnalysisActive: boolean;
    focusedRoadBlocks: RoadBlock[];
    startRoadAnalysis: (roadName: string, lat?: number, lng?: number, isMidpoint?: boolean) => Promise<void>;
    syncSegmentationThresholds: () => Promise<void>;
    stopRoadAnalysis: () => void;

    // GSV Specific Point
    selectedGSVPoint: { lat: number; lng: number; heading: number; blockIndex?: number; } | null;
    setSelectedGSVPoint: (point: { lat: number; lng: number; heading: number; blockIndex?: number; } | null) => void;
    gsvData: any;
    isFetchingGSV: boolean;
    fetchGSVImages: (lat: number, lng: number, heading: number) => Promise<void>;

    // Storefront Samples (Urban AI tab)
    storefrontSamples: StorefrontSample[];
    currentStorefrontRoadKey: string | null;
    isFetchingStorefront: boolean;
    hoveredStorefrontIndex: number | null;
    setHoveredStorefrontIndex: (i: number | null) => void;
    fetchStorefrontSamples: (roadSegment: { lat: number; lng: number }[], midpoint?: { lat: number; lng: number }) => Promise<void>;
    addManualSamplePoint: (lat: number, lng: number, heading: number) => Promise<void>;
    clearStorefrontSamples: () => void;

    isClipSegModalOpen: boolean;
    setClipSegModalOpen: (open: boolean) => void;

    // CLIPSeg State
    clipsegStats: Record<string, any>;
    setClipsegStats: (stats: Record<string, any>) => void;
    fetchClipsegStats: () => Promise<void>;

    // Segmentation Settings
    segmentationThresholds: Record<string, number>;
    setSegmentationThreshold: (className: string, val: number) => Promise<void>;
    clearSegmentation: () => Promise<void>;

    // Real-time analysis stream
    streamStatus: string;
    setStreamStatus: (status: string) => void;
    streamImages: any[];
    setStreamImages: (images: any[]) => void;
    addStreamImages: (images: any[]) => void;


    // Theme Management
    theme: 'dark' | 'light';
    setTheme: (theme: 'dark' | 'light') => void;

    // Available GSV Cache Index
    availableGsvCache: { lat: number; lng: number }[];
    fetchAvailableGsvCache: () => Promise<void>;

    // Global Reset
    resetAll: () => void;


}

export interface WeatherData {
    metadata: {
        city: string;
        country: string;
        lat: number;
        lon: number;
        elevation: number;
        timezone: number;
        monthly_average_temp?: number[];
        wind_speed?: number[];
        wind_direction?: number[];
    };
    content: string;
}

export interface PlanningParams {
    region: string;
    airport_type: string;
    hub_status?: string;
    center?: { lat: number, lng: number };
    radius?: number; // km
}

export interface PlanningResult {
    recommended_zones: RecommendedZone[];
    status: string;
}

export interface RecommendedZone {
    id: number;
    coords: [number, number]; // lat, lng
    nearest_town: string;
    distance_to_town_km: number;
    score: number;
    explanation: string;
}

// ── Composed Store ────────────────────────────────────────────────────────────
// useAnalysisStore public API is unchanged for all consumers.
export const useAnalysisStore = create<AnalysisStore>((...args) => ({
    ...createColorAnalysisSlice(...args),
    ...createCityArchiveSlice(...args),
    ...createPersistenceSlice(...args),
    ...createWorkspaceSlice(...args),
    ...createSiteAnalysisSlice(...args),
}));
