import { useState, useMemo, useEffect, useRef } from 'react';
import type { Site, SiteContext } from '../../../../store/analysisStore';
import type { Bounds } from '../types';

interface UseMapStateProps {
    site: Site | undefined;
    context: SiteContext | null;
    width: number;
    height: number;
    initialView: 'site' | 'context';
    viewMode: 'site' | 'context' | 'network' | 'site-3d';
    walkabilityPolygon?: { lat: number, lng: number }[] | null;
}

export const useMapState = ({ site, context, width, height, initialView, viewMode, walkabilityPolygon }: UseMapStateProps) => {
    const [zoom, setZoom] = useState(1);
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const [rotation, setRotation] = useState(0); // Bearing in degrees
    const [pitch, setPitch] = useState(0); // Tilt in degrees (0-60)


    // Bounds calculation
    const bounds = useMemo<Bounds | null>(() => {
        if (!site) return null;

        let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;

        // Site points
        site.points.forEach(p => {
            minLat = Math.min(minLat, p.lat);
            maxLat = Math.max(maxLat, p.lat);
            minLng = Math.min(minLng, p.lng);
            maxLng = Math.max(maxLng, p.lng);
        });

        // Expand bounds if viewMode is 'context' and we have footprints
        if ((viewMode === 'context' || initialView === 'context') && context && context.footprints) {
            context.footprints.forEach(f => {
                f.points.forEach(p => {
                    minLat = Math.min(minLat, p.lat);
                    maxLat = Math.max(maxLat, p.lat);
                    minLng = Math.min(minLng, p.lng);
                    maxLng = Math.max(maxLng, p.lng);
                });
            });
        }

        // Expand bounds for walkability polygon
        if (walkabilityPolygon && walkabilityPolygon.length > 0) {
            walkabilityPolygon.forEach(p => {
                minLat = Math.min(minLat, p.lat);
                maxLat = Math.max(maxLat, p.lat);
                minLng = Math.min(minLng, p.lng);
                maxLng = Math.max(maxLng, p.lng);
            });
        }

        // Fixed buffer
        const BUFFER_DEGREES = 0.006;

        if (minLat === 90) return null;

        return {
            minLat: minLat - BUFFER_DEGREES,
            maxLat: maxLat + BUFFER_DEGREES,
            minLng: minLng - BUFFER_DEGREES,
            maxLng: maxLng + BUFFER_DEGREES
        };
    }, [site, context, viewMode, initialView, walkabilityPolygon]);

    const fitToSite = () => {
        if (!site || !bounds || width === 0 || height === 0) return;

        let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
        site.points.forEach(p => {
            minLat = Math.min(minLat, p.lat);
            maxLat = Math.max(maxLat, p.lat);
            minLng = Math.min(minLng, p.lng);
            maxLng = Math.max(maxLng, p.lng);
        });

        const boundsDeltaLng = bounds.maxLng - bounds.minLng;
        const boundsDeltaLat = bounds.maxLat - bounds.minLat;
        const siteDeltaLng = maxLng - minLng;
        const siteDeltaLat = maxLat - minLat;

        const ratioLng = siteDeltaLng / boundsDeltaLng;
        const ratioLat = siteDeltaLat / boundsDeltaLat;

        const targetZoomLng = 0.5 / ratioLng;
        const targetZoomLat = 0.5 / ratioLat;

        const newZoom = Math.min(targetZoomLng, targetZoomLat, 100);
        setZoom(newZoom);

        const boundsCenterLng = (bounds.minLng + bounds.maxLng) / 2;
        const boundsCenterLat = (bounds.minLat + bounds.maxLat) / 2;
        const siteCenterLng = (minLng + maxLng) / 2;
        const siteCenterLat = (minLat + maxLat) / 2;

        const dLng = siteCenterLng - boundsCenterLng;
        const dLat = siteCenterLat - boundsCenterLat;

        const pxPerDegLng = width / boundsDeltaLng;
        const pxPerDegLat = height / boundsDeltaLat;

        setOffset({ x: -(dLng * pxPerDegLng) * newZoom, y: -(-dLat * pxPerDegLat) * newZoom });
    };

    // Auto-Fit Logic
    useEffect(() => {
        if (!site || width === 0 || height === 0 || !bounds) return;

        if (viewMode === 'site-3d') {
            setRotation(45);
            setPitch(60);
        } else {
            setRotation(0);
            setPitch(0);
        }

        if (!hasInitialFit.current || viewMode === 'context') {
            if (initialView === 'context' || viewMode === 'context') {
                setZoom(2);
                setOffset({ x: 0, y: 0 });
            } else {
                fitToSite();
            }
            hasInitialFit.current = true;
        }
    }, [site?.id, initialView, viewMode, !!bounds]); // Don't depend on width/height for re-fitting!

    const hasInitialFit = useRef(false);

    return { zoom, setZoom, offset, setOffset, bounds, rotation, setRotation, pitch, setPitch };
};
