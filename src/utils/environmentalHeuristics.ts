import type { UrbanContext, ReasoningStep } from './urbanReasoningEngine';

export function applyEnvironmentalHeuristics(_context: UrbanContext, _currentRecommendations: any[]): void {
    // This function modifies or annotates recommendations based on environmental factors
    // For now, we'll return reasoning steps to be appended
}

export function getDaylightRules(context: UrbanContext): string[] {
    const rules = [];
    if (context.site.area < 1500) {
        rules.push("Avoid deep floor plans (>18m) to ensure daylight penetration");
    }
    const lat = Math.abs(context.site.center.lat);
    if (lat > 40) {
        rules.push("Maximize south-facing façade area for solar gain");
        rules.push("Lower building heights on south edge");
    } else {
        rules.push("Provide shading for west-facing façades");
    }
    return rules;
}

export function evaluateComfort(context: UrbanContext, typology: string): ReasoningStep | null {
    // const wind = context.climate?.wind_direction || 0;

    // Example rule: High-rise in windy area needs podium
    if (typology === 'High-Rise Tower' && context.climate?.type === 'temperate') { // Assuming temperate can be windy
        return {
            factor: "Wind Comfort",
            weight: 0.5,
            contribution: -0.1,
            explanation: "Tower may create downdraft; requires podium buffering."
        };
    }
    return null;
}
