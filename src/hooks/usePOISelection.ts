/**
 * usePOISelection.ts
 *
 * React hook — thin wrapper over the analysisStore universal POI selection slice.
 * Any workspace module or component can import this to participate in
 * the shared multi-POI selection without touching the store directly.
 *
 * Usage:
 *   const { pois, togglePoi, removePoi, clearPois } = usePOISelection();
 */

import { useAnalysisStore } from '../store/analysisStore';
import type { SelectedPoi } from '../lib/poiSelection';

export interface POISelectionHandle {
  /** Currently selected POIs */
  pois: SelectedPoi[];
  /**
   * Toggle a POI in/out of the selection.
   * – If not present → added.
   * – If already present → removed (deselect on second click).
   */
  togglePoi: (poi: SelectedPoi) => void;
  /** Remove a specific POI by its id */
  removePoi: (id: string) => void;
  /** Clear the entire selection */
  clearPois: () => void;
}

export function usePOISelection(): POISelectionHandle {
  const pois      = useAnalysisStore((s) => s.universalSelectedPois);
  const togglePoi = useAnalysisStore((s) => s.toggleUniversalPoi);
  const removePoi = useAnalysisStore((s) => s.removeUniversalPoi);
  const clearPois = useAnalysisStore((s) => s.clearUniversalPois);
  return { pois, togglePoi, removePoi, clearPois };
}
