/**
 * src/modules/color-analysis/types.ts
 * WebCAD — Color Analysis Module: Shared Types & Constants
 * Split from StreetColorAnalysis.tsx (Phase 5 decomposition)
 */

// ── Core image type ───────────────────────────────────────────────────────────
export interface PooledImage {
    image_b64: string;
    lat: number;
    lng: number;
    side: 'L' | 'R' | string;
    poi_name?: string;
    masked_b64?: string;
    cached_features?: any;
}

// ── Shared batch-segmentation mutex ──────────────────────────────────────────
// Declared at module scope so both SegmentationCard (on-demand) and the engine
// (batch) share the exact same reference without prop-drilling.
export const isBatchSegmentingRef = { current: false };

// ── Animation constants ───────────────────────────────────────────────────────
export const BEZIER = [0.23, 1, 0.32, 1] as const;

// ── Utility helpers ───────────────────────────────────────────────────────────
export const getSafeDataUrl = (b64: string | undefined | null): string | null => {
    if (!b64) return null;
    if (b64.startsWith('data:') || b64.startsWith('http')) return b64;
    return `data:image/jpeg;base64,${b64}`;
};

export function getSliderConfig(zoom: number): { min: number; max: number; step: number; label: string } {
    if (zoom >= 18) return { min: 20, max: 500, step: 10, label: 'BLOCK' };
    if (zoom >= 16) return { min: 50, max: 1000, step: 25, label: 'STREET' };
    if (zoom >= 14) return { min: 100, max: 2500, step: 50, label: 'DISTRICT' };
    if (zoom >= 12) return { min: 200, max: 5000, step: 100, label: 'NEIGHBOURHOOD' };
    return { min: 500, max: 10000, step: 250, label: 'CITY' };
}

export const calculateZoomForDistance = (m: number): number => {
    if (m <= 75) return 19.5;
    if (m <= 250) return 18.2;
    if (m <= 750) return 16.5;
    if (m <= 2000) return 15.2;
    return 13.5;
};
