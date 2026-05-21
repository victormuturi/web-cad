// ── mapLayers.ts ─────────────────────────────────────────────────────────────
// Static Mapbox layer style factories.  Pure functions — no React, no store.
// Extracted from ModelMapPreview.tsx to keep the main file focused on orchestration.

/** 3D building extrusion layer — dark monochrome, pitch-animated */
export const BUILDINGS_LAYER = (pitch: number, focusCenter?: { lat: number; lng: number }): any => {
    const t = Math.min(1, Math.max(0, pitch / 15));

    let colorExpr: any;
    if (focusCenter) {
        colorExpr = [
            'interpolate', ['linear'], ['zoom'],
            13, 'rgba(30,30,30,0.8)',
            14, 'rgba(40,40,40,0.8)',
            18, 'rgba(60,60,60,0.8)'
        ];
    } else {
        colorExpr = [
            'interpolate', ['linear'], ['zoom'],
            13, 'rgba(30,30,30,1)',
            14, 'rgba(40,40,40,1)',
            18, 'rgba(80,80,80,1)'
        ];
    }

    return {
        id: 'luca-3d-buildings',
        source: 'composite',
        'source-layer': 'building',
        filter: ['==', 'extrude', 'true'] as any,
        type: 'fill-extrusion' as const,
        minzoom: 12,
        paint: {
            'fill-extrusion-color': colorExpr,
            'fill-extrusion-height': ['*', ['get', 'height'], t],
            'fill-extrusion-base': ['*', ['get', 'min_height'], t],
            'fill-extrusion-opacity': [
                'interpolate', ['linear'], ['zoom'],
                13, 0.1,
                14.5, [
                    'interpolate', ['linear'], ['literal', t],
                    0, 0.45,
                    1, 0.2 + (t * 0.7)
                ]
            ]
        }
    };
};

/** Road line layer — subtle off-white, pitch-responsive */
export const getRoadsLayer = (pitch: number): any => {
    const t = Math.min(1, Math.max(0, pitch / 15));

    const baseColor = [
        'interpolate', ['linear'], ['literal', t],
        0, 'rgba(255,255,255,0.1)',
        1, 'rgba(160,160,160,0.18)'
    ];

    const colorExpr: any = baseColor;
    const lineWidth: any = [
        'interpolate', ['linear'], ['zoom'],
        10, 1.0 - (t * 0.4),
        14, 2.0 - (t * 0.6),
        18, 3.5 - (t * 1.0)
    ];

    return {
        id: 'luca-roads',
        source: 'composite',
        'source-layer': 'road',
        type: 'line' as const,
        paint: {
            'line-color': colorExpr,
            'line-width': lineWidth,
            'line-opacity': [
                'interpolate', ['linear'], ['literal', t],
                0, 0.15,
                1, 0.8
            ] as any
        },
        layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const }
    };
};

/** POI symbol layer — gentle dots, suppressed in 3D view */
export const getPoiLayer = (pitch: number) => {
    const t = Math.min(1, Math.max(0, pitch / 15));
    return {
        id: 'luca-poi',
        source: 'composite',
        'source-layer': 'poi_label',
        type: 'symbol' as const,
        minzoom: 14,
        layout: {
            'icon-image': ['get', 'maki'] as any,
            'icon-size': 0.6,
            'text-field': ['coalesce', ['get', 'name_en'], ['get', 'name']] as any,
            'text-size': 9,
            'text-pitch-alignment': 'viewport' as const,
            'icon-pitch-alignment': 'viewport' as const,
            'text-offset': [0, 1.2] as any,
            'text-anchor': 'top' as const,
            'text-optional': true,
            'icon-allow-overlap': false,
        },
        paint: {
            'text-color': '#ffffff',
            'text-halo-color': 'rgba(10,10,10,0.95)',
            'text-halo-width': 2.5,
            'icon-opacity': [
                'interpolate', ['linear'], ['literal', t],
                0, 0.9,
                1, 0.5
            ] as any,
            'text-opacity': [
                'interpolate', ['linear'], ['literal', t],
                0, 1,
                1, 0.7
            ] as any
        }
    };
};

export const DEFAULT_LAT = 35.6762;
export const DEFAULT_LNG = 139.6503;
