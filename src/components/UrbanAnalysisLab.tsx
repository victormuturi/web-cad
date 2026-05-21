import React, { useCallback, useState, useRef, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useUrbanAnalysisStore } from '../store/urbanAnalysisStore';
import { useAnalysisStore } from '../store/analysisStore';
import { ModelMapPreview } from './lab/ModelMapPreview';
import POIAnalytics from './lab/POIAnalytics';
import { Eye, Loader, Play, PlusCircle, Trash2, X, ArrowLeft, Download, Search, Maximize2, Minimize2, ChevronDown, Upload, Map as MapIcon, ShoppingCart, FlaskConical, ShoppingBag, FileText, Square, FolderOpen, Lightbulb, Plus, Sun, Moon, Terminal, Box, Layers, MapPin, Package, GitFork, Bookmark, ArrowRight, Coffee, BarChart2 } from 'lucide-react';
import { useUIStore } from '../store/uiStore';
import { useProjectStore } from '../store/projectStore';
import { DragDropZone } from './DragDropZone';
import { geocodeBestMatch } from '../utils/geocoding';

// ─── Theme ────────────────────────────────────────────────────────────────────
const THEME = {
    bg: '#000000',
    panel: 'rgba(10,10,10,0.95)',
    panelBorder: 'rgba(255,255,255,0.09)',
    accent: '#FFFFFF',
    red: '#FF453A',
    textPrimary: '#FFFFFF',
    textSecondary: 'rgba(255,255,255,0.65)',
    textMuted: 'rgba(255,255,255,0.35)',
    fontMono: "'IBM Plex Mono', 'SF Mono', monospace",
    fontSans: "'Inter', -apple-system, sans-serif",
};

const animations = `
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@100;200;300;400;500&family=IBM+Plex+Mono:wght@300;400&display=swap');

@keyframes fadeUp {
    from { opacity: 0; transform: translateY(6px); }
    to   { opacity: 1; transform: translateY(0); }
}
@keyframes spin {
    from { transform: rotate(0deg); }
    to   { transform: rotate(360deg); }
}
@keyframes slowSpin {
    from { transform: rotate(0deg); }
    to   { transform: rotate(360deg); }
}
@keyframes globe-rotate {
    from { transform: rotate(0deg); }
    to   { transform: rotate(360deg); }
}
@keyframes luca-slide-down {
    from { opacity: 0; transform: translateY(-20px); }
    to { opacity: 1; transform: translateY(0); }
}
@keyframes slideIn {
    from { opacity: 0; transform: translateX(8px); }
    to   { opacity: 1; transform: translateX(0); }
}
@keyframes phasePulse {
    0%, 100% { opacity: 0.4; }
    50% { opacity: 1; }
}
@keyframes interpretFade {
    from { opacity: 0; }
    to   { opacity: 1; }
}

@keyframes pulse {
    0% { transform: scale(1); opacity: 1; }
    100% { transform: scale(3.5); opacity: 0; }
}
@keyframes dot-grow {
    0% { transform: scale(0.8); }
    50% { transform: scale(1.1); }
    100% { transform: scale(0.8); }
}
@keyframes shimmer {
    0% { transform: translateX(-150%); }
    100% { transform: translateX(150%); }
}
@keyframes fadeIn {
    0% { opacity: 0; transform: translateY(5px); }
    100% { opacity: 1; transform: translateY(0); }
}
@keyframes spin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
}

.luca-scroll::-webkit-scrollbar { width: 2px; height: 2px; }
.luca-scroll::-webkit-scrollbar-track { background: transparent; }
.luca-scroll::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.15); }

.luca-pill-controls::-webkit-scrollbar { display: none; }
.luca-pill-controls { -ms-overflow-style: none; scrollbar-width: none; }

.pulsating-dot {
    width: 12px;
    height: 12px;
    background: #fff;
    border-radius: 50%;
    position: relative;
    box-shadow: 0 0 15px rgba(255,255,255,0.8);
    animation: dot-grow 2s infinite ease-in-out;
}
.pulsating-dot::after {
    content: '';
    position: absolute;
    inset: -2px;
    border-radius: 50%;
    border: 2px solid #fff;
    animation: pulse 2s infinite ease-out;
}

/* Premium Slider Styling */
.premium-slider {
    -webkit-appearance: none;
    width: 100%;
    height: 4px;
    background: rgba(255, 255, 255, 0.1);
    border-radius: 2px;
    outline: none;
    transition: all 0.2s;
}
.premium-slider::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 14px;
    height: 14px;
    background: #fff;
    border-radius: 50%;
    cursor: pointer;
    box-shadow: 0 0 10px rgba(255,255,255,0.4);
    transition: all 0.2s;
}
.premium-slider::-webkit-slider-thumb:hover {
    transform: scale(1.2);
    box-shadow: 0 0 15px rgba(255,255,255,0.6);
}
.premium-slider:active::-webkit-slider-thumb {
    transform: scale(0.9);
}
`;

// ─── Graph height when expanded ───────────────────────────────────────────────
const GRAPH_PANEL_W = 400;
const GRAPH_PANEL_H = 400;
const LEFT_COL_X = 12;

interface Props {
    onClose: () => void;
    lat?: number;
    lng?: number;
    city?: string;
    isPanelMode?: boolean;
}

// ─── Main Component ───────────────────────────────────────────────────────────
export const UrbanAnalysisLab: React.FC<Props> = ({ onClose, lat, lng, city: initialCity }) => {
    const { projectId } = useParams();
    const navigate = useNavigate();
    const loadProject = useProjectStore(s => s.loadProject);
    const bookmarks = useProjectStore(s => s.bookmarks);
    const store = useUrbanAnalysisStore();
    const setMapCenter = useAnalysisStore(s => s.setMapCenter);
    const mapCenter = useAnalysisStore(s => s.mapCenter);
    const toggleDrawingSite = useAnalysisStore(s => s.toggleDrawingSite);
    const isDrawingSite = useAnalysisStore(s => s.isDrawingSite);
    const currentSitePoints = useAnalysisStore(s => s.currentSitePoints);
    const theme = useAnalysisStore(s => s.theme);
    const setTheme = useAnalysisStore(s => s.setTheme);
    const sites = useAnalysisStore(s => s.sites);
    const showPOIs = useAnalysisStore(s => s.showPOIs);
    const setShowPOIs = useAnalysisStore(s => s.setShowPOIs);
    const finishDrawingSite = useAnalysisStore(s => s.finishDrawingSite);
    const projectTitle = useProjectStore(s => s.projectTitle);
    const setProjectTitle = useProjectStore(s => s.setProjectTitle);
    const activeFolderId = useProjectStore(s => s.activeFolderId);
    const setActiveFolderId = useProjectStore(s => s.setActiveFolderId);
    const addFolder = useProjectStore(s => s.addFolder);
    const updateFolder = useProjectStore(s => s.updateFolder);
    const folders = useProjectStore(s => s.folders);
    const [city, setCity] = useState(initialCity || '');
    const [activeModule, setActiveModule] = useState<string | null>('poi_analytics');
    const [labScreen, setLabScreen] = useState<'home' | 'workspace'>('workspace');
    const [mapCursor, setMapCursor] = useState<string>('default');

    const [userCoords, setUserCoords] = useState<{ lat?: number; lng?: number }>({});
    const searchTimeoutRef = useRef<any>(null);

    // Fetch user geolocation on mount
    useEffect(() => {
        if (typeof window !== 'undefined' && navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
                (position) => {
                    setUserCoords({
                        lat: position.coords.latitude,
                        lng: position.coords.longitude
                    });
                },
                (error) => {
                    console.warn('[UrbanAnalysisLab] Geolocation failed:', error);
                },
                { enableHighAccuracy: false, timeout: 5000, maximumAge: 600000 }
            );
        }
        return () => {
            if (searchTimeoutRef.current) {
                clearTimeout(searchTimeoutRef.current);
            }
        };
    }, []);

    const resolvedLat = lat ?? userCoords.lat;
    const resolvedLng = lng ?? userCoords.lng;

    const debouncedFetchLiveMatch = useCallback((value: string, latitude?: number, longitude?: number) => {
        if (searchTimeoutRef.current) {
            clearTimeout(searchTimeoutRef.current);
        }
        searchTimeoutRef.current = setTimeout(() => {
            store.fetchLiveMatch(value, latitude, longitude);
        }, 250); // 250ms debounce
    }, [store]);


    const [isEditingTitle, setIsEditingTitle] = React.useState(false);
    const [titleDraft, setTitleDraft] = React.useState(projectTitle);
    const titleInputRef = useRef<HTMLInputElement>(null);

    // Auto-save session logic: Create a project folder when a module is activated
    useEffect(() => {
        if (activeModule) {
            const currentFolder = folders.find(f => f.id === activeFolderId);

            if (!activeFolderId || projectTitle === 'UNTITLED') {
                const autoSave = async () => {
                    const sessionName = city ? `${city} Lab Session` : `Lab Session ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
                    const folder = await addFolder(sessionName, 1, [activeModule], 'urban-lab');
                    if (folder) {
                        setProjectTitle(folder.name);
                        setActiveFolderId(folder.id);
                    }
                };
                autoSave();
            } else if (currentFolder) {
                const toolIds = currentFolder.tool_ids || [];
                if (!toolIds.includes(activeModule)) {
                    updateFolder(activeFolderId, { tool_ids: [...toolIds, activeModule] });
                }
            }
        }
    }, [activeModule, activeFolderId, projectTitle, folders, city, addFolder, updateFolder, setActiveFolderId, setProjectTitle]);

    const mapRef = useRef<any>(null);

    const selectedSiteId = useAnalysisStore(s => s.selectedSiteId);

    // UI state
    const [activeCenterView, setActiveCenterView] = useState<'map'>('map');

    // ─── SESSION INITIALIZATION (PROJECT-AWARE) ──────────────────────────────
    useEffect(() => {
        const init = async () => {
            console.log('[UrbanAnalysisLab] Initializing session...');

            // 1. Reset local UI states
            setActiveModule(null);
            setLabScreen('home');
            setShowAddMenu(false);
            setShowHypothesisCard(false);

            // 2. Reset global stores to clear previous session artifacts
            useUrbanAnalysisStore.getState().resetAll();
            useAnalysisStore.getState().resetAll();

            // 3. Restore persisted sites from backend DB so drawn boundaries survive refresh
            await useAnalysisStore.getState().fetchSites();

            // 4. Load project if ID is present in URL
            if (projectId) {
                const numericId = parseInt(projectId, 10);
                if (!isNaN(numericId)) {
                    console.log(`[UrbanAnalysisLab] Loading project ${numericId}...`);
                    await loadProject(numericId);

                    // Check if project has saved modules to auto-activate
                    const folder = useProjectStore.getState().folders.find(f => f.id === numericId);
                    if (folder?.tool_ids && folder.tool_ids.length > 0) {
                        setActiveModule(folder.tool_ids[0]);
                        setLabScreen('workspace');
                    }
                }
            }
        };

        init();
    }, [projectId, loadProject]);
    // Hypothesis card visibility — gated behind INTENT click
    const [showHypothesisCard, setShowHypothesisCard] = useState(false);
    // Add dropdown
    const [showAddMenu, setShowAddMenu] = useState(false);
    const addMenuRef = useRef<HTMLDivElement>(null);
    // Close add menu on outside click
    useEffect(() => {
        if (!showAddMenu) return;
        const handler = (e: MouseEvent) => {
            if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) setShowAddMenu(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [showAddMenu]);


    // Currently selected tag (filters the graph to that stimulus)
    const [selectedTag, setSelectedTag] = useState<string | null>(null);
    // Keyword to highlight matching nodes in the causal graph
    const [graphHighlightKeyword, setGraphHighlightKeyword] = useState<string | null>(null);
    // Active causal chain tab
    const [activeChainIdx, setActiveChainIdx] = useState<number | null>(null);

    // Focus history stack: back pops one step instead of resetting
    const [focusHistory, setFocusHistory] = useState<string[]>([]);
    const focusNodeId = focusHistory[focusHistory.length - 1] ?? null;
    const popFocusNode = () => setFocusHistory(h => h.slice(0, -1));

    const handleFocusNodeChange = useCallback((id: string | null) => {
        setFocusHistory(h => id ? [...h, id] : []);
    }, []);
    const [mapBearing, setMapBearing] = useState(0);

    // ── Panel Minimization State ──
    const [minimizedPanels, setMinimizedPanels] = useState<string[]>([]);
    const togglePanel = (id: string) => setMinimizedPanels(prev =>
        prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]
    );
    const isMinimized = (id: string) => minimizedPanels.includes(id);

    // ── Shared Minimization Toggle Button ──
    const MinimizeBtn: React.FC<{ id: string, light?: boolean }> = ({ id, light }) => (
        <button
            onClick={() => togglePanel(id)}
            style={{
                background: 'none', border: 'none', color: light ? 'rgba(255,255,255,0.4)' : THEME.textMuted,
                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                padding: 4, transition: 'color 0.15s'
            }}
            onMouseEnter={e => e.currentTarget.style.color = '#fff'}
            onMouseLeave={e => e.currentTarget.style.color = light ? 'rgba(255,255,255,0.4)' : THEME.textMuted}
        >
            {isMinimized(id) ? <Maximize2 size={12} /> : <Minimize2 size={12} />}
        </button>
    );

    // ── Element Selection ──
    const [selectedElement, setSelectedElement] = useState<{ type: string; name: string; properties?: any; coords?: { lat: number; lng: number } } | null>(null);

    // GSV Specific Point Selection logic moved to store
    // Local selection of elements still handled here

    useEffect(() => {
        const handler = (e: Event) => {
            const ev = e as CustomEvent<{ type: string; name: string; properties?: any; coords?: { lat: number; lng: number } } | null>;
            const detail = ev.detail;
            setSelectedElement(detail);

            if (detail?.type === 'building') {
                // Auto-focus the graph on urban features (PUBLIC SPACE) when a building is selected
                setSelectedTag('PUBLIC SPACE');
                setGraphHighlightKeyword('building');
            } else if (!detail) {
                // Clear graph filter when deselecting
                setGraphHighlightKeyword(null);
            }
        };
        window.addEventListener('luca:element-selected', handler);
        return () => {
            window.removeEventListener('luca:element-selected', handler);
        };
    }, []);

    // ── Mobile / Responsive ──
    const [windowWidth, setWindowWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1200);
    useEffect(() => {
        const handleResize = () => setWindowWidth(window.innerWidth);
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const isMobile = windowWidth < 768;
    const [isZenMode] = useState(false);

    const panelW = isMobile ? Math.min(windowWidth - 32, 500) : GRAPH_PANEL_W;
    const leftX = isMobile ? 16 : LEFT_COL_X;

    // Local state for detected location name, prioritizing geocoding fallback
    // Lookup panel
    const [showLookup, setShowLookup] = useState(false);
    // Marketplace modal
    const [showMarketplace, setShowMarketplace] = useState(false);

    // Context for retail module launches


    // Listen for module execution from Store
    useEffect(() => {
        const handleRun = ((e: CustomEvent) => {
            console.log(`[UrbanAnalysisLab] Received luca:run-module:`, e.detail);
            if (e.detail?.id === 'poi_analytics') {
                console.log('[UrbanAnalysisLab] Activating POI Analytics...');
                setActiveModule('poi_analytics');
            }
        }) as EventListener;
        window.addEventListener('luca:run-module', handleRun);
        return () => {
            window.removeEventListener('luca:run-module', handleRun);
        };
    }, [setActiveModule]);

    // Listen for Generative UI trigger from bottom bar
    useEffect(() => {
        const handleGenerateUI = (e: CustomEvent) => {
            if (e.detail?.prompt) {
                useAnalysisStore.getState().requestGenerativeUI(e.detail.prompt);
            }
        };
        window.addEventListener('luca:generate-ui', handleGenerateUI as EventListener);
        return () => {
            window.removeEventListener('luca:generate-ui', handleGenerateUI as EventListener);
        };
    }, []);

    // Hypothesis card minimization — auto-minimize to tab row when result arrives
    const [hypothesisMinimized, setHypothesisMinimized] = useState(false);
    const [hypothesisLabel, setHypothesisLabel] = useState('HYPOTHESIS');



    // ── Watch store for interpreting completion ───────────────────────────────
    const handleUpload = async (data: any) => {
        if (data.entities) {
            useUIStore.getState().logCommand('Imported entries. Ready for analysis.');
        }
    };



    // Auto-minimize hypothesis card when result arrives
    useEffect(() => {
        if (store.hypothesisResult) {
            const locName = store.hypothesisResult.detected_location?.name;
            const summary = store.hypothesisResult.hypothesis_summary;
            const label = locName || (summary ? summary.slice(0, 28) + (summary.length > 28 ? '…' : '') : 'HYPOTHESIS');
            setHypothesisLabel(label.toUpperCase());
            const timer = setTimeout(() => setHypothesisMinimized(true), 600);
            return () => clearTimeout(timer);
        }
    }, [store.hypothesisResult]);

    // Orchestrator Effect: adjust active viewport & auto-launch modules
    useEffect(() => {
        if (store.orchestrationResult) {
            const modules = store.orchestrationResult.active_modules;

            // Viewport adjustments
            if (modules.includes('geographic_ai_visualization')) {
                setActiveCenterView('map');
            }

            // Specific Module Auto-launch
            if (modules.includes('street_facade_analysis')) {
                setActiveModule('street_facade_analysis');
                store.log('Auto-launched Street Color Analysis based on intent.', 'success');
            } else if (modules.includes('informal-logistics-detector')) {
                setActiveModule('informal-logistics-detector');
                store.log('Auto-launched Logistics Analysis based on intent.', 'success');
            }
        }
    }, [store.orchestrationResult, setActiveModule]);

    const postHypothesisProcess = useCallback(async (res: any, currentLat?: number, currentLng?: number) => {
        if (!res) return;

        // 2. Always geocode detected location to get place_type + bbox for zoom control.
        //    Even when the backend provides coordinates, we geocode the name to get
        //    the Mapbox place_type which drives the correct zoom level.
        if (res.detected_location?.name) {
            const loc = res.detected_location;
            // ── Sync location name to the search bar ──────────────────────────
            setCity(loc.name);
            try {
                const feature = await geocodeBestMatch(loc.name, {
                    proximity: (currentLat !== undefined && currentLng !== undefined)
                        ? [currentLng, currentLat]
                        : undefined,
                    types: 'country,region,district,place,locality,neighborhood,poi,address',
                    fuzzyMatch: true,
                });
                if (feature) {
                    const [lng2, lat2] = feature.center;
                    // Only overwrite coords if backend didn't supply them
                    if (!loc.lat || !loc.lng) {
                        (loc as any).lat = lat2;
                        (loc as any).lng = lng2;
                    }
                    (loc as any).bbox = feature.bbox ?? null;
                    (loc as any).place_type = feature.place_type?.[0] ?? null;

                    setMapCenter({ lat: loc.lat ?? lat2, lng: loc.lng ?? lng2 });

                } else if (loc.lat && loc.lng) {
                    setMapCenter({ lat: loc.lat, lng: loc.lng });

                }
            } catch (err) {
                console.error('[UrbanLab] Geocoding failed:', err);
                if (loc.lat && loc.lng) setMapCenter({ lat: loc.lat, lng: loc.lng });

            }
        } else {
            // If LLM returned no detected_location but we navigated to one, or city explicitly passed
            if (currentLat && currentLng) {
                setMapCenter({ lat: currentLat, lng: currentLng });
            }
        }
    }, [setMapCenter]);

    // ── Listen for navigation events (from LucaLookup or other DATUM components) ──
    useEffect(() => {
        const handler = async (e: Event) => {
            const ev = e as CustomEvent<{
                center: { lat: number; lng: number };
                city?: string;
                name?: string;
                sitePoints?: { lat: number; lng: number }[];
                siteName?: string;
                text?: string;
            }>;
            if (!ev.detail) return;
            const { center, city: city2, name, siteName, text } = ev.detail;

            const detectedName = name || siteName || city2;
            if (city2) setCity(city2);
            else if (detectedName) setCity(detectedName);


            await store.submitHypothesis(center.lat, center.lng, city2 || siteName, text ? [text] : undefined);

            const res = useUrbanAnalysisStore.getState().hypothesisResult;
            await postHypothesisProcess(res, center.lat, center.lng);
        };
        window.addEventListener('luca:navigate', handler);
        window.addEventListener('site-location-change', handler);
        return () => {
            window.removeEventListener('luca:navigate', handler);
            window.removeEventListener('site-location-change', handler);
        };
    }, [store, postHypothesisProcess]);

    const handleSubmitHypothesis = useCallback(async (attachmentTexts?: string[]) => {
        setHypothesisMinimized(false); // re-open while processing
        await store.submitHypothesis(resolvedLat, resolvedLng, city, attachmentTexts);
        const res = useUrbanAnalysisStore.getState().hypothesisResult;
        await postHypothesisProcess(res, resolvedLat, resolvedLng);
    }, [store, resolvedLat, resolvedLng, city, postHypothesisProcess]);

    const handleNodeSelected = useCallback(
        (nodeId: string, clusterId: string, label: string) => store.setSelectedNode(nodeId, clusterId, label),
        [store],
    );

    const handleModelAttached = useCallback((file: any) => {
        console.info('[UrbanLab] Model attached via input:', file.name);
        // Dispatch to map dropzone logic
        window.dispatchEvent(new CustomEvent('webcad:model-attached', { detail: { file: file.file || file } }));
        // Switch to map view to show placement prompt
        setActiveCenterView('map');
    }, []);


    const NAV_H = 44;        // icon-only row height
    const SUBNAV_H = NAV_H + 48 + 12; // where sub-panels start (below search row)
    const isGraphEnabled = false;

    // ─── HOME SCREEN ──────────────────────────────────────────────
    if (labScreen === 'home') {
        const MODULE_CARDS = [
            {
                id: 'poi_analytics',
                icon: <MapPin size={22} strokeWidth={1.5} />,
                title: 'POI Analytics',
                desc: 'Analyze Points of Interest distribution and concentration across the urban environment to understand clustering and accessibility.',
                tag: 'Spatial Analysis',
                color: '#a855f7',
                activate: () => {
                    setLabScreen('workspace');
                    setActiveModule('poi_analytics');
                },
            }
        ];

        return (
            <div style={{
                position: 'fixed', inset: 0, zIndex: 2000,
                background: '#000',
                fontFamily: THEME.fontSans,
                color: THEME.textPrimary,
                display: 'flex', flexDirection: 'column',
            }}>
                <style>{animations}</style>

                {/* Top bar */}
                <div style={{
                    padding: '14px 24px',
                    borderBottom: '1px solid rgba(255,255,255,0.08)',
                    display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0,
                    background: 'rgba(10,10,10,0.97)',
                }}>
                    <FlaskConical size={16} color="rgba(255,255,255,0.6)" />
                    <span style={{ fontSize: 13, fontWeight: 600, letterSpacing: '0.08em', color: '#fff' }}>URBAN LAB</span>
                    <div style={{ flex: 1 }} />
                    <button onClick={() => projectId ? navigate('/') : onClose()} style={{
                        background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.09)',
                        color: 'rgba(255,255,255,0.5)', cursor: 'pointer', width: 30, height: 30,
                        borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center',
                        transition: 'all 0.15s',
                    }}
                        onMouseEnter={e => { e.currentTarget.style.color = '#fff'; e.currentTarget.style.background = 'rgba(255,255,255,0.12)'; }}
                        onMouseLeave={e => { e.currentTarget.style.color = 'rgba(255,255,255,0.5)'; e.currentTarget.style.background = 'rgba(255,255,255,0.06)'; }}
                    ><X size={14} /></button>
                </div>

                {/* Hero */}
                <div style={{
                    flex: 1, display: 'flex', flexDirection: 'column',
                    alignItems: 'center', justifyContent: 'center',
                    padding: '0 24px 60px',
                }}>
                    <div style={{
                        marginBottom: 10, fontSize: 11, letterSpacing: '0.2em',
                        color: 'rgba(255,255,255,0.3)', fontFamily: THEME.fontMono
                    }}>SELECT AN ANALYSIS MODULE</div>
                    <div style={{ fontSize: 28, fontWeight: 200, color: '#fff', marginBottom: 4, textAlign: 'center' }}>What would you like to study?</div>
                    <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.4)', marginBottom: 48, textAlign: 'center', maxWidth: 420, lineHeight: 1.6 }}>
                        Each module is a self-contained analysis pipeline. Select one to begin.
                    </div>

                    <div style={{
                        display: 'grid',
                        gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit, minmax(300px, 1fr))',
                        gap: 16, width: '100%', maxWidth: 780,
                    }}>
                        {MODULE_CARDS.map(card => (
                            <button
                                key={card.id}
                                onClick={() => card.activate()}
                                style={{
                                    background: 'rgba(255,255,255,0.03)',
                                    border: `1px solid rgba(255,255,255,0.1)`,
                                    borderRadius: 16, padding: isMobile ? '20px' : '24px 24px 20px',
                                    cursor: 'pointer', textAlign: 'left',
                                    transition: 'all 0.2s', color: '#fff',
                                    display: 'flex', flexDirection: 'column', gap: 12,
                                }}
                                onMouseEnter={e => {
                                    e.currentTarget.style.background = 'rgba(255,255,255,0.06)';
                                    e.currentTarget.style.borderColor = `${card.color}50`;
                                    e.currentTarget.style.transform = 'translateY(-2px)';
                                    e.currentTarget.style.boxShadow = `0 12px 40px rgba(0,0,0,0.4), 0 0 0 1px ${card.color}20`;
                                }}
                                onMouseLeave={e => {
                                    e.currentTarget.style.background = 'rgba(255,255,255,0.03)';
                                    e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)';
                                    e.currentTarget.style.transform = 'none';
                                    e.currentTarget.style.boxShadow = 'none';
                                }}
                            >
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                    <div style={{ color: card.color }}>{card.icon}</div>
                                    <div style={{
                                        fontSize: 9, fontWeight: 800, color: 'rgba(255,255,255,0.3)',
                                        letterSpacing: '0.1em', fontFamily: THEME.fontMono
                                    }}>READY TO LOAD</div>
                                </div>
                                <div>
                                    <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 6 }}>{card.title}</div>
                                    <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', lineHeight: 1.65 }}>{card.desc}</div>
                                </div>
                                <div style={{
                                    marginTop: 4, display: 'inline-flex', alignItems: 'center',
                                    padding: '3px 10px', background: `${card.color}15`,
                                    border: `1px solid ${card.color}30`, borderRadius: 20,
                                    fontSize: 10, color: card.color, fontFamily: THEME.fontMono,
                                    letterSpacing: '0.06em', width: 'fit-content',
                                }}>{card.tag}</div>
                            </button>
                        ))}

                        {/* Marketplace Promo Card removed as per request to keep it workspace-specific */}
                    </div>
                </div>
            </div>
        );
    }



    // ─── EXISTING WORKSPACE (street facade / causal graph analysis) ────────
    return (
        <>
            <div style={{
                position: 'fixed', inset: 0, zIndex: 2000,
                background: '#000',
                fontFamily: THEME.fontSans,
                color: THEME.textPrimary,
                overflow: 'hidden'
            }}>
                <style>{animations}</style>

                {/* ── BACKGROUND: MAP ── */}
                <div style={{ position: 'absolute', inset: 0, zIndex: 1 }}>
                    <ModelMapPreview
                        lat={mapCenter?.lat ?? resolvedLat}
                        lng={mapCenter?.lng ?? resolvedLng}
                        hypothesisMinimized={hypothesisMinimized}
                        mapRef={mapRef}
                        mapCursor={store.isMeasuring || isDrawingSite ? 'crosshair' : mapCursor}
                        onCursorChange={setMapCursor}
                        onViewStateChange={(vs) => setMapBearing(vs.bearing)}
                        selectedElement={selectedElement}
                        activeModule={activeModule}
                    />
                    <DragDropZone onUpload={handleUpload} />
                </div>

                {/* ── LAYER: FLOATING UI ── */}

                {/* ── LAYER: FLOATING UI ── */}
                <div style={{ position: 'absolute', inset: 0, zIndex: 10, pointerEvents: 'none' }}>

                    {/* Row 1: Branding (left) + Project Title (center) */}
                    {!isZenMode && (
                        <div style={{
                            height: NAV_H,
                            display: 'grid',
                            gridTemplateColumns: '1fr auto 1fr',
                            alignItems: 'center',
                            padding: '0 28px',
                            pointerEvents: 'none',
                            marginTop: 12,
                        }}>
                            {/* Left: Lab icon */}
                            <button
                                onClick={() => projectId ? navigate('/') : onClose()}
                                style={{
                                    display: 'flex', alignItems: 'center', gap: 10,
                                    background: 'none', border: 'none',
                                    color: '#fff', cursor: 'pointer', pointerEvents: 'auto',
                                    padding: '4px 8px', borderRadius: 8,
                                    transition: 'all 0.2s', width: 'fit-content',
                                }}
                                onMouseEnter={e => (e.currentTarget.style.background = 'rgba(255,255,255,0.06)')}
                                onMouseLeave={e => (e.currentTarget.style.background = 'none')}
                            >
                                <FlaskConical size={18} strokeWidth={2} />
                            </button>

                            {/* Center: Editable Project Title */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, pointerEvents: 'auto' }}>
                                {isEditingTitle ? (
                                    <input
                                        ref={titleInputRef}
                                        value={titleDraft}
                                        onChange={e => setTitleDraft(e.target.value)}
                                        onBlur={() => {
                                            setProjectTitle(titleDraft);
                                            setTitleDraft(titleDraft.trim() || 'UNTITLED');
                                            setIsEditingTitle(false);
                                        }}
                                        onKeyDown={e => {
                                            if (e.key === 'Enter') { titleInputRef.current?.blur(); }
                                            if (e.key === 'Escape') { setTitleDraft(projectTitle); setIsEditingTitle(false); }
                                        }}
                                        autoFocus
                                        style={{
                                            background: 'transparent',
                                            border: 'none',
                                            borderBottom: '1px solid rgba(255,255,255,0.3)',
                                            color: '#fff',
                                            outline: 'none',
                                            fontSize: 11,
                                            fontFamily: THEME.fontMono,
                                            fontWeight: 500,
                                            letterSpacing: '0.12em',
                                            textAlign: 'center',
                                            minWidth: 100,
                                            maxWidth: 260,
                                            padding: '2px 4px',
                                        }}
                                    />
                                ) : (
                                    <button
                                        onClick={() => { setIsEditingTitle(true); setTitleDraft(projectTitle); }}
                                        title="Click to rename project"
                                        style={{
                                            background: 'none',
                                            color: projectTitle === 'UNTITLED' ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.85)',
                                            cursor: 'text',
                                            fontSize: 12,
                                            fontFamily: THEME.fontMono,
                                            fontWeight: 600,
                                            letterSpacing: '0.15em',
                                            padding: '4px 10px', borderRadius: 4,
                                            transition: 'all 0.15s',
                                            border: projectTitle === 'UNTITLED' ? '1px dashed rgba(255,255,255,0.15)' : '1px solid transparent'
                                        }}
                                        onMouseEnter={e => { e.currentTarget.style.color = '#fff'; e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.2)'; }}
                                        onMouseLeave={e => { e.currentTarget.style.color = projectTitle === 'UNTITLED' ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.85)'; e.currentTarget.style.background = 'none'; e.currentTarget.style.borderColor = projectTitle === 'UNTITLED' ? 'rgba(255,255,255,0.15)' : 'transparent'; }}
                                    >
                                        {projectTitle.toUpperCase()}
                                    </button>
                                )}
                            </div>

                            {/* Right: spacer to balance grid */}
                            <div />
                        </div>
                    )}

                    <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, pointerEvents: 'none', zIndex: 1200 }}>

                        {activeModule === 'poi_analytics' && (
                            <div style={{ pointerEvents: 'none', position: 'relative' }}>
                                <POIAnalytics
                                    onClose={() => setActiveModule(null)}
                                />
                            </div>
                        )}

                        {/* Site Edge Pill — fixed top-center, shows when a boundary edge is tapped */}

                        {/* Unified Module Pill will be rendered here via a common hook/state if needed, 
                        but for now, we'll let modules use the UnifiedModulePill component internally 
                        to ensure they can pass their specific controls. */}
                    </div>


                    {/* ── ROW 2: [+] [Search Bar] [Expand: Site | File | Store | Intent] */}
                    <div style={{
                        position: 'absolute', top: NAV_H + 12, left: 0, right: 0,
                        height: 48,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        zIndex: 1100, pointerEvents: 'none',
                        transition: 'all 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
                        opacity: (isMobile && showLookup) ? 0 : 1,
                        transform: (isMobile && showLookup) ? 'translateY(-20px)' : 'none',
                    }}>
                        <div
                            ref={addMenuRef}
                            style={{
                                position: 'relative',
                                display: 'flex', alignItems: 'center',
                                pointerEvents: 'none',
                            }}>
                            {/* ── LEFT: Add (+) Button ─────────── */}
                            <div
                                style={{
                                    position: 'absolute',
                                    right: isMobile ? 'auto' : '100%',
                                    left: isMobile ? -44 : 'auto',
                                    marginRight: isMobile ? 0 : 12,
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 6,
                                    pointerEvents: 'auto',
                                }}
                            >
                                <button
                                    onClick={(e) => { e.stopPropagation(); setShowAddMenu(v => !v); }}
                                    title={showAddMenu ? 'Close' : 'Add'}
                                    style={{
                                        background: showAddMenu ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.06)',
                                        border: '1px solid rgba(255,255,255,0.12)',
                                        cursor: 'pointer', color: '#fff',
                                        width: 34, height: 34, borderRadius: '50%',
                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                        transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                                        flexShrink: 0,
                                    }}
                                    onMouseEnter={e => (e.currentTarget.style.background = 'rgba(255,255,255,0.12)')}
                                    onMouseLeave={e => { if (!showAddMenu) e.currentTarget.style.background = 'rgba(255,255,255,0.06)'; }}
                                >
                                    <Plus size={15} strokeWidth={2} style={{ transform: showAddMenu ? 'rotate(45deg)' : 'none', transition: 'transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1)' }} />
                                </button>



                            </div>

                            {/* ── CENTER: Search Pill + Expandable Menu Buttons ─────────────────────────── */}
                            <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 6, pointerEvents: 'auto' }}>
                                {(() => {
                                    const { isInterpreting, isMeasuring, isFusing } = useUrbanAnalysisStore.getState();
                                    const busy = isInterpreting || isMeasuring || isFusing;
                                    return busy && (
                                        <Loader size={11} style={{ animation: 'spin 2s linear infinite', color: 'rgba(255,255,255,0.3)', flexShrink: 0 }} />
                                    );
                                })()}

                                <div
                                    onClick={() => setShowLookup(true)}
                                    style={{
                                        background: showLookup ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.06)',
                                        border: '1px solid rgba(255,255,255,0.12)',
                                        borderRadius: 20, height: 34,
                                        minWidth: isMobile ? 160 : 300,
                                        maxWidth: 400,
                                        display: 'flex', alignItems: 'center', gap: 10,
                                        padding: '0 16px', cursor: 'text',
                                        color: '#fff', fontSize: 13,
                                        fontFamily: "'Inter', system-ui, sans-serif",
                                        fontWeight: 400, letterSpacing: '0.01em',
                                        transition: 'background 0.15s, border-color 0.15s',
                                    }}
                                    onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.09)'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.2)'; }}
                                    onMouseLeave={e => { if (!showLookup) { e.currentTarget.style.background = 'rgba(255,255,255,0.06)'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.12)'; } }}
                                >
                                    <Search size={13} strokeWidth={1.5} style={{ flexShrink: 0, color: 'rgba(255,255,255,0.35)' }} />
                                    <input
                                        style={{ background: 'transparent', border: 'none', color: '#fff', outline: 'none', width: '100%', fontSize: 13 }}
                                        placeholder="Search places, POIs, modules…"
                                        onClick={(e) => { e.stopPropagation(); setShowLookup(true); }}
                                        onChange={(e) => { 
                                            setCity(e.target.value); 
                                            setShowLookup(true); 
                                            debouncedFetchLiveMatch(e.target.value, resolvedLat, resolvedLng);
                                        }}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                                e.preventDefault();
                                                setShowLookup(false);
                                            }
                                            if (e.key === 'Escape') {
                                                setShowLookup(false);
                                            }
                                        }}
                                        onBlur={() => {
                                            // Only close if focus moved outside the lookup panel
                                            // Use a small delay to allow click events inside the panel to fire first
                                            setTimeout(() => {
                                                const active = document.activeElement;
                                                const panel = document.querySelector('[data-lookup-panel]');
                                                if (!panel || !panel.contains(active)) {
                                                    setShowLookup(false);
                                                }
                                            }, 150);
                                        }}
                                        value={city}
                                    />
                                    {showLookup && store.liveMatches && store.liveMatches.length > 0 && (
                                        <div 
                                            data-lookup-panel="true"
                                            style={{
                                                position: 'absolute',
                                                top: '100%',
                                                left: 0,
                                                right: 0,
                                                marginTop: 8,
                                                background: 'rgba(15,15,18,0.95)',
                                                border: '1px solid rgba(255,255,255,0.12)',
                                                borderRadius: 12,
                                                padding: '6px 0',
                                                boxShadow: '0 10px 40px rgba(0,0,0,0.5)',
                                                backdropFilter: 'blur(20px)',
                                                zIndex: 2000,
                                            }}
                                        >
                                            {store.liveMatches.map((match, i) => (
                                                <div
                                                    key={i}
                                                    onClick={() => {
                                                        setCity(match);
                                                        setShowLookup(false);
                                                        if (searchTimeoutRef.current) {
                                                            clearTimeout(searchTimeoutRef.current);
                                                        }
                                                        store.fetchLiveMatch('', resolvedLat, resolvedLng);
                                                    }}
                                                    style={{
                                                        padding: '10px 16px',
                                                        color: 'rgba(255,255,255,0.85)',
                                                        fontSize: 13,
                                                        cursor: 'pointer',
                                                        transition: 'background 0.1s',
                                                    }}
                                                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.06)'}
                                                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                                >
                                                    <MapPin size={12} style={{ display: 'inline-block', marginRight: 8, color: 'rgba(255,255,255,0.4)' }} />
                                                    {match}
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                {/* ── RIGHT: Add Menu Actions ─────────── */}
                                <div style={{
                                    position: 'absolute',
                                    left: isMobile ? '50%' : '100%',
                                    top: isMobile ? 54 : 'auto',
                                    transform: isMobile ? 'translateX(-50%)' : 'none',
                                    marginLeft: isMobile ? 0 : 12,
                                    display: 'flex',
                                    alignItems: 'center',
                                    pointerEvents: 'auto',
                                }}>
                                    <AnimatePresence mode="popLayout">
                                        {showAddMenu && (
                                            <motion.div
                                                key="add-menu-actions"
                                                initial={{ opacity: 0, y: isMobile ? -10 : 0, x: isMobile ? 0 : -10 }}
                                                animate={{ opacity: 1, y: 0, x: 0 }}
                                                exit={{ opacity: 0, y: isMobile ? -10 : 0, x: isMobile ? 0 : -10 }}
                                                style={{ 
                                                    display: 'flex', 
                                                    alignItems: 'center', 
                                                    gap: 6, 
                                                    pointerEvents: 'auto',
                                                    flexDirection: 'row',
                                                }}
                                            >
                                                {[
                                                    { icon: <BarChart2 size={13} strokeWidth={1.5} />, label: 'POI Analytics', onClick: () => { setActiveModule('poi_analytics'); setShowAddMenu(false); } },
                                                ].map((btn, i) => (
                                                    <button
                                                        key={i}
                                                        onClick={(e) => { e.stopPropagation(); btn.onClick(); }}
                                                        title={btn.label}
                                                        style={{
                                                            background: 'rgba(14,14,16,0.95)',
                                                            backdropFilter: 'blur(20px)',
                                                            WebkitBackdropFilter: 'blur(20px)',
                                                            border: '1px solid rgba(255,255,255,0.15)',
                                                            borderRadius: 100,
                                                            padding: isMobile ? '8px 16px' : '6px 13px',
                                                            display: 'flex', alignItems: 'center', gap: 7,
                                                            cursor: 'pointer', color: '#fff',
                                                            fontSize: isMobile ? 12 : 11, fontWeight: 700,
                                                            fontFamily: THEME.fontSans,
                                                            letterSpacing: '0.05em',
                                                            whiteSpace: 'nowrap',
                                                            transition: 'all 0.18s cubic-bezier(0.4, 0, 0.2, 1)',
                                                            boxShadow: '0 4px 15px rgba(0,0,0,0.4)',
                                                        }}
                                                    >
                                                        {btn.icon}
                                                        {btn.label}
                                                    </button>
                                                ))}
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* ── SUB-PANELS — appear directly below the search row ────────── */}

                    {/* Drawing-site status pill — appears below sub-row when active */}
                    {isDrawingSite && (
                        <div style={{
                            position: 'absolute', top: SUBNAV_H + 32, left: '50%',
                            transform: 'translateX(-50%)',
                            display: 'flex', alignItems: 'center', gap: 10,
                            background: 'rgba(8,8,10,0.94)',
                            border: '1px solid rgba(10,132,255,0.35)',
                            backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)',
                            borderRadius: 20, padding: '6px 14px 6px 18px',
                            fontSize: 13, fontFamily: "'Inter', system-ui, sans-serif",
                            color: 'rgba(255,255,255,0.75)',
                            zIndex: 205, pointerEvents: 'auto',
                            animation: 'luca-slide-down 0.18s cubic-bezier(0.4,0,0.2,1)',
                            boxShadow: '0 4px 20px rgba(0,0,0,0.45)',
                        }}>
                            <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#0A84FF', boxShadow: '0 0 8px rgba(10,132,255,0.8)', animation: 'poiPulse 1.8s ease-out infinite' }} />
                            <span style={{ fontWeight: 500 }}>Drawing site…</span>
                            <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)', minWidth: 35 }}>{currentSitePoints.length} pts</span>
                            
                            {currentSitePoints.length >= 2 && (
                                <button 
                                    onClick={(e) => { e.stopPropagation(); finishDrawingSite(); }}
                                    style={{
                                        background: '#0A84FF', border: 'none', borderRadius: 12,
                                        color: '#fff', fontSize: 11, fontWeight: 600,
                                        padding: '4px 10px', cursor: 'pointer',
                                        marginLeft: 6, transition: 'all 0.15s'
                                    }}
                                    onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.05)'}
                                    onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
                                >
                                    FINISH
                                </button>
                            )}

                            <button onClick={() => { toggleDrawingSite('urban-lab'); }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.4)', display: 'flex', alignItems: 'center', padding: 4, marginLeft: 4, transition: 'color 0.15s' }}
                                onMouseEnter={e => e.currentTarget.style.color = '#fff'}
                                onMouseLeave={e => e.currentTarget.style.color = 'rgba(255,255,255,0.4)'}><X size={14} /></button>
                        </div>
                    )}

                    {/* ── BOTTOM-RIGHT CONTROLS ── */}
                    {!isZenMode && (
                        <div style={{
                            position: 'absolute', bottom: isMobile ? 54 : 24, right: 12,
                            display: 'flex', flexDirection: 'column', gap: 10,
                            alignItems: 'flex-end', pointerEvents: 'auto', zIndex: 110,
                        }}>
                        </div>
                    )}
                </div>
            </div>
        </>
    );
};

export default UrbanAnalysisLab;

/**
 * ── Unified Module Pill ──────────────────────────────────────────────────────
 * A standardized header for all analysis modules (Porosity, Street Color, etc.)
 */
export const UnifiedModulePill: React.FC<{
    moduleName: string;
    siteName?: string;
    isRunning: boolean;
    isEstimating?: boolean;
    onRun: () => void;
    onClose: () => void;
    onDelete?: () => void | any;
    extraActions?: React.ReactNode;
    /** Cache mode toggle — shown as CACHE switch in the pill header */
    isCacheEnabled?: boolean;
    setIsCacheEnabled?: (v: boolean) => void;
    children?: React.ReactNode;
}> = ({ moduleName, siteName, isRunning, isEstimating, onRun, onClose, onDelete, extraActions, isCacheEnabled, setIsCacheEnabled, children }) => {
    const [isMobilePill, setIsMobilePill] = React.useState(() => typeof window !== 'undefined' && window.innerWidth < 768);
    React.useEffect(() => {
        const onResize = () => setIsMobilePill(window.innerWidth < 768);
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);
    return (
        <div style={{
            position: 'absolute',
            top: isMobilePill ? 90 : 136,
            left: isMobilePill ? 12 : 0,
            right: isMobilePill ? 12 : 0,
            transition: 'transform 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
            zIndex: 201,
            fontFamily: "'Lexend', 'Inter', sans-serif",
            pointerEvents: 'none',
            display: 'flex',
            justifyContent: isMobilePill ? 'stretch' : 'center',
            alignItems: 'center',
            gap: 12
        }}>
            <style>{`
                @keyframes stopRotate { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
                @keyframes stopRotateCCW { from { transform: rotate(0deg); } to { transform: rotate(-360deg); } }
                
                .stop-button-pulse::after {
                    content: '';
                    position: absolute;
                    inset: -4px;
                    border: 1.5px solid #fff;
                    border-radius: 50%;
                    animation: stopRotate 2s linear infinite;
                    border-left-color: transparent;
                    border-bottom-color: transparent;
                }

                .stop-button-pulse::before {
                    content: '';
                    position: absolute;
                    inset: -7px;
                    border: 1px solid rgba(255,255,255,0.3);
                    border-radius: 50%;
                    animation: stopRotateCCW 3s linear infinite;
                    border-right-color: transparent;
                    border-top-color: transparent;
                }
            `}</style>

            <div style={{ position: 'relative', pointerEvents: 'auto', flex: isMobilePill ? 1 : undefined }}>
                {/* Play/Stop — floats left of pill on desktop; rendered inline on mobile */}
                {!isMobilePill && (
                    <button
                        onClick={onRun}
                        className={(isRunning || isEstimating) ? "stop-button-pulse" : ""}
                        style={{
                            position: 'absolute',
                            right: '100%',
                            marginRight: 10,
                            top: 8,
                            background: isRunning ? '#000' : '#fff',
                            color: isRunning ? '#fff' : '#000',
                            border: 'none',
                            borderRadius: '50%', width: 32, height: 32,
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            cursor: 'pointer', flexShrink: 0,
                            boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
                            transition: 'all 0.3s cubic-bezier(0.2, 0, 0, 1)',
                        }}
                    >
                        {(isRunning || isEstimating) ? (
                            <div style={{ width: 10, height: 10, background: isEstimating ? '#00e5ff' : '#fff', borderRadius: 1 }} />
                        ) : (
                            <Play size={14} fill="#000" style={{ marginLeft: 2 }} />
                        )}
                    </button>
                )}

                <div style={{
                    width: isMobilePill ? '100%' : 500,
                    minWidth: isMobilePill ? 0 : 500,
                    maxWidth: isMobilePill ? 'none' : 500,
                    background: 'rgba(8, 10, 20, 0.82)',
                    backdropFilter: 'blur(48px)',
                    WebkitBackdropFilter: 'blur(48px)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: 12,
                    boxShadow: '0 24px 64px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.06)',
                    overflow: 'hidden',
                }}>
                    {/* ── Header: 3-column grid — Left | Center (tabs) | Right ── */}
                    <div style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr auto 1fr',
                        alignItems: 'center',
                        height: isMobilePill ? 52 : 50,
                        padding: '0 8px',
                        borderBottom: '1px solid rgba(255,255,255,0.06)',
                        gap: 4,
                    }}>
                        {/* LEFT: mobile-play + module label + site name + [Delete] [Cache] */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0, overflow: 'hidden' }}>
                            {isMobilePill && (
                                <button onClick={onRun} className={(isRunning || isEstimating) ? 'stop-button-pulse' : ''}
                                    style={{
                                        background: isRunning ? '#000' : '#fff', color: isRunning ? '#fff' : '#000',
                                        border: 'none', borderRadius: '50%', width: 30, height: 30, flexShrink: 0, position: 'relative',
                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                        cursor: 'pointer', boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
                                        transition: 'all 0.3s cubic-bezier(0.2, 0, 0, 1)',
                                    }}>
                                    {(isRunning || isEstimating)
                                        ? <div style={{ width: 9, height: 9, background: isEstimating ? '#00e5ff' : '#fff', borderRadius: 1 }} />
                                        : <Play size={12} fill="#000" style={{ marginLeft: 1 }} />}
                                </button>
                            )}
                            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: '0 1 auto', overflow: 'hidden' }}>
                                <span style={{ fontSize: 8, fontWeight: 700, color: 'rgba(255,255,255,0.35)', letterSpacing: '0.08em', lineHeight: 1.1 }}>
                                    {moduleName.toUpperCase()}
                                </span>
                                <span style={{ fontSize: 12, fontWeight: 600, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', lineHeight: 1.3 }}>
                                    {siteName || 'Untitled Site'}
                                </span>
                            </div>
                            <div style={{ width: 1, height: 16, background: 'rgba(255,255,255,0.08)', flexShrink: 0 }} />
                            {onDelete && siteName && !isMobilePill && (
                                <button
                                    onClick={(e) => { e.stopPropagation(); if (confirm(`Delete "${siteName}"? This cannot be undone.`)) onDelete(); }}
                                    title="Delete site"
                                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(255,69,58,0.35)', padding: '4px 4px', borderRadius: 6, display: 'flex', alignItems: 'center', transition: 'color 0.15s', flexShrink: 0 }}
                                    onMouseEnter={e => e.currentTarget.style.color = '#FF453A'}
                                    onMouseLeave={e => e.currentTarget.style.color = 'rgba(255,69,58,0.35)'}
                                >
                                    <Trash2 size={11} />
                                </button>
                            )}
                        </div>

                        {/* CENTER: tabs — always centered via grid 'auto' column */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
                            {extraActions}

                            {setIsCacheEnabled && (
                                <button
                                    onClick={() => setIsCacheEnabled(!isCacheEnabled)}
                                    title={isCacheEnabled ? 'GSV Cache: ON' : 'GSV Cache: OFF'}
                                    style={{
                                        background: isCacheEnabled ? 'rgba(16,185,129,0.12)' : 'none',
                                        border: `1px solid ${isCacheEnabled ? 'rgba(16,185,129,0.4)' : 'rgba(255,255,255,0.07)'}`,
                                        cursor: 'pointer', color: isCacheEnabled ? '#10b981' : 'rgba(255,255,255,0.22)',
                                        padding: '3px 4px', borderRadius: 6, display: 'flex', alignItems: 'center', transition: 'all 0.2s', flexShrink: 0,
                                    }}
                                    onMouseEnter={e => { e.currentTarget.style.color = isCacheEnabled ? '#34d399' : 'rgba(255,255,255,0.6)'; }}
                                    onMouseLeave={e => { e.currentTarget.style.color = isCacheEnabled ? '#10b981' : 'rgba(255,255,255,0.22)'; }}
                                >
                                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                        <ellipse cx="12" cy="5" rx="9" ry="3"/>
                                        <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/>
                                        <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>
                                    </svg>
                                </button>
                            )}
                        </div>

                        {/* RIGHT: close button flush right */}
                        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
                            <button onClick={onClose}
                                style={{ background: 'rgba(255,255,255,0.05)', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.45)', padding: 7, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                <X size={12} />
                            </button>
                        </div>
                    </div>

                    {/* Module-Specific Controls Row — scrollable on mobile */}
                    {children && (
                        <div className="luca-pill-controls" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 14px', height: 46, borderTop: '1px solid rgba(255,255,255,0.06)', overflowX: isMobilePill ? 'auto' : 'visible', WebkitOverflowScrolling: 'touch' as any, flexWrap: 'nowrap' }}>
                            {children}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};


