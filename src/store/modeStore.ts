
import { create } from 'zustand';

export type AppMode = 'SELECT' | 'DRAW' | 'EDIT' | 'SYSTEMS' | 'ANALYZE' | 'PRESENT';

export type DrawToolType = 'WALL' | 'SLAB' | 'DOOR' | 'WINDOW' | 'DIM'
    | 'CUBE' | 'SPHERE' | 'CYLINDER' | 'PYRAMID' | 'CONE' | 'TORUS' | 'PLANE' | null;

interface ModeState {
    mode: AppMode;
    activeTool: DrawToolType;

    // Actions
    setMode: (mode: AppMode) => void;
    setTool: (tool: DrawToolType) => void;

    // Helpers
    isDrawing: () => boolean;
}

export const useModeStore = create<ModeState>((set, get) => ({
    mode: 'SELECT',
    activeTool: null,

    setMode: (mode) => {
        // Reset tool when switching main modes
        set({ mode, activeTool: null });
    },

    setTool: (tool) => {
        if (tool) {
            set({ mode: 'DRAW', activeTool: tool });
        } else {
            set({ activeTool: null });
        }
    },

    isDrawing: () => get().mode === 'DRAW' && get().activeTool !== null
}));
