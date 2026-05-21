import * as turf from '@turf/turf';
import type { PooledImage } from '../modules/color-analysis/index';

// ── Color Decomposition ───────────────────────────────────────────────────────
// Bins any hex color into one of 11 perceptual color categories.
// Uses HSL color space: hue for chromatic colors, lightness/saturation for achromatics.

export type ColorCategory = 'Red' | 'Orange' | 'Yellow' | 'Green' | 'Blue' | 'Violet' | 'Brown' | 'White' | 'Gray' | 'Black';

export const COLOR_CATEGORIES: ColorCategory[] = ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Violet', 'Brown', 'White', 'Gray', 'Black'];

function hexToHSL(hex: string): { h: number; s: number; l: number } {
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    let h = 0, s = 0;
    if (max !== min) {
        const d = max - min;
        s = d / (l > 0.5 ? 2 - max - min : max + min);
        switch (max) {
            case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
            case g: h = ((b - r) / d + 2) / 6; break;
            case b: h = ((r - g) / d + 4) / 6; break;
        }
    }
    return { h: h * 360, s: s * 100, l: l * 100 };
}

function classifyColor(hex: string): ColorCategory {
    if (!hex || !hex.startsWith('#') || hex.length < 7) return 'Gray';
    const { h, s, l } = hexToHSL(hex);

    // Achromatic checks first
    if (l > 85 && s < 20) return 'White';
    if (l < 15) return 'Black';
    if (s < 15) return 'Gray';

    // Low-saturation, medium-dark = Brown
    if (s < 40 && l < 55 && h >= 15 && h < 55) return 'Brown';

    // Chromatic classification (Rainbow)
    if (h < 20 || h >= 340) return 'Red';
    if (h < 40) return 'Orange';
    if (h < 70) return 'Yellow';
    if (h < 160) return 'Green';
    if (h < 260) return 'Blue';   // Combined Blue/Cyan
    if (h < 340) return 'Violet'; // Combined Purple/Pink

    return 'Gray';
}

/**
 * Decomposes an image's color palette into percentage contributions per color category.
 * Focuses ONLY on intentional, human-designed urban elements.
 * Excluded from analysis (but kept in segmentation):
 *   - sky, road, sidewalk, ground   → background infrastructure
 *   - vegetation, tree, plant, grass → natural canopy (not a design choice)
 *   - wall, fence                    → near-achromatic surfaces inflating grayness
 */
export function decomposeImageColors(
    cachedFeatures: any
): Record<ColorCategory, number> {
    const totals: Record<string, number> = {};
    COLOR_CATEGORIES.forEach(c => totals[c] = 0);

    // Only account for the elements that represent deliberate urban design choices.
    const URBAN_CLASSES = ['building', 'vehicle', 'signage', 'window', 'door'];
    
    const instances: any[] = cachedFeatures?.instances || [];
    
    // 1. Calculate the total weight of valid urban elements
    const urbanInstances = instances.filter(inst => 
        URBAN_CLASSES.includes(inst.canonical?.toLowerCase() || '')
    );
    
    const totalUrbanWeight = urbanInstances.reduce((sum, inst) => sum + (inst.spatial_weight_pct || 0), 0);

    if (totalUrbanWeight === 0) {
        // Fallback to overall_palette but only if it's the only option
        const palette: { hex: string; weight: number }[] = cachedFeatures?.colors?.overall_palette || [];
        if (palette.length > 0) {
            const paletteTotal = palette.reduce((s, c) => s + (c.weight || 0), 0) || 1;
            palette.forEach(entry => {
                const cat = classifyColor(entry.hex);
                totals[cat] = (totals[cat] || 0) + (entry.weight / paletteTotal) * 100;
            });
        }
        return totals as Record<ColorCategory, number>;
    }

    // 2. Aggregate colors from urban instances specifically
    urbanInstances.forEach(inst => {
        const catWeights = inst.dominant_colors || [];
        const instWeight = inst.spatial_weight_pct || 0;
        const catTotal = catWeights.reduce((s: number, c: any) => s + (c.weight || 0), 0) || 1;
        
        catWeights.forEach((c: any) => {
            const colorCat = classifyColor(c.hex);
            const contribution = (c.weight / catTotal) * (instWeight / totalUrbanWeight) * 100;
            totals[colorCat] = (totals[colorCat] || 0) + contribution;
        });
    });

    return totals as Record<ColorCategory, number>;
}

// ── CSV Export ────────────────────────────────────────────────────────────────
export function exportColorAnalysisCSV(
    allPairs: { key?: string; lat: number; lng: number; poi_name?: string; L?: PooledImage; R?: PooledImage }[],
    incomePolygons?: any
) {
    console.log('[CSV] Export triggered', { pairsCount: allPairs.length, hasIncomeData: !!incomePolygons });
    if (allPairs.length === 0) {
        console.warn('[CSV] No data to export');
        return;
    }

    // Helper to find income and GEOID for a point
    const getTractDataForPoint = (lat: number, lng: number) => {
        if (!incomePolygons?.features) return { income: null, geoid: 'N/A' };
        if (typeof lat !== 'number' || typeof lng !== 'number' || isNaN(lat) || isNaN(lng)) {
            return { income: null, geoid: 'N/A' };
        }
        try {
            const pt = turf.point([lng, lat]);
            for (const feature of incomePolygons.features) {
                if (feature.geometry.type === 'Polygon' || feature.geometry.type === 'MultiPolygon') {
                    if (turf.booleanPointInPolygon(pt, feature)) {
                        const props = feature.properties || {};
                        return { income: props.income ?? null, geoid: props.GEOID ?? props.geoid ?? 'N/A' };
                    }
                }
            }
        } catch (e) {
            console.error('[CSV] Error in getTractDataForPoint:', e);
        }
        return { income: null, geoid: 'N/A' };
    };

    // Group by GEOID to count images per tract
    const tractCounts: Record<string, number> = {};
    const processedData: any[] = [];

    allPairs.forEach((pair, idx) => {
        // Resolve lat/lng from multiple fallback sources
        let lat: number | undefined = pair?.lat;
        let lng: number | undefined = pair?.lng;

        // Fallback 1: read from L or R image objects
        if (typeof lat !== 'number' || isNaN(lat)) {
            const srcImg = pair?.L || pair?.R;
            lat = srcImg?.lat;
            lng = srcImg?.lng;
        }

        // Fallback 2: parse from the key string e.g. '42.383286_-71.110086'
        if ((typeof lat !== 'number' || isNaN(lat)) && pair?.key) {
            const parts = String(pair.key).split('_');
            if (parts.length >= 2) {
                const parsedLat = parseFloat(parts[0]);
                const parsedLng = parseFloat(parts[1]);
                if (!isNaN(parsedLat) && !isNaN(parsedLng)) {
                    lat = parsedLat;
                    lng = parsedLng;
                }
            }
        }

        if (typeof lat !== 'number' || typeof lng !== 'number' || isNaN(lat) || isNaN(lng)) {
            console.warn(`[CSV] Could not resolve lat/lng for pair at index ${idx}:`, pair);
            return;
        }

        const tractData = getTractDataForPoint(lat, lng);
        const poiName = pair.poi_name || pair.L?.poi_name || pair.R?.poi_name || 'N/A';

        (['L', 'R'] as const).forEach(side => {
            const img = side === 'L' ? pair.L : pair.R;
            if (!img || !img.cached_features) return;

            const geoid = tractData.geoid;
            if (geoid !== 'N/A') {
                tractCounts[geoid] = (tractCounts[geoid] || 0) + 1;
            }

            // Dominant color from overall_palette (already excludes sky/road)
            const palette: { hex: string; weight: number }[] = img.cached_features.colors?.overall_palette || [];
            const col1 = palette[0] || {};
            const paletteTotalW = palette.reduce((s, c) => s + (c.weight || 0), 0) || 1;

            // Color decomposition
            const colorBreakdown = decomposeImageColors(img.cached_features);

            // Element class percentages (excluding sky, road)
            const EXCLUDED = ['sky', 'road'];
            const instances: any[] = img.cached_features.instances || [];
            const elementPcts: Record<string, number> = {};
            instances.forEach((inst: any) => {
                if (EXCLUDED.includes(inst.canonical)) return;
                const cat = inst.canonical || 'other';
                elementPcts[cat] = (elementPcts[cat] || 0) + (inst.spatial_weight_pct || 0);
            });

            processedData.push({
                idx: idx + 1,
                lat: lat.toFixed(6),
                lng: lng.toFixed(6),
                geoid,
                income: tractData.income !== null ? tractData.income.toString() : 'N/A',
                poiName,
                side,
                domHex: col1.hex || 'N/A',
                domWeight: (((col1.weight || 0) / paletteTotalW) * 100).toFixed(1),
                vibrancy: (img.cached_features.stats?.vibrancy_score || 0).toFixed(3),
                colorBreakdown,
                elementPcts,
            });
        });
    });

    // Sort by GEOID so they are grouped together in the CSV
    processedData.sort((a, b) => {
        if (a.geoid < b.geoid) return -1;
        if (a.geoid > b.geoid) return 1;
        return a.idx - b.idx;
    });

    // Define CSV columns in the requested order (Census Data as Index)
    const headers = [
        'Census_Tract_GEOID',
        'Median_Household_Income',
        'Images_In_Tract',
        'POI_Name',
        'Location_Index',
        'Latitude',
        'Longitude',
        'Side',
        'Dominant_Color_Hex',
        'Dominant_Color_Weight_Pct',
        ...COLOR_CATEGORIES.map(c => `Color_${c}_Pct`),
        'Element_Building_Pct',
        'Element_Vegetation_Pct',
        'Element_Vehicle_Pct',
        'Element_Signage_Pct',
        'Element_Sidewalk_Pct',
        'Vibrancy_Score',
    ];

    const rows: string[][] = [headers];
    let lastGeoid = '';

    processedData.forEach(d => {
        const count = tractCounts[d.geoid] || 0;
        
        let displayGeoid = '';
        let displayIncome = '';
        let displayCount = '';

        // Only show tract metadata once per group
        if (d.geoid !== lastGeoid) {
            displayGeoid = d.geoid;
            displayIncome = d.income;
            displayCount = count.toString();
            lastGeoid = d.geoid;
        }

        const row = [
            displayGeoid,
            displayIncome,
            displayCount,
            d.poiName,
            d.idx.toString(),
            d.lat,
            d.lng,
            d.side,
            d.domHex,
            d.domWeight,
            ...COLOR_CATEGORIES.map(c => (d.colorBreakdown[c] || 0).toFixed(1)),
            (d.elementPcts['building'] || 0).toFixed(1),
            (d.elementPcts['vegetation'] || 0).toFixed(1),
            (d.elementPcts['vehicle'] || 0).toFixed(1),
            (d.elementPcts['signage'] || 0).toFixed(1),
            (d.elementPcts['sidewalk'] || 0).toFixed(1),
            d.vibrancy,
        ];
        rows.push(row);
    });

    console.log(`[CSV] Writing ${rows.length - 1} data rows`);
    const csvContent = '\uFEFF' + rows
        .map(r => r.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `WebCAD_Census_Color_Analysis_${Date.now()}.csv`;
    link.style.display = 'none';
    document.body.appendChild(link);
    console.log('[CSV] Blob created, triggering download');
    link.click();
    setTimeout(() => {
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }, 200);
}
