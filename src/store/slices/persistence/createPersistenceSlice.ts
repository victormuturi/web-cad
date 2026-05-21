import type { StateCreator } from 'zustand';
import type { AnalysisStore } from '../../analysisStore';
import { latLngToCell } from 'h3-js';

// Persistence Module — Sites, Bookmarks, Folders, Site Drawing State
export const createPersistenceSlice: StateCreator<AnalysisStore, [], [], any> = (set, get) => ({
    pendingSiteModel: null,
    setPendingSiteModel: (model) => set({ pendingSiteModel: model }),

    isFetchingPersistence: false,
    searches: [],

    // Global Search State implementation
    locationSearchQuery: '',
    setLocationSearchQuery: (query) => set({ locationSearchQuery: query }),
    projectSearchQuery: '',
    setProjectSearchQuery: (query) => set({ projectSearchQuery: query }),
    projectSearches: [],
    logProjectSearch: (query) => set(state => {
        if (!query.trim()) return state;
        const filtered = state.projectSearches.filter(q => q !== query);
        return { projectSearches: [query, ...filtered].slice(0, 10) };
    }),
    clearAllSearches: () => set({ locationSearchQuery: '', projectSearchQuery: '' }),

    bookmarks: [],
    folders: [],
    activeFolderId: null,
    setActiveFolderId: (id) => set({ activeFolderId: id }),
    fetchSites: async () => {
        console.log("[Persistence] fetchSites: Starting...");
        set({ isFetchingPersistence: true });
        try {
            const response = await fetch('/analysis/sites');
            if (response.ok) {
                const data = await response.json();
                console.log(`[Persistence] fetchSites: Success, found ${data.length} sites`);
                // Map backend analysis_data back to site object
                const sites = data.map((d: any) => {
                    // Spread analysis_data FIRST, then let top-level DB fields win.
                    // This prevents old analysis_data that may contain stale 'points'
                    // or 'center' from overwriting the authoritative geometry columns.
                    const restored = {
                        ...(d.analysis_data || {}),
                        ...d,
                        models: d.analysis_data?.models || d.models || [],
                        analysis_data: undefined, // remove wrapper key
                    };
                    if (!restored.points?.length) {
                        console.warn(`[Persistence] Site "${restored.name}" (${restored.id?.slice(0,8)}) loaded with NO points — geometry missing!`);
                    } else {
                        console.log(`[Persistence] Site "${restored.name}" loaded — ${restored.points.length} boundary points restored ✓`);
                    }
                    return restored;
                });
                set({ sites });
                // NOTE: Do NOT auto-select or auto-pan here — the user may be navigating
                // to a new location and we must not clobber their intended map center.
            } else {
                console.error("[Persistence] fetchSites: Failed with status", response.status);
            }
        } catch (e) {
            console.error("[Persistence] fetchSites: Error during fetch", e);
        } finally {
            set({ isFetchingPersistence: false });
        }
    },
    saveSite: async (site: Site) => {
        // Prepare payload: move analysis fields into analysis_data
        const { roads, transportHotspots, transportCompassData, siteContext, elevationGrid, elevationMetadata, terrainAnalysis, networkStats, programs, zoningRequirements, walkabilityPolygon, groupedAnalyses, poiData, models, walkshed_roads, walkshed_points, walkshed_dist, ...rest } = site as any;
        const payload = {
            ...rest,
            folder_id: get().activeFolderId,
            workspace: site.workspace || 'urban-lab',
            mapLabelLanguage: get().mapLabelLanguage,
            analysis_data: {
                roads, transportHotspots, transportCompassData, siteContext, elevationGrid, elevationMetadata, terrainAnalysis, networkStats, programRequirements: programs, zoningRequirements, walkabilityPolygon, groupedAnalyses, poiData, models,
                // Only store lightweight cache metadata — NOT the full road GeoJSON
                walkshed_dist,
            }
        };

        try {
            await fetch('/analysis/sites', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
        } catch (e) {
            console.error("Failed to save site", e);
        }
    },
    deleteSite: async (siteId: string) => {
        try {
            const response = await fetch(`/analysis/sites/${siteId}?confirm=true`, {
                method: 'DELETE'
            });
            if (response.ok) {
                set(state => ({
                    sites: state.sites.filter(s => s.id !== siteId),
                    selectedSiteId: state.selectedSiteId === siteId ? null : state.selectedSiteId
                }));
                console.log(`[Persistence] Site ${siteId} deleted successfully.`);
            }
        } catch (e) {
            console.error("Failed to delete site", e);
        }
    },

    focusSelectedSite: async () => {
        const { sites, selectedSiteId, setMapCenter, setMapZoom } = get();
        const site = sites.find(s => s.id === selectedSiteId);
        if (site?.center) {
            setMapCenter(site.center);
            setMapZoom(18);

            // Dispatch a direct fly-to event so ModelMapPreview reacts
            // regardless of hasDetected state (bypasses the !hasDetected guard).
            window.dispatchEvent(new CustomEvent('luca:fly-to-site', {
                detail: {
                    lat: site.center.lat,
                    lng: site.center.lng,
                    zoom: 18,
                    pitch: 55,
                    duration: 2000,
                    siteName: site.name,
                    points: site.points || [],
                }
            }));

            // Reveal map if hidden by updating metadata location
            const { useCadStore } = await import('../../store');
            useCadStore.getState().setMetadata({
                location: {
                    lat: site.center.lat,
                    lng: site.center.lng,
                    address: site.name
                }
            });

            console.log(`%c[Persistence] 🗺  Navigating to site "${site.name}" → ${site.center.lat.toFixed(5)}, ${site.center.lng.toFixed(5)}  (${site.points?.length ?? 0} boundary points)`, 'color:#34d399;font-weight:600');
        }
    },


    setSelectedSiteId: (id) => {
        set((state) => {
            if (!id || id === state.selectedSiteId) {
                return { selectedSiteId: id };
            }

            const newSite = state.sites.find(s => s.id === id);
            if (!newSite) return { selectedSiteId: id };

            console.log(`[AnalysisStore] Switching to site ${newSite.name}. Loading data...`);

            // Immediate Focus
            setTimeout(() => {
                get().focusSelectedSite();
            }, 50);


            return {
                selectedSiteId: id,
                activeAnchorHex: newSite.center ? latLngToCell(newSite.center.lat, newSite.center.lng, 10) : state.activeAnchorHex,
                roads: newSite.roads || [],
                transportHotspots: newSite.transportHotspots || [],
                transportCompassData: newSite.transportCompassData || [],
                siteContext: newSite.siteContext || null,
                elevationGrid: newSite.elevationGrid || null,
                elevationMetadata: newSite.elevationMetadata || null,
                terrainAnalysis: newSite.terrainAnalysis || null,
                networkStats: newSite.networkStats || null,
                programs: newSite.programRequirements || [],
                zoningRequirements: newSite.zoningRequirements || [],
                workspace: newSite.workspace || 'urban-lab',
                mapLabelLanguage: newSite.mapLabelLanguage || '',
                walkabilityPolygon: (newSite as any).walkabilityPolygon || null,
                groupedAnalyses: (newSite as any).groupedAnalyses || {},
                poiData: (newSite as any).poiData || [],
                // Restore pre-computed walkshed network — no re-fetch needed
                highlightedRoads: (newSite as any).walkshed_roads ?? null,
                previewPoints: (newSite as any).walkshed_points ?? [],
                ...(((newSite as any).walkshed_dist) ? { poiWalkshedDistance: (newSite as any).walkshed_dist } : {}),
            };
        });

        // Separate set call for clearing if null (to avoid complex logic above)
        if (!id) {
            console.log(`[AnalysisStore] Site deselected. Clearing analysis context.`);
            set({
                roads: [],
                transportHotspots: [],
                transportCompassData: [],
                siteContext: null,
                elevationGrid: null,
                elevationMetadata: null,
                terrainAnalysis: null,
                networkStats: null,
                programs: [],
                zoningRequirements: [],
                walkabilityPolygon: null,
                groupedAnalyses: {},
                poiData: []
            });
        } else {
            // Weather Synchronization:
            const newSite = get().sites.find(s => s.id === id);
            if (newSite && newSite.center && (newSite.center.lat !== 0 || newSite.center.lng !== 0)) {
                console.log(`[AnalysisStore] Syncing weather for site: ${newSite.name}`);
                // Invalidate old data to force UI update or just fetch new
                set({ weatherData: null });
                get().fetchWeather(newSite.center.lat, newSite.center.lng);
            }
        }
    },
    fetchSearches: async () => {
        console.log("[Persistence] fetchSearches: Starting...");
        try {
            const response = await fetch('/analysis/searches');
            if (response.ok) {
                const data = await response.json();
                console.log(`[Persistence] fetchSearches: Success, found ${data.length} records`);
                set({ searches: data });
            } else {
                console.error("[Persistence] fetchSearches: Failed with status", response.status);
            }
        } catch (e) {
            console.error("[Persistence] fetchSearches: Error during fetch", e);
        }
    },
    fetchBookmarks: async () => {
        try {
            const response = await fetch('/analysis/bookmarks');
            if (response.ok) {
                const data = await response.json();
                set({ bookmarks: data });
            }
        } catch (e) {
            console.error("[Persistence] fetchBookmarks: Error", e);
        }
    },
    fetchFolders: async () => {
        try {
            const response = await fetch('/analysis/folders');
            if (response.ok) {
                const data = await response.json();
                set({ folders: data });
            }
        } catch (e) {
            console.error("[Persistence] fetchFolders: Error", e);
        }
    },
    addFolder: async (name: string, phase: number = 1, tool_ids: string[] = []) => {
        try {
            const response = await fetch('/analysis/folders', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, phase, tool_ids })
            });
            if (response.ok) {
                const newFolder = await response.json();
                set(s => ({ folders: [...s.folders, newFolder] }));
                return newFolder;
            }
        } catch (e) {
            console.error("[Persistence] addFolder: Error", e);
        }
        return undefined;
    },
    loadProject: async (projectId: number) => {
        console.log(`[Persistence] loadProject: Loading project ${projectId}...`);
        try {
            // Fetch folders if not already loaded
            if (get().folders.length === 0) {
                await get().fetchFolders();
            }

            // Fetch project-scoped data FIRST, before clearing anything
            const [bmRes, siteRes] = await Promise.all([
                fetch(`/analysis/bookmarks?folder_id=${projectId}`),
                fetch(`/analysis/sites?folder_id=${projectId}`)
            ]);

            let bookmarks: any[] = [];
            let sites: any[] = [];

            if (bmRes.ok) {
                bookmarks = await bmRes.json();
                console.log(`[Persistence] loadProject: ${bookmarks.length} bookmarks for project ${projectId}`);
            }

            if (siteRes.ok) {
                const data = await siteRes.json();
                sites = data.map((d: any) => ({
                    ...d,
                    ...(d.analysis_data || {}),
                    analysis_data: undefined
                }));
                console.log(`[Persistence] loadProject: ${sites.length} sites for project ${projectId}`);
            }

            // Now set everything atomically — no intermediate blank state
            set({
                activeFolderId: projectId,
                bookmarks,
                sites,
                selectedSiteId: null,
                roads: [],
                transportHotspots: [],
                transportCompassData: [],
                siteContext: null,
                elevationGrid: null,
                elevationMetadata: null,
                terrainAnalysis: null,
                networkStats: null,
                programs: [],
                zoningRequirements: [],
                walkabilityPolygon: null,
                groupedAnalyses: {},
                poiData: [],
                lastFetchLocation: null
            });

            // Set cadStore location: restore from latest bookmark or clear for clean state
            const { useCadStore } = await import('../../store');
            if (bookmarks.length > 0) {
                const latest = bookmarks[0]; // sorted by timestamp desc from backend
                useCadStore.getState().setMetadata({
                    location: { lat: latest.lat, lng: latest.lng, address: latest.address }
                });
                // Use datum:map-recenter (not site-location-change) so the map camera moves
                // without triggering the luca:navigate → submitHypothesis chain, which would
                // clobber a fresh user search with the stale saved-project location.
                window.dispatchEvent(new CustomEvent('webcad:map-recenter', {
                    detail: { center: { lat: latest.lat, lng: latest.lng } }
                }));
                console.log(`[Persistence] loadProject: Restored location from "${latest.name}"`);
            } else {
                // Clean state — no bookmarks means blank map
                useCadStore.getState().setMetadata({ location: null });
                console.log(`[Persistence] loadProject: No bookmarks, clean state`);
            }

            console.log(`[Persistence] loadProject: Project ${projectId} loaded successfully`);
        } catch (e) {
            console.error("[Persistence] loadProject: Error", e);
        }
    },
    removeFolder: async (id: number) => {
        try {
            const response = await fetch(`/analysis/folders/${id}`, {
                method: 'DELETE'
            });
            if (response.ok) {
                set(s => ({
                    folders: s.folders.filter(f => f.id !== id),
                    // Update bookmarks to remove folder association locally
                    bookmarks: s.bookmarks.map(b => b.folder_id === id ? { ...b, folder_id: null } : b)
                }));
            }
        } catch (e) {
            console.error("[Persistence] removeFolder: Error", e);
        }
    },
    addBookmark: async (bookmark) => {
        console.log("[Persistence] addBookmark: Saving...", bookmark);
        try {
            const response = await fetch('/analysis/bookmarks', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(bookmark)
            });
            if (response.ok) {
                const newBookmark = await response.json();
                console.log("[Persistence] addBookmark: Success", newBookmark);
                set(s => ({ bookmarks: [newBookmark, ...s.bookmarks] }));
            } else {
                console.error("[Persistence] addBookmark: Failed", response.status, await response.text());
            }
        } catch (e) {
            console.error("[Persistence] addBookmark: Error", e);
        }
    },
    removeBookmark: async (id) => {
        try {
            const response = await fetch(`/analysis/bookmarks/${id}`, {
                method: 'DELETE'
            });
            if (response.ok) {
                set(s => ({ bookmarks: s.bookmarks.filter(b => b.id !== id) }));
            }
        } catch (e) {
            console.error("[Persistence] removeBookmark: Error", e);
        }
    },
    logSearch: async (query: string, lat: number, lng: number) => {
        try {
            const response = await fetch('/analysis/searches', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ query, lat, lng })
            });
            if (response.ok) {
                const newSearch = await response.json();
                set(s => ({ searches: [newSearch, ...s.searches].slice(0, 20) }));
            }
        } catch (e) {
            console.error("Failed to log search", e);
        }
    },

    // Facade Analysis
    activeAnchorHex: null,
    setActiveAnchorHex: (hex) => set({ activeAnchorHex: hex }),
    isDrawingSite: false,
    currentSitePoints: [],
    drawingWorkflow: null,
    setDrawingWorkflow: (workflow) => set({ drawingWorkflow: workflow }),
    sites: [],
    selectedSiteId: null,

    toggleDrawingSite: (workflow?: 'general' | 'urban-lab') => set((state) => ({
        isDrawingSite: !state.isDrawingSite,
        drawingWorkflow: !state.isDrawingSite ? (workflow || 'general') : null,
        currentSitePoints: []
    })),
    addSitePoint: (point) => set((state) => ({ currentSitePoints: [...state.currentSitePoints, point] })),
    undoSitePoint: () => set((state) => ({ currentSitePoints: state.currentSitePoints.slice(0, -1) })),
    addSite: (site: Site) => {
        // Calculate center for auto-fetch
        let lat = 0, lng = 0;
        if (site.points.length > 0) {
            lat = site.points.reduce((sum, p) => sum + p.lat, 0) / site.points.length;
            lng = site.points.reduce((sum, p) => sum + p.lng, 0) / site.points.length;
        }

        set((state) => ({
            sites: [...state.sites, { ...site, center: { lat, lng } }],
            activeAnchorHex: latLngToCell(lat, lng, 10),
            currentSitePoints: [],
            isDrawingSite: false,
            showFootprints: true // Auto-enable footprints
        }));

        // Use standard selection logic to ensure all derivations sync
        get().setSelectedSiteId(site.id);

        // Trigger fast parallel fetch
        if (lat !== 0 && lng !== 0) {
            // Trigger full context fetch instead of individual, unless in Urban Lab mode
            if (get().drawingWorkflow !== 'urban-lab') {
                get().fetchFullContext(lat, lng, site.id);
            }
        }

        // PERSISTENCE: Save new site
        const { sites: updatedSites, saveSite } = get();
        const createdSite = updatedSites.find(s => s.id === site.id);
        if (createdSite) {
            saveSite(createdSite);
            // ── Immediately identify adjacent streets once drawing is complete ──
            console.log('%c[Porosity] Drawing finished → fetching adjacent streets', 'color:#00e5ff;font-weight:700');
            setTimeout(() => get().fetchAdjacentStreets(site.id), 200);
        }
    },
    removeSite: (id) => set((state) => {
        const isSelected = state.selectedSiteId === id;

        // PERSISTENCE: Delete from backend
        fetch(`/analysis/sites/${id}?confirm=true`, { method: 'DELETE' }).catch(e => console.error("Persistence Error", e));

        return {
            sites: state.sites.filter(s => s.id !== id),
            selectedSiteId: isSelected ? null : state.selectedSiteId,
            // Clear active state if we removed the selected site
            ...(isSelected ? {
                roads: [],
                transportHotspots: [],
                transportCompassData: [],
                siteContext: null,
                elevationGrid: null,
                elevationMetadata: null,
                programs: [],
                zoningRequirements: []
            } : {})
        };
    }),
    renameSite: (id, name) => {
        set((state) => ({
            sites: state.sites.map(s => s.id === id ? { ...s, name } : s)
        }));
        // PERSISTENCE
        const site = get().sites.find(s => s.id === id);
        if (site) get().saveSite(site);
    },
    resetCurrentSite: () => set({ currentSitePoints: [], isDrawingSite: false }),


    updateSitePoints: (id, points) => {
        let lat = 0, lng = 0;
        if (points.length > 0) {
            lat = points.reduce((sum, p) => sum + p.lat, 0) / points.length;
            lng = points.reduce((sum, p) => sum + p.lng, 0) / points.length;
        }

        set((state) => ({
            sites: state.sites.map(s => s.id === id ? { ...s, points, center: { lat, lng } } : s),
            activeAnchorHex: lat !== 0 ? latLngToCell(lat, lng, 10) : state.activeAnchorHex,
            currentSitePoints: state.selectedSiteId === id ? [] : state.currentSitePoints
        }));
        // PERSISTENCE
        const site = get().sites.find(s => s.id === id);
        if (site) get().saveSite(site);
    },

    addModelToSite: (siteId, model) => {
        set((state) => ({
            sites: state.sites.map(s => {
                if (s.id === siteId) {
                    const currentModels = s.models || [];
                    // Ensure model has initial rotation
                    const modelWithRotation = { ...model, rotation: model.rotation || 0 };
                    return { ...s, models: [...currentModels, modelWithRotation] };
                }
                return s;
            })
        }));
        // PERSISTENCE
        const site = get().sites.find(s => s.id === siteId);
        if (site) get().saveSite(site);
    },

    rotateSiteModel: (siteId, modelIndex) => {
        set((state) => ({
            sites: state.sites.map(s => {
                if (s.id === siteId && s.models?.[modelIndex]) {
                    const newModels = [...s.models];
                    const currentRot = newModels[modelIndex].rotation || 0;
                    newModels[modelIndex] = { ...newModels[modelIndex], rotation: (currentRot + 90) % 360 };
                    return { ...s, models: newModels };
                }
                return s;
            })
        }));
        // PERSISTENCE
        const site = get().sites.find(s => s.id === siteId);
        if (site) get().saveSite(site);
    },

    finishDrawingSite: (name?: string) => {
        const { currentSitePoints, addSite, sites, pendingSiteModel, setPendingSiteModel, addModelToSite } = get();
        if (currentSitePoints.length < 3) return;

        // 1. DEDUPLICATION: Check if a site with these points already exists
        const pointsMatch = (p1: any[], p2: any[]) => {
            if (p1.length !== p2.length) return false;
            return p1.every((pt, i) => Math.abs(pt.lat - p2[i].lat) < 0.00001 && Math.abs(pt.lng - p2[i].lng) < 0.00001);
        };

        const existingSite = sites.find(s => pointsMatch(s.points, currentSitePoints));
        if (existingSite) {
            console.info('[WebCAD] Duplicate site detected. Selecting existing entry:', existingSite.id);
            set({ currentSitePoints: [], isDrawingSite: false });
            get().setSelectedSiteId(existingSite.id);
            return;
        }

        // ── Snap: close the ring by appending the first point ──────────────────
        const first = currentSitePoints[0];
        const last  = currentSitePoints[currentSitePoints.length - 1];
        const alreadyClosed = Math.abs(first.lat - last.lat) < 0.000001 && Math.abs(first.lng - last.lng) < 0.000001;
        const closedPoints = alreadyClosed ? currentSitePoints : [...currentSitePoints, { ...first }];

        const lat = closedPoints.reduce((s, p) => s + p.lat, 0) / closedPoints.length;
        const lng = closedPoints.reduce((s, p) => s + p.lng, 0) / closedPoints.length;

        const siteId = crypto.randomUUID();
        const newSite = {
            id: siteId,
            points: closedPoints,
            center: { lat, lng },
            area: 0,
            perimeter: 0,
            name: name || (get().drawingWorkflow === 'urban-lab' ? `Boundary ${sites.length + 1}` : `Site ${sites.length + 1}`),
            models: []
        };

        addSite(newSite);

        // If we have a pending model, attach it now
        if (pendingSiteModel) {
            console.info('[WebCAD] Attaching pending model to new site:', siteId);
            addModelToSite(siteId, pendingSiteModel);
            setPendingSiteModel(null);
        }
    },

    // Zoning
    zoningRequirements: [],
    addZoningRequirement: (req) => set((state) => {
        const newReqs = [...state.zoningRequirements, req];
        const updatedSites = state.sites.map(s => s.id === state.selectedSiteId ? { ...s, zoningRequirements: newReqs } : s);

        // Auto-save
        setTimeout(() => {
            const { sites, selectedSiteId, saveSite } = get();
            const site = sites.find(s => s.id === selectedSiteId);
            if (site) saveSite(site);
        }, 0);

        return { zoningRequirements: newReqs, sites: updatedSites };
    }),
    removeZoningRequirement: (id) => set((state) => {
        const newReqs = state.zoningRequirements.filter(r => r.id !== id);
        const updatedSites = state.sites.map(s => s.id === state.selectedSiteId ? { ...s, zoningRequirements: newReqs } : s);

        // Auto-save
        setTimeout(() => {
            const { sites, selectedSiteId, saveSite } = get();
            const site = sites.find(s => s.id === selectedSiteId);
            if (site) saveSite(site);
        }, 0);

        return { zoningRequirements: newReqs, sites: updatedSites };
    }),
    updateZoningRequirement: (id, val) => set((state) => {
        const newReqs = state.zoningRequirements.map(r => r.id === id ? { ...r, value: val } : r);
        const updatedSites = state.sites.map(s => s.id === state.selectedSiteId ? { ...s, zoningRequirements: newReqs } : s);

        // Auto-save
        setTimeout(() => {
            const { sites, selectedSiteId, saveSite } = get();
            const site = sites.find(s => s.id === selectedSiteId);
            if (site) saveSite(site);
        }, 0);

        return { zoningRequirements: newReqs, sites: updatedSites };
    }),

    // Program
    programs: [],
    addProgramRequirement: (prog) => set((state) => {
        const newProgs = [...state.programs, prog];
        const updatedSites = state.sites.map(s => s.id === state.selectedSiteId ? { ...s, programRequirements: newProgs } : s);

        // Auto-save
        setTimeout(() => {
            const { sites, selectedSiteId, saveSite } = get();
            const site = sites.find(s => s.id === selectedSiteId);
            if (site) saveSite(site);
        }, 0);

        return { programs: newProgs, sites: updatedSites };
    }),
    removeProgramRequirement: (id) => set((state) => {
        const newProgs = state.programs.filter(p => p.id !== id);
        const updatedSites = state.sites.map(s => s.id === state.selectedSiteId ? { ...s, programRequirements: newProgs } : s);

        // Auto-save
        setTimeout(() => {
            const { sites, selectedSiteId, saveSite } = get();
            const site = sites.find(s => s.id === selectedSiteId);
            if (site) saveSite(site);
        }, 0);

        return { programs: newProgs, sites: updatedSites };
    }),

    // Massing Preview
    massingPreview: null,
    setMassingPreview: (option) => set({ massingPreview: option }),

    // Adjacencies & Semantics
    adjacencyRequirements: null,
    setAdjacencyRequirements: (reqs) => set({ adjacencyRequirements: reqs }),

    // Roads

});
