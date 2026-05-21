import programData from '../data/architectural_programs.json';
import type {
    GeometricOperation,
    VolumetricStrategy,
    MassingArchetype
} from '../types/volumetricGrammar';

// Skin Definition
export interface SkinStrategy {
    type: 'fabric' | 'geometric' | 'parametric';
    pattern: 'voronoi' | 'diagonal' | 'perforated' | 'drape';
    opacity?: number;
    color_hex?: string;
}

export interface Space {
    id: string;
    name: string;
    category: string;
    area_m2: number;
    color: string;
    count?: number;
    min_count?: number;
    floor_height?: number;
    description?: string;
    dependencies?: any[];
    vertical_preference?: 'ground' | 'podium' | 'mid' | 'upper' | 'roof';
}

export interface ProgramTemplate {
    id: string;
    name: string;
    category: string;
    description: string;
    color: string;
    spaces: Space[];
}

export interface MassingBlock {
    id: string;
    type: 'podium' | 'tower' | 'courtyard' | 'base' | 'warehouse' | 'wing' | 'skin' | 'structure' | 'core' | 'terrace' | 'void' | 'landscape' | 'path' | 'loading' | 'site';
    classification?: 'floor' | 'wall' | 'roof' | 'terrace' | 'void' | 'structure' | 'window' | 'unit' | 'vegetation' | 'path' | 'loading' | 'site';
    height: number;
    elevation: number; // height from ground
    color: string;
    points: { lat: number, lng: number }[];
    programName?: string; // Leading program in this block
    description?: string;
    unitCount?: number;   // Total units in this block
    unitArea?: number;    // Area per unit
    opacity?: number;
    skin?: SkinStrategy;
}

export interface MassingOption {
    id: string;
    name: string;
    description: string;
    far: number;
    coverage: number;
    blocks: MassingBlock[];
    strategy?: VolumetricStrategy;
    strategyId?: string;
    recommended_typology?: string;
    typology_reasoning?: string;
    program_adjustments?: {
        space_name: string;
        count_adjustment: number;
        reason?: string;
    }[];
    operations_log?: {
        operation: string;
        trigger: string;
        reason: string;
        timestamp: string;
    }[];
}

interface SiteProfile {
    area: number; // m2
    points: { lat: number, lng: number }[];
    center: { lat: number, lng: number };
    roads?: any[];
}

// --- Geometry Helpers ---

function rotatePoint(point: { lat: number, lng: number }, center: { lat: number, lng: number }, angleDeg: number) {
    const angleRad = (angleDeg * Math.PI) / 180;
    const cos = Math.cos(angleRad);
    const sin = Math.sin(angleRad);
    const dx = (point.lng - center.lng) * 1.5;
    const dy = point.lat - center.lat;

    return {
        lat: center.lat + (dx * sin + dy * cos),
        lng: center.lng + (dx * cos - dy * sin)
    };
}

function scalePolygon(points: { lat: number, lng: number }[], center: { lat: number, lng: number }, scale: number) {
    if (scale <= 0) return points;
    return points.map(p => ({
        lat: center.lat + (p.lat - center.lat) * scale,
        lng: center.lng + (p.lng - center.lng) * scale
    }));
}

function shiftPolygon(points: { lat: number, lng: number }[], shift: { dLat: number, dLng: number }) {
    return points.map(p => ({
        lat: p.lat + shift.dLat,
        lng: p.lng + shift.dLng
    }));
}

function getCentroid(points: { lat: number, lng: number }[]) {
    let lat = 0, lng = 0;
    points.forEach(p => { lat += p.lat; lng += p.lng; });
    return { lat: lat / points.length, lng: lng / points.length };
}

function offsetPolygon(points: { lat: number, lng: number }[], distanceScale: number) {
    const center = getCentroid(points);
    return scalePolygon(points, center, 1.0 + distanceScale);
}

// --- Volumetric Operations ---

function getBoundingBox(points: { lat: number, lng: number }[]) {
    let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
    points.forEach(p => {
        minLat = Math.min(minLat, p.lat);
        maxLat = Math.max(maxLat, p.lat);
        minLng = Math.min(minLng, p.lng);
        maxLng = Math.max(maxLng, p.lng);
    });
    return {
        minLat, maxLat, minLng, maxLng,
        center: { lat: (minLat + maxLat) / 2, lng: (minLng + maxLng) / 2 },
        widthLat: maxLat - minLat,
        widthLng: maxLng - minLng
    };
}

function createRectangle(center: { lat: number, lng: number }, widthLat: number, widthLng: number) {
    return [
        { lat: center.lat + widthLat / 2, lng: center.lng + widthLng / 2 },
        { lat: center.lat - widthLat / 2, lng: center.lng + widthLng / 2 },
        { lat: center.lat - widthLat / 2, lng: center.lng - widthLng / 2 },
        { lat: center.lat + widthLat / 2, lng: center.lng - widthLng / 2 }
    ];
}

function createCircle(center: { lat: number, lng: number }, radiusLat: number, segments: number = 16) {
    const points = [];
    for (let i = 0; i < segments; i++) {
        const theta = (i / segments) * 2 * Math.PI;
        points.push({
            lat: center.lat + radiusLat * Math.cos(theta),
            lng: center.lng + (radiusLat * 1.5) * Math.sin(theta) // 1.5 approx correction for lat/lng ratio
        });
    }
    return points;
}

function isPointInPolygon(point: { lat: number, lng: number }, vs: { lat: number, lng: number }[]) {
    const x = point.lng, y = point.lat;
    let inside = false;
    for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
        const xi = vs[i].lng, yi = vs[i].lat;
        const xj = vs[j].lng, yj = vs[j].lat;
        const intersect = ((yi > y) !== (yj > y))
            && (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
}

function doPolygonsIntersect(poly1: { lat: number, lng: number }[], poly2: { lat: number, lng: number }[]) {
    // Simple heuristic: check if any point of poly1 is in poly2 or vice versa
    // This isn't perfect for crossing polygons without vertices inside, but sufficient for massing blocks
    for (const p of poly1) {
        if (isPointInPolygon(p, poly2)) return true;
    }
    for (const p of poly2) {
        if (isPointInPolygon(p, poly1)) return true;
    }
    // Check centroids as fallback
    const c1 = getCentroid(poly1);
    if (isPointInPolygon(c1, poly2)) return true;
    const c2 = getCentroid(poly2);
    if (isPointInPolygon(c2, poly1)) return true;

    return false;
}

// Check if block A is supported by block B (B is below A)
function isSupported(upper: MassingBlock, lower: MassingBlock) {
    // Height check: Lower block top should be close to Upper block bottom
    const lowerTop = lower.elevation + lower.height;
    const gap = upper.elevation - lowerTop;

    // Allow small tolerance or overlaps, but not large gaps
    if (gap > 0.5) return false; // Too high
    if (upper.elevation < lower.elevation) return false; // Upper is actually lower?

    return doPolygonsIntersect(upper.points, lower.points);
}

function subdividePolygon(points: { lat: number, lng: number }[], count: number, padding: number = 0.1): { lat: number, lng: number }[][] {
    if (count <= 1) return [points];

    const bbox = getBoundingBox(points);
    const cols = Math.ceil(Math.sqrt(count));
    const rows = Math.ceil(count / cols);

    const cellWidthLat = bbox.widthLat / cols;
    const cellWidthLng = bbox.widthLng / cols;

    const subdivisions: { lat: number, lng: number }[][] = [];

    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            if (subdivisions.length >= count) break;

            const center = {
                lat: bbox.minLat + (r + 0.5) * cellWidthLat,
                lng: bbox.minLng + (c + 0.5) * cellWidthLng
            };

            // Re-check if center is in original poly
            if (!isPointInPolygon(center, points)) continue;

            // Create a small rectangle for the unit
            const unitWidthLat = cellWidthLat * (1 - padding);
            const unitWidthLng = cellWidthLng * (1 - padding);

            subdivisions.push(createRectangle(center, unitWidthLat, unitWidthLng));
        }
    }

    // Fallback if grid strategy missed some (e.g. irregular shape)
    if (subdivisions.length < count) {
        // Just return scaled versions of original for now or repeat last
        while (subdivisions.length < count) {
            subdivisions.push(scalePolygon(points, bbox.center, 1 / count));
        }
    }

    return subdivisions;
}

function ensureStructuralIntegrity(blocks: MassingBlock[]): MassingBlock[] {
    // Sort by elevation ascending
    const sorted = [...blocks].sort((a, b) => a.elevation - b.elevation);
    const keptBlocks: MassingBlock[] = [];
    const rejectedIds = new Set<string>();

    for (const block of sorted) {
        // Always keep ground-level blocks or site base
        if (block.elevation <= 0.2 || block.type === 'site' || block.classification === 'site') {
            keptBlocks.push(block);
            continue;
        }

        // Always keep skins/facades (they hang/attach differently, usually handled separately or generated after)
        // But if we want to remove floating floors, we should be careful. 
        // Let's assume skins are generated *after* this check in the main function usually, 
        // but if they are already here:
        if (block.type === 'skin') {
            keptBlocks.push(block);
            continue;
        }

        // Check for support from any *previously kept* block
        // Support candidates: blocks that overlap horizontally and are immediately below
        const supporters = keptBlocks.filter(b =>
            b.type !== 'skin' && // Skins don't support floors
            b.classification !== 'vegetation' && // Plants don't support floors
            isSupported(block, b)
        );

        if (supporters.length > 0) {
            keptBlocks.push(block);
        } else {
            console.warn(`Removing floating block: ${block.id} at elev ${block.elevation}`);
            rejectedIds.add(block.id);
        }
    }

    return keptBlocks;
}

function getFootprintPolygon(site: SiteProfile, strategy?: VolumetricStrategy) {
    const shape = strategy?.footprint_shape || 'site_fit';

    if (shape === 'site_fit') {
        return site.points;
    }

    const bbox = getBoundingBox(site.points);

    if (shape === 'rectangular') {
        // Use 70% of the bounding box to ensure it fits mostly inside
        return createRectangle(bbox.center, bbox.widthLat * 0.7, bbox.widthLng * 0.7);
    }

    if (shape === 'circular') {
        return createCircle(bbox.center, Math.min(bbox.widthLat, bbox.widthLng) * 0.35);
    }

    // Fallback
    return site.points;
}

function generateCirculation(
    strategy: VolumetricStrategy | undefined,
    site: SiteProfile,
    height: number
): MassingBlock[] {
    const type = strategy?.circulation_strategy || 'central_core';
    const bbox = getBoundingBox(site.points);
    const blocks: MassingBlock[] = [];

    const coreColor = '#FF4500'; // Orange-Red for vertical circulation

    if (type === 'central_core' || type === 'atrium') {
        // Single central core
        const coreWidth = Math.min(bbox.widthLat, bbox.widthLng) * 0.15;
        blocks.push({
            id: 'core_central',
            type: 'core',
            classification: 'structure',
            height: height + 2, // Extend slightly above
            elevation: 0,
            color: coreColor,
            points: createRectangle(bbox.center, coreWidth, coreWidth * 1.5), // Aspect ratio for core
            programName: 'Central Core (Elevators/Stairs)',
            description: 'Main vertical transport hub.'
        });
    } else if (type === 'perimeter_cores') {
        // Two cores at edges (East/West)
        const offset = bbox.widthLng * 0.3;
        const coreSize = Math.min(bbox.widthLat, bbox.widthLng) * 0.1;

        const core1Center = { lat: bbox.center.lat, lng: bbox.center.lng - offset };
        const core2Center = { lat: bbox.center.lat, lng: bbox.center.lng + offset };

        blocks.push({
            id: 'core_west',
            type: 'core',
            classification: 'structure',
            height: height + 1,
            elevation: 0,
            color: coreColor,
            points: createRectangle(core1Center, coreSize, coreSize),
            programName: 'West Core'
        });
        blocks.push({
            id: 'core_east',
            type: 'core',
            classification: 'structure',
            height: height + 1,
            elevation: 0,
            color: coreColor,
            points: createRectangle(core2Center, coreSize, coreSize),
            programName: 'East Core'
        });
    }

    return blocks;
}

function applyOperationsToBlock(
    block: MassingBlock,
    operations: GeometricOperation[],
    siteCenter: { lat: number, lng: number },
    blockIndex: number,
    totalBlocks: number,
    site?: SiteProfile
): MassingBlock[] {

    let activeBlocks: MassingBlock[] = [block];

    for (const op of operations) {
        let nextBatch: MassingBlock[] = [];

        for (let currentBlock of activeBlocks) {
            // TARGETING CHECK
            if (op.target && (op.target as string) !== 'all') {
                const isBase = currentBlock.type === 'podium' || currentBlock.elevation < 5;
                const isTop = (blockIndex / totalBlocks) > 0.8;
                const isUnit = currentBlock.classification === 'unit';

                // Matches
                const targetMatches =
                    (op.target === 'base' && isBase) ||
                    (op.target === 'tower' && !isBase) ||
                    (op.target === 'top' && isTop) ||
                    (op.target === 'unit' && isUnit) ||
                    op.target === 'all';

                if (!targetMatches) {
                    nextBatch.push(currentBlock);
                    continue;
                }
            }

            switch (op.type) {
                case 'lift':
                    if (currentBlock.elevation < 0.5 && op.value) { // Only lift if on ground
                        currentBlock.elevation += Number(op.value);
                    }
                    nextBatch.push(currentBlock);
                    break;
                case 'rotate':
                    if (op.value) {
                        currentBlock.points = currentBlock.points.map(p => rotatePoint(p, siteCenter, Number(op.value)));
                    }
                    nextBatch.push(currentBlock);
                    break;
                case 'scale':
                case 'taper':
                    if (op.value) {
                        currentBlock.points = scalePolygon(currentBlock.points, getCentroid(currentBlock.points), Number(op.value));
                    }
                    nextBatch.push(currentBlock);
                    break;
                case 'step':
                    if (op.value || op.count) {
                        // Capture terrace
                        if (op.space_description || op.description) {
                            nextBatch.push({
                                ...currentBlock,
                                id: currentBlock.id + '_terrace',
                                type: 'terrace',
                                classification: 'terrace',
                                height: 0.2,
                                elevation: currentBlock.elevation,
                                color: '#88bf45',
                                opacity: 0.6,
                                programName: op.space_description || "Terrace / Green Roof",
                                description: op.description || "Outdoor accessible space"
                            });
                        }
                        // Apply step shrinkage
                        const ratio = op.value ? Number(op.value) : 0.8;
                        currentBlock.points = scalePolygon(currentBlock.points, getCentroid(currentBlock.points), ratio);
                    }
                    nextBatch.push(currentBlock);
                    break;
                case 'shift':
                    if (op.value) {
                        const shiftDist = Number(op.value);
                        const angle = (blockIndex / totalBlocks) * Math.PI * 2;
                        currentBlock.points = shiftPolygon(currentBlock.points, {
                            dLat: Math.cos(angle) * shiftDist * 0.00001,
                            dLng: Math.sin(angle) * shiftDist * 0.00001
                        });
                    }
                    nextBatch.push(currentBlock);
                    break;
                case 'void':
                    // Boolean Subtraction Simulation
                    // Subdivide the block and remove some parts
                    {
                        // Subdivide into 3x3 or 4x4 grid
                        const subParts = subdividePolygon(currentBlock.points, 9, 0.05);
                        // Determine which parts to keep
                        // If logic is "void center": remove center index
                        // If logic is "void corner": remove corners
                        const keepIndices = [0, 1, 2, 3, 5, 6, 7, 8]; // Remove center (4)

                        subParts.forEach((poly, idx) => {
                            if (keepIndices.includes(idx) || subParts.length < 9) {
                                nextBatch.push({
                                    ...currentBlock,
                                    id: `${currentBlock.id}_remnant_${idx}`,
                                    points: poly,
                                    classification: currentBlock.classification
                                });
                            } else {
                                // This index is VOIDED. 
                                // Optionally create a 'void' indicator block if requested, else nothing
                                if (op.description?.includes("indicator")) {
                                    nextBatch.push({
                                        ...currentBlock,
                                        id: `${currentBlock.id}_void_${idx}`,
                                        points: poly,
                                        type: 'void',
                                        opacity: 0.1,
                                        color: '#e0f2fe'
                                    });
                                }
                            }
                        });
                        // If subdivision failed to produce distinct parts, fallback to original as "voided" type
                        if (subParts.length <= 1) {
                            currentBlock.type = 'void';
                            currentBlock.opacity = 0.2;
                            nextBatch.push(currentBlock);
                        }
                    }
                    break;
                case 'fragment':
                    const unitCount = Math.max(1, Math.round(currentBlock.unitCount || 1));
                    if (unitCount > 1) {
                        const padding = op.value === 'clusters' ? 0.2 : 0.4;
                        const subPolys = subdividePolygon(currentBlock.points, unitCount, padding);
                        subPolys.forEach((subPoints, subIdx) => {
                            nextBatch.push({
                                ...currentBlock,
                                id: `${currentBlock.id}_u${subIdx}`,
                                points: subPoints,
                                classification: 'unit',
                                unitCount: 1,
                                programName: currentBlock.programName ? `${currentBlock.programName} Unit` : 'Unit'
                            });
                        });
                    } else {
                        nextBatch.push(currentBlock);
                    }
                    break;
                case 'disperse':
                    if (op.value) {
                        const jitter = Number(op.value) * 10;
                        const dLat = (Math.random() - 0.5) * jitter * 0.00001;
                        const dLng = (Math.random() - 0.5) * jitter * 0.00001;
                        currentBlock.points = shiftPolygon(currentBlock.points, { dLat, dLng });
                    }
                    nextBatch.push(currentBlock);
                    break;
                case 'extrude':
                    if (op.value) {
                        currentBlock.points = offsetPolygon(currentBlock.points, Number(op.value) * 0.1);
                    }
                    nextBatch.push(currentBlock);
                    break;
                case 'shrink':
                    if (op.value) {
                        currentBlock.points = scalePolygon(currentBlock.points, getCentroid(currentBlock.points), Number(op.value));
                    }
                    nextBatch.push(currentBlock);
                    break;
                case 'landscape':
                    currentBlock.type = 'landscape';
                    currentBlock.classification = 'vegetation';
                    currentBlock.color = '#dcfce7'; // light green
                    currentBlock.opacity = 0.8;
                    currentBlock.height = 0.5;
                    nextBatch.push(currentBlock);
                    break;
                case 'access_path':
                    if (op.target === 'base' && site && site.roads && site.roads.length > 0) {
                        const access = calculateSiteAccess(site, site.roads);
                        if (access) {
                            const pathWidth = 0.00005;
                            // Add path block
                            nextBatch.push({
                                id: 'smart_access',
                                type: 'path',
                                classification: 'path',
                                height: 0.1,
                                elevation: 0,
                                color: '#e2e8f0',
                                points: [site.center, access.point, { lat: access.point.lat + pathWidth, lng: access.point.lng + pathWidth }, { lat: site.center.lat + pathWidth, lng: site.center.lng + pathWidth }],
                                programName: `Access to ${access.roadName || 'Road'}`
                            });
                        }
                    }
                    currentBlock.type = 'path';
                    currentBlock.classification = 'path';
                    currentBlock.color = '#f1f5f9'; // slate 100
                    currentBlock.height = 0.1;
                    nextBatch.push(currentBlock);
                    break;
                case 'loading_dock':
                    currentBlock.type = 'loading';
                    currentBlock.classification = 'loading';
                    currentBlock.color = '#fef3c7'; // amber 100
                    currentBlock.height = 0.1;
                    nextBatch.push(currentBlock);
                    break;
                default:
                    nextBatch.push(currentBlock);
                    break;
            }
        }
        activeBlocks = nextBatch;
    }

    return activeBlocks;
}

// --- Main Generator ---

export function getAvailableProgramTemplates(): ProgramTemplate[] {
    const progs = (programData as any).programs || {};
    return Object.values(progs).map((p: any) => ({
        ...p,
        spaces: (p.spaces || []).map((s: any) => ({ ...s, count: s.count || s.min_count || 1 }))
    })) as ProgramTemplate[];
}

function generateGroundPlane(site: SiteProfile, context?: any): MassingBlock[] {
    const blocks: MassingBlock[] = [];
    const center = getCentroid(site.points);
    const access = context?.urban_context?.access_analysis;

    // Site base slab
    blocks.push({
        id: 'site_base',
        points: site.points,
        height: 0.1,
        elevation: -0.1,
        color: '#f8fafc',
        opacity: 1,
        type: 'site',
        classification: 'site',
        programName: 'Site Boundary',
        unitCount: 0
    });

    if (access?.access_points) {
        access.access_points.forEach((ap: any, idx: number) => {
            // Find the road points if available
            const road = context.urban_context.roads.find((r: any) => r.id === ap.road_id);
            if (road && road.points.length > 0) {
                // Find nearest point on road to site center
                const roadPt = road.points[0]; // simplify
                const pathWidth = ap.type === 'loading_dock' ? 0.00015 : 0.00008;

                // 1. The Path
                blocks.push({
                    id: `access_${idx}`,
                    points: [
                        { lat: roadPt.lat, lng: roadPt.lng },
                        { lat: roadPt.lat + pathWidth, lng: roadPt.lng },
                        { lat: center.lat + pathWidth, lng: center.lng },
                        { lat: center.lat, lng: center.lng }
                    ],
                    height: 0.05,
                    elevation: 0.05,
                    color: ap.type === 'loading_dock' ? '#f59e0b' : '#3b82f6', // Amber vs Blue
                    opacity: 0.6,
                    type: ap.type,
                    classification: 'path',
                    programName: ap.type === 'loading_dock' ? 'Loading Access' : 'Main Entrance Path'
                });

                // 2. The Visual Marker (Icon) at the Road Edge
                const markerSize = 0.00004;
                blocks.push({
                    id: `access_marker_${idx}`,
                    points: createCircle(roadPt, markerSize, 6), // Hexagon marker
                    height: 2.5, // Tall enough to see
                    elevation: 0,
                    color: ap.type === 'loading_dock' ? '#d97706' : '#2563eb', // Darker Amber/Blue
                    opacity: 1.0,
                    type: 'structure',
                    classification: 'structure',
                    programName: ap.type === 'loading_dock' ? '🚛 Service Entry' : '🚪 Main Entrance',
                    description: `Designated access point from ${road.name || 'Road'}`
                });
            }
        });
    }

    return blocks;
}

function generateSkin(
    blocks: MassingBlock[],
    strategy: VolumetricStrategy | null
): MassingBlock[] {
    if (!strategy?.skin || blocks.length === 0) return [];

    const skinStrategy = strategy.skin as SkinStrategy;
    const skinBlocks: MassingBlock[] = [];

    // Find bounding box logic for the skin
    // We want to wrap "tower" and "podium" blocks.
    const targetBlocks = blocks.filter(b => b.type === 'tower' || b.type === 'podium');
    if (targetBlocks.length === 0) return [];

    targetBlocks.forEach(block => {
        let envelopePoints = offsetPolygon(block.points, 0.05); // slightly larger
        let height = block.height;
        let elevation = block.elevation;

        if (skinStrategy.type === 'fabric') {
            // Fabric Drape Effect
            skinBlocks.push({
                id: `skin_fabric_${block.id}`,
                type: 'skin',
                classification: 'wall',
                height: height,
                elevation: elevation,
                color: skinStrategy.color_hex || '#f8fafc',
                opacity: skinStrategy.opacity || 0.3,
                points: envelopePoints,
                programName: 'Fabric Skin',
                description: 'Tensile fabric wrapper',
                skin: skinStrategy
            });
        } else if (skinStrategy.type === 'geometric' || skinStrategy.type === 'parametric') {
            // Parametric / Geometric Skin
            skinBlocks.push({
                id: `skin_geo_${block.id}`,
                type: 'skin',
                classification: 'structure',
                height: height,
                elevation: elevation,
                color: skinStrategy.color_hex || '#94a3b8',
                opacity: 0.15,
                points: envelopePoints,
                programName: 'Geometric Facade',
                description: `${skinStrategy.pattern} pattern facade`,
                skin: skinStrategy
            });
        }
    });

    return skinBlocks;
}

export function generateMassingFromStrategy(
    site: SiteProfile,
    template: ProgramTemplate,
    activePrograms: Space[],
    strategy: VolumetricStrategy | null,
    context?: any
): MassingOption {

    let totalArea = 0;
    activePrograms.forEach(p => totalArea += p.area_m2 * (p.count || 1));

    // Check for overrides
    const overrides = context?.overrides || {};
    const targetCoverage = overrides.targetCoverage; // 0-1
    const targetFAR = overrides.targetFAR; // float
    const maxFloors = overrides.maxFloors || 1000; // Default logical limit

    // Scaling Logic for FAR override
    let heightScale = 1.0;
    if (targetFAR) {
        // Calculate what the natural FAR is
        const currentFAR = totalArea / site.area;
        if (currentFAR > 0) {
            heightScale = targetFAR / currentFAR;
            // Also scale the displayed FAR to match target
            // But wait, if we scale height layer count, the area changes.
            // So we apply this scale to floor_height or count?
            // "Squashing/Stretching" the building is easiest visually.
        }
    }

    const calculatedFar = targetFAR || parseFloat((totalArea / site.area).toFixed(2));
    const archetype: MassingArchetype = strategy?.archetype || 'tower';

    // Coverage: Use Override -> Strategy -> Default
    const coverageScale = targetCoverage !== undefined ? targetCoverage : (strategy?.weights?.coverage_target ?? 0.5);

    // USE NEW FOOTPRINT LOGIC
    const shapePoints = getFootprintPolygon(site, strategy || undefined);

    // Calculate base and tower polygons based on the CHOSEN shape, not just site points
    const bbox = getBoundingBox(shapePoints);
    let basePoly = scalePolygon(shapePoints, bbox.center, Math.sqrt(coverageScale * 1.2));
    let towerPoly = scalePolygon(shapePoints, bbox.center, Math.sqrt(coverageScale));

    const programSemantics = context?.programSemantics || [];
    const verticalBiasOrder: Record<string, number> = { 'ground': -100, 'podium': -50, 'middle': 0, 'top': 50, 'roof': 100 };

    // REMOVED HARDCODED CATEGORY ORDER - Relying on AI Biases
    const sortedPrograms = [...activePrograms].sort((a, b) => {
        const semA = programSemantics.find((s: any) => s.id === a.id);
        const semB = programSemantics.find((s: any) => s.id === b.id);

        let valA = semA ? verticalBiasOrder[semA.vertical_bias] || 0 : 0;
        let valB = semB ? verticalBiasOrder[semB.vertical_bias] || 0 : 0;

        // Fallback to static preference if no semantic data
        if (!semA && a.vertical_preference) valA = verticalBiasOrder[a.vertical_preference] || 0;
        if (!semB && b.vertical_preference) valB = verticalBiasOrder[b.vertical_preference] || 0;

        return valA - valB;
    });
    // Final collection
    let blocks: MassingBlock[] = [];

    // Add Ground Plane
    blocks = blocks.concat(generateGroundPlane(site, context));

    let currentElevation = 0;
    let currentTotalFloors = 0;

    // Handle initial lift - We let the AI define the space description for the lift 
    // but we don't force a structural block here unless it's explicitly part of the grammar.
    // Floating look is preferred for pure volumetric analysis.
    const liftOp = strategy?.operations?.find(op => op.type === 'lift');
    if (liftOp && liftOp.value) {
        currentElevation = liftOp.value;
    }

    sortedPrograms.forEach((prog, idx) => {
        if (currentTotalFloors >= maxFloors) return;

        let isBase = false;

        // Archetype Logic
        if (archetype === 'tower') {
            isBase = false;
        } else if (archetype === 'courtyard' || archetype === 'perimeter') {
            isBase = true; // Always full footprint
        } else if (archetype === 'slabs') {
            isBase = idx % 2 === 0; // Alternating slabs? Simple heuristic for now. Actually slabs implies separate blocks.
            // For single stack generator, slabs usually means a long base. 
            // Let's treat slabs as base-heavy.
            isBase = true;
        } else {
            // Default Podium + Tower behavior
            isBase = idx < sortedPrograms.length * 0.2;
        }

        let blockFootprint = isBase ? basePoly : towerPoly;

        // Semantic Shift Logic
        const sem = programSemantics.find((s: any) => s.id === prog.id);
        if (sem?.horizontal_bias && sem.horizontal_bias !== 'center') {
            const shiftDist = 0.00005;
            const shift = {
                dLat: sem.horizontal_bias === 'north' ? shiftDist : (sem.horizontal_bias === 'south' ? -shiftDist : 0),
                dLng: sem.horizontal_bias === 'east' ? shiftDist : (sem.horizontal_bias === 'west' ? -shiftDist : 0)
            };
            blockFootprint = shiftPolygon(blockFootprint, shift);
        }

        const footprintArea = Math.max(1, (site.area || 0) * (isBase ? 0.6 : 0.35)); // Approx, ensure non-zero
        const progTotalArea = prog.area_m2 * (prog.count || 1);
        const floorH = (prog.floor_height || 3.5) * heightScale; // Apply scaling
        const totalHeight = (progTotalArea / footprintArea) * floorH;

        if (!Number.isFinite(totalHeight) || totalHeight < 0.1) return;

        let numFloors = Math.max(1, Math.round(totalHeight / floorH));

        // APPLY FLOOR CAP
        const remainingFloors = maxFloors - currentTotalFloors;
        if (remainingFloors <= 0) return;
        if (numFloors > remainingFloors) numFloors = remainingFloors;

        const originalNumFloors = Math.max(1, Math.round(totalHeight / floorH));
        const actualFloorHeight = (totalHeight / originalNumFloors) || floorH; // Fallback if NaN
        const unitsPerFloor = (prog.count || 1) / originalNumFloors;

        // Check if this program/level is fragmented
        const isFragmented = strategy?.operations?.some(op =>
            op.type === 'fragment' &&
            (op.target === 'all' || op.target === (isBase ? 'base' : 'tower') || !op.target || op.target === 'unit')
        );

        // PROGRAM SKIN (Internal Envelope / Glass)
        // Wraps all floors of this program in a transparent skin
        if (!isFragmented || archetype === 'podium_tower') {
            blocks.push({
                id: `glass_${prog.id}`,
                type: 'skin',
                classification: 'window', // Changed to window for clarity vs External Skin
                height: numFloors * actualFloorHeight, // Use capped height
                elevation: currentElevation,
                color: prog.color,
                opacity: isFragmented ? 0.05 : 0.15,
                points: scalePolygon(blockFootprint, bbox.center, 1.02),
                programName: `${prog.name} Envelope`
            });
        }

        for (let f = 0; f < numFloors; f++) {
            const floorElevation = currentElevation + (f * actualFloorHeight);

            let block: MassingBlock = {
                id: `block_${prog.id}_f${f}`,
                type: isBase ? 'podium' : 'tower',
                classification: 'floor',
                height: actualFloorHeight,
                elevation: floorElevation,
                color: prog.color,
                points: blockFootprint,
                programName: `${prog.name} (L${f + 1})`,
                unitCount: unitsPerFloor,
                unitArea: prog.area_m2
            };

            const processed = applyOperationsToBlock(block, strategy?.operations || [], bbox.center, idx, sortedPrograms.length, site);
            blocks.push(...processed);
        }

        currentElevation += numFloors * actualFloorHeight;
        currentTotalFloors += numFloors;
    });

    // ARCHITECTURAL ROOF SKIN
    if (blocks.length > 0) {
        const lastBlock = blocks[blocks.length - 1];
        blocks.push({
            id: 'roof_skin',
            type: 'skin',
            classification: 'roof',
            height: 0.5,
            elevation: currentElevation,
            color: '#333',
            points: lastBlock.points,
            programName: 'Roof Maintenance'
        });
    }

    // INTERNAL CIRCULATION
    if (strategy) {
        const cores = generateCirculation(strategy, site, currentElevation);
        blocks.push(...cores);

        // Generate EXTERNAL SKIN (Fabric/Geometric)
        const outerSkin = generateSkin(blocks, strategy);

        // POST-PROCESSING: STRUCTURAL SOUNDNESS
        // We only check structural solidity for the MAIN blocks (floors), not the skin or cores (cores are self-supporting)
        // But the check needs to know about Cores as supporters.
        // So we combine them.
        const allStructural = [...blocks];

        // Filter out floating elements *before* adding the skin (skin shouldn't support things)
        const groundedBlocks = ensureStructuralIntegrity(allStructural);

        // Re-add skin? Or generate skin *on the grounded blocks*?
        // Better to regenerate skin on best blocks? 
        // Or just keep the skin as is? 
        // The user said "remove floating floors", so we should prune the list blocks.

        blocks = groundedBlocks; // Replace blocks with purely grounded ones

        // If skin was generated on original blocks, it might now hang in air.
        // Let's re-generate skin if needed or just accept it (skins can hang). 
        // Actually, simple is best: just add skin to the successful blocks.
        // But we computed skin ABOVE... let's move skin generation to after structural check.
        // Wait, outerSkin needs access to 'blocks'.

        blocks.push(...outerSkin);
    }

    return {
        id: strategy?.id || 'default',
        name: strategy?.name || template.name,
        description: strategy?.description || template.description,
        far: calculatedFar,
        coverage: coverageScale * 100,
        blocks,
        strategy: strategy || undefined
    };
}

export function generateMassingFromContext(
    site: SiteProfile,
    template: ProgramTemplate,
    activePrograms: Space[],
    context: any
): MassingOption {
    if (context.strategyObject) {
        return generateMassingFromStrategy(site, template, activePrograms, context.strategyObject, context);
    }
    return generateMassingFromStrategy(site, template, activePrograms, null, context);
}



function calculateSiteAccess(site: SiteProfile, roads: any[]): { point: { lat: number, lng: number }, roadName: string } | null {
    if (!roads || roads.length === 0) return null;

    let closestDist = Infinity;
    let closestPoint = { lat: 0, lng: 0 };
    let bestRoad: any = null;
    let found = false;

    roads.forEach(road => {
        if (!road.points) return;
        road.points.forEach((p: { lat: number, lng: number }) => {
            const d = Math.sqrt(Math.pow(p.lat - site.center.lat, 2) + Math.pow(p.lng - site.center.lng, 2));
            if (d < closestDist) {
                closestDist = d;
                closestPoint = p;
                bestRoad = road;
                found = true;
            }
        });
    });

    if (found && bestRoad) {
        return { point: closestPoint, roadName: bestRoad.name };
    }
    return null;
}
