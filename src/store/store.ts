
import { create } from 'zustand';
import { v4 as uuidv4 } from 'uuid';
import type { BuildingGraph, ProjectMetadata, Wall, Slab, Dimension, Polygon, UUID, Layer, CadElement } from '../types/schema';

// --- Store State ---
interface CadStore {
    // Data
    graph: BuildingGraph;

    // Selection
    selectedIds: UUID[];
    activeLayerId: UUID;

    // Actions (Direct Mutation - For internal use or simple properties)
    setMetadata: (metadata: Partial<ProjectMetadata>) => void;

    // Layer Actions
    addLayer: (layer: Layer) => void;
    updateLayer: (id: UUID, updates: Partial<Layer>) => void;
    setActiveLayer: (id: UUID) => void;
    deleteLayer: (id: UUID) => void;

    // Graph Helpers
    walls: () => Wall[];
    slabs: () => Slab[];
    dimensions: () => Dimension[];
    polygons: () => Polygon[];
    cadElements: () => CadElement[];

    // Polygon Actions
    addPolygon: (polygon: Polygon) => void;
    updatePolygon: (id: UUID, updates: Partial<Polygon>) => void;

    // CAD Actions
    importCadData: (data: any) => void;

    // Selection Actions
    select: (id: UUID, multi?: boolean) => void;
    deselect: () => void;

    // Persistence
    initialize: () => Promise<void>;

    // Debug/Dev
    reset: () => void;
}

const INITIAL_LAYERS: Record<UUID, Layer> = {
    'layer-0': { id: 'layer-0', name: 'Default', visible: true, locked: false, color: '#ffffff' },
    'layer-walls': { id: 'layer-walls', name: 'Walls', visible: true, locked: false, color: '#ff9f43' },
    'layer-slabs': { id: 'layer-slabs', name: 'Slabs', visible: true, locked: false, color: '#54a0ff' },
    'layer-dims': { id: 'layer-dims', name: 'Dimensions', visible: true, locked: false, color: '#fab1a0' },
};

const INITIAL_GRAPH: BuildingGraph = {
    sites: [],
    levels: [
        { id: 'level-1', name: 'Ground Floor', elevation: 0, height: 3.0 }
    ],
    elements: {
        walls: {},
        slabs: {},
        dimensions: {},
        polygons: {},
        cad_elements: {}
    },
    layers: INITIAL_LAYERS,
    systems: {},
    metadata: {
        name: 'Untitled Project',
        location: null,
        created: Date.now(),
        updated: Date.now()
    }
};

export const useCadStore = create<CadStore>((set, get) => ({
    graph: INITIAL_GRAPH,
    selectedIds: [],
    activeLayerId: 'layer-0',

    setMetadata: (metadata) => set((state) => ({
        graph: {
            ...state.graph,
            metadata: { ...state.graph.metadata, ...metadata }
        }
    })),

    addLayer: (layer) => set((state) => ({
        graph: {
            ...state.graph,
            layers: { ...state.graph.layers, [layer.id]: layer }
        }
    })),

    updateLayer: (id, updates) => set((state) => ({
        graph: {
            ...state.graph,
            layers: {
                ...state.graph.layers,
                [id]: { ...state.graph.layers[id], ...updates }
            }
        }
    })),

    setActiveLayer: (id) => set({ activeLayerId: id }),

    deleteLayer: (id) => set((state) => {
        const newLayers = { ...state.graph.layers };
        delete newLayers[id];
        return {
            graph: {
                ...state.graph,
                layers: newLayers
            }
        };
    }),

    // Polygon Implementation
    addPolygon: (polygon) => set((state) => ({
        graph: {
            ...state.graph,
            elements: {
                ...state.graph.elements,
                polygons: { ...state.graph.elements.polygons, [polygon.id]: polygon }
            }
        }
    })),

    updatePolygon: (id, updates) => set((state) => ({
        graph: {
            ...state.graph,
            elements: {
                ...state.graph.elements,
                polygons: {
                    ...state.graph.elements.polygons,
                    [id]: { ...state.graph.elements.polygons[id], ...updates }
                }
            }
        }
    })),

    walls: () => Object.values(get().graph.elements.walls),
    slabs: () => Object.values(get().graph.elements.slabs),
    dimensions: () => Object.values(get().graph.elements.dimensions),
    polygons: () => Object.values(get().graph.elements.polygons),
    cadElements: () => Object.values(get().graph.elements.cad_elements),

    importCadData: (data: any) => set((state) => {
        console.log("CAD DEBUG: importCadData called", data);
        const newLayers = { ...state.graph.layers };
        const newElements = { ...state.graph.elements.cad_elements };

        // Helper to map ACI to Hex
        const getAciColor = (aci: number) => {
            const standardColors = [
                '#000000', // 0 not used
                '#FF0000', // 1 Red
                '#FFFF00', // 2 Yellow
                '#00FF00', // 3 Green
                '#00FFFF', // 4 Cyan
                '#0000FF', // 5 Blue
                '#FF00FF', // 6 Magenta
                '#FFFFFF', // 7 White
                '#808080', // 8 Gray
                '#C0C0C0'  // 9 Lt Gray
            ];
            if (aci >= 1 && aci <= 9) return standardColors[aci];
            // For other indices, defaulting to white/gray for visibility
            // Implementing full 256 color table is too large for simple fix, 
            // but standard colors cover 90% of basic CAD layers.
            return '#FFFFFF';
        };

        // Process Layers
        Object.values(data.layers).forEach((l: any) => {
            const id = `layer-${l.name.replace(/\s+/g, '-')}`;
            if (!newLayers[id]) {
                const aci = l.color;
                let finalColor = '#ffffff';
                if (typeof aci === 'number') {
                    finalColor = getAciColor(aci);
                }
                // Safety: Prevent Black on Black background
                if (finalColor === '#000000' || finalColor === '#000' || finalColor.toLowerCase() === '#111') {
                    finalColor = '#ffffff';
                }

                newLayers[id] = {
                    id,
                    name: l.name,
                    visible: l.visible !== false,
                    color: finalColor,
                    locked: false
                };
            }
        });

        const tempEntities: any[] = [];
        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

        // Process Entities First Pass (Parse & Bounds)
        if (Array.isArray(data.entities)) {
            console.log("CAD DEBUG: Processing entities", data.entities.length);
            data.entities.forEach((e: any) => {
                const id = uuidv4();
                const layerId = `layer-${e.layer.replace(/\s+/g, '-')}`;

                // Ensure layer exists (handle implicit/undefined layers)
                if (!newLayers[layerId]) {
                    newLayers[layerId] = {
                        id: layerId,
                        name: e.layer,
                        visible: true,
                        color: '#ffffff', // Default to white
                        locked: false
                    };
                }

                const common = { id, layerId, levelId: 'level-1', selected: false };

                let element: any = null;

                const updateBounds = (x: number, y: number, z: number) => {
                    if (x < minX) minX = x; if (x > maxX) maxX = x;
                    if (y < minY) minY = y; if (y > maxY) maxY = y;
                    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
                };

                if (e.type === 'LINE') {
                    element = { ...common, type: 'cad_line', start: e.start, end: e.end };
                    updateBounds(e.start[0], e.start[1], e.start[2]);
                    updateBounds(e.end[0], e.end[1], e.end[2]);
                } else if (e.type === 'CIRCLE') {
                    element = { ...common, type: 'cad_circle', center: e.center, radius: e.radius };
                    updateBounds(e.center[0] - e.radius, e.center[1] - e.radius, e.center[2]);
                    updateBounds(e.center[0] + e.radius, e.center[1] + e.radius, e.center[2]);
                } else if (e.type === 'LWPOLYLINE') {
                    // Map points. If backend gave 2D [x,y], we make 3D [x,y,0]. 
                    // If it gave 3D (old POLYLINE mapped to LWPOLYLINE), we keep it.
                    const points3d = e.points.map((p: number[]) => p.length === 2 ? [p[0], p[1], 0] : p);
                    element = { ...common, type: 'cad_polyline', points: points3d, closed: e.closed };
                    points3d.forEach((p: number[]) => updateBounds(p[0], p[1], p[2]));
                } else if (e.type === 'ARC') {
                    element = { ...common, type: 'cad_arc', center: e.center, radius: e.radius, startAngle: e.start_angle, endAngle: e.end_angle };
                    updateBounds(e.center[0] - e.radius, e.center[1] - e.radius, e.center[2]);
                    updateBounds(e.center[0] + e.radius, e.center[1] + e.radius, e.center[2]);
                } else if (e.type === '3DFACE') {
                    // Map 3DFACE to cad_face
                    element = { ...common, type: 'cad_face', points: e.points };
                    e.points.forEach((p: number[]) => updateBounds(p[0], p[1], p[2]));
                } else if (e.type === 'cad_text') {
                    element = {
                        ...common,
                        type: 'cad_text',
                        text: e.text,
                        position: e.insert,
                        fontSize: e.height,
                        rotation: e.rotation || 0
                    };
                    updateBounds(e.insert[0], e.insert[1], e.insert[2]);
                }

                if (element) tempEntities.push(element);
            });
        }

        // Recenter Entities & Rotate to XZ Plane (Floor)
        console.log("CAD DEBUG: Bounds Calculated", { minX, maxX, count: tempEntities.length });
        if (minX !== Infinity) {
            const dx = (minX + maxX) / 2;
            const dy = (minY + maxY) / 2;
            const dz = (minZ + maxZ) / 2;

            tempEntities.forEach(el => {
                const rotate = (p: number[]) => {
                    const x = p[0] - dx;
                    const y = p[1] - dy;
                    const z = p[2] - dz;
                    // Rotate -90 X:  y' = z, z' = -y
                    return [x, z, -y];
                };

                if (el.type === 'cad_line') {
                    el.start = rotate(el.start);
                    el.end = rotate(el.end);
                } else if (el.type === 'cad_circle' || el.type === 'cad_arc') {
                    el.center = rotate(el.center);
                } else if (el.type === 'cad_polyline') {
                    el.points = el.points.map((p: number[]) => rotate(p));
                } else if (el.type === 'cad_face') {
                    el.points = el.points.map((p: number[]) => rotate(p));
                } else if (el.type === 'cad_text') {
                    el.position = rotate(el.position);
                    // simple text rotation (around Y axis now z-axis) could be complex, 
                    // for now just keeping position correct.
                }
                newElements[el.id] = el;
            });
        }

        return {
            graph: {
                ...state.graph,
                layers: newLayers,
                elements: {
                    ...state.graph.elements,
                    cad_elements: newElements
                }
            }
        };
    }),

    select: (id, multi = false) => set((state) => ({
        selectedIds: multi ? [...state.selectedIds, id] : [id]
    })),

    deselect: () => set({ selectedIds: [] }),

    initialize: async () => {
        // Start with a clean slate
        // Previous default data loading removed as per user request
    },

    reset: () => set({ graph: INITIAL_GRAPH, selectedIds: [] })
}));
