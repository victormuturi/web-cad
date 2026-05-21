/**
 * src/modules/color-analysis/useStreetColorAnalysisEngine.ts
 * WebCAD — Color Analysis: Analysis Engine Hook
 * Split from StreetColorAnalysis.tsx (Phase 5 decomposition)
 *
 * Owns: GSV pooling, batch segmentation, offline cache load, city archive load.
 * Stateless relative to React tree — all state via analysisStore.
 */

import { useCallback, useRef } from 'react';
import { useAnalysisStore } from '../../store/analysisStore';
import type { PooledImage } from './types';
import { isBatchSegmentingRef } from './types';

export const useStreetColorAnalysisEngine = () => {
    const selectedPois = useAnalysisStore(s => s.universalSelectedPois);
    const distance = useAnalysisStore(s => s.poiWalkshedDistance);
    const poolingConfig = useAnalysisStore(s => s.poolingConfig);
    const setStreamStatus = useAnalysisStore(s => s.setStreamStatus);
    const setStreamImages = useAnalysisStore(s => s.setStreamImages);
    const addStreamImages = useAnalysisStore(s => s.addStreamImages);
    const setRetailStep = useAnalysisStore(s => s.setRetailStep);

    const previewAbortRef = useRef<AbortController | null>(null);

    const fetchPreview = useCallback(async (dist: number, pois: any[]) => {
        if (!pois?.length) return;
        if (previewAbortRef.current) previewAbortRef.current.abort();
        const controller = new AbortController();
        previewAbortRef.current = controller;
        try {
            const resp = await fetch('/analysis/modules/street_facade_analysis/preview_walkshed', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ pois, distance: dist, interval: poolingConfig.sample_m }),
                signal: controller.signal
            });
            if (!resp.ok) throw new Error(`Preview failed: ${resp.statusText}`);
            const data = await resp.json();
            useAnalysisStore.getState().setRetailWalkshedPreview(data);
        } catch (err) {
            if (err instanceof DOMException && err.name === 'AbortError') return;
            console.error('Preview error', err);
            setStreamStatus(`Config Error: ${err instanceof Error ? err.message : 'Unknown'}`);
        }
    }, [setStreamStatus, poolingConfig.sample_m]);

    const runSegmentation = useCallback(async (pooledImages: PooledImage[]) => {
        if (!pooledImages.length) { setStreamStatus('No images to segment.'); return; }
        isBatchSegmentingRef.current = true;
        setStreamStatus(`Batch Analysis: processing ${pooledImages.length} images (cache-aware)...`);
        try {
            const response = await fetch('/analysis/modules/street_facade_analysis/segment', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ images: pooledImages })
            });
            if (!response.ok) throw new Error(`Segmentation endpoint error: ${response.status}`);
            if (!response.body) throw new Error('No readable stream from segmentation backend');
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let partialLine = '';
            let sampleCount = 0;
            const startTime = performance.now();
            while (true) {
                const { value, done } = await reader.read();
                if (done) break;
                const chunk = decoder.decode(value, { stream: true });
                const lines = (partialLine + chunk).split('\n');
                partialLine = lines.pop() || '';
                for (const line of lines) {
                    const trimmed = line.trim();
                    if (!trimmed) continue;
                    try {
                        const event = JSON.parse(trimmed);
                        if (event.event === 'image_fetched' && event.data?.sample) sampleCount++;
                        if (event.event === 'segmenting') setStreamStatus(event.message || 'Segmenting...');
                        if (event.event === 'image_segmented' && event.sample) {
                            const current = useAnalysisStore.getState().streamImages;
                            setStreamImages(current.map((img: PooledImage) => {
                                const match = Math.abs(img.lat - event.sample.lat) < 0.00001 &&
                                              Math.abs(img.lng - event.sample.lng) < 0.00001 &&
                                              img.side === event.sample.side;
                                return match ? { ...img, masked_b64: event.sample.masked_b64, cached_features: event.sample.cached_features } : img;
                            }));
                        }
                        if (event.event === 'error') setStreamStatus(`Error: ${event.message}`);
                        if (event.event === 'done') {
                            const totalTime = ((performance.now() - startTime) / 1000).toFixed(1);
                            console.log(`[ENGINE] Done. ${sampleCount} samples | ${totalTime}s`);
                            setStreamStatus('Analysis complete');
                            isBatchSegmentingRef.current = false;
                            const currentImages = useAnalysisStore.getState().streamImages;
                            if (selectedPois.length > 0 && currentImages.length > 0) {
                                const poiKey = `${selectedPois[0].lat.toFixed(6)}_${selectedPois[0].lng.toFixed(6)}`;
                                useAnalysisStore.getState().cacheRetailGsvImages(poiKey, currentImages);
                                const lats = currentImages.map((im: any) => im.lat).filter(Boolean);
                                const lngs = currentImages.map((im: any) => im.lng).filter(Boolean);
                                if (lats.length > 0) {
                                    const centLat = lats.reduce((a: number, b: number) => a + b, 0) / lats.length;
                                    const centLng = lngs.reduce((a: number, b: number) => a + b, 0) / lngs.length;
                                    useAnalysisStore.setState({ lastFetchLocation: null } as any);
                                    useAnalysisStore.getState().fetchIncomeData(centLat, centLng);
                                }
                            }
                            setRetailStep('configuring');
                            window.dispatchEvent(new CustomEvent('luca:segmentation-done'));
                        }
                    } catch (err) { console.warn('[SEG] Parse error', err, trimmed); }
                }
            }
        } catch (err) {
            isBatchSegmentingRef.current = false;
            console.error('Segmentation error', err);
            setStreamStatus(`Segmentation unavailable: ${err instanceof Error ? err.message : 'backend offline'}`);
        }
    }, [setStreamImages, setStreamStatus, setRetailStep, selectedPois]);

    const runAnalysis = useCallback(async (isSimulation: boolean) => {
        if (!selectedPois.length) { console.warn('[runAnalysis] No POIs — aborting'); return; }
        useAnalysisStore.getState().setActiveRetailMode(true);
        setRetailStep('running');
        useAnalysisStore.getState().setRetailShowResults(false);
        setStreamImages([]);
        useAnalysisStore.getState().clearActiveRetailSamples();

        if (isSimulation) {
            setStreamStatus('Searching persistent database for nearby cached imagery...');
            try {
                const searchRadius = Math.max(distance, 1500);
                const res = await fetch(`/analysis/gsv/cache/search?lat=${selectedPois[0].lat}&lng=${selectedPois[0].lng}&radius_m=${searchRadius}`);
                if (!res.ok) throw new Error(`Cache fetch failed: ${res.status}`);
                const cachedImages = (await res.json()) || [];
                if (cachedImages.length > 0) {
                    setStreamStatus(`Loaded ${cachedImages.length} cached images. Starting segmentation...`);
                    isBatchSegmentingRef.current = true;
                    addStreamImages(cachedImages);
                    const poiKey = `${selectedPois[0].lat.toFixed(6)}_${selectedPois[0].lng.toFixed(6)}`;
                    useAnalysisStore.getState().cacheRetailGsvImages(poiKey, cachedImages);
                    useAnalysisStore.getState().setRetailShowResults(true);
                    await runSegmentation(cachedImages);
                } else {
                    setStreamStatus('No cached imagery available. Switch to ONLINE mode to collect data.');
                    setRetailStep('configuring');
                }
            } catch (err) {
                console.error('[OFFLINE CACHE] Error:', err);
                setStreamStatus('Error searching offline cache.');
                setRetailStep('configuring');
            }
            return;
        }

        try {
            const prebuilt = useAnalysisStore.getState().retailWalkshedPreview?.features || [];
            if (!prebuilt.length) {
                setStreamStatus('Preparing street geometry...');
                await fetchPreview(distance, selectedPois);
            }
            setStreamStatus('Connecting to GSV Pooling Engine...');
            const finalPrebuilt = useAnalysisStore.getState().retailWalkshedPreview?.features || [];
            const response = await fetch('/analysis/modules/street_facade_analysis/run', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    pois: selectedPois, walk_m: distance,
                    sample_m: poolingConfig.sample_m, gsv_size: poolingConfig.gsv_size,
                    prebuilt_paths: finalPrebuilt, skip_segmentation: poolingConfig.skip_segmentation,
                    max_samples: poolingConfig.maxSamples, single_direction: poolingConfig.singleDirection,
                })
            });
            if (!response.ok) throw new Error(`GSV backend error: ${response.status}`);
            if (!response.body) throw new Error('No readable stream');
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let partialLine = '';
            const collectedPool: PooledImage[] = [];
            setStreamStatus('Stream connected. Pooling GSV images...');
            while (true) {
                const { value, done } = await reader.read();
                if (done) break;
                const chunk = decoder.decode(value, { stream: true });
                const lines = (partialLine + chunk).split('\n');
                partialLine = lines.pop() || '';
                for (const line of lines) {
                    const trimmed = line.trim();
                    if (!trimmed) continue;
                    try {
                        const event = JSON.parse(trimmed);
                        if (['status', 'sampling', 'paths_ready', 'pois_found', 'images_ready'].includes(event.event))
                            setStreamStatus(event.message || 'Processing...');
                        if (event.event === 'image_fetched' && event.sample?.image_b64) {
                            const img: PooledImage = {
                                image_b64: event.sample.image_b64, lat: event.sample.lat, lng: event.sample.lng,
                                side: event.sample.side, poi_name: event.sample.poi_name,
                                masked_b64: event.sample.cached_masked_b64 || undefined,
                                cached_features: event.sample.cached_features || undefined,
                            };
                            collectedPool.push(img);
                            addStreamImages([img]);
                            useAnalysisStore.getState().addActiveRetailSample({ lat: img.lat, lng: img.lng, name: img.poi_name });
                        }
                        if (event.event === 'done') {
                            setStreamStatus(`Pooling complete (${collectedPool.length} images) — starting segmentation...`);
                            useAnalysisStore.getState().setRetailShowResults(true);
                        }
                    } catch (err) { console.warn('[POOL] Parse error', err, trimmed); }
                }
            }
            if (collectedPool.length > 0) await runSegmentation(collectedPool);
            else setStreamStatus('No images collected from GSV pooling.');
        } catch (err) {
            setStreamStatus(`Error: ${err instanceof Error ? err.message : 'Backend connection failed'}`);
            console.error('Run analysis error', err);
        }
    }, [selectedPois, distance, setRetailStep, setStreamImages, setStreamStatus, addStreamImages, fetchPreview, runSegmentation, poolingConfig]);

    const loadCachedCity = useCallback(async (cityQuery: string) => {
        const citySlug = cityQuery.split(',')[0].toLowerCase().trim();
        useAnalysisStore.getState().setActiveRetailMode(true);
        useAnalysisStore.getState().setRetailShowResults(false);
        useAnalysisStore.getState().clearActiveRetailSamples();
        setStreamImages([]);
        setStreamStatus('Loading archived imagery from disk...');
        try {
            const res = await fetch(`/city/archive/load-cached?city=${encodeURIComponent(citySlug)}`);
            if (res.ok) {
                const data = await res.json();
                const imgs: PooledImage[] = data.images || [];
                if (imgs.length > 0) {
                    setStreamStatus(`Loaded ${imgs.length} archived images. Running segmentation...`);
                    addStreamImages(imgs);
                    useAnalysisStore.getState().setRetailShowResults(true);
                    await runSegmentation(imgs);
                } else {
                    setStreamStatus('No cached imagery found — run a live fetch first.');
                    setRetailStep('configuring');
                }
            } else {
                setStreamStatus(`Error loading cached images (HTTP ${res.status}).`);
                setRetailStep('configuring');
            }
        } catch (err) {
            console.error('[loadCachedCity] Error:', err);
            setStreamStatus('Error loading cached images.');
            setRetailStep('configuring');
        }
    }, [setStreamImages, setStreamStatus, addStreamImages, setRetailStep, runSegmentation]);

    return { runAnalysis, fetchPreview, runSegmentation, loadCachedCity };
};
