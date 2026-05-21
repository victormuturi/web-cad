import type { Bounds, Point, GeoPoint } from '../types';

export const getAspectCorrectedViewport = (bounds: Bounds, width: number, height: number) => {
    const dLng = bounds.maxLng - bounds.minLng;
    const dLat = bounds.maxLat - bounds.minLat;
    const avgLat = (bounds.minLat + bounds.maxLat) / 2;
    const cosLat = Math.cos(avgLat * Math.PI / 180);

    const worldWidth = dLng * cosLat;
    const worldHeight = dLat;
    const aspect = worldWidth / worldHeight;
    const viewAspect = width / height;

    let finalWidth = width;
    let finalHeight = height;

    if (viewAspect > aspect) {
        finalWidth = height * aspect;
    } else {
        finalHeight = width / aspect;
    }

    const offsetX = (width - finalWidth) / 2;
    const offsetY = (height - finalHeight) / 2;

    return { finalWidth, finalHeight, offsetX, offsetY, dLng, dLat };
};

export const project = (lat: number, lng: number, bounds: Bounds, width: number, height: number): Point => {
    const { finalWidth, finalHeight, offsetX, offsetY, dLng, dLat } = getAspectCorrectedViewport(bounds, width, height);
    const x = offsetX + ((lng - bounds.minLng) / dLng) * finalWidth;
    const y = height - (offsetY + ((lat - bounds.minLat) / dLat) * finalHeight);
    return { x, y };
};

export const unproject = (x: number, y: number, bounds: Bounds, width: number, height: number): GeoPoint => {
    const { finalWidth, finalHeight, offsetX, offsetY, dLng, dLat } = getAspectCorrectedViewport(bounds, width, height);
    const lng = ((x - offsetX) / finalWidth) * dLng + bounds.minLng;
    const lat = bounds.minLat + ((height - y - offsetY) / finalHeight) * dLat;
    return { lat, lng };
};

export const getConversionFactor = (displayUnit: string) => {
    const map: Record<string, number> = { m: 1, cm: 100, mm: 1000, ft: 3.28084, in: 39.3701 };
    return map[displayUnit] || 1;
};

export const drawPathW = (ctx: CanvasRenderingContext2D, points: GeoPoint[], bounds: Bounds, width: number, height: number, close = false) => {
    if (points.length < 2) return;
    ctx.beginPath();
    const start = project(points[0].lat, points[0].lng, bounds, width, height);
    ctx.moveTo(start.x, start.y);
    for (let i = 1; i < points.length; i++) {
        const p = project(points[i].lat, points[i].lng, bounds, width, height);
        ctx.lineTo(p.x, p.y);
    }
    if (close) ctx.closePath();
};
