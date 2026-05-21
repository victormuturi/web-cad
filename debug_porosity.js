function clamp(v, lo=0, hi=1) { return Math.max(lo, Math.min(hi, v)); }

// Scenario: 4 inlets, equal weight 1.0. Max weight = 1.0. Total = 4.
const maxInletWeight = 1.0;
const totalInletWeight = 4.0;
const sigma_along = 100, sigma_perp = 14, inletSigma = 100;

// Boundary hex: directly on road axis (dAlong=5m, dPerp=1m), 20m from inlet
const roadAxis_boundary_OLD = (1.0 / totalInletWeight) * Math.exp(-5/sigma_along) * Math.exp(-1/sigma_perp);
const roadAxis_boundary_NEW = (1.0 / maxInletWeight)   * Math.exp(-5/sigma_along) * Math.exp(-1/sigma_perp);
const omni_boundary = Math.exp(-20 / inletSigma);

const pc_OLD = clamp(roadAxis_boundary_OLD * 0.65 + omni_boundary * 0.35);
const pc_NEW = clamp(roadAxis_boundary_NEW * 0.65 + omni_boundary * 0.35);

console.log('=== Boundary hex on road axis ===');
console.log('roadAxis OLD (÷totalWeight):', Math.round(roadAxis_boundary_OLD*100)+'%');
console.log('roadAxis NEW (÷maxWeight):  ', Math.round(roadAxis_boundary_NEW*100)+'%');
console.log('omniPressure:               ', Math.round(omni_boundary*100)+'%');
console.log('pc OLD:', Math.round(pc_OLD*100)+'%');
console.log('pc NEW:', Math.round(pc_NEW*100)+'%');

// cross_block with block_edge=0.95 (near road inlet), grain=0.5
const cross_OLD = clamp(pc_OLD * 0.60 + 0.95 * 0.25 + 0.5 * 0.15);
const cross_NEW = clamp(pc_NEW * 0.60 + 0.95 * 0.25 + 0.5 * 0.15);
console.log('\ncross_block OLD:', Math.round(cross_OLD*100)+'%');
console.log('cross_block NEW:', Math.round(cross_NEW*100)+'%');

// Interior hex: off-axis (dPerp=50m), 120m from inlet
const roadAxis_interior = (1.0 / maxInletWeight) * Math.exp(-100/sigma_along) * Math.exp(-50/sigma_perp);
const omni_interior = Math.exp(-120 / inletSigma);
const pc_interior = clamp(roadAxis_interior * 0.65 + omni_interior * 0.35);
const cross_interior = clamp(pc_interior * 0.60 + 0.56 * 0.25 + 0.5 * 0.15);
console.log('\n=== Interior hex ===');
console.log('roadAxis:', Math.round(roadAxis_interior*100)+'%');
console.log('pc_interior:', Math.round(pc_interior*100)+'%');
console.log('cross_block_interior:', Math.round(cross_interior*100)+'%');

console.log('\n✅ Expected: boundary > interior. Correct direction:', cross_NEW > cross_interior ? 'YES' : 'NO');
