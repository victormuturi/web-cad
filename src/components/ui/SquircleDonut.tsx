import { useMemo, useState } from 'react';
import { useUIStore } from '../../store/uiStore';

interface DataItem {
    name: string;
    id?: string;
    value: number;
    color: string;
}

interface SquircleDonutProps {
    data: DataItem[];
    width?: number;
    height?: number;
    thickness?: number;
    radius?: number;
    label?: string;
    subLabel?: string;
    glow?: boolean;
    onHover?: (id: string | null) => void;
}

export function SquircleDonut({
    data,
    width = 200,
    height = 200,
    thickness = 32,
    radius = 30, // Corner radius
    label = 'TOTAL',
    subLabel,
    glow = true,
    onHover,
}: SquircleDonutProps) {
    const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
    const selectedPoiCategory = useUIStore(state => state.selectedPoiCategory);


    // Filter out zero values
    const activeData = useMemo(() => data.filter(d => d.value > 0), [data]);
    const total = useMemo(() => activeData.reduce((acc, d) => acc + d.value, 0), [activeData]);

    // Calculate dimensions
    // We want the stroke to be centered on the path, so we adjust the rect dimensions
    const halfStroke = thickness / 2;
    const rectX = halfStroke;
    const rectY = halfStroke;
    const rectW = width - thickness;
    const rectH = height - thickness;

    // Ensure radius doesn't exceed half of the shortest side
    const safeRadius = Math.min(radius, rectW / 2, rectH / 2);

    // Calculate Perimeter of the rounded rectangle
    // P = 2(w') + 2(h') + 2*pi*r
    // where w' = rectW - 2r, h' = rectH - 2r
    const straightW = rectW - 2 * safeRadius;
    const straightH = rectH - 2 * safeRadius;
    const perimeter = 2 * straightW + 2 * straightH + 2 * Math.PI * safeRadius;

    // Generate segments
    let currentOffset = 0;
    const segments = activeData.map((item) => {
        const gap = 2; // Razor thin gap
        const partLength = (item.value / total) * perimeter;
        // With round caps, the stroke extends by thickness (half at each end).
        // To have a visible gap, the stroke length MUST be smaller than partLength - thickness.
        const segmentLength = Math.max(0.1, partLength - thickness - gap);
        const dashArray = `${segmentLength} ${perimeter - segmentLength}`;
        // Adjust offset to center the segment within its allotted part length
        const dashOffset = -(currentOffset + (thickness + gap) / 2);

        currentOffset += partLength;

        return {
            ...item,
            dashArray,
            dashOffset,
            percent: Math.round((item.value / total) * 100)
        };
    });

    const hoveredItem = hoveredIndex !== null ? segments[hoveredIndex] : null;

    return (
        <div style={{ position: 'relative', width, height, margin: '0 auto' }}>
            <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
                {/* Defs for gradients or filters if needed */}
                <defs>
                    <filter id="glow-filter" x="-50%" y="-50%" width="200%" height="200%">
                        <feGaussianBlur stdDeviation="3" result="coloredBlur" />
                        <feMerge>
                            <feMergeNode in="coloredBlur" />
                            <feMergeNode in="SourceGraphic" />
                        </feMerge>
                    </filter>
                </defs>

                {/* Track (Background) */}
                <rect
                    x={rectX}
                    y={rectY}
                    width={rectW}
                    height={rectH}
                    rx={safeRadius}
                    ry={safeRadius}
                    fill="none"
                    stroke="rgba(255,255,255,0.02)"
                    strokeWidth={thickness}
                />

                {/* Segments */}
                {segments.map((seg, i) => (
                    <rect
                        key={seg.name}
                        x={rectX}
                        y={rectY}
                        width={rectW}
                        height={rectH}
                        rx={safeRadius}
                        ry={safeRadius}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth={thickness}
                        strokeDasharray={seg.dashArray}
                        strokeDashoffset={seg.dashOffset}
                        // Apply glow if enabled
                        filter={glow ? 'url(#glow-filter)' : undefined}
                        strokeLinecap="round"
                        style={{
                            transition: 'all 0.3s ease',
                            opacity: (hoveredIndex === null && !selectedPoiCategory) ?
                                1 : (hoveredIndex === i || selectedPoiCategory === (seg.id || seg.name.toLowerCase()) ? 1 : 0.2),
                            cursor: 'pointer'
                        }}
                        onMouseEnter={() => {
                            setHoveredIndex(i);
                            const id = seg.id || seg.name.toLowerCase();
                            useUIStore.getState().setHoveredPoiCategory(id);
                            if (onHover) onHover(id);
                        }}
                        onMouseLeave={() => {
                            setHoveredIndex(null);
                            useUIStore.getState().setHoveredPoiCategory(null);
                            if (onHover) onHover(null);
                        }}
                        onClick={() => {
                            useUIStore.getState().togglePoiCategory(seg.id || seg.name.toLowerCase());
                        }}
                    />
                ))}
            </svg>

            {/* Center Content */}
            <div style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                pointerEvents: 'none'
            }}>
                {(hoveredItem || (selectedPoiCategory && segments.find(s => (s.id || s.name.toLowerCase()) === selectedPoiCategory))) ? (
                    (() => {
                        const item = hoveredItem || segments.find(s => (s.id || s.name.toLowerCase()) === selectedPoiCategory)!;
                        return (
                            <>
                                <div style={{ fontSize: 13, color: item.color, fontWeight: 700, textTransform: 'uppercase', marginBottom: 4, textShadow: `0 0 10px ${item.color}` }}>
                                    {item.name.length > 15 ? item.name.slice(0, 15) + '...' : item.name}
                                </div>
                                <div style={{ fontSize: 28, fontWeight: 700, color: 'white', textShadow: '0 0 10px rgba(255,255,255,0.5)' }}>
                                    {item.percent}%
                                </div>
                                {item.value} Nodes
                            </>
                        );
                    })()
                ) : (
                    <>
                        <div style={{ fontSize: 11, color: '#666', fontWeight: 600, letterSpacing: 1 }}>{label}</div>
                        {subLabel && <div style={{ fontSize: 22, fontWeight: 700, color: 'white' }}>{subLabel}</div>}
                    </>
                )}
            </div>
        </div >
    );
}

// Utility to format names (duplicated from ProgramPanel for reuse if needed)
export const formatName = (key: string) => key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
