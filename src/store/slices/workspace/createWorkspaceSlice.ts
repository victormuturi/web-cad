import type { StateCreator } from 'zustand';
import type { AnalysisStore, SiteContext } from '../../analysisStore';
import { useUIStore } from '../../uiStore';
import { getDominantWind } from '../../../utils/weather';

// Workspace Module — Map, H3, GIS Layers, Weather, UI State
export const createWorkspaceSlice: StateCreator<AnalysisStore, [], [], any> = (set, get) => ({
    incrementalTranslations: {},
    hiddenNativePoiIds: [],
    addIncrementalTranslations: (newTrans) => set(state => ({
        incrementalTranslations: { ...state.incrementalTranslations, ...newTrans }
    })),
    addHiddenNativePoiIds: (newIds) => set(state => {
        const uniqueIds = Array.from(new Set([...state.hiddenNativePoiIds, ...newIds]));
        return { hiddenNativePoiIds: uniqueIds };
    }),

    // Generative UI
    generativeUISchema: null,
    isGeneratingUI: false,
    clearGenerativeUI: () => set({ generativeUISchema: null }),
    requestGenerativeUI: async (prompt: string) => {
        console.log(`[GenerativeUI] Requesting UI for prompt: "${prompt}"`);
        set({ isGeneratingUI: true });
        const { addNotification } = await import('../../uiStore').then(m => m.useUIStore.getState());
        try {
            const state = get();
            const context = {
                density: state.siteContext?.density || {},
                poisCount: state.poiData?.length || 0,
                footprintsCount: state.siteContext?.footprints?.length || 0
            };
            console.log(`[GenerativeUI] Context sent:`, context);

            const res = await fetch('/analysis/generative-ui', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ prompt, context })
            });
            if (res.ok) {
                const schema = await res.json();
                console.log(`[GenerativeUI] Received schema:`, schema);
                set({ generativeUISchema: schema, isGeneratingUI: false });
                addNotification({ type: 'success', message: 'UI generated successfully.' });
            } else {
                const errText = await res.text();
                console.error(`[GenerativeUI] Server error (${res.status}):`, errText);
                throw new Error(`Failed to generate UI: ${res.status}`);
            }
        } catch (e) {
            console.error('[GenerativeUI] Catch error:', e);
            set({ isGeneratingUI: false });
            addNotification({ type: 'error', message: 'UI Generation failed.' });
        }
    },

    // Weather & Solar Defaults
    isWindAnalysisEnabled: false,
    windDirection: 45, // Default NE
    windSpeed: 5.0,
    solarTime: 12.0, // High noon
    solarDate: new Date(),
    toggleWindAnalysis: () => set((state) => ({ isWindAnalysisEnabled: !state.isWindAnalysisEnabled })),
    setWindDirection: (dir) => set({ windDirection: dir }),
    setWindSpeed: (speed) => set({ windSpeed: speed }),
    setSolarTime: (val) => set({ solarTime: val }),
    setSolarDate: (date) => set({ solarDate: date }),

    selectedTimes: [9, 12, 15],
    setSelectedTimes: (times) => set({ selectedTimes: times }),
    isShadowOverlayActive: false,
    setShadowOverlayActive: (active) => set({ isShadowOverlayActive: active }),
    selectedSeasons: ['summer'],
    toggleSeason: (season) => set(state => ({ selectedSeasons: state.selectedSeasons.includes(season) ? state.selectedSeasons.filter(s => s !== season) : [...state.selectedSeasons, season] })),
    toggleTime: (time) => set(state => {
        const t = Number(time);
        return { selectedTimes: state.selectedTimes.includes(t) ? state.selectedTimes.filter(x => x !== t) : [...state.selectedTimes, t] }
    }),

    fieldWeights: { solar: 0.5, view: 0.5, noise: 0.5, access: 0.5 },
    setFieldWeights: (weights) => set((state) => ({ fieldWeights: { ...state.fieldWeights, ...weights } })),

    showNoiseMap: false,
    toggleNoiseMap: () => set((state) => ({ showNoiseMap: !state.showNoiseMap })),
    showH3Grid: false,
    toggleH3Grid: () => set((state) => ({ showH3Grid: !state.showH3Grid })),

    activeScale: 'neighborhood',
    setSystemScale: (scale) => {
        console.log(`%c[H3 Socket] Changing System Scale to: ${scale.toUpperCase()}`, 'color: #00ff00; font-weight: bold;');
        set({ activeScale: scale });
    },

    h3Index: null,
    setH3Index: (index, fetchContext = false) => {
        if (index) {
            console.log(`%c[H3 Priority] Selection focused on: ${index}`, 'color: #ff00ff; font-weight: bold;');
        }
        set({ h3Index: index });
        if (index && fetchContext) {
            // Priority fetch for selected hex
            get().fetchHexContext(index);
        }
    },

    centerH3Index: null,
    viewportH3Cells: [],
    setViewportH3Data: (center, cells) => {
        if (get().centerH3Index !== center) {
            console.log(`[H3 Midpoint] Background focus shifted to: ${center} (${cells.length} cells in viewport)`);
        }
        set({ centerH3Index: center, viewportH3Cells: cells });
    },

    fetchHexContext: async (index: string) => {
        const { setStatus } = useUIStore.getState();
        const h3 = await import('h3-js');
        const [lat, lng] = h3.cellToLatLng(index);
        setStatus(`Hex Analysis: Prioritizing focus on neighborhood ${index}...`);
        await get().fetchUrbanContext(lat, lng);
    },

    // Road Analysis Module
    debugLogs: [],
    addDebugLog: (msg) => set(s => ({ debugLogs: [...s.debugLogs, `[${new Date().toLocaleTimeString()}] ${msg}`] })),
    clearDebugLogs: () => set({ debugLogs: [] }),

    // Persistence Implementation
    theme: 'dark',
    setTheme: (t) => set({ theme: t }),

    // Color Research Configuration
    resetAll: () => set({
        siteContext: null,
        poiData: [],
        roads: [],
        transportHotspots: [],
        transportCompassData: [],
        universalSelectedPois: [],
        h3Index: null,
        roadAnalysisActive: false,
        activeRetailMode: false,
        retailStep: null,
        focusedStreetName: null,
        selectedGSVPoint: null,
        storefrontSamples: [],
        currentStorefrontRoadKey: null,
        activeLabMode: 'none',
        gisData: null,
        activeGISLayer: null,
        isDrawingSite: false,
        currentSitePoints: [],
        drawingWorkflow: null,
        locationSearchQuery: '',
        projectSearchQuery: '',
    }),
    animationState: {
        isActive: false,
        progress: 0,
        currentPath: [],
        snapshots: []
    },

    setAnimationProgress: (progress) => set(s => ({
        animationState: { ...s.animationState, progress }
    })),

    startAnimation: (path, snapshots) => set(() => ({
        animationState: {
            isActive: true,
            progress: 0,
            currentPath: path,
            snapshots: snapshots || []
        }
    })),

    stopAnimation: () => set(s => ({
        animationState: { ...s.animationState, isActive: false, progress: 0, currentPath: [], snapshots: [] }
    })),

    gisLayers: { uhi: null, wind_micro: null, subsurface: null, section: null, infrastructure: null, cultural: null },
    gisData: null,
    activeGISLayer: null,
    setActiveGISLayer: (layer) => {
        set((state) => ({
            activeGISLayer: layer,
            isWindAnalysisEnabled: layer === 'wind_micro' ? true : state.isWindAnalysisEnabled
        }));

        // Auto-fetch if data is missing and we have a location
        const state = get();
        if (layer && !state.gisLayers[layer as keyof typeof state.gisLayers] && state.mapCenter) {
            state.fetchGISData(state.mapCenter.lat, state.mapCenter.lng);
        }
    },
    isFetchingGIS: false,
    sectionLine: null,
    setSectionLine: (line) => set({ sectionLine: line }),
    fetchSectionAnalysis: async (points) => {
        const { setStatus } = useUIStore.getState();
        const { addDebugLog } = get();

        set({ isFetchingGIS: true });
        addDebugLog(`Section: Processing section across ${points.length} nodes...`);
        setStatus("Calculating site section profile...");

        try {
            const response = await fetch('/analysis/section', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ points })
            });

            if (!response.ok) throw new Error("Section Analysis Failed");

            const data = await response.json();
            set((state) => ({
                gisData: { ...state.gisData, section: data }
            }));
            addDebugLog("Section: Profile generated successfully.");
        } catch (e) {
            console.error(e);
            addDebugLog("Section: Analysis failed.");
        } finally {
            set({ isFetchingGIS: false });
            setStatus("Ready");
        }
    },

    fetchGISData: async (lat, lng) => {
        const { setStatus } = useUIStore.getState();
        const s = get();

        // Deduplication
        if (s.gisLayers && s.lastFetchLocation) {
            const dist = Math.sqrt(Math.pow(lat - s.lastFetchLocation.lat, 2) + Math.pow(lng - s.lastFetchLocation.lng, 2));
            if (dist < 0.001) return;
        }

        const { addDebugLog } = get();
        set({ isFetchingGIS: true });
        addDebugLog(`GIS: Fetching layers for [${lat}, ${lng}]...`);
        setStatus("Fetching GIS simulation layers...");

        try {
            console.log(`[Store] Fetching GIS data for [${lat}, ${lng}]...`);
            const response = await fetch(`/analysis/gis-layers?lat=${lat}&lng=${lng}`);
            if (!response.ok) throw new Error("GIS Fetch Failed");
            const data = await response.json();
            console.log("[Store] GIS data received:", Object.keys(data));
            set({ gisLayers: data, gisData: data }); // Store data in gisData as well
            addDebugLog("GIS: Simulation layers loaded successfully.");
        } catch (e) {
            console.error(e);
            addDebugLog("GIS: Analysis failed.");
        } finally {
            set({ isFetchingGIS: false });
            setStatus("Ready");
        }
    },

    weatherData: null,
    isFetchingWeather: false,
    fetchWeather: async (lat, lng) => {
        if (lat === 0 && lng === 0) {
            console.warn("[Weather] Skipping fetch for (0,0) coordinates.");
            return;
        }

        const s = get();
        // Deduplication
        if (s.weatherData && s.lastFetchLocation) {
            const dist = Math.sqrt(Math.pow(lat - s.lastFetchLocation.lat, 2) + Math.pow(lng - s.lastFetchLocation.lng, 2));
            if (dist < 0.005) { // Weather stations are sparser, 500m threshold is fine
                console.log("[Weather] Weather data already active for this region. Skipping fetch.");
                return;
            }
        }

        set({ isFetchingWeather: true });

        // Helper to safely update status bar
        const setStatus = (msg: string) => {
            console.log(`[Weather] ${msg}`);
            import('../../uiStore').then(mod => {
                mod.useUIStore.getState().setStatus(msg);
            }).catch(e => console.warn("Status logging failed", e));
        };

        const { addDebugLog } = get();
        try {
            setStatus(`EnergyPlus: Triangulating closest EPW weather station to [${lat.toFixed(4)}, ${lng.toFixed(4)}]...`);
            addDebugLog(`Weather: Requesting EPW data from backend...`);

            // 15s Frontend Timeout mechanism
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 15000);

            const start = performance.now();

            // 1. Fetch from backend (which downloads if not cached)
            const response = await fetch(`/analysis/weather/epw?lat=${lat}&lon=${lng}`, {
                signal: controller.signal
            });

            clearTimeout(timeoutId);

            if (!response.ok) {
                const errText = await response.text();
                setStatus(`EnergyPlus Error: Server returned ${response.status} - ${errText}`);
                throw new Error(`Server Error: ${response.status} - ${errText}`);
            }

            setStatus("EnergyPlus: Parsing EPW climate file...");
            const data = await response.json();
            const duration = (performance.now() - start).toFixed(0);
            addDebugLog(`Weather: Parsed ${data.content.length} bytes in ${duration}ms`);

            if (data.status === 'success') {
                const city = data.metadata.city;
                const country = data.metadata.country;
                const elevation = data.metadata.elevation;

                setStatus(`Climate Data: Loaded ${city}, ${country} (Elev: ${elevation}m) in ${duration}ms.`);

                // Auto-align simulation with dominant wind data
                const dominant = getDominantWind(data.content);

                setTimeout(() => {
                    if (dominant) {
                        setStatus(`Wind Analysis: Dominant flow detected from ${dominant.direction}° at ${dominant.speed.toFixed(1)} m/s. Simulating...`);
                    } else {
                        setStatus(`Wind Analysis: Defaulting wind parameters. Simulating...`);
                    }
                }, 1500);

                if (dominant) {
                    set({
                        weatherData: data,
                        windDirection: dominant.direction,
                        windSpeed: Math.max(0.1, dominant.speed)
                    });
                    console.log(`[Weather] Auto-synced wind: ${dominant.direction}° at ${dominant.speed.toFixed(1)} m/s`);
                } else {
                    set({ weatherData: data });
                }
            } else {
                throw new Error(data.detail || "Failed to parse weather data.");
            }
        } catch (error: any) {
            console.error("Failed to fetch weather:", error);
            setStatus(`Weather Analysis Error: ${error.message || 'Failed to fetch'}`);
            // Keep the error on the status bar a bit longer
            await new Promise(resolve => setTimeout(resolve, 5000));
        } finally {
            set({ isFetchingWeather: false });
            // Revert status text after a delay
            setTimeout(() => {
                import('../../uiStore').then(mod => {
                    mod.useUIStore.getState().setStatus("Ready");
                }).catch(() => { });
            }, 4500); // Increased delay so user can read the wind analysis log
        }
    },

    // Site Analysis
    showMorphology: false, // Default off
    morphologyMode: 'type' as const,
    morphologyYear: 2024,
    setShowMorphology: (show) => set({ showMorphology: show }),
    setMorphologyMode: (mode) => set({ morphologyMode: mode }),
    setMorphologyYear: (year) => set({ morphologyYear: year }),


    showPoliticalDivisions: false,
    togglePoliticalDivisions: () => set((state) => ({ showPoliticalDivisions: !state.showPoliticalDivisions })),
    boundaries: [],
    fetchingLevels: new Set(),
    isFetchingBoundaries: false,
    fetchBoundaries: async (lat, lng, level) => {
        const { fetchingLevels } = get();
        const { setStatus } = useUIStore.getState();

        if (fetchingLevels.has(level)) return;

        set((state) => {
            const next = new Set(state.fetchingLevels);
            next.add(level);
            return { fetchingLevels: next, isFetchingBoundaries: true };
        });

        const levelName = level === 2 ? 'Country' : level === 4 ? 'State / Province' : level === 6 ? 'District / County' : level === 8 ? 'City / Town' : 'Neighborhood';

        try {
            console.log(`[GIS] Fetching ${levelName} boundaries (Level ${level})...`);
            setStatus(`GIS: Requesting ${levelName} boundaries (Level ${level}) from OpenStreetMap...`);

            const start = performance.now();
            const response = await fetch(`/gis/boundaries?lat=${lat}&lng=${lng}&level=${level}`);

            if (!response.ok) {
                setStatus(`GIS Error: Failed to fetch Level ${level} boundaries.`);
                throw new Error('Network response was not ok');
            }

            const data = await response.json();
            const duration = (performance.now() - start).toFixed(0);

            if (data.status === 'success') {
                const count = data.boundaries.length;
                console.log(`[GIS] Received ${count} boundaries for Level ${level} in ${duration}ms`);
                setStatus(`GIS: Received ${count} ${levelName} boundaries in ${duration}ms.`);

                // artificial delay to let user see msg? 
                // Maybe just let it flow naturally as other levels might overwrite.

                set((state) => ({
                    boundaries: [
                        ...state.boundaries.filter(b => b.level !== level),
                        ...data.boundaries
                    ]
                }));
            }
        } catch (error) {
            console.error(`Failed to fetch boundary level ${level}:`, error);
            setStatus(`GIS Error: Failed to fetch Level ${level} boundaries.`);
        } finally {
            set((state) => {
                const next = new Set(state.fetchingLevels);
                next.delete(level);
                return {
                    fetchingLevels: next,
                    isFetchingBoundaries: next.size > 0
                };
            });
            // Clear status if this was the last one?
            // Actually, keep it for a bit or let default 'Ready' take over.
        }
    },
    clearBoundaries: () => set({ boundaries: [], fetchingLevels: new Set(), isFetchingBoundaries: false }),

    // Zoom Tracking
    mapZoom: 18,
    setMapZoom: (zoom) => set({ mapZoom: zoom }),
    mapCenter: null,
    setMapCenter: (center) => set({ mapCenter: center }),

    // Airport Planning
    isPlanning: false,
    planningResults: null,
    runAirportPlanning: async (params) => {
        set({ isPlanning: true, planningResults: null });
        try {
            const response = await fetch('/planning/airport', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(params)
            });
            const data = await response.json();
            set({ planningResults: data });
        } catch (error) {
            console.error("Planning failed:", error);
        } finally {
            set({ isPlanning: false });
        }
    },

    // Urban Context & Building Recommendation
    showPlaceNames: false,
    togglePlaceNames: () => set((state) => ({ showPlaceNames: !state.showPlaceNames })),
    showFootprints: false,
    toggleFootprints: () => set((state) => ({ showFootprints: !state.showFootprints })),
    fetchBuildingFootprints: async (lat, lng) => {
        const { setStatus } = useUIStore.getState();
        const s = get();

        // Deduplication
        if (s.siteContext?.footprints && s.siteContext.footprints.length > 0 && s.lastFetchLocation) {
            const dist = Math.sqrt(Math.pow(lat - s.lastFetchLocation.lat, 2) + Math.pow(lng - s.lastFetchLocation.lng, 2));
            if (dist < 0.001) {
                console.log("[Building Fetch] Footprints already loaded for this area. Skipping fetch.");
                return;
            }
        }

        set({ isFetchingContext: true });

        // Helper to merge and deduplicate while PRESERVING analysis data
        const mergeFootprints = (existing: any[], incoming: any[]) => {
            const map = new Map();
            // First load existing, preserving their analyzed states
            existing.forEach(f => map.set(f.id, f));

            // Then merge incoming, but don't overwrite detailed morphology if it exists
            incoming.forEach(f => {
                if (map.has(f.id)) {
                    const existingFp = map.get(f.id);
                    // Merge: take new geometry/metadata but preserve deep analysis results
                    map.set(f.id, {
                        ...f,
                        // Preserve specialized classification
                        typology: existingFp.typology || f.typology,
                        use: existingFp.use || f.use,
                        year_built: existingFp.year_built || f.year_built,
                        // If existing has a specific type (not 'yes' or 'building'), keep it
                        type: (existingFp.type && existingFp.type !== 'yes' && existingFp.type !== 'building')
                            ? existingFp.type
                            : f.type
                    });
                } else {
                    map.set(f.id, f);
                }
            });
            return Array.from(map.values());
        };

        try {
            // Stage 1: Immediate Context (200m) - Very Fast
            const { addDebugLog } = get();
            console.log(`[Building Fetch] Stage 1: Immediate context for ${lat}, ${lng}...`);
            addDebugLog(`Context: Fetching immediate buildings (200m radius)...`);
            setStatus("Fetching immediate surroundings...");
            setStatus("Fetching immediate surroundings...");

            const r1 = await fetch(`/analysis/buildings?lat=${lat}&lng=${lng}&radius=0.5`);
            if (r1.ok) {
                const data1 = await r1.json();

                set((state) => {
                    const currentContext = state.siteContext || {} as SiteContext;
                    const merged = mergeFootprints(currentContext.footprints || [], data1.footprints || []);

                    const updatedSites = state.sites.map(site =>
                        site.id === state.selectedSiteId
                            ? { ...site, siteContext: { ...site.siteContext, footprints: merged, density: data1.density } as SiteContext }
                            : site
                    );

                    return {
                        siteContext: { ...currentContext, footprints: merged, density: data1.density },
                        sites: updatedSites
                    };
                });
                setStatus(`Loaded nearby buildings.`);
            }

            // Stage 2 Removed for optimization (handled by main context fetch)
            set({ isFetchingContext: false });

        } catch (e) {
            console.error(e);
            setStatus("Failed to load buildings.");
            set({ isFetchingContext: false });
        }
    },

    inspirationPrompt: null,
    setInspirationPrompt: (prompt) => set({ inspirationPrompt: prompt }),

    placeIdentity: null,
    isSynthesizingIdentity: false,
    synthesizeIdentity: async (lat, lng) => {
        const { facadeAnalysis } = get();
        // Extract SegFormer data if available
        let segData = null;
        if (facadeAnalysis?.deepAnalysis && 'combined_typology' in facadeAnalysis.deepAnalysis) {
            segData = {
                typology: facadeAnalysis.deepAnalysis.combined_typology,
                class_percentages: facadeAnalysis.deepAnalysis.combined_classes
            };
        }

        set({ isSynthesizingIdentity: true });
        useUIStore.getState().addNotification({ type: 'info', message: 'Synthesizing Place Identity...' });

        try {
            const res = await fetch('/analysis/identity', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ lat, lng, segformer_data: segData })
            });

            if (res.ok) {
                const data = await res.json();
                set({ placeIdentity: data });
                useUIStore.getState().addNotification({ type: 'success', message: 'Identity Analysis Complete.' });
            }
        } catch (e) {
            console.error("Identity Analysis Error", e);
            useUIStore.getState().addNotification({ type: 'error', message: 'Identity Synthesis failed.' });
        } finally {
            set({ isSynthesizingIdentity: false });
        }
    },

    mapLabelLanguage: '',
    isTranslating: false,
    setMapLabelLanguage: (lang: string) => {
        set({ mapLabelLanguage: lang });
        if (lang && lang !== '') {
            get().translatePOIs(lang);
        }
    },
    translatePOIs: async (targetLang: string) => {
        const { poiData, siteContext, lookupPois } = get();

        // 1. Gather POIs additively from all sources
        const pois = [
            ...(siteContext?.pois || []),
            ...(poiData || []),
            ...(lookupPois || [])
        ];

        // 2. Gather Footprints (only those with names)
        const footprints = siteContext?.footprints?.filter(fp => fp.name && fp.name !== 'Unknown' && fp.name !== 'Building') || [];

        const entitiesToTranslate = [...pois, ...footprints];

        // Deduplicate by ID or name+coords to prevent double translation requests
        const seen = new Set();
        const uniqueEntities = entitiesToTranslate.filter(e => {
            const key = e.id || `${e.name}-${e.lat}-${e.lng}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });

        console.log(`[translatePOIs] targetLang="${targetLang}", total unique entities: ${uniqueEntities.length}`);

        if (uniqueEntities.length === 0) {
            // Silently return if no entities found — initialization often sets language before data arrival
            console.log('[translatePOIs] No entities to translate at this moment.');
            return;
        }

        set({ isTranslating: true });
        useUIStore.getState().addNotification({ type: 'info', message: `Translating ${uniqueEntities.length} labels to ${targetLang.toUpperCase()}...` });

        try {
            console.log(`[translatePOIs] POSTing to /analysis/translate with ${uniqueEntities.length} entities...`);
            const res = await fetch('/analysis/translate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ entities: uniqueEntities, target_language: targetLang })
            });

            if (res.ok) {
                const translatedEntities = await res.json();

                // Create a lookup map for faster updates: ID -> names
                const translationMap = new Map();
                translatedEntities.forEach((e: any) => {
                    if (e.id && e.names) translationMap.set(e.id, e.names);
                });

                // Helper to update an array of items
                const updateItems = (items: any[]) => items.map(item => {
                    const translation = translationMap.get(item.id) || translationMap.get(item.name);
                    if (translation) {
                        return {
                            ...item,
                            names: {
                                ...(item.names || { original: item.name }),
                                [targetLang]: translation[targetLang] || translation
                            }
                        };
                    }
                    return item;
                });

                set(state => {
                    const currentContext = state.siteContext;
                    const updatedPois = updateItems(state.poiData || []);
                    const updatedContextPois = currentContext?.pois ? updateItems(currentContext.pois) : [];
                    const updatedFootprints = currentContext?.footprints ? updateItems(currentContext.footprints) : [];
                    const updatedLookupPois = updateItems(state.lookupPois || []);

                    const newContext = currentContext ? {
                        ...currentContext,
                        pois: updatedContextPois,
                        footprints: updatedFootprints
                    } : null;

                    // Sync changes back to the sites array so saveSite picks them up
                    const updatedSites = state.sites.map(s => {
                        if (s.id === state.selectedSiteId) {
                            return {
                                ...s,
                                poiData: updatedPois,
                                siteContext: newContext
                            } as any;
                        }
                        return s;
                    });

                    return {
                        poiData: updatedPois,
                        lookupPois: updatedLookupPois,
                        siteContext: newContext,
                        sites: updatedSites,
                        isTranslating: false
                    };
                });

                // PERSISTENCE: After translation updates the frontend state, 
                // trigger saveSite to ensure translated names are stored in the DB.
                const { selectedSiteId, sites, saveSite } = get();
                if (selectedSiteId) {
                    const site = sites.find(s => s.id === selectedSiteId);
                    if (site) {
                        console.log(`[translatePOIs] Auto-saving translated data for site: ${site.id}`);
                        saveSite(site);
                    }
                }

                // Log warning if some items didn't get translated (heuristic check)
                // We check a sample to see if the target lang key exists
                const sample = translatedEntities.find((e: any) => e.names && e.names[targetLang]);
                if (translatedEntities.length > 0 && !sample) {
                    console.warn("[Translation] Warning: No translations detected in response.");
                }


                useUIStore.getState().addNotification({ type: 'success', message: 'Translation complete.' });
            } else {
                throw new Error("Translation request failed");
            }
        } catch (e) {
            console.error("Translation Error", e);
            set({ isTranslating: false });
            useUIStore.getState().addNotification({ type: 'error', message: 'Translation failed. Please try again.' });
        }
    },

});
