/**
 * poiSelection.ts
 *
 * Universal POI selection utilities shared across all workspace modules.
 * Any module can import these helpers to get consistent:
 *   – Multi-POI state (via usePOISelection hook / analysisStore)
 *   – Adjacent road highlight geometry (single OR multi-POI)
 *   – Intersection-exclusion Mapbox filter expression
 *   – Native POI symbol suppression filter
 *
 * Usage:
 *   import { makePoiCirclesGeom, ROAD_LINK_EXCLUSION_FILTER } from '../lib/poiSelection';
 *   import { usePOISelection } from '../hooks/usePOISelection';
 */

// ── Data type ─────────────────────────────────────────────────────────────────

export interface SelectedPoi {
  /** Stable unique key derived from coordinates, e.g. "lat_lng" */
  id: string;
  lat: number;
  lng: number;
  name: string;
  /** Mapbox composite feature ID — used to hide the native symbol */
  featureId?: number | string;
}

/** Produce a stable, deterministic ID for a coordinate pair */
export function poiId(lat: number, lng: number): string {
  return `${lat.toFixed(6)}_${lng.toFixed(6)}`;
}

// ── Geometry helpers ──────────────────────────────────────────────────────────

/**
 * Returns a closed [lng, lat] ring approximating a geodetic circle on Earth.
 * steps=64 is plenty smooth for walkshed visualization (< 1m error at 5 km).
 */
export function makeCircleRing(
  lat: number,
  lng: number,
  radiusMeters: number,
  steps = 64,
): [number, number][] {
  const R = 6_371_000;
  const pts: [number, number][] = [];
  const cosLat = Math.cos((lat * Math.PI) / 180);
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    const dLat = ((radiusMeters * Math.cos(a)) / R) * (180 / Math.PI);
    const dLng = ((radiusMeters * Math.sin(a)) / R) * (180 / Math.PI) / cosLat;
    pts.push([lng + dLng, lat + dLat]);
  }
  return pts;
}

/**
 * Builds the GeoJSON geometry to pass to a Mapbox GL `['within', geom]` expression.
 *
 * – 0 POIs → null (caller should skip the layer entirely)
 * – 1 POI  → Polygon
 * – N POIs → MultiPolygon (Mapbox treats it as "within ANY one polygon")
 *
 * The circles are intentionally kept separate (not unioned) because overlapping
 * regions are handled correctly by the MultiPolygon semantics and avoids
 * dependency on a geometry library like Turf.
 */
export function makePoiCirclesGeom(
  pois: Pick<SelectedPoi, 'lat' | 'lng'>[],
  radiusMeters: number,
): GeoJSON.Polygon | GeoJSON.MultiPolygon | null {
  if (pois.length === 0) return null;
  const rings = pois.map((p) => makeCircleRing(p.lat, p.lng, radiusMeters));
  if (pois.length === 1) {
    return { type: 'Polygon', coordinates: [rings[0]] };
  }
  return { type: 'MultiPolygon', coordinates: rings.map((r) => [r]) };
}

// ── Road-layer filter helpers ─────────────────────────────────────────────────

/**
 * Mapbox GL filter fragment that EXCLUDES short link / intersection road classes.
 *
 * Road classes excluded:
 *   motorway_link, trunk_link, primary_link, secondary_link, tertiary_link
 *
 * These are the short connector segments at on/off ramps, roundabout
 * approaches, and grade-separated junctions — exactly the segments that
 * create visual noise at POI-scale walkshed highlights.
 *
 * Combine with `['within', geom]` using `['all', ROAD_LINK_EXCLUSION_FILTER, ['within', geom]]`.
 */
export const ROAD_LINK_EXCLUSION_FILTER: any = [
  '!',
  [
    'in',
    ['get', 'class'],
    [
      'literal',
      [
        'motorway_link',
        'trunk_link',
        'primary_link',
        'secondary_link',
        'tertiary_link',
      ],
    ],
  ],
];

/**
 * Composes the full road highlight filter:
 *   – within the given geometry
 *   – excluding intersection/link classes
 *
 * @param geom  Result of makePoiCirclesGeom — pass null to get a never-match filter.
 */
export function makeRoadHighlightFilter(
  geom: GeoJSON.Polygon | GeoJSON.MultiPolygon | null,
): any[] {
  if (!geom) return ['==', '1', '0']; // never matches
  return ['all', ['within', geom], ROAD_LINK_EXCLUSION_FILTER];
}

// ── Symbol suppression filter ─────────────────────────────────────────────────

/**
 * Returns a Mapbox GL filter expression that hides the native POI symbols
 * for all currently-selected POIs (so our custom Marker overlay takes over).
 *
 * Returns null when nothing is selected (no filter applied → all symbols show).
 */
export function makePoiSuppressFilter(
  identifiers: (number | string)[],
): any[] | null {
  const ids = identifiers.filter((id) => typeof id === 'number');
  const names = identifiers.filter((id) => typeof id === 'string');

  if (ids.length === 0 && names.length === 0) return null;

  const filters: any[] = [];
  if (ids.length > 0) {
    if (ids.length === 1) filters.push(['!=', ['id'], ids[0]]);
    else filters.push(['!', ['in', ['id'], ['literal', ids]]]);
  }
  if (names.length > 0) {
    if (names.length === 1) filters.push(['!=', ['get', 'name'], names[0]]);
    else filters.push(['!', ['in', ['get', 'name'], ['literal', names]]]);
  }

  if (filters.length === 1) return filters[0];
  return ['all', ...filters];
}
