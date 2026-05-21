import type { MassingArchetype } from '../types/volumetricGrammar';
import type { UrbanContext, TypologyConstraint } from './urbanReasoningEngine';

export interface ValidationResult {
    viable: boolean;
    issues: TypologyConstraint[];
    suggestions: string[];
}

export function validateTypology(
    selected: MassingArchetype,
    context: UrbanContext
): ValidationResult {
    const issues: TypologyConstraint[] = [];
    const suggestions: string[] = [];

    // 1. Check FAR Feasibility
    // Heuristic: Courtyards hard > 2.5 FAR
    if (selected === 'courtyard' && context.far > 2.5) {
        issues.push({
            id: 'far_limit',
            description: `Courtyard typology typically maxes out at FAR 2.5. Current FAR: ${context.far}`,
            type: 'hard',
            is_violated: true
        });
        suggestions.push("Consider 'Podium + Tower' or 'Hybrid Courtyard' to achieve density.");
    }

    // 2. Check Site Dimensions for Courtyard
    if (selected === 'courtyard' && context.geometry && context.geometry.compactness < 13) {
        issues.push({
            id: 'shape_efficiency',
            description: "Site too irregular for standard perimeter block.",
            type: 'soft',
            is_violated: true
        });
    }

    return {
        viable: issues.filter(i => i.type === 'hard').length === 0,
        issues,
        suggestions
    };
}
