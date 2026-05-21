import type { Site, Bounds, Point, SiteContext, RoadFeature } from '../types';
import { getSunPosition } from '../../../../utils/weather';

export interface SVGExportOptions {
    site: Site | null | undefined;
    context: SiteContext | null | undefined;
    roads: RoadFeature[];
    customShapes: any[];
    bounds: Bounds | null;
    width: number;
    height: number;
    zoom: number;
    offset: { x: number, y: number };
    morphologyMode?: string | null;
    gisLayer?: string | null;
    gisData?: any;
    walkabilityPolygon?: { lat: number, lng: number }[] | null;
    // Income Data
    showIncomeMap?: boolean;
    incomeData?: any;
    // Noise Map
    showNoiseMap?: boolean;
    // Shadow Options
    isShadowOverlayActive?: boolean;
    selectedSeasons?: string[];
    selectedTimes?: string[];
    solarTime?: number;
    solarDate?: Date;
    // Heatmap Image Data (Optional pre-rendered heatmap)
    shadowHeatmapDataURL?: string;
}

const escapeXML = (str: string): string => {
    return str.replace(/[<>&"']/g, (m) => {
        switch (m) {
            case '<': return '&lt;';
            case '>': return '&gt;';
            case '&': return '&amp;';
            case '"': return '&quot;';
            case "'": return '&apos;';
            default: return m;
        }
    });
};

const getTypologyColor = (type: string): string => {
    const t = type.toLowerCase();
    if (t.includes('triple') && t.includes('decker')) return '#f43f5e'; // Matching site.ts
    if (t.includes('duplex')) return '#fb923c';
    if (t.includes('townhouse')) return '#2dd4bf';
    if (t.includes('apartment')) return '#818cf8';
    if (t.includes('residential')) return '#fbbf24';
    return '#9ca3af';
};

const getBuildingTypeColor = (type: string, use: string = ''): string => {
    const t = type.toLowerCase();
    const u = use.toLowerCase();
    if (t.includes('residential') || t.includes('apartment') || t.includes('house')) return '#fbbf24';
    if (t.includes('commercial') || t.includes('retail') || t.includes('shop') || u.includes('shop') || t.includes('restaurant') || t.includes('cafe')) return '#f87171';
    if (t.includes('office')) return '#60a5fa';
    if (t.includes('industrial') || t.includes('warehouse')) return '#a855f7';
    if (t.includes('school') || t.includes('university') || t.includes('education')) return '#34d399';
    if (t.includes('healthcare') || t.includes('hospital') || t.includes('clinic')) return '#ec4899';
    if (t.includes('leisure') || t.includes('gym')) return '#10b981';
    if (t.includes('civic') || t.includes('public')) return '#94a3b8';
    return '#222'; // Default dark for others in SVG context
};

const getBuildingAgeColor = (year: number): string => {
    if (year === 0) return '#444';
    if (year < 1900) return '#78350f';
    if (year < 1940) return '#b45309';
    if (year < 1980) return '#71717a';
    return '#3b82f6';
};

const getLotTypologyColor = (typology: string): string => {
    const t = typology;
    if (t === 'Corner') return '#c084fc';
    if (t === 'Through') return '#f472b6';
    if (t === 'Island') return '#3b82f6';
    if (t === 'Standard') return '#94a3b8';
    return '#818cf8'; // Interior
};

const isPointInPolygon = (lat: number, lng: number, polygon: { lat: number, lng: number }[]) => {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const xi = polygon[i].lng, yi = polygon[i].lat;
        const xj = polygon[j].lng, yj = polygon[j].lat;
        const intersect = ((yi > lat) !== (yj > lat)) && (lng < (xj - xi) * (lat - yi) / (yj - yi) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
};

export const generateStrategySVG = (options: SVGExportOptions): string => {
    const { site, context, roads, customShapes, bounds, width, height, zoom, offset, walkabilityPolygon } = options;
    if (!bounds) return '';

    const dLng = bounds.maxLng - bounds.minLng;
    const dLat = bounds.maxLat - bounds.minLat;

    const avgLat = (bounds.minLat + bounds.maxLat) / 2;
    const cosLat = Math.cos(avgLat * Math.PI / 180);
    const worldWidth = dLng * cosLat;
    const worldHeight = dLat;
    const worldAspect = worldWidth / worldHeight;
    const aspect = width / height;

    let finalWidth = width;
    let finalHeight = height;
    let offsetX = 0;
    let offsetY = 0;

    if (aspect > worldAspect) {
        finalWidth = height * worldAspect;
        offsetX = (width - finalWidth) / 2;
    } else {
        finalHeight = width / worldAspect;
        offsetY = (height - finalHeight) / 2;
    }

    const pixelsPerMeter = finalHeight / (dLat * 111320);

    const project = (lat: number, lng: number): Point => {
        // Core projection to 0..width, 0..height
        const px = ((lng - bounds.minLng) / dLng) * finalWidth + offsetX;
        const py = height - (((lat - bounds.minLat) / dLat) * finalHeight + offsetY);

        // Apply Zoom and Offset (relative to center)
        const centerX = width / 2;
        const centerY = height / 2;

        const finalX = centerX + offset.x + (px - centerX) * zoom;
        const finalY = centerY + offset.y + (py - centerY) * zoom;

        return {
            x: Math.round(finalX * 100) / 100,
            y: Math.round(finalY * 100) / 100
        };
    };

    let svgContent = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
  <defs>
    <style>
      .site-boundary { fill: rgba(0, 0, 0, 0.02); stroke: black; stroke-width: ${2.5 / zoom}; stroke-dasharray: 4,4; }
      .footprint { fill: #f9f9fb; stroke: #cbd5e1; stroke-width: ${0.4 / zoom}; }
      .pavement { fill: none; stroke: #e2e8f0; stroke-linecap: round; stroke-linejoin: round; }
      .sidewalk { fill: none; stroke: #f1f5f9; stroke-linecap: round; stroke-linejoin: round; }
      .railway { fill: none; stroke: #94a3b8; stroke-dasharray: 4,2; }
      .railway-base { fill: none; stroke: #cbd5e1; }
      .walkability { fill: rgba(34, 197, 94, 0.12); stroke: #22c55e; stroke-width: ${1.5 / zoom}; }
      .poi-marker { fill: white; stroke: #475569; stroke-width: ${0.8 / zoom}; }
      .poi-marker-outside { fill: #f1f5f9; stroke: #94a3b8; stroke-width: ${0.6 / zoom}; opacity: 0.4; }
      .poi-text { font-family: 'Inter', sans-serif; font-size: 7px; fill: #1e293b; font-weight: 500; }
      .poi-text-outside { font-family: 'Inter', sans-serif; font-size: 6px; fill: #94a3b8; opacity: 0.4; }
      .road-text { font-family: 'Inter', sans-serif; font-size: 5px; fill: #94a3b8; text-anchor: middle; dominant-baseline: middle; }
    </style>
    <filter id="shadowBlur" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="2" />
    </filter>
  </defs>
  <rect width="100%" height="100%" fill="#ffffff" />`;

    // 0. GIS Layer (Bottom) - UHI with Sub-layers
    if (options.gisLayer === 'uhi' && options.gisData?.uhi) {
        const uhi = options.gisData.uhi;
        if (uhi.grid && uhi.bounds) {
            // Add a specific blur filter for UHI to make it look blended
            svgContent = svgContent.replace('</defs>', `  <filter id="uhiBlur" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="3" />
    </filter>\n  </defs>`);

            svgContent += '\n  <g id="uhi" class="gis-layer" filter="url(#uhiBlur)">';
            const rows = uhi.grid.length;
            const cols = uhi.grid[0].length;
            const dLatUHI = (uhi.bounds.max_lat - uhi.bounds.min_lat) / rows;
            const dLngUHI = (uhi.bounds.max_lng - uhi.bounds.min_lng) / cols;

            // Buckets for grouping
            const uhiGroups: Record<string, string> = {
                high: '',
                mid: '',
                low: ''
            };

            for (let i = 0; i < rows; i++) {
                for (let j = 0; j < cols; j++) {
                    const cellLat = uhi.bounds.min_lat + i * dLatUHI;
                    const cellLng = uhi.bounds.min_lng + j * dLngUHI;

                    const p1 = project(cellLat, cellLng);
                    const p2 = project(cellLat + dLatUHI, cellLng + dLngUHI);

                    const x = Math.min(p1.x, p2.x);
                    const y = Math.min(p1.y, p2.y);
                    const w = Math.abs(p2.x - p1.x);
                    const h = Math.abs(p2.y - p1.y);

                    const val = uhi.grid[i][j];
                    let color = '#eab308';
                    let category = 'mid';

                    if (options.gisData.uhi.legend && options.gisData.uhi.legend.length >= 3) {
                        const l = options.gisData.uhi.legend;
                        // Use a mid-point logic to categorize
                        const coolLimit = (l[0].temp + l[1].temp) / 2;
                        const hotLimit = (l[1].temp + l[2].temp) / 2;

                        if (val < coolLimit) { category = 'low'; color = l[0].color; }
                        else if (val > hotLimit) { category = 'high'; color = l[2].color; }
                        else { category = 'mid'; color = l[1].color; }
                    } else {
                        if (val < 25) { category = 'low'; color = '#00ffcc'; }
                        else if (val > 32) { category = 'high'; color = '#ff3300'; }
                        else { category = 'mid'; color = '#ffcc00'; }
                    }

                    uhiGroups[category] += `\n    <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color}" stroke="none" opacity="0.6" />`;
                }
            }

            if (uhiGroups.high) svgContent += `\n  <g id="uhi-high" label="High Temperature">${uhiGroups.high}\n  </g>`;
            if (uhiGroups.mid) svgContent += `\n  <g id="uhi-mid" label="Medium Temperature">${uhiGroups.mid}\n  </g>`;
            if (uhiGroups.low) svgContent += `\n  <g id="uhi-low" label="Low Temperature">${uhiGroups.low}\n  </g>`;

            svgContent += '\n  </g>';
        }
    }

    // 0.1 Layer: Noise Map (Orange Glow Underlay)
    if (options.showNoiseMap) {
        svgContent += '\n  <g id="noise-map" class="noise-layer">';
        roads.forEach(road => {
            if (road.category === 'Highway' || road.category === 'Arterial' || (road.estimated_capacity || 0) > 1500) {
                const path = road.points.map((p: any, i: number) => {
                    const pt = project(p.lat, p.lng);
                    return `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`;
                }).join(' ');

                const isHighway = road.category === 'Highway';
                const outerWidth = (isHighway ? 40 : 20) * pixelsPerMeter * zoom;
                const innerWidth = (isHighway ? 20 : 10) * pixelsPerMeter * zoom;

                svgContent += `\n    <path d="${path}" stroke="#f97316" stroke-width="${outerWidth}" stroke-opacity="0.05" fill="none" stroke-linecap="round" stroke-linejoin="round" />`;
                svgContent += `\n    <path d="${path}" stroke="#f97316" stroke-width="${innerWidth}" stroke-opacity="0.1" fill="none" stroke-linecap="round" stroke-linejoin="round" />`;
            }
        });
        svgContent += '\n  </g>';
    }

    // 0.25 Layer: Income Underlay
    if (options.showIncomeMap && options.incomeData && options.incomeData.features) {
        const features = options.incomeData.features;
        svgContent += '\n  <g id="income-map" class="income-layer">';
        features.forEach((f: any) => {
            const geom = f.geometry;
            if (!geom) return;
            if (geom.type === 'Polygon') {
                geom.coordinates.forEach((ring: any[]) => {
                    const points = ring.map(([lng, lat]) => {
                        const pt = project(lat, lng);
                        return `${pt.x},${pt.y}`;
                    }).join(' ');
                    const color = f.properties.fill || '#555';
                    svgContent += `\n    <polygon points="${points}" fill="${color}" stroke="none" opacity="0.4" />`;
                });
            }
        });
        svgContent += '\n  </g>';
    }

    // 0.5 Layer: Shadows
    const renderShadow = (sunPos: { altitude: number, azimuth: number }, opacity: number = 0.2) => {
        if (sunPos.altitude <= 0) return '';

        let paths = '';
        const radAlt = sunPos.altitude * Math.PI / 180;
        const radAz = sunPos.azimuth * Math.PI / 180;
        const shadowLenFactor = 1 / Math.tan(radAlt);

        const metersPerDegreeLat = 111320;
        const midLat = (bounds.minLat + bounds.maxLat) / 2;
        const metersPerDegreeLng = 111320 * Math.cos(midLat * Math.PI / 180);
        const ppmLat = (finalHeight / (bounds.maxLat - bounds.minLat)) / metersPerDegreeLat;
        const ppmLng = (finalWidth / (bounds.maxLng - bounds.minLng)) / metersPerDegreeLng;

        const sDX = -Math.sin(radAz) * shadowLenFactor * ppmLng;
        const sDY = Math.cos(radAz) * shadowLenFactor * ppmLat;

        const generateShadowPath = (points: { lat: number, lng: number }[], h: number) => {
            if (!points || points.length < 3) return '';
            const basePts = points.map(p => project(p.lat, p.lng));
            const scaledSDX = sDX * zoom;
            const scaledSDY = sDY * zoom;
            const shadowPts = basePts.map(p => ({ x: p.x + scaledSDX * h, y: p.y + scaledSDY * h }));

            let pathStr = '';
            for (let i = 0; i < basePts.length; i++) {
                const next = (i + 1) % basePts.length;
                const p1 = basePts[i];
                const p2 = shadowPts[i];
                const p3 = shadowPts[next];
                const p4 = basePts[next];
                if (isNaN(p1.x) || isNaN(p2.x)) continue;
                pathStr += ` M ${p1.x} ${p1.y} L ${p2.x} ${p2.y} L ${p3.x} ${p3.y} L ${p4.x} ${p4.y} Z`;
            }
            if (shadowPts.length > 0 && !isNaN(shadowPts[0].x)) {
                pathStr += ' M ' + shadowPts.map(p => `${p.x} ${p.y}`).join(' ') + ' Z';
            }
            return pathStr;
        };

        if (site) {
            const h = 15;
            paths += generateShadowPath(site.points, h);
        }

        context?.footprints?.forEach((f: any) => {
            const h = typeof f.height === 'number' ? f.height : (typeof f.levels === 'number' ? f.levels * 3.5 : 10);
            paths += generateShadowPath(f.points, h);
        });

        return `<path d="${paths}" fill="black" stroke="none" opacity="${opacity}" />`;
    };

    if (options.isShadowOverlayActive && options.shadowHeatmapDataURL) {
        if (site && site.points && site.points.length > 2) {
            const sitePath = site.points.map((p, i) => {
                const pt = project(p.lat, p.lng);
                return `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`;
            }).join(' ') + ' Z';
            svgContent = svgContent.replace('<defs>', `<defs>\n    <clipPath id="siteClip">\n      <path d="${sitePath}" />\n    </clipPath>`);
        }

        const currentYear = new Date().getFullYear();
        const seasonsMap: Record<string, number> = { winter: 0, spring: 3, summer: 6, fall: 9 };
        const timesMap: Record<string, number> = { morning: 8.5, noon: 12.0, evening: 17.6 };
        const seasonColors: Record<string, string> = { winter: '#3b82f6', spring: '#22c55e', summer: '#f97316', fall: '#a855f7' };

        svgContent += '\n  <g id="shadows-overlay" class="shadows-layer" clip-path="url(#siteClip)">';
        options.selectedSeasons?.forEach(season => {
            const month = seasonsMap[season];
            const color = seasonColors[season];

            options.selectedTimes?.forEach(timeLabel => {
                let timePath = '';
                const time = timesMap[timeLabel.toLowerCase()];
                if (time === undefined) return;
                const date = new Date(currentYear, month, 15);
                date.setHours(Math.floor(time), (time % 1) * 60);
                const sunPos = getSunPosition(date, avgLat, (bounds.minLng + bounds.maxLng) / 2);
                if (sunPos.altitude <= 0) return;

                const radAltOffset = sunPos.altitude * Math.PI / 180;
                const radAzOffset = sunPos.azimuth * Math.PI / 180;
                const shadowLenFactorOffset = 1 / Math.tan(radAltOffset);
                const metersPerDegreeLatOffset = 111320;
                const midLatOffset = (bounds.minLat + bounds.maxLat) / 2;
                const metersPerDegreeLngOffset = 111320 * Math.cos(midLatOffset * Math.PI / 180);

                const ppmLatOffset = (finalHeight / (bounds.maxLat - bounds.minLat)) / metersPerDegreeLatOffset;
                const ppmLngOffset = (finalWidth / (bounds.maxLng - bounds.minLng)) / metersPerDegreeLngOffset;

                const sDXOffset = -Math.sin(radAzOffset) * shadowLenFactorOffset * ppmLngOffset * zoom;
                const sDYOffset = Math.cos(radAzOffset) * shadowLenFactorOffset * ppmLatOffset * zoom;

                const makeShadow = (pts: { lat: number, lng: number }[], h: number) => {
                    const base = pts.map(p => project(p.lat, p.lng));
                    const shadow = base.map(p => ({ x: p.x + sDXOffset * h, y: p.y + sDYOffset * h }));
                    let pStr = '';
                    for (let i = 0; i < base.length; i++) {
                        const n = (i + 1) % base.length;
                        const bp = base[i];
                        const sp = shadow[i];
                        const spn = shadow[n];
                        const bpn = base[n];
                        if (isNaN(bp.x) || isNaN(sp.x)) continue;
                        pStr += ` M ${bp.x} ${bp.y} L ${sp.x} ${sp.y} L ${spn.x} ${spn.y} L ${bpn.x} ${bpn.y} Z`;
                    }
                    if (shadow.length > 0 && !isNaN(shadow[0].x)) {
                        pStr += ' M ' + shadow.map(p => `${p.x} ${p.y}`).join(' ') + ' Z';
                    }
                    return pStr;
                };

                context?.footprints?.forEach((f: any) => {
                    const h = typeof f.height === 'number' ? f.height : (typeof f.levels === 'number' ? f.levels * 3.5 : 10);
                    timePath += makeShadow(f.points, h);
                });
                customShapes?.forEach((s: any) => {
                    const h = s.height || 10;
                    if (s.points && s.points.length > 2) timePath += makeShadow(s.points, h);
                });

                if (timePath) {
                    svgContent += `\n    <path d="${timePath}" fill="${color}" stroke="none" opacity="0.15" />`;
                }
            });
        });
        svgContent += '\n  </g>';

        if (options.selectedSeasons && options.selectedSeasons.length > 0) {
            const legendW = 60;
            const legendH = 10 + (options.selectedSeasons.length * 8);
            const lx = width - legendW - 10;
            const ly = height - legendH - 10;
            svgContent += `\n  <g id="legend-shadows" transform="translate(${lx}, ${ly})">`;
            svgContent += `\n    <rect width="${legendW}" height="${legendH}" rx="4" fill="rgba(255, 255, 255, 0.8)" stroke="#e2e8f0" stroke-width="0.5" />`;
            svgContent += `\n    <text x="5" y="8" font-family="Inter" font-size="6" font-weight="600" fill="#334155">Shadow Analysis</text>`;
            options.selectedSeasons.forEach((season, i) => {
                const color = seasonColors[season] || '#333';
                const y = 16 + (i * 8);
                svgContent += `\n    <circle cx="8" cy="${y}" r="2.5" fill="${color}" />`;
                svgContent += `\n    <text x="15" y="${y + 2}" font-family="Inter" font-size="5" fill="#475569" style="text-transform: capitalize;">${season}</text>`;
            });
            svgContent += '\n  </g>';
        }
    } else if (options.solarDate && options.solarTime !== undefined && !options.isShadowOverlayActive) {
        svgContent += '\n  <g id="shadows" class="shadows-layer" filter="url(#shadowBlur)">';
        const date = new Date(options.solarDate);
        date.setHours(Math.floor(options.solarTime), (options.solarTime % 1) * 60);
        const sunPos = getSunPosition(date, avgLat, (bounds.minLng + bounds.maxLng) / 2);
        svgContent += '\n    ' + renderShadow(sunPos, 0.4);
        svgContent += '\n  </g>';
    }

    const getRoadWidths = (road: RoadFeature) => {
        const type = (road.type || '').toLowerCase();
        const category = road.category;
        if (category === 'rail') return { pavement: 3, sidewalk: 5, isRail: true };
        let pWidth = 5;
        let sWidth = 9;
        if (type.includes('motorway')) { pWidth = 14; sWidth = 22; }
        else if (type.includes('primary') || type.includes('trunk')) { pWidth = 10; sWidth = 16; }
        else if (type.includes('secondary')) { pWidth = 9; sWidth = 13; }
        else if (type.includes('tertiary')) { pWidth = 7; sWidth = 11; }
        else if (type.includes('residential')) { pWidth = 5; sWidth = 9; }
        else if (type.includes('service') || type.includes('unclassified')) { pWidth = 3.5; sWidth = 6; }
        return { pavement: pWidth, sidewalk: sWidth, isRail: false };
    };

    svgContent += '\n  <g id="sidewalks" class="sidewalks-layer">';
    roads.forEach(road => {
        if (road.points && road.points.length > 1 && road.category !== 'rail') {
            const path = road.points.map((p: any, i: number) => {
                const pt = project(p.lat, p.lng);
                return `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`;
            }).join(' ');
            const { sidewalk } = getRoadWidths(road);
            const strokeWidth = sidewalk * pixelsPerMeter * zoom;
            svgContent += `\n    <path d="${path}" class="sidewalk" style="stroke-width: ${strokeWidth}px" />`;
        }
    });
    svgContent += '\n  </g>';

    svgContent += '\n  <g id="transportation" class="transportation-layer">';
    roads.forEach(road => {
        if (road.points && road.points.length > 1) {
            const path = road.points.map((p: any, i: number) => {
                const pt = project(p.lat, p.lng);
                return `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`;
            }).join(' ');
            const { pavement, isRail } = getRoadWidths(road);
            const strokeWidth = pavement * pixelsPerMeter * zoom;
            if (isRail) {
                const baseWidth = (pavement + 2) * pixelsPerMeter * zoom;
                svgContent += `\n    <path d="${path}" class="railway-base" style="stroke-width: ${baseWidth}px" />`;
                svgContent += `\n    <path d="${path}" class="railway" style="stroke-width: ${strokeWidth}px" />`;
            } else {
                svgContent += `\n    <path d="${path}" class="pavement" style="stroke-width: ${strokeWidth}px" />`;
            }
        }
    });
    svgContent += '\n  </g>';

    if (context?.footprints) {
        svgContent += '\n  <g id="footprints" class="footprints-layer">';
        context.footprints.forEach(fp => {
            if (fp.points && fp.points.length > 2) {
                const points = fp.points.map(p => {
                    const pt = project(p.lat, p.lng);
                    return `${pt.x},${pt.y}`;
                }).join(' ');
                let color = '#f9f9fb';
                const fpData = fp as any;

                if (options.morphologyMode === 'type') {
                    color = getBuildingTypeColor(fpData.type || 'yes', fpData.use || '');
                } else if (options.morphologyMode === 'age') {
                    let year = 0;
                    if (fpData.year_built) {
                        const match = String(fpData.year_built).match(/(\d{4})/);
                        if (match) year = parseInt(match[0]);
                    }
                    color = getBuildingAgeColor(year);
                } else if (options.morphologyMode === 'typology') {
                    color = getTypologyColor(fpData.type || '');
                } else if (options.morphologyMode === 'lot') {
                    color = getLotTypologyColor(fpData.typology || 'Interior');
                }

                svgContent += `\n    <polygon points="${points}" class="footprint" style="fill: ${color}" />`;
            }
        });
        svgContent += '\n  </g>';
    }

    if (walkabilityPolygon && walkabilityPolygon.length > 2) {
        svgContent += '\n  <g id="walkability" class="walkability-layer">';
        const points = walkabilityPolygon.map(p => {
            const pt = project(p.lat, p.lng);
            return `${pt.x},${pt.y}`;
        }).join(' ');
        svgContent += `\n    <polygon points="${points}" class="walkability" />`;
        svgContent += '\n  </g>';
    }

    if (site && site.points.length > 0) {
        svgContent += '\n  <g id="site" class="site-layer">';
        const points = site.points.map(p => {
            const pt = project(p.lat, p.lng);
            return `${pt.x},${pt.y}`;
        }).join(' ');
        svgContent += `\n    <polygon points="${points}" class="site-boundary" />`;
        svgContent += '\n  </g>';
    }

    if (context?.pois) {
        svgContent += '\n  <g id="pois" class="pois-layer">';
        context.pois.forEach(poi => {
            const pt = project(poi.coords.lat, poi.coords.lng);
            const isInside = walkabilityPolygon ? isPointInPolygon(poi.coords.lat, poi.coords.lng, walkabilityPolygon) : true;
            const markerClass = isInside ? 'poi-marker' : 'poi-marker-outside';
            svgContent += `\n    <circle cx="${pt.x}" cy="${pt.y}" r="${1.2 / zoom}" class="${markerClass}" />`;
        });
        svgContent += '\n  </g>';
    }

    svgContent += '\n  <g id="labels" class="labels-layer">';
    if (context?.pois) {
        context.pois.forEach(poi => {
            const pt = project(poi.coords.lat, poi.coords.lng);
            const isInside = walkabilityPolygon ? isPointInPolygon(poi.coords.lat, poi.coords.lng, walkabilityPolygon) : true;
            const textClass = isInside ? 'poi-text' : 'poi-text-outside';
            svgContent += `\n    <text x="${pt.x + (2.5 / zoom)}" y="${pt.y + (1.5 / zoom)}" class="${textClass}">${escapeXML(poi.name)}</text>`;
        });
    }
    roads.forEach(road => {
        if (road.name && road.points.length > 1) {
            const midIdx = Math.floor(road.points.length / 2);
            const pt = project(road.points[midIdx].lat, road.points[midIdx].lng);
            svgContent += `\n    <text x="${pt.x}" y="${pt.y}" class="road-text">${escapeXML(road.name)}</text>`;
        }
    });
    svgContent += '\n  </g>';

    if (customShapes.length > 0) {
        svgContent += '\n  <g id="annotations" class="annotations-layer">';
        customShapes.forEach(shape => {
            if (shape.points && shape.points.length > 1) {
                const points = shape.points.map((p: any) => {
                    const pt = project(p.lat, p.lng);
                    return `${pt.x},${pt.y}`;
                }).join(' ');
                if (shape.type === 'rectangle' || shape.type === 'polygon' || shape.type === 'zone') {
                    svgContent += `\n    <polygon points="${points}" fill="none" stroke="#7c3aed" stroke-width="${1 / zoom}" stroke-dasharray="2,2" />`;
                } else if (shape.type === 'line' || shape.type === 'path' || shape.type === 'section') {
                    const path = shape.points.map((p: any, i: number) => {
                        const pt = project(p.lat, p.lng);
                        return `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`;
                    }).join(' ');
                    svgContent += `\n    <path d="${path}" fill="none" stroke="#2563eb" stroke-width="${1.5 / zoom}" />`;
                }
            }
        });
        svgContent += '\n  </g>';
    }

    let legendContent = '';
    const legendWidth = 100;
    let legendHeight = 0;
    let legendItems: { color: string, label: string }[] = [];
    let legendTitle = '';

    if (options.gisLayer === 'uhi' && options.gisData?.uhi) {
        legendTitle = 'Urban Heat Island';
        if (options.gisData.uhi.legend && options.gisData.uhi.legend.length >= 3) {
            const l = options.gisData.uhi.legend;
            legendItems = [
                { color: l[2].color, label: `Hot (${Math.round(l[2].temp)}°C)` },
                { color: l[1].color, label: `Moderate (${Math.round(l[1].temp)}°C)` },
                { color: l[0].color, label: `Cool (${Math.round(l[0].temp)}°C)` }
            ];
        } else {
            legendItems = [
                { color: '#ff3300', label: 'Hot (> 32°C)' },
                { color: '#ffcc00', label: 'Moderate' },
                { color: '#00ffcc', label: 'Cool (< 25°C)' }
            ];
        }
    } else if (options.gisLayer === 'infrastructure') {
        legendTitle = 'Hidden Infrastructure';
        legendItems = [
            { color: '#ef4444', label: 'High Voltage (Real)' },
            { color: '#f97316', label: 'Telecom (Real)' },
            { color: '#8d6e63', label: 'Waste/Recycling (Real)' },
            { color: '#a855f7', label: 'Inferred Sewer (Sim)' },
            { color: '#3b82f6', label: 'Inferred Water (Sim)' }
        ];
    } else if (options.gisLayer === 'cultural') {
        legendTitle = 'Cultural Pulse';
        legendItems = [
            { color: 'rgba(234, 88, 12, 0.9)', label: 'Vibrant Destination' },
            { color: 'rgba(251, 146, 60, 0.6)', label: 'Community Hub' },
            { color: 'rgba(255, 237, 213, 0.4)', label: 'Low Activity' }
        ];
    } else if (options.showIncomeMap) {
        legendTitle = 'Socioeconomic Profile';
        legendItems = [
            { label: '> $100k', color: '#a50f15' },
            { label: '$75k-100k', color: '#de2d26' },
            { label: '$50k-75k', color: '#fb6a4a' },
            { label: '$30k-50k', color: '#fcae91' },
            { label: '< $30k', color: '#fee5d9' },
        ];
    }

    if (legendTitle && legendItems.length > 0) {
        legendHeight = 32 + (legendItems.length * 16);
        const lx = width - legendWidth - 16;
        const ly = height - legendHeight - 16;
        legendContent += `\n  <g id="legend-gis" transform="translate(${lx}, ${ly})">`;
        legendContent += `\n    <rect width="${legendWidth}" height="${legendHeight}" rx="6" fill="rgba(255, 255, 255, 0.9)" stroke="#cbd5e1" stroke-width="0.5" />`;
        legendContent += `\n    <text x="8" y="16" font-family="Inter" font-size="8" font-weight="600" fill="#1e293b" style="text-transform: uppercase; letter-spacing: 0.5px;">${legendTitle}</text>`;
        legendItems.forEach((item, i) => {
            const y = 32 + (i * 14);
            legendContent += `\n    <rect x="8" y="${y - 6}" width="12" height="4" rx="1" fill="${item.color}" />`;
            legendContent += `\n    <text x="26" y="${y + 1}" font-family="Inter" font-size="7" fill="#475569">${escapeXML(item.label)}</text>`;
        });
        legendContent += '\n  </g>';
    } else if (options.morphologyMode) {
        // Morphology Legend
        legendTitle = options.morphologyMode.toUpperCase() + ' MORPHOLOGY';
        if (options.morphologyMode === 'type') {
            legendItems = [
                { color: '#fbbf24', label: 'Residential' },
                { color: '#f87171', label: 'Commercial' },
                { color: '#60a5fa', label: 'Office' },
                { color: '#a855f7', label: 'Industrial' },
                { color: '#34d399', label: 'Education' },
                { color: '#ec4899', label: 'Healthcare' },
                { color: '#10b981', label: 'Leisure' },
                { color: '#94a3b8', label: 'Civic/Public' }
            ];
        } else if (options.morphologyMode === 'age') {
            legendItems = [
                { color: '#78350f', label: 'Pre-1900' },
                { color: '#b45309', label: '1900-1940' },
                { color: '#71717a', label: '1940-1980' },
                { color: '#3b82f6', label: 'Modern (1980+)' },
                { color: '#444', label: 'Unknown' }
            ];
        } else if (options.morphologyMode === 'typology') {
            legendItems = [
                { color: '#f43f5e', label: 'Triple Decker' },
                { color: '#fb923c', label: 'Duplex' },
                { color: '#2dd4bf', label: 'Townhouse' },
                { color: '#818cf8', label: 'Apartment' },
                { color: '#fbbf24', label: 'Residential' },
                { color: '#9ca3af', label: 'Other/Misc' }
            ];
        } else if (options.morphologyMode === 'lot') {
            legendItems = [
                { color: '#c084fc', label: 'Corner Lot' },
                { color: '#f472b6', label: 'Through Lot' },
                { color: '#3b82f6', label: 'Island Lot' },
                { color: '#94a3b8', label: 'Standard' },
                { color: '#818cf8', label: 'Interior' }
            ];
        }

        if (legendItems.length > 0) {
            legendHeight = 32 + (legendItems.length * 16);
            const lx = width - legendWidth - 16;
            const ly = height - legendHeight - 16;
            legendContent += `\n  <g id="legend-morphology" transform="translate(${lx}, ${ly})">`;
            legendContent += `\n    <rect width="${legendWidth}" height="${legendHeight}" rx="6" fill="rgba(255, 255, 255, 0.9)" stroke="#cbd5e1" stroke-width="0.5" />`;
            legendContent += `\n    <text x="8" y="16" font-family="Inter" font-size="8" font-weight="600" fill="#1e293b" style="text-transform: uppercase; letter-spacing: 0.5px;">${legendTitle}</text>`;
            legendItems.forEach((item, i) => {
                const y = 32 + (i * 14);
                legendContent += `\n    <rect x="8" y="${y - 6}" width="12" height="4" rx="1" fill="${item.color}" />`;
                legendContent += `\n    <text x="26" y="${y + 1}" font-family="Inter" font-size="7" fill="#475569">${escapeXML(item.label)}</text>`;
            });
            legendContent += '\n  </g>';
        }
    }
    svgContent += legendContent;

    // 9. Walkability Infographic (Top Left)
    if (options.walkabilityPolygon && walkabilityPolygon && walkabilityPolygon.length > 2 && context?.pois) {
        const counts: Record<string, number> = {};
        context.pois.forEach((p: any) => {
            const type = p.type || 'other';
            counts[type] = (counts[type] || 0) + 1;
        });
        const total = context.pois.length;
        const topCategories = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 4);
        const infoW = 110;
        const infoH = 50 + (topCategories.length * 12);
        svgContent += `\n  <g id="walkability-info" transform="translate(16, 16)">`;
        svgContent += `\n    <rect width="${infoW}" height="${infoH}" rx="8" fill="rgba(30, 41, 59, 0.9)" stroke="#3b82f6" stroke-width="1" />`;
        svgContent += `\n    <text x="10" y="20" font-family="Inter" font-size="9" font-weight="800" fill="#fff">WALKABILITY_INSIGHTS</text>`;
        svgContent += `\n    <text x="10" y="32" font-family="Inter" font-size="7" fill="#60a5fa">5-MIN RADIUS SUMMARY</text>`;
        svgContent += `\n    <text x="10" y="48" font-family="Inter" font-size="12" font-weight="900" fill="#fff">${total} POIs</text>`;
        topCategories.forEach(([cat, count], i) => {
            const yOffset = 62 + (i * 12);
            svgContent += `\n    <rect x="10" y="${yOffset - 5}" width="4" height="4" rx="1" fill="#3b82f6" />`;
            svgContent += `\n    <text x="18" y="${yOffset}" font-family="Inter" font-size="7" fill="#94a3b8" style="text-transform: uppercase;">${escapeXML(cat)}</text>`;
            svgContent += `\n    <text x="${infoW - 10}" y="${yOffset}" font-family="Inter" font-size="7" fill="#fff" text-anchor="end">${count}</text>`;
        });
        svgContent += '\n  </g>';
    }

    svgContent += '\n</svg>';
    return svgContent;
};;
