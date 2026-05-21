/**
 * src/store/slices/colorAnalysisSlice.ts
 * WebCAD — Street Color Analysis (Retail/GSV) Module State
 * Extracted from analysisStore.ts (Phase 5 store decomposition)
 */

// ── Types ─────────────────────────────────────────────────────────────────────
export interface ColorAnalysisSlice {
    // Module activation
    activeRetailMode: boolean;
    setActiveRetailMode: (active: boolean) => void;
    retailStep: 'selecting' | 'configuring' | 'running' | null;
    setRetailStep: (step: 'selecting' | 'configuring' | 'running' | null) => void;
    simulationMode: boolean;
    setSimulationMode: (active: boolean) => void;

    // Walkshed geometry
    retailSelectionBox: { north: number; south: number; east: number; west: number } | null;
    retailWalkshedPreview: any | null;
    setRetailSelectionBox: (box: ColorAnalysisSlice['retailSelectionBox']) => void;
    setRetailWalkshedPreview: (geojson: any | null) => void;
    retailWalkshedStreetGeometry: { type: string; geometry: { type: string; coordinates: number[][] } }[] | null;
    setRetailWalkshedStreetGeometry: (features: ColorAnalysisSlice['retailWalkshedStreetGeometry']) => void;

    // Active samples during streaming
    activeRetailSamples: { lat: number; lng: number; id?: string; name?: string }[];
    addActiveRetailSample: (sample: { lat: number; lng: number; id?: string; name?: string }) => void;
    clearActiveRetailSamples: () => void;

    // Map sync
    activeRetailGSVDotIndex: number | null;
    setActiveRetailGSVDotIndex: (idx: number | null) => void;
    retailColorMapMode: boolean;
    setRetailColorMapMode: (active: boolean) => void;
    retailSignageHeatmapMode: boolean;
    setRetailSignageHeatmapMode: (active: boolean) => void;

    // GSV image cache
    retailGsvCache: Record<string, any[]>;
    cacheRetailGsvImages: (poiId: string, images: any[]) => void;

    // UI state
    dualComparisonIndex: number;
    setDualComparisonIndex: (idx: number) => void;
    pendingRetailAutoRun: { distance: number; pois: any[] } | null;
    setPendingRetailAutoRun: (payload: { distance: number; pois: any[] } | null) => void;
    retailShowResults: boolean;
    setRetailShowResults: (show: boolean) => void;

    // City-wide analysis config
    cityAnalysisCacheMode: boolean;
    setCityAnalysisCacheMode: (active: boolean) => void;
    cityAnalysisView: 'image' | 'tract';
    setCityAnalysisView: (view: 'image' | 'tract') => void;

    // POI street highlight
    selectedPoiStreetCenter: { lat: number; lng: number } | null;
    setSelectedPoiStreetCenter: (center: { lat: number; lng: number } | null) => void;

    // Walkshed distance (shared with map slider)
    poiWalkshedDistance: number;
    setPoiWalkshedDistance: (d: number) => void;

    // GSV pooling config
    poolingConfig: {
        sample_m: number;
        gsv_pitch: number;
        gsv_size: '400x300' | '640x480' | '800x600';
        skip_segmentation: boolean;
        maxSamples: number | null;
        singleDirection: boolean;
    };
    setPoolingConfig: (cfg: Partial<ColorAnalysisSlice['poolingConfig']>) => void;

    // Real-time stream
    streamStatus: string;
    setStreamStatus: (status: string) => void;
    streamImages: any[];
    setStreamImages: (images: any[]) => void;
    addStreamImages: (images: any[]) => void;

    // Color research config
    colorResearchConfig: { vibrancy_weight: number; chroma_min: number; hue_bias: number; diversity_threshold: number };
    setColorResearchConfig: (cfg: Partial<ColorAnalysisSlice['colorResearchConfig']>) => void;

    // Lab mode
    activeLabMode: 'census' | 'none' | string | null;
    setActiveLabMode: (mode: 'census' | 'none' | string | null) => void;

    // Analysis scale
    analysisScale: 'neighborhood' | 'city';
    setAnalysisScale: (scale: 'neighborhood' | 'city') => void;
    cityQuery: string;
    setCityQuery: (q: string) => void;
    sampleIntervalM: number;
    setSampleIntervalM: (m: number) => void;
}

// ── Default values ────────────────────────────────────────────────────────────
export const colorAnalysisDefaults: Omit<ColorAnalysisSlice,
    'setActiveRetailMode' | 'setRetailStep' | 'setSimulationMode' |
    'setRetailSelectionBox' | 'setRetailWalkshedPreview' | 'setRetailWalkshedStreetGeometry' |
    'addActiveRetailSample' | 'clearActiveRetailSamples' |
    'setActiveRetailGSVDotIndex' | 'setRetailColorMapMode' | 'setRetailSignageHeatmapMode' |
    'cacheRetailGsvImages' | 'setDualComparisonIndex' |
    'setPendingRetailAutoRun' | 'setRetailShowResults' |
    'setCityAnalysisCacheMode' | 'setCityAnalysisView' |
    'setSelectedPoiStreetCenter' | 'setPoiWalkshedDistance' | 'setPoolingConfig' |
    'setStreamStatus' | 'setStreamImages' | 'addStreamImages' |
    'setColorResearchConfig' | 'setActiveLabMode' |
    'setAnalysisScale' | 'setCityQuery' | 'setSampleIntervalM'
> = {
    activeRetailMode: false,
    retailStep: 'selecting',
    simulationMode: false,
    retailSelectionBox: null,
    retailWalkshedPreview: null,
    retailWalkshedStreetGeometry: null,
    activeRetailSamples: [],
    activeRetailGSVDotIndex: null,
    retailColorMapMode: false,
    retailSignageHeatmapMode: false,
    retailGsvCache: {},
    dualComparisonIndex: 0,
    pendingRetailAutoRun: null,
    retailShowResults: false,
    cityAnalysisCacheMode: false,
    cityAnalysisView: 'image',
    selectedPoiStreetCenter: null,
    poiWalkshedDistance: 400,
    poolingConfig: {
        sample_m: 50,
        gsv_pitch: 0,
        gsv_size: '640x480',
        skip_segmentation: false,
        maxSamples: null,
        singleDirection: false,
    },
    streamStatus: '',
    streamImages: [],
    colorResearchConfig: { vibrancy_weight: 1.0, chroma_min: 20, hue_bias: 0, diversity_threshold: 0.3 },
    activeLabMode: 'none',
    analysisScale: 'neighborhood',
    cityQuery: '',
    sampleIntervalM: 80,
};
