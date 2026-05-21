
import type { Vector2 } from '../types/schema';

export interface SnapResult {
    position: Vector2;
    type: 'grid' | 'endpoint' | 'midpoint' | 'none';
    source?: Vector2; // The source point being snapped to
}

export class SnapManager {
    static GRID_SIZE = 1.0; // meters
    static SNAP_DISTANCE = 0.2; // meters (screen space or world space threshold)

    // Snap a 2D point to the grid
    static snapToGrid(point: Vector2, size: number = SnapManager.GRID_SIZE): Vector2 {
        return [
            Math.round(point[0] / size) * size,
            Math.round(point[1] / size) * size
        ];
    }

    // Main snap function (can be expanded for endpoints, etc later)
    static snap(point: Vector2, activeParams: { grid?: boolean } = { grid: true }): SnapResult {
        let bestSnap: SnapResult = { position: point, type: 'none' };

        // 1. Grid Snap (Weakest)
        if (activeParams.grid) {
            const gridPos = this.snapToGrid(point);
            // Simple distance check could be added here, but usually grid is "always on" or "nearest"
            bestSnap = { position: gridPos, type: 'grid' };
        }

        // 2. Object Snap (Stronger - TODO: Implement lookup from Graph)
        // Would iterate over walls/points in graph and check distance(point, p) < SNAP_DISTANCE

        return bestSnap;
    }
}
