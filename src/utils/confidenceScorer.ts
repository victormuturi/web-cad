import type { UrbanContext, ReasoningStep } from './urbanReasoningEngine';

export function calculateConfidence(typology: string, context: UrbanContext): { score: number, reasons: ReasoningStep[] } {
    let score = 0.5; // Base confidence
    const reasons: ReasoningStep[] = [];

    // Factor 1: FAR
    const far = context.far;
    if (typology === 'High-Rise Tower') {
        if (far > 4.0) {
            score += 0.3;
            reasons.push({ factor: "FAR", weight: 0.8, contribution: 0.3, explanation: "High FAR (>4.0) strongly necessitates vertical density." });
        } else if (far > 2.0) {
            score += 0.1;
            reasons.push({ factor: "FAR", weight: 0.5, contribution: 0.1, explanation: "FAR supports mid-to-high rise." });
        } else {
            score -= 0.2;
            reasons.push({ factor: "FAR", weight: 0.6, contribution: -0.2, explanation: "Low FAR makes tower inefficient." });
        }
    } else if (typology === 'Perimeter Block') {
        if (far < 2.5) {
            score += 0.2;
            reasons.push({ factor: "FAR", weight: 0.7, contribution: 0.2, explanation: "Ideal density for courtyard typology." });
        } else {
            score -= 0.1;
            reasons.push({ factor: "FAR", weight: 0.5, contribution: -0.1, explanation: "High FAR may overcrowd courtyard." });
        }
    }

    // Factor 2: Site Geometry
    if (context.geometry) {
        if (typology === 'Perimeter Block' && context.geometry.compactness < 13) {
            // Low compactness means irregular shape, hard for courtyard
            score -= 0.15;
            reasons.push({ factor: "Site Shape", weight: 0.6, contribution: -0.15, explanation: "Irregular site shape challenges courtyard geometry." });
        }
        if (typology === 'High-Rise Tower' && context.geometry.area < 1000) {
            score += 0.2;
            reasons.push({ factor: "Site Area", weight: 0.8, contribution: 0.2, explanation: "Small site favors slender tower." });
        }
    }

    // Factor 3: Edges (Privacy/Noise)
    if (context.edges) {
        const noisyEdge = context.edges.find(e => e.type === 'primary_street');
        if (noisyEdge && typology === 'Perimeter Block') {
            score += 0.15;
            reasons.push({ factor: "Noise Buffer", weight: 0.5, contribution: 0.15, explanation: "Perimeter block shields internal courtyard from street noise." });
        }
    }

    return {
        score: Math.min(0.99, Math.max(0.01, score)),
        reasons
    };
}
