import type { StateCreator } from 'zustand';
import type { AnalysisStore } from '../../analysisStore';

// POI Analytics feature shape
type PoiAnalyticsFeature = {
    id?: number | string;
    name: string;
    category: string;
    groupId: string;
    color: string;
    lat: number;
    lng: number;
    ownership?: string;
    website?: string;
};

type PoiAnalyticsPin = { lat: number; lng: number } | null;

// Color Analysis Module — Street Color / GSV / Retail State
export const createColorAnalysisSlice: StateCreator<AnalysisStore, [], [], any> = (set, get) => ({
    colorResearchConfig: { vibrancy_weight: 1.0, chroma_min: 15, hue_bias: 0, diversity_threshold: 0.15 },
    setColorResearchConfig: (cfg) => set(state => ({ colorResearchConfig: { ...state.colorResearchConfig, ...cfg } })),

    // City-Wide Batch Archive
    sampleIntervalM: 50,    // metres between corridor sample points
    setSampleIntervalM: (m: number) => set({ sampleIntervalM: m }),
    activeRetailMode: false,
    setActiveRetailMode: (active: boolean) => set({ activeRetailMode: active, retailStep: active ? 'selecting' : null, retailSelectionBox: null, retailWalkshedPreview: null, activeRetailSamples: [], dualComparisonIndex: 0, selectedPoiStreetCenter: null }),
    retailStep: null,
    setRetailStep: (step: any) => set({ retailStep: step }),
    simulationMode: true, // Default to simulation (placeholder) mode for safety
    setSimulationMode: (active: boolean) => set({ simulationMode: active }),
    retailSelectionBox: null,
    retailWalkshedPreview: null,
    setRetailSelectionBox: (box: any) => set({ retailSelectionBox: box }),
    setRetailWalkshedPreview: (geojson: any) => set({ retailWalkshedPreview: geojson }),
    // Accumulated active POIs during running
    activeRetailSamples: [],
    addActiveRetailSample: (sample: any) => set((s: any) => {
        const already = s.activeRetailSamples.find((p: any) => Math.abs(p.lat - sample.lat) < 0.0001 && Math.abs(p.lng - sample.lng) < 0.0001);
        if (already) return {};
        return { activeRetailSamples: [...s.activeRetailSamples, sample] };
    }),

    streamStatus: '',
    setStreamStatus: (s: string) => set({ streamStatus: s }),
    streamImages: [],
    setStreamImages: (imgs: any[]) => set({ streamImages: imgs }),
    addStreamImages: (imgs: any[]) => set((s: any) => ({ streamImages: [...s.streamImages, ...imgs] })),

    clearActiveRetailSamples: () => set({ activeRetailSamples: [], dualComparisonIndex: 0, activeRetailGSVDotIndex: null }),
    activeRetailGSVDotIndex: null,
    setActiveRetailGSVDotIndex: (idx: number | null) => set({ activeRetailGSVDotIndex: idx }),
    retailColorMapMode: false,
    setRetailColorMapMode: (active: boolean) => set({ retailColorMapMode: active }),
    retailSignageHeatmapMode: false,
    setRetailSignageHeatmapMode: (active: boolean) => set({ retailSignageHeatmapMode: active }),

    retailGsvCache: {},
    cacheRetailGsvImages: (poiId: string, images: any[]) => set((state: any) => ({
        retailGsvCache: {
            ...state.retailGsvCache,
            [poiId]: images
        }
    })),
    dualComparisonIndex: 0,
    setDualComparisonIndex: (idx: number) => set({ dualComparisonIndex: idx }),
    retailWalkshedStreetGeometry: null,
    setRetailWalkshedStreetGeometry: (features: any) => set({ retailWalkshedStreetGeometry: features }),

    // Selected POI street highlight
    selectedPoiStreetCenter: null,
    setSelectedPoiStreetCenter: (center: any) => set({ selectedPoiStreetCenter: center }),

    // Live walkshed distance driven by the PoiContextStrip slider
    poiWalkshedDistance: 250,
    setPoiWalkshedDistance: (d: number) => set({ poiWalkshedDistance: d }),

    poolingConfig: {
        sample_m: 25,
        gsv_pitch: 0,
        gsv_size: '640x480',
        skip_segmentation: false,
        maxSamples: 100,
        singleDirection: true
    },
    setPoolingConfig: (cfg: any) => set((s: any) => ({ poolingConfig: { ...s.poolingConfig, ...cfg } })),

    highlightedRoads: null,
    setHighlightedRoads: (roads: any) => set({ highlightedRoads: roads }),
    previewPoints: [],
    setPreviewPoints: (pts: any[]) => set({ previewPoints: pts }),

    fetchWalkshedPreview: async (dist: number, pois: any[], interval: number, site_polygon?: any) => {
        try {
            // ── H3-cell-based localStorage cache ─────────────────────────────
            // Use H3 res-8 cell (~460m hex) as key — same grouping the app uses.
            // Any site boundary within the same H3 cell = same corridors = instant.
            const center = pois[0];
            let coordKey: string | null = null;
            if (center) {
                try {
                    const { latLngToCell } = await import('h3-js');
                    const cell = latLngToCell(center.lat, center.lng, 8);
                    coordKey = `walkshed_v4_${cell}_${dist}`;
                } catch { coordKey = `walkshed_v4_${center.lat.toFixed(3)}_${center.lng.toFixed(3)}_${dist}`; }
            }

            if (coordKey) {
                try {
                    const cached = localStorage.getItem(coordKey);
                    if (cached) {
                        const { roads, points } = JSON.parse(cached);
                        set({ highlightedRoads: roads, previewPoints: points });
                        console.log(`%c[Walkshed] 💾 H3 cache hit — skipping OSM fetch`, 'color:#34d399;font-weight:700');
                        const { selectedSiteId, sites } = get();
                        if (selectedSiteId) {
                            set({ sites: sites.map((s: any) => s.id === selectedSiteId
                                ? { ...s, walkshed_roads: roads, walkshed_points: points, walkshed_dist: dist, walkshed_cached: true } as any
                                : s
                            )});
                        }
                        return;
                    }
                } catch { /* ignore */ }
            }

            const anchorHex = get().activeAnchorHex;
            const resp = await fetch('/analysis/modules/workspace/preview_walkshed', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    pois,
                    walk_m: dist,
                    sample_interval: interval,
                    single_direction: get().poolingConfig.singleDirection,
                    anchor_hex: anchorHex,
                    use_hex_snap: !!anchorHex,
                    site_polygon: site_polygon
                })
            });
            if (!resp.ok) throw new Error('Preview failed');
            const data = await resp.json();

            set({
                highlightedRoads: data.roads,
                previewPoints: data.points
            });

            // ── Persist to localStorage by H3 cell ───────────────────────────
            if (coordKey && data.roads) {
                try {
                    localStorage.setItem(coordKey, JSON.stringify({ roads: data.roads, points: data.points }));
                    console.log(`%c[Walkshed] 💾 Saved to H3 cache`, 'color:#34d399');
                } catch { /* quota */ }
            }

            // ── Cache walkshed in memory state (for this session) ────────────
            const { selectedSiteId, sites } = get();
            if (selectedSiteId && data.roads) {
                const roadCount = data.roads?.features?.length ?? 0;
                const updatedSites = sites.map((s: any) =>
                    s.id === selectedSiteId
                        ? {
                            ...s,
                            walkshed_roads: data.roads,   // in-memory only (not sent to DB)
                            walkshed_points: data.points, // in-memory only
                            walkshed_dist: dist,
                            walkshed_cached: true,
                            walkshed_segment_count: roadCount,
                        } as any
                        : s
                );
                set({ sites: updatedSites });
                console.log(`[Walkshed] ✓ Network cached in memory for site ${selectedSiteId} (${roadCount} segments)`);
            }

        } catch (e) {
            console.error('[Store] Unified preview fetch failed:', e);
        }
    },




    // Universal multi-POI selection
    universalSelectedPois: [],
    toggleUniversalPoi: (poi: any) => {
        const state = get();
        const exists = state.universalSelectedPois.some((p: any) => p.id === poi.id);

        // If we are adding a new POI and in Census mode, trigger data fetch
        if (!exists && state.activeLabMode === 'census') {
            state.fetchIncomeData(poi.lat, poi.lng);
        }

        set((state: any) => ({
            universalSelectedPois: exists
                ? state.universalSelectedPois.filter((p: any) => p.id !== poi.id)
                : [...state.universalSelectedPois, poi],
        }));
    },
    removeUniversalPoi: (id: string) => set((state: any) => ({
        universalSelectedPois: state.universalSelectedPois.filter((p: any) => p.id !== id),
    })),
    setUniversalSelectedPois: (pois: any[]) => set({ universalSelectedPois: pois }),
    clearUniversalPois: () => set({ universalSelectedPois: [] }),

    pendingRetailAutoRun: null,
    setPendingRetailAutoRun: (payload: any) => set({ pendingRetailAutoRun: payload }),
    retailShowResults: false,
    setRetailShowResults: (show: boolean) => set({ retailShowResults: show }),
    cityAnalysisCacheMode: true,
    setCityAnalysisCacheMode: (active: boolean) => set({ cityAnalysisCacheMode: active }),
    cityAnalysisView: 'image',
    setCityAnalysisView: (view: any) => set({ cityAnalysisView: view }),

    // Lookup POI caching for mapping
    lookupPois: [],
    setLookupPois: (pois: any[]) => {
        set({ lookupPois: pois });
        const { mapLabelLanguage, translatePOIs } = get();
        if (mapLabelLanguage && mapLabelLanguage !== '') {
            translatePOIs(mapLabelLanguage);
        }
    },

    activeLabMode: 'none',
    setActiveLabMode: (mode: any) => {
        set({ activeLabMode: mode });
    },

    showPOIs: true,
    setShowPOIs: (show: boolean) => set({ showPOIs: show }),

    // POI Analytics pin (tapped location center for radius ring)
    _poiAnalyticsPinCoords: null as PoiAnalyticsPin,
    _setPoiAnalyticsPinCoords: (coords: PoiAnalyticsPin) => set({ _poiAnalyticsPinCoords: coords }),

    // POI Analytics features (the raw POIs returned from queryRenderedFeatures)
    _poiAnalyticsFeatures: [] as PoiAnalyticsFeature[],
    _setPoiAnalyticsFeatures: (feats: PoiAnalyticsFeature[]) => set({ _poiAnalyticsFeatures: feats }),

    poiViewMode: 'category',
    setPoiViewMode: (mode: 'category' | 'ownership' | 'website') => set({ poiViewMode: mode }),


    // High-Fidelity Porosity Sandbox
    analysisScale: 'neighborhood',
    setAnalysisScale: (scale: any) => set({ analysisScale: scale }),
    cityQuery: 'Boston, MA',
    setCityQuery: (q: string) => set({ cityQuery: q }),
});
