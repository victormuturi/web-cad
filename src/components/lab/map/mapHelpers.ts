// ── mapHelpers.ts ─────────────────────────────────────────────────────────────
// Shared utility functions for map operations.
// Pure functions — no React, no store deps.

/** Returns true if the given place type represents a specific, address-level location */
export function isSpecificType(placeType?: string | null) {
    return placeType === 'poi' || placeType === 'address';
}

/** Build a closed GeoJSON Polygon feature from an ordered list of {lat, lng} points */
export function pointsToGeoJSON(points: { lat: number; lng: number }[]): GeoJSON.Feature<GeoJSON.Polygon> {
    const coords = points.map(p => [p.lng, p.lat]);
    // Close the ring
    coords.push(coords[0]);
    return {
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [coords] },
        properties: {},
    };
}
