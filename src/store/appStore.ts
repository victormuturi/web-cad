import { create } from 'zustand';
import * as turf from '@turf/turf';

// --- Types ---

export interface Trace {
  elementType: string;
  coords: [number, number]; // [lng, lat]
  osmId: string;
  timestamp: number;
}

export interface SelectedElement {
  type: string;
  geometry: any;
  semanticTags: string[];
}

export interface SiteContext {
  bbox: [number, number, number, number] | null; // [minX, minY, maxX, maxY]
  baseline: {
    floodRisk: number;
    heatIsland: number;
    solarIntensity: number;
    terrain: any;
  };
  traces: Trace[];
  selectedElements: SelectedElement[];
  goalWeights: Record<string, number>;
}

export interface AppStore {
  // Slices
  siteContext: SiteContext;
  uiState: {
    activeGoalWord: string | null;
    graphSubgraph: any | null;
  };
  sessionLog: Trace[];

  // Actions
  setBaseline: (baseline: Partial<SiteContext['baseline']>) => void;
  addTrace: (trace: Omit<Trace, 'timestamp'>) => void;
  setSelectedElements: (elements: SelectedElement[]) => void;
  setActiveGoalWord: (word: string | null) => void;
  resetContext: () => void;
}

// --- Initial State ---

const INITIAL_SITE_CONTEXT: SiteContext = {
  bbox: null,
  baseline: {
    floodRisk: 0,
    heatIsland: 0,
    solarIntensity: 0,
    terrain: null,
  },
  traces: [],
  selectedElements: [],
  goalWeights: {},
};

// --- Semantic Mapper Helper ---
// Map element_type to goal insights (placeholders - would be refined with PDF taxonomy)
const ELEMENT_GOAL_MAP: Record<string, Array<{ goalId: string; weight: number }>> = {
  'building': [
    { goalId: 'Building Placement', weight: 0.8 },
    { goalId: 'Density Placement', weight: 0.6 }
  ],
  'highway': [
    { goalId: 'Safety & Calming', weight: 0.9 },
    { goalId: 'Mobility', weight: 0.7 }
  ],
  'primary': [
     { goalId: 'Mobility', weight: 0.9 },
     { goalId: 'Safety & Calming', weight: 0.7 }
  ],
  'residential': [
      { goalId: 'Safety & Calming', weight: 0.8 },
      { goalId: 'Public Space Design', weight: 0.5 }
  ],
  'park': [
    { goalId: 'Public Space Design', weight: 1.0 },
    { goalId: 'Ecology', weight: 0.8 }
  ],
  'commercial': [
      { goalId: 'Ground Floor Programs', weight: 0.9 },
      { goalId: 'Economy', weight: 0.7 }
  ]
};

export const useAppStore = create<AppStore>((set) => ({
  siteContext: INITIAL_SITE_CONTEXT,
  uiState: {
    activeGoalWord: null,
    graphSubgraph: null,
  },
  sessionLog: [],

  setBaseline: (baseline) => set((state) => ({
    siteContext: {
      ...state.siteContext,
      baseline: { ...state.siteContext.baseline, ...baseline }
    }
  })),

  addTrace: (traceInput) => {
    const timestamp = Date.now();
    const trace = { ...traceInput, timestamp };
    
    set((state) => {
      const newTraces = [...state.siteContext.traces, trace];
      
      // Semantic Mapper Logic
      const newGoalWeights = { ...state.siteContext.goalWeights };
      const impacts = ELEMENT_GOAL_MAP[trace.elementType] || [];
      impacts.forEach(({ goalId, weight }) => {
        newGoalWeights[goalId] = Math.min(1.0, (newGoalWeights[goalId] || 0) + weight * 0.1);
      });

      return {
        siteContext: {
          ...state.siteContext,
          traces: newTraces,
          goalWeights: newGoalWeights,
        },
        sessionLog: [...state.sessionLog, trace]
      };
    });
  },

  setSelectedElements: (elements) => set((state) => ({
    siteContext: { ...state.siteContext, selectedElements: elements }
  })),

  setActiveGoalWord: (word) => set((state) => ({
    uiState: { ...state.uiState, activeGoalWord: word }
  })),

  resetContext: () => set({
    siteContext: INITIAL_SITE_CONTEXT,
    sessionLog: [],
    uiState: { activeGoalWord: null, graphSubgraph: null }
  }),
}));
