/**
 * DATUM — mapStore.ts
 *
 * Manages map viewport state: zoom level, center coordinates, and label language.
 * Extracted from the monolithic analysisStore for focused re-render scoping.
 *
 * Components that only need zoom/center can subscribe to this alone,
 * avoiding re-renders triggered by unrelated analysis data changes.
 *
 * All consumers can migrate to: import { useMapStore } from './mapStore'
 * Legacy: useAnalysisStore still re-exports these fields for backward compat.
 */
import { create } from 'zustand';

// ─── Store Interface ──────────────────────────────────────────────────────────

interface MapStore {
    // Viewport
    mapZoom: number;
    setMapZoom: (zoom: number) => void;
    mapCenter: { lat: number; lng: number } | null;
    setMapCenter: (center: { lat: number; lng: number }) => void;

    // Label language (empty = native, 'en', 'ja', etc.)
    mapLabelLanguage: string;
    setMapLabelLanguage: (lang: string) => void;

    // Translation loading state
    isTranslating: boolean;
    setIsTranslating: (v: boolean) => void;

    // Location search query (distinct from project search)
    locationSearchQuery: string;
    setLocationSearchQuery: (query: string) => void;

    // Map feature visibility toggles
    showPlaceNames: boolean;
    togglePlaceNames: () => void;
    showFootprints: boolean;
    toggleFootprints: () => void;
    showPoliticalDivisions: boolean;
    togglePoliticalDivisions: () => void;
    showIncomeMap: boolean;
    toggleIncomeMap: () => void;
    showEVStations: boolean;
    toggleEVStations: () => void;
}

// ─── Store ───────────────────────────────────────────────────────────────────

export const useMapStore = create<MapStore>((set) => ({
    // Viewport
    mapZoom: 15,
    setMapZoom: (zoom) => set({ mapZoom: zoom }),
    mapCenter: null,
    setMapCenter: (center) => set({ mapCenter: center }),

    // Label language
    mapLabelLanguage: '',
    setMapLabelLanguage: (lang) => set({ mapLabelLanguage: lang }),
    isTranslating: false,
    setIsTranslating: (v) => set({ isTranslating: v }),

    // Location search
    locationSearchQuery: '',
    setLocationSearchQuery: (query) => set({ locationSearchQuery: query }),

    // Feature visibility
    showPlaceNames: false,
    togglePlaceNames: () => set(s => ({ showPlaceNames: !s.showPlaceNames })),
    showFootprints: false,
    toggleFootprints: () => set(s => ({ showFootprints: !s.showFootprints })),
    showPoliticalDivisions: false,
    togglePoliticalDivisions: () => set(s => ({ showPoliticalDivisions: !s.showPoliticalDivisions })),
    showIncomeMap: false,
    toggleIncomeMap: () => set(s => ({ showIncomeMap: !s.showIncomeMap })),
    showEVStations: false,
    toggleEVStations: () => set(s => ({ showEVStations: !s.showEVStations })),
}));
