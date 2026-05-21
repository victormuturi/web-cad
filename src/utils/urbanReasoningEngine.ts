import type { MassingArchetype } from '../types/volumetricGrammar';
import { analyzeSiteGeometry } from './siteGeometryAnalyzer';
import { detectEdgeConditions } from './edgeConditionDetector';

// --- Interfaces ---

export interface SiteProfile {
    area: number; // m2
    points: { lat: number, lng: number }[];
    center: { lat: number, lng: number };
}

export interface SiteGeometryAnalysis {
    area: number;
    aspect_ratio: number;  // L:W
    compactness: number;   // perimeter²/area
    orientation: number;   // degrees from north
    recommended_bias: 'slab' | 'courtyard' | 'tower' | 'cluster';
}

export interface EdgeCondition {
    type: 'primary_street' | 'secondary_street' | 'park' | 'party_wall' | 'service';
    length: number;
    orientation: number;
    requirements: string[];  // e.g., "street_wall", "setback", "retail_base"
}

export interface ClimateZone {
    type: 'tropical' | 'arid' | 'temperate' | 'cold';
    wind_direction: number; // prevalence
    solar_angle_noon: number;
}

export interface ProgramRequirement {
    id: string;
    name: string;
    area_m2: number;
    count: number;
    category: string;
    vertical_preference?: 'ground' | 'podium' | 'mid' | 'upper' | 'roof';
}

export interface UrbanContext {
    site: SiteProfile;
    far: number;
    bcr: number; // Building Coverage Ratio limit
    geometry?: SiteGeometryAnalysis;
    edges?: EdgeCondition[];
    climate?: ClimateZone;
    programs: ProgramRequirement[];
}

export interface TypologyConstraint {
    id: string;
    description: string;
    type: 'hard' | 'soft';
    is_violated: boolean;
}

export interface ReasoningStep {
    factor: string; // e.g., "FAR", "Site Geometry"
    weight: number; // 0-1 importance
    contribution: number; // -1 to 1 (negative = penalty, positive = bonus)
    explanation: string;
}

export interface MassingRecommendation {
    typology: string; // "Tower", "Courtyard", etc.
    archetype: MassingArchetype; // The strict grammar type
    confidence: number; // 0-1
    reasons: ReasoningStep[];
    hybrid_components?: MassingArchetype[]; // If it's a mix
    constraints: TypologyConstraint[];
    score?: number; // Raw score
}

// --- Core Orchestrator ---

export function recommendMassingStrategy(context: UrbanContext): MassingRecommendation[] {
    // 1. Analyze Context (if not already analyzed)
    const analyzedContext = analyzeUrbanContext(context);

    // 2. Score Typologies
    const scoredRecommendations = scoreTypologies(analyzedContext);

    // 3. Assemble Hybrids (if confidence is low on pure typologies)
    const hybrids = assembleHybrid(analyzedContext, scoredRecommendations);

    // 4. Final Ranking & Explanation
    const finalRecommendations = [...scoredRecommendations, ...hybrids]
        .sort((a, b) => b.confidence - a.confidence)
        .map(rec => explainDecision(rec, analyzedContext));

    return finalRecommendations;
}

// --- Skeleton Functions (to be implemented in phases) ---

export function analyzeUrbanContext(context: UrbanContext): UrbanContext {
    // 1. Geometry Analysis
    if (!context.geometry) {
        context.geometry = analyzeSiteGeometry(context.site);
    }

    // 2. Edge Detection
    if (!context.edges) {
        // Pass the whole context as second arg since it might contain roads/neighbors
        context.edges = detectEdgeConditions(context.site, context);
    }

    return context;
}

import { calculateConfidence } from './confidenceScorer';

import { validateTypology } from './typologyValidator';

function scoreTypologies(context: UrbanContext): MassingRecommendation[] {
    const candidates = [
        { name: 'High-Rise Tower', archetype: 'tower' },
        { name: 'Perimeter Block', archetype: 'courtyard' },
        { name: 'Podium + Tower', archetype: 'podium_tower' }
    ] as const;

    const recommendations: MassingRecommendation[] = candidates.map(cand => {
        const { score, reasons } = calculateConfidence(cand.name, context);
        const { issues } = validateTypology(cand.archetype as any, context); // using as any if archetype mismatch, but they should align

        // Adjust score if violated
        let finalScore = score;
        if (issues.some(i => i.type === 'hard')) finalScore *= 0.5;

        return {
            typology: cand.name,
            archetype: cand.archetype,
            confidence: finalScore,
            reasons: reasons,
            constraints: issues
        };
    });

    return recommendations;
}

function assembleHybrid(_context: UrbanContext, _currentRecommendations: MassingRecommendation[]): MassingRecommendation[] {
    // Placeholder: Logic to combine top 2 recommendations if they are compatible
    // Phase 4 will implement this fully
    return [];
}

function explainDecision(recommendation: MassingRecommendation, _context: UrbanContext): MassingRecommendation {
    // Placeholder: Refine explanations text
    // Phase 5 will enhance this
    return recommendation;
}
