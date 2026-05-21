/**
 * Presentation-only theme helpers (default diagrammatic black vs export monochrome).
 * Does not affect graph data, layout, or simulation.
 */

export function getBackgroundColor(isMonochromeMode) {
  return isMonochromeMode ? '#ffffff' : '#000000'
}

/** Grayscale fills for mono mode — slight domain separation without hue. */
const MONO_NODE_FILLS = ['#1c1c1c', '#242424', '#2a2a2a', '#303030', '#363636', '#3d3d3d', '#282828']

export function getNodeColor(domain, domainColors, domainOrderNames, isMonochromeMode) {
  if (!isMonochromeMode) return domainColors[domain] || '#64748b'
  const idx = Math.max(0, domainOrderNames.indexOf(domain))
  return MONO_NODE_FILLS[idx % MONO_NODE_FILLS.length]
}

/**
 * Link stroke presets (dual palette). `preset` matches usage sites in App link visuals.
 */
export function getLinkColor(sign, preset, isMonochromeMode) {
  const pos = sign >= 0
  if (!isMonochromeMode) {
    const dark = DARK_LINK[preset]
    return pos ? dark.pos : dark.neg
  }
  const mono = MONO_LINK[preset]
  return pos ? mono.pos : mono.neg
}

const DARK_LINK = {
  varOff: { pos: '#64748b', neg: '#94a3b8' },
  incident: { pos: '#f8fafc', neg: '#f8fafc' },
  hopNear: { pos: '#94a3b8', neg: '#cbd5e1' },
  hopFar: { pos: '#94a3b8', neg: '#cbd5e1' },
  linkDefault: { pos: '#94a3b8', neg: '#cbd5e1' },
  linkDim: { pos: '#475569', neg: '#64748b' },
  linkSel: { pos: '#ffffff', neg: '#ffffff' },
  linkHiPos: { pos: '#e8eef5', neg: '#e8eef5' },
  linkHiNeg: { pos: '#d8dee9', neg: '#d8dee9' },
  loopOn: { pos: '#f8fafc', neg: '#f1f5f9' },
  loopOff: { pos: '#475569', neg: '#64748b' },
  explore: { pos: '#94a3b8', neg: '#cbd5e1' },
}

const MONO_LINK = {
  varOff: { pos: '#b5b5b5', neg: '#cfcfcf' },
  incident: { pos: '#000000', neg: '#171717' },
  hopNear: { pos: '#404040', neg: '#9ca3af' },
  hopFar: { pos: '#525252', neg: '#b0b0b0' },
  linkDefault: { pos: '#383838', neg: '#b8b8b8' },
  linkDim: { pos: '#d9d9d9', neg: '#e6e6e6' },
  linkSel: { pos: '#000000', neg: '#000000' },
  linkHiPos: { pos: '#404040', neg: '#404040' },
  linkHiNeg: { pos: '#737373', neg: '#737373' },
  loopOn: { pos: '#000000', neg: '#262626' },
  loopOff: { pos: '#d4d4d4', neg: '#e4e4e4' },
  explore: { pos: '#404040', neg: '#c2c2c2' },
}

/**
 * Domain halo: colored subtle wash (dark) vs outline-only (mono).
 * Mono stroke is intentionally very faint (~0.10 alpha) so domain rings sit behind the variable
 * graph as soft organizational fields rather than foreground geometry.
 */
export function getDomainHaloStyle(domainColor, _dataName, isMonochromeMode) {
  if (!isMonochromeMode) {
    return {
      fill: domainColor,
      stroke: 'rgba(148, 163, 184, 0.22)',
      fillOpacity: 0.07,
    }
  }
  return {
    fill: 'none',
    stroke: 'rgba(0, 0, 0, 0.10)',
    fillOpacity: 0,
  }
}

export function getMarkerStroke(sign, variant, isMonochromeMode, _invScreen) {
  if (!isMonochromeMode) {
    if (variant === 'sel') return sign >= 0 ? '#ffffff' : '#f1f5f9'
    if (variant === 'hi') return sign >= 0 ? '#f8fafc' : '#e2e8f0'
    return sign >= 0 ? '#94a3b8' : '#cbd5e1'
  }
  if (variant === 'sel') return '#000000'
  if (variant === 'hi') return sign >= 0 ? '#171717' : '#404040'
  return sign >= 0 ? '#404040' : '#c2c2c2'
}

/** Variable core stroke (simulation emphasis vs selection). */
export function getVariableCoreStroke(selected, simWarm, simCool, mag, isMonochromeMode) {
  if (!isMonochromeMode) {
    if (simWarm) return `rgba(254, 215, 170, ${0.35 + 0.45 * mag})`
    if (simCool) return `rgba(125, 211, 252, ${0.35 + 0.45 * mag})`
    return selected ? '#f8fafc' : '#0f172a'
  }
  if (simWarm) return `rgba(38, 38, 38, ${0.55 + 0.35 * mag})`
  if (simCool) return `rgba(115, 115, 115, ${0.45 + 0.35 * mag})`
  return selected ? '#000000' : '#fafafa'
}

export function getSimRingStroke(simWarm, mag, isMonochromeMode) {
  if (!isMonochromeMode) {
    return simWarm
      ? `rgba(251, 146, 60, ${0.22 + 0.5 * mag})`
      : `rgba(56, 189, 248, ${0.22 + 0.5 * mag})`
  }
  /**
   * Mono mode uses a near-black solid ring for positive and a medium gray ring for negative,
   * relying on dash + width to differentiate (see `getSimRingDash`). Same hue for both keeps
   * focus on the shape encoding rather than yet another grayscale value distinction.
   */
  return simWarm
    ? `rgba(0, 0, 0, ${0.55 + 0.4 * mag})`
    : `rgba(70, 70, 70, ${0.5 + 0.4 * mag})`
}

/**
 * SVG dash pattern for the simulation ring. Positive = solid; negative = dashed (mono only).
 * Dash lengths are in screen px and must be multiplied by `invScreen` at the call site.
 */
export function getSimRingDash(simWarm, isMonochromeMode, invScreen) {
  if (!isMonochromeMode || simWarm) return undefined
  return `${4 * invScreen} ${3 * invScreen}`
}

export function getRingGlowStroke(selected, inSelectedLoop, isMonochromeMode) {
  if (!isMonochromeMode) {
    return selected ? 'rgba(248,250,252,0.5)' : inSelectedLoop ? 'rgba(248,250,252,0.38)' : 'rgba(248,250,252,0.22)'
  }
  return selected ? 'rgba(0,0,0,0.55)' : inSelectedLoop ? 'rgba(0,0,0,0.38)' : 'rgba(0,0,0,0.18)'
}

export function getExpandedParentRingStroke(isMonochromeMode) {
  return isMonochromeMode ? 'rgba(0,0,0,0.35)' : 'rgba(251,191,36,0.42)'
}

export function getLabelFill(isMonochromeMode, hovered) {
  if (!isMonochromeMode) return hovered ? '#f8fafc' : '#e2e8f0'
  return hovered ? '#000000' : '#171717'
}

/** Monochrome variable-label hierarchy from importance opacity tier (matches graph node emphasis). */
export function getVariableLabelMonoStyle(importanceOpacity, hovered) {
  if (hovered) {
    return { fill: '#000000', opacity: 1, fontWeight: 700 }
  }
  const op = importanceOpacity ?? 0.12
  if (op >= 0.95) {
    return { fill: '#000000', opacity: 1, fontWeight: 700 }
  }
  if (op >= 0.35) {
    return { fill: '#525252', opacity: 0.48, fontWeight: 600 }
  }
  if (op >= 0.2) {
    return { fill: '#737373', opacity: 0.38, fontWeight: 600 }
  }
  return { fill: '#a3a3a3', opacity: 0.2, fontWeight: 600 }
}

export function getDomainLabelFill(isMonochromeMode) {
  return isMonochromeMode ? '#111111' : 'rgba(241, 245, 249, 0.42)'
}

/** SVG domain label stroke halo (mono) for readability over halos/links. */
export function getDomainLabelStrokeMono() {
  return 'rgba(255,255,255,0.92)'
}

/**
 * Subtle leader line for variable label callouts. Rendered as dashed annotation guides
 * (see consumers in App.jsx) so they read as drafting marks, not causal links.
 */
export function getCalloutStroke(isMonochromeMode, isHighlight) {
  if (!isMonochromeMode) {
    return isHighlight ? 'rgba(203,213,225,0.7)' : 'rgba(148,163,184,0.55)'
  }
  return isHighlight ? '#444444' : '#666666'
}

/**
 * Default-view monochrome node opacity. Lighter baseline (~0.4) keeps the field readable while
 * top-importance variables still pop. Color mode keeps the existing palette/opacity hierarchy.
 */
export function getMonoNodeImportanceOpacity(importanceOpacity) {
  const op = importanceOpacity ?? 0.12
  if (op >= 0.95) return 0.85
  if (op >= 0.4) return 0.5
  if (op >= 0.2) return 0.32
  return 0.22
}

/**
 * Default-view variable-label opacity tier in color mode (mirrors mono helper). Active/selected
 * branches override this with full opacity at the call site.
 */
export function getVariableLabelColorOpacity(importanceOpacity, hovered) {
  if (hovered) return 1
  const op = importanceOpacity ?? 0.12
  if (op >= 0.95) return 1
  if (op >= 0.4) return 0.6
  if (op >= 0.2) return 0.32
  return 0.22
}

export function getMicroRadialStroke(isMonochromeMode) {
  return isMonochromeMode ? 'rgba(0,0,0,0.2)' : 'rgba(248,250,252,0.26)'
}

export function getMicroLinkStroke(sign, isMonochromeMode) {
  if (!isMonochromeMode) {
    return sign >= 0 ? 'rgba(148,163,184,0.42)' : 'rgba(148,163,184,0.28)'
  }
  return sign >= 0 ? 'rgba(0,0,0,0.38)' : 'rgba(0,0,0,0.22)'
}

export function getGhostMicroStyle(isMonochromeMode) {
  if (!isMonochromeMode) {
    return { fill: 'rgba(148,163,184,0.22)', stroke: 'rgba(226,232,240,0.35)' }
  }
  return { fill: 'rgba(0,0,0,0.08)', stroke: 'rgba(0,0,0,0.22)' }
}

export function getSubVariableStroke(hi, isMonochromeMode) {
  if (!isMonochromeMode) {
    return hi ? 'rgba(251,191,36,0.85)' : 'rgba(226,232,240,0.38)'
  }
  return hi ? 'rgba(0,0,0,0.85)' : 'rgba(0,0,0,0.28)'
}

export function getSubVariableLabelFill(isMonochromeMode) {
  return isMonochromeMode ? '#262626' : '#cbd5e1'
}

/** Optional: slightly reduce opacity of faint links in mono (export clarity). */
export function adjustLinkOpacityForMono(opacity, isMonochromeMode) {
  if (!isMonochromeMode) return opacity
  if (opacity <= 0.06) return opacity * 0.88
  if (opacity < 0.22) return opacity * 0.92
  return opacity
}
