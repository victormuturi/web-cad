/**
 * Color Entropy — Urban Visual Order Index (UVOI)
 * ================================================
 * Three orthogonal measures of urban color structure:
 *
 *   1. Dominant Color   → argmax(coverage_pct)          — "What color IS this street?"
 *   2. Coverage Entropy → Shannon H over area fractions  — "How spatially varied?"
 *   3. Chromatic Entropy → vibrancy-weighted entropy     — "How perceptually chaotic?"
 *
 * UVOI = weighted composite of both entropies
 *
 * Vibrancy is measured as LAB chroma: sqrt(a² + b²) in OKLAB-approximated space.
 * This ignores brightness, so dark red and light red are equally vibrant.
 */

/** Shannon entropy in bits. Input: array of proportions (must sum ~1). */
export function shannonEntropy(ps: number[]): number {
    let H = 0;
    for (const p of ps) {
        if (p > 1e-9) H -= p * Math.log2(p);
    }
    return H;
}

/**
 * Approximate LAB chroma from hex string.
 * Uses a fast linearized sRGB→XYZ→LAB approximation.
 * Returns a value roughly in [0, 150] — typical urban surfaces land 10–80.
 */
export function hexToLabChroma(hex: string): number {
    if (!hex || hex.length < 7) return 0;
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;

    // Linearize sRGB
    const lin = (c: number) => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    const lr = lin(r), lg = lin(g), lb = lin(b);

    // D65 illuminant XYZ
    const X = lr * 0.4124564 + lg * 0.3575761 + lb * 0.1804375;
    const Y = lr * 0.2126729 + lg * 0.7151522 + lb * 0.0721750;
    const Z = lr * 0.0193339 + lg * 0.1191920 + lb * 0.9503041;

    const f = (t: number) => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    const fx = f(X / 0.95047), fy = f(Y / 1.0), fz = f(Z / 1.08883);

    const a = 500 * (fx - fy);
    const bLab = 200 * (fy - fz);

    return Math.sqrt(a * a + bLab * bLab); // LAB chroma C*
}

/** Normalize a LAB chroma value to [0, 1] using a practical maximum of 120. */
export function normChroma(chroma: number): number {
    return Math.min(1, chroma / 120);
}

export interface EntropyResult {
    coverageEntropy: number;      // bits, Shannon over coverage fractions
    chromaticEntropy: number;     // bits, vibrancy-weighted entropy
    uvoi: number;                 // [0, 1] Urban Visual Order Index
    dominantCategory: string;     // label of argmax coverage
    dominantHex: string;          // hex of dominant category's representative color
    alpha: number;                // α value used
    categoryData: {
        label: string;
        coverage: number;         // fraction [0,1]
        vibrancy: number;         // normalised chroma [0,1]
        perceptualWeight: number; // p̃_i (normalised)
    }[];
}

/**
 * Compute all three entropy measures from segmented image features.
 *
 * @param cachedFeatures  The `cached_features` object from a PooledImage
 * @param alpha           Vibrancy amplification constant (default 2.5)
 */
export function computeEntropy(cachedFeatures: any, alpha = 2.5): EntropyResult | null {
    if (!cachedFeatures?.colors) return null;

    // ── Utilitarian / Background Exclusion ──────────────────────────────────
    // These categories are segmented and stored, but deliberately excluded from
    // the entropy signal so we focus on intentional, human-designed hues.
    // Vegetation: green canopy is natural, not a design decision.
    // Wall/sidewalk/ground/fence: near-monochromatic infrastructure that washes
    // out the chromatic signal and inflates grayness artificially.
    const EXCLUDE = new Set([
        'sky', 'road',
        'vegetation', 'tree', 'plant', 'grass',
        'wall', 'sidewalk', 'ground', 'fence', 'dirt', 'water', 'floor'
    ]);
    const colors = cachedFeatures.colors as Record<string, any>;

    // Build (label, coverage, dominantHex) triples
    const items: { label: string; coverage: number; hex: string }[] = [];

    Object.entries(colors).forEach(([key, val]: [string, any]) => {
        if (key.startsWith('_') || key === 'overall_palette' || key === 'vibrancy_matrix') return;
        if (EXCLUDE.has(key.toLowerCase())) return;
        if (typeof val !== 'object' || val === null) return;

        const coverage = (val.spatial_weight || 0) / 100; // fraction
        if (coverage < 0.001) return;

        const hex = val.dominant_colors?.[0]?.hex || '#888888';
        items.push({ label: key, coverage, hex });
    });

    if (items.length === 0) return null;

    // Normalise coverage to sum exactly 1 (sky/road exclusion may leave gap)
    const totalCoverage = items.reduce((s, x) => s + x.coverage, 0) || 1;
    const ps = items.map(x => x.coverage / totalCoverage);

    // Coverage entropy
    const coverageEntropy = shannonEntropy(ps);
    const maxCoverageEntropy = Math.log2(items.length); // theoretical max

    // Chromatic entropy — perceptual weights
    // Chroma (LAB C*) naturally approaches 0 for achromatic grays/whites/blacks.
    // The amplification factor (1 + alpha * chroma) therefore gives near-zero boost
    // to gray items, effectively deprioritising residual grayness in the signal.
    const chromas = items.map(x => normChroma(hexToLabChroma(x.hex)));
    const rawWeights = ps.map((p, i) => p * (1 + alpha * chromas[i]));
    const sumW = rawWeights.reduce((s, w) => s + w, 0) || 1;
    const perceptualWeights = rawWeights.map(w => w / sumW);
    const chromaticEntropy = shannonEntropy(perceptualWeights);

    // UVOI: 0 = perfect order, 1 = maximum visual chaos
    // Normalise both by max possible entropy for N categories
    const maxEntropy = maxCoverageEntropy || 1;
    const uvoi = Math.min(1, (0.4 * (coverageEntropy / maxEntropy) + 0.6 * (chromaticEntropy / maxEntropy)));

    // Dominant = highest raw coverage
    const domIdx = ps.indexOf(Math.max(...ps));

    return {
        coverageEntropy,
        chromaticEntropy,
        uvoi,
        dominantCategory: items[domIdx].label,
        dominantHex: items[domIdx].hex,
        alpha,
        categoryData: items.map((x, i) => ({
            label: x.label,
            coverage: ps[i],
            vibrancy: chromas[i],
            perceptualWeight: perceptualWeights[i],
        })),
    };
}

/**
 * Aggregate entropy across multiple images (e.g., all images in a tract).
 * Returns the mean coverage and chromatic entropy, and the dominant hex
 * that appears most across images.
 */
export function aggregateEntropy(
    cachedFeaturesArray: any[],
    alpha = 2.5
): { coverageEntropy: number; chromaticEntropy: number; uvoi: number; dominantHex: string } {
    const results = cachedFeaturesArray
        .map(cf => computeEntropy(cf, alpha))
        .filter(Boolean) as EntropyResult[];

    if (results.length === 0) return { coverageEntropy: 0, chromaticEntropy: 0, uvoi: 0, dominantHex: '#555555' };

    const meanCov = results.reduce((s, r) => s + r.coverageEntropy, 0) / results.length;
    const meanChr = results.reduce((s, r) => s + r.chromaticEntropy, 0) / results.length;
    const meanUvoi = results.reduce((s, r) => s + r.uvoi, 0) / results.length;

    // Mode dominant hex
    const hexCounts: Record<string, number> = {};
    results.forEach(r => { hexCounts[r.dominantHex] = (hexCounts[r.dominantHex] || 0) + 1; });
    const dominantHex = Object.entries(hexCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || '#555555';

    return { coverageEntropy: meanCov, chromaticEntropy: meanChr, uvoi: meanUvoi, dominantHex };
}

/** Human-readable label for an entropy value in bits (for N ≤ ~10 categories, 0–3.32 bits). */
export function entropyLabel(bits: number, maxBits = 3.32): 'ORDERED' | 'MODERATE' | 'CHAOTIC' {
    const ratio = bits / maxBits;
    if (ratio < 0.35) return 'ORDERED';
    if (ratio < 0.65) return 'MODERATE';
    return 'CHAOTIC';
}

export const ENTROPY_COLORS: Record<'ORDERED' | 'MODERATE' | 'CHAOTIC', string> = {
    ORDERED: '#00e5ff',
    MODERATE: '#f59e0b',
    CHAOTIC: '#ff3b30',
};
