import { useRef, useEffect, useState, useCallback, useMemo } from 'react';
import { Map, Marker, Layer, Source, type MapRef } from 'react-map-gl/mapbox';
import { cellToBoundary } from 'h3-js';
import * as turf from '@turf/turf';
import { useAnalysisStore, type StorefrontSample } from '../../store/analysisStore';
import { useUrbanAnalysisStore } from '../../store/urbanAnalysisStore';
import { useUIStore } from '../../store/uiStore';
import { useAppStore } from '../../store/appStore';
import { zoomForPlaceType } from '../../utils/geocoding';
import {
    makePoiCirclesGeom, makeRoadHighlightFilter, makePoiSuppressFilter, poiId,
    type SelectedPoi,
} from '../../lib/poiSelection';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import mapboxgl from 'mapbox-gl';
import { Check } from 'lucide-react';
import { computeEntropy } from '../../utils/colorEntropy';
// ── Extracted sub-modules ────────────────────────────────────────────────────
import { BUILDINGS_LAYER, getRoadsLayer, getPoiLayer, DEFAULT_LAT, DEFAULT_LNG } from './map/mapLayers';
import { isSpecificType, pointsToGeoJSON } from './map/mapHelpers';


interface ModelMapPreviewProps {
    lat?: number;
    lng?: number;
    interpretingMode?: boolean;
    hypothesisMinimized?: boolean;
    mapRef?: React.MutableRefObject<any>;
    mapCursor?: string;
    onCursorChange?: (cursor: any) => void;
    onViewStateChange?: (viewState: any) => void;
    selectedElement?: { type: string; name: string; properties?: any } | null;
    activeModule?: string | null;
    hideAreaHighlights?: boolean;
}

const MapSource = Source as any;
const MapLayer = Layer as any;



export const ModelMapPreview: React.FC<ModelMapPreviewProps> = ({
    lat, lng, interpretingMode, hypothesisMinimized, mapRef: externalRef, mapCursor, onCursorChange, onViewStateChange, activeModule, hideAreaHighlights
}) => {
    const {
        siteContext,
        currentSitePoints,
        isDrawingSite,
        drawingWorkflow,
        sites,
        selectedSiteId,
        addSitePoint,
        finishDrawingSite
    } = useAnalysisStore();

    // Retail & Module Selection Modes
    const roadAnalysisActive = useAnalysisStore(s => s.roadAnalysisActive);
    const activeRetailMode = useAnalysisStore(s => s.activeRetailMode);
    const retailSelectionBox = useAnalysisStore(s => s.retailSelectionBox);
    const setRetailSelectionBox = useAnalysisStore(s => s.setRetailSelectionBox);

    // Census Tract Mode
    const activeLabMode = useAnalysisStore(s => s.activeLabMode);
    const gisData = useAnalysisStore(s => s.gisData);

    useEffect(() => {
        if (gisData?.income_polygons) {
            const features = gisData.income_polygons.features || [];
            console.log(`[DEBUG_MAP_CENSUS] activeLabMode: ${activeLabMode}, numFeatures: ${features.length}`);
            if (features.length > 0) {
                const first = features[0];
                console.log(`[DEBUG_MAP_CENSUS] Sample Feature properties:`, first.properties);
            }
        }
        if (citySamplingDots) {
            const pts = citySamplingDots.features || [];
            console.log(`[DEBUG_MAP_POINTS] citySamplingDots: features=${pts.length}, activeRetailMode=${activeRetailMode}`);
            if (pts.length > 0) console.log(`[DEBUG_MAP_POINTS] Sample Point Props:`, pts[0].properties);
        }
    }, [activeLabMode, gisData?.income_polygons]);

    const lookupPois = useAnalysisStore(s => s.lookupPois);
    const retailWalkshedPreview = useAnalysisStore(s => s.retailWalkshedPreview);
    const citySamplingDots = useAnalysisStore(s => s.citySamplingDots);
    const commercialCorridorsGeoJSON = useAnalysisStore(s => s.commercialCorridorsGeoJSON);

    const activeRetailSamples = useAnalysisStore(s => s.activeRetailSamples);
    const addActiveRetailSample = useAnalysisStore(s => s.addActiveRetailSample);
    const retailStep = useAnalysisStore(s => s.retailStep);
    const selectedPoiStreetCenter = useAnalysisStore(s => s.selectedPoiStreetCenter);
    const setSelectedPoiStreetCenter = useAnalysisStore(s => s.setSelectedPoiStreetCenter);
    const poiWalkshedDistance = useAnalysisStore(s => s.poiWalkshedDistance);

    const hypothesisResult = useUrbanAnalysisStore(s => s.hypothesisResult);
    const { addTrace } = useAppStore();

    // Storefront / Urban AI State
    const storefrontSamples = useAnalysisStore(s => s.storefrontSamples);
    const hoveredStorefrontIndex = useAnalysisStore(s => s.hoveredStorefrontIndex);
    const streamImages = useAnalysisStore(s => s.streamImages);
    const selectedGSVPoint = useAnalysisStore(s => s.selectedGSVPoint);
    const retailColorMapMode = useAnalysisStore(s => s.retailColorMapMode);
    const retailSignageHeatmapMode = useAnalysisStore(s => s.retailSignageHeatmapMode);
    const cityAnalysisView = useAnalysisStore(s => s.cityAnalysisView);
    const cityAnalysisCacheMode = useAnalysisStore(s => s.cityAnalysisCacheMode);
    const retailGsvCache = useAnalysisStore(s => s.retailGsvCache);

    // Unified Preview State
    const highlightedRoads = useAnalysisStore(s => s.highlightedRoads);
    const previewPoints = useAnalysisStore(s => s.previewPoints);




    const activeAnchorHex = useAnalysisStore(s => s.activeAnchorHex);
    const cityArchiveStatus = useAnalysisStore(s => s.cityArchiveStatus);
    const setPreviewPoints = useAnalysisStore(s => s.setPreviewPoints);
    const setHighlightedRoads = useAnalysisStore(s => s.setHighlightedRoads);

    const selectedTract = useAnalysisStore(s => s.selectedTract);
    const [tractClickCoords, setTractClickCoords] = useState<{ lat: number; lng: number } | null>(null);

    // Clear previews when switching sites, anchors, or modules to prevent spatial ghosting
    useEffect(() => {
        setPreviewPoints([]);
        setHighlightedRoads(null);
        setTractClickCoords(null);
    }, [selectedSiteId, activeAnchorHex, activeModule, setPreviewPoints, setHighlightedRoads]);

    const internalRef = useRef<MapRef>(null);

    const mapRef = externalRef ?? internalRef;

    const selectedSite = useMemo(() => sites.find((s: any) => s.id === selectedSiteId), [sites, selectedSiteId]);
    const siteModels = selectedSite?.models || [];

    // Track which models are already in the scene
    const loadedModelUris = useRef<Set<string>>(new Set());
    const layerOriginRef = useRef<mapboxgl.MercatorCoordinate | null>(null);
    const modelTransformRef = useRef<any>(null);

    const loader = useMemo(() => new GLTFLoader(), []);
    const objLoader = useMemo(() => new OBJLoader(), []);

    // ── Active site boundary (from luca:navigate or currentSitePoints) ──────────
    const [activeSiteBoundary, setActiveSiteBoundary] = useState<{ lat: number; lng: number }[] | null>(null);
    const [activeSiteName, setActiveSiteName] = useState<string | null>(null);
    const [navLocation, setNavLocation] = useState<{ lat: number, lng: number } | null>(null);
    const [userLoc, setUserLoc] = useState<{ lat: number, lng: number } | null>(null);

    // ── Retail Shift-Drag Selection ─────────────────────────────────────────
    const [dragStart, setDragStart] = useState<{ lat: number, lng: number } | null>(null);
    const [dragCurrent, setDragCurrent] = useState<{ lat: number, lng: number } | null>(null);

    // ── Selected building/road/hex feature state ──────────────────────────────────
    const selectedBuildingFeatId = useRef<number | string | null>(null);
    const selectedRoadName = useRef<string | null>(null);
    const [selectedRoadNameState, setSelectedRoadNameState] = useState<string | null>(null);
    const [hoveredHexData, setHoveredHexData] = useState<{x: number, y: number, props: any} | null>(null);
    const lastPitchRef = useRef(0);
    const touchStartPos = useRef<{ x: number, y: number } | null>(null);
    // Track Shift key state independent of Mapbox events (box-zoom intercepts shiftKey)
    const shiftHeldRef = useRef(false);
    useEffect(() => {
        const down = (e: KeyboardEvent) => { if (e.key === 'Shift') shiftHeldRef.current = true; };
        const up = (e: KeyboardEvent) => { if (e.key === 'Shift') shiftHeldRef.current = false; };
        window.addEventListener('keydown', down);
        window.addEventListener('keyup', up);
        return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
    }, []);

    // ── Enter to finish / Escape to cancel site drawing ──────────────────────────
    useEffect(() => {
        const handleDrawKey = (e: KeyboardEvent) => {
            if (!isDrawingSite) return;
            if (e.key === 'Enter') {
                e.preventDefault();
                finishDrawingSite();
            }
        };
        window.addEventListener('keydown', handleDrawKey);
        return () => window.removeEventListener('keydown', handleDrawKey);
    }, [isDrawingSite, finishDrawingSite]);

    // ── Universal multi-POI selection (store-driven, works across all modules) ──
    const universalSelectedPois = useAnalysisStore((s) => s.universalSelectedPois);
    const toggleUniversalPoi = useAnalysisStore((s) => s.toggleUniversalPoi);
    const clearUniversalPois = useAnalysisStore((s) => s.clearUniversalPois);
    const availableGsvCache = useAnalysisStore((s) => s.availableGsvCache);
    const showPOIs = useAnalysisStore((s) => s.showPOIs);

    const cachedPoiIdsByProximity = useMemo(() => {
        const rawSitePois = siteContext?.pois || [];
        // Normalize POIs for proximity checking
        const normalizedPois = [
            ...lookupPois.map(p => ({ id: p.id, lat: p.lat, lng: p.lng })),
            ...rawSitePois.map((p: any) => ({
                id: p.id || p.name,
                lat: p.lat ?? p.coords?.lat,
                lng: p.lng ?? p.coords?.lng
            }))
        ];

        if (!normalizedPois.length || !availableGsvCache.length) return new Set<string>();

        return new Set(normalizedPois.filter(p => {
            if (p.lat === undefined || p.lng === undefined) return false;
            return availableGsvCache.some(cache =>
                Math.sqrt(Math.pow(cache.lat - p.lat, 2) + Math.pow(cache.lng - p.lng, 2)) < 0.0005 // ~50m
            );
        }).map(p => p.id));
    }, [lookupPois, siteContext?.pois, availableGsvCache]);

    const isPOIAnalytics = activeModule === 'poi_analytics';
    // Read selected category for POI analytics mode
    const selectedPoiCategory = useUIStore(s => s.selectedPoiCategory);
    const poiAnalyticsPinCoords = useAnalysisStore(s => (s as any)._poiAnalyticsPinCoords) as {lat:number,lng:number}|null;
    const poiAnalyticsFeatures = useAnalysisStore(s => (s as any)._poiAnalyticsFeatures) as Array<{id?:number|string;name:string;category:string;groupId:string;color:string;lat:number;lng:number;ownership?:string;website?:string}>;
    const poiViewMode = useAnalysisStore(s => (s as any).poiViewMode) as 'category' | 'ownership' | 'website';

    const cachedGsvPoisGeoJSON = useMemo(() => {
        return {
            type: 'FeatureCollection',
            features: availableGsvCache.map((c, i) => ({
                type: 'Feature',
                id: `cache-${i}`,
                geometry: { type: 'Point', coordinates: [c.lng, c.lat] },
                properties: {}
            }))
        };
    }, [availableGsvCache]);



    const detectedLoc = hypothesisResult?.detected_location;
    const hasDetected = !!(detectedLoc?.lat && detectedLoc?.lng);

    const initLat = hasDetected ? detectedLoc!.lat! : (lat ?? DEFAULT_LAT);
    const initLng = hasDetected ? detectedLoc!.lng! : (lng ?? DEFAULT_LNG);
    const initZoom = (hasDetected || (lat !== undefined && lng !== undefined))
        ? zoomForPlaceType((detectedLoc as any)?.place_type)
        : 2.5;
    const initPitch = (hasDetected || (lat !== undefined && lng !== undefined)) ? 30 : 0;

    const [currentPitch, setCurrentPitch] = useState(initPitch);
    const [mousePos, setMousePos] = useState<{ lat: number, lng: number } | null>(null);

    // ── Fetch user location and rotate globe on mount ───────────────────────────
    useEffect(() => {
        if ("geolocation" in navigator) {
            navigator.geolocation.getCurrentPosition((pos) => {
                const { latitude, longitude } = pos.coords;
                setUserLoc({ lat: latitude, lng: longitude });

                // If we don't have a specific detected location from hypothesis OR a passed lat/lng,
                // then fly to the user's location to show the "rotation" effect.
                if (!hasDetected && lat === undefined && lng === undefined && mapRef.current) {
                    mapRef.current.flyTo({
                        center: [longitude, latitude],
                        zoom: 3.5,
                        bearing: 0,
                        duration: 6000, // Slow, elegant rotation
                        essential: true
                    });
                }
            }, (err) => {
                console.warn('[ModelMapPreview] Geolocation failed:', err);
            });
        }
    }, [hasDetected, lat, lng]);

    // ── FlyTo when hypothesis analysis produces a new detected location ──────────
    useEffect(() => {
        if (hasDetected && mapRef.current && !interpretingMode) {
            const loc = detectedLoc as any;
            const placeType = loc?.place_type as string | undefined;

            const isSpecific = isSpecificType(placeType);
            const zoom = zoomForPlaceType(placeType);

            mapRef.current.flyTo({
                center: [detectedLoc!.lng!, detectedLoc!.lat!],
                zoom,
                pitch: isSpecific ? 65 : 45,
                bearing: 0,
                duration: 2800,
                essential: true,
            });
        }
    }, [hasDetected, detectedLoc?.lat, detectedLoc?.lng, interpretingMode]);

    // ── FlyTo when lat/lng props change (manual navigation or external focus) ────
    useEffect(() => {
        if (!hasDetected && lat !== undefined && lng !== undefined && mapRef.current && !interpretingMode) {
            // Only fly if coordinates are significantly different from current view center
            const center = mapRef.current.getCenter();
            const dist = Math.sqrt(Math.pow(center.lat - lat, 2) + Math.pow(center.lng - lng, 2));
            if (dist > 0.0001) {
                mapRef.current.flyTo({
                    center: [lng, lat],
                    bearing: 0,
                    duration: 1500,
                    essential: true,
                });
            }
        }
    }, [lat, lng, hasDetected, interpretingMode]);

    // ── FlyTo when a saved site is opened (luca:fly-to-site) ─────────────────
    // Bypasses the hasDetected guard so the globe always navigates to the site.
    useEffect(() => {
        const handler = (e: Event) => {
            const ev = e as CustomEvent<{
                lat: number; lng: number; zoom?: number;
                pitch?: number; duration?: number; siteName?: string;
            }>;
            const { lat: sLat, lng: sLng, zoom = 18, pitch = 55, duration = 2000 } = ev.detail;
            if (!mapRef.current || !sLat || !sLng) return;
            console.log(`%c[Map] 🚀 Flying to site: ${ev.detail.siteName || ''} (${sLat.toFixed(5)}, ${sLng.toFixed(5)})`, 'color:#60a5fa;font-weight:600');
            mapRef.current.flyTo({
                center: [sLng, sLat],
                zoom,
                pitch,
                bearing: 0,
                duration,
                essential: true,
            });
        };
        window.addEventListener('luca:fly-to-site', handler);
        return () => {
            window.removeEventListener('luca:fly-to-site', handler);
        };
    }, []); // stable — mapRef.current is accessed at call time

    // ── Sync site boundary from global store ──
    useEffect(() => {
        if (isDrawingSite) {
            // Clear previous boundary highlights when starting a new drawing
            setActiveSiteBoundary(null);
            setActiveSiteName(null);
            return;
        }

        if (selectedSite?.points && selectedSite.points.length >= 3) {
            setActiveSiteBoundary(selectedSite.points);
            setActiveSiteName(selectedSite.name);
        }
    }, [selectedSite, isDrawingSite]);

    // ── Listen for luca:navigate events ─────────────────────────────────────────
    useEffect(() => {
        const handler = (e: Event) => {
            const ev = e as CustomEvent<{
                center: { lat: number; lng: number };
                bbox?: any;
                place_type?: string;
                zoom?: number;
                sitePoints?: { lat: number; lng: number }[] | null;
                siteName?: string | null;
            }>;
            if (!mapRef.current || !ev.detail) return;
            const { center, place_type, zoom: explicitZoom, sitePoints, siteName } = ev.detail;
            console.log('[ModelMapPreview] luca:navigate event:', ev.detail);
            setNavLocation(center);

            // If we have site boundary points 
            if (sitePoints && sitePoints.length >= 3) {
                setActiveSiteBoundary(sitePoints);
                setActiveSiteName(siteName ?? null);
            } else {
                setActiveSiteBoundary(null);
                setActiveSiteName(null);
            }

            const isSpecific = place_type === 'poi' || place_type === 'address' || (sitePoints && sitePoints.length >= 3);
            // Prefer explicitly provided zoom (e.g., from distance slider), fall back to place_type default
            const zoom = explicitZoom ?? (sitePoints && sitePoints.length >= 3 ? 17.5 : zoomForPlaceType(place_type));

            mapRef.current.flyTo({
                center: [center.lng, center.lat],
                zoom,
                pitch: isSpecific ? 65 : 45,
                bearing: 0,
                duration: 1500,
                essential: true,
            });
        };
        window.addEventListener('luca:navigate', handler);
        window.addEventListener('site-location-change', handler);
        return () => {
            window.removeEventListener('luca:navigate', handler);
            window.removeEventListener('site-location-change', handler);
        };
    }, []);

    // ── Global 'F' Key listener to focus on selected POI (zoom map directly) ──
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'f' || e.key === 'F') {
                if (document.activeElement && document.activeElement.tagName === 'INPUT') return;

                const activePois = useAnalysisStore.getState().universalSelectedPois;
                const activeCenter = useAnalysisStore.getState().selectedPoiStreetCenter;

                let targetLoc: { lat: number, lng: number } | null = null;
                if (activeCenter) {
                    targetLoc = activeCenter;
                } else if (activePois && activePois.length > 0) {
                    targetLoc = activePois[0];
                }

                if (targetLoc && mapRef.current) {
                    mapRef.current.flyTo({
                        center: [targetLoc.lng, targetLoc.lat],
                        zoom: 18,
                        duration: 1200
                    });
                }
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [mapRef]);

    const mapLabelLanguage = useAnalysisStore(s => s.mapLabelLanguage);
    const hiddenNativePoiIds = useAnalysisStore(s => s.hiddenNativePoiIds);
    const incrementalTranslations = useAnalysisStore(s => s.incrementalTranslations);
    const addHiddenNativePoiIds = useAnalysisStore(s => s.addHiddenNativePoiIds);
    const addIncrementalTranslations = useAnalysisStore(s => s.addIncrementalTranslations);

    // Incremental translation scanner
    useEffect(() => {
        if (!mapRef.current || mapLabelLanguage !== 'en') return;
        const map = mapRef.current.getMap();
        
        const scanAndTranslate = async () => {
            if (!map.getLayer('luca-poi')) return;
            const features = map.queryRenderedFeatures({ layers: ['luca-poi'] });
            if (!features.length) return;

            // Always read fresh translations from store to avoid stale closure
            const currentTranslations = useAnalysisStore.getState().incrementalTranslations;

            const CJK_RE = /[\u3000-\u303f\u3040-\u309f\u30a0-\u30ff\uff00-\uff9f\u4e00-\u9faf\u3400-\u4dbf]/;
            const japaneseFeatures = features.filter((f: any) => {
                const name = f.properties?.name || '';
                return CJK_RE.test(name) && !currentTranslations[f.id || name];
            });

            if (japaneseFeatures.length === 0) return;

            const initialMetadata: Record<string | number, { name: string, geometry: any, properties: any }> = {};
            japaneseFeatures.forEach((f: any) => {
                const id = f.id || f.properties.name;
                try {
                    const geojson = f.toJSON();
                    initialMetadata[id] = {
                        name: f.properties.name,
                        geometry: geojson.geometry,
                        properties: f.properties
                    };
                } catch (err) {
                    console.warn('[Translation] Could not convert feature to GeoJSON:', f.id);
                }
            });
            
            if (Object.keys(initialMetadata).length === 0) return;
            addIncrementalTranslations(initialMetadata);

            const identifiersToHide = japaneseFeatures.flatMap((f: any) => {
                const out = [];
                if (f.id !== undefined) out.push(f.id);
                if (f.properties?.name) out.push(f.properties.name);
                return out;
            });

            if (identifiersToHide.length > 0) {
                addHiddenNativePoiIds(identifiersToHide as (string|number)[]);
            }

            const namesToTranslate = Array.from(new Set(japaneseFeatures.map((f: any) => f.properties.name)));
            const entities = namesToTranslate.map(name => ({ id: name, name }));

            try {
                const res = await fetch('/analysis/translate', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ entities, target_language: 'en' })
                });
                if (res.ok) {
                    const translated = await res.json();
                    const newTransMap: Record<string | number, { name: string, geometry: any, properties: any }> = {};
                    
                    translated.forEach((t: any) => {
                        if (t.names?.en) {
                            const translatedName = t.names.en;
                            // Read latest store state to avoid merging stale closure data
                            const latestCache = { ...useAnalysisStore.getState().incrementalTranslations, ...initialMetadata };
                            Object.entries(latestCache).forEach(([featId, data]) => {
                                if (data.properties.name === t.id) {
                                    newTransMap[featId] = {
                                        ...data,
                                        name: translatedName
                                    };
                                }
                            });
                        }
                    });
                    
                    if (Object.keys(newTransMap).length > 0) {
                        addIncrementalTranslations(newTransMap);
                    }
                }
            } catch (e) {
                console.error('[Incremental Translation] Error:', e);
            }
        };

        map.on('moveend', scanAndTranslate);
        map.on('zoomend', scanAndTranslate);
        const timer = setTimeout(scanAndTranslate, 2000);

        return () => {
            map.off('moveend', scanAndTranslate);
            map.off('zoomend', scanAndTranslate);
            clearTimeout(timer);
        };
    }, [mapLabelLanguage, addIncrementalTranslations, addHiddenNativePoiIds]); // incrementalTranslations deliberately excluded to prevent scan loop

    // Format translated POIs as GeoJSON
    const translatedGeoJSON = useMemo(() => {
        const translatedFeatures = Object.entries(incrementalTranslations).map(([_, data]) => ({
            type: 'Feature',
            geometry: data.geometry,
            properties: {
                ...data.properties,
                name: data.name
            }
        }));

        return { type: 'FeatureCollection', features: translatedFeatures };
    }, [incrementalTranslations]);

    // ── Three.js Custom Layer Logic ───────────────────────────────────────────
    useEffect(() => {
        if (!mapRef.current) return;
        const map = mapRef.current.getMap();
        if (!map) return;

        const modelOrigin: [number, number] = [initLng, initLat];
        const modelAltitude = 0;

        const modelAsMercatorCoordinate = mapboxgl.MercatorCoordinate.fromLngLat(
            modelOrigin,
            modelAltitude
        );

        layerOriginRef.current = modelAsMercatorCoordinate;

        const modelTransform = {
            translateX: modelAsMercatorCoordinate.x,
            translateY: modelAsMercatorCoordinate.y,
            translateZ: modelAsMercatorCoordinate.z,
            scale: modelAsMercatorCoordinate.meterInMercatorCoordinateUnits()
        };
        modelTransformRef.current = modelTransform;

        const customLayer: any = {
            id: 'luca-3d-model-layer',
            type: 'custom',
            renderingMode: '3d',
            onAdd: function (map: mapboxgl.Map, _gl: WebGLRenderingContext) {
                this.camera = new THREE.PerspectiveCamera();
                this.orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10000);
                this.scene = new THREE.Scene();

                const directionalLight = new THREE.DirectionalLight(0xffffff);
                directionalLight.position.set(0, -70, 100).normalize();
                this.scene.add(directionalLight);

                const directionalLight2 = new THREE.DirectionalLight(0xffffff);
                directionalLight2.position.set(0, 70, 100).normalize();
                this.scene.add(directionalLight2);

                this.renderer = new THREE.WebGLRenderer({
                    canvas: map.getCanvas(),
                    context: _gl,
                    antialias: true
                });

                this.renderer.autoClear = false;

                this.raycaster = new THREE.Raycaster();
                this.mouse = new THREE.Vector2();

                this.raycast = (point: { x: number, y: number }) => {
                    const canvas = map.getCanvas();
                    this.mouse.x = (point.x / canvas.clientWidth) * 2 - 1;
                    this.mouse.y = -(point.y / canvas.clientHeight) * 2 + 1;

                    const pitch = map.getPitch();
                    if (pitch === 0) {
                        this.raycaster.setFromCamera(this.mouse, this.orthoCamera);
                    } else {
                        this.raycaster.setFromCamera(this.mouse, this.camera);
                    }
                    // Filter out lights
                    const intersectable = this.scene.children.filter((c: any) => !(c instanceof THREE.Light));
                    const intersects = this.raycaster.intersectObjects(intersectable, true);

                    if (intersects.length > 0) {
                        // Find which model it belongs to
                        let obj = intersects[0].object;
                        while (obj.parent && obj.parent !== this.scene) {
                            obj = obj.parent;
                        }

                        // We store the model index in userData
                        const modelIndex = obj.userData.siteModelIndex;
                        const siteId = obj.userData.siteId;
                        if (siteId && modelIndex !== undefined) {
                            useAnalysisStore.getState().rotateSiteModel(siteId, modelIndex);
                        }
                        return true;
                    }
                    return false;
                };
            },
            render: function (_gl: WebGLRenderingContext, matrix: number[]) {
                const pitch = map.getPitch();

                if (pitch === 0) {
                    // --- PARALLEL PROJECTION (Orthographic) ---
                    const center = map.getCenter();
                    const zoom = map.getZoom();
                    const canvas = map.getCanvas();
                    const width = canvas.clientWidth;
                    const height = canvas.clientHeight;

                    const merc = mapboxgl.MercatorCoordinate.fromLngLat(center, 0);
                    const worldSize = 512 * Math.pow(2, zoom);

                    // Units correction: Three.js coordinates are relative to origin in meters.
                    // Mapbox zoom 0 world is 1 unit wide.
                    const unitsPerPixel = 1 / worldSize;

                    this.orthoCamera.left = -width * unitsPerPixel / (2 * modelTransform.scale);
                    this.orthoCamera.right = width * unitsPerPixel / (2 * modelTransform.scale);
                    this.orthoCamera.top = height * unitsPerPixel / (2 * modelTransform.scale);
                    this.orthoCamera.bottom = -height * unitsPerPixel / (2 * modelTransform.scale);
                    this.orthoCamera.updateProjectionMatrix();

                    const dx = (merc.x - layerOriginRef.current!.x) / modelTransform.scale;
                    const dy = (merc.y - layerOriginRef.current!.y) / modelTransform.scale;

                    this.orthoCamera.position.set(dx, -dy, 1000);
                    this.orthoCamera.lookAt(dx, -dy, 0);

                    this.renderer.resetState();
                    this.renderer.render(this.scene, this.orthoCamera);
                } else {
                    // --- PERSPECTIVE PROJECTION (Synchronized) ---
                    const m = new THREE.Matrix4().fromArray(matrix);
                    const l = new THREE.Matrix4()
                        .makeTranslation(
                            modelTransform.translateX,
                            modelTransform.translateY,
                            modelTransform.translateZ
                        )
                        .scale(
                            new THREE.Vector3(
                                modelTransform.scale,
                                -modelTransform.scale,
                                modelTransform.scale
                            )
                        );

                    this.camera.projectionMatrix = m.multiply(l);
                    this.renderer.resetState();
                    this.renderer.render(this.scene, this.camera);
                }
                map.triggerRepaint();
            },
            onRemove: function () {
                this.renderer.dispose();
            }
        };

        const tryAddLayer = () => {
            if (!map.isStyleLoaded()) {
                map.once('styledata', tryAddLayer);
                return;
            }
            if (!map.getLayer('luca-3d-model-layer')) {
                // Ensure the before-layer exists, otherwise append
                if (map.getLayer('luca-3d-buildings')) {
                    map.addLayer(customLayer, 'luca-3d-buildings');
                } else {
                    map.addLayer(customLayer);
                }
            }
        };
        tryAddLayer();

        // --- Crosshair Cursor Override ---
        const canvas = map.getCanvas();
        const preventCursorReset = () => { if (isDrawingSite) canvas.style.cursor = 'crosshair'; };

        if (isDrawingSite) {
            canvas.style.cursor = 'crosshair';
            map.on('mousemove', preventCursorReset);
        } else {
            canvas.style.cursor = '';
        }

        return () => {
            if (map.getLayer('luca-3d-model-layer')) map.removeLayer('luca-3d-model-layer');
            map.off('styledata', tryAddLayer);
            map.off('mousemove', preventCursorReset);
            canvas.style.cursor = '';
        };
    }, [mapRef.current, initLat, initLng, isDrawingSite]);



    useEffect(() => {
        if (!mapRef.current) return;
        const map = mapRef.current.getMap();
        const layer = map?.getLayer('luca-3d-model-layer') as any;
        if (!layer || !layer.scene) return;

        // Clear scene and tracking whenever models change (or site changes)
        // Keep lights
        const lights = layer.scene.children.filter((child: any) => child instanceof THREE.Light);
        layer.scene.clear();
        lights.forEach((l: any) => layer.scene.add(l));
        loadedModelUris.current.clear();

        siteModels.forEach((model: any, index: number) => {
            if (model.format === 'glb' || model.format === 'gltf') {
                loader.load(model.objectUrl, (gltf) => {
                    const layerOrigin = layerOriginRef.current;
                    const modelTransform = modelTransformRef.current;
                    if (!layerOrigin || !modelTransform) return;

                    const modelLoc = selectedSite?.center || { lat: initLat, lng: initLng };
                    const merc = mapboxgl.MercatorCoordinate.fromLngLat([modelLoc.lng, modelLoc.lat], 0);

                    const dx = (merc.x - layerOrigin.x) / modelTransform.scale;
                    const dy = (merc.y - layerOrigin.y) / modelTransform.scale;

                    // Mapping: Three.js X = dx, Three.js Y = -dy (due to scale), Three.js Z = altitude
                    gltf.scene.position.set(dx, -dy, 0);
                    gltf.scene.rotation.x = Math.PI / 2; // Face Up (Z)

                    // Apply rotation from store
                    const rotationDeg = model.rotation || 0;
                    gltf.scene.rotation.y = (rotationDeg * Math.PI) / 180;

                    // Auto-normalize scale (m vs mm detection)
                    const box = new THREE.Box3().setFromObject(gltf.scene);
                    const size = box.getSize(new THREE.Vector3());
                    const maxDim = Math.max(size.x, size.y, size.z);
                    if (maxDim > 500) {
                        gltf.scene.scale.setScalar(0.001);
                    }

                    // Store metadata for raycasting
                    gltf.scene.userData = { siteModelIndex: index, siteId: selectedSite?.id };

                    layer.scene.add(gltf.scene);
                    loadedModelUris.current.add(model.objectUrl);
                    map.triggerRepaint();
                });
            } else if (model.format === 'obj') {
                objLoader.load(model.objectUrl, (obj) => {
                    const layerOrigin = layerOriginRef.current;
                    const modelTransform = modelTransformRef.current;
                    if (!layerOrigin || !modelTransform) return;

                    const modelLoc = selectedSite?.center || { lat: initLat, lng: initLng };
                    const merc = mapboxgl.MercatorCoordinate.fromLngLat([modelLoc.lng, modelLoc.lat], 0);

                    const dx = (merc.x - layerOrigin.x) / modelTransform.scale;
                    const dy = (merc.y - layerOrigin.y) / modelTransform.scale;

                    obj.position.set(dx, -dy, 0);
                    obj.rotation.x = Math.PI / 2;

                    // Apply rotation from store
                    const rotationDeg = model.rotation || 0;
                    obj.rotation.y = (rotationDeg * Math.PI) / 180;

                    // Auto-normalize scale (m vs mm detection)
                    const box = new THREE.Box3().setFromObject(obj);
                    const size = box.getSize(new THREE.Vector3());
                    const maxDim = Math.max(size.x, size.y, size.z);
                    if (maxDim > 500) {
                        obj.scale.setScalar(0.001);
                    }

                    // Store metadata for raycasting
                    obj.userData = { siteModelIndex: index, siteId: selectedSite?.id };

                    layer.scene.add(obj);
                    loadedModelUris.current.add(model.objectUrl);
                    map.triggerRepaint();
                });
            }
        });
    }, [siteModels, loader, objLoader, selectedSite, initLat, initLng]);

    const [viewState, setViewState] = useState({
        latitude: initLat,
        longitude: initLng,
        zoom: initZoom,
        pitch: initPitch,
        bearing: 0
    });

    const anyModuleActive = activeRetailMode || roadAnalysisActive;

    // ── 2D/3D mode detection (safe here, after viewState declaration) ───────────


    useEffect(() => {
        if (mapRef.current) {
            const canvas = mapRef.current.getCanvas();
            if (canvas) {
                const finalCursor = (mapCursor === 'default' || !mapCursor) ? 'default' : mapCursor;
                canvas.style.cursor = finalCursor;
            }
        }
    }, [mapCursor, mapRef.current]);

    // ── Throttle ref for hex hover (80ms) — prevents queryRenderedFeatures on every frame ──
    const _hexHoverThrottle = useRef<number>(0);

    const handleMouseMove = useCallback((e: any) => {
        if (activeRetailMode && dragStart && e.originalEvent.shiftKey) {
            e.originalEvent.preventDefault();
            setDragCurrent({ lat: e.lngLat.lat, lng: e.lngLat.lng });
            return;
        }

        if (isDrawingSite) {
            setMousePos({ lat: e.lngLat.lat, lng: e.lngLat.lng });
        } else {
            if (mousePos) setMousePos(null);
        }

        // Throttle hex hover — queryRenderedFeatures is expensive; skip if <80ms since last call
        const now = performance.now();
        if (now - _hexHoverThrottle.current < 80) return;
        _hexHoverThrottle.current = now;

        if (e.point && mapRef.current) {
            const map = mapRef.current.getMap();
            
            if (hoveredHexData) setHoveredHexData(null);
        }
    }, [isDrawingSite, mousePos, activeRetailMode, dragStart]);

    const handleMouseDown = useCallback((e: any) => {
        if (activeRetailMode && e.originalEvent.shiftKey) {
            e.originalEvent.preventDefault();
            setDragStart({ lat: e.lngLat.lat, lng: e.lngLat.lng });
            setDragCurrent({ lat: e.lngLat.lat, lng: e.lngLat.lng });
        }
    }, [activeRetailMode]);

    const handleMouseUp = useCallback((e: any) => {
        if (activeRetailMode && dragStart && dragCurrent) {
            e.originalEvent.preventDefault();
            const box = {
                north: Math.max(dragStart.lat, dragCurrent.lat),
                south: Math.min(dragStart.lat, dragCurrent.lat),
                east: Math.max(dragStart.lng, dragCurrent.lng),
                west: Math.min(dragStart.lng, dragCurrent.lng)
            };
            setRetailSelectionBox(box);
            const poisInBox = lookupPois.filter(p =>
                p.lat <= box.north && p.lat >= box.south &&
                p.lng <= box.east && p.lng >= box.west
            );
            // Sync with universal selection system
            const universalPois = poisInBox.map(p => ({
                id: p.id || poiId(p.lat, p.lng),
                lat: p.lat,
                lng: p.lng,
                name: p.name || 'Selected POI'
            }));
            useAnalysisStore.getState().setUniversalSelectedPois(universalPois);

            setDragStart(null);
            setDragCurrent(null);
        }
    }, [activeRetailMode, dragStart, dragCurrent, lookupPois]);

    // ── NATIVE INTERACTION HOOK: MMB Panning ──
    // This hook manages the native Mapbox dragPan state to ensure MMB panning 
    // works even when standard react-map-gl props are toggled.
    useEffect(() => {
        if (!mapRef.current) return;
        const map = mapRef.current.getMap();
        if (!map) return;

        if (anyModuleActive && !isDrawingSite) {
            // When a module is active: LMB is for selection, MMB is for panning
            map.dragPan.enable({ mouseButton: 1 });
        } else {
            // When no module is active OR drawing a site: Reset to default LMB panning
            map.dragPan.enable({ mouseButton: 0 });
        }

        // Ensure standard rotation remains enabled on RMB (button 2)
        map.dragRotate.enable();
    }, [anyModuleActive, isDrawingSite, mapRef.current]);

    // ── Derive boundary from currentSitePoints if available ─────────────────────
    const displayBoundary = activeSiteBoundary ?? (currentSitePoints.length >= 3 ? currentSitePoints : null);
    const boundaryGeoJSON = displayBoundary ? pointsToGeoJSON(displayBoundary) : null;

    // Instrumentation for remote debugging
    const remoteLog = useCallback((message: string, data: any = {}) => {
        console.log(`[RemoteLog] ${message}`, data);
    }, []);


    // Close threshold: 30px radius (60px diameter) for touch, 15px for mouse
    const isTouchDevice = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
    
    const lastCloseTime = useRef(0);

    // Reliable polygon closing using Mapbox feature picking
    const tryClosePolygonWithFeatures = useCallback((screenPoint: { x: number; y: number }) => {
        if (!mapRef.current || !isDrawingSite || currentSitePoints.length < 3) return false;
        const map = mapRef.current.getMap();
        
        // 1. HIGH-PRECISION PICKING: Check specialized hit-target layer
        // We use an even larger bounding box (120px) to make tapping easier on mobile
        let features: any[] = [];
        if (map.getLayer('luca-first-vertex-hit-target')) {
            const pxRadius = 60; // 120px diameter
            features = map.queryRenderedFeatures(
                [
                    [screenPoint.x - pxRadius, screenPoint.y - pxRadius],
                    [screenPoint.x + pxRadius, screenPoint.y + pxRadius]
                ],
                { layers: ['luca-first-vertex-hit-target'] }
            );
        }

        if (features.length > 0) {
            remoteLog('Close-target hit via feature picking');
            finishDrawingSite();
            lastCloseTime.current = Date.now();
            return true;
        }

        // 2. DISTANCE FALLBACK: If picking failed (e.g. layer not rendered yet), 
        // check if tap is near the first vertex in coordinate space.
        // We allow closing with 2+ points if the tap is very close (fallback for triangles)
        if (currentSitePoints.length < 2) return false;
        
        const firstPt = currentSitePoints[0];
        const tapLngLat = map.unproject([screenPoint.x, screenPoint.y]);
        
        // Approx 60 meters threshold for "near" on mobile/desktop
        const dist = (turf as any).distance(
            turf.point([tapLngLat.lng, tapLngLat.lat]),
            turf.point([firstPt.lng, firstPt.lat]),
            { units: 'meters' }
        );

        if (dist < 60) {
            remoteLog('Close-target hit via distance fallback', { dist });
            finishDrawingSite();
            lastCloseTime.current = Date.now();
            return true;
        }

        return false;
    }, [isDrawingSite, currentSitePoints, finishDrawingSite, remoteLog]);

    // Note: handleMapClick handles taps on mobile via Mapbox's internal logic.
    // We keep this as a secondary listener for specific touch gestures if needed,
    // but the main closure logic is now shared in tryClosePolygonWithFeatures.
    const handleMapTouchStart = useCallback((e: any) => {
        if (!isDrawingSite) return;
        const touch = e.nativeEvent?.touches?.[0] || e.originalEvent?.touches?.[0];
        if (touch) {
            touchStartPos.current = { x: touch.clientX, y: touch.clientY };
        }
    }, [isDrawingSite]);

    const handleMapTouchEnd = useCallback((e: any) => {
        if (!isDrawingSite) return;
        
        // Native touch events from the container
        const touch = e.nativeEvent?.changedTouches?.[0] || e.originalEvent?.changedTouches?.[0];
        if (!touch || !mapRef.current) return;

        // Verify it was a tap, not a pan (movement < 10px)
        if (touchStartPos.current) {
            const dx = touch.clientX - touchStartPos.current.x;
            const dy = touch.clientY - touchStartPos.current.y;
            const moveDist = Math.sqrt(dx * dx + dy * dy);
            if (moveDist > 10) return; // It was a pan
        }
        
        const map = mapRef.current.getMap();
        const canvas = map.getCanvas();
        const rect = canvas.getBoundingClientRect();
        const point = { x: touch.clientX - rect.left, y: touch.clientY - rect.top };
        
        // Try to close first (if 2+ points)
        if (currentSitePoints.length >= 2 && tryClosePolygonWithFeatures(point)) {
            remoteLog('Polygon closed via direct touch listener');
            lastCloseTime.current = Date.now();
            if (e.cancelable) e.preventDefault();
            return;
        }

        // If we didn't close, treat it as a point addition
        const lngLat = map.unproject([point.x, point.y]);
        remoteLog('Adding site point via touch', lngLat);
        addSitePoint({ lat: lngLat.lat, lng: lngLat.lng });
        lastCloseTime.current = Date.now(); 
        
        if (e.cancelable) e.preventDefault();
    }, [isDrawingSite, currentSitePoints.length, mapRef, tryClosePolygonWithFeatures, remoteLog, addSitePoint]);

    const handleMapClick = useCallback((e: any) => {
        // Prevent double-firing if we just closed or added via touch
        const delta = Date.now() - lastCloseTime.current;
        if (delta < 300) {
            return;
        }
        
        if (!mapRef.current) return;
        const map = mapRef.current.getMap();


        if (isDrawingSite) {
            remoteLog('handleMapClick (drawing)', { pt: e.point, lngLat: e.lngLat });
            
            // Try to close first
            const screenPoint = e.point || map.project(e.lngLat);
            if (tryClosePolygonWithFeatures(screenPoint)) {
                remoteLog('Polygon closed via click');
                return;
            }
            
            // Otherwise add point
            remoteLog('Adding site point', e.lngLat);
            addSitePoint({ lat: e.lngLat.lat, lng: e.lngLat.lng });
            return;
        }

        // ── POI ANALYTICS MODE — geographic Overpass query, zoom-independent ──
        if (activeModule === 'poi_analytics') {
            const lat = e.lngLat.lat;
            const lng = e.lngLat.lng;

            // Save pin coords so radius ring renders immediately
            useAnalysisStore.getState()._setPoiAnalyticsPinCoords({ lat, lng });

            // Clear stale features & signal loading to panel
            (useAnalysisStore.getState() as any)._setPoiAnalyticsFeatures([]);
            window.dispatchEvent(new CustomEvent('luca:poi-analytics-data', {
                detail: { lat, lng, features: [], loading: true }
            }));

            // ── GROUP MAP — OSM tag values → display groups ──────────────────
            const GROUP_MAP: Array<{ id: string; color: string; tags: string[] }> = [
                { id: 'food_drink',            color: '#f59e0b', tags: ['restaurant','cafe','bar','pub','fast_food','bakery','ice_cream','food_court','biergarten','canteen'] },
                { id: 'retail',                color: '#a855f7', tags: ['shop','clothes','convenience','supermarket','electronics','books','hardware','florist','jewellery','optician','shoes','toys','department_store','mall','boutique','kiosk','art','craft','stationery','gift','mobile_phone'] },
                { id: 'services',              color: '#3b82f6', tags: ['bank','atm','laundry','hairdresser','beauty','car_repair','hotel','motel','guest_house','post_office','car_wash','dry_cleaning','travel_agency','bureau_de_change'] },
                { id: 'culture_entertainment', color: '#10b981', tags: ['museum','theatre','cinema','gallery','library','arts_centre','nightclub','music_venue','casino','escape_game','bowling_alley','amusement_arcade'] },
                { id: 'health',                color: '#ef4444', tags: ['hospital','clinic','dentist','pharmacy','fitness_centre','spa','doctors','veterinary','physiotherapist','optometrist'] },
                { id: 'education',             color: '#06b6d4', tags: ['school','university','college','kindergarten','language_school','music_school','driving_school','research_institute'] },
                { id: 'commercial_office',     color: '#0f766e', tags: ['office','commercial','building','coworking','business_center','agency','company'] },
            ];

            const classifyTag = (tagVal: string): { groupId: string; color: string } => {
                const v = tagVal.toLowerCase();
                for (const g of GROUP_MAP) {
                    if (g.tags.some(t => v === t || v.includes(t))) {
                        return { groupId: g.id, color: g.color };
                    }
                }
                return { groupId: 'other', color: 'rgba(255,255,255,0.4)' };
            };

            // ── BACKEND POI QUERY — fixed 600m geographic radius ────────────────
            // Uses the backend OSMnx API which is zoom-independent and cached.
            const radiusKm = 0.6;
            
            fetch(`/analysis/pois/area?lat=${lat}&lng=${lng}&radius_km=${radiusKm}`)
            .then(r => {
                if (!r.ok) throw new Error(`Backend API ${r.status}`);
                return r.json();
            })
            .then((data: any) => {
                const results: any[] = data.results || [];
                const seen = new Set<string>();
                
                const mappedFeatures = results
                    .filter(el => {
                        if (seen.has(el.id)) return false;
                        seen.add(el.id);
                        return el.coords && el.coords.lat != null && el.coords.lng != null;
                    })
                    .map(el => {
                        const primaryTag = el.type || 'other';
                        const { groupId, color } = classifyTag(primaryTag);
                        return {
                            id: el.id,
                            name: el.name || 'Unknown',
                            type: primaryTag,
                            category: primaryTag,
                            maki: primaryTag,
                            lat: el.coords.lat as number,
                            lng: el.coords.lng as number,
                            groupId,
                            color,
                            ownership: el.ownership || 'independent',
                            website: el.website || '',
                        };
                    });

                (useAnalysisStore.getState() as any)._setPoiAnalyticsFeatures(mappedFeatures);
                window.dispatchEvent(new CustomEvent('luca:poi-analytics-data', {
                    detail: { lat, lng, features: mappedFeatures, loading: false }
                }));
            })
            .catch((err: any) => {
                console.error('[POI Analytics] Backend POI query failed:', err);
                window.dispatchEvent(new CustomEvent('luca:poi-analytics-data', {
                    detail: { lat, lng, features: [], loading: false, error: true }
                }));
            });

            return;
        }






        // ── CENSUS TRACT INSPECTION — click to see income and stats ──
        let tractFeatures: any[] = [];
        if (map.getLayer('layer-census-tracts-fill')) {
            tractFeatures = map.queryRenderedFeatures(e.point, { layers: ['layer-census-tracts-fill'] });
        }
        if (tractFeatures.length > 0) {
            const f = tractFeatures[0];
            const p = f.properties ?? {};
            console.log('[TractInspector] Tapped tract:', p.GEOID, 'Income:', p.income);
            setTractClickCoords({ lat: e.lngLat.lat, lng: e.lngLat.lng });
            useAnalysisStore.getState().setSelectedTract({
                geoid: p.GEOID || p.geoid,
                income: Number(p.income) || 0,
                name: p.NAMELSAD || p.name || 'Boston Neighborhood',
                commercial_count: p.commercial_pois || 0
            });
            return;
        }

        // ── SITE-BASED INTERACTION SUPPRESSION ──────────────────────────────────
        // If the click is inside a saved site boundary, we "account for it" but
        // suppress standard feature interaction (not interactable).
        if (displayBoundary && displayBoundary.length >= 3) {
            try {
                const poly = pointsToGeoJSON(displayBoundary);
                const isInside = (turf as any).booleanPointInPolygon([e.lngLat.lng, e.lngLat.lat], poly);
                if (isInside) {
                    console.log("[Map Interaction] Suppressing click inside site boundary.");
                    // Still dispatch 'element-selected' as null to clear other highlights
                    window.dispatchEvent(new CustomEvent('luca:element-selected', { detail: null }));
                    return; 
                }
            } catch (err) {
                console.warn("[Interaction] Boundary check failed", err);
            }
        }

        // ── UNIVERSAL FEATURE SCAN ─────────────────────────────────────────────
        // Query ALL rendered features. Classify by layer ID (reliable) not
        // source-layer (f['source-layer'] is undefined in Mapbox GL JS — use f.sourceLayer).
        const allFeatures: any[] = map.queryRenderedFeatures(e.point);


        // Classify by our known layer IDs — these are always populated
        let type: 'building' | 'road' | 'poi' | 'point' = 'point';
        let name = 'Urban Element';
        let feat: any = null;

        // ── Retail Walkshed Dot Check ──
        const walkshedDot = allFeatures.find(f => f.layer?.id === 'retail-walkshed-dots');
        if (walkshedDot && activeRetailMode) {
            const index = walkshedDot.properties?.index;
            if (index !== undefined) {
                const store = useAnalysisStore.getState();
                store.setActiveRetailGSVDotIndex(index);
                if (walkshedDot.properties.lat !== undefined && walkshedDot.properties.lng !== undefined) {
                    store.setSelectedGSVPoint({
                        lat: walkshedDot.properties.lat,
                        lng: walkshedDot.properties.lng,
                        heading: walkshedDot.properties.angle || 0
                    });
                }
                return;
            }
        }



        // ── Selection Focus H3 Logic ─────────────────────────────────────────────

        const currentScale = useAnalysisStore.getState().activeScale;
        const resMap = { 'building': 12, 'neighborhood': 11, 'city': 8, 'global': 5 };
        const resolution = (resMap as any)[currentScale] || 11;

        for (const f of allFeatures) {
            const layerId: string = f.layer?.id ?? '';
            if (layerId === 'luca-poi' || layerId === 'luca-3d-buildings' || layerId === 'luca-roads') {
                feat = f;
                if (layerId === 'luca-poi') type = 'poi';
                else if (layerId === 'luca-3d-buildings') type = 'building';
                else if (layerId === 'luca-roads') type = 'road';
                
                name = f.properties?.name ?? f.properties?.Name ?? 'Urban Element';

                // Calculate priority H3 index for this selection
                try {
                    import('h3-js').then(h3 => {
                        const cellId = h3.latLngToCell(e.lngLat.lat, e.lngLat.lng, resolution);
                        console.log(`[H3 Selection] Click at [${e.lngLat.lat}, ${e.lngLat.lng}] -> Cell ${cellId} at Res ${resolution}`);
                        useAnalysisStore.getState().setH3Index(cellId, true);
                    });
                } catch (e) {
                    console.warn('[H3] Selection calculation failed', e);
                }

                break;
            }
        }



        if (feat) {
            // ── POI selection — universal, toggles in/out of multi-selection ───
            if (type === 'poi') {
                const id = poiId(e.lngLat.lat, e.lngLat.lng);
                const poi: SelectedPoi = {
                    id,
                    lat: e.lngLat.lat,
                    lng: e.lngLat.lng,
                    name,
                    featureId: feat.id ?? undefined,
                };
                // Shift+click → add to multi-selection (toggle); plain click → replace
                if (shiftHeldRef.current) {
                    toggleUniversalPoi(poi);
                } else {
                    clearUniversalPois();
                    toggleUniversalPoi(poi);
                }

                // Retail-mode specific behaviour (only when running)
                if (activeRetailMode && retailStep === 'running') {
                    addActiveRetailSample({ lat: e.lngLat.lat, lng: e.lngLat.lng, name });
                    setSelectedPoiStreetCenter({ lat: e.lngLat.lat, lng: e.lngLat.lng });
                }

                // Still fire the event for non-store subscribers (UrbanAnalysisLab, LucaLookup)
                window.dispatchEvent(new CustomEvent('luca:element-selected', {
                    detail: { type: 'poi', name, properties: feat.properties, coords: { lat: e.lngLat.lat, lng: e.lngLat.lng } },
                }));
                return;
            }

            // ── Road selection ──────────────────────────────────────────────
            if (type === 'road') {
                const roadName = feat.properties?.name || null;
                selectedRoadName.current = roadName;
                setSelectedRoadNameState(roadName);
            }

            window.dispatchEvent(new CustomEvent('luca:element-selected', {
                detail: { type, name, properties: feat.properties, coords: { lat: e.lngLat.lat, lng: e.lngLat.lng } }
            }));
        } else {
            // Empty-space click — clear selections
            const modelLayer = map.getLayer('luca-3d-model-layer') as any;
            if (modelLayer?.raycast?.(e.point)) return;

            if (selectedBuildingFeatId.current !== null) {
                try { map.setFeatureState({ source: 'composite', sourceLayer: 'building', id: selectedBuildingFeatId.current }, { selected: false }); } catch (_) { }
                selectedBuildingFeatId.current = null;
            }
            selectedRoadName.current = null;
            setSelectedRoadNameState(null);
            clearUniversalPois();
            window.dispatchEvent(new CustomEvent('luca:element-selected', { detail: null }));
        }

        // Interaction tracing
        const osmFeature = allFeatures.find((f: any) => f.source === 'composite');
        addTrace({
            elementType: osmFeature?.layer?.['source-layer'] || 'landuse',
            coords: [e.lngLat.lng, e.lngLat.lat],
            osmId: String(osmFeature?.id || 'unknown')
        });
    }, [isDrawingSite, addSitePoint, currentSitePoints, mapRef, finishDrawingSite, addTrace,
        activeRetailMode, retailStep, addActiveRetailSample, setSelectedPoiStreetCenter,
        setSelectedRoadNameState, toggleUniversalPoi, clearUniversalPois, displayBoundary,
        tryClosePolygonWithFeatures, remoteLog]);

    // Enforce cursor on map canvas during drawing
    useEffect(() => {
        if (!mapRef.current) return;
        const canvas = mapRef.current.getMap().getCanvas();
        if (isDrawingSite) {
            canvas.style.cursor = 'crosshair';
        } else {
            canvas.style.cursor = mapCursor || 'default';
        }
    }, [isDrawingSite, mapCursor, mapRef]);

    return (
        <div
            style={{
                width: '100%',
                height: '100%',
                background: '#000',
                position: 'relative',
                overflow: 'hidden',
            }}
        >
            <Map
                {...viewState}
                onMove={evt => {
                    setViewState(evt.viewState);
                    // Stabilize pitch updates to prevent excessive layer re-renders
                    if (Math.abs(evt.viewState.pitch - lastPitchRef.current) > 1.5) {
                        setCurrentPitch(evt.viewState.pitch);
                        lastPitchRef.current = evt.viewState.pitch;
                    }
                    onViewStateChange?.(evt.viewState);
                }}
                ref={mapRef}
                mapStyle="mapbox://styles/mapbox/dark-v11"
                projection={{ name: 'globe' }}
                mapboxAccessToken={import.meta.env.VITE_MAPBOX_TOKEN}
                boxZoom={false}
                dragPan={true}
                dragRotate={true}
                onMouseDown={handleMouseDown}
                onMouseUp={handleMouseUp}
                onMouseMove={handleMouseMove}
                onClick={handleMapClick}
                onDblClick={isDrawingSite ? () => finishDrawingSite() : undefined}
                doubleClickZoom={!isDrawingSite}
                onTouchStart={isDrawingSite ? handleMapTouchStart : undefined}
                onTouchEnd={isDrawingSite ? handleMapTouchEnd : undefined}
                onDragStart={() => onCursorChange?.('grabbing')}
                onDragEnd={() => onCursorChange?.('default')}
                onRotateStart={() => onCursorChange?.('crosshair')}
                onRotateEnd={() => onCursorChange?.('default')}
                onPitchStart={() => onCursorChange?.('crosshair')}
                onPitchEnd={() => onCursorChange?.('default')}
                cursor={(mapCursor === 'default' || !mapCursor) ? 'default' : mapCursor}
                style={{ cursor: (mapCursor === 'default' || !mapCursor) ? 'default' : mapCursor }}
            >
                {/* ── Building massing highlight — bright blue fill-extrusion on selected building ── */}
                {/* feature-state 'selected' drives both layers; line outline removed */}
                <MapLayer
                    id="luca-building-highlight"
                    type="fill-extrusion"
                    source="composite"
                    source-layer="building"
                    filter={['==', 'extrude', 'true'] as any}
                    minzoom={12}
                    paint={{
                        'fill-extrusion-color': [
                            'case',
                            ['boolean', ['feature-state', 'selected'], false],
                            '#38bdf8',
                            'rgba(0,0,0,0)'
                        ] as any,
                        'fill-extrusion-height': ['get', 'height'],
                        'fill-extrusion-base': ['get', 'min_height'],
                        'fill-extrusion-opacity': 0.72,
                        'fill-extrusion-vertical-gradient': true,
                    }}
                />

                {/* ── Road highlight overlay ── */}
                <MapLayer
                    id="luca-road-highlight"
                    type="line"
                    source="composite"
                    source-layer="road"
                    paint={{
                        'line-color': '#38bdf8',
                        'line-width': selectedRoadNameState ? 4 : 0,
                        'line-opacity': 0.85
                    }}
                    filter={['==', ['get', 'name'], selectedRoadNameState || '___NONE___']}
                    layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                />


                {/* ── Retail Selection Bounding Box (Live Drag & Completed) ── */}
                {(dragStart && dragCurrent) || retailSelectionBox ? (
                    <MapSource id="retail-selection" type="geojson" data={{
                        type: 'Feature',
                        properties: {},
                        geometry: {
                            type: 'Polygon',
                            coordinates: (() => {
                                const box = (dragStart && dragCurrent) ? {
                                    north: Math.max(dragStart.lat, dragCurrent.lat),
                                    south: Math.min(dragStart.lat, dragCurrent.lat),
                                    east: Math.max(dragStart.lng, dragCurrent.lng),
                                    west: Math.min(dragStart.lng, dragCurrent.lng)
                                } : retailSelectionBox!;
                                return [[
                                    [box.west, box.north],
                                    [box.east, box.north],
                                    [box.east, box.south],
                                    [box.west, box.south],
                                    [box.west, box.north] // close
                                ]];
                            })()
                        }
                    }}>
                        <MapLayer
                            id="retail-selection-fill"
                            type="fill"
                            paint={{ 'fill-color': '#ffffff', 'fill-opacity': 0.05 }}
                        />
                        <MapLayer
                            id="retail-selection-line"
                            type="line"
                            paint={{
                                'line-color': '#ffffff',
                                'line-width': 2,
                                'line-dasharray': [2, 2]
                            }}
                        />
                    </MapSource>
                ) : null}

                {/* ── Tick Button for Retail Selection ── */}
                {retailSelectionBox && !dragStart && (
                    <Marker longitude={retailSelectionBox.east} latitude={retailSelectionBox.north} anchor="bottom-left">
                        <div style={{
                            padding: 8, background: '#fff', borderRadius: '50%',
                            boxShadow: '0 4px 12px rgba(0,0,0,0.3)', cursor: 'pointer',
                            pointerEvents: 'auto', display: 'flex', transform: 'translate(10px, -10px)'
                        }} onClick={(e) => {
                            e.stopPropagation();
                            useAnalysisStore.getState().setRetailStep('configuring');
                            window.dispatchEvent(new CustomEvent('luca:retail-selected'));
                        }}>
                            <Check size={18} color="#000" />
                        </div>
                    </Marker>
                )}

                {/* ── Lookup POIs Rendered for Retail Mode ── */}
                {activeRetailMode && lookupPois.map((poi, idx) => {
                    const isActive = activeRetailSamples.some(p => Math.abs(p.lat - poi.lat) < 0.0001 && Math.abs(p.lng - poi.lng) < 0.0001);
                    const isCached = cachedPoiIdsByProximity.has(poi.id);
                    return (
                        <Marker key={poi.id || idx} longitude={poi.lng} latitude={poi.lat} anchor="center">
                            <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                {/* Persistent Cache Glow */}
                                {isCached && !isActive && (
                                    <div style={{
                                        position: 'absolute', width: 28, height: 28, borderRadius: '50%',
                                        background: 'rgba(76, 217, 100, 0.2)',
                                        boxShadow: '0 0 12px rgba(76, 217, 100, 0.4)',
                                        animation: 'poiPulse 2.5s ease-out infinite',
                                        pointerEvents: 'none',
                                    }} />
                                )}
                                <div style={{
                                    width: isActive ? 14 : 9,
                                    height: isActive ? 14 : 9,
                                    backgroundColor: isActive ? '#fff' : (isCached ? '#4CD964' : 'rgba(255,255,255,0.75)'),
                                    borderRadius: '50%',
                                    boxShadow: isActive
                                        ? '0 0 0 6px rgba(255,255,255,0.2), 0 0 18px rgba(255,255,255,0.6)'
                                        : isCached
                                            ? '0 0 8px rgba(76, 217, 100, 0.6)'
                                            : '0 0 6px rgba(255,255,255,0.4)',
                                    cursor: 'pointer',
                                    transition: 'all 0.2s ease',
                                    outline: isActive ? '2px solid rgba(255,255,255,0.8)' : (isCached ? '1.5px solid rgba(76, 217, 100, 0.5)' : '1px solid rgba(255,255,255,0.35)'),
                                    outlineOffset: isActive ? '3px' : '1px',
                                }} title={poi.name} />
                            </div>
                        </Marker>
                    );
                })}

                {/* ── Retail Walkshed Preview (visible during configuration, analysis, and city estimate) ── */}
                {retailWalkshedPreview && (activeRetailMode || activeModule === 'ground_floor_porosity' || !!gisData?.income_polygons) && (
                    <MapSource id="retail-walkshed" type="geojson" data={retailWalkshedPreview}>
                        <MapLayer
                            id="retail-walkshed-polygon"
                            type="line"
                            filter={['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]]}
                            paint={{
                                'line-color': '#00e5ff',
                                'line-width': 3,
                                'line-dasharray': [2, 2],
                                'line-opacity': 0.8,
                            }}
                        />
                        <MapLayer
                            id="retail-walkshed-line"
                            type="line"
                            filter={['==', ['geometry-type'], 'LineString']}
                            paint={{
                                'line-color': '#3b82f6',
                                'line-width': 4,
                                'line-opacity': 0.6,
                            }}
                            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                        />
                        {/* Fallback/Default Sampling Points */}
                        <MapLayer
                            id="retail-walkshed-sample-points"
                            type="circle"
                            filter={['all', ['==', '$type', 'Point'], ['==', 'type', 'sample_point'], ['!=', 'module', 'color_analysis']]}
                            paint={{
                                'circle-radius': 4,
                                'circle-color': '#ff3b30',
                                'circle-stroke-width': 1.5,
                                'circle-stroke-color': '#ffffff',
                                'circle-opacity': 0.7,
                            }}
                        />
                    </MapSource>
                )}








                {/* ── POI Street Highlight — blue ring on the road network within 10km of selected POI ── */}
                {(() => {
                    if (!selectedPoiStreetCenter || !activeRetailMode) return null;

                    // Build a ~10km GeoJSON circle polygon (64-point approximation)
                    const { lat, lng } = selectedPoiStreetCenter;
                    const R = 6371000; // earth radius metres
                    const radiusM = 10000;
                    const pts: [number, number][] = [];
                    for (let i = 0; i <= 64; i++) {
                        const angle = (i / 64) * 2 * Math.PI;
                        const dLat = (radiusM * Math.cos(angle)) / R * (180 / Math.PI);
                        const dLng = (radiusM * Math.sin(angle)) / R * (180 / Math.PI) / Math.cos(lat * Math.PI / 180);
                        pts.push([lng + dLng, lat + dLat]);
                    }
                    const circleGeoJSON: GeoJSON.FeatureCollection = {
                        type: 'FeatureCollection',
                        features: [{
                            type: 'Feature',
                            geometry: { type: 'Polygon', coordinates: [pts] },
                            properties: {}
                        }]
                    };

                    return (
                        <MapSource id="poi-street-clip" type="geojson" data={circleGeoJSON}>
                            {/* Faint fill so user can see the 10km zone */}
                            <MapLayer
                                id="poi-street-clip-fill"
                                type="fill"
                                paint={{
                                    'fill-color': '#0A84FF',
                                    'fill-opacity': 0.05,
                                }}
                            />
                            {/* Dashed boundary ring */}
                            <MapLayer
                                id="poi-street-clip-ring"
                                type="line"
                                paint={{
                                    'line-color': '#0A84FF',
                                    'line-width': 1.5,
                                    'line-opacity': 0.4,
                                    'line-dasharray': [3, 3],
                                }}
                                layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                            />
                        </MapSource>
                    );
                })()}

                {/* ── Blue road highlight within 10km of selected POI ── */}
                {selectedPoiStreetCenter && activeRetailMode && (
                    <MapLayer
                        id="poi-road-highlight"
                        type="line"
                        source="composite"
                        source-layer="road"
                        filter={[
                            'within',
                            (() => {
                                const { lat, lng } = selectedPoiStreetCenter;
                                const R = 6371000;
                                const radiusM = 10000;
                                const pts: [number, number][] = [];
                                for (let i = 0; i <= 64; i++) {
                                    const angle = (i / 64) * 2 * Math.PI;
                                    const dLat = (radiusM * Math.cos(angle)) / R * (180 / Math.PI);
                                    const dLng = (radiusM * Math.sin(angle)) / R * (180 / Math.PI) / Math.cos(lat * Math.PI / 180);
                                    pts.push([lng + dLng, lat + dLat]);
                                }
                                return { type: 'Polygon', coordinates: [pts] };
                            })()
                        ] as any}
                        paint={{
                            'line-color': '#0A84FF',
                            'line-width': [
                                'interpolate', ['linear'], ['zoom'],
                                10, 1.5,
                                14, 3,
                                18, 5,
                            ],
                            'line-opacity': 0.85,
                            'line-blur': 0.5,
                        }}
                        layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                    />
                )}


                {/* ── City Archive Progress Overlay ── */}
                {(() => {
                    const status = cityArchiveStatus;
                    if (!status) return null;

                    return (
                        <>
                            {/* City Boundary */}
                            {status.city_boundary_geojson && (
                                <MapSource id="city-boundary-source" type="geojson" data={status.city_boundary_geojson}>
                                    <MapLayer
                                        id="city-boundary-outline"
                                        type="line"
                                        paint={{
                                            'line-color': '#00ffcc',
                                            'line-width': 2,
                                            'line-opacity': 0.8,
                                            'line-dasharray': [2, 1]
                                        }}
                                    />
                                    <MapLayer
                                        id="city-boundary-fill"
                                        type="fill"
                                        paint={{
                                            'fill-color': '#00ffcc',
                                            'fill-opacity': 0.03
                                        }}
                                    />
                                </MapSource>
                            )}

                            {/* Floating Progress Bar Card */}
                            <div style={{
                                position: 'absolute',
                                bottom: 100,
                                left: '50%',
                                transform: 'translateX(-50%)',
                                width: 340,
                                background: 'rgba(10, 10, 10, 0.85)',
                                backdropFilter: 'blur(20px) saturate(180%)',
                                borderRadius: 16,
                                padding: '16px 20px',
                                border: '1px solid rgba(0, 255, 204, 0.2)',
                                boxShadow: '0 24px 48px rgba(0,0,0,0.5)',
                                zIndex: 2000,
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 12,
                                animation: 'slideUp 0.6s cubic-bezier(0.23, 1, 0.32, 1)'
                            }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <div style={{ fontSize: 11, fontWeight: 800, color: '#fff', letterSpacing: '0.1em' }}>
                                        CITY-WIDE ARCHIVE
                                    </div>
                                    <div style={{ 
                                        fontSize: 9, 
                                        fontWeight: 900, 
                                        padding: '2px 6px', 
                                        borderRadius: 4,
                                        background: status.status === 'completed' ? 'rgba(0, 255, 150, 0.2)' : 'rgba(0, 255, 204, 0.2)',
                                        color: status.status === 'completed' ? '#00ff96' : '#00ffcc'
                                    }}>
                                        {status.status.toUpperCase()}
                                    </div>
                                </div>

                                <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', lineHeight: 1.4, fontWeight: 500 }}>
                                    {status.status === 'completed' 
                                        ? `Analysis complete for ${status.total_tracts} census tracts.`
                                        : `Processing Boston Tract ${status.current_geoid || '...'} (${status.completed_tracts}/${status.total_tracts})`}
                                </div>

                                <div style={{ height: 6, width: '100%', background: 'rgba(255,255,255,0.1)', borderRadius: 3, overflow: 'hidden' }}>
                                    <div style={{ 
                                        height: '100%', 
                                        width: `${(status.progress * 100).toFixed(1)}%`, 
                                        background: 'linear-gradient(90deg, #00d2ff 0%, #00ffcc 100%)',
                                        transition: 'width 0.8s cubic-bezier(0.4, 0, 0.2, 1)',
                                        boxShadow: '0 0 10px rgba(0, 255, 204, 0.4)'
                                    }} />
                                </div>

                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, color: 'rgba(255,255,255,0.4)', fontWeight: 700 }}>
                                    <span>{ (status.progress * 100).toFixed(0) }% COMPLETE</span>
                                    <span>{status.completed_tracts} / {status.total_tracts} TRACTS</span>
                                </div>
                            </div>
                        </>
                    );
                })()}


                {/* 3D Buildings */}
                {useMemo(() => {
                    const focus = (hasDetected && !hypothesisMinimized)
                        ? { lat: detectedLoc!.lat!, lng: detectedLoc!.lng! }
                        : (navLocation || undefined);
                    return <MapLayer {...BUILDINGS_LAYER(currentPitch, focus)} />;
                }, [currentPitch, hasDetected, hypothesisMinimized, detectedLoc, navLocation])}

                {/* Always-on roads — subtle, no distinct colour, interactive. Becomes blue radial highlight when logistics module active */}
                {useMemo(() => (
                    <MapLayer {...getRoadsLayer(currentPitch)} />
                ), [currentPitch])}

                {(() => {
                    const ids = [
                        ...universalSelectedPois.filter(p => p.featureId != null).map(p => p.featureId!),
                        ...hiddenNativePoiIds
                    ];
                    let suppress = makePoiSuppressFilter(ids as (string | number)[]);
                    
                    // In Porosity mode, filter native POIs to only show relevant categories
                    if (activeLabMode === 'porosity') {
                        const categories = [
                            'shop', 'food_and_drink', 'commercial', 'education', 
                            'medical', 'government', 'museum', 'theatre', 'cinema', 'gallery'
                        ];
                        const categoryFilter = ['in', ['get', 'class'], ['literal', categories]];
                        suppress = suppress ? ['all', suppress, categoryFilter] : categoryFilter;
                    }

                    // In POI Analytics mode with a category selected, dim non-matching POIs
                    if (isPOIAnalytics && selectedPoiCategory) {
                        // Map our group IDs back to Mapbox class values
                        const ANALYTICS_CLASS_MAP: Record<string, string[]> = {
                            food_drink: ['food_and_drink', 'restaurant', 'cafe', 'bar', 'fast_food', 'bakery', 'ice_cream'],
                            retail: ['shop', 'clothing', 'convenience', 'supermarket', 'pharmacy', 'electronics', 'bookstore', 'hardware'],
                            services: ['bank', 'atm', 'laundry', 'beauty', 'barbershop', 'car_repair', 'hotel'],
                            culture_entertainment: ['museum', 'theatre', 'cinema', 'gallery', 'library', 'arts_centre', 'nightclub', 'music'],
                            health: ['hospital', 'clinic', 'dentist', 'pharmacy', 'fitness', 'spa', 'medical'],
                            education: ['school', 'university', 'college', 'kindergarten', 'education'],
                        };
                        const allowedClasses = ANALYTICS_CLASS_MAP[selectedPoiCategory] || [];
                        if (allowedClasses.length > 0) {
                            const catFilter = ['in', ['get', 'class'], ['literal', allowedClasses]];
                            suppress = suppress ? ['all', suppress, catFilter] : catFilter as any;
                        }
                    }

                    if (!showPOIs) return null;
                    return (
                        <MapLayer
                            {...getPoiLayer(currentPitch)}
                            {...(suppress ? { filter: suppress as any } : {})}
                        />
                    );
                })()}


                {/* ── POI Analytics: radius ring + category dim/highlight ── */}
                {isPOIAnalytics && (() => {
                    const pinCoords = poiAnalyticsPinCoords;
                    if (!pinCoords) return null;
                    // Build radius circle geometry (~600m)
                    const R = 6371000;
                    const radiusM = 600;
                    const circlePts: [number,number][] = [];
                    for (let i = 0; i <= 64; i++) {
                        const angle = (i / 64) * 2 * Math.PI;
                        const dLat = (radiusM * Math.cos(angle)) / R * (180 / Math.PI);
                        const dLng = (radiusM * Math.sin(angle)) / R * (180 / Math.PI) / Math.cos(pinCoords.lat * Math.PI / 180);
                        circlePts.push([pinCoords.lng + dLng, pinCoords.lat + dLat]);
                    }
                    const circleGeoJSON = { type: 'FeatureCollection', features: [{
                        type: 'Feature', geometry: { type: 'Polygon', coordinates: [circlePts] }, properties: {}
                    }]};
                    return (
                        <MapSource id="poi-analytics-radius" type="geojson" data={circleGeoJSON as any}>
                            <MapLayer id="poi-analytics-radius-fill" type="fill" paint={{'fill-color': '#a855f7', 'fill-opacity': 0.04}} />
                            <MapLayer id="poi-analytics-radius-ring" type="line" paint={{'line-color': '#a855f7', 'line-width': 1.5, 'line-opacity': 0.5, 'line-dasharray': [3, 2]}} layout={{'line-cap': 'round', 'line-join': 'round'}} />
                        </MapSource>
                    );
                })()}

                {/* ── POI Analytics: colored dot markers for each scanned POI ── */}
                {isPOIAnalytics && poiAnalyticsFeatures && poiAnalyticsFeatures.length > 0 && (() => {
                    const geoJSON: GeoJSON.FeatureCollection = {
                        type: 'FeatureCollection',
                        features: poiAnalyticsFeatures.map(f => ({
                            type: 'Feature' as const,
                            geometry: { type: 'Point' as const, coordinates: [f.lng, f.lat] },
                            properties: {
                                name: f.name,
                                groupId: f.groupId,
                                color: poiViewMode === 'ownership' 
                                    ? (f.ownership === 'corporate' ? '#71717A' : '#3B82F6') 
                                    : (poiViewMode === 'website'
                                        ? (f.website ? '#10B981' : '#EF4444')
                                        : f.color),
                                dimmed: selectedPoiCategory 
                                    ? (poiViewMode === 'ownership' 
                                        ? (selectedPoiCategory !== f.ownership ? 1 : 0) 
                                        : (poiViewMode === 'website'
                                            ? (selectedPoiCategory === 'has_website' ? (!f.website ? 1 : 0) : (f.website ? 1 : 0))
                                            : (selectedPoiCategory !== f.groupId ? 1 : 0))) 
                                    : 0,
                            }
                        }))
                    };
                    return (
                        <MapSource id="poi-analytics-dots" type="geojson" data={geoJSON} cluster={false}>
                            {/* Glow halo — only on non-dimmed dots */}
                            <MapLayer
                                id="poi-analytics-dots-glow"
                                type="circle"
                                filter={['==', ['get', 'dimmed'], 0]}
                                paint={{
                                    'circle-color': ['get', 'color'],
                                    'circle-radius': ['interpolate', ['linear'], ['zoom'], 13, 6, 17, 14],
                                    'circle-opacity': 0.18,
                                    'circle-pitch-alignment': 'map',
                                }}
                            />
                            {/* Core dot */}
                            <MapLayer
                                id="poi-analytics-dots-core"
                                type="circle"
                                paint={{
                                    'circle-color': ['get', 'color'],
                                    'circle-radius': ['interpolate', ['linear'], ['zoom'], 13, 3.5, 17, 7],
                                    'circle-opacity': ['case', ['==', ['get', 'dimmed'], 1], 0.12, 0.9],
                                    'circle-stroke-color': ['case', ['==', ['get', 'dimmed'], 1], 'rgba(0,0,0,0)', '#000'],
                                    'circle-stroke-width': ['case', ['==', ['get', 'dimmed'], 1], 0, 1],
                                    'circle-pitch-alignment': 'map',
                                }}
                            />
                        </MapSource>
                    );
                })()}

                {/* ── POI Analytics: tap-point crosshair pin marker ── */}
                {isPOIAnalytics && poiAnalyticsPinCoords && (
                    <Marker latitude={poiAnalyticsPinCoords.lat} longitude={poiAnalyticsPinCoords.lng} anchor="center">
                        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                            {/* Outer pulsing ring */}
                            <div style={{
                                position: 'absolute', width: 32, height: 32, borderRadius: '50%',
                                border: '1.5px solid rgba(168,85,247,0.6)',
                                animation: 'poiPulse 2s ease-out infinite',
                            }} />
                            {/* Center dot */}
                            <div style={{
                                width: 8, height: 8, borderRadius: '50%',
                                background: '#a855f7',
                                boxShadow: '0 0 0 2px rgba(168,85,247,0.3), 0 0 12px rgba(168,85,247,0.8)',
                                border: '1.5px solid rgba(255,255,255,0.8)',
                            }} />
                        </div>
                    </Marker>
                )}

                {showPOIs && Object.keys(incrementalTranslations).length > 0 && (
                    <MapSource id="luca-translated-pois" type="geojson" data={translatedGeoJSON as any}>
                        <MapLayer
                            {...(() => {
                                const base = getPoiLayer(currentPitch);
                                const { 'source-layer': _, ...rest } = base;
                                return rest;
                            })()}
                            id="luca-poi-translated"
                            layout={{
                                ...getPoiLayer(currentPitch).layout,
                                'text-field': ['coalesce', ['get', 'name_en'], ['get', 'name']],
                                'text-allow-overlap': true,
                            }}
                        />
                    </MapSource>
                )}

                {/* ── Two-tier road highlight for all selected POIs ───────────── */}
                {(() => {
                    if (universalSelectedPois.length === 0 || activeLabMode === 'census') return null;

                    // Walkshed ring (full configured distance, dimmer)
                    const walkshedGeom = makePoiCirclesGeom(universalSelectedPois, poiWalkshedDistance);
                    // Adjacent ring (~80m — streets immediately touching the POI, boldest)
                    const adjacentGeom = makePoiCirclesGeom(universalSelectedPois, 80);

                    return (
                        <>
                            {/* Outer walkshed — all roads in range, no link/intersection segments */}
                            {walkshedGeom && (
                                <MapLayer
                                    id="poi-roads-walkshed"
                                    type="line"
                                    source="composite"
                                    source-layer="road"
                                    filter={makeRoadHighlightFilter(walkshedGeom) as any}
                                    paint={{
                                        'line-color': '#0A84FF',
                                        'line-width': [
                                            'interpolate', ['linear'], ['zoom'],
                                            12, 1,
                                            16, 2,
                                            19, 3,
                                        ],
                                        'line-opacity': 0.4,
                                        'line-blur': 0.5,
                                    }}
                                    layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                                />
                            )}
                            {/* Inner adjacent — roads directly at the POI, boldest  */}
                            {adjacentGeom && (
                                <MapLayer
                                    id="poi-roads-adjacent"
                                    type="line"
                                    source="composite"
                                    source-layer="road"
                                    filter={makeRoadHighlightFilter(adjacentGeom) as any}
                                    paint={{
                                        'line-color': '#0A84FF',
                                        'line-width': [
                                            'interpolate', ['linear'], ['zoom'],
                                            13, 3,
                                            16, 5,
                                            19, 8,
                                        ],
                                        'line-opacity': 0.95,
                                        'line-blur': 0.2,
                                    }}
                                    layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                                />
                            )}
                        </>
                    );
                })()}

                {/* ── Glowing marker for each selected POI ───────────────────── */}
                {showPOIs && universalSelectedPois.map((poi) => (
                    <Marker key={poi.id} latitude={poi.lat} longitude={poi.lng} anchor="center">
                        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <div style={{
                                position: 'absolute', width: 36, height: 36, borderRadius: '50%',
                                border: '1.5px solid rgba(10, 132, 255, 0.5)',
                                animation: 'poiPulse 1.8s ease-out infinite',
                                pointerEvents: 'none',
                            }} />
                            <div
                                onClick={() => clearUniversalPois()}
                                style={{
                                    width: 14, height: 14, borderRadius: '50%',
                                    background: '#0A84FF',
                                    boxShadow: '0 0 0 3px rgba(10,132,255,0.25), 0 0 14px rgba(10,132,255,0.7)',
                                    border: '2px solid #fff',
                                    cursor: 'pointer',
                                }}
                            />
                            {poi.name && (
                                <div style={{
                                    position: 'absolute', top: 20, left: '50%',
                                    transform: 'translateX(-50%)',
                                    background: 'rgba(0,0,0,0.82)',
                                    backdropFilter: 'blur(6px)',
                                    border: '1px solid rgba(10,132,255,0.4)',
                                    color: '#fff', fontSize: 11,
                                    fontFamily: "'Inter', sans-serif",
                                    fontWeight: 500, padding: '3px 8px', borderRadius: 6,
                                    whiteSpace: 'nowrap', pointerEvents: 'none',
                                    letterSpacing: '0.03em',
                                }}>{poi.name}</div>
                            )}
                        </div>
                    </Marker>
                ))}


                {/* ── Persistent GSV Cache Walkshed (Dotted Line) ── */}
                {availableGsvCache.length > 0 && (
                    <MapSource id="cached-gsv-pois" type="geojson" data={cachedGsvPoisGeoJSON as any}>
                        <MapLayer
                            id="cached-gsv-dotted-walkshed"
                            type="circle"
                            paint={{
                                'circle-radius': [
                                    'interpolate', ['linear'], ['zoom'],
                                    14, 1.5,
                                    18, 3
                                ],
                                'circle-color': '#4CD964',
                                'circle-opacity': [
                                    'interpolate', ['linear'], ['zoom'],
                                    13, 0,
                                    15, 0.4,
                                    18, 0.2
                                ],
                                'circle-pitch-alignment': 'map'
                            }}
                        />
                    </MapSource>
                )}

                {/* Site boundary polygon (Saved or Preview) */}
                {(() => {
                    const features: any[] = [];

                    // 1. Existing/Saved Boundary
                    if (activeSiteBoundary) {
                        features.push({
                            type: 'Feature',
                            properties: { isSaved: true },
                            geometry: {
                                type: 'Polygon',
                                coordinates: [[...activeSiteBoundary.map(p => [p.lng, p.lat]), [activeSiteBoundary[0].lng, activeSiteBoundary[0].lat]]]
                            }
                        });
                    }

                    // 2. Drawing Preview
                    if (isDrawingSite && currentSitePoints.length > 0) {
                        const pts = currentSitePoints.map(p => [p.lng, p.lat]);

                        // Solid lines for placed segments
                        features.push({
                            type: 'Feature',
                            properties: { isPlacedLine: true },
                            geometry: { type: 'LineString', coordinates: pts }
                        });

                        // Dotted rubber-band to mouse
                        if (mousePos) {
                            features.push({
                                type: 'Feature',
                                properties: { isRubberBand: true },
                                geometry: {
                                    type: 'LineString',
                                    coordinates: [pts[pts.length - 1], [mousePos.lng, mousePos.lat]]
                                }
                            });
                        }

                        // Faint hatched-style fill for potential polygon
                        if (pts.length >= 2 && mousePos) {
                            const polyCoords = [...pts, [mousePos.lng, mousePos.lat]];
                            features.push({
                                type: 'Feature',
                                properties: { isPreviewFill: true },
                                geometry: {
                                    type: 'Polygon',
                                    coordinates: [[...polyCoords, polyCoords[0]]]
                                }
                            });
                        }

                        // All vertices (excluding first if we'll render it separately)
                        features.push({
                            type: 'Feature',
                            properties: { isVertex: true },
                            geometry: { type: 'MultiPoint', coordinates: pts }
                        });

                        // First vertex gets a special enlarged close-target marker when >=2 pts
                        if (pts.length >= 2) {
                            features.push({
                                type: 'Feature',
                                properties: { isFirstVertex: true },
                                geometry: { type: 'Point', coordinates: pts[0] }
                            });
                        }
                    }

                    if (features.length === 0) return null;

                    return (
                        <MapSource id="luca-drawing-source" type="geojson" data={{ type: 'FeatureCollection', features }}>
                            {/* Hatch Infill (Preview) */}
                            <MapLayer
                                id="luca-preview-fill"
                                type="fill"
                                filter={['has', 'isPreviewFill']}
                                paint={{
                                    'fill-color': '#ffffff',
                                    'fill-opacity': 0.08
                                }}
                            />
                            {/* Saved Site Fill — nearly transparent in porosity so hex grid shows through */}
                            {!hideAreaHighlights && (
                                <MapLayer
                                    id="luca-saved-site-fill"
                                    type="fill"
                                    filter={['has', 'isSaved']}
                                    paint={{
                                        'fill-color': '#080a14',
                                        'fill-opacity': activeLabMode === 'porosity' ? 0.06 : 0.55
                                    }}
                                />
                            )}
                            {/* Solid Placed Lines */}
                            <MapLayer
                                id="luca-placed-lines"
                                type="line"
                                filter={['has', 'isPlacedLine']}
                                paint={{
                                    'line-color': 'rgba(255,255,255,0.85)',
                                    'line-width': 2
                                }}
                            />
                            {/* Dotted Rubber Band */}
                            <MapLayer
                                id="luca-rubber-band"
                                type="line"
                                filter={['has', 'isRubberBand']}
                                paint={{
                                    'line-color': 'rgba(255,255,255,0.6)',
                                    'line-width': 1.5,
                                    'line-dasharray': [2, 2]
                                }}
                            />
                            {/* First vertex hit target (invisible, for touch snapping) */}
                            <MapLayer
                                id="luca-first-vertex-hit-target"
                                type="circle"
                                filter={['has', 'isFirstVertex']}
                                paint={{
                                    'circle-radius': isTouchDevice ? 45 : 20,
                                    'circle-color': '#fff',
                                    'circle-opacity': 0.01,
                                }}
                            />
                            {/* Small clean dot on first vertex — no pulse */}
                            <MapLayer
                                id="luca-first-vertex-dot"
                                type="circle"
                                filter={['has', 'isFirstVertex']}
                                paint={{
                                    'circle-radius': isTouchDevice ? 8 : 5,
                                    'circle-color': '#0A84FF',
                                    'circle-opacity': 0.9,
                                    'circle-stroke-width': 1.5,
                                    'circle-stroke-color': '#fff',
                                }}
                            />
                            {/* Saved/Placed Stroke */}
                            {!hideAreaHighlights && (
                                <MapLayer
                                    id="luca-saved-stroke"
                                    type="line"
                                    filter={['has', 'isSaved']}
                                    paint={{
                                        'line-color': 'rgba(96, 165, 250, 0.8)',
                                        'line-width': (currentPitch < 1) ? 2.5 : 1.5,
                                        'line-blur': 0.5
                                    }}
                                />
                            )}
                            {/* Vertices */}
                            <MapLayer
                                id="luca-vertices"
                                type="circle"
                                filter={['has', 'isVertex']}
                                paint={{
                                    'circle-radius': (currentPitch > 1) ? 3.5 : 4.5,
                                    'circle-color': '#60A5FA',
                                    'circle-stroke-color': 'rgba(0,0,0,0.6)',
                                    'circle-stroke-width': (currentPitch > 1) ? 1 : 1.5
                                }}
                            />
                            {/* First-vertex close target — larger touch-friendly hit area */}
                            <MapLayer
                                id="luca-first-vertex-outer"
                                type="circle"
                                filter={['has', 'isFirstVertex']}
                                paint={{
                                    'circle-radius': 22,
                                    'circle-color': 'rgba(96,165,250,0.15)',
                                    'circle-stroke-color': 'rgba(96,165,250,0.7)',
                                    'circle-stroke-width': 1.5
                                }}
                            />
                            <MapLayer
                                id="luca-first-vertex-inner"
                                type="circle"
                                filter={['has', 'isFirstVertex']}
                                paint={{
                                    'circle-radius': 7,
                                    'circle-color': '#fff',
                                    'circle-stroke-color': '#60A5FA',
                                    'circle-stroke-width': 2
                                }}
                            />
                        </MapSource>
                    );
                })()}




                {/* Road Analysis Blocks Visualization */}
                {(() => {
                    const { roadAnalysisActive, focusedRoadBlocks } = useAnalysisStore.getState();
                    if (!roadAnalysisActive || focusedRoadBlocks.length === 0) return null;

                    // Convert blocks to FeatureCollection
                    const blocksGeoJSON: any = {
                        type: 'FeatureCollection',
                        features: focusedRoadBlocks.map((block, i) => ({
                            type: 'Feature',
                            properties: { blockIndex: i, color: block.color || '#3b82f6' },
                            geometry: {
                                type: 'LineString',
                                coordinates: block.points.map((p: any) => [p.lng, p.lat])
                            }
                        }))
                    };

                    return (
                        <MapSource id="luca-road-blocks-source" type="geojson" data={blocksGeoJSON}>
                            <MapLayer
                                id="luca-road-blocks"
                                type="line"
                                paint={{
                                    'line-color': ['get', 'color'],
                                    'line-width': [
                                        'interpolate', ['linear'], ['zoom'],
                                        12, 1.5,
                                        15, 2.5,
                                        18, 4
                                    ],
                                    'line-opacity': 0.85,
                                    'line-offset': 0
                                }}
                                layout={{
                                    'line-cap': 'round',
                                    'line-join': 'round'
                                }}
                            />
                            {/* Block separators - glow dots at intersections */}
                            <MapLayer
                                id="luca-road-block-nodes"
                                type="circle"
                                paint={{
                                    'circle-radius': 6,
                                    'circle-color': '#fff',
                                    'circle-blur': 1,
                                    'circle-opacity': 0.8
                                }}
                            />
                        </MapSource>
                    );
                })()}

                {/* Storefront sample red dot markers (Urban AI road analysis) */}
                {(() => {
                    const samples = storefrontSamples;
                    const hoveredIdx = hoveredStorefrontIndex;
                    const setHoveredIdx = useAnalysisStore.getState().setHoveredStorefrontIndex;
                    if (!samples || samples.length === 0) return null;
                    return (
                        <>
                            {samples.map((sample: StorefrontSample, i: number) => {
                                const isHovered = hoveredIdx === i;
                                return (
                                    <Marker
                                        key={`sf-${i}`}
                                        latitude={sample.lat}
                                        longitude={sample.lng}
                                        anchor="center"
                                    >
                                        <div
                                            onMouseEnter={() => setHoveredIdx(i)}
                                            onMouseLeave={() => setHoveredIdx(null)}
                                            style={{
                                                width: isHovered ? 16 : 8,
                                                height: isHovered ? 16 : 8,
                                                borderRadius: '50%',
                                                background: '#FF453A',
                                                border: isHovered ? '2px solid #fff' : '1.5px solid rgba(255,255,255,0.6)',
                                                boxShadow: isHovered
                                                    ? '0 0 0 4px rgba(255,69,58,0.3), 0 0 16px rgba(255,69,58,0.6)'
                                                    : '0 0 8px rgba(255,69,58,0.5)',
                                                cursor: 'pointer',
                                                transition: 'all 0.2s ease',
                                                zIndex: isHovered ? 200 : 100,
                                                position: 'relative',
                                            }}
                                        >
                                            {/* Index label on hover */}
                                            {isHovered && (
                                                <div style={{
                                                    position: 'absolute', top: -24, left: '50%', transform: 'translateX(-50%)',
                                                    background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(4px)',
                                                    padding: '2px 6px', borderRadius: 4, whiteSpace: 'nowrap',
                                                    fontSize: 9, color: '#fff', letterSpacing: '0.06em',
                                                    pointerEvents: 'none',
                                                    border: '1px solid rgba(255,255,255,0.15)',
                                                }}>PT {String(i + 1).padStart(2, '0')}</div>
                                            )}
                                        </div>
                                    </Marker>
                                );
                            })}
                        </>
                    );
                })()}

                {/* Stream Images Map Markers — 3 State: Walkshed Preview → GSV Red → Dominant Color */}
                {(() => {
                    const retailMode = activeRetailMode;
                    const retailSamples = activeRetailSamples;
                    const activeGSVDotIndex = null;
                    const colorMapMode = retailColorMapMode;
                    const signageHeatmapMode = retailSignageHeatmapMode;
                    if (!retailMode || !retailSamples || retailSamples.length === 0) return null;

                    // Build lat_lng → dominant_color lookup only when COLOR MAP mode is active
                    const colorLookup: Record<string, string> = {};
                    if (colorMapMode) {
                        (streamImages as any[]).forEach((img: any) => {
                            if (img?.cached_features?.colors) {
                                const key = `${img.lat?.toFixed(5)}_${img.lng?.toFixed(5)}`;
                                const palette = img.cached_features.colors?.overall_palette;
                                const hex = palette?.[0]?.hex
                                    ?? img.cached_features.colors?.building?.dominant_colors?.[0]?.hex;
                                if (hex && !colorLookup[key]) colorLookup[key] = hex;
                            }
                        });
                    }

                    // Build signage density lookup only when SIGNAGE HEATMAP mode is active
                    const signageLookup: Record<string, number> = {};
                    if (signageHeatmapMode) {
                        (streamImages as any[]).forEach((img: any) => {
                            if (img?.cached_features?.colors?.signage) {
                                const key = `${img.lat?.toFixed(5)}_${img.lng?.toFixed(5)}`;
                                const density = img.cached_features.colors.signage.signage_density || 0;
                                if (density > 0) signageLookup[key] = density;
                            }
                        });
                    }

                    return (
                        <>
                            {retailSamples.map((pt: any, i: number) => {
                                const ptKey = `${pt.lat?.toFixed(5)}_${pt.lng?.toFixed(5)}`;
                                const dominantColor = colorLookup[ptKey];
                                const isAnalyzed = colorMapMode && !!dominantColor;
                                const isActive = i === activeGSVDotIndex || (selectedGSVPoint &&
                                    Math.abs(selectedGSVPoint.lat - pt.lat) < 0.00001 &&
                                    Math.abs(selectedGSVPoint.lng - pt.lng) < 0.00001);

                                // Stage 2: Always red  |  Stage 3: Dominant color (only when COLOR MAP toggled ON)
                                const dotColor = isActive
                                    ? (isAnalyzed ? dominantColor! : '#FF9500')
                                    : (isAnalyzed ? dominantColor! : '#FF3B30');

                                const dotSize = isActive ? 18 : isAnalyzed ? 13 : 10;

                                const glow = isActive
                                    ? `0 0 14px ${dotColor}cc, 0 0 4px ${dotColor}88, 0 2px 8px rgba(0,0,0,0.5)`
                                    : isAnalyzed
                                        ? `0 0 8px ${dotColor}99, 0 2px 4px rgba(0,0,0,0.4)`
                                        : `0 2px 6px rgba(0,0,0,0.4)`;

                                return (
                                    <Marker key={`gsv-pt-${i}`} latitude={pt.lat} longitude={pt.lng}>
                                        <div
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                const store = useAnalysisStore.getState();
                                                store.setActiveRetailGSVDotIndex(isActive ? null : i);
                                                store.setSelectedGSVPoint({ ...pt, heading: (pt as any).heading || 0 });
                                            }}
                                            title={isAnalyzed ? `${pt.name || 'Sample'} · ${dominantColor}` : pt.name || 'Fetching...'}
                                            style={{
                                                width: dotSize,
                                                height: dotSize,
                                                borderRadius: '50%',
                                                background: dotColor,
                                                border: isActive
                                                    ? `2px solid #fff`
                                                    : isAnalyzed
                                                        ? `1.5px solid rgba(255,255,255,0.8)`
                                                        : `1.5px solid #fff`,
                                                boxShadow: glow,
                                                cursor: 'pointer',
                                                pointerEvents: 'auto',
                                                // Smooth morph from red → color
                                                transition: 'background 0.6s cubic-bezier(0.23, 1, 0.32, 1), width 0.3s, height 0.3s, box-shadow 0.6s',
                                                position: 'relative',
                                                zIndex: isActive ? 300 : isAnalyzed ? 200 : 100,
                                            }}
                                        />
                                        {/* Signage Heatmap Glow */}
                                        {signageHeatmapMode && signageLookup[ptKey] > 0 && (
                                            <div style={{
                                                position: 'absolute',
                                                top: '50%',
                                                left: '50%',
                                                transform: 'translate(-50%, -50%)',
                                                width: Math.min(60, signageLookup[ptKey] * 8),
                                                height: Math.min(60, signageLookup[ptKey] * 8),
                                                borderRadius: '50%',
                                                background: 'rgba(255, 51, 51, 0.3)',
                                                filter: 'blur(10px)',
                                                pointerEvents: 'none',
                                                zIndex: (isActive ? 300 : isAnalyzed ? 200 : 100) - 1,
                                                transition: 'all 0.4s ease'
                                            }} />
                                        )}
                                    </Marker>
                                );
                            })}
                        </>
                    );
                })()}

                {/* User location pulsating dot */}
                {userLoc && (
                    <Marker latitude={userLoc.lat} longitude={userLoc.lng}>
                        <div className="pulsating-dot" />
                    </Marker>
                )}

                {/* GSV Selected Point Red Dot - Using hook for reactivity */}
                {(() => {
                    const gsvPoint = selectedGSVPoint;
                    if (!gsvPoint) return null;
                    return (
                        <Marker latitude={gsvPoint.lat} longitude={gsvPoint.lng}>
                            <div style={{
                                width: 12, height: 12, borderRadius: '50%', background: '#ff3b30',
                                border: '2px solid #fff', boxShadow: '0 0 15px rgba(255,59,48,0.9)',
                                cursor: 'pointer', zIndex: 100
                            }} />
                        </Marker>
                    );
                })()}

                {/* Site name label — float at centroid */}
                {boundaryGeoJSON && activeSiteName && (drawingWorkflow !== 'urban-lab' || !activeSiteName.startsWith('Boundary')) && (() => {
                    const pts = displayBoundary!;
                    const cLat = pts.reduce((s, p) => s + p.lat, 0) / pts.length;
                    const cLng = pts.reduce((s, p) => s + p.lng, 0) / pts.length;
                    return (
                        <Marker latitude={cLat} longitude={cLng} anchor="bottom">
                            <div style={{
                                background: 'rgba(0,0,0,0.8)',
                                border: '1px solid rgba(255,255,255,0.2)',
                                color: 'rgba(255,255,255,0.85)',
                                fontSize: 10, letterSpacing: '0.12em',
                                padding: '3px 8px',
                                fontFamily: "'IBM Plex Mono', monospace",
                                pointerEvents: 'none',
                                whiteSpace: 'nowrap',
                            }}>
                                {activeSiteName.toUpperCase()}
                            </div>
                        </Marker>
                    );
                })()}

                {/* Hypothesis location handled via shading on BUILDINGS_LAYER */}

                {/* ── Census Income / Tract Dominant Color Layer ── */}
                {(() => {
                    // Use reactive state — both of these are now subscribed at component level
                    const effectiveImages = streamImages.length > 0
                        ? streamImages
                        : (universalSelectedPois.length > 0
                            ? (retailGsvCache[`${universalSelectedPois[0].lat.toFixed(6)}_${universalSelectedPois[0].lng.toFixed(6)}`] || [])
                            : []);

                    const features = JSON.parse(JSON.stringify(gisData?.income_polygons?.features || []));
                    if (features.length === 0) return null;

                    // Categories that carry NO useful visual character signal for urban analysis.
                    // Vegetation is intentionally NOT excluded — green canopy IS meaningful.
                    const DOMINANT_EXCLUDE = new Set(['sky', 'road', 'sidewalk', 'ground', 'terrain']);

                    // TRACT MODE: paint each tract with its perceptually dominant color.
                    // Only tracts with segmented images get painted; others stay transparent.
                    if (cityAnalysisView === 'tract') {
                        const segmentedImages = effectiveImages.filter((img: any) => img.cached_features);

                        features.forEach((f: any) => {
                            const tractImages = segmentedImages.filter((img: any) => {
                                try {
                                    return (turf as any).booleanPointInPolygon(turf.point([img.lng, img.lat]), f);
                                } catch { return false; }
                            });

                            if (tractImages.length > 0) {
                                const categoryWeights: Record<string, { weight: number; hex: string }> = {};

                                tractImages.forEach((img: any) => {
                                    const ent = computeEntropy(img.cached_features);
                                    if (ent?.categoryData) {
                                        ent.categoryData.forEach((cat: any) => {
                                            const labelLower = cat.label.toLowerCase();
                                            if (DOMINANT_EXCLUDE.has(labelLower)) return;

                                            // Only use the real color from segmentation.
                                            // No fallback — if the hex isn't here the tract stays transparent.
                                            const hex = img.cached_features?.colors?.[cat.label]?.dominant_colors?.[0]?.hex;
                                            if (!hex) return;

                                            if (!categoryWeights[cat.label]) {
                                                categoryWeights[cat.label] = { weight: 0, hex };
                                            }
                                            categoryWeights[cat.label].weight += cat.perceptualWeight;
                                        });
                                    }
                                });

                                const topCat = Object.entries(categoryWeights)
                                    .sort((a, b) => b[1].weight - a[1].weight)[0];
                                if (topCat) f.properties.dominant_color = topCat[1].hex;
                                // No dominant_color → tract stays transparent (data missing)
                            }
                        });
                    }

                    const incomeColor: mapboxgl.Expression = [
                        'interpolate', ['linear'],
                        ['to-number', ['get', 'income'], 0],
                        0,       'rgba(0,0,0,0)',
                        25000,   '#002222',
                        45000,   '#004455',
                        70000,   '#006688',
                        100000,  '#0088aa',
                        130000,  '#00aac0',
                        170000,  '#00ccdd',
                        220000,  '#00e5ff',
                    ];

                    const fillColor = cityAnalysisView === 'tract'
                        ? ['case', ['has', 'dominant_color'], ['get', 'dominant_color'], 'rgba(255,255,255,0.03)']
                        : incomeColor;

                    return (
                        <MapSource id="source-census-tracts-global" type="geojson" data={{ type: 'FeatureCollection', features } as any}>
                            <MapLayer
                                id="layer-census-tracts-fill"
                                type="fill"
                                paint={{
                                    'fill-color': fillColor as any,
                                    'fill-opacity': cityAnalysisView === 'tract' ? 0.85 : 0.6,
                                    'fill-antialias': true
                                }}
                            />
                            <MapLayer
                                id="layer-census-tracts-outline"
                                type="line"
                                paint={{
                                    'line-color': 'rgba(255, 255, 255, 0.2)',
                                    'line-width': 1,
                                }}
                            />
                            {/* Selected Tract Highlight */}
                            <MapLayer
                                id="layer-census-tracts-highlight"
                                type="line"
                                paint={{
                                    'line-color': '#00e5ff',
                                    'line-width': 3,
                                    'line-opacity': 0.9
                                }}
                                filter={['==', ['get', 'GEOID'], useAnalysisStore.getState().selectedTract?.geoid || '___NONE___']}
                            />
                        </MapSource>
                    );
                })()}

                {/* ── Floating Income Label above Selected Tract ── */}
                {selectedTract && tractClickCoords && (
                    <Marker longitude={tractClickCoords.lng} latitude={tractClickCoords.lat} anchor="bottom">
                        <div style={{
                            background: '#fff',
                            color: '#000',
                            padding: '4px 10px',
                            borderRadius: 20,
                            fontSize: 11,
                            fontWeight: 900,
                            fontFamily: "'IBM Plex Mono', monospace",
                            boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            transform: 'translateY(-10px)',
                            border: '2px solid #00e5ff',
                            pointerEvents: 'none',
                            zIndex: 1000
                        }}>
                            <span style={{ opacity: 0.5, fontSize: 9 }}>INCOME</span>
                            <span>${(selectedTract.income / 1000).toFixed(0)}k+</span>
                        </div>
                    </Marker>
                )}

                {/* ── Commercial Corridor Line Layer — all orange ── */}
                {commercialCorridorsGeoJSON && activeRetailMode && cityAnalysisView !== 'tract' && (() => {
                    // All commercial corridors are rendered in orange regardless of category.
                    // Dominant corridor (highest poi_count per tract) gets a brighter, wider line.
                    const CORRIDOR_ORANGE      = '#f97316'; // vibrant amber-orange
                    const CORRIDOR_ORANGE_DIM  = '#fb923c'; // slightly lighter for minor
                    return (
                        <MapSource id="source-commercial-corridors" type="geojson" data={commercialCorridorsGeoJSON}>
                            {/* Glow halo underneath dominant corridors */}
                            <MapLayer
                                id="layer-commercial-corridors-dominant-glow"
                                type="line"
                                filter={['==', 'is_dominant', true]}
                                paint={{
                                    'line-color': ['coalesce', ['get', 'debug_color'], CORRIDOR_ORANGE],
                                    'line-width': [
                                        'interpolate', ['linear'], ['zoom'],
                                        12, 6,
                                        16, 12,
                                    ],
                                    'line-opacity': 0.18,
                                    'line-blur': 8,
                                }}
                                layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                            />
                            {/* Minor corridors — thinner, softer */}
                            <MapLayer
                                id="layer-commercial-corridors-minor"
                                type="line"
                                filter={['==', 'is_dominant', false]}
                                paint={{
                                    'line-color': ['coalesce', ['get', 'debug_color'], CORRIDOR_ORANGE_DIM],
                                    'line-width': [
                                        'interpolate', ['linear'], ['zoom'],
                                        12, 1.5,
                                        16, 3,
                                    ],
                                    'line-opacity': 0.55,
                                    'line-blur': 0.5,
                                }}
                                layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                            />
                            {/* Dominant corridor per tract — bold orange */}
                            <MapLayer
                                id="layer-commercial-corridors-dominant"
                                type="line"
                                filter={['==', 'is_dominant', true]}
                                paint={{
                                    'line-color': ['coalesce', ['get', 'debug_color'], CORRIDOR_ORANGE],
                                    'line-width': [
                                        'interpolate', ['linear'], ['zoom'],
                                        12, 3,
                                        16, 6,
                                    ],
                                    'line-opacity': 0.9,
                                    'line-blur': 0.8,
                                }}
                                layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                            />
                        </MapSource>
                    );
                })()}

                {/* ── City Sampling Dots Layer ── */}
                {citySamplingDots && activeRetailMode && (() => {
                    // cityAnalysisCacheMode and cityAnalysisView are reactive subscriptions
                    if (cityAnalysisView === 'tract') return null; // Hide dots in tract view

                    return (
                        <MapSource id="source-city-sampling-points" type="geojson" data={citySamplingDots}>
                            {/* Layer 1: Pending dots — cyan, small */}
                            <MapLayer
                                id="layer-city-sampling-dots-preview"
                                type="circle"
                                filter={['all', ['==', '$type', 'Point'], ['==', 'type', 'sample_point'], ['!=', 'is_archived', true]]}
                                paint={{
                                    'circle-radius': [
                                        'interpolate', ['linear'], ['zoom'],
                                        12, 1.2,
                                        16, 2.0
                                    ],
                                    'circle-color': '#00e5ff',
                                    'circle-opacity': 0.7,
                                    'circle-stroke-width': 0,
                                    'circle-pitch-alignment': 'map'
                                }}
                            />
                            {/* Layer 2: Archived dots — red glow halo */}
                            <MapLayer
                                id="layer-city-sampling-dots-archived-glow"
                                type="circle"
                                filter={['all', ['==', '$type', 'Point'], ['==', 'type', 'sample_point'], ['==', 'is_archived', true]]}
                                paint={{
                                    'circle-radius': [
                                        'interpolate', ['linear'], ['zoom'],
                                        12, 5,
                                        15, 9,
                                        18, 14
                                    ],
                                    'circle-color': '#FF3B30',
                                    'circle-opacity': 0.18,
                                    'circle-blur': 1,
                                    'circle-pitch-alignment': 'map'
                                }}
                            />
                            {/* Layer 3: Archived dots — solid red core */}
                            <MapLayer
                                id="layer-city-sampling-dots-archived"
                                type="circle"
                                filter={['all', ['==', '$type', 'Point'], ['==', 'type', 'sample_point'], ['==', 'is_archived', true]]}
                                paint={{
                                    'circle-radius': [
                                        'interpolate', ['linear'], ['zoom'],
                                        12, 2.5,
                                        15, 4,
                                        18, 6
                                    ],
                                    'circle-color': '#FF3B30',
                                    'circle-opacity': 1,
                                    'circle-stroke-width': 1.5,
                                    'circle-stroke-color': '#ffffff',
                                    'circle-stroke-opacity': 0.9,
                                    'circle-pitch-alignment': 'map'
                                }}
                            />
                        </MapSource>
                    );
                })()}
                {/* Hex composition is now shown in the POI pill — no floating tooltip */}





            </Map>




            {/* luca-pulse keyframe */}
            <style>{`
                @keyframes fadeUp {
                    from { opacity: 0; transform: translateY(6px); }
                    to   { opacity: 1; transform: translateY(0); }
                }
                @keyframes poiPulse {
                    0%   { transform: scale(0.6); opacity: 0.8; }
                    70%  { transform: scale(1.6); opacity: 0; }
                    100% { transform: scale(1.6); opacity: 0; }
                }
            `}</style>

            {/* Phase 2: 3D Model Drop Zone - Moved to bottom-right controls */}
            {/* <LucaModelDropzone
                currentSitePoints={currentSitePoints.map(p => ({ lat: p.lat, lng: p.lng }))}
                mapRef={mapRef as any}
                onModelReady={() => {
                    console.info('[DATUM] Model placement triggered');
                }}
            /> */}
        </div>
    );
};
