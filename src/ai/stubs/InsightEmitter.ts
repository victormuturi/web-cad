
import type { Wall } from '../../types/schema';

export interface Insight {
    id: string;
    type: 'warning' | 'info' | 'success';
    message: string;
    relatedElementIds?: string[];
}

export class InsightEmitter {
    // Phase 1: Hardcoded rules "Fake AI"

    static analyzeWall(wall: Wall): Insight[] {
        const insights: Insight[] = [];

        // Rule 1: Masonry Span Check
        const length = Math.sqrt(
            Math.pow(wall.end[0] - wall.start[0], 2) +
            Math.pow(wall.end[1] - wall.start[1], 2)
        );

        if (wall.material === 'masonry' && length > 6.0) {
            insights.push({
                id: `span-warn-${wall.id}`,
                type: 'warning',
                message: `Wall exceeds recommended span for masonry (6m). Consider RC Beam or internal column.`,
                relatedElementIds: [wall.id]
            });
        }

        // Rule 2: Slenderness check (naive)
        if (length / wall.thickness > 30) {
            insights.push({
                id: `slender-warn-${wall.id}`,
                type: 'info',
                message: 'Wall is very slender, check buckling (Kenya Code 560)',
                relatedElementIds: [wall.id]
            });
        }

        return insights;
    }
}
