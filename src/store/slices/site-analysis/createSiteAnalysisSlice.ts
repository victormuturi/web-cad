import type { StateCreator } from 'zustand';
import type { AnalysisStore } from '../../analysisStore';
import { useUIStore } from '../../uiStore';
import type { RoadFeature, SiteContext } from '../../analysisStore';

// Site Analysis Module — Roads, GSV, Facade, Mobility, Terrain, Context
export const createSiteAnalysisSlice: StateCreator<AnalysisStore, [], [], any> = (set, get) => ({
    roadAnalysisActive: false,

    focusedRoadBlocks: [],
    startRoadAnalysis: async (roadName: string, lat?: number, lng?: number, isMidpoint: boolean = false) => {
        let { roads } = get() as any;

        set({
            roadAnalysisActive: true,
            focusedRoadBlocks: [],
            focusedStreetName: roadName, // Link with existing focused street state
            selectedGSVPoint: null // Clear manual selection when starting auto-analysis
        });

        const normName = roadName.toLowerCase().replace(/ (st|street|ave|avenue|rd|road|dr|drive|pl|place)$/, '').trim();

        // If roads are missing and we have coords, fetch them
        const hasRoad = roads.some((r: any) => {
            if (!r.name) return false;
            const rNorm = r.name.toLowerCase().replace(/ (st|street|ave|avenue|rd|road|dr|drive|pl|place)$/, '').trim();
            return rNorm === normName || r.name.toLowerCase() === roadName.toLowerCase();
        });

        if (!hasRoad && lat !== undefined && lng !== undefined) {
            console.log(`[Store] startRoadAnalysis: Missing roads for ${roadName}, fetching...`);
            await get().analyzeRoads(lat, lng);
            const updated = get() as any;
            roads = updated.roads;
        }

        // We treat each OSM segment as its own block and sample it individually
        // as requested to avoid 'road joining' artifacts.
        const fullRoadPoints = roads.find((r: any) => r.name?.toLowerCase() === roadName.toLowerCase() ||
            r.name?.toLowerCase().includes(normName))?.points || [];

        const blocks: RoadBlock[] = fullRoadPoints.length >= 2 ? [{
            id: `block-${Date.now()}`,
            points: fullRoadPoints,
            name: roadName,
            color: '#4CD964'
        }] : [];

        set({ focusedRoadBlocks: blocks });

        // Sample directly from the clicked block/segment
        if (blocks.length > 0) {
            const midpoint = isMidpoint && lat && lng ? { lat, lng } : undefined;
            get().fetchStorefrontSamples(blocks[0].points, midpoint);
        }
    },
    syncSegmentationThresholds: async () => {
        const { segmentationThresholds } = get();
        try {
            await fetch('/analysis/segmentation-thresholds', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ thresholds: segmentationThresholds })
            });
            console.log('[Store] Thresholds synced to backend');
        } catch (e) {
            console.error('[Store] Failed to sync thresholds:', e);
        }
    },
    stopRoadAnalysis: () => set({
        roadAnalysisActive: false,
        focusedRoadBlocks: [],
        focusedStreetName: null,
        storefrontSamples: [],
        hoveredStorefrontIndex: null,
    }),

    selectedGSVPoint: null,
    setSelectedGSVPoint: (point) => {
        set({ selectedGSVPoint: point });
        if (point) {
            get().fetchGSVImages(point.lat, point.lng, point.heading);
        } else {
            set({ gsvData: null });
        }
    },
    gsvData: null,
    isFetchingGSV: false,
    fetchGSVImages: async (lat, lng, heading) => {
        set({ isFetchingGSV: true, gsvData: null });
        try {
            const response = await fetch('/analysis/gsv-directions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ lat, lng, heading })
            });
            const data = await response.json();
            if (data.status === 'success') {
                set({ gsvData: data.images });
            }
        } catch (e) {
            console.error('[AnalysisStore] fetchGSVImages failed:', e);
        } finally {
            set({ isFetchingGSV: false });
        }
    },

    // Storefront Samples (Urban AI tab)
    storefrontSamples: [],
    currentStorefrontRoadKey: null,
    isFetchingStorefront: false,
    hoveredStorefrontIndex: null,

    isClipSegModalOpen: false,
    setClipSegModalOpen: (open: boolean) => set({ isClipSegModalOpen: open }),
    clipsegStats: {},
    setClipsegStats: (stats: Record<string, any>) => set({ clipsegStats: stats }),
    fetchClipsegStats: async () => {
        try {
            const resp = await fetch('/analysis/segmentation-results');
            const data = await resp.json();
            if (data.status === 'success') {
                set({ clipsegStats: data.results });
            }
        } catch (e) {
            console.error('[STORE] fetchClipsegStats error:', e);
        }
    },
    setHoveredStorefrontIndex: (i) => set({ hoveredStorefrontIndex: i }),
    clearStorefrontSamples: () => set({ storefrontSamples: [], hoveredStorefrontIndex: null }),
    fetchStorefrontSamples: async (roadSegment: { lat: number; lng: number }[], midpoint?: { lat: number; lng: number }) => {
        if (!roadSegment || roadSegment.length === 0) return;

        const p1 = roadSegment[0];
        const p2 = roadSegment[roadSegment.length - 1];
        let roadKey = `road_${p1.lat.toFixed(4)}_${p1.lng.toFixed(4)}_${p2.lat.toFixed(4)}_${p2.lng.toFixed(4)}`;
        if (midpoint) {
            roadKey += `_mid_${midpoint.lat.toFixed(4)}_${midpoint.lng.toFixed(4)}`;
        }

        const currentState = get();
        if (currentState.currentStorefrontRoadKey === roadKey && currentState.storefrontSamples.length > 0) {
            return;
        }

        set({
            isFetchingStorefront: true,
            storefrontSamples: [],
            currentStorefrontRoadKey: roadKey
        });

        try {
            const resp = await fetch('/analysis/stream-storefront-samples', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ road_segment: roadSegment, count: 6, midpoint })
            });

            if (!resp.ok || !resp.body) {
                throw new Error(`Stream failed: ${resp.status}`);
            }

            const reader = resp.body.getReader();
            const decoder = new TextDecoder();
            let buffer = '';

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });

                const lines = buffer.split('\n');
                buffer = lines.pop() ?? '';

                for (const line of lines) {
                    const trimmed = line.trim();
                    if (!trimmed) continue;
                    try {
                        const sample = JSON.parse(trimmed);
                        set(state => ({
                            storefrontSamples: [...state.storefrontSamples, sample]
                        }));
                    } catch { /* skip */ }
                }
            }
        } catch (e) {
            console.error('[AnalysisStore] stream failed, falling back:', e);
            try {
                const resp = await fetch('/analysis/storefront-samples', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ road_segment: roadSegment, count: 6, midpoint })
                });
                const data = await resp.json();
                if (data.status === 'success') set({ storefrontSamples: data.samples });
            } catch (e2) {
                console.error('[AnalysisStore] fallback failed:', e2);
            }
        } finally {
            set({ isFetchingStorefront: false });
        }
    },
    addManualSamplePoint: async (lat, lng, heading) => {
        const state = get();
        const index = state.storefrontSamples.length;

        // Try to derive bearing from the active road if possible
        let bearing = heading;
        if (state.focusedRoadBlocks.length > 0) {
            const pts = state.focusedRoadBlocks[0].points;
            if (pts.length >= 2) {
                const p1 = pts[0];
                const p2 = pts[pts.length - 1];
                bearing = Math.atan2(p2.lng - p1.lng, p2.lat - p1.lat) * 180 / Math.PI;
                if (bearing < 0) bearing += 360;
            }
        }

        try {
            const resp = await fetch('/analysis/single-storefront-sample', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ lat, lng, bearing, index })
            });
            const data = await resp.json();
            if (data.status === 'success' && data.sample) {
                set(s => ({
                    storefrontSamples: [...s.storefrontSamples, data.sample]
                }));
            }
        } catch (e) {
            console.error('[AnalysisStore] addManualSamplePoint failed:', e);
        }
    },


    // Debugging
    facadeAnalysis: null,
    isFetchingFacade: false,
    facadeAnalysisAbortController: null,
    abortFacadeAnalysis: () => {
        const { facadeAnalysisAbortController } = get();
        if (facadeAnalysisAbortController) {
            facadeAnalysisAbortController.abort();
            set({ isFetchingFacade: false, facadeAnalysisAbortController: null });
            get().addDebugLog("Analysis cancelled by user.");
            useUIStore.getState().setStatus("Analysis Cancelled");
            // Clear selection on cancel too
            set({ selectedRoads: [] });
        }
    },
    isAnalyzingDeepFacade: false,
    deepFacadeAnalysis: null,
    analysisProvider: 'local' as const,
    setAnalysisProvider: (provider) => set({ analysisProvider: provider }),
    selectedRoads: [],
    groupedAnalyses: {},
    focusedStreetName: null,

    setFocusedStreetName: (name: string | null) => {
        const { groupedAnalyses } = get();
        set({ focusedStreetName: name });

        if (name && groupedAnalyses[name]) {
            const analysis = groupedAnalyses[name];
            get().startAnimation(analysis.path || [], analysis.snapshots || []);
        } else {
            get().stopAnimation();
        }
    },

    toggleRoadSelection: (road: RoadFeature) => {
        const { selectedRoads, focusedStreetName } = get();
        const isSelected = selectedRoads.some(r => r.id === road.id);
        const groupName = road.name || "Unnamed Street";

        let newSelected: RoadFeature[];
        if (isSelected) {
            newSelected = selectedRoads.filter(r => r.id !== road.id);
            if (focusedStreetName === groupName && !newSelected.some(r => (r.name || "Unnamed Street") === groupName)) {
                get().setFocusedStreetName(null);
            }
        } else {
            newSelected = [...selectedRoads, road];
            get().setFocusedStreetName(groupName);
        }

        set({ selectedRoads: newSelected });

        // Note: Auto-fetch removed. User must manually trigger analysis via UI or Enter key.
    },

    analyzeSelectedRoads: async () => {
        const { selectedRoads, addDebugLog } = get();
        if (selectedRoads.length === 0) return;

        addDebugLog(`Batch Analysis: Processing ${selectedRoads.length} segments...`);

        // Create AbortController
        const controller = new AbortController();
        set({ facadeAnalysisAbortController: controller });

        // 1. Group by Name
        const groups: Record<string, RoadFeature[]> = {};
        selectedRoads.forEach(r => {
            const name = r.name || "Unnamed Street";
            if (!groups[name]) groups[name] = [];
            groups[name].push(r);
        });

        try {
            // 2. Analyze all groups.
            for (const groupName of Object.keys(groups)) {
                if (controller.signal.aborted) break;
                await get().fetchFacadeAnalysis(groupName, { signal: controller.signal });
            }

            // Auto-deselect after completion if not aborted
            if (!controller.signal.aborted) {
                set({ selectedRoads: [], facadeAnalysisAbortController: null });
            }
        } catch (error: any) {
            if (error.name === 'AbortError') {
                addDebugLog("Batch analysis aborted.");
            } else {
                console.error("Batch analysis failed:", error);
            }
        } finally {
            if (get().facadeAnalysisAbortController === controller) {
                set({ facadeAnalysisAbortController: null });
            }
        }
    },
    // Theme Management
    availableGsvCache: [],
    fetchAvailableGsvCache: async () => {
        try {
            const resp = await fetch('/analysis/gsv/available-samples');
            const data = await resp.json();
            set({ availableGsvCache: data });
        } catch (e) {
            console.error('[Store] Failed to fetch available GSV cache:', e);
        }
    },
    setProgress: (progress) => set(s => ({
        animationState: { ...s.animationState, progress }
    })),

    findNearestProgress: (lat: number, lng: number): number => {
        const { animationState } = get();
        const path = animationState.currentPath;
        if (!path || path.length < 2) return 0;

        let minDist = Infinity;
        let nearestIdx = 0;

        for (let i = 0; i < path.length; i++) {
            const p = path[i];
            const dist = Math.sqrt(Math.pow(p.lat - lat, 2) + Math.pow(p.lng - lng, 2));
            if (dist < minDist) {
                minDist = dist;
                nearestIdx = i;
            }
        }

        return nearestIdx / (path.length - 1);
    },

    handleStreetHover: (lat, lng, name) => {
        const { groupedAnalyses, focusedStreetName, startAnimation, findNearestProgress, setProgress } = get();

        // Only proceed if we have analysis data for this street
        if (!groupedAnalyses[name]) return;

        // 1. If switching streets, start new animation (loads path/snapshots)
        if (focusedStreetName !== name) {
            set({ focusedStreetName: name });
            const analysis = groupedAnalyses[name];
            startAnimation(analysis.path || [], analysis.snapshots || []);
        }

        // 2. Sync progress based on mouse position
        const newProgress = findNearestProgress(lat, lng);
        setProgress(newProgress);
    },

    fetchDeepFacadeAnalysis: async (groupName: string): Promise<void> => {
        const { groupedAnalyses, addDebugLog, analysisProvider } = get();
        const { setStatus } = useUIStore.getState();

        const facadeAnalysis = groupedAnalyses[groupName];

        if (!facadeAnalysis?.panorama_left || !facadeAnalysis?.panorama_right) {
            addDebugLog(`Deep Analysis: Panoramas missing for ${groupName}.`);
            setStatus("Error: Panoramas missing");
            return;
        }

        set({ isAnalyzingDeepFacade: true });

        const providerName = analysisProvider === 'local' ? 'Local CV' :
            analysisProvider === 'gemini' ? 'Gemini Flash' :
                analysisProvider === 'segformer' ? 'SegFormer AI' :
                    analysisProvider.toUpperCase();

        addDebugLog(`AI: Initializing ${providerName} vision analysis for ${groupName}...`);
        setStatus(`AI: Initializing ${providerName}...`);

        try {
            // Sequence of progress updates for better UX
            if (analysisProvider === 'segformer') {
                setTimeout(() => setStatus("SegFormer: Loading model..."), 500);
                setTimeout(() => setStatus("SegFormer: Segmenting scene..."), 2000);
                setTimeout(() => setStatus("SegFormer: Classifying urban elements..."), 4000);
            } else if (analysisProvider === 'local') {
                setTimeout(() => setStatus("CV: Extracting edge rhythms..."), 500);
                setTimeout(() => setStatus("CV: Clustering materiality colors..."), 1500);
                setTimeout(() => setStatus("CV: Evaluating permeability..."), 2500);
            } else {
                setTimeout(() => setStatus(`AI (${providerName}): Detecting rhythms...`), 2000);
                setTimeout(() => setStatus(`AI (${providerName}): Analyzing materiality...`), 5000);
            }

            const response = await fetch('/analysis/facade/deep', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    panorama_left: facadeAnalysis.panorama_left,
                    panorama_right: facadeAnalysis.panorama_right,
                    provider: analysisProvider
                })
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({ detail: `API Error: ${response.status}` }));
                throw new Error(errorData.detail || `API Error: ${response.status}`);
            }
            const data = await response.json();

            if (data.error) throw new Error(data.error);

            // Store deep analysis results back into the group
            set(s => ({
                groupedAnalyses: {
                    ...s.groupedAnalyses,
                    [groupName]: {
                        ...s.groupedAnalyses[groupName],
                        deepAnalysis: data
                    }
                },
                deepFacadeAnalysis: data // Keep legacy for single-reel UI compatibility if needed
            }));

            addDebugLog(`Analysis complete for ${groupName} via ${providerName}.`);
            setStatus("Analysis Complete");

            setTimeout(() => setStatus("Ready"), 3000);
        } catch (e: any) {
            console.error(e);
            addDebugLog(`Analysis Error: ${e.message}`);
            setStatus(`Error: ${e.message}`);
        } finally {
            set({ isAnalyzingDeepFacade: false });
        }
    },

    fetchFacadeAnalysis: async (groupName: string, options?: { maxSnapshots?: number, signal?: AbortSignal }) => {
        const { selectedRoads, addDebugLog } = get();
        const { setStatus, togglePanel, panels } = useUIStore.getState();

        // Ensure panel is open
        if (!panels.typology_panel.open) togglePanel('typology_panel');

        // Find all segments with this name
        const segments = selectedRoads.filter(r => (r.name || "Unnamed Street") === groupName);
        if (segments.length === 0) return;

        set({ isFetchingFacade: true });
        addDebugLog(`Transport: Analyzing street group "${groupName}" (${segments.length} segments)...`);
        setStatus(`Analyzing ${groupName}...`);

        try {
            // 1. STITCHING: Use the greedy algorithm to aggregate segments
            const stitchedCoords = stitchRoads(segments);

            const payload: any = {
                name: groupName,
                road_segment: stitchedCoords,
                use_path_sampling: true
            };

            if (options?.maxSnapshots) {
                payload.max_snapshots = options.maxSnapshots;
                addDebugLog(`Sampling Override: ${options.maxSnapshots} images requested.`);
            }

            const response = await fetch('/analysis/facade', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                signal: options?.signal
            });

            if (!response.ok) throw new Error(`API Error: ${response.status}`);
            const data = await response.json();

            set(s => {
                const updatedGroups = {
                    ...s.groupedAnalyses,
                    [groupName]: {
                        ...data,
                        path: stitchedCoords, // Store the aggregated path for navigation
                        samplingParams: options // Store params for UI state
                    }
                };

                // PERSIST: Update active site with new analysis
                const updatedSites = s.sites.map(site =>
                    site.id === s.selectedSiteId
                        ? { ...site, groupedAnalyses: updatedGroups } as any
                        : site
                );

                return {
                    groupedAnalyses: updatedGroups,
                    sites: updatedSites
                };
            });

            // Trigger save
            const state = get();
            const activeSite = state.sites.find(s => s.id === state.selectedSiteId);
            if (activeSite) state.saveSite(activeSite);

            addDebugLog(`Street view ready for ${groupName}.`);
            setStatus("Ready");
        } catch (e: any) {
            console.error(e);
            addDebugLog(`Analysis Error: ${e.message}`);
            setStatus(`Error: ${e.message}`);
        } finally {
            set({ isFetchingFacade: false });
        }
    },


    // GIS Layers
    fetchFullContext: async (lat: number, lng: number, siteId?: string) => {
        const s = get();

        // 1. Immediate Locking / Deduplication
        const now = Date.now();

        // If an explicit site ID is provided, check if that site already has context
        if (siteId) {
            const site = s.sites.find(site => site.id === siteId);
            if (site && site.siteContext && (site.roads?.length ?? 0) > 0) {
                console.log(`[Urban Analysis] Site ${siteId} already has complete data. Skipping fetch.`);
                return;
            }
        }

        if (s.lastFetchLocation) {
            const dist = Math.sqrt(Math.pow(lat - s.lastFetchLocation.lat, 2) + Math.pow(lng - s.lastFetchLocation.lng, 2));
            const age = now - s.lastFetchLocation.timestamp;
            // 200m and 30s threshold
            if (dist < 0.002 && age < 30000 && s.siteContext) {
                console.log(`[Urban Analysis] Data valid for ${lat},${lng}. Skipping fetch.`);
                return;
            }
        }

        // Set immediately to prevent parallel triggers while this one is starting
        set({ lastFetchLocation: { lat, lng, timestamp: now } });

        console.log(`[fetchFullContext] Triggered for lat=${lat}, lng=${lng}`);
        s.addDebugLog(`Starting comprehensive urban analysis for ${lat.toFixed(4)}, ${lng.toFixed(4)}...`);

        // We run these in parallel, but fetchUrbanContext is the most comprehensive.
        const fastTasks = [
            s.fetchWeather(lat, lng),
            s.fetchBuildingFootprints(lat, lng), // Fast progressive load (Step 1)
            s.analyzeRoads(lat, lng), // Transport Analysis (Parallel)
            s.fetchPlaces(lat, lng), // Places Analysis (Parallel)
            s.fetchGISData(lat, lng), // GIS Simulation (Parallel)
            (s as any).fetchIncomeData?.(lat, lng) // Demographic Data
        ].filter(Boolean);

        // 1. Run Fast Analysis Layers First
        await Promise.allSettled(fastTasks);

        // 2. Run Comprehensive Urban Analysis AFTER fast layers are done
        s.addDebugLog("Fast layers complete. Starting deep urban analysis...");
        await s.fetchUrbanContext(lat, lng, siteId);

        s.addDebugLog("Urban analysis complete. Site context ready.");
    },

    // Weather Data Fetching
    roads: [],
    setRoads: (roads) => set({ roads }),
    clearRoads: () => set({ roads: [] }),
    showRoadLabels: false,
    toggleRoadLabels: () => set((state) => ({ showRoadLabels: !state.showRoadLabels })),

    transportToggles: {
        road: true,
        bus: true,
        rail: true,
        subway: true,
        ferry: true
    },
    setTransportToggle: (key, value) => set(s => ({
        transportToggles: { ...s.transportToggles, [key]: value }
    })),
    transportHotspots: [],
    transportCompassData: [],
    networkStats: null,
    selectedHotspotId: null,
    setSelectedHotspotId: (id) => set({ selectedHotspotId: id }),

    // Morphology Implementation
    addInferredRoads: (newRoads) => set((state) => ({
        roads: [...state.roads, ...newRoads]
    })),
    isAnalyzingRoads: false,
    analysisStatus: null,
    analyzeRoads: async (lat, lng) => {
        const { setStatus } = useUIStore.getState();
        const s = get();

        // Deduplication: Check if we already have roads for this general area
        if (s.roads && s.roads.length > 0 && s.lastFetchLocation) {
            const dist = Math.sqrt(Math.pow(lat - s.lastFetchLocation.lat, 2) + Math.pow(lng - s.lastFetchLocation.lng, 2));
            if (dist < 0.001) { // ~100m threshold
                console.log("[Transport Analysis] Roads already loaded for this area. Skipping fetch.");
                return;
            }
        }

        set({ isAnalyzingRoads: true, analysisStatus: "Initializing transport analysis..." });
        setStatus("Initializing transport analysis request...");

        try {
            console.log(`[Transport Analysis] Starting analysis for coordinates: ${lat}, ${lng}`);
            setStatus(`Connecting to GIS backend for region [${lat.toFixed(4)}, ${lng.toFixed(4)}]...`);

            // Artificial delay for better UX if it's too fast, or just to show the status? 
            // responding to user request for "extensive debug logs" - let's be verbose.
            get().addDebugLog(`Transport: Starting analysis (radius=1km)...`);

            const startTime = performance.now();
            const response = await fetch(`/analysis/roads?lat=${lat}&lng=${lng}&radius=1`);

            if (!response.ok) {
                setStatus(`Transport Analysis Error: Server returned ${response.status}`);
                throw new Error("Failed to fetch analysis data");
            }

            setStatus("Receiving transport topology data...");
            const data = await response.json();
            const duration = (performance.now() - startTime).toFixed(2);

            console.log(`[Transport Analysis] Data received in ${duration}ms`, data);

            if (data.roads) {
                const roadCount = data.roads.length;
                const hotspotCount = data.hotspots ? data.hotspots.length : 0;

                setStatus(`Processing ${roadCount} transport segments and ${hotspotCount} nodes...`);

                // Breaking down the processing for visibility
                const railCount = data.roads.filter((r: any) => r.category === 'rail').length;
                const waterCount = data.roads.filter((r: any) => r.category === 'water').length;

                setTimeout(() => {
                    setStatus(`Transport Analysis: Found ${roadCount} segments (${railCount} rail, ${waterCount} water, ${roadCount - railCount - waterCount} roads). Rendering...`);
                    get().addDebugLog(`Transport: Found ${roadCount} segments, ${hotspotCount} hotspots.`);
                }, 500);

                set((state) => {
                    // Merge roads to keep wider context from analyzeRoads (1km) vs potentially smaller context
                    const existingRoads = state.roads || [];
                    const newRoads = data.roads || [];
                    const roadMap = new Map();
                    existingRoads.forEach((r: any) => roadMap.set(r.id, r));
                    newRoads.forEach((r: any) => roadMap.set(r.id, r));
                    const mergedRoads = Array.from(roadMap.values()) as RoadFeature[];

                    // Persist to site
                    const updatedSites = state.sites.map(site =>
                        site.id === state.selectedSiteId
                            ? {
                                ...site,
                                roads: mergedRoads,
                                transportHotspots: data.hotspots || [],
                                transportCompassData: data.compass || []
                            }
                            : site
                    );

                    return {
                        roads: mergedRoads,
                        transportHotspots: data.hotspots || [],
                        transportCompassData: data.compass || [],
                        networkStats: data.network_stats || null,
                        analysisStatus: `Analysis Complete: ${roadCount} segments found in ${duration}ms`,
                        sites: updatedSites
                    };
                });

                // PERSISTENCE: Sync active site
                const { sites, selectedSiteId, saveSite } = get();
                const activeSite = sites.find(s => s.id === selectedSiteId);
                if (activeSite) saveSite(activeSite);

                // Final success message
                setTimeout(() => {
                    setStatus(`Transport Analysis Complete. Layer is active.`);
                    set({ analysisStatus: null });
                }, 4000);
            }
        } catch (error) {
            console.error("Failed to analyze transport:", error);
            set({ analysisStatus: "Analysis Failed" });
            setStatus(`Transport Analysis Failed: ${error}`);
            // Clear status after 3s
            setTimeout(() => set({ analysisStatus: null }), 3000);
        } finally {
            set({ isAnalyzingRoads: false });
        }
    },

    // Extended Walkability Analysis
    walkabilityPolygon: null,
    isFetchingWalkability: false,
    showWalkability: false,
    toggleWalkability: () => set((state) => ({ showWalkability: !state.showWalkability })),
    fetchWalkability: async (lat, lng) => {
        const { setStatus } = useUIStore.getState();
        set({ isFetchingWalkability: true });
        setStatus("Calculating 5-minute walkability isochrone...");

        try {
            const response = await fetch('/analysis/walkability', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ lat, lng, minutes: 5 })
            });

            if (!response.ok) throw new Error("Analysis failed");

            const data = await response.json();
            if (data.status === 'success' && data.polygon) {
                set((state) => {
                    const updatedSites = state.sites.map(s =>
                        s.id === state.selectedSiteId
                            ? { ...s, walkabilityPolygon: data.polygon }
                            : s
                    );
                    return {
                        walkabilityPolygon: data.polygon,
                        showWalkability: true,
                        sites: updatedSites
                    };
                });
                setStatus("Walkability analysis complete.");

                // PERSISTENCE
                const { sites, selectedSiteId, saveSite } = get();
                const site = sites.find(s => s.id === selectedSiteId);
                if (site) saveSite(site);
            } else {
                setStatus("Walkability analysis returned no data.");
            }
        } catch (error) {
            console.error(error);
            setStatus("Failed to calculate walkability.");
        } finally {
            set({ isFetchingWalkability: false });
        }
    },

    // Visual Analysis
    isAnalyzingMap: false,
    setIsAnalyzingMap: (analyzing) => set({ isAnalyzingMap: analyzing }),

    // Map Layers
    fetchUrbanContext: async (lat: number, lng: number, siteId?: string) => {
        const { isFetchingContext } = get();
        if (isFetchingContext) {
            console.log("[Urban Analysis] Already fetching context. Skipping concurrent request.");
            return;
        }

        set({ isFetchingContext: true });
        const { setStatus } = useUIStore.getState();

        // Extensive Logging (Frontend Feel)
        setStatus(`Urban Analysis: Initializing parallel fetch for [${lat.toFixed(4)}, ${lng.toFixed(4)}]...`);
        console.log(`[Urban Analysis] Requesting context + roads for ${lat}, ${lng} (Site: ${siteId || 'current'})`);

        try {
            const start = performance.now();
            const { sites, selectedSiteId } = get();
            // Use provided siteId or fallback to selected
            const targetId = siteId || selectedSiteId;
            const targetSite = sites.find(s => s.id === targetId);

            // If we have a target site, use its polygon. Otherwise generic.
            const polygon = targetSite?.points;

            const { activeScale, h3Index } = get();

            // Backend is now merging Road Analysis into this call
            const response = await fetch(`/analysis/urban-context`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    lat,
                    lng,
                    radius_km: 1.0,
                    polygon,
                    scale: activeScale,
                    h3_index: h3Index
                })
            });

            console.log(`[H3 API Request] scale=${activeScale}, priority_h3=${h3Index || 'none'}`);

            if (!response.ok) {
                setStatus(`Urban Analysis Error: Server returned ${response.status}`);
                throw new Error('Failed to fetch context');
            }

            // Simulate "Scanning" feel with log updates while waiting/parsing
            setStatus("Urban Analysis: Receiving topology and building data...");

            const data = await response.json();
            console.log("Urban Context Data:", data);

            // Sync Backend Logs
            const { addDebugLog } = get();
            if (data.logs && Array.isArray(data.logs)) {
                data.logs.forEach((log: string) => addDebugLog(log));
            }

            const duration = (performance.now() - start).toFixed(0);
            const footprintCount = data.footprints ? data.footprints.length : 0;
            const roadCount = data.roads ? data.roads.length : 0;

            // Detailed Feedback
            setStatus(`Urban Analysis: Parsed ${footprintCount} buildings and ${roadCount} transport segments in ${duration}ms.`);

            if (data.network_stats) {
                set({ networkStats: data.network_stats });
            }

            set((state) => {
                const currentId = siteId; // Strict: Only update site if explicit ID passed

                const currentContext = state.siteContext || {} as SiteContext;
                const existingFootprints = currentContext.footprints || [];
                const newFootprints = data.footprints || [];

                // Morphology-aware merging logic
                const mergedFootprintsMap = new Map();
                // First load existing to preserve their current analyzed state
                existingFootprints.forEach((f: any) => mergedFootprintsMap.set(f.id, f));

                // Then merge new footprints from the deep analysis
                newFootprints.forEach((f: any) => {
                    if (mergedFootprintsMap.has(f.id)) {
                        const existingFp = mergedFootprintsMap.get(f.id);
                        // Deep analysis incoming (f) vs possibly basic existing (existingFp)
                        // In fetchUrbanContext, f usually contains DEVELOPED analysis, 
                        // so we prioritize f but keep any existing details f might miss.
                        mergedFootprintsMap.set(f.id, {
                            ...existingFp,
                            ...f,
                            // Ensure specialized classification isn't lost if existing had it 
                            // and the new fetch (somehow) returned 'yes'
                            type: (f.type && f.type !== 'yes' && f.type !== 'building')
                                ? f.type
                                : (existingFp.type || f.type),
                            typology: f.typology || existingFp.typology,
                            use: f.use || existingFp.use,
                            year_built: f.year_built || existingFp.year_built
                        });
                    } else {
                        mergedFootprintsMap.set(f.id, f);
                    }
                });

                const mergedFootprints = Array.from(mergedFootprintsMap.values());

                const mergedContext = {
                    ...data,
                    footprints: mergedFootprints,
                    density: data.density || currentContext.density,
                    pois: data.pois || currentContext.pois || [],
                    // Ensure Program is populated
                    program: data.program || (() => {
                        const pois = data.pois || currentContext.pois || [];
                        const counts: Record<string, number> = {};
                        pois.forEach((p: any) => { const t = p.type || 'other'; counts[t] = (counts[t] || 0) + 1; });
                        return {
                            counts,
                            total_pois: pois.length,
                            dominant_usage: 'mixed',
                            vectors: {}
                        };
                    })()
                };

                // Merge roads
                const existingRoads = state.roads || [];
                const incomingRoads = data.roads || [];
                const roadMap = new Map();
                existingRoads.forEach((r: any) => roadMap.set(r.id, r));
                incomingRoads.forEach((r: any) => roadMap.set(r.id, r));
                const mergedRoads = Array.from(roadMap.values()) as RoadFeature[];

                // Safety: If no ID logic valid or matching, just update global context
                if (!currentId) {
                    return {
                        siteContext: mergedContext,
                        roads: mergedRoads,
                        transportHotspots: data.hotspots || [],
                        transportCompassData: data.compass || [],
                        poiData: data.pois || []
                    };
                }

                // If explicit ID passed, update ONLY that site
                const updatedSites = state.sites.map(site =>
                    site.id === currentId
                        ? {
                            ...site,
                            siteContext: mergedContext,
                            roads: mergedRoads,
                            transportHotspots: data.hotspots || [],
                            transportCompassData: data.compass || [],
                            networkStats: data.network_stats || site.networkStats,
                            lastFetchTime: Date.now()
                        }
                        : site
                );

                // If the updated site is ALSO the currently selected site, update global state
                const isSelected = currentId === state.selectedSiteId;

                return {
                    sites: updatedSites,
                    ...(isSelected ? {
                        siteContext: mergedContext,
                        roads: mergedRoads,
                        transportHotspots: data.hotspots || [],
                        transportCompassData: data.compass || [],
                        poiData: data.pois || []
                    } : {})
                };
            });

            // PERSISTENCE: Save the updated site to backend immediately after data merge
            if (siteId) {
                const updatedSite = get().sites.find(s => s.id === siteId);
                if (updatedSite) {
                    get().saveSite(updatedSite);
                    console.log(`[Urban Analysis] Auto-saved site ${siteId} after context merge`);
                }
            }

            // Final "System Ready" message
            setTimeout(() => setStatus("Urban Analysis: Data Layers Merged & Ready."), 800);

            // AUTO-TRANSLATE: Fire after POIs are confirmed merged into state.
            // We always translate directly from the incoming data here rather than
            // calling setMapLabelLanguage (which would fire with 0 POIs in store).
            const { mapLabelLanguage } = get();
            const CJK_RE = /[\u3000-\u303f\u3040-\u309f\u30a0-\u30ff\uff00-\uff9f\u4e00-\u9faf\u3400-\u4dbf]/;

            const incomingPois = data.pois || [];
            const hasJapanese = incomingPois.some((p: any) => CJK_RE.test(p.name || ''));

            console.log(`[Translation] mapLabelLanguage="${mapLabelLanguage}", hasJapanese=${hasJapanese}, incomingPoiCount=${incomingPois.length}`);

            if (hasJapanese) {
                console.log('[Translation] CJK POIs detected — scheduling English translation after state flush.');
                // Set language flag first (so UI knows context), then translate once state has settled
                set({ mapLabelLanguage: 'en' });
                // 400ms is enough for React/zustand to flush the set() above into the component tree
                setTimeout(() => get().translatePOIs('en'), 400);
            } else if (mapLabelLanguage && mapLabelLanguage !== '') {
                console.log(`[Translation] Language "${mapLabelLanguage}" set — translating POIs.`);
                setTimeout(() => get().translatePOIs(mapLabelLanguage), 400);
            } else {
                console.log('[Translation] No translation needed.');
            }

        } catch (error) {
            console.error(error);
            setStatus(`Urban Analysis Error: ${error}`);
        } finally {
            set({ isFetchingContext: false });
            // Clear status after delay
            setTimeout(() => setStatus('Ready'), 4000);
        }
    },

    // Design Inspiration
    siteContext: null,
    isFetchingContext: false,
    poiData: [], // Keeping for legacy



    // Alias for backward compat
    fetchPOI: async (lat, lng) => {
        get().fetchUrbanContext(lat, lng);
    },

    isGeneratingBuildingType: false,
    recommendedBuildingType: null,

    generateBuildingType: async (lat, lng) => {
        set({ isGeneratingBuildingType: true, recommendedBuildingType: null });
        try {
            const response = await fetch(`/analysis/recommend-building-type?lat=${lat}&lng=${lng}`);
            const data = await response.json();
            set({ recommendedBuildingType: data });
        } catch (error) {
            console.error("Failed to generate building recommendation:", error);
        } finally {
            set({ isGeneratingBuildingType: false });
        }
    },

    // Places Fetch
    fetchPlaces: async (lat, lng) => {
        const { setStatus } = useUIStore.getState();
        const s = get();

        // Deduplication
        if (s.poiData && s.poiData.length > 0 && s.lastFetchLocation) {
            const dist = Math.sqrt(Math.pow(lat - s.lastFetchLocation.lat, 2) + Math.pow(lng - s.lastFetchLocation.lng, 2));
            if (dist < 0.001) return;
        }

        try {
            console.log(`[Places] Fetching POIs for ${lat}, ${lng}...`);
            const response = await fetch(`/analysis/places?lat=${lat}&lng=${lng}&radius=0.5`);
            if (response.ok) {
                const data = await response.json();
                const newPois = data.pois || [];

                // Helper to derive program stats
                const deriveProgram = (pois: any[]) => {
                    const counts: Record<string, number> = {};
                    pois.forEach(p => {
                        const type = p.type || 'other';
                        counts[type] = (counts[type] || 0) + 1;
                    });
                    const sorted = Object.entries(counts).sort(([, a], [, b]) => b - a);
                    return {
                        counts,
                        total_pois: pois.length,
                        dominant_usage: sorted.length > 0 ? sorted[0][0] : 'mixed',
                        vectors: {}
                    };
                };

                const program = deriveProgram(newPois);

                set(state => {
                    const currentContext = state.siteContext || {} as SiteContext;

                    // Merge if necessary, but simple replacement for 'fast fetch' is often safer 
                    // to avoid duplication if we don't have IDs. 
                    // Let's assume this is the fresh "Places" layer.

                    return {
                        poiData: newPois,
                        siteContext: {
                            ...currentContext,
                            pois: newPois,
                            program: program
                        } as SiteContext
                    };
                });
                setStatus(`Places: Loaded ${data.count || 0} POIs.`);
            }
        } catch (e) {
            console.error("Failed to fetch places", e);
        }
    },

    // Elevation & Contours
    showSiteContours: false,
    toggleSiteContours: () => set((state) => ({ showSiteContours: !state.showSiteContours })),
    show3DBuildings: false,
    toggle3DBuildings: () => set((state) => ({ show3DBuildings: !state.show3DBuildings })),
    elevationGrid: null,
    elevationMetadata: null,
    isFetchingElevation: false,

    fetchElevationData: async (siteId) => {
        const { sites } = get();
        const site = sites.find(s => s.id === siteId);
        if (!site) return;

        // Calculate bounding box with a 500m buffer for broader contours
        const lats = site.points.map(p => p.lat);
        const lngs = site.points.map(p => p.lng);
        const latRef = (Math.min(...lats) + Math.max(...lats)) / 2;

        // 500m in degrees (roughly)
        const latBuffer = 500 / 111320;
        const lngBuffer = 500 / (111320 * Math.cos(latRef * Math.PI / 180));

        const latMin = Math.min(...lats) - latBuffer;
        const latMax = Math.max(...lats) + latBuffer;
        const lngMin = Math.min(...lngs) - lngBuffer;
        const lngMax = Math.max(...lngs) + lngBuffer;

        set({ isFetchingElevation: true });

        // Helper specifically for this function if needed, or just import
        // const { setStatus } = useUIStore.getState(); // Unused here

        try {
            const response = await fetch(`/analysis/elevation?lat_min=${latMin}&lng_min=${lngMin}&lat_max=${latMax}&lng_max=${lngMax}&resolution=60`);
            const data = await response.json();
            if (data.status === 'success') {
                set((state) => {
                    const updatedSites = state.sites.map(s =>
                        s.id === siteId
                            ? {
                                ...s,
                                elevationGrid: data.grid,
                                elevationMetadata: { latMin, lngMin, latMax, lngMax }
                            }
                            : s
                    );

                    const isActive = state.selectedSiteId === siteId;

                    return {
                        sites: updatedSites,
                        ...(isActive ? {
                            elevationGrid: data.grid,
                            elevationMetadata: { latMin, lngMin, latMax, lngMax }
                        } : {})
                    };
                });
            }
        } catch (error) {
            console.error("Failed to fetch elevation data:", error);
        } finally {
            set({ isFetchingElevation: false });
        }
    },

    // Terrain Analysis
    terrainAnalysis: null,
    isFetchingTerrain: false,
    fetchTerrainAnalysis: async (siteId) => {
        const { sites } = get();
        const site = sites.find(s => s.id === siteId);
        if (!site || site.points.length < 3) return;

        const { setStatus } = useUIStore.getState();

        set({ isFetchingTerrain: true });
        setStatus("Analyzing Terrain & Landscaping...");

        try {
            const response = await fetch('/analysis/site-terrain', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ polygon: site.points })
            });

            if (!response.ok) throw new Error("Failed to analyze terrain");

            const data = await response.json();

            set((state) => {
                const updatedSites = state.sites.map(s => s.id === siteId ? { ...s, terrainAnalysis: data } : s);
                const isActive = state.selectedSiteId === siteId;
                return {
                    terrainAnalysis: isActive ? data : state.terrainAnalysis,
                    sites: updatedSites
                };
            });
            setStatus("Terrain Analysis Complete.");

        } catch (e: any) {
        } finally {
            set({ isFetchingTerrain: false });
        }
    },

    // --- New Data Integrations ---

    // --- Infrastructure Layer ---
    infrastructureData: null,
    isFetchingInfrastructure: false,
    fetchInfrastructure: async (lat, lng) => {
        set({ isFetchingInfrastructure: true });
        const { addDebugLog } = get();
        try {
            addDebugLog(`GIS: Fetching REAL infrastructure (Power, Waste)...`);
            const res = await fetch(`/analysis/gis/infrastructure?lat=${lat}&lng=${lng}`);
            if (res.ok) {
                const data = await res.json();
                set({ infrastructureData: data });
                addDebugLog(`GIS: Loaded ${data.length} infrastructure elements.`);
            }
        } catch (e) {
            console.error("Infra Fetch Error", e);
        } finally {
            set({ isFetchingInfrastructure: false });
        }
    },

    // --- Cultural Pulse Layer ---
    culturalPulseData: null,
    isFetchingCulturalPulse: false,
    fetchCulturalPulse: async (lat, lng) => {
        set({ isFetchingCulturalPulse: true });
        const { addDebugLog } = get();
        try {
            addDebugLog(`GIS: Calculating Cultural Pulse (Social Density)...`);
            const res = await fetch(`/analysis/gis/cultural?lat=${lat}&lng=${lng}`);
            if (res.ok) {
                const data = await res.json();
                set({ culturalPulseData: data });
                addDebugLog(`GIS: Cultural Pulse complete (${data.buckets.length} hotspots).`);
            }
        } catch (e) {
            console.error("Cultural Fetch Error", e);
        } finally {
            set({ isFetchingCulturalPulse: false });
        }
    },

    evStations: [],
    showEVStations: false,
    toggleEVStations: () => set(s => ({ showEVStations: !s.showEVStations })),
    fetchEVStations: async (lat, lng) => {
        try {
            const res = await fetch(`/analysis/transport/ev-stations?lat=${lat}&lng=${lng}&radius=5.0`);
            if (res.ok) {
                const data = await res.json();
                if (data.stations) set({ evStations: data.stations });
            }
        } catch (e) { console.error("EV Fetch Failed", e); }
    },

    realSurfaceTemp: null,
    fetchRealSurfaceTemp: async (lat, lng, season = "current") => {
        try {
            const res = await fetch(`/analysis/environment/surface-temp?lat=${lat}&lng=${lng}&season=${season}`);
            if (res.ok) {
                const data = await res.json();
                if (data.average_surface_temp) {
                    set({
                        realSurfaceTemp: {
                            value: data.average_surface_temp,
                            unit: data.unit,
                            period: data.observation_period
                        }
                    });
                }
            }
        } catch (e) { console.error("Temp Fetch Failed", e); }
    },

    // ── Mobility Analysis ─────────────────────────────────────────────
    mobilityData: null,
    isFetchingMobility: false,
    mobilityOverlays: {
        pedestrianInfra: false,
        cyclingInfra: false,
        activityHotspots: false,
        pedestrianFlow: false,
        cyclingFlow: false,
        gatewayFlows: false,
    },
    toggleMobilityOverlay: (key) => set(state => ({
        mobilityOverlays: { ...state.mobilityOverlays, [key]: !state.mobilityOverlays[key] }
    })),
    fetchMobilityData: async (lat, lng, radius = 1.0) => {
        if (get().isFetchingMobility) return;
        console.log('[Mobility] Starting full mobility analysis...');
        set({ isFetchingMobility: true });
        try {
            const res = await fetch('/analysis/mobility/full', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ lat, lng, radius })
            });
            if (res.ok) {
                const data = await res.json();
                console.log('[Mobility] Analysis complete:', data.meta);
                set({ mobilityData: data });
            } else {
                console.error('[Mobility] Fetch failed:', res.status);
            }
        } catch (e) {
            console.error('[Mobility] Fetch error:', e);
        } finally {
            set({ isFetchingMobility: false });
        }
    },

    // ── Segmentation Settings ─────────────────────────────────────────
    segmentationThresholds: {
        building: 0.35,
        road: 0.40,
        sidewalk: 0.40,
        vehicle: 0.50,
        sky: 0.25,
        tree: 0.30
    },
    setSegmentationThreshold: async (className: string, val: number) => {
        console.log(`DEBUG: [Store] Setting threshold for ${className}: ${val}`);
        set(state => ({
            segmentationThresholds: { ...state.segmentationThresholds, [className]: val }
        }));

        // Sync to backend for real-time re-render
        try {
            const resp = await fetch('/analysis/segmentation-thresholds', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ thresholds: { [className]: val } })
            });
            const data = await resp.json();
            console.log(`DEBUG: [Store] Sync response:`, data);
        } catch (e) {
            console.error('[Store] setSegmentationThreshold sync failed:', e);
        }
    },

    clearSegmentation: async () => {
        try {
            await fetch('/analysis/clear-segmentation', { method: 'POST' });
            set({
                storefrontSamples: [],
                hoveredStorefrontIndex: null,
                clipsegStats: {}
            });
        } catch (e) {
            console.error('[Store] clearSegmentation failed:', e);
        }
    },

    segmentationModel: 'clipseg',


});
