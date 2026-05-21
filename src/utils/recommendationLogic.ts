import type { ProgramTemplate } from './massingGenerator';
import type { SiteContext, RoadFeature } from '../store/analysisStore';

interface RecommendationScore {
    templateId: string;
    score: number; // 0-100
    matchReason: string;
}

export function scoreBuildingTemplates(
    templates: ProgramTemplate[],
    context: {
        roads: RoadFeature[],
        siteContext: SiteContext | null,
        siteArea: number
    }
): RecommendationScore[] {
    const scores: RecommendationScore[] = [];

    // Heuristics
    const hasHighCapacityRoads = context.roads.some(r => (r.estimated_capacity || 0) > 2000 || r.type === 'primary' || r.type === 'trunk');
    const hasRail = context.roads.some(r => r.category === 'rail');

    const surroundingMix = context.siteContext?.program?.counts || {};
    const totalSurrounding = Object.values(surroundingMix).reduce((a, b) => a + b, 0);
    const commercialRatio = (surroundingMix['commercial'] || 0) / (totalSurrounding || 1);
    const residentialRatio = (surroundingMix['residential'] || 0) / (totalSurrounding || 1);
    // const _industrialRatio = (surroundingMix['industrial'] || 0) / (totalSurrounding || 1);

    const isDenseUrban = totalSurrounding > 50;

    templates.forEach(t => {
        let score = 50; // Base score
        let reasons: string[] = [];

        const cat = t.category.toLowerCase();

        // 1. Transport Logic
        if ((cat.includes('commercial') || cat.includes('mixed')) && (hasHighCapacityRoads || hasRail)) {
            score += 30;
            reasons.push("High transport capacity supports density");
        }
        if (cat.includes('industrial') && (hasHighCapacityRoads && !hasRail)) {
            score += 20;
            reasons.push("Good road access for logistics");
        }

        // 2. Context Match (Synergy or Contrast?)
        // Usually, zoning prefers similar, but mixed use is good in dense.

        if (cat.includes('mixed_use')) {
            if (commercialRatio > 0.3 && residentialRatio > 0.3) {
                score += 25;
                reasons.push("Fits existing mixed-use neighborhood");
            } else if (isDenseUrban) {
                score += 20;
                reasons.push("Densification strategy");
            }
        }

        if (cat.includes('residential')) {
            if (residentialRatio > 0.5) {
                score += 20;
                reasons.push("Matches residential character");
            }
            if (hasRail) {
                score += 15; // DOT
                reasons.push("Transit-oriented development potential");
            }
        }

        if (cat.includes('office')) {
            if (commercialRatio > 0.4) {
                score += 20;
                reasons.push("Clustering with existing business district");
            }
        }

        // 3. Site Constraints (Area)
        const minArea = cat.includes('industrial') ? 5000 : cat.includes('campus') ? 10000 : 500;
        if (context.siteArea < minArea) {
            score -= 40;
            reasons.push("Site area may be too small");
        }

        scores.push({
            templateId: t.id,
            score: Math.min(100, Math.max(0, score)),
            matchReason: reasons[0] || "Standard fit"
        });
    });

    return scores.sort((a, b) => b.score - a.score);
}
