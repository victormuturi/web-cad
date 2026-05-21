import re

with open('/Users/omi/Desktop/CAD/src/components/lab/map/SitePorosityHexLayer.tsx', 'r') as f:
    content = f.read()

# Replace the start of the memo
content = content.replace("const hexGeoJSON = useMemo(() => {", "const baseHexData = useMemo(() => {")

# Find the start of the feature mapping
old_map_start = """            const clippedFeatures = grid.features.map((feat: any, idx: number) => {
                if (!(turf as any).booleanIntersects(feat, polygon)) return null;

                let intersection: any = null;
                try {
                    intersection = (turf as any).intersect(turf.featureCollection([feat, polygon]));
                } catch {
                    try { intersection = (turf as any).intersect(feat, polygon); }
                    catch { intersection = feat; }
                }
                if (!intersection) return null;

                const center = turf.center(feat);
                const [lng, lat] = center.geometry.coordinates;

                let score = 0;

                // ── PROGRAMMATIC: POI density ─────────────────────────────────
                if (activePorosityMode === 'programmatic') {"""

new_map_start = """            const clippedFeatures = grid.features.map((feat: any, idx: number) => {
                if (!(turf as any).booleanIntersects(feat, polygon)) return null;

                let intersection: any = null;
                try {
                    intersection = (turf as any).intersect(turf.featureCollection([feat, polygon]));
                } catch {
                    try { intersection = (turf as any).intersect(feat, polygon); }
                    catch { intersection = feat; }
                }
                if (!intersection) return null;

                const center = turf.center(feat);
                const [lng, lat] = center.geometry.coordinates;

                let raw_score_programmatic = 0;
                let raw_score_physical = 0;
                let raw_score_visual = 0;
                let raw_score_softness = 0;

                // ── PROGRAMMATIC: POI density ─────────────────────────────────
                if (true) {"""

content = content.replace(old_map_start, new_map_start)

# Replace the score assignments in the map block
content = content.replace("score = Math.min(1, count / Math.max(maxHexPOIs, 1));", "raw_score_programmatic = Math.min(1, count / Math.max(maxHexPOIs, 1));")
content = content.replace("score = Math.max(0, 0.3 * (1 - Math.min(1, minDist / 300)));", "raw_score_programmatic = Math.max(0, 0.3 * (1 - Math.min(1, minDist / 300)));")
content = content.replace("else if (activePorosityMode === 'physical') {", "if (true) { // PHYSICAL")
content = content.replace("score = bestScore >= 0 ? bestScore : 0;", "raw_score_physical = bestScore >= 0 ? bestScore : 0;")
content = content.replace("else if (activePorosityMode === 'visual') {", "if (true) { // VISUAL")
content = content.replace("score = weightedSum / weightTotal;", "raw_score_visual = weightedSum / weightTotal;")
content = content.replace("score = porosityResults?.visual?.aggregate_score ?? 0;", "raw_score_visual = porosityResults?.visual?.aggregate_score ?? 0;")
content = content.replace("else if (activePorosityMode === 'softness') {", "if (true) { // SOFTNESS")
content = content.replace("score = softRatio * edgeFactor;", "raw_score_softness = softRatio * edgeFactor;")
content = content.replace("catch { score = softRatio * 0.3; }", "catch { raw_score_softness = softRatio * 0.3; }")

# Replace the end of the feature mapping
old_map_end = """                return {
                    ...intersection,
                    properties: {
                        id: `hex-${idx}`,
                        score: Math.min(1, Math.max(0, score)),
                        hex_index: idx,
                    },
                };
            }).filter(Boolean);"""

new_map_end = """                return {
                    ...intersection,
                    properties: {
                        id: `hex-${idx}`,
                        hex_index: idx,
                        raw_score_programmatic,
                        raw_score_physical,
                        raw_score_visual,
                        raw_score_softness
                    },
                };
            }).filter(Boolean);"""

content = content.replace(old_map_end, new_map_end)

# Find the CLD mapping and end of base memo
old_cld_mapping_start = """            // Embed CLD properties onto each feature
            const featuresWithCLD = clippedFeatures.filter(Boolean).map((f: any, i: number) => {"""

cld_mapping_regex = r"            // Embed CLD properties onto each feature\n            const featuresWithCLD = clippedFeatures\.filter\(Boolean\)\.map\(\(f: any, i: number\) => \{.*?\n            \}\);\n\n\n            return \{ type: 'FeatureCollection', features: featuresWithCLD, _cldSummary: cldResult\.summary \} as any;\n        \} catch \(err\) \{\n            console\.error\('\[PorosityHex\] Error:', err\);\n            return null;\n        \}\n    \}, \[\n        site, effectiveHexSize, activeLabMode,\n        activePorosityMode,\n        // ─ Only react to FINAL results, not intermediate streaming events ─\n        visualSamplesRaw, visualScore,\n        programmaticPoisRaw,\n        softnessResultRaw,\n        porosityModeScores,\n        hasProgrammatic, hasPhysical, hasVisual, hasSoftness,\n        maxHexPOIs,\n        inletPoints, grainBearing, porosityInletPoints, porosityEdgeData,\n    \]\);"

new_cld_mapping = """            return { clippedFeatures, cldResult, summary: cldResult.summary };
        } catch (err) {
            console.error('[PorosityHex Base] Error:', err);
            return null;
        }
    }, [
        site, effectiveHexSize, activeLabMode,
        // Removed activePorosityMode from heavy computation
        visualSamplesRaw, visualScore,
        programmaticPoisRaw,
        softnessResultRaw,
        porosityModeScores,
        hasProgrammatic, hasPhysical, hasVisual, hasSoftness,
        maxHexPOIs,
        inletPoints, grainBearing, porosityInletPoints, porosityEdgeData,
    ]);

    // ── LIGHTWEIGHT MODE SWITCHING (Instant) ─────────────────────────────────
    const hexGeoJSON = useMemo(() => {
        if (!baseHexData) return null;
        const { clippedFeatures, cldResult, summary } = baseHexData;

        const featuresWithCLD = clippedFeatures.filter(Boolean).map((f: any, i: number) => {
            const cld = cldResult.scores.get(i);
            if (!cld) return f;

            const rawScore = f.properties[`raw_score_${activePorosityMode}`] ?? 0;
            let finalScore = rawScore;

            if (cld.is_inferred) {
                finalScore = activePorosityMode === 'visual' ? cld.visual_perm
                    : activePorosityMode === 'physical' ? cld.cross_block
                        : activePorosityMode === 'programmatic' ? cld.street_act
                            : activePorosityMode === 'softness' ? cld.pub_space
                                : cld.cross_block;
            } else {
                if (activePorosityMode === 'physical') {
                    finalScore = cld.cross_block;
                } else {
                    const causalBasis = activePorosityMode === 'visual' ? cld.visual_perm
                        : activePorosityMode === 'programmatic' ? cld.street_act
                            : activePorosityMode === 'softness' ? cld.pub_space
                                : rawScore;
                    finalScore = (rawScore * 0.7) + (causalBasis * 0.3);
                }
            }

            return {
                ...f,
                properties: {
                    ...f.properties,
                    score: Math.min(1, Math.max(0, finalScore)),
                    cld_visual_perm: cld.visual_perm,
                    cld_street_act: cld.street_act,
                    cld_ped_cont: cld.ped_cont,
                    cld_pub_space: cld.pub_space,
                    cld_mid_block: cld.mid_block,
                    cld_block_edge: cld.block_edge,
                    cld_through_block: cld.through_block,
                    cld_zero_access: cld.zero_access,
                    cld_cross_block: cld.cross_block,
                    cld_is_inferred: cld.is_inferred ? 1 : 0,
                },
            };
        });

        return { type: 'FeatureCollection', features: featuresWithCLD, _cldSummary: summary } as any;
    }, [baseHexData, activePorosityMode]);"""

content = re.sub(cld_mapping_regex, new_cld_mapping, content, flags=re.DOTALL)

with open('/Users/omi/Desktop/CAD/src/components/lab/map/SitePorosityHexLayer.tsx', 'w') as f:
    f.write(content)
print("Done")
