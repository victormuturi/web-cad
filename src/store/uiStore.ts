
import { create } from 'zustand';

export type PanelId = 'layers' | 'scenes' | 'properties' | 'polygons' | 'command_bar' | 'draw' | 'wind_analysis' | 'zoning' | 'program' | 'building_design' | 'location' | 'sustainability' | 'metrics' | 'views' | 'tools' | 'silhouette_panel' | 'layers_panel' | 'analysis_panel' | 'clipping_controller' | 'pinterest' | 'location_info' | 'morphology_panel' | 'typology_panel' | 'luca';

export interface PanelState {
    id: PanelId;
    x: number;
    y: number;
    width: number;
    height: number;
    open: boolean;
    zIndex: number;
}

export type MainMode = 'EDIT' | 'ANALYZE' | 'SYSTEMS' | 'DESIGN';

interface UIState {
    mainMode: MainMode;
    setMainMode: (mode: MainMode) => void;

    // Unified Panel State
    panels: Record<PanelId, PanelState>;

    // Actions
    togglePanel: (id: PanelId) => void;
    updatePanel: (id: PanelId, updates: Partial<PanelState>) => void;
    batchUpdatePanels: (updates: Partial<Record<PanelId, Partial<PanelState>>>) => void;
    bringToFront: (id: PanelId) => void;

    // Active Tabs
    activeLeftTab: 'LAYERS' | 'SCENE';
    activeRightTab: 'PROPERTIES' | 'SETTINGS';

    // Command Line
    commandHistory: string[];
    currentCommandInput: string;

    setLeftTab: (tab: 'LAYERS' | 'SCENE') => void;
    setRightTab: (tab: 'PROPERTIES' | 'SETTINGS') => void;
    logCommand: (cmd: string) => void;
    setCommandInput: (input: string) => void;


    // Status
    statusText: string;
    setStatus: (status: string) => void;

    // Layout & Display
    recalculateLayout: () => void;
    hoveredPoiCategory: string | null;
    setHoveredPoiCategory: (cat: string | null) => void;
    showBaseMap: boolean;
    toggleBaseMap: () => void;

    // View Mode
    viewMode: '2D' | '3D';
    setViewMode: (mode: '2D' | '3D') => void;

    // Flow Analysis Hover & Selection
    hoveredFlowAngle: number | null;
    selectedFlowAngle: number | null;
    setHoveredFlowAngle: (angle: number | null) => void;
    setSelectedFlowAngle: (angle: number | null) => void;

    // POI Selection (Program)
    selectedPoiCategory: string | null;
    setSelectedPoiCategory: (cat: string | null) => void;
    togglePoiCategory: (cat: string | null) => void;

    // Navigation
    handlePanelBack: (currentPanelId: PanelId) => void;

    // Building Design Tab State
    activeBuildingDesignTab: 'analysis' | 'strategy' | 'design';
    setActiveBuildingDesignTab: (tab: 'analysis' | 'strategy' | 'design') => void;

    // Dashboard States
    isMapMaximized: boolean;
    toggleMapMaximized: () => void;

    // Notifications
    notification: { message: string; type: 'info' | 'success' | 'error' } | null;
    addNotification: (notification: { message: string; type: 'info' | 'success' | 'error' }) => void;
    clearNotification: () => void;
}

const DEFAULT_PANELS: Record<PanelId, PanelState> = {
    // Edit Panels
    polygons: { id: 'polygons', open: true, x: 20, y: 60, width: 140, height: 40, zIndex: 10 },
    layers: { id: 'layers', open: true, x: 20, y: 420, width: 260, height: 400, zIndex: 10 },
    scenes: { id: 'scenes', open: true, x: window.innerWidth - 320, y: window.innerHeight - 80, width: 300, height: 40, zIndex: 10 },
    properties: { id: 'properties', open: true, x: window.innerWidth - 320, y: 80, width: 300, height: 400, zIndex: 10 },
    command_bar: { id: 'command_bar', open: true, x: 20, y: window.innerHeight - 80, width: 600, height: 40, zIndex: 10 },

    // Analyze Panels
    draw: { id: 'draw', open: true, x: 20, y: 356, width: 300, height: window.innerHeight - 356 - 48, zIndex: 10 },

    // Left side stack
    location: { id: 'location', open: false, x: 70, y: 4, width: 300, height: 100, zIndex: 10 },

    // Right side stack
    zoning: { id: 'zoning', open: false, x: 340, y: 400, width: 300, height: 300, zIndex: 10 },
    program: { id: 'program', open: false, x: 650, y: 400, width: 340, height: 300, zIndex: 10 },

    // Right Side Analyze Panels
    wind_analysis: { id: 'wind_analysis', open: false, x: window.innerWidth - 360, y: 80, width: 340, height: 300, zIndex: 10 },
    building_design: { id: 'building_design', open: false, x: window.innerWidth - 360, y: 380, width: 920, height: 480, zIndex: 10 },
    sustainability: { id: 'sustainability', open: false, x: window.innerWidth - 360, y: 0, width: 340, height: window.innerHeight - 32, zIndex: 10 },
    metrics: { id: 'metrics', open: false, x: 340, y: 80, width: 400, height: 300, zIndex: 10 },
    luca: { id: 'luca', open: false, x: window.innerWidth - 420, y: 80, width: 420, height: window.innerHeight - 120, zIndex: 10 },

    // Phase 2
    views: { id: 'views', open: false, x: 20, y: 80, width: 250, height: 300, zIndex: 6 },
    tools: { id: 'tools', open: true, x: 20, y: 20, width: 400, height: 48, zIndex: 11 },

    silhouette_panel: { id: 'silhouette_panel', open: true, x: 20, y: 150, width: 240, height: 200, zIndex: 12 },
    layers_panel: { id: 'layers_panel', open: true, x: window.innerWidth - 270, y: 320, width: 240, height: 400, zIndex: 12 },

    // Missing but required by type?
    analysis_panel: { id: 'analysis_panel', open: false, x: 100, y: 100, width: 300, height: 400, zIndex: 10 },
    clipping_controller: { id: 'clipping_controller', open: false, x: 100, y: 500, width: 300, height: 100, zIndex: 10 },
    pinterest: { id: 'pinterest', open: false, x: window.innerWidth - 380, y: 80, width: 360, height: 500, zIndex: 20 },
    location_info: { id: 'location_info', open: true, x: 20, y: 80, width: 300, height: 48, zIndex: 10 },
    morphology_panel: { id: 'morphology_panel', open: false, x: window.innerWidth - 380, y: 150, width: 340, height: 400, zIndex: 20 },
    typology_panel: { id: 'typology_panel', open: false, x: (window.innerWidth / 2) - 300, y: window.innerHeight - 100, width: 600, height: 62, zIndex: 20 },
};

export const useUIStore = create<UIState>((set, get) => ({
    mainMode: 'DESIGN',
    setMainMode: (mode) => {
        set({ mainMode: mode });
        get().recalculateLayout();
    },

    panels: DEFAULT_PANELS,

    activeLeftTab: 'LAYERS',
    activeRightTab: 'PROPERTIES',

    commandHistory: ['Welcome to Web CAD. Type a command to start.'],
    currentCommandInput: '',

    togglePanel: (id) => {
        set((state) => {
            const newOpen = !state.panels[id].open;
            const newPanels = {
                ...state.panels,
                [id]: { ...state.panels[id], open: newOpen }
            };

            // LUCA specific interactions
            if (id === 'luca' && newOpen) {
                if (newPanels.draw.open) {
                    newPanels.draw.open = false; // replaces site boundary
                }
            }

            return { panels: newPanels };
        });
        get().recalculateLayout();
    },

    updatePanel: (id, updates) => set((state) => ({
        panels: {
            ...state.panels,
            [id]: { ...state.panels[id], ...updates }
        }
    })),

    batchUpdatePanels: (updates) => set((state) => {
        const newPanels = { ...state.panels };
        Object.entries(updates).forEach(([id, panelUpdates]) => {
            if (newPanels[id as PanelId]) {
                newPanels[id as PanelId] = { ...newPanels[id as PanelId], ...panelUpdates };
            }
        });
        return { panels: newPanels };
    }),

    bringToFront: (id) => set((state) => {
        const maxZ = Math.max(...Object.values(state.panels).map(p => p.zIndex));
        return {
            panels: {
                ...state.panels,
                [id]: { ...state.panels[id], zIndex: maxZ + 1 }
            }
        };
    }),

    setLeftTab: (tab) => set({ activeLeftTab: tab }),
    setRightTab: (tab) => set({ activeRightTab: tab }),

    logCommand: (cmd) => set((state) => ({
        commandHistory: [...state.commandHistory, cmd],
        currentCommandInput: ''
    })),
    setCommandInput: (input) => set({ currentCommandInput: input }),

    statusText: 'Ready',
    setStatus: (status) => set({ statusText: status }),

    recalculateLayout: () => set((state) => {
        const { panels } = state;
        const newPanels = { ...panels };
        const windowWidth = window.innerWidth;
        const windowHeight = window.innerHeight;

        // Constants for layout
        const HEADER_OFFSET = 80;
        const FOOTER_OFFSET = 32;
        const LEFT_PANEL_WIDTH = 300;
        const AVAILABLE_HEIGHT = windowHeight - HEADER_OFFSET - FOOTER_OFFSET - 32; // Extra padding
        // --- RIGHT & CENTER LAYOUT (Sustainability & Building Design) ---
        const sustainabilityOpen = panels.sustainability.open;



        // REMOVED building_design layout enforcement to prevent resetting user resizing.
        // Initial position is handled by the component's useEffect.

        if (sustainabilityOpen) {
            const sustWidth = 340;
            newPanels.sustainability = {
                ...panels.sustainability,
                x: windowWidth - sustWidth - 20,
                y: HEADER_OFFSET,
                width: sustWidth,
                height: AVAILABLE_HEIGHT + 16
            };
        }

        if (panels.luca.open) {
            if (panels.building_design.open) {
                newPanels.luca = {
                    ...panels.luca,
                    x: panels.building_design.x + panels.building_design.width + 12,
                    y: panels.building_design.y,
                    width: Math.min(420, windowWidth - (panels.building_design.x + panels.building_design.width + 16)),
                    height: panels.building_design.height
                };
            } else {
                let lucaY = HEADER_OFFSET;
                if (panels.location.open) lucaY = 80 + 100 + 8;
                if (panels.location_info.open) lucaY = (panels.location.open ? (80 + 100 + 8) : 80) + 32 + 8;
                lucaY += 8;
                const bottomReserved = FOOTER_OFFSET + 16;
                const lucaHeight = windowHeight - lucaY - bottomReserved;
                newPanels.luca = {
                    ...panels.luca,
                    x: 32,
                    y: lucaY,
                    width: 420,
                    height: Math.max(200, lucaHeight)
                };
            }
        }

        // --- LEFT SIDE LAYOUT (Analyze Mode: Draw, LocationInfo, Location) ---
        const PANEL_GAP = 12;

        // 1. Draw Panel at Top (Overlaps exit button area slightly)
        if (panels.draw.open) {
            const drawY = 8; // Near the top
            // Calculate available height until the Lat/Long row
            // We want Site Boundaries to be large
            const infoRowHeight = 50;
            const locationInputHeight = 50;
            const totalReservedBottom = infoRowHeight + locationInputHeight + PANEL_GAP * 2 + FOOTER_OFFSET + 20;

            newPanels.draw = {
                ...panels.draw,
                x: 20,
                y: drawY,
                width: LEFT_PANEL_WIDTH,
                height: Math.max(300, windowHeight - drawY - totalReservedBottom)
            };
        }

        // 2. Location & Location Info Panels (Moved above Building Design)
        // Building Design Panel is typically at bottom-left: x=32, y=windowHeight - 650 - 32
        // 2. Location & Location Info Panels (Moved back to Top Left)
        if (panels.location.open) {
            newPanels.location = {
                ...panels.location,
                x: 70,
                y: 4,
                width: 300,
                height: 100
            };
        }

        if (panels.location_info.open) {
            const dateY = panels.location.open ? (80 + 100 + 8) : 80;
            newPanels.location_info = {
                ...panels.location_info,
                x: 32,
                y: dateY,
                width: 300,
                height: 32 // Compact
            };
        }

        // 3. Draw Panel (Site Boundaries) - Fills space BELOW Location Panels
        if (panels.draw.open) {
            let drawY = HEADER_OFFSET;

            // Push down if top panels are open
            if (panels.location.open) {
                drawY = 80 + 100 + 8; // Start after Location Panel
            }
            if (panels.location_info.open) {
                drawY = (panels.location.open ? (80 + 100 + 8) : 80) + 32 + 8;
            }

            // Add initial padding if panels are present, or just top margin
            drawY += 8;

            // Fill down to status bar
            const bottomReserved = FOOTER_OFFSET + 16;
            const drawHeight = windowHeight - drawY - bottomReserved;

            newPanels.draw = {
                ...panels.draw,
                x: 32,
                y: drawY,
                width: 300,
                height: Math.max(200, drawHeight)
            };
        }

        return { panels: newPanels };
    }),

    viewMode: '2D',
    setViewMode: (mode) => set({ viewMode: mode }),

    hoveredPoiCategory: null,
    setHoveredPoiCategory: (cat) => set({ hoveredPoiCategory: cat }),

    showBaseMap: true,
    toggleBaseMap: () => set((state) => ({ showBaseMap: !state.showBaseMap })),

    hoveredFlowAngle: null,
    setHoveredFlowAngle: (angle) => set({ hoveredFlowAngle: angle }),

    selectedFlowAngle: null,
    setSelectedFlowAngle: (angle) => set({ selectedFlowAngle: angle }),

    selectedPoiCategory: null,
    setSelectedPoiCategory: (cat) => set({ selectedPoiCategory: cat }),
    togglePoiCategory: (cat) => set((state) => ({
        selectedPoiCategory: state.selectedPoiCategory === cat ? null : cat
    })),

    handlePanelBack: (currentPanelId) => set((state) => {
        // Define the hierarchy/flow for the top-left analysis panels
        // location -> location_info -> draw -> zoning -> building_design
        // Note: zoning and building_design might be floating elsewhere, but if they are in the flow:

        // Simple stack logic for now based on the requested "Back" functionality
        const flow: PanelId[] = ['location', 'location_info', 'draw', 'zoning', 'building_design'];

        const currentIndex = flow.indexOf(currentPanelId);
        if (currentIndex <= 0) return {}; // Can't go back from start or unknown panel

        const prevPanelId = flow[currentIndex - 1];

        // logic: Close current, Open previous
        const newPanels = { ...state.panels };

        // Close current
        if (newPanels[currentPanelId]) {
            newPanels[currentPanelId] = { ...newPanels[currentPanelId], open: false };
        }

        // Open previous
        if (newPanels[prevPanelId]) {
            newPanels[prevPanelId] = { ...newPanels[prevPanelId], open: true };
        }

        // Return updated state
        return { panels: newPanels };
    }),

    activeBuildingDesignTab: 'analysis',
    setActiveBuildingDesignTab: (tab) => set({ activeBuildingDesignTab: tab }),

    isMapMaximized: false,
    toggleMapMaximized: () => set((state) => ({ isMapMaximized: !state.isMapMaximized })),

    notification: null,
    addNotification: (notification) => {
        set({ notification });
        // Auto-clear after 3 seconds
        setTimeout(() => {
            set((state) => {
                if (state.notification === notification) {
                    return { notification: null };
                }
                return {};
            });
        }, 3000);
    },
    clearNotification: () => set({ notification: null })
}));
