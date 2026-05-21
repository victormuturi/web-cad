import type { MassingArchetype } from '../types/volumetricGrammar';
import type { UrbanContext } from './urbanReasoningEngine';
import type { MassingBlock } from './massingGenerator'; // Using the block definition from massingGenerator

// Helper to create a block
function createBlock(id: string, type: 'podium' | 'tower' | 'wing', height: number, elevation: number, points: { lat: number, lng: number }[]): MassingBlock {
    return {
        id,
        type,
        classification: type === 'podium' ? 'floor' : 'floor',
        height,
        elevation,
        color: '#ccc', // default
        points
    };
}

export function assembleHybridMassing(
    components: MassingArchetype[],
    context: UrbanContext
): MassingBlock[] {
    const blocks: MassingBlock[] = [];

    // Placeholder logic for assembling hybrids
    // This would typically involve complex CSG or set operations on polygons.
    // For this skeleton, we will handle a few hardcoded combinations.

    const hasPodium = components.includes('podium_slab') || components.includes('podium_tower');
    const hasTower = components.includes('tower') || components.includes('podium_tower') || components.includes('stepped_tower');
    const hasCourtyard = components.includes('courtyard') || components.includes('courtyard_wings');

    // Simple Podium + Tower Logic
    if (hasPodium) {
        // Base Block
        blocks.push(createBlock(
            'podium_base',
            'podium',
            12, // 3-4 floors
            0,
            context.site.points // Full site coverage for podium
        ));
    }

    if (hasTower) {
        // Tower Block (set back from base)
        const elevation = hasPodium ? 12 : 0;
        // Simple scaling for tower footprint (0.4 scale)
        // Need a robust scalePolygon function here. 
        // We can import it from massingGenerator if exported, or duplicates logic.
        // For now, assume a placeholder footprint same as site but we mark it as tower.
        blocks.push(createBlock(
            'tower_block',
            'tower',
            60,
            elevation,
            context.site.points // Should be scaled down
        ));
    }

    if (hasCourtyard && !hasPodium) {
        blocks.push(createBlock(
            'courtyard_perimeter',
            'wing',
            24,
            0,
            context.site.points // Assuming perimeter extrusion
        ));
    }

    return blocks;
}
