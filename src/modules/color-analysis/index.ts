/**
 * src/modules/color-analysis/index.ts
 * Barrel export — ensures a single module identity for Vite ESM resolution.
 * All consumers import from here, not from individual files.
 */
export type { PooledImage } from './types';
export {
    isBatchSegmentingRef,
    BEZIER,
    getSafeDataUrl,
    getSliderConfig,
    calculateZoomForDistance,
} from './types';
export { useStreetColorAnalysisEngine } from './useStreetColorAnalysisEngine';
