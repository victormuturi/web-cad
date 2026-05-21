/**
 * POIAnalytics.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * Urban Lab module: POI breakdown panel.
 *
 * Flow:
 *   1. User taps any map location while poi_analytics module is active
 *   2. ModelMapPreview fires 'luca:poi-analytics-data' with nearby Mapbox POI features
 *   3. This panel groups them into commercial sub-categories, renders a SquircleDonut + list
 *   4. Tapping a category → sets selectedPoiCategory in uiStore → map dims others
 */

import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { X, MapPin, TrendingUp, RefreshCw } from 'lucide-react';
import { SquircleDonut } from '../ui/SquircleDonut';
import { useUIStore } from '../../store/uiStore';
import { useAnalysisStore } from '../../store/analysisStore';

// ── Types ─────────────────────────────────────────────────────────────────────

interface RawPOIFeature {
    id?: number | string;
    name: string;
    type: string;
    category: string; // Mapbox 'class' field
    maki: string;
    lat: number;
    lng: number;
    ownership?: string;
    website?: string;
}

interface POIGroup {
    id: string;
    label: string;
    color: string;
    count: number;
    items: RawPOIFeature[];
    mapboxClasses: string[];
}

interface POIAnalyticsData {
    lat: number;
    lng: number;
    features: RawPOIFeature[];
}

// ── Category map — matches Mapbox dark-v11 'class' values ────────────────────

const COMMERCIAL_GROUPS: POIGroup[] = [
    {
        id: 'food_drink',
        label: 'Food & Drink',
        color: '#f59e0b',
        count: 0,
        items: [],
        mapboxClasses: ['food_and_drink', 'restaurant', 'cafe', 'bar', 'fast_food', 'bakery', 'ice_cream'],
    },
    {
        id: 'retail',
        label: 'Retail & Shopping',
        color: '#a855f7',
        count: 0,
        items: [],
        mapboxClasses: ['shop', 'clothing', 'convenience', 'supermarket', 'pharmacy', 'electronics', 'bookstore', 'hardware', 'art', 'craft', 'stationery', 'gift', 'mobile_phone'],
    },
    {
        id: 'services',
        label: 'Services',
        color: '#3b82f6',
        count: 0,
        items: [],
        mapboxClasses: ['bank', 'atm', 'laundry', 'beauty', 'barbershop', 'car_repair', 'hotel'],
    },
    {
        id: 'culture_entertainment',
        label: 'Culture & Entertainment',
        color: '#10b981',
        count: 0,
        items: [],
        mapboxClasses: ['museum', 'theatre', 'cinema', 'gallery', 'library', 'arts_centre', 'nightclub', 'music'],
    },
    {
        id: 'health',
        label: 'Health & Wellness',
        color: '#ef4444',
        count: 0,
        items: [],
        mapboxClasses: ['hospital', 'clinic', 'dentist', 'pharmacy', 'fitness', 'spa', 'medical'],
    },
    {
        id: 'education',
        label: 'Education',
        color: '#06b6d4',
        count: 0,
        items: [],
        mapboxClasses: ['school', 'university', 'college', 'kindergarten', 'education'],
    },
    {
        id: 'commercial_office',
        label: 'Offices & Commercial',
        color: '#0f766e',
        count: 0,
        items: [],
        mapboxClasses: ['office', 'commercial', 'building', 'coworking', 'business_center', 'agency', 'company'],
    },
    {
        id: 'other',
        label: 'Other',
        color: 'rgba(255,255,255,0.3)',
        count: 0,
        items: [],
        mapboxClasses: [],
    },
];

function classifyFeatures(features: RawPOIFeature[]): POIGroup[] {
    const groups: POIGroup[] = COMMERCIAL_GROUPS.map(g => ({ ...g, count: 0, items: [] }));
    const otherIdx = groups.length - 1;

    for (const f of features) {
        const cat = (f.category || '').toLowerCase();
        const maki = (f.maki || '').toLowerCase();
        let matched = false;
        for (let i = 0; i < groups.length - 1; i++) {
            if (groups[i].mapboxClasses.some(c => cat.includes(c) || maki.includes(c))) {
                groups[i].count++;
                groups[i].items.push(f);
                matched = true;
                break;
            }
        }
        if (!matched) {
            groups[otherIdx].count++;
            groups[otherIdx].items.push(f);
        }
    }
    return groups.filter(g => g.count > 0);
}

// ── Styles ────────────────────────────────────────────────────────────────────

const FONT_MONO = "'IBM Plex Mono', 'SF Mono', monospace";
const FONT_SANS = "'Inter', -apple-system, sans-serif";

// ── Component ─────────────────────────────────────────────────────────────────

interface POIAnalyticsProps {
    onClose?: () => void;
}

export const POIAnalytics: React.FC<POIAnalyticsProps> = ({ onClose }) => {
    const [data, setData] = useState<POIAnalyticsData | null>(null);
    const [loading, setLoading] = useState(false);

    const selectedPoiCategory = useUIStore(s => s.selectedPoiCategory);
    const togglePoiCategory = useUIStore(s => s.togglePoiCategory);
    const setHoveredPoiCategory = useUIStore(s => s.setHoveredPoiCategory);
    
    const poiViewMode = useAnalysisStore(s => (s as any).poiViewMode) as 'category' | 'ownership' | 'website';
    const setPoiViewMode = useAnalysisStore(s => (s as any).setPoiViewMode) as (m: 'category'|'ownership'|'website') => void;

    // Listen for data from map click
    useEffect(() => {
        const handler = (e: Event) => {
            const ev = e as CustomEvent<POIAnalyticsData & { loading?: boolean; error?: boolean }>;
            if (!ev.detail) return;
            if (ev.detail.loading) {
                setLoading(true);
                return;
            }
            setData(ev.detail);
            setLoading(false);
        };
        window.addEventListener('luca:poi-analytics-data', handler);
        return () => window.removeEventListener('luca:poi-analytics-data', handler);
    }, []);

    // Clear pin on unmount
    useEffect(() => {
        return () => {
            (useAnalysisStore.getState() as any)._setPoiAnalyticsPinCoords(null);
            useUIStore.getState().setSelectedPoiCategory(null);
        };
    }, []);

    const groups = useMemo(() => {
        if (!data) return [];
        if (poiViewMode === 'ownership') {
            const independentItems = data.features.filter(f => f.ownership === 'independent');
            const corporateItems = data.features.filter(f => f.ownership === 'corporate');
            return [
                {
                    id: 'independent', label: 'Independent', color: '#3B82F6',
                    count: independentItems.length, items: independentItems, mapboxClasses: []
                },
                {
                    id: 'corporate', label: 'Corporate Chain', color: '#71717A',
                    count: corporateItems.length, items: corporateItems, mapboxClasses: []
                }
            ].filter(g => g.count > 0);
        } else if (poiViewMode === 'website') {
            const hasWeb = data.features.filter(f => !!f.website);
            const noWeb = data.features.filter(f => !f.website);
            return [
                {
                    id: 'has_website', label: 'With Website', color: '#10B981',
                    count: hasWeb.length, items: hasWeb, mapboxClasses: []
                },
                {
                    id: 'no_website', label: 'No Website', color: '#EF4444',
                    count: noWeb.length, items: noWeb, mapboxClasses: []
                }
            ].filter(g => g.count > 0);
        }
        return classifyFeatures(data.features);
    }, [data, poiViewMode]);

    const totalPOIs = useMemo(() => groups.reduce((a, g) => a + g.count, 0), [groups]);

    const donutData = useMemo(() =>
        groups.map(g => ({ id: g.id, name: g.label, value: g.count, color: g.color })),
        [groups]
    );

    const selectedGroup = selectedPoiCategory ? groups.find(g => g.id === selectedPoiCategory) : null;

    const subGroupedItems = useMemo(() => {
        if (!selectedGroup) return [];
        
        if (poiViewMode === 'ownership' || poiViewMode === 'website') {
            const categoryMap: Record<string, { label: string; color: string; items: any[] }> = {};
            
            // Prime categories in order
            for (const cg of COMMERCIAL_GROUPS) {
                categoryMap[cg.id] = { label: cg.label, color: cg.color, items: [] };
            }
            categoryMap['other'] = { label: 'Other', color: 'rgba(255,255,255,0.3)', items: [] };

            for (const item of selectedGroup.items) {
                const gid = item.groupId || 'other';
                if (categoryMap[gid]) {
                    categoryMap[gid].items.push(item);
                } else {
                    categoryMap['other'].items.push(item);
                }
            }

            return Object.entries(categoryMap)
                .map(([id, val]) => ({ id, ...val }))
                .filter(g => g.items.length > 0);
        } else {
            const independentItems = selectedGroup.items.filter(item => item.ownership === 'independent');
            const corporateItems = selectedGroup.items.filter(item => item.ownership === 'corporate');
            
            return [
                { id: 'independent', label: 'Independent', color: '#3B82F6', items: independentItems },
                { id: 'corporate', label: 'Corporate Chain', color: '#71717A', items: corporateItems }
            ].filter(g => g.items.length > 0);
        }
    }, [selectedGroup, poiViewMode]);

    const handleCategoryClick = useCallback((id: string) => {
        togglePoiCategory(id);
    }, [togglePoiCategory]);

    return (
        <div style={{
            pointerEvents: 'auto',
            position: 'absolute',
            top: 80,
            right: 24,
            width: 320,
            background: 'rgba(8,8,8,0.97)',
            backdropFilter: 'blur(24px)',
            border: '1px solid rgba(255,255,255,0.09)',
            color: '#fff',
            borderRadius: 16,
            display: 'flex',
            flexDirection: 'column',
            fontFamily: FONT_SANS,
            overflow: 'hidden',
            boxShadow: '0 24px 60px rgba(0,0,0,0.5)',
            animation: 'slideIn 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
        }}>
            {/* Header */}
            <div style={{
                padding: '14px 18px',
                borderBottom: '1px solid rgba(255,255,255,0.06)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{
                        width: 28, height: 28, borderRadius: 8,
                        background: 'rgba(168,85,247,0.15)',
                        border: '1px solid rgba(168,85,247,0.3)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                        <MapPin size={14} color="#a855f7" />
                    </div>
                    <div>
                        <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.15em', color: 'rgba(255,255,255,0.4)', fontFamily: FONT_MONO, marginBottom: 1 }}>
                            URBAN LAB · POI ANALYTICS
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: '#fff' }}>
                            Point of Interest Breakdown
                        </div>
                    </div>
                </div>
                {onClose && (
                    <button
                        onClick={onClose}
                        style={{
                            background: 'rgba(255,255,255,0.05)', border: 'none',
                            color: 'rgba(255,255,255,0.5)', cursor: 'pointer', borderRadius: '50%',
                            width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center',
                            transition: 'all 0.15s', flexShrink: 0,
                        }}
                        onMouseEnter={e => { e.currentTarget.style.color = '#fff'; e.currentTarget.style.background = 'rgba(255,255,255,0.1)'; }}
                        onMouseLeave={e => { e.currentTarget.style.color = 'rgba(255,255,255,0.5)'; e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; }}
                    >
                        <X size={13} />
                    </button>
                )}
            </div>

            {/* Body */}
            <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 16 }}>

                {/* Idle state */}
                {!data && !loading && (
                    <div style={{
                        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                        padding: '28px 0', gap: 12,
                    }}>
                        <div style={{
                            width: 44, height: 44, borderRadius: '50%',
                            background: 'rgba(168,85,247,0.08)',
                            border: '1px dashed rgba(168,85,247,0.3)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}>
                            <MapPin size={20} color="rgba(168,85,247,0.6)" strokeWidth={1.5} />
                        </div>
                        <div style={{ textAlign: 'center' }}>
                            <div style={{ fontSize: 13, fontWeight: 500, color: '#fff', marginBottom: 4 }}>
                                Tap any location
                            </div>
                            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', lineHeight: 1.55, maxWidth: 220 }}>
                                Click anywhere on the map to scan commercial POIs in that area.
                            </div>
                        </div>
                    </div>
                )}

                {/* Loading */}
                {loading && (
                    <div style={{
                        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                        padding: '28px 0', gap: 10,
                    }}>
                        <RefreshCw size={18} color="#a855f7" style={{ animation: 'spin 1s linear infinite' }} />
                        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', fontFamily: FONT_MONO, letterSpacing: '0.1em' }}>
                            QUERYING OSM…
                        </div>
                        <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.25)' }}>
                            Scanning 600m radius
                        </div>
                    </div>
                )}

                {/* Results */}
                {data && !loading && (
                    <>
                        {/* View Toggle */}
                        <div style={{ display: 'flex', background: 'rgba(255,255,255,0.05)', borderRadius: 8, padding: 4, marginBottom: 4 }}>
                            <button
                                onClick={() => setPoiViewMode('category')}
                                style={{
                                    flex: 1, padding: '6px 0', border: 'none', borderRadius: 6, cursor: 'pointer',
                                    background: poiViewMode === 'category' ? 'rgba(255,255,255,0.1)' : 'transparent',
                                    color: poiViewMode === 'category' ? '#fff' : 'rgba(255,255,255,0.4)',
                                    fontSize: 10, fontWeight: 600, fontFamily: FONT_MONO, letterSpacing: '0.05em',
                                    transition: 'all 0.2s'
                                }}
                            >
                                CATEGORY
                            </button>
                            <button
                                onClick={() => setPoiViewMode('ownership')}
                                style={{
                                    flex: 1, padding: '6px 0', border: 'none', borderRadius: 6, cursor: 'pointer',
                                    background: poiViewMode === 'ownership' ? 'rgba(255,255,255,0.1)' : 'transparent',
                                    color: poiViewMode === 'ownership' ? '#fff' : 'rgba(255,255,255,0.4)',
                                    fontSize: 10, fontWeight: 600, fontFamily: FONT_MONO, letterSpacing: '0.05em',
                                    transition: 'all 0.2s'
                                }}
                            >
                                OWNERSHIP
                            </button>
                            <button
                                onClick={() => setPoiViewMode('website')}
                                style={{
                                    flex: 1, padding: '6px 0', border: 'none', borderRadius: 6, cursor: 'pointer',
                                    background: poiViewMode === 'website' ? 'rgba(255,255,255,0.1)' : 'transparent',
                                    color: poiViewMode === 'website' ? '#fff' : 'rgba(255,255,255,0.4)',
                                    fontSize: 10, fontWeight: 600, fontFamily: FONT_MONO, letterSpacing: '0.05em',
                                    transition: 'all 0.2s'
                                }}
                            >
                                WEBSITE
                            </button>
                        </div>
                        

                        {/* Location chip */}
                        <div style={{
                            display: 'flex', alignItems: 'center', gap: 6,
                            padding: '5px 10px',
                            background: 'rgba(168,85,247,0.08)',
                            border: '1px solid rgba(168,85,247,0.2)',
                            borderRadius: 20, width: 'fit-content',
                        }}>
                            <div style={{ width: 5, height: 5, borderRadius: '50%', background: '#a855f7', boxShadow: '0 0 6px #a855f7' }} />
                            <span style={{ fontSize: 9, fontWeight: 700, color: 'rgba(168,85,247,0.9)', fontFamily: FONT_MONO, letterSpacing: '0.1em' }}>
                                {data.lat.toFixed(5)}, {data.lng.toFixed(5)}
                            </span>
                        </div>

                        {totalPOIs === 0 ? (
                            <div style={{
                                padding: '20px 0', textAlign: 'center',
                                fontSize: 12, color: 'rgba(255,255,255,0.4)',
                            }}>
                                No commercial POIs found in this area.
                                <br />
                                <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.25)' }}>Try tapping a busier location.</span>
                            </div>
                        ) : (
                            <>
                                {/* Donut chart */}
                                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                                    <SquircleDonut
                                        data={donutData}
                                        width={120}
                                        height={120}
                                        thickness={20}
                                        radius={22}
                                        label="TOTAL"
                                        subLabel={String(totalPOIs)}
                                        glow={true}
                                    />
                                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                                        <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.15em', color: 'rgba(255,255,255,0.35)', fontFamily: FONT_MONO }}>
                                            POI SUMMARY
                                        </div>
                                        <div style={{ fontSize: 24, fontWeight: 200, color: '#fff', lineHeight: 1 }}>
                                            {totalPOIs}
                                            <span style={{ fontSize: 11, fontWeight: 400, color: 'rgba(255,255,255,0.4)', marginLeft: 4 }}>pois</span>
                                        </div>
                                        <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.5)' }}>
                                            {groups.length} categories<br />
                                            within 600m radius
                                        </div>
                                        {selectedPoiCategory && (
                                            <button
                                                onClick={() => togglePoiCategory(null)}
                                                style={{
                                                    marginTop: 4, padding: '4px 8px', fontSize: 9, fontWeight: 700,
                                                    background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.15)',
                                                    color: 'rgba(255,255,255,0.6)', borderRadius: 6, cursor: 'pointer',
                                                    fontFamily: FONT_MONO, letterSpacing: '0.08em', transition: 'all 0.15s',
                                                }}
                                                onMouseEnter={e => { e.currentTarget.style.color = '#fff'; e.currentTarget.style.background = 'rgba(255,255,255,0.1)'; }}
                                                onMouseLeave={e => { e.currentTarget.style.color = 'rgba(255,255,255,0.6)'; e.currentTarget.style.background = 'rgba(255,255,255,0.06)'; }}
                                            >
                                                CLEAR FILTER
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {/* Category list */}
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                    {groups.map(group => {
                                        const isSelected = selectedPoiCategory === group.id;
                                        const isDimmed = selectedPoiCategory !== null && !isSelected;
                                        const pct = totalPOIs > 0 ? Math.round((group.count / totalPOIs) * 100) : 0;
                                        return (
                                            <button
                                                key={group.id}
                                                onClick={() => handleCategoryClick(group.id)}
                                                onMouseEnter={() => setHoveredPoiCategory(group.id)}
                                                onMouseLeave={() => setHoveredPoiCategory(null)}
                                                style={{
                                                    display: 'flex', alignItems: 'center', gap: 10,
                                                    padding: '8px 10px',
                                                    background: isSelected ? `${group.color}12` : 'transparent',
                                                    border: isSelected ? `1px solid ${group.color}40` : '1px solid transparent',
                                                    borderRadius: 8,
                                                    cursor: 'pointer', width: '100%', textAlign: 'left',
                                                    opacity: isDimmed ? 0.35 : 1,
                                                    transition: 'all 0.18s',
                                                }}
                                            >
                                                {/* Color swatch */}
                                                <div style={{
                                                    width: 8, height: 8, borderRadius: '50%',
                                                    background: group.color, flexShrink: 0,
                                                    boxShadow: isSelected ? `0 0 8px ${group.color}` : `0 0 4px ${group.color}66`,
                                                }} />

                                                {/* Label + bar */}
                                                <div style={{ flex: 1, minWidth: 0 }}>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 3 }}>
                                                        <span style={{
                                                            fontSize: 11, fontWeight: isSelected ? 600 : 400,
                                                            color: isSelected ? '#fff' : 'rgba(255,255,255,0.75)',
                                                            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                                                        }}>
                                                            {group.label}
                                                        </span>
                                                        <span style={{
                                                            fontSize: 10, fontWeight: 700, color: isSelected ? group.color : 'rgba(255,255,255,0.4)',
                                                            fontFamily: FONT_MONO, flexShrink: 0, marginLeft: 6,
                                                        }}>
                                                            {group.count} · {pct}%
                                                        </span>
                                                    </div>
                                                    {/* Progress bar */}
                                                    <div style={{
                                                        height: 2, background: 'rgba(255,255,255,0.06)', borderRadius: 1, overflow: 'hidden',
                                                    }}>
                                                        <div style={{
                                                            height: '100%', width: `${pct}%`,
                                                            background: group.color,
                                                            borderRadius: 1,
                                                            boxShadow: isSelected ? `0 0 6px ${group.color}` : 'none',
                                                            transition: 'width 0.5s cubic-bezier(0.16, 1, 0.3, 1)',
                                                        }} />
                                                    </div>
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>

                                {/* Selected category POI list */}
                                {selectedGroup && selectedGroup.items.length > 0 && (
                                    <div style={{
                                        marginTop: 4,
                                        borderTop: '1px solid rgba(255,255,255,0.05)',
                                        paddingTop: 12,
                                    }}>
                                        <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.15em', color: 'rgba(255,255,255,0.35)', fontFamily: FONT_MONO, marginBottom: 8 }}>
                                            {selectedGroup.label.toUpperCase()} · {selectedGroup.count} POIs
                                        </div>
                                        <div className="luca-scroll" style={{ maxHeight: 200, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
                                            {subGroupedItems.map(subG => (
                                                <div key={subG.id} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                                                    {/* Sub-subtitle category header */}
                                                    <div style={{
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        gap: 6,
                                                        fontSize: 9,
                                                        fontWeight: 700,
                                                        letterSpacing: '0.1em',
                                                        color: subG.color,
                                                        fontFamily: FONT_MONO,
                                                        padding: '0 4px',
                                                        marginBottom: 2
                                                    }}>
                                                         <div style={{ width: 4, height: 4, borderRadius: '50%', background: subG.color }} />
                                                         {subG.label.toUpperCase()} ({subG.items.length})
                                                    </div>

                                                    {/* Names of the POIs */}
                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                                        {subG.items.map((item, i) => (
                                                            <div key={i} style={{
                                                                display: 'flex', alignItems: 'center', gap: 8,
                                                                padding: '5px 8px',
                                                                borderRadius: 6,
                                                                background: 'rgba(255,255,255,0.03)',
                                                            }}>
                                                                <div style={{
                                                                    width: 4, height: 4, borderRadius: '50%',
                                                                    background: subG.color, flexShrink: 0,
                                                                }} />
                                                                {item.website ? (
                                                                    <a 
                                                                        href={item.website.startsWith('http') ? item.website : `https://${item.website}`} 
                                                                        target="_blank" 
                                                                        rel="noopener noreferrer"
                                                                        style={{ 
                                                                            fontSize: 11, 
                                                                            color: '#3B82F6', 
                                                                            textDecoration: 'underline',
                                                                            flex: 1, 
                                                                            overflow: 'hidden', 
                                                                            textOverflow: 'ellipsis', 
                                                                            whiteSpace: 'nowrap',
                                                                            cursor: 'pointer'
                                                                        }}
                                                                    >
                                                                        {item.name} ↗
                                                                    </a>
                                                                ) : (
                                                                    <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.7)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                                        {item.name}
                                                                    </span>
                                                                )}
                                                                <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.25)', fontFamily: FONT_MONO, flexShrink: 0 }}>
                                                                    {item.type}
                                                                </span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </>
                        )}
                    </>
                )}
            </div>

            {/* Footer hint */}
            {data && !loading && (
                <div style={{
                    padding: '8px 18px 12px',
                    borderTop: '1px solid rgba(255,255,255,0.04)',
                    display: 'flex', alignItems: 'center', gap: 6,
                }}>
                    <TrendingUp size={10} color="rgba(255,255,255,0.25)" />
                    <span style={{ fontSize: 9, color: 'rgba(255,255,255,0.25)', fontFamily: FONT_MONO, letterSpacing: '0.08em' }}>
                        TAP CATEGORY TO FILTER MAP · CLICK NEW LOCATION TO RESCAN
                    </span>
                </div>
            )}
        </div>
    );
};

export default POIAnalytics;
