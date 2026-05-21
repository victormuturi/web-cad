import { create } from 'zustand';

// ─── Types ─────────────────────────────────────────────────────────────────────

export interface HypothesisTag {
    stimulus_layer: string;
    tag: string;
    cluster_id: string;
    weight: number;          // 0.0 – 1.0
    reason: string;
    sub_factors: string[];
}

export interface HypothesisResult {
    hypothesis_summary: string;
    primary_thesis: string;
    detected_location?: {
        name: string;
        type: string;
        confidence: number;
        lat?: number;
        lng?: number;
        /** Mapbox place_type — set after geocoding, drives zoom level */
        place_type?: string | null;
        /** Bounding box [west, south, east, north] — set after geocoding, used for fitBounds */
        bbox?: [number, number, number, number] | null;
    } | null;
    tags: HypothesisTag[];
    design_goals_activated: string[];
}

export interface OrchestrationResult {
    complexity: 'simple' | 'medium' | 'complex';
    tone: 'exploratory' | 'analytical';
    active_modules: string[];
    reasoning: string;
}

export interface SiteFactorsResult {
    empirical_weights: Record<string, number>;
    data_sources_used: string[];
    confidence: Record<string, 'high' | 'medium' | 'low' | 'inferred'>;
    raw?: Record<string, unknown>;
}

export interface FusedWeightsResult {
    fused_weights: Record<string, number>;
    dominant_cluster: string;
    dominant_stimulus_layer: string;
    alpha: number;
    beta: number;
    gamma: number;
}

export interface NodeAnalysisResult {
    nodeId: string;
    analysisType: string;
    status: 'idle' | 'running' | 'done' | 'error';
    result: unknown | null;
    completedAt?: number;
}

export interface LogEntry {
    ts: number;
    level: 'info' | 'success' | 'error' | 'warn';
    message: string;
}

export interface LlmTrace {
    id: string;
    ts: number;
    type: 'intent' | 'generate_ui';
    request: unknown;
    response: unknown;
    error?: string;
}

export interface NodeSynthesisResult {
    nodeId: string;
    factor: string;
    syntheticWeight: number;
    confidence: 'synthetic';
    reasoning: string;
    completedAt: number;
}

// ─── Store ─────────────────────────────────────────────────────────────────────

interface UrbanAnalysisState {
    // ── Input
    hypothesis: string;
    setHypothesis: (text: string) => void;
    
    // ── Live Match (As-you-type)
    liveConfidence: number;
    liveMatches: string[];
    liveLocation: string | null;
    fetchLiveMatch: (text: string, lat?: number, lng?: number) => Promise<void>;

    // ── Semantic layer (from DeepSeek)
    hypothesisResult: HypothesisResult | null;
    orchestrationResult: OrchestrationResult | null;
    semanticWeights: Record<string, number>;   // clusterId → 0-1
    detectedLocation: string | null;           // Human-readable name
    isInterpreting: boolean;
    submitHypothesis: (lat?: number, lng?: number, city?: string, attachmentTexts?: string[]) => Promise<void>;

    // ── Empirical layer (from GIS analysis)
    siteFactorsResult: SiteFactorsResult | null;
    empiricalWeights: Record<string, number>;  // clusterId → 0-1
    isMeasuring: boolean;
    isFusing: boolean;
    fuseWeights: () => Promise<void>;
    runSiteFactors: (lat: number, lng: number, polygon?: Array<{ lat: number; lng: number }>) => Promise<void>;

    // ── Node interaction
    selectedNodeId: string | null;
    selectedNodeLabel: string | null;
    selectedNodeClusterId: string | null;
    selectNode: (nodeId: string | null) => void;
    setSelectedNode: (nodeId: string | null, clusterId: string | null, label: string | null) => void;

    // ── Per-node analysis results
    nodeAnalysisResults: Record<string, NodeAnalysisResult>;
    runNodeAnalysis: (nodeId: string, analysisType: string, payload: Record<string, unknown>) => Promise<void>;

    // ── On-demand node synthesis (D4) — when no model is installed
    nodeSynthesisResults: Record<string, NodeSynthesisResult>;
    isSynthesising: boolean;
    synthesiseNodeWeight: (nodeId: string, factor: string) => Promise<void>;

    // ── Derived selector: node IDs relevant to hypothesis (for graph highlighting)
    getRelevantNodeIds: () => string[];

    // ── Log & Tracing
    runLog: LogEntry[];
    llmTraces: LlmTrace[];
    log: (message: string, level?: LogEntry['level']) => void;
    addLlmTrace: (trace: Omit<LlmTrace, 'id' | 'ts'>) => void;
    clearLog: () => void;

    // ── Reset
    resetAll: () => void;

    // ── Segmentation Settings
    segmentationThresholds: Record<string, number>;
    setSegmentationThreshold: (className: string, val: number) => void;
}

const API_BASE = '';

export const useUrbanAnalysisStore = create<UrbanAnalysisState>((set, get) => ({
    // ── Input
    hypothesis: '',
    setHypothesis: (text) => set({ hypothesis: text }),
    
    // ── Live Match
    liveConfidence: 0,
    liveMatches: [],
    liveLocation: null,
    fetchLiveMatch: async (text, lat, lng) => {
        try {
            if (text.length < 3) {
                set({ liveConfidence: 0, liveMatches: [], liveLocation: null });
                return;
            }
            const res = await fetch(`${API_BASE}/analysis/queries/live-match`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text, lat, lng })
            });
            if (res.ok) {
                const data = await res.json();
                set({
                    liveConfidence: data.confidence || 0,
                    liveMatches: data.matches || [],
                    liveLocation: data.location || null
                });
            }
        } catch (err) {
            console.error('[UrbanLab] Live match error:', err);
        }
    },

    // ── Semantic layer
    hypothesisResult: null,
    orchestrationResult: null,
    semanticWeights: {},
    detectedLocation: null,
    isInterpreting: false,

    submitHypothesis: async (lat, lng, city, attachmentTexts) => {
        const { hypothesis, log } = get();
        if (!hypothesis.trim() && (!attachmentTexts || attachmentTexts.length === 0)) return;

        set({ isInterpreting: true });
        log('Sending hypothesis to L.U.C.A. for interpretation…', 'info');

        try {
            // Combine hypothesis text with any extracted PDF text
            let fullText = hypothesis.trim();
            if (attachmentTexts && attachmentTexts.length > 0) {
                const attachedContent = attachmentTexts.join('\n\n---\n\n');
                fullText = fullText
                    ? `${fullText}\n\n[ATTACHED DOCUMENTS]:\n${attachedContent}`
                    : `[ATTACHED DOCUMENTS]:\n${attachedContent}`;
            }
            const body: Record<string, unknown> = { text: fullText };
            if (lat !== undefined && lng !== undefined) {
                body.site_context = { lat, lng, city: city ?? '' };
            }

            const res = await fetch(`${API_BASE}/analysis/orchestrate-hypothesis`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });

            if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);

            const rawData = await res.json();
            const data: HypothesisResult = rawData.interpretation;
            const orchestration = rawData.orchestration;

            set({
                hypothesisResult: data,
                orchestrationResult: orchestration,
                detectedLocation: data.detected_location?.name ?? null,
                isInterpreting: false,
            });

            if (data.detected_location?.name) {
                log(`Location detected: ${data.detected_location.name}`, 'info');
            }

            log(`Interpretation done — ${data.tags.length} tags extracted`, 'success');
            log(`Summary: ${data.hypothesis_summary}`, 'info');

            get().addLlmTrace({
                type: 'intent',
                request: body,
                response: rawData
            });

        } catch (err) {
            set({ isInterpreting: false });
            log(`Interpretation failed: ${String(err)}`, 'error');
            get().addLlmTrace({
                type: 'intent',
                request: { text: hypothesis },
                response: null,
                error: String(err)
            });
        }
    },

    // ── Empirical layer
    siteFactorsResult: null,
    empiricalWeights: {},
    isMeasuring: false,
    isFusing: false,
    fuseWeights: async () => {},

    runSiteFactors: async (lat, lng, polygon) => {
        const { log } = get();
        set({ isMeasuring: true });
        log(`Running site factor analysis at ${lat.toFixed(4)}, ${lng.toFixed(4)}…`, 'info');

        try {
            const res = await fetch(`${API_BASE}/analysis/site-factors`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ lat, lng, polygon: polygon ?? null, radius_km: 0.8 }),
            });

            if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);

            const data: SiteFactorsResult = await res.json();

            set({
                siteFactorsResult: data,
                empiricalWeights: data.empirical_weights,
                isMeasuring: false,
            });

            log(
                `Site factors computed — ${Object.keys(data.empirical_weights).length} clusters measured` +
                ` via [${data.data_sources_used.join(', ')}]`,
                'success',
            );


        } catch (err) {
            set({ isMeasuring: false });
            log(`Site factor analysis failed: ${String(err)}`, 'error');
        }
    },



    // ── Node interaction
    selectedNodeId: null,
    selectedNodeLabel: null,
    selectedNodeClusterId: null,
    selectNode: (nodeId) => set({ selectedNodeId: nodeId }),
    setSelectedNode: (nodeId, clusterId, label) => set({
        selectedNodeId: nodeId,
        selectedNodeClusterId: clusterId,
        selectedNodeLabel: label
    }),

    // ── Per-node analysis
    nodeAnalysisResults: {},

    // ── On-demand synthesis (D4)
    nodeSynthesisResults: {},
    isSynthesising: false,

    synthesiseNodeWeight: async (nodeId, factor) => {
        const { log } = get();
        const targetId = nodeId;
        set({ isSynthesising: true });
        try {
            const res = await fetch(`${API_BASE}/analysis/synthesise-weight`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    nodeId: targetId,
                    factor,
                    hypothesis: get().hypothesis,
                    related_weights: get().empiricalWeights,
                }),
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data: { synthetic_weight: number; reasoning: string } = await res.json();
            const result: NodeSynthesisResult = {
                nodeId: targetId,
                factor,
                syntheticWeight: data.synthetic_weight,
                confidence: 'synthetic',
                reasoning: data.reasoning,
                completedAt: Date.now(),
            };
            set((state) => ({
                nodeSynthesisResults: { ...state.nodeSynthesisResults, [targetId]: result },
                isSynthesising: false,
                // Also inject as a provisional empirical weight
                empiricalWeights: { ...state.empiricalWeights, [factor]: data.synthetic_weight },
            }));
            log(`Synthetic weight for “${factor}”: ${(data.synthetic_weight * 100).toFixed(0)}% — ${data.reasoning}`, 'success');
        } catch (err) {
            set({ isSynthesising: false });
            log(`Synthesis failed for “${factor}”: ${String(err)}`, 'error');
        }
    },

    // ── Derived: relevant node IDs for graph highlighting
    getRelevantNodeIds: () => {
        const { hypothesisResult } = get();
        const tagIds = (hypothesisResult?.tags ?? []).map(t => t.cluster_id).filter(Boolean);
        return Array.from(new Set(tagIds));
    },

    runNodeAnalysis: async (nodeId, analysisType, payload) => {
        const { log } = get();
        log(`Running ${analysisType} on node ${nodeId}…`, 'info');

        // Mark as running
        set((state) => ({
            nodeAnalysisResults: {
                ...state.nodeAnalysisResults,
                [`${nodeId}::${analysisType}`]: {
                    nodeId,
                    analysisType,
                    status: 'running',
                    result: null,
                },
            },
        }));

        try {
            // The endpoint is driven by nodeAnalysisCapabilities.ts
            const { endpoint } = payload as { endpoint: string; [k: string]: unknown };
            const body = { ...payload };
            delete (body as Record<string, unknown>).endpoint;

            const res = await fetch(`${API_BASE}${endpoint}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });

            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const result = await res.json();

            set((state) => ({
                nodeAnalysisResults: {
                    ...state.nodeAnalysisResults,
                    [`${nodeId}::${analysisType}`]: {
                        nodeId,
                        analysisType,
                        status: 'done',
                        result,
                        completedAt: Date.now(),
                    },
                },
            }));

            log(`${analysisType} completed for ${nodeId}`, 'success');
        } catch (err) {
            set((state) => ({
                nodeAnalysisResults: {
                    ...state.nodeAnalysisResults,
                    [`${nodeId}::${analysisType}`]: {
                        nodeId,
                        analysisType,
                        status: 'error',
                        result: String(err),
                    },
                },
            }));
            log(`${analysisType} failed for ${nodeId}: ${String(err)}`, 'error');
        }
    },

    // ── Log & Tracing
    runLog: [{ ts: Date.now(), level: 'info', message: 'Urban Analysis Lab ready.' }],
    llmTraces: [],
    log: (message, level = 'info') =>
        set((state) => ({
            runLog: [...state.runLog, { ts: Date.now(), level, message }],
        })),
    addLlmTrace: (trace) => 
        set((state) => ({
            llmTraces: [{ ...trace, id: Math.random().toString(36).slice(2), ts: Date.now() }, ...state.llmTraces].slice(0, 50)
        })),
    clearLog: () => set({ runLog: [], llmTraces: [] }),

    // ── Reset
    resetAll: () =>
        set({
            hypothesis: '',
            hypothesisResult: null,
            orchestrationResult: null,
            siteFactorsResult: null,
            empiricalWeights: {},
            selectedNodeId: null,
            selectedNodeLabel: null,
            selectedNodeClusterId: null,
            nodeAnalysisResults: {},
            runLog: [{ ts: Date.now(), level: 'info', message: 'Urban Analysis Lab reset.' }],
        }),

    // ── Segmentation Settings
    segmentationThresholds: {
        building: 0.35,
        road: 0.40,
        vehicle: 0.50,
        sky: 0.25,
        tree: 0.30
    },
    setSegmentationThreshold: (className, val) =>
        set((state) => ({
            segmentationThresholds: {
                ...state.segmentationThresholds,
                [className]: val
            }
            // Note: Since backend endpoints for changing thresholds are deleted/unused,
            // we keep the local state for potential generic UI display.
        })),
}));
