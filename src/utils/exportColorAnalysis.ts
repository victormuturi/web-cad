import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as turf from '@turf/turf';
import type { PooledImage } from '../modules/color-analysis/index';
import { decomposeImageColors } from './exportColorAnalysisCSV';
import { shannonEntropy, computeEntropy } from './colorEntropy';


const CATEGORY_COLORS: Record<string, string> = {
    Red: '#FF4136', Orange: '#FF851B', Yellow: '#FFDC00', Green: '#2ECC40',
    Blue: '#0074D9', Violet: '#B10DC9', Brown: '#85144b', White: '#FFFFFF', Gray: '#AAAAAA', Black: '#111111'
};



export async function exportColorAnalysisPDF(
    allPairs: { lat: number; lng: number; L?: PooledImage; R?: PooledImage }[],
    options: {
        mode: 'export' | 'export-all';
        overlayMode: 'original' | 'vibrancy' | 'hue' | 'palette';
        activeIndex: number;
        poiName?: string;
        incomePolygons?: any;
        walkshedDistance?: number;
    }
) {
    const RAINBOW_CATEGORIES = ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Violet'];

    // Always export ALL pairs that have been segmented
    const pairs = allPairs.filter(p => p.L?.cached_features || p.R?.cached_features);
    if (pairs.length === 0) return;

    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const PAGE_W = 297, PAGE_H = 210;

    // --- Helpers ---
    const setDarkTheme = () => {
        pdf.setFillColor('#0A0C16');
        pdf.rect(0, 0, PAGE_W, PAGE_H, 'F');
    };

    const addSafeImage = (b64: string | undefined, x: number, y: number, w: number, h: number) => {
        if (!b64) return;
        try {
            const base64Data = b64.includes(',') ? b64.split(',')[1] : b64;
            if (base64Data?.length > 10) pdf.addImage(base64Data, 'JPEG', x, y, w, h);
        } catch (e) { console.error('[PDF] addImage fail', e); }
    };

    const getImgSrc = (img?: PooledImage, mode: string = 'original') => {
        if (!img) return undefined;
        if (mode === 'original') return img.image_b64;
        return (img as any).cached_features?.colors?._research_maps?.[mode] || img.image_b64;
    };

    const drawSmoothPath = (pts: { x: number; y: number }[], color: string, width: number, fill: boolean = false) => {
        if (pts.length < 2) return;
        pdf.setDrawColor(color);
        pdf.setLineWidth(width);
        
        pdf.moveTo(pts[0].x, pts[0].y);
        for (let i = 0; i < pts.length - 1; i++) {
            const p0 = pts[i];
            const p1 = pts[i + 1];
            const cp1x = p0.x + (p1.x - p0.x) / 2;
            pdf.curveTo(cp1x, p0.y, cp1x, p1.y, p1.x, p1.y);
        }
        if (fill) {
            pdf.fill();
        } else {
            pdf.stroke();
        }
    };

    // --- Cover ---
    setDarkTheme();
    pdf.setTextColor('#FFFFFF'); pdf.setFontSize(42); pdf.setFont('helvetica', 'bold');
    pdf.text('URBAN COLORIMETRY', 20, 50);
    pdf.setFontSize(18); pdf.setFont('helvetica', 'normal'); pdf.setTextColor('#00D5FF');
    pdf.text(options.poiName ? `CORRIDOR: ${options.poiName.toUpperCase()}` : 'CITY-WIDE VISUAL ARCHIVE', 20, 65);
    
    pdf.setDrawColor('#00D5FF'); pdf.setLineWidth(0.5);
    pdf.line(20, 75, 120, 75);

    pdf.setTextColor('#FFFFFF'); pdf.setFontSize(9); pdf.setFont('courier', 'normal');
    pdf.text(`[TIMESTAMP]   ${new Date().toLocaleString().toUpperCase()}`, 20, 90);
    pdf.text(`[LOCATIONS]   ${pairs.length} SAMPLED POINTS`, 20, 96);
    pdf.text(`[SPECTRUM]    RAINBOW + SEMANTIC CATEGORIES`, 20, 102);

    // --- Data Pre-processing ---
    const getTract = (lat: number, lng: number) => {
        if (!options.incomePolygons?.features) return { income: 'N/A', geoid: 'N/A' };
        try {
            const pt = turf.point([lng, lat]);
            for (const f of options.incomePolygons.features) {
                if (turf.booleanPointInPolygon(pt, f)) return { income: f.properties?.income || 'N/A', geoid: f.properties?.GEOID || 'N/A' };
            }
        } catch { /* noop */ }
        return { income: 'N/A', geoid: 'N/A' };
    };

    const tractMap: Record<string, any> = {};
    pairs.forEach(p => {
        const lat = p.lat || p.L?.lat || 0, lng = p.lng || p.L?.lng || 0, tract = getTract(lat, lng);
        if (tract.geoid === 'N/A') return;
        if (!tractMap[tract.geoid]) tractMap[tract.geoid] = { 
            geoid: tract.geoid, income: Number(tract.income) || 0, 
            pcts: {}, vibrancySum: 0, count: 0, palette: {},
            covE: [], chrE: [], uvoi: [],
            semanticE: { building: [], signage: [], road: [], sidewalk: [], vegetation: [] }
        };
        
        const tm = tractMap[tract.geoid];
        ['L', 'R'].forEach(side => {
            const img = side === 'L' ? p.L : p.R;
            if (!img?.cached_features) return;
            const cf = img.cached_features;

            // Basic color category shares
            const decomp = decomposeImageColors(cf) as any;
            Object.entries(decomp).forEach(([k, v]) => tm.pcts[k] = (tm.pcts[k] || 0) + (v as number));
            tm.vibrancySum += cf.stats?.vibrancy_score || 0;
            
            // Global Entropy
            const ent = computeEntropy(cf);
            if (ent) {
                tm.covE.push(ent.coverageEntropy);
                tm.chrE.push(ent.chromaticEntropy);
                tm.uvoi.push(ent.uvoi);
            }

            // Semantic layer entropy (category specific complexity)
            const instances: any[] = cf.instances || [];
            Object.keys(tm.semanticE).forEach(cat => {
                const catInstances = instances.filter(inst => 
                    (inst.canonical || '').toLowerCase() === cat || 
                    (cat === 'vegetation' && (inst.canonical || '').toLowerCase() === 'tree')
                );
                if (catInstances.length > 0) {
                    const allColWeights: { hex: string; weight: number }[] = [];
                    catInstances.forEach(inst => {
                        (inst.dominant_colors || []).forEach((c: any) => {
                            allColWeights.push({ hex: c.hex, weight: (c.weight || 0) * (inst.spatial_weight_pct || 1) });
                        });
                    });
                    
                    if (allColWeights.length > 0) {
                        const totalW = allColWeights.reduce((s, c) => s + c.weight, 0) || 1;
                        const ps = allColWeights.map(c => c.weight / totalW);
                        tm.semanticE[cat].push(shannonEntropy(ps));
                    }
                }
            });

            const pal = cf.colors?.overall_palette || [];
            pal.forEach((c: any) => tm.palette[c.hex] = (tm.palette[c.hex] || 0) + (c.weight || 0));
            tm.count++;
        });
    });

    const sortedTracts = Object.values(tractMap).sort((a: any, b: any) => a.income - b.income);
    if (sortedTracts.length === 0) return;

    const minInc = sortedTracts[0].income;
    const maxInc = sortedTracts[sortedTracts.length - 1].income;
    const getIncomeX = (inc: number, xStart: number, width: number) => {
        if (maxInc === minInc) return xStart + width / 2;
        return xStart + ((inc - minInc) / (maxInc - minInc)) * width;
    };

    const numericBands = sortedTracts.map((tm: any) => {
        return {
            ...tm,
            avgVib: tm.vibrancySum / tm.count,
            avgCovE: tm.covE.reduce((a: any, b: any) => a+b, 0) / (tm.covE.length || 1),
            avgChrE: tm.chrE.reduce((a: any, b: any) => a+b, 0) / (tm.chrE.length || 1),
            avgUvoi: tm.uvoi.reduce((a: any, b: any) => a+b, 0) / (tm.uvoi.length || 1),
            // --- Designed Color Filter ---
            // We deprioritize 'infrastructure' colors (Gray, Black, dull Brown) to let urban 'designed' hues stand out.
            dominantColor: (() => {
                const entries = Object.entries(tm.palette).sort((a:any, b:any) => b[1] - a[1]);
                if (entries.length === 0) return '#1F2937';
                
                // Find first non-muddy color with significant presence (>5%)
                const INFRA_COLORS = new Set(['#6B7280', '#1F2937', '#4B5563', '#374151', '#111827', '#000000']);
                const vibrant = entries.find(([hex, weight]) => !INFRA_COLORS.has(hex.toUpperCase()) && (weight as number) > 0.05);
                return vibrant ? vibrant[0] : entries[0][0];
            })(),
            categoryEntropy: Object.fromEntries(
                Object.entries(tm.semanticE).map(([cat, vals]: [string, any]) => [
                    cat, vals.length > 0 ? (vals.reduce((a:any,b:any)=>a+b,0) / vals.length) : 0
                ])
            )
        };
    });

    // --- Map Projection Context ---
    let minLng = 180, maxLng = -180, minLat = 90, maxLat = -90;
    let hasIncomePolygons = false;
    if (options.incomePolygons?.features) {
        hasIncomePolygons = true;
        options.incomePolygons.features.forEach((f: any) => {
            const coords = f.geometry?.type === 'Polygon' ? f.geometry.coordinates : f.geometry?.type === 'MultiPolygon' ? f.geometry.coordinates.flat() : [];
            coords.forEach((ring: any) => (Array.isArray(ring[0]) ? ring : [ring]).forEach((pt: any) => {
                if (!Array.isArray(pt)) return;
                if (pt[0] < minLng) minLng = pt[0]; if (pt[0] > maxLng) maxLng = pt[0];
                if (pt[1] < minLat) minLat = pt[1]; if (pt[1] > maxLat) maxLat = pt[1];
            }));
        });
        const lngPad = (maxLng - minLng) * 0.05, latPad = (maxLat - minLat) * 0.05;
        minLng -= lngPad; maxLng += lngPad; minLat -= latPad; maxLat += latPad;
    }

    const mapX = 20, mapY = 30, mapW = 175, mapH = 145;
    const project = (lng: number, lat: number) => ({
        x: mapX + ((lng - minLng) / (maxLng - minLng || 0.0001)) * mapW,
        y: mapY + mapH - ((lat - minLat) / (maxLat - minLat || 0.0001)) * mapH
    });

    // --- Section 0: ANALYTICAL COVERAGE ---
    pdf.addPage();
    setDarkTheme();
    pdf.setFontSize(22); pdf.setFont('helvetica', 'bold'); pdf.setTextColor('#FFFFFF');
    pdf.text('SECTION 0: ANALYTICAL COVERAGE', 20, 25);
    
    pdf.setFontSize(9); pdf.setFont('helvetica', 'normal'); pdf.setTextColor('#AAAAAA');
    pdf.text('Spatial extent of sampled street-level corridors. Dashed regions indicate potential scope gap.', 20, 32);

    if (hasIncomePolygons) {
        options.incomePolygons.features.forEach((f: any) => {
            const geoid = f.properties?.geoid || f.properties?.GEOID;
            const hasData = tractMap[geoid];
            const rings = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
            
            if (hasData) {
                pdf.setDrawColor('#00FF99'); pdf.setLineWidth(0.4);
                rings.forEach((ringSet: any) => ringSet.forEach((ring: any) => {
                    if (!ring || ring.length < 2) return;
                    const pts = ring.map((c: any) => project(c[0], c[1]));
                    const segs = pts.slice(1).map((pt: any, i: number) => [pt.x - pts[i].x, pt.y - pts[i].y]);
                    try { pdf.lines(segs, pts[0].x, pts[0].y, [1, 1], 'D', true); } catch { }
                }));
            } else {
                pdf.setDrawColor('#333344'); pdf.setLineWidth(0.1);
                pdf.setLineDashPattern([2, 2], 0);
                rings.forEach((ringSet: any) => ringSet.forEach((ring: any) => {
                    if (!ring || ring.length < 2) return;
                    const pts = ring.map((c: any) => project(c[0], c[1]));
                    const segs = pts.slice(1).map((pt: any, i: number) => [pt.x - pts[i].x, pt.y - pts[i].y]);
                    try { pdf.lines(segs, pts[0].x, pts[0].y, [1, 1], 'D', true); } catch { }
                }));
                pdf.setLineDashPattern([], 0);
            }
        });
    }

    // --- Section 1: CHROMATIC GEOGRAPHY ---
    pdf.addPage();
    setDarkTheme();
    pdf.setFontSize(22); pdf.setFont('helvetica', 'bold'); pdf.setTextColor('#FFFFFF');
    pdf.text('SECTION 1: CHROMATIC GEOGRAPHY', 20, 25);
    
    pdf.setFontSize(9); pdf.setFont('helvetica', 'normal'); pdf.setTextColor('#AAAAAA');
    pdf.text('Intentional mapping of dominant designed colors, excluding infrastructural gray/mud tones.', 20, 32);

    if (hasIncomePolygons) {
        options.incomePolygons.features.forEach((f: any) => {
            const geoid = f.properties?.geoid || f.properties?.GEOID;
            const tm = numericBands.find(b => b.geoid === geoid);
            const rings = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;

            if (tm) {
                pdf.setFillColor(tm.dominantColor); pdf.setDrawColor('#0A0C16'); pdf.setLineWidth(0.1);
                rings.forEach((ringSet: any) => ringSet.forEach((ring: any) => {
                    if (!ring || ring.length < 2) return;
                    const pts = ring.map((c: any) => project(c[0], c[1]));
                    const segs = pts.slice(1).map((pt: any, i: number) => [pt.x - pts[i].x, pt.y - pts[i].y]);
                    try { pdf.lines(segs, pts[0].x, pts[0].y, [1, 1], 'FD', true); } catch { }
                }));
            } else {
                pdf.setDrawColor('#1F2937'); pdf.setLineWidth(0.1);
                pdf.setLineDashPattern([1, 2], 0);
                rings.forEach((ringSet: any) => ringSet.forEach((ring: any) => {
                    if (!ring || ring.length < 2) return;
                    const pts = ring.map((c: any) => project(c[0], c[1]));
                    const segs = pts.slice(1).map((pt: any, i: number) => [pt.x - pts[i].x, pt.y - pts[i].y]);
                    try { pdf.lines(segs, pts[0].x, pts[0].y, [1, 1], 'D', true); } catch { }
                }));
                pdf.setLineDashPattern([], 0);
            }
        });
        
        pdf.setFontSize(8); pdf.setTextColor('#666666');
        pdf.text('*Tracts without GSV coverage are rendered in neutral dark gray.', mapX, mapY + mapH + 10);
    }

    // --- Section 2: Chromogram Page (The Barcode) ---
    pdf.addPage();
    setDarkTheme();
    pdf.setFontSize(22); pdf.setFont('helvetica', 'bold'); pdf.setTextColor('#FFFFFF');
    pdf.text('SECTION 2: VISUAL DNA', 20, 25);
    
    pdf.setFontSize(9); pdf.setFont('helvetica', 'normal'); pdf.setTextColor('#AAAAAA');
    pdf.text('Chromatic distribution barcode indexed by neighborhood median household income.', 20, 32);

    const chrX = 20, chrY = 45, chrW = 257, chrH = 110;
    if (numericBands.length > 0) {
        const bandW = chrW / numericBands.length;
        numericBands.forEach((band) => {
            const x = getIncomeX(band.income, chrX, chrW);
            const palette = Object.entries(band.palette).sort((a:any, b:any) => b[1] - a[1]).slice(0, 15);
            const total = palette.reduce((s, c) => s + (c[1] as number), 0) || 1;
            let cy = chrY;
            palette.forEach(([hex, weight]) => {
                const h = ((weight as number) / total) * chrH;
                pdf.setFillColor(hex); pdf.rect(x, cy, Math.max(0.5, bandW), h, 'F');
                cy += h;
            });
        });

        // Consistent X-Axis for Chromogram
        pdf.setDrawColor('#1F2937'); pdf.setLineWidth(0.2);
        pdf.line(chrX, chrY + chrH + 2, chrX + chrW, chrY + chrH + 2);
        
        [0, 25, 50, 75, 100].forEach(p => {
            const inc = minInc + (p/100)*(maxInc - minInc);
            const x = getIncomeX(inc, chrX, chrW);
            pdf.line(x, chrY + chrH + 2, x, chrY + chrH + 5);
            pdf.setFontSize(7); pdf.setTextColor('#AAAAAA');
            pdf.text(`$${Math.round(inc/1000)}k`, x, chrY + chrH + 10, { align: 'center' });
        });
        
        pdf.setFontSize(10); pdf.setFont('helvetica', 'bold'); pdf.setTextColor('#FFFFFF');
        pdf.text('INCOME GRADIENT (LOWER \u2192 HIGHER)', chrX + chrW/2, chrY + chrH + 22, { align: 'center' });
    }

    // --- Section 3: Chromatic Flow (Swanky Streamgraph) ---
    pdf.addPage();
    setDarkTheme();
    pdf.setFontSize(22); pdf.setFont('helvetica', 'bold'); pdf.setTextColor('#FFFFFF');
    pdf.text('SECTION 3: CHROMATIC FLOW', 20, 25);
    pdf.setFontSize(9); pdf.setFont('helvetica', 'normal'); pdf.setTextColor('#AAAAAA');
    pdf.text('Smoothed visual signature distribution across binned socio-economic categories.', 20, 32);

    if (numericBands.length > 1) {
        const gx = 50, gy = 45, gw = 220, gh = 130;
        
        // 1. BINNING: Group tracts into 15 income buckets to eliminate noise
        const binCount = 15;
        const bins: any[] = Array.from({ length: binCount }, (_, i) => ({
            income: minInc + (i / (binCount - 1)) * (maxInc - minInc),
            shares: Object.fromEntries(RAINBOW_CATEGORIES.map(c => [c, 0])),
            count: 0
        }));

        numericBands.forEach(b => {
            const binIdx = Math.min(binCount - 1, Math.floor(((b.income - minInc) / (maxInc - minInc || 1)) * binCount));
            RAINBOW_CATEGORIES.forEach(cat => {
                bins[binIdx].shares[cat] += (b.pcts[cat] || 0) / (b.count || 1);
            });
            bins[binIdx].count++;
        });

        const binnedData = bins.map(b => {
            const total = RAINBOW_CATEGORIES.reduce((s, c) => s + b.shares[c], 0) || 1;
            return {
                x: getIncomeX(b.income, gx, gw),
                shares: Object.fromEntries(RAINBOW_CATEGORIES.map(c => [c, b.shares[c] / total]))
            };
        });

        // 2. STACKING & SMOOTHING
        const getBaseline = (seriesIdx: number, bucketIdx: number) => {
            let sum = 0;
            for (let i = 0; i < seriesIdx; i++) {
                sum += binnedData[bucketIdx].shares[RAINBOW_CATEGORIES[i]];
            }
            return sum;
        };

        RAINBOW_CATEGORIES.forEach((cat, ci) => {
            const topPts = binnedData.map((d, i) => ({ x: d.x, y: gy + gh - (getBaseline(ci + 1, i) * gh) }));
            const botPts = binnedData.map((d, i) => ({ x: d.x, y: gy + gh - (getBaseline(ci, i) * gh) })).reverse();

            const color = CATEGORY_COLORS[cat];
            
            // --- Swanky Blending & Saturation Glow ---
            // We draw the band twice: a base semi-transparent layer and a saturated 'core' layer.
            
            // Base Layer (Soft Blending)
            pdf.setGState(new (pdf as any).GState({ opacity: 0.6 }));
            pdf.setFillColor(color);
            pdf.moveTo(topPts[0].x, topPts[0].y);
            for (let i = 0; i < topPts.length - 1; i++) {
                const p1 = topPts[i], p2 = topPts[i+1];
                const cpX = p1.x + (p2.x - p1.x) / 2;
                pdf.curveTo(cpX, p1.y, cpX, p2.y, p2.x, p2.y);
            }
            pdf.lineTo(botPts[0].x, botPts[0].y);
            for (let i = 0; i < botPts.length - 1; i++) {
                const p1 = botPts[i], p2 = botPts[i+1];
                const cpX = p1.x + (p2.x - p1.x) / 2;
                pdf.curveTo(cpX, p1.y, cpX, p2.y, p2.x, p2.y);
            }
            pdf.fill();

            // Core Layer (Saturated Centroid Glow)
            // Shift points toward the center of the band for the 'core'
            const coreTop = topPts.map((p, i) => ({ x: p.x, y: p.y + (botPts[botPts.length - 1 - i].y - p.y) * 0.2 }));
            const coreBot = botPts.map((p, i) => ({ x: p.x, y: p.y - (p.y - topPts[topPts.length - 1 - i].y) * 0.2 }));

            pdf.setGState(new (pdf as any).GState({ opacity: 0.9 }));
            pdf.moveTo(coreTop[0].x, coreTop[0].y);
            for (let i = 0; i < coreTop.length - 1; i++) {
                const p1 = coreTop[i], p2 = coreTop[i+1];
                const cpX = p1.x + (p2.x - p1.x) / 2;
                pdf.curveTo(cpX, p1.y, cpX, p2.y, p2.x, p2.y);
            }
            pdf.lineTo(coreBot[0].x, coreBot[0].y);
            for (let i = 0; i < coreBot.length - 1; i++) {
                const p1 = coreBot[i], p2 = coreBot[i+1];
                const cpX = p1.x + (p2.x - p1.x) / 2;
                pdf.curveTo(cpX, p1.y, cpX, p2.y, p2.x, p2.y);
            }
            pdf.fill();
        });
        
        pdf.setGState(new (pdf as any).GState({ opacity: 1.0 })); // Reset

        // 3. Y-AXIS LABELS (Swanky Swatches)
        const labelX = 20;
        RAINBOW_CATEGORIES.forEach((cat, ci) => {
            const y = gy + gh - (ci / RAINBOW_CATEGORIES.length) * gh;
            pdf.setFillColor(CATEGORY_COLORS[cat]);
            pdf.roundedRect(labelX, y - 10, 4, 4, 1, 1, 'F');
            pdf.setFontSize(7); pdf.setFont('helvetica', 'bold'); pdf.setTextColor('#FFFFFF');
            pdf.text(cat.toUpperCase(), labelX + 6, y - 7);
        });

        // 4. X-AXIS (Lighter & Cleaner)
        pdf.setDrawColor('#1F2937'); pdf.setLineWidth(0.2);
        pdf.line(gx, gy + gh + 2, gx + gw, gy + gh + 2);
        [0, 25, 50, 75, 100].forEach(p => {
            const inc = minInc + (p/100)*(maxInc - minInc);
            const x = getIncomeX(inc, gx, gw);
            pdf.setFontSize(7); pdf.setTextColor('#AAAAAA');
            pdf.text(`$${Math.round(inc/1000)}k`, x, gy + gh + 10, { align: 'center' });
        });
        pdf.setFontSize(9); pdf.setFont('helvetica', 'bold'); pdf.setTextColor('#FFFFFF');
        pdf.text('MEDIAN HOUSEHOLD INCOME', gx + gw/2, gy + gh + 20, { align: 'center' });
    }

    // --- Section 4: Semantic Complexity & Visual Order ---
    pdf.addPage();
    setDarkTheme();
    pdf.setFontSize(22); pdf.setFont('helvetica', 'bold'); pdf.setTextColor('#FFFFFF');
    pdf.text('SECTION 4: SEMANTIC COMPLEXITY', 20, 25);
    pdf.setFontSize(9); pdf.setFont('helvetica', 'normal'); pdf.setTextColor('#AAAAAA');
    pdf.text('The correlation between urban visual entropy (Complexity) and structural order (UVOI).', 20, 32);

    if (numericBands.length > 2) {
        const sx = 40, sy = 50, sw = 220, sh = 100;
        
        // Income Bins for Smoothing
        const binCount = 10;
        const bins = Array.from({ length: binCount }, (_, i) => ({
            income: minInc + (i / (binCount - 1)) * (maxInc - minInc),
            eSum: 0, uSum: 0, count: 0
        }));
        numericBands.forEach(b => {
            const idx = Math.min(binCount - 1, Math.floor(((b.income - minInc) / (maxInc - minInc || 1)) * binCount));
            bins[idx].eSum += b.avgChrE;
            bins[idx].uSum += b.avgUvoi;
            bins[idx].count++;
        });

        const ePts = bins.filter(b => b.count > 0).map(b => ({ x: getIncomeX(b.income, sx, sw), y: sy + sh - ((b.eSum/b.count) / 4) * sh }));
        const uPts = bins.filter(b => b.count > 0).map(b => ({ x: getIncomeX(b.income, sx, sw), y: sy + sh - (b.uSum/b.count) * sh }));

        // Complexity Trend (Neon Pink)
        drawSmoothPath(ePts, '#FF3366', 2.5);
        // Order Trend (Cyan)
        drawSmoothPath(uPts, '#00D5FF', 2.5);

        // Labels
        pdf.setFontSize(10); pdf.setTextColor('#FF3366'); pdf.text('CHROMATIC ENTROPY (COMPLEXITY)', sx + sw + 5, ePts[ePts.length-1].y);
        pdf.setTextColor('#00D5FF'); pdf.text('VISUAL ORDER INDEX (UVOI)', sx + sw + 5, uPts[uPts.length-1].y);

        // Axis
        pdf.setDrawColor('#333344'); pdf.setLineWidth(0.2);
        pdf.line(sx, sy + sh + 2, sx + sw, sy + sh + 2);
        [0, 50, 100].forEach(p => {
            const inc = minInc + (p/100)*(maxInc - minInc);
            const x = getIncomeX(inc, sx, sw);
            pdf.setFontSize(7); pdf.setTextColor('#AAAAAA');
            pdf.text(`$${Math.round(inc/1000)}k`, x, sy + sh + 10, { align: 'center' });
        });
    }

    // --- Section 5: Socio-Chromatic Correlations (Scatter Analysis) ---
    pdf.addPage();
    setDarkTheme();
    pdf.setFontSize(22); pdf.setFont('helvetica', 'bold'); pdf.setTextColor('#FFFFFF');
    pdf.text('SECTION 5: CORRELATION ANALYSIS', 20, 25);
    pdf.setFontSize(9); pdf.setFont('helvetica', 'normal'); pdf.setTextColor('#AAAAAA');
    pdf.text('Raw distribution of census tracts mapping Income against Chromatic Complexity.', 20, 32);

    if (numericBands.length > 0) {
        const scX = 40, scY = 45, scW = 100, scH = 80;
        
        // --- 5.1 Entropy Scatter ---
        pdf.setFontSize(10); pdf.setTextColor('#FFFFFF');
        pdf.text('5.1 CHROMATIC ENTROPY DISTRIBUTION', scX, scY - 5);
        
        pdf.setDrawColor('#1F2937'); pdf.setLineWidth(0.1);
        for(let i=0; i<=4; i++) {
            const y = scY + scH - (i/4)*scH;
            pdf.line(scX, y, scX + scW, y);
            pdf.setFontSize(6); pdf.setTextColor('#666666');
            pdf.text((i*1.0).toFixed(1), scX - 5, y + 2);
        }

        numericBands.forEach(b => {
            const x = getIncomeX(b.income, scX, scW);
            const y = scY + scH - (Math.min(4, b.avgChrE) / 4) * scH;
            const r = Math.sqrt(b.count) * 1.5;
            pdf.setFillColor(b.dominantColor);
            pdf.setDrawColor('#FFFFFF'); pdf.setLineWidth(0.1);
            pdf.circle(x, y, r, 'FD');
        });

        // --- 5.2 UVOI Scatter ---
        const scX2 = scX + scW + 30;
        pdf.setFontSize(10); pdf.setTextColor('#FFFFFF');
        pdf.text('5.2 VISUAL ORDER INDEX (UVOI)', scX2, scY - 5);

        pdf.setDrawColor('#1F2937'); pdf.setLineWidth(0.1);
        for(let i=0; i<=5; i++) {
            const y = scY + scH - (i/5)*scH;
            pdf.line(scX2, y, scX2 + scW, y);
            pdf.setFontSize(6); pdf.setTextColor('#666666');
            pdf.text((i*0.2).toFixed(1), scX2 - 5, y + 2);
        }

        numericBands.forEach(b => {
            const x = getIncomeX(b.income, scX2, scW);
            const y = scY + scH - (Math.min(1, b.avgUvoi) / 1) * scH;
            const r = Math.sqrt(b.count) * 1.5;
            pdf.setFillColor(b.dominantColor);
            pdf.setDrawColor('#FFFFFF'); pdf.setLineWidth(0.1);
            pdf.circle(x, y, r, 'FD');
        });

        pdf.setFontSize(8); pdf.setTextColor('#FFFFFF');
        pdf.text('MEDIAN HOUSEHOLD INCOME', scX + scW, scY + scH + 15, { align: 'center' });
    }
    
    // --- Section 6: Comparative Case Studies ---
    const userPair = allPairs[options.activeIndex];
    const chaoticTract = [...numericBands].sort((a,b) => b.avgChrE - a.avgChrE)[0];
    const orderedTract = [...numericBands].sort((a,b) => b.avgUvoi - a.avgUvoi)[0];

    const caseStudies = [];
    if (userPair) caseStudies.push({ type: 'USER CONTEXT', tract: getTract(userPair.lat || 0, userPair.lng || 0), pair: userPair });
    caseStudies.push({ type: 'COMPLEXITY FOCUS', tract: chaoticTract, pair: pairs.find(p => getTract(p.lat || 0, p.lng || 0).geoid === chaoticTract.geoid) });
    caseStudies.push({ type: 'ORDER FOCUS', tract: orderedTract, pair: pairs.find(p => getTract(p.lat || 0, p.lng || 0).geoid === orderedTract.geoid) });

    caseStudies.forEach((cs, ci) => {
        const { tract, pair, type } = cs;
        if (!tract || !pair) return;

        pdf.addPage();
        setDarkTheme();
        pdf.setFontSize(22); pdf.setFont('helvetica', 'bold'); pdf.setTextColor('#FFFFFF');
        pdf.text(`SECTION 6.${ci + 1}: ${type}`, 20, 25);
        
        pdf.setFontSize(10); pdf.setFont('helvetica', 'normal'); pdf.setTextColor('#00D5FF');
        pdf.text(`Tract: ${tract.geoid} | Income: $${tract.income.toLocaleString()} | Entropy: ${tract.avgChrE?.toFixed(3) || 'N/A'} bits`, 20, 32);

        const imgL = pair.L;
        const y = 40, w = 125, h = 93.75;
        if (imgL) {
            addSafeImage(imgL.image_b64, 20, y, w, h);
            addSafeImage(getImgSrc(imgL, options.overlayMode), 150, y, w, h);
            
            pdf.setFontSize(8); pdf.setTextColor('#AAAAAA');
            pdf.text('RAW STREET-LEVEL OBSERVATION', 20, y + h + 6);
            pdf.text(`ALGORITHMIC LENS: ${options.overlayMode.toUpperCase()}`, 150, y + h + 6);
            
            // Detailed Palette
            const pal = Object.entries(tract.palette || {}).sort((a:any, b:any) => b[1] - a[1]).slice(0, 24);
            const total = pal.reduce((s, c) => s + (c[1] as number), 0) || 1;
            let px = 20;
            pal.forEach(([hex, weight]) => {
                const pw = ((weight as number) / total) * 255;
                pdf.setFillColor(hex); pdf.rect(px, y + h + 15, pw, 15, 'F');
                px += pw;
            });
            pdf.setFontSize(9); pdf.setTextColor('#FFFFFF');
            pdf.text('AGGREGATED TRACT CHROMATIC SIGNATURE', 20, y + h + 35);
        }
    });

    // --- Section 7: Summary Analytics Table ---
    pdf.addPage();
    setDarkTheme();
    pdf.setFontSize(22); pdf.setFont('helvetica', 'bold'); pdf.setTextColor('#FFFFFF');
    pdf.text('SECTION 7: DATA MANIFEST', 20, 25);
    
    const tableData = numericBands.map(b => [
        b.geoid, 
        `$${Math.round(b.income/1000)}k`, 
        b.count, 
        b.avgVib.toFixed(2), 
        b.avgChrE.toFixed(3), 
        b.avgUvoi.toFixed(3)
    ]);
    
    autoTable(pdf, {
        startY: 40,
        head: [['TRACT ID', 'INCOME', 'SAMPLES', 'VIBRANCY', 'ENTROPY', 'UVOI']],
        body: tableData,
        theme: 'plain',
        styles: { fontSize: 8, textColor: [200, 200, 200], cellPadding: 3, font: 'courier' },
        headStyles: { textColor: [0, 213, 255], fontStyle: 'bold', borderBottom: { width: 0.5, color: [0, 213, 255] } },
        alternateRowStyles: { fillColor: [20, 24, 40] }
    } as any);

    pdf.save(`Boston_Urban_Color_Report_${Date.now()}.pdf`);
}
