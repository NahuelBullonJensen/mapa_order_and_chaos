/**
 * @fileoverview Paleta compartida de colores para teselas The Hat, metateselas HTPF y grillas.
 */
(function (globalScope) {
  'use strict';

  const METATILE_LEVEL_COLORS = [
    { stroke: '#94a3b8', width: 1.35, label: 'Nivel 0 (H₀, T₀, P₀, F₀)' },
    { stroke: '#ff2ec4', width: 1.8, label: 'Nivel 1 (H₁, T₁, P₁, F₁)' },
    { stroke: '#00e5ff', width: 2.35, label: 'Nivel 2 (H₂, T₂, P₂, F₂)' },
    { stroke: '#22e55c', width: 3.0, label: 'Nivel 3 (H₃, T₃, P₃, F₃)' },
    { stroke: '#ffe600', width: 3.65, label: 'Nivel 4 (H₄, T₄, P₄, F₄)' },
    { stroke: '#fb923c', width: 4.3, label: 'Nivel 5 (H₅, T₅, P₅, F₅)' }
  ];

  const KIND_INFO = {
    H: { name: 'H (Hexágono)', fill: '#9ca3af', antiFill: '#2563eb', badgeBg: 'rgba(156, 163, 175, 0.16)', accent: '#93c5fd' },
    T: { name: 'T (Triángulo)', fill: '#f8fafc', antiFill: '#3b82f6', badgeBg: 'rgba(248, 250, 252, 0.16)', accent: '#f8fafc' },
    P: { name: 'P (Paralelogramo)', fill: '#eab308', antiFill: '#2563eb', badgeBg: 'rgba(234, 179, 8, 0.18)', accent: '#facc15' },
    F: { name: 'F (Pentágono)', fill: '#b47842', antiFill: '#2563eb', badgeBg: 'rgba(180, 120, 66, 0.22)', accent: '#d97706' }
  };

  const GRIDS = {
    background: '#0b0d12',
    hexStroke: 'rgba(56, 189, 248, 0.24)',
    hexCenterFill: 'rgba(56, 189, 248, 0.45)',
    kiteStroke: 'rgba(148, 163, 184, 0.22)',
    kiteInternalStroke: 'rgba(15, 23, 42, 0.42)',
    tileBorderDark: 'rgba(11, 13, 18, 0.78)',
    tileBorderLight: 'rgba(248, 250, 252, 0.35)',
    viewportStroke: '#38bdf8',
    viewportFill: 'rgba(56, 189, 248, 0.08)',
    prunedStroke: 'rgba(248, 113, 113, 0.7)',
    prunedFill: 'rgba(248, 113, 113, 0.08)',
    expandedStroke: 'rgba(52, 211, 153, 0.72)',
    activeStroke: '#fbbf24',
    ancestorHighlight: '#38bdf8',
    selectedStroke: '#ffffff',
    ghostFill: 'rgba(56, 189, 248, 0.12)',
    ghostStroke: 'rgba(56, 189, 248, 0.72)',
    ghostHoverFill: 'rgba(56, 189, 248, 0.28)',
    driftCrack: '#ef4444'
  };

  /**
   * Obtiene el color de relleno y borde de una tesela The Hat según modo de color.
   * @param {'H'|'T'|'P'|'F'} kind
   * @param {boolean} isReflected
   * @param {'htpf'|'classic'|'chirality'} colorMode
   */
  function getTileStyle(kind, isReflected, colorMode) {
    const mode = colorMode || 'htpf';
    if (mode === 'classic') {
      return {
        fill: isReflected ? '#38bdf8' : '#dbeafe',
        stroke: '#0f172a',
        text: '#0f172a'
      };
    }
    if (mode === 'chirality') {
      return {
        fill: isReflected ? '#2563eb' : '#94a3b8',
        stroke: isReflected ? '#93c5fd' : '#0f172a',
        text: isReflected ? '#f8fafc' : '#0b0d12'
      };
    }
    const info = KIND_INFO[kind] || KIND_INFO.H;
    const fill = isReflected ? info.antiFill : info.fill;
    const isLight = !isReflected && (kind === 'T' || kind === 'P' || kind === 'H');
    return {
      fill,
      stroke: GRIDS.tileBorderDark,
      text: isLight ? '#0b0d12' : '#f8fafc'
    };
  }

  /**
   * Obtiene el estilo de contorno de metatesela según nivel jerárquico.
   * @param {number} level
   */
  function getMetatileLevelStyle(level) {
    const idx = Math.max(0, Math.min(METATILE_LEVEL_COLORS.length - 1, level | 0));
    return METATILE_LEVEL_COLORS[idx];
  }

  /**
   * Obtiene el color de acento según el tipo H, T, P o F.
   * @param {'H'|'T'|'P'|'F'} kind
   */
  function getKindInfo(kind) {
    return KIND_INFO[kind] || KIND_INFO.H;
  }

  const api = {
    METATILE_LEVEL_COLORS,
    KIND_INFO,
    GRIDS,
    getTileStyle,
    getMetatileLevelStyle,
    getKindInfo
  };

  const ns = (globalScope.TathamHat = globalScope.TathamHat || {});
  ns.palette = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
