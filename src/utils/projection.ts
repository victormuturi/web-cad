/**
 * Utility for projection conversions
 */

// Earth Radius in meters (WGS 84 / Web Mercator)
export const PE_R = 6378137;

/**
 * Converts Latitude/Longitude to Web Mercator (EPSG:3857) X/Y coordinates in meters.
 * @param lat Latitude in degrees
 * @param lng Longitude in degrees
 * @returns {x, y} coordinates in meters
 */
export function latLngToWebMercator(lat: number, lng: number): { x: number, y: number } {
    const x = PE_R * (lng * Math.PI / 180);
    const y = PE_R * Math.log(Math.tan((Math.PI / 4) + (lat * Math.PI / 360)));
    return { x, y };
}
