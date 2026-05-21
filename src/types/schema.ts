
// import { v4 as uuidv4 } from 'uuid'; // Unused

// --- Primitives ---
export type Vector2 = [number, number];
export type Vector3 = [number, number, number];
export type UUID = string;

// --- Building Graph ---
export interface BuildingGraph {
    sites: Site[];
    levels: Level[];
    elements: {
        walls: Record<UUID, Wall>;
        slabs: Record<UUID, Slab>;
        dimensions: Record<UUID, Dimension>;
        polygons: Record<UUID, Polygon>;
        cad_elements: Record<UUID, CadElement>;
    };
    layers: Record<UUID, Layer>;
    systems: Record<string, never>; // Empty for now
    metadata: ProjectMetadata;
}

export interface ProjectMetadata {
    name: string;
    location: {
        lat: number;
        lng: number;
        address?: string;
    } | null;
    created: number;
    updated: number;
}

export interface Site {
    id: UUID;
    name: string;
    boundary: Vector2[]; // Closed polygon
    northAngle: number; // Degrees from vertical
}

export interface Level {
    id: UUID;
    name: string;
    elevation: number; // Height from ground
    height: number; // Floor-to-floor height
}

export interface Layer {
    id: UUID;
    name: string;
    description?: string;
    visible: boolean;
    locked: boolean;
    color: string;
}

// --- Elements ---
export interface BaseElement {
    id: UUID;
    type: 'wall' | 'slab' | 'dimension' | 'polygon' | 'cad_line' | 'cad_circle' | 'cad_arc' | 'cad_polyline' | 'cad_text' | 'cad_face';
    levelId: UUID;
    layerId: UUID;
    selected?: boolean;
}

export interface Wall extends BaseElement {
    type: 'wall';
    start: Vector2;
    end: Vector2;
    thickness: number;
    height: number; // Overrides level height if set
    material: 'masonry' | 'concrete' | 'stud';
}

export interface Slab extends BaseElement {
    type: 'slab';
    boundary: Vector2[];
    thickness: number;
    material: 'concrete' | 'timber';
}

export interface Dimension extends BaseElement {
    type: 'dimension';
    start: Vector2;
    end: Vector2;
    offset: number; // Perpendicular distance
    text?: string; // Custom override
}


export interface Polygon extends BaseElement {
    type: 'polygon';
    shape: 'CUBE' | 'SPHERE' | 'CYLINDER' | 'PYRAMID' | 'CONE' | 'TORUS' | 'PLANE';
    position: Vector3;
    rotation: Vector3;
    scale: Vector3;
    color: string;
}

// --- CAD Import Elements ---
export interface CadLine extends BaseElement {
    type: 'cad_line';
    start: Vector3; // DXF is 3D usually, or 2D. ezdxf returns 3D points often.
    end: Vector3;
}

export interface CadCircle extends BaseElement {
    type: 'cad_circle';
    center: Vector3;
    radius: number;
}

export interface CadArc extends BaseElement {
    type: 'cad_arc';
    center: Vector3;
    radius: number;
    startAngle: number; // Degrees
    endAngle: number;
}

export interface CadPolyline extends BaseElement {
    type: 'cad_polyline';
    points: Vector3[];
    closed: boolean;
}

export interface CadText extends BaseElement {
    type: 'cad_text';
    text: string;
    position: Vector3;
    fontSize: number;
    rotation: number;
}

export interface CadFace extends BaseElement {
    type: 'cad_face';
    points: number[][]; // Array of 3 or 4 points [x,y,z]
}

export type CadElement = CadLine | CadCircle | CadArc | CadPolyline | CadText | CadFace;

// --- Constants ---
export const DEFAULT_WALL_THICKNESS = 0.2; // meters
export const DEFAULT_LEVEL_HEIGHT = 3.0; // meters

// --- Helper Types for Intents ---
export interface ValidationResult {
    valid: boolean;
    issues: {
        severity: 'error' | 'warning' | 'info';
        message: string;
        elementId?: UUID;
    }[];
}

export interface TerrainAnalysis {
    elevation: {
        min: number;
        max: number;
        avg: number;
        description: string;
        aspect: string;
    };
    environment: {
        landuse: Record<string, number>;
        env_features: {
            id: string;
            type: string;
            name: string | null;
            surface: string | null;
        }[];
        permeability: number;
    };
}
