/**
 * src/store/slices/siteAnalysisSlice.ts
 * WebCAD — Site-Level Analysis State (Roads, GSV, Facade, Mobility, Context)
 * Extracted from analysisStore.ts (Phase 5 store decomposition)
 */
import type {
    RoadFeature, SiteContext, FacadeAnalysis, MobilityData, MobilityOverlays,
    TransportHotspot, CompassSegment, NetworkStats, AnimationState,
} from '../../analysisStore';
import type { RoadBlock } from '../../../services/roadAnalysis';
import type { TerrainAnalysis } from '../../../types/schema';
import type { StorefrontSample } from '../../analysisStore';

export interface SiteAnalysisSlice {
    // Context
    siteContext: SiteContext | null;
    isFetchingContext: boolean;
    fetchFullContext: (lat: number, lng: number, siteId?: string) => Promise<void>;
    fetchUrbanContext: (lat: number, lng: number, siteId?: string) => Promise<void>;
    fetchPlaces: (lat: number, lng: number) => Promise<void>;
    poiData: any[];
    fetchPOI: (lat: number, lng: number) => Promise<void>;

    // Roads
    roads: RoadFeature[];
    setRoads: (roads: RoadFeature[]) => void;
    clearRoads: () => void;
    showRoadLabels: boolean;
    toggleRoadLabels: () => void;
    addInferredRoads: (roads: RoadFeature[]) => void;
    isAnalyzingRoads: boolean;
    analysisStatus: string | null;
    analyzeRoads: (lat: number, lng: number) => Promise<void>;
    roadAnalysisActive: boolean;
    focusedRoadBlocks: RoadBlock[];
    startRoadAnalysis: (roadName: string, lat?: number, lng?: number, isMidpoint?: boolean) => Promise<void>;
    syncSegmentationThresholds: () => Promise<void>;
    stopRoadAnalysis: () => void;
    selectedRoads: RoadFeature[];
    groupedAnalyses: Record<string, FacadeAnalysis>;
    focusedStreetName: string | null;
    setFocusedStreetName: (name: string | null) => void;
    toggleRoadSelection: (road: RoadFeature) => void;
    analyzeSelectedRoads: () => Promise<void>;

    // Transport
    transportToggles: { road: boolean; bus: boolean; rail: boolean; subway: boolean; ferry: boolean };
    setTransportToggle: (key: keyof SiteAnalysisSlice['transportToggles'], value: boolean) => void;
    transportHotspots: TransportHotspot[];
    selectedHotspotId: string | null;
    setSelectedHotspotId: (id: string | null) => void;
    transportCompassData: CompassSegment[];
    networkStats: NetworkStats | null;

    // Facade
    facadeAnalysis: FacadeAnalysis | null;
    isFetchingFacade: boolean;
    facadeAnalysisAbortController: AbortController | null;
    abortFacadeAnalysis: () => void;
    isAnalyzingDeepFacade: boolean;
    deepFacadeAnalysis: any | null;
    analysisProvider: 'local' | 'gemini' | 'openai' | 'claude' | 'segformer';
    setAnalysisProvider: (provider: SiteAnalysisSlice['analysisProvider']) => void;
    fetchFacadeAnalysis: (groupName: string, options?: { maxSnapshots?: number; signal?: AbortSignal }) => Promise<void>;
    fetchDeepFacadeAnalysis: (groupName: string) => Promise<void>;
    setProgress: (progress: number) => void;
    findNearestProgress: (lat: number, lng: number) => number;
    handleStreetHover: (lat: number, lng: number, name: string) => void;

    // GSV
    selectedGSVPoint: { lat: number; lng: number; heading: number; blockIndex?: number } | null;
    setSelectedGSVPoint: (point: SiteAnalysisSlice['selectedGSVPoint']) => void;
    gsvData: any;
    isFetchingGSV: boolean;
    fetchGSVImages: (lat: number, lng: number, heading: number) => Promise<void>;
    availableGsvCache: { lat: number; lng: number }[];
    fetchAvailableGsvCache: () => Promise<void>;

    // Storefront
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
    clipsegStats: Record<string, any>;
    setClipsegStats: (stats: Record<string, any>) => void;
    fetchClipsegStats: () => Promise<void>;

    // Segmentation
    segmentationThresholds: Record<string, number>;
    setSegmentationThreshold: (className: string, val: number) => Promise<void>;
    clearSegmentation: () => Promise<void>;

    // Elevation
    showSiteContours: boolean;
    toggleSiteContours: () => void;
    show3DBuildings: boolean;
    toggle3DBuildings: () => void;
    elevationGrid: number[][] | null;
    elevationMetadata: { latMin: number; lngMin: number; latMax: number; lngMax: number } | null;
    isFetchingElevation: boolean;
    fetchElevationData: (siteId: string) => Promise<void>;

    // Terrain
    terrainAnalysis: TerrainAnalysis | null;
    isFetchingTerrain: boolean;
    fetchTerrainAnalysis: (siteId: string) => Promise<void>;

    // Walkability
    walkabilityPolygon: { lat: number; lng: number }[] | null;
    isFetchingWalkability: boolean;
    showWalkability: boolean;
    toggleWalkability: () => void;
    fetchWalkability: (lat: number, lng: number) => Promise<void>;

    // Mobility
    mobilityData: MobilityData | null;
    isFetchingMobility: boolean;
    mobilityOverlays: MobilityOverlays;
    toggleMobilityOverlay: (key: keyof MobilityOverlays) => void;
    fetchMobilityData: (lat: number, lng: number, radius?: number) => Promise<void>;

    // Animation
    animationState: AnimationState;
    setAnimationProgress: (progress: number) => void;
    startAnimation: (path: { lat: number; lng: number }[], snapshots?: any[]) => void;
    stopAnimation: () => void;

    // Visual / map analysis
    isAnalyzingMap: boolean;
    setIsAnalyzingMap: (analyzing: boolean) => void;

    // Infra + Cultural + EV
    infrastructureData: any | null;
    isFetchingInfrastructure: boolean;
    fetchInfrastructure: (lat: number, lng: number) => Promise<void>;
    culturalPulseData: any | null;
    isFetchingCulturalPulse: boolean;
    fetchCulturalPulse: (lat: number, lng: number) => Promise<void>;
    evStations: any[];
    showEVStations: boolean;
    toggleEVStations: () => void;
    fetchEVStations: (lat: number, lng: number) => Promise<void>;
    realSurfaceTemp: { value: number; unit: string; period: string } | null;
    fetchRealSurfaceTemp: (lat: number, lng: number, season?: string) => Promise<void>;
}

export const siteAnalysisDefaults: Omit<SiteAnalysisSlice,
    'fetchFullContext' | 'fetchUrbanContext' | 'fetchPlaces' | 'fetchPOI' |
    'setRoads' | 'clearRoads' | 'toggleRoadLabels' | 'addInferredRoads' | 'analyzeRoads' |
    'startRoadAnalysis' | 'syncSegmentationThresholds' | 'stopRoadAnalysis' |
    'setFocusedStreetName' | 'toggleRoadSelection' | 'analyzeSelectedRoads' |
    'setTransportToggle' | 'setSelectedHotspotId' |
    'abortFacadeAnalysis' | 'setAnalysisProvider' |
    'fetchFacadeAnalysis' | 'fetchDeepFacadeAnalysis' | 'setProgress' | 'findNearestProgress' | 'handleStreetHover' |
    'setSelectedGSVPoint' | 'fetchGSVImages' | 'fetchAvailableGsvCache' |
    'setHoveredStorefrontIndex' | 'fetchStorefrontSamples' | 'addManualSamplePoint' | 'clearStorefrontSamples' |
    'setClipSegModalOpen' | 'setClipsegStats' | 'fetchClipsegStats' |
    'setSegmentationThreshold' | 'clearSegmentation' |
    'toggleSiteContours' | 'toggle3DBuildings' | 'fetchElevationData' |
    'fetchTerrainAnalysis' | 'toggleWalkability' | 'fetchWalkability' |
    'toggleMobilityOverlay' | 'fetchMobilityData' |
    'setAnimationProgress' | 'startAnimation' | 'stopAnimation' |
    'setIsAnalyzingMap' |
    'fetchInfrastructure' | 'fetchCulturalPulse' | 'toggleEVStations' | 'fetchEVStations' | 'fetchRealSurfaceTemp'
> = {
    siteContext: null,
    isFetchingContext: false,
    poiData: [],
    roads: [],
    showRoadLabels: false,
    isAnalyzingRoads: false,
    analysisStatus: null,
    roadAnalysisActive: false,
    focusedRoadBlocks: [],
    selectedRoads: [],
    groupedAnalyses: {},
    focusedStreetName: null,
    transportToggles: { road: true, bus: true, rail: true, subway: true, ferry: true },
    transportHotspots: [],
    selectedHotspotId: null,
    transportCompassData: [],
    networkStats: null,
    facadeAnalysis: null,
    isFetchingFacade: false,
    facadeAnalysisAbortController: null,
    isAnalyzingDeepFacade: false,
    deepFacadeAnalysis: null,
    analysisProvider: 'segformer',
    selectedGSVPoint: null,
    gsvData: null,
    isFetchingGSV: false,
    availableGsvCache: [],
    storefrontSamples: [],
    currentStorefrontRoadKey: null,
    isFetchingStorefront: false,
    hoveredStorefrontIndex: null,
    isClipSegModalOpen: false,
    clipsegStats: {},
    segmentationThresholds: {},
    showSiteContours: false,
    show3DBuildings: true,
    elevationGrid: null,
    elevationMetadata: null,
    isFetchingElevation: false,
    terrainAnalysis: null,
    isFetchingTerrain: false,
    walkabilityPolygon: null,
    isFetchingWalkability: false,
    showWalkability: false,
    mobilityData: null,
    isFetchingMobility: false,
    mobilityOverlays: {
        pedestrianInfra: false, cyclingInfra: false, activityHotspots: false,
        pedestrianFlow: false, cyclingFlow: false, gatewayFlows: false,
    },
    animationState: { isActive: false, progress: 0, currentPath: [], snapshots: [] },
    isAnalyzingMap: false,
    infrastructureData: null,
    isFetchingInfrastructure: false,
    culturalPulseData: null,
    isFetchingCulturalPulse: false,
    evStations: [],
    showEVStations: false,
    realSurfaceTemp: null,
};
