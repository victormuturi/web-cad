export interface GeoPoint {
    lat: number;
    lng: number;
}

export interface Site {
    id: string;
    points: GeoPoint[];
    center: GeoPoint;
    area: number;
    perimeter: number;
    name: string;
}

export interface NetworkStats {
    orientation_entropy?: number;
    gridness?: number;
    circuity?: number;
    avg_segment_length?: number;
}

export interface SiteContext {
    h3_index?: string;
    h3_buckets?: {
        cell_id: string;
        count: number;
        center: GeoPoint;
        boundary: GeoPoint[];
    }[];
    density: {
        gsi: number;
        avg_footprint_area: number;
        grain: string;
    };
    program: {
        counts: Record<string, number>;
        total_pois: number;
        dominant_usage: string;
        vectors: Record<string, string>;
    };
    identity: {
        neighborhood_type: string;
        place_name?: string;
    };
    footprints?: {
        id: string;
        name?: string;
        levels?: number | string;
        height?: number | string;
        type?: string;
        points: GeoPoint[];
    }[];
    pois?: {
        name: string;
        type: string;
        coords: GeoPoint;
    }[];
}

export interface RoadFeature {
    id: string;
    points: GeoPoint[];
    type: string;
    category: 'road' | 'rail' | 'water' | 'air' | 'other' | string;
    name?: string;
    estimated_capacity?: number;
    oneway?: boolean;
    lanes?: number;
    speed_limit?: number;
    centrality?: number;
}

export interface InteractionState {
    type: 'move' | 'resize' | 'rotate' | 'select' | 'pan' | 'edit-poly';
    shapeIndex: number;
    handle?: string;
    startProps?: any;
}

export interface Point {
    x: number;
    y: number;
}

export interface Bounds {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
}

export interface AnalysisMiniMapProps {
    site: Site | undefined;
    context: SiteContext | null;
    roads: RoadFeature[];
    width?: number;
    height?: number;
    highlightCategory?: string | null;
    highlightedRoadIds?: string[];
    grainAnalysis?: { angle: number; origin: { x: number; y: number } } | null;
    showDimensions?: boolean;
    drawMode?: string;
    customShapes?: any[];
    onShapeAdd?: (shape: any) => void;
    onShapeUpdate?: (index: number, newShape: any) => void;
    onShapeDelete?: (index: number) => void;
    initialView?: 'site' | 'context';
    viewMode?: 'site' | 'context' | 'network' | 'site-3d';
    highlightedPoiName?: string | null;
    selectedIndex?: number;
    onShapeSelect?: (index: number) => void;
    interactive?: boolean;
    onFacilitySelect?: (facility: any) => void;
    walkabilityPolygon?: GeoPoint[] | null;
    activeTab?: string;
    setDrawMode?: (mode: string) => void;
    setCustomShapes?: (shapes: any[] | ((prev: any[]) => any[])) => void;
    massing?: any; // MassingOption
}
