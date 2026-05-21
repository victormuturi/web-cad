
import { create } from 'zustand';
import type { Vector2 } from '../types/schema';

export type ViewType = 'TOP' | 'PERSPECTIVE' | 'FRONT' | 'RIGHT';

interface ViewState {
    // 2D Canvas State
    pan: Vector2;
    zoom: number; // Pixels per unit

    // Viewport Size (synced with window resize usually)
    width: number;
    height: number;

    // View Management
    activeView: ViewType;
    setActiveView: (view: ViewType) => void;

    // Actions
    setPan: (pan: Vector2 | ((prev: Vector2) => Vector2)) => void;
    setZoom: (zoom: number | ((prev: number) => number)) => void;
    setViewportSize: (width: number, height: number) => void;
}

export const useViewStore = create<ViewState>((set) => ({
    pan: [0, 0],
    zoom: 20,
    width: typeof window !== 'undefined' ? window.innerWidth : 800,
    height: typeof window !== 'undefined' ? window.innerHeight : 600,
    activeView: 'TOP', // Default to 2D Plan

    setActiveView: (view) => set({ activeView: view }),

    setPan: (panOrFn) => set((state) => ({
        pan: typeof panOrFn === 'function' ? panOrFn(state.pan) : panOrFn
    })),
    setZoom: (zoomOrFn) => set((state) => ({
        zoom: typeof zoomOrFn === 'function' ? zoomOrFn(state.zoom) : zoomOrFn
    })),
    setViewportSize: (width, height) => set({ width, height })
}));
