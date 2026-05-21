/**
 * Calculates the forward bearing (azimuth) from one point to another.
 * @param p1 Source point
 * @param p2 Target point
 * @returns Bearing in degrees (0 = North, clockwise)
 */
export function calculateBearing(p1: { lat: number, lng: number }, p2: { lat: number, lng: number }): number {
    const lat1 = p1.lat * Math.PI / 180;
    const lat2 = p2.lat * Math.PI / 180;
    const dLon = (p2.lng - p1.lng) * Math.PI / 180;

    const y = Math.sin(dLon) * Math.cos(lat2);
    const x = Math.cos(lat1) * Math.sin(lat2) -
        Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);

    let bearing = Math.atan2(y, x) * 180 / Math.PI;
    return (bearing + 360) % 360;
}

/**
 * Normalizes an angle to 0-360 range.
 */
export function normalizeAngle(angle: number): number {
    return (angle % 360 + 360) % 360;
}

/**
 * Checks if two angles are within a certain tolerance of each other.
 * Handles wrapping (e.g. 350 and 10 are 20 deg apart).
 */
export function isAngleClose(a1: number, a2: number, tolerance: number): boolean {
    const diff = Math.abs(a1 - a2) % 360;
    const distance = diff > 180 ? 360 - diff : diff;
    return distance <= tolerance;
}
