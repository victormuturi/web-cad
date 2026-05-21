import type { StateCreator } from 'zustand';
import type { AnalysisStore } from '../../analysisStore';

// City Archive Module — City-Wide Archive & POI Scanning State
export const createCityArchiveSlice: StateCreator<AnalysisStore, [], [], any> = (set, get) => ({
    cityArchiveJobId: null,
    cityArchiveStatus: null,
    citySamplesPerTract: 20, // kept for backwards compat
    setCitySamplesPerTract: (n) => set({ citySamplesPerTract: n }),
    isSmartSampling: true,
    setSmartSampling: (active) => set({ isSmartSampling: active }),
    startCityArchive: async (city: string, interval_m?: number, job_id?: string, samples_per_tract?: number, cache_only: boolean = false, max_tracts?: number) => {
        const samples = samples_per_tract ?? get().citySamplesPerTract;
        const effectiveInterval = interval_m ?? get().sampleIntervalM;
        const smart = get().isSmartSampling;
        try {
            const res = await fetch('/city/archive/start', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    city,
                    interval_m: effectiveInterval,
                    job_id: job_id || `job_${Date.now()}`,
                    samples_per_tract: samples,
                    corridors_only: smart,
                    cache_only,  // <-- gate: true = read-only (no API calls), false = live fetch
                    ...(max_tracts != null ? { max_tracts } : {})  // pilot limit
                })
            });
            if (res.ok) {
                const data = await res.json();
                set({ cityArchiveJobId: data.job_id, retailStep: 'running' });
                // Start polling
                get().pollCityArchiveStatus();
            }
        } catch (e) {
            console.error("Failed to start city archive", e);
        }
    },
    citySamplingDots: null,
    setCitySamplingDots: (dots) => set({ citySamplingDots: dots }),
    commercialCorridorsGeoJSON: null,
    setCommercialCorridorsGeoJSON: (geojson) => set({ commercialCorridorsGeoJSON: geojson }),

    poiScanJobId: null,
    cityPoiScanStatus: null,

    startPoiScan: async (city: string) => {
        console.log(`[POI Scan] 🚀 Starting city-wide scan for: ${city}`);
        try {
            const res = await fetch('/city/poi-scan/start', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ city, overwrite: true })
            });
            if (res.ok) {
                const data = await res.json();
                console.log(`[POI Scan] ✔ Job started. ID: ${data.job_id}`);
                set({ poiScanJobId: data.job_id });
                get().pollPoiScanStatus();
            }
        } catch (e) {
            console.error("[POI Scan] ✖ Failed to start scan:", e);
        }
    },

    pollPoiScanStatus: async () => {
        const jobId = get().poiScanJobId;
        if (!jobId) return;

        try {
            const res = await fetch(`/city/poi-scan/status/${jobId}`);
            if (res.ok) {
                const status = await res.json();
                console.log(`[POI Scan] ⏳ Polling status for ${jobId}: ${status.status} (${status.progress}%)`);
                set({ cityPoiScanStatus: status });

                if (status.status === 'completed' || status.status === 'failed') {
                    console.log(`[POI Scan] 🏁 Job ${status.status === 'completed' ? 'finished successfully' : 'failed'}.`);
                    set({ poiScanJobId: null });
                    if (status.status === 'completed') {
                        window.dispatchEvent(new CustomEvent('luca:poi-scan-completed', { detail: { city: status.city } }));
                    }
                } else {
                    setTimeout(() => get().pollPoiScanStatus(), 3000);
                }
            }
        } catch (e) {
            console.error("[POI Scan] ✖ Polling error:", e);
        }
    },
    pollCityArchiveStatus: async () => {
        const jobId = get().cityArchiveJobId;
        if (!jobId) return;

        try {
            const res = await fetch(`/city/archive/status/${jobId}`);
            if (res.ok) {
                const status = await res.json();
                set({ cityArchiveStatus: status });

                // Sync images to streamImages for real-time filmstrip
                if (status.recent_images && status.recent_images.length > 0) {
                    const currentStream = get().streamImages;
                    // Append only unique images
                    const existingKeys = new Set(currentStream.map(img => `${img.lat.toFixed(6)}_${img.lng.toFixed(6)}_${img.side}`));
                    const newImages = status.recent_images.filter((img: any) => !existingKeys.has(`${img.lat.toFixed(6)}_${img.lng.toFixed(6)}_${img.side}`));

                    if (newImages.length > 0) {
                        get().addStreamImages(newImages);
                    }

                    // Update Map Sampling Dots to show 'is_archived' status
                    const currentDots = get().citySamplingDots;
                    if (currentDots && currentDots.features) {
                        let modified = false;
                        const updatedFeatures = currentDots.features.map((f: any) => {
                            if (f.properties?.is_archived) return f;

                            // Check if this point was archived in this batch
                            const match = status.recent_images.find((img: any) =>
                                Math.abs(img.lat - f.geometry.coordinates[1]) < 0.0001 &&
                                Math.abs(img.lng - f.geometry.coordinates[0]) < 0.0001
                            );

                            if (match) {
                                modified = true;
                                return { ...f, properties: { ...f.properties, is_archived: true } };
                            }
                            return f;
                        });

                        if (modified) {
                            set({ citySamplingDots: { ...currentDots, features: updatedFeatures } });
                        }
                    }
                }

                if (status.status === 'running' || status.status === 'queued' || status.status === 'starting') {
                    setTimeout(() => get().pollCityArchiveStatus(), 2000);
                } else if (status.status === 'completed') {
                    const city = status.city || '';
                    console.log(`[pollCityArchiveStatus] ✅ Archive job complete for "${city}". Firing luca:city-archive-completed.`);
                    // Clear job ID so future runs start fresh
                    set({ cityArchiveJobId: null, retailStep: 'configuring' });
                    // Fire event — StreetColorAnalysis will load all images from disk + run segmentation
                    window.dispatchEvent(new CustomEvent('luca:city-archive-completed', { detail: { city } }));
                }
            }
        } catch (e) {
            console.error("Failed to poll city archive status", e);
        }
    },

    // Color Research / Retail Analysis
    lastFetchLocation: null,

    incomeData: null,
    showIncomeMap: false, // Added
    toggleIncomeMap: () => set((state) => ({ showIncomeMap: !state.showIncomeMap })), // Added
    fetchIncomeData: async (lat, lng) => {
        const s = get();
        // Deduplication: skip re-fetch only if < 1km away (0.009 deg) AND polygons already loaded
        if ((s as any).gisData?.income_polygons && s.lastFetchLocation) {
            const dist = Math.sqrt(Math.pow(lat - s.lastFetchLocation.lat, 2) + Math.pow(lng - s.lastFetchLocation.lng, 2));
            if (dist < 0.009) return;
        }

        // Store fetch anchor before async ops so concurrent calls don't double-fetch
        set({ lastFetchLocation: { lat, lng, timestamp: Date.now() } });

        try {
            // Parallel Fetch: Single Value + Map
            const [resVal, resMap] = await Promise.all([
                fetch(`/analysis/demographics/income?lat=${lat}&lng=${lng}`),
                fetch(`/analysis/demographics/income-map?lat=${lat}&lng=${lng}`)
            ]);

            if (resVal.ok) {
                const data = await resVal.json();
                if (!data.error) set({ incomeData: data });
            }
            if (resMap.ok) {
                const mapData = await resMap.json();
                if (!mapData.error) {
                    set(s => ({
                        gisData: { ...s.gisData, income_polygons: mapData }
                    }));
                }
            }
        } catch (e) { console.error("Income Fetch Failed", e); }
    },

    selectedTract: null,
    setSelectedTract: (tract) => set({ selectedTract: tract }),


});
