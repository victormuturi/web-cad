import React from 'react';
import * as h3 from 'h3-js';

interface H3GridLayerProps {
    cells: { cell_id: string; count: number }[];
    project: (lat: number, lng: number) => { x: number; y: number };
    visible: boolean;
    opacity?: number;
}

export const H3GridLayer: React.FC<H3GridLayerProps> = ({ cells, project, visible, opacity = 0.3 }) => {
    if (!visible || !cells || cells.length === 0) return null;

    return (
        <g className="h3-grid-layer" style={{ pointerEvents: 'none' }}>
            {cells.map((cell) => {
                const boundary = h3.cellToBoundary(cell.cell_id);
                const points = boundary.map(([lat, lng]) => {
                    const { x, y } = project(lat, lng);
                    return `${x},${y}`;
                }).join(' ');

                // Color based on density/count
                const intensity = Math.min(cell.count / 10, 1);
                const color = `rgba(0, 255, 255, ${intensity * 0.8})`;

                return (
                    <polygon
                        key={cell.cell_id}
                        points={points}
                        fill={color}
                        stroke="rgba(255, 255, 255, 0.2)"
                        strokeWidth="1"
                        style={{ opacity }}
                    />
                );
            })}
        </g>
    );
};
