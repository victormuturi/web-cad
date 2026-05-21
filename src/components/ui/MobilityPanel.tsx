import React from 'react';
import { useAnalysisStore } from '../../store/analysisStore';

import { Footprints, Bike, Navigation, Radio, ArrowUpRight, Clock, ToggleLeft, ToggleRight, Loader2 } from 'lucide-react';

/**
 * MobilityPanel — Dashboard with 6 analysis cards for the MOBILITY subtab.
 * Renders inside StrategyWorkflow when activeTab === 'mobility'.
 */
export default function MobilityPanel() {
    const { mobilityData, isFetchingMobility, mobilityOverlays, toggleMobilityOverlay } = useAnalysisStore();

    if (isFetchingMobility) {
        return (
            <div style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                height: '100%', gap: 12, color: '#f97316', fontSize: 10, fontWeight: 800
            }}>
                <Loader2 size={20} className="animate-spin" />
                ANALYZING MOVEMENT PATTERNS...
            </div>
        );
    }

    if (!mobilityData) {
        return (
            <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                height: '100%', color: '#555', fontSize: 10, fontWeight: 800
            }}>
                SELECT A SITE TO ANALYZE MOBILITY
            </div>
        );
    }

    const infra = mobilityData.infrastructure;
    const activity = mobilityData.activity;
    const flow = mobilityData.flow;
    const gateways = mobilityData.gateways;

    return (
        <div style={{
            display: 'flex', flexDirection: 'column', gap: 8, padding: '4px 0',
            overflowY: 'auto', maxHeight: 'calc(100% - 8px)'
        }}>
            {/* Card 1: Pedestrian Infrastructure */}
            <Card
                icon={<Footprints size={12} />}
                title="PEDESTRIAN QUALITY"
                score={infra?.pedestrian?.quality_index}
                scoreColor={getScoreColor(infra?.pedestrian?.quality_index || 0)}

                overlayActive={mobilityOverlays.pedestrianInfra}
                onToggle={() => toggleMobilityOverlay('pedestrianInfra')}
            >
                <StatRow label="TOTAL LENGTH" value={`${infra?.pedestrian?.stats?.total_length_km?.toFixed(1) || '--'} km`} />
                <StatRow label="DEDICATED FOOTWAYS" value={infra?.pedestrian?.stats?.dedicated_footways || '--'} />
                <StatRow label="CROSSINGS" value={infra?.pedestrian?.stats?.crossing_count || '--'} />
                <StatRow label="LIT RATIO" value={`${((infra?.pedestrian?.stats?.lit_ratio || 0) * 100).toFixed(0)}%`} />
            </Card>

            {/* Card 2: Cycling Infrastructure */}
            <Card
                icon={<Bike size={12} />}
                title="CYCLING SCORE"
                score={infra?.cycling?.bike_score}
                scoreColor={getScoreColor(infra?.cycling?.bike_score || 0)}

                overlayActive={mobilityOverlays.cyclingInfra}
                onToggle={() => toggleMobilityOverlay('cyclingInfra')}
            >
                <StatRow label="DEDICATED LANES" value={`${infra?.cycling?.stats?.dedicated_lane_km?.toFixed(1) || '0'} km`} />
                <StatRow label="SHARED LANES" value={`${infra?.cycling?.stats?.shared_lane_km?.toFixed(1) || '0'} km`} />
                <StatRow label="BIKE PARKING" value={infra?.cycling?.stats?.parking_spots || 0} />
            </Card>

            {/* Card 3: Activity Hotspots */}
            <Card
                icon={<Radio size={12} />}
                title="ACTIVITY HOTSPOTS"
                score={activity?.hotspots?.stats?.clusters_found}
                scoreLabel="clusters"

                overlayActive={mobilityOverlays.activityHotspots}
                onToggle={() => toggleMobilityOverlay('activityHotspots')}
            >
                {activity?.hotspots?.hotspots?.slice(0, 4).map((hs, i) => (
                    <div key={hs.id} style={{
                        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                        padding: '3px 0', borderBottom: i < 3 ? '1px solid rgba(255,255,255,0.03)' : 'none'
                    }}>
                        <span style={{ fontSize: 9, color: '#aaa', maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {hs.sample_names?.[0] || hs.top_types?.[0] || 'Unnamed'}
                        </span>
                        <IntensityBar value={hs.intensity} color="#fbbf24" />
                    </div>
                ))}
                <StatRow label="TOTAL POIs" value={activity?.hotspots?.stats?.total_pois_analyzed || '--'} />
            </Card>

            {/* Card 4: Movement Corridors */}
            <Card
                icon={<Navigation size={12} />}
                title="MOVEMENT DENSITY"
                score={flow?.stats?.high_flow_corridors}
                scoreLabel="high-flow corridors"

                overlayActive={mobilityOverlays.pedestrianFlow}
                onToggle={() => toggleMobilityOverlay('pedestrianFlow')}
            >
                <StatRow label="TOTAL CORRIDORS" value={flow?.stats?.total_corridors || '--'} />
                <StatRow label="DESIRE LINES" value={flow?.stats?.desire_line_count || '--'} />
                {flow?.desire_lines?.slice(0, 3).map((dl) => (
                    <div key={dl.id} style={{
                        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                        padding: '3px 0', fontSize: 8, color: '#888'
                    }}>
                        <span style={{ maxWidth: 80, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {dl.origin_name} → {dl.dest_name}
                        </span>
                        <IntensityBar value={dl.volume} color="#f97316" />
                    </div>
                ))}
            </Card>

            {/* Card 5: Gateway Analysis */}
            <Card
                icon={<ArrowUpRight size={12} />}
                title="GATEWAY FLOWS"
                score={gateways?.stats?.total_gateways}
                scoreLabel="gateways"

                overlayActive={mobilityOverlays.gatewayFlows}
                onToggle={() => toggleMobilityOverlay('gatewayFlows')}
            >
                {gateways?.gateways?.slice(0, 5).map((gw, i) => (
                    <div key={gw.id} style={{
                        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                        padding: '3px 0', fontSize: 8, borderBottom: i < 4 ? '1px solid rgba(255,255,255,0.03)' : 'none'
                    }}>
                        <span style={{ color: '#aaa', maxWidth: 90, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {gw.direction} · {gw.name}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <span style={{ fontSize: 7, color: gw.is_primary ? '#a855f7' : '#555' }}>
                                {gw.type === 'road' ? '🚗' : '🚉'}
                            </span>
                            <IntensityBar value={gw.flow_volume} color="#a855f7" />
                        </div>
                    </div>
                ))}
            </Card>

            {/* Card 6: Temporal Profile */}
            <Card
                icon={<Clock size={12} />}
                title="TEMPORAL PATTERN"
                score={activity?.temporal?.peak_hour != null ? `${activity.temporal.peak_hour}:00` : undefined}
                scoreLabel="peak hour"
            >
                {activity?.temporal?.hourly_profile && (
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 1, height: 32, marginTop: 4 }}>
                        {activity.temporal.hourly_profile.map((v, i) => (
                            <div key={i} style={{
                                flex: 1, height: `${v}%`, minHeight: 1,
                                background: i === activity.temporal!.peak_hour
                                    ? '#f97316'
                                    : `rgba(249, 115, 22, ${0.1 + v / 200})`,
                                borderRadius: '1px 1px 0 0',
                                transition: 'height 0.2s'
                            }} title={`${i}:00 — ${v}%`} />
                        ))}
                    </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 7, color: '#555', marginTop: 2 }}>
                    <span>0:00</span>
                    <span>12:00</span>
                    <span>24:00</span>
                </div>
                <StatRow label="MORNING PEAK" value={activity?.temporal?.morning_peak != null ? `${activity.temporal.morning_peak}:00` : '--'} />
                <StatRow label="EVENING PEAK" value={activity?.temporal?.evening_peak != null ? `${activity.temporal.evening_peak}:00` : '--'} />
            </Card>
        </div>
    );
}

// ── Sub-components ──────────────────────────────────────────────────

function Card({ icon, title, score, scoreColor, scoreLabel, overlayActive, onToggle, children }: {
    icon: React.ReactNode;
    title: string;
    score?: number | string | null;
    scoreColor?: string;
    scoreLabel?: string;
    overlayActive?: boolean;
    onToggle?: () => void;
    children: React.ReactNode;
}) {
    return (
        <div style={{
            background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)',
            borderRadius: 8, padding: '8px 10px', transition: 'border-color 0.2s',
        }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ color: '#666' }}>{icon}</span>
                    <span style={{ fontSize: 8, fontWeight: 800, color: '#888', letterSpacing: '0.06em' }}>{title}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {score != null && (
                        <span style={{ fontSize: 14, fontWeight: 800, color: scoreColor || '#eee', lineHeight: 1 }}>
                            {typeof score === 'number' ? Math.round(score) : score}
                            {scoreLabel && <span style={{ fontSize: 7, color: '#555', marginLeft: 3 }}>{scoreLabel}</span>}
                        </span>
                    )}
                    {onToggle && (
                        <button onClick={onToggle} style={{
                            background: 'none', border: 'none', cursor: 'pointer', padding: 0,
                            color: overlayActive ? '#3b82f6' : '#444', transition: 'color 0.2s'
                        }}>
                            {overlayActive ? <ToggleRight size={14} /> : <ToggleLeft size={14} />}
                        </button>
                    )}
                </div>
            </div>
            {/* Body */}
            {children}
        </div>
    );
}

function StatRow({ label, value }: { label: string; value: string | number | undefined }) {
    return (
        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0' }}>
            <span style={{ fontSize: 8, color: '#555', fontWeight: 700 }}>{label}</span>
            <span style={{ fontSize: 9, color: '#ccc', fontWeight: 700 }}>{value ?? '--'}</span>
        </div>
    );
}

function IntensityBar({ value, color }: { value: number; color: string }) {
    return (
        <div style={{ width: 40, height: 4, background: 'rgba(255,255,255,0.05)', borderRadius: 2, overflow: 'hidden' }}>
            <div style={{
                width: `${Math.min(100, value * 100)}%`, height: '100%',
                background: color, borderRadius: 2, transition: 'width 0.3s'
            }} />
        </div>
    );
}

function getScoreColor(score: number): string {
    if (score >= 70) return '#22c55e';
    if (score >= 40) return '#fbbf24';
    return '#ef4444';
}
