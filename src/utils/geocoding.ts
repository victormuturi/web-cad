/**
 * geocoding.ts — Smart Mapbox geocoding service
 *
 * Provides context-aware geocoding with:
 *  - Proximity biasing (towards the current map centre / workspace location)
 *  - Viewport bbox restriction
 *  - Result-type filtering (poi, address, place — not country/region/postcode)
 *  - Fuzzy matching for hypothesis-extracted place names
 *  - Structured address extraction
 */

const MAPBOX_BASE = 'https://api.mapbox.com/geocoding/v5/mapbox.places';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface GeocodingContext {
    id: string;
    text: string;
    short_code?: string;
}

export interface GeocodingFeature {
    id: string;
    place_name: string;
    center: [number, number]; // [lng, lat]
    bbox?: [number, number, number, number]; // [west, south, east, north]
    place_type: string[];
    text: string;
    context?: GeocodingContext[];
    properties?: Record<string, any>;
    relevance?: number;
}

export interface StructuredAddress {
    /** The primary name / building name */
    name: string;
    /** Neighbourhood / suburb / street */
    locality: string;
    /** City or administrative level */
    city: string;
    /** Region / state / county */
    region: string;
    /** Country name */
    country: string;
    /** Full formatted string from Mapbox */
    full: string;
}

export interface AutocompleteOptions {
    /** [lng, lat] — biases results toward this point */
    proximity?: [number, number];
    /** [west, south, east, north] — restricts results to viewport */
    bbox?: [number, number, number, number];
    /** ISO 3166-1 alpha-2 country code(s) e.g. "ke" or "ke,tz" */
    country?: string;
    /** Comma-separated Mapbox types to include */
    types?: string;
    /** Result language (BCP 47) */
    language?: string;
    /** Maximum number of results */
    limit?: number;
}

export interface BestMatchOptions {
    /** [lng, lat] — strongly biases results toward this point */
    proximity?: [number, number];
    /** ISO 3166-1 alpha-2 country code(s) */
    country?: string;
    /** Comma-separated Mapbox types */
    types?: string;
    /** Enable fuzzy matching for misspellings / partial words */
    fuzzyMatch?: boolean;
}

// ─── Default type filters ─────────────────────────────────────────────────────

/** Types appropriate for location-search autocomplete (exclude administrative noise) */
export const AUTOCOMPLETE_TYPES = 'poi,address,place,neighborhood,locality,district';

/** Types for hypothesis-place geocoding — weighted toward specific features */
export const PLACE_TYPES = 'poi,address,place,locality,district';

// ─── Core fetch helper ────────────────────────────────────────────────────────

function getToken(): string {
    return (import.meta as any).env?.VITE_MAPBOX_TOKEN ?? '';
}

async function fetchGeocoding(
    query: string,
    params: Record<string, string | number | boolean | undefined>,
): Promise<GeocodingFeature[]> {
    const token = getToken();
    if (!token || !query.trim()) return [];

    const url = new URL(`${MAPBOX_BASE}/${encodeURIComponent(query.trim())}.json`);
    url.searchParams.set('access_token', token);

    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null && value !== '') {
            url.searchParams.set(key, String(value));
        }
    }

    try {
        const resp = await fetch(url.toString());
        if (!resp.ok) {
            console.warn('[geocoding] Mapbox request failed:', resp.status, resp.statusText);
            return [];
        }
        const data = await resp.json();
        return (data.features as GeocodingFeature[]) ?? [];
    } catch (err) {
        console.error('[geocoding] Fetch error:', err);
        return [];
    }
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Autocomplete search — for live search-as-you-type inputs.
 *
 * Results are proximity-biased toward the given centre and filtered to
 * relevant types (poi, address, place, neighborhood).
 */
export async function geocodeAutocomplete(
    query: string,
    options: AutocompleteOptions = {},
): Promise<GeocodingFeature[]> {
    const {
        proximity,
        bbox,
        country,
        types = AUTOCOMPLETE_TYPES,
        language = 'en',
        limit = 6,
    } = options;

    const params: Record<string, string | number | boolean | undefined> = {
        autocomplete: true,
        types,
        language,
        limit,
    };

    if (proximity) {
        params.proximity = `${proximity[0]},${proximity[1]}`;
    }

    if (bbox && bbox.length === 4) {
        params.bbox = bbox.join(',');
    }

    if (country) {
        params.country = country;
    }

    return fetchGeocoding(query, params);
}

/**
 * Best-match geocoding — for resolving a specific place name to coordinates.
 *
 * Used for hypothesis-extracted locations. Enables fuzzy matching to handle
 * misspellings, and applies proximity biasing toward the workspace location.
 */
export async function geocodeBestMatch(
    query: string,
    options: BestMatchOptions = {},
): Promise<GeocodingFeature | null> {
    const {
        proximity,
        country,
        types = PLACE_TYPES,
        fuzzyMatch = true,
    } = options;

    const params: Record<string, string | number | boolean | undefined> = {
        autocomplete: false,
        types,
        language: 'en',
        limit: 5,
        fuzzyMatch,
    };

    if (proximity) {
        params.proximity = `${proximity[0]},${proximity[1]}`;
    }

    if (country) {
        params.country = country;
    }

    const features = await fetchGeocoding(query, params);

    if (features.length === 0) return null;

    // Prefer high-relevance exact-type matches (poi/address) over place-level results
    // Mapbox returns results sorted by relevance, but we boost specific types if the
    // top result is a vague administrative feature.
    const top = features[0];
    const topType = top.place_type[0];

    // If top result is a vague admin type, look for a more specific one
    if ((topType === 'place' || topType === 'district') && features.length > 1) {
        const specific = features.find(f =>
            f.place_type[0] === 'poi' || f.place_type[0] === 'address'
        );
        if (specific && specific.relevance && top.relevance && specific.relevance >= top.relevance * 0.9) {
            return specific;
        }
    }

    return top;
}

// ─── Structured Address Extractor ────────────────────────────────────────────

/**
 * Extracts a structured address from a Mapbox geocoding feature.
 * Context array contains: neighborhood, locality, place, district, region, country
 */
export function extractAddress(feature: GeocodingFeature): StructuredAddress {
    const ctx = feature.context ?? [];

    const findCtx = (prefix: string): string =>
        ctx.find(c => c.id.startsWith(prefix))?.text ?? '';

    const name = feature.text ?? '';
    const locality =
        findCtx('neighborhood') ||
        findCtx('locality') ||
        findCtx('district') ||
        '';
    const city = findCtx('place') || findCtx('district') || '';
    const region = findCtx('region') || '';
    const country = findCtx('country') || '';

    return {
        name,
        locality,
        city,
        region,
        country,
        full: feature.place_name,
    };
}

// ─── Place type label helper ──────────────────────────────────────────────────

/** Human-readable label for a Mapbox place_type */
export function placeTypeLabel(placeType: string): string {
    const labels: Record<string, string> = {
        poi: 'Place',
        address: 'Address',
        place: 'City',
        locality: 'Locality',
        neighborhood: 'Neighborhood',
        district: 'District',
        postcode: 'Postcode',
        region: 'Region',
        country: 'Country',
    };
    return labels[placeType] ?? placeType;
}

/** Appropriate zoom level for a place type when no bbox is available */
export function zoomForPlaceType(placeType?: string | null): number {
    const zooms: Record<string, number> = {
        // Broad administrative / political
        country: 4.5,     // whole country
        region: 7.0,      // state / province / region
        district: 10.5,   // county / large district

        // Settlement hierarchy
        place: 15.5,      // city / town (closer than 14)
        locality: 16,     // suburb / small town
        neighborhood: 17, // neighbourhood / ward (closer than 16)
        postcode: 16,     // postcode area

        // Street / building level
        address: 18.2,    // specific address
        poi: 19.5,        // point of interest / building
    };
    return placeType ? (zooms[placeType] ?? 12) : 12;
}
