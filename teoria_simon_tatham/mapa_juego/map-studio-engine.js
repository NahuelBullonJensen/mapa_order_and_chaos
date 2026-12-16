/**
 * @fileoverview Motor v2 del Estudio de Mapa de Juego (mapa_juego.html):
 *  - Origen fijado T0 ⊂ H1 ⊂ T2 ⊂ H3 ⊂ T4 sobre Algoritmo 2 con frontera activa rápida
 *  - Jerarquía disjunta anclada H5 (54,289 Hats) con poda espacial círculo-rectángulo bajo demanda
 *  - Reglas de Biomas separadas de Grillas L0-L4 (20 reglas pre-escritas por nivel y metatesela H/T/P/F)
 *  - Serialización/persistencia v2 (localStorage + JSON v2/v1 retrocompatible)
 *  - Escáner rápido de Gusanos de Conway y conmutador A/B/C sin colisiones
 */
(function (globalScope) {
  'use strict';

  let prngMod = globalScope.TathamHat && globalScope.TathamHat.prng;
  let grid = globalScope.TathamHat && globalScope.TathamHat.grid;
  let htpf = globalScope.TathamHat && globalScope.TathamHat.htpf;
  let algo2 = globalScope.TathamHat && globalScope.TathamHat.algo2;

  if (typeof require === 'function') {
    if (!prngMod) prngMod = require('../common/prng.js');
    if (!grid) grid = require('../common/hex-kite-grid.js');
    if (!htpf) htpf = require('../common/htpf-system.js');
    if (!algo2) algo2 = require('../algoritmo_2_coordenadas_combinatorias/algo2-engine.js');
  }

  const TARGET_PRIORITY = Object.freeze([
    'hat', 'metatile_outline', 'hex_center', 'kite', 'kite_vertex', 'kite_edge'
  ]);
  const VALID_TARGETS = Object.freeze([
    'hat', 'kite', 'hex_center', 'kite_vertex', 'kite_edge', 'metatile_outline'
  ]);

  /**
   * Normaliza los destinos de aplicación de una regla. Mantiene retrocompatibilidad con `rule.target`.
   * @param {object} rule
   * @returns {string[]}
   */
  function getRuleTargets(rule) {
    if (!rule) return ['hat'];
    const raw = Array.isArray(rule.targets) && rule.targets.length > 0
      ? rule.targets
      : [rule.target || 'hat'];
    const seen = new Set();
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      const t = raw[i];
      if (VALID_TARGETS.indexOf(t) >= 0 && !seen.has(t)) {
        seen.add(t);
        out.push(t);
      }
    }
    return out.length > 0 ? out : ['hat'];
  }

  const STORAGE_KEY = 'tatham_hat_map_studio_v3';

  const T0_TO_T4_CHAIN = Object.freeze([
    { kind: 'T', parentSlot: 7 },
    { kind: 'H', parentSlot: 3 },
    { kind: 'T', parentSlot: 7 },
    { kind: 'H', parentSlot: 3 },
    { kind: 'T', parentSlot: null }
  ]);

  const ORIGIN_HEX_OPTIONS = Object.freeze([
    {
      id: 'core4',
      q: 0,
      r: 0,
      eis: [0, 0],
      kiteCount: 4,
      label: 'Hexágono Núcleo [0,0] (4 cometas de T₀ — Recomendado)'
    },
    {
      id: 'wingA',
      q: 1,
      r: 0,
      eis: [4, -2],
      kiteCount: 2,
      label: 'Hexágono Ala A [4,-2] (2 cometas de T₀)'
    },
    {
      id: 'wingB',
      q: 0,
      r: 1,
      eis: [2, 2],
      kiteCount: 2,
      label: 'Hexágono Ala B [2,2] (2 cometas de T₀)'
    }
  ]);

  function findOriginOption(originId) {
    for (let i = 0; i < ORIGIN_HEX_OPTIONS.length; i++) {
      if (ORIGIN_HEX_OPTIONS[i].id === originId) return ORIGIN_HEX_OPTIONS[i];
    }
    return ORIGIN_HEX_OPTIONS[0];
  }

  function eisToAxial(ca, cb) {
    return {
      q: Math.round((ca - cb) / 6),
      r: Math.round((ca + 2 * cb) / 6)
    };
  }

  function axialToDisplay(ca, cb, originId) {
    const raw = eisToAxial(ca, cb);
    const orig = findOriginOption(originId);
    return {
      q: raw.q - orig.q,
      r: raw.r - orig.r
    };
  }

  function displayAxialToEis(qDisp, rDisp, originId) {
    const orig = findOriginOption(originId);
    return grid.hexCenter((qDisp | 0) + orig.q, (rDisp | 0) + orig.r);
  }

  function cloneChain(chain) {
    return chain.map(function (c) {
      return { kind: c.kind, parentSlot: c.parentSlot };
    });
  }

  function cloneList(arr) {
    return arr.map(function (item) {
      return Object.assign({}, item);
    });
  }

  function polyCenterXY(pts) {
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < pts.length; i++) {
      sx += pts[i].x;
      sy += pts[i].y;
    }
    return pts.length > 0 ? { x: sx / pts.length, y: sy / pts.length } : { x: 0, y: 0 };
  }

  function computePolyBounds(pts) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      if (pts[i].x < minX) minX = pts[i].x;
      if (pts[i].y < minY) minY = pts[i].y;
      if (pts[i].x > maxX) maxX = pts[i].x;
      if (pts[i].y > maxY) maxY = pts[i].y;
    }
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
  }

  function pointToSegDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    if (len2 < 1e-9) return Math.hypot(px - ax, py - ay);
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  // =========================================================================
  // 1. Jerarquías disjuntas ancladas T₄ (fija) y H₅ (54,289 Hats con poda)
  // =========================================================================

  let cachedAnchoredT4 = null;

  function buildAnchoredT4Hierarchy() {
    if (cachedAnchoredT4) return cachedAnchoredT4;

    const t4 = htpf.getDisjointLevel(4).T;
    const h3ch = t4.children[0];
    const t2ch = h3ch.node.children[3];
    const h1ch = t2ch.node.children[0];
    const t0ch = h1ch.node.children[3];

    const t0HatXf = grid.composeTransform(
      h3ch.xf,
      grid.composeTransform(
        t2ch.xf,
        grid.composeTransform(
          h1ch.xf,
          grid.composeTransform(t0ch.xf, htpf.BASE_HATS.T[0].xf)
        )
      )
    );
    const invAnchor = grid.invertTransform(t0HatXf);

    const byHatXfKey = new Map();
    const metatilesByLevel = { 0: [], 1: [], 2: [], 3: [], 4: [] };
    let seq = 0;

    function walk(node, xf, parentIds, parentKinds) {
      const id = 'm' + node.level + '_' + (seq++);
      const aff = grid.xfToAffine(xf);
      const shapeXY = node.shapeXY.map(function (p) { return htpf.transPt(aff, p); });
      const center = polyCenterXY(shapeXY);
      const bounds = computePolyBounds(shapeXY);

      const metaRec = {
        id: id,
        level: node.level,
        kind: node.kind,
        shapeXY: shapeXY,
        center: center,
        bounds: bounds,
        parentKinds: parentKinds.slice()
      };
      metatilesByLevel[node.level].push(metaRec);

      const nextIds = [id].concat(parentIds);
      const nextKinds = [node.kind].concat(parentKinds);

      if (node.level === 0) {
        for (let hi = 0; hi < node.hats.length; hi++) {
          const h = node.hats[hi];
          const totXf = grid.composeTransform(xf, h.xf);
          byHatXfKey.set(grid.xfKey(totXf), {
            kinds: nextKinds,
            metaIds: nextIds,
            hatIdx: hi
          });
        }
        return;
      }

      for (let ci = 0; ci < node.children.length; ci++) {
        const ch = node.children[ci];
        walk(ch.node, grid.composeTransform(xf, ch.xf), nextIds, nextKinds);
      }
    }

    walk(t4, invAnchor, [], []);

    cachedAnchoredT4 = {
      invAnchor: invAnchor,
      byHatXfKey: byHatXfKey,
      metatilesByLevel: metatilesByLevel
    };
    return cachedAnchoredT4;
  }

  /**
   * Crea un indexador perezoso con poda espacial sobre H₅ (54,289 Hats exactos)
   * manteniendo T₀ ⊂ H₁ ⊂ T₂ ⊂ H₃ ⊂ T₄ ⊂ H₅ anclado en IDENT_XF.
   */
  function createAnchoredH5Hierarchy() {
    const h5 = htpf.getDisjointLevel(5).H;
    const t4ch = h5.children[3];
    const h3ch = t4ch.node.children[0];
    const t2ch = h3ch.node.children[3];
    const h1ch = t2ch.node.children[0];
    const t0ch = h1ch.node.children[3];

    const t0HatXf = grid.composeTransform(
      t4ch.xf,
      grid.composeTransform(
        h3ch.xf,
        grid.composeTransform(
          t2ch.xf,
          grid.composeTransform(
            h1ch.xf,
            grid.composeTransform(t0ch.xf, htpf.BASE_HATS.T[0].xf)
          )
        )
      )
    );
    const invAnchor = grid.invertTransform(t0HatXf);

    const byHatXfKey = new Map();
    const metatilesByLevel = { 0: [], 1: [], 2: [], 3: [], 4: [] };
    const seenMetaIds = new Set();

    function ensureBoundsCovered(reqBounds) {
      const b = {
        minX: reqBounds.minX - 6,
        maxX: reqBounds.maxX + 6,
        minY: reqBounds.minY - 6,
        maxY: reqBounds.maxY + 6
      };

      function walk(node, xf, parentIds, parentKinds) {
        const aff = grid.xfToAffine(xf);
        const c = htpf.transPt(aff, node.center);
        const r = (node.boundRadius || 4) + 4;
        if (c.x + r < b.minX || c.x - r > b.maxX || c.y + r < b.minY || c.y - r > b.maxY) {
          return;
        }

        const xfStr = grid.xfKey(xf);
        const metaId = 'L' + node.level + '_' + node.kind + '_' + xfStr;

        if (node.level <= 4 && !seenMetaIds.has(metaId)) {
          seenMetaIds.add(metaId);
          const shapeXY = node.shapeXY.map(function (p) { return htpf.transPt(aff, p); });
          metatilesByLevel[node.level].push({
            id: metaId,
            level: node.level,
            kind: node.kind,
            shapeXY: shapeXY,
            center: c,
            bounds: computePolyBounds(shapeXY),
            parentKinds: parentKinds.slice()
          });
        }

        const nextIds = [metaId].concat(parentIds);
        const nextKinds = [node.kind].concat(parentKinds);

        if (node.level === 0) {
          for (let hi = 0; hi < node.hats.length; hi++) {
            const h = node.hats[hi];
            const totXf = grid.composeTransform(xf, h.xf);
            const totKey = grid.xfKey(totXf);
            if (!byHatXfKey.has(totKey)) {
              byHatXfKey.set(totKey, {
                kinds: nextKinds,
                metaIds: nextIds,
                hatIdx: hi
              });
            }
          }
          return;
        }

        for (let ci = 0; ci < node.children.length; ci++) {
          const ch = node.children[ci];
          walk(ch.node, grid.composeTransform(xf, ch.xf), nextIds, nextKinds);
        }
      }

      walk(h5, invAnchor, [], []);
    }

    // Indexar de entrada un núcleo cómodo alrededor de T₀
    ensureBoundsCovered({ minX: -26, maxX: 28, minY: -26, maxY: 26 });

    return {
      invAnchor: invAnchor,
      byHatXfKey: byHatXfKey,
      metatilesByLevel: metatilesByLevel,
      ensureBoundsCovered: ensureBoundsCovered
    };
  }

  // =========================================================================
  // 2. Cometas externas adyacentes a un Hat (hex_adj_1 y hex_adj_2)
  // =========================================================================

  function findMissingCoreHexSectors(hat) {
    const coreKites = [0, 1, 6, 7].map(function (kIdx) {
      return grid.transformKite(hat.xf, htpf.HAT_KITES[kIdx]);
    });
    const ca = coreKites[0][0];
    const cb = coreKites[0][1];
    const occ = new Set(coreKites.map(function (wk) { return wk[2]; }));

    let firstMissing = -1;
    for (let s = 0; s < 6; s++) {
      if (!occ.has(s) && occ.has((s + 5) % 6)) {
        firstMissing = s;
        break;
      }
    }
    if (firstMissing < 0) return { ca: ca, cb: cb, adj1: null, adj2: null };

    const sA = firstMissing;
    const sB = (firstMissing + 1) % 6;
    const ordered = hat.isReflected ? [sB, sA] : [sA, sB];
    return {
      ca: ca,
      cb: cb,
      adj1: [ca, cb, ordered[0]],
      adj2: [ca, cb, ordered[1]]
    };
  }

  function findBoundaryExternalKites(hat) {
    const ownSet = new Set();
    for (let k = 0; k < 8; k++) {
      const wk = grid.transformKite(hat.xf, htpf.HAT_KITES[k]);
      ownSet.add(wk[0] + ',' + wk[1] + ',' + wk[2]);
    }
    const externals = [];
    const seen = new Set();
    for (let si = 0; si < htpf.HAT_BOUNDARY_SEGMENTS.length; si++) {
      const seg = htpf.HAT_BOUNDARY_SEGMENTS[si];
      const wk = grid.transformKite(hat.xf, htpf.HAT_KITES[seg.kiteIdx]);
      const vs = grid.kiteVerticesEis(wk[0], wk[1], wk[2]);
      const a = grid.applyTransform(hat.xf, seg.aEis);
      const b = grid.applyTransform(hat.xf, seg.bEis);
      let we = -1;
      for (let e = 0; e < 4; e++) {
        const qa = vs[e];
        const qb = vs[(e + 1) % 4];
        if ((a[0] === qa[0] && a[1] === qa[1] && b[0] === qb[0] && b[1] === qb[1]) ||
            (a[0] === qb[0] && a[1] === qb[1] && b[0] === qa[0] && b[1] === qa[1])) {
          we = e;
          break;
        }
      }
      if (we < 0) continue;
      const nb = grid.kiteNeighbor(wk[0], wk[1], wk[2], we);
      const nKey = nb[0] + ',' + nb[1] + ',' + nb[2];
      if (!ownSet.has(nKey) && !seen.has(nKey)) {
        seen.add(nKey);
        externals.push([nb[0], nb[1], nb[2]]);
      }
    }
    return externals;
  }

  // =========================================================================
  // 3. Reglas por defecto separadas: Biomas (con Capas) vs Grillas L0-L4
  // =========================================================================

  function createDefaultBiomeRules() {
    return [
      {
        id: 'r_mountain_center',
        name: '2. Montaña: centro Hex de Antitesela H₀⊂H₁',
        enabled: true,
        layer: 60,
        target: 'hex_center',
        L0: 'H', L1: 'H', L2: 'any', L3: 'any', L4: 'any',
        hatSlot: '3',
        chirality: 'antitile',
        kiteRole: 'any',
        neighborTarget: 'self',
        vertexType: 'hex_center',
        edgeType: 'any',
        outlineLevel: 1,
        outlineKind: 'any',
        wormFilter: 'any',
        fillColor: '#ef4444',
        fillAlpha: 0.96,
        strokeColor: '#ffffff',
        lineWidth: 2.0,
        pointRadius: 9,
        dashed: false,
        label: 'M',
        labelColor: '#ffffff',
        labelSize: 10
      },
      {
        id: 'r_radial_edges',
        name: '6. Rectas radiales de cometa en antitesela H₀⊂H₁',
        enabled: false,
        layer: 55,
        target: 'kite_edge',
        L0: 'H', L1: 'H', L2: 'any', L3: 'any', L4: 'any',
        hatSlot: '3',
        chirality: 'antitile',
        kiteRole: 'any',
        neighborTarget: 'self',
        vertexType: 'any',
        edgeType: 'hex_radial',
        outlineLevel: 1,
        outlineKind: 'any',
        wormFilter: 'any',
        fillColor: '#fb923c',
        fillAlpha: 0.9,
        strokeColor: '#fb923c',
        lineWidth: 3.4,
        pointRadius: 5,
        dashed: false,
        label: '',
        labelColor: '#fed7aa',
        labelSize: 10
      },
      {
        id: 'r_meadow_adj1',
        name: '3. Pradera: kite k0 propia de Antitesela H₀⊂H₁',
        enabled: true,
        layer: 50,
        target: 'kite',
        L0: 'H', L1: 'H', L2: 'any', L3: 'any', L4: 'any',
        hatSlot: '3',
        chirality: 'antitile',
        kiteRole: 'k0',
        neighborTarget: 'self',
        vertexType: 'any',
        edgeType: 'any',
        outlineLevel: 1,
        outlineKind: 'any',
        wormFilter: 'any',
        fillColor: '#4ade80',
        fillAlpha: 0.62,
        strokeColor: '#166534',
        lineWidth: 1.6,
        pointRadius: 5,
        dashed: false,
        label: 'P',
        labelColor: '#052e16',
        labelSize: 11
      },
      {
        id: 'r_forest_adj2',
        name: '4. Bosque: kite k1 propia de Antitesela H₀⊂H₁',
        enabled: true,
        layer: 50,
        target: 'kite',
        L0: 'H', L1: 'H', L2: 'any', L3: 'any', L4: 'any',
        hatSlot: '3',
        chirality: 'antitile',
        kiteRole: 'k1',
        neighborTarget: 'self',
        vertexType: 'any',
        edgeType: 'any',
        outlineLevel: 1,
        outlineKind: 'any',
        wormFilter: 'any',
        fillColor: '#15803d',
        fillAlpha: 0.68,
        strokeColor: '#052e16',
        lineWidth: 1.6,
        pointRadius: 5,
        dashed: false,
        label: 'B',
        labelColor: '#ecfdf5',
        labelSize: 11
      },
      {
        id: 'r_t0_chain',
        name: '1. Capital Imperial (T₀ en 0,0 · T₀⊂H₁⊂T₂⊂H₃⊂T₄)',
        enabled: true,
        layer: 40,
        target: 'hat',
        L0: 'T', L1: 'H', L2: 'T', L3: 'H', L4: 'T',
        hatSlot: '0',
        chirality: 'any',
        kiteRole: 'any',
        neighborTarget: 'self',
        vertexType: 'any',
        edgeType: 'any',
        outlineLevel: 1,
        outlineKind: 'any',
        wormFilter: 'any',
        fillColor: '#eab308',
        fillAlpha: 0.62,
        strokeColor: '#fef08a',
        lineWidth: 2.6,
        pointRadius: 6,
        dashed: false,
        label: 'T0',
        labelColor: '#0b0d12',
        labelSize: 12
      },
      {
        id: 'r_barbarian_city',
        name: 'Ciudad Bárbara (T₀ ⊂ H₁)',
        enabled: true,
        layer: 30,
        target: 'hat',
        L0: 'T', L1: 'H', L2: 'any', L3: 'any', L4: 'any',
        hatSlot: 'any',
        chirality: 'any',
        kiteRole: 'any',
        neighborTarget: 'self',
        vertexType: 'any',
        edgeType: 'any',
        outlineLevel: 1,
        outlineKind: 'any',
        wormFilter: 'any',
        fillColor: '#c26a28',
        fillAlpha: 0.50,
        strokeColor: '#fdba74',
        lineWidth: 2.0,
        pointRadius: 6,
        dashed: false,
        label: 'CB',
        labelColor: '#fff7ed',
        labelSize: 12
      },
      {
        id: 'r_imperial_city',
        name: 'Ciudad Imperial (H₀ ⊂ T₁)',
        enabled: true,
        layer: 25,
        target: 'hat',
        L0: 'H', L1: 'T', L2: 'any', L3: 'any', L4: 'any',
        hatSlot: 'any',
        chirality: 'any',
        kiteRole: 'any',
        neighborTarget: 'self',
        vertexType: 'any',
        edgeType: 'any',
        outlineLevel: 1,
        outlineKind: 'any',
        wormFilter: 'any',
        fillColor: '#eab308',
        fillAlpha: 0.50,
        strokeColor: '#fef08a',
        lineWidth: 2.0,
        pointRadius: 6,
        dashed: false,
        label: 'CI',
        labelColor: '#422006',
        labelSize: 12
      },
      {
        id: 'r_worm_ridge',
        name: '5. Mar / Agua: corredor del Gusano Global 3× (Variante A)',
        enabled: true,
        layer: 15,
        target: 'hat',
        L0: 'any', L1: 'any', L2: 'any', L3: 'any', L4: 'any',
        hatSlot: 'any',
        chirality: 'any',
        kiteRole: 'any',
        neighborTarget: 'self',
        vertexType: 'any',
        edgeType: 'any',
        outlineLevel: 1,
        outlineKind: 'any',
        wormFilter: 'in_worm',
        fillColor: '#0ea5e9',
        fillAlpha: 0.54,
        strokeColor: '#e0f2fe',
        lineWidth: 2.2,
        pointRadius: 5,
        dashed: false,
        label: 'G',
        labelColor: '#ffffff',
        labelSize: 11
      },
      {
        id: 'r_barbarian_kingdom',
        name: 'Reino Bárbaro (H₁ ⊂ T₂)',
        enabled: true,
        layer: 10,
        target: 'hat',
        L0: 'any', L1: 'H', L2: 'T', L3: 'any', L4: 'any',
        hatSlot: 'any',
        chirality: 'any',
        kiteRole: 'any',
        neighborTarget: 'self',
        vertexType: 'any',
        edgeType: 'any',
        outlineLevel: 1,
        outlineKind: 'any',
        wormFilter: 'any',
        fillColor: '#7c4a21',
        fillAlpha: 0.50,
        strokeColor: '#d6a472',
        lineWidth: 1.8,
        pointRadius: 6,
        dashed: false,
        label: 'RB',
        labelColor: '#fef3c7',
        labelSize: 11
      }
    ].map(function (r) {
      r.targets = [r.target];
      r.alwaysShowLabel = false;
      return r;
    });
  }

  function createDefaultMetatileGridRules() {
    const levelBaseColors = [
      null,
      '#ff2ec4',
      '#00e5ff',
      '#22e55c',
      '#ffe600'
    ];
    const l0KindColors = {
      H: '#9ca3af',
      T: '#f8fafc',
      P: '#eab308',
      F: '#b47842'
    };
    const kindNames = {
      H: 'Hexágono',
      T: 'Triángulo',
      P: 'Paralelogramo',
      F: 'Pentágono'
    };
    const kinds = ['H', 'T', 'P', 'F'];
    const gridRules = [];

    for (let lv = 0; lv <= 4; lv++) {
      const width = Number((1.4 * Math.pow(1.22, lv)).toFixed(1));
      for (let ki = 0; ki < kinds.length; ki++) {
        const kind = kinds[ki];
        const color = lv === 0 ? l0KindColors[kind] : levelBaseColors[lv];
        gridRules.push({
          id: 'g_L' + lv + '_' + kind,
          name: 'Grilla L' + lv + ' · ' + kind + lv + ' (' + kindNames[kind] + ')',
          isGridRule: true,
          layer: lv + 1,
          enabled: lv === 1 && kind === 'H',
          target: 'metatile_outline',
          targets: ['metatile_outline'],
          alwaysShowLabel: false,
          L0: 'any', L1: 'any', L2: 'any', L3: 'any', L4: 'any',
          hatSlot: 'any',
          chirality: 'any',
          kiteRole: 'any',
          neighborTarget: 'self',
          vertexType: 'any',
          edgeType: 'any',
          outlineLevel: lv,
          outlineKind: kind,
          wormFilter: 'any',
          fillColor: color,
          fillAlpha: 0.0,
          strokeColor: color,
          lineWidth: lv === 1 && kind === 'H' ? 2.6 : width,
          pointRadius: 5,
          dashed: false,
          label: '',
          labelColor: color,
          labelSize: 11
        });
      }
    }

    return gridRules;
  }

  function createDefaultRules() {
    return createDefaultBiomeRules().concat(createDefaultMetatileGridRules());
  }

  function formatRuleLabel(template, ctx) {
    if (!template) return '';
    return String(template)
      .replace(/\{q\}/g, ctx.q != null ? String(ctx.q) : '')
      .replace(/\{r\}/g, ctx.r != null ? String(ctx.r) : '')
      .replace(/\{L0\}/g, (ctx.kinds && ctx.kinds[0]) || '')
      .replace(/\{L1\}/g, (ctx.kinds && ctx.kinds[1]) || '')
      .replace(/\{L2\}/g, (ctx.kinds && ctx.kinds[2]) || '')
      .replace(/\{L3\}/g, (ctx.kinds && ctx.kinds[3]) || '')
      .replace(/\{L4\}/g, (ctx.kinds && ctx.kinds[4]) || '')
      .replace(/\{hi\}/g, ctx.hatIdx != null ? String(ctx.hatIdx) : '')
      .replace(/\{k\}/g, ctx.kiteIdx != null ? String(ctx.kiteIdx) : '')
      .replace(/\{s\}/g, ctx.sector != null ? String(ctx.sector) : '')
      .replace(/\{id\}/g, ctx.hatId != null ? String(ctx.hatId) : '');
  }

  function hatMatchesConditions(hat, rule, wormXfKeys) {
    const kinds = hat.kinds || [];
    if (rule.L0 && rule.L0 !== 'any' && kinds[0] !== rule.L0) return false;
    if (rule.L1 && rule.L1 !== 'any' && kinds[1] !== rule.L1) return false;
    if (rule.L2 && rule.L2 !== 'any' && kinds[2] !== rule.L2) return false;
    if (rule.L3 && rule.L3 !== 'any' && kinds[3] !== rule.L3) return false;
    if (rule.L4 && rule.L4 !== 'any' && kinds[4] !== rule.L4) return false;

    if (rule.hatSlot != null && rule.hatSlot !== 'any' && hat.hatIdx !== Number(rule.hatSlot)) return false;

    if (rule.chirality === 'normal' && hat.isReflected) return false;
    if (rule.chirality === 'antitile' && !hat.isReflected) return false;

    if (rule.wormFilter === 'in_worm' && (!wormXfKeys || !wormXfKeys.has(hat.xfKey))) return false;
    if (rule.wormFilter === 'outside_worm' && wormXfKeys && wormXfKeys.has(hat.xfKey)) return false;

    return true;
  }

  function kiteMatchesRole(kiteIdx, rule) {
    const kr = rule.kiteRole || 'any';
    if (kr === 'any') return true;
    if (kr === 'core4') return kiteIdx === 0 || kiteIdx === 1 || kiteIdx === 6 || kiteIdx === 7;
    if (kr === 'wingA') return kiteIdx === 2 || kiteIdx === 3;
    if (kr === 'wingB') return kiteIdx === 4 || kiteIdx === 5;
    if (kr.charAt(0) === 'k') return kiteIdx === Number(kr.slice(1));
    return true;
  }

  function edgeMatchesOutlineBorder(aXY, bXY, outlineList) {
    if (!outlineList || outlineList.length === 0) return false;
    const mx = (aXY.x + bXY.x) * 0.5;
    const my = (aXY.y + bXY.y) * 0.5;
    for (let i = 0; i < outlineList.length; i++) {
      const ol = outlineList[i];
      if (mx < ol.bounds.minX - 0.1 || mx > ol.bounds.maxX + 0.1 ||
          my < ol.bounds.minY - 0.1 || my > ol.bounds.maxY + 0.1) {
        continue;
      }
      const pts = ol.shapeXY;
      for (let p = 0; p < pts.length; p++) {
        const p1 = pts[p];
        const p2 = pts[(p + 1) % pts.length];
        if (pointToSegDist(mx, my, p1.x, p1.y, p2.x, p2.y) < 0.06 &&
            pointToSegDist(aXY.x, aXY.y, p1.x, p1.y, p2.x, p2.y) < 0.06 &&
            pointToSegDist(bXY.x, bXY.y, p1.x, p1.y, p2.x, p2.y) < 0.06) {
          return true;
        }
      }
    }
    return false;
  }

  function normalizeRuleLayer(r) {
    return r.layer != null ? Math.max(1, Math.min(99, r.layer | 0)) : 20;
  }

  function sortDrawsBottomUp(a, b) {
    if (a.layer !== b.layer) return a.layer - b.layer;
    return a.ruleOrder - b.ruleOrder;
  }

  /**
   * Evalúa reglas combinadas con resolución por capas:
   *  - Evalúa en orden descendente de capa (layer DESC, ruleIndex DESC).
   *  - Mayor capa reclama sus sombreros/cometas/vértices/rectas/contornos y pisa capas inferiores.
   *  - Los elementos pisados se excluyen de matchCounts (conteo neto) y se suman a coveredCounts.
   *  - Devuelve las listas de dibujo ordenadas por (layer ASC, ruleOrder ASC).
   * @param {object} worldState
   * @param {Array} rules
   */
  function evaluateRules(worldState, rules) {
    const hats = worldState.hats;
    const kiteToHat = worldState.kiteToHat;
    const originId = worldState.originId || 'core4';
    const wormXfKeys = worldState.wormXfKeys || null;
    const hier = worldState.hier || worldState.anchoredT4 || buildAnchoredT4Hierarchy();

    const hatDraws = [];
    const kiteDraws = [];
    const outlineDraws = [];
    const edgeDraws = [];
    const vertexDraws = [];
    const matchCounts = {};
    const rawMatchCounts = {};
    const coveredCounts = {};
    const targetMatchCounts = {};
    const targetRawCounts = {};
    const targetCoveredCounts = {};

    const visibleMetaIdsByLv = {
      0: new Set(), 1: new Set(), 2: new Set(), 3: new Set(), 4: new Set()
    };
    for (let i = 0; i < hats.length; i++) {
      const mIds = hats[i].metaIds || [];
      for (let lv = 0; lv < mIds.length && lv <= 4; lv++) {
        if (mIds[lv]) visibleMetaIdsByLv[lv].add(mIds[lv]);
      }
    }

    const indexed = [];
    for (let ri = 0; ri < rules.length; ri++) {
      const rule = rules[ri];
      matchCounts[rule.id] = 0;
      rawMatchCounts[rule.id] = 0;
      coveredCounts[rule.id] = 0;
      targetMatchCounts[rule.id] = {};
      targetRawCounts[rule.id] = {};
      targetCoveredCounts[rule.id] = {};
      if (rule.enabled) {
        indexed.push({ rule: rule, layer: normalizeRuleLayer(rule), ruleOrder: ri });
      }
    }

    indexed.sort(function (a, b) {
      if (b.layer !== a.layer) return b.layer - a.layer;
      return b.ruleOrder - a.ruleOrder;
    });

    const claimedHats = new Map();
    const claimedKites = new Map();
    const claimedVertices = new Map();
    const claimedEdges = new Map();
    const claimedOutlines = new Map();

    function recordRaw(ruleId, tgt) {
      targetRawCounts[ruleId][tgt] = (targetRawCounts[ruleId][tgt] || 0) + 1;
    }

    function recordCovered(ruleId, tgt) {
      targetCoveredCounts[ruleId][tgt] = (targetCoveredCounts[ruleId][tgt] || 0) + 1;
    }

    function recordNet(ruleId, tgt) {
      targetMatchCounts[ruleId][tgt] = (targetMatchCounts[ruleId][tgt] || 0) + 1;
    }

    for (let ii = 0; ii < indexed.length; ii++) {
      const entry = indexed[ii];
      const rule = entry.rule;
      const rLayer = entry.layer;
      const rOrder = entry.ruleOrder;
      const ruleTargets = getRuleTargets(rule);
      const alwaysShow = Boolean(rule.alwaysShowLabel);
      const hasHatTarget = ruleTargets.indexOf('hat') >= 0;
      const hasHexCenterTarget = ruleTargets.indexOf('hex_center') >= 0;
      const suppressHatLabel = hasHatTarget && hasHexCenterTarget;

      for (let ti = 0; ti < ruleTargets.length; ti++) {
        const tgt = ruleTargets[ti];
        targetMatchCounts[rule.id][tgt] = 0;
        targetRawCounts[rule.id][tgt] = 0;
        targetCoveredCounts[rule.id][tgt] = 0;
      }

      if (ruleTargets.indexOf('metatile_outline') >= 0) {
        const lv = Math.max(0, Math.min(4, rule.outlineLevel | 0));
        const metas = hier.metatilesByLevel[lv] || [];
        const visSet = visibleMetaIdsByLv[lv];
        for (let mi = 0; mi < metas.length; mi++) {
          const m = metas[mi];
          if (!visSet.has(m.id)) continue;
          const okKind = !rule.outlineKind || rule.outlineKind === 'any' || m.kind === rule.outlineKind;
          if (!okKind) continue;

          recordRaw(rule.id, 'metatile_outline');
          const owner = claimedOutlines.get(m.id);
          if (owner && owner !== rule.id) {
            recordCovered(rule.id, 'metatile_outline');
            continue;
          }
          claimedOutlines.set(m.id, rule.id);
          recordNet(rule.id, 'metatile_outline');
          outlineDraws.push({
            ruleId: rule.id,
            layer: rLayer,
            ruleOrder: rOrder,
            level: lv,
            kind: m.kind,
            pts: m.shapeXY,
            bounds: m.bounds,
            center: m.center,
            fillColor: rule.fillColor,
            fillAlpha: rule.fillAlpha,
            strokeColor: rule.strokeColor,
            lineWidth: rule.lineWidth,
            dashed: rule.dashed ? [6, 4] : null,
            label: formatRuleLabel(rule.label, { kinds: [m.kind] }),
            labelColor: rule.labelColor,
            labelSize: rule.labelSize,
            alwaysShowLabel: alwaysShow
          });
        }
      }

      const needsHatLoop = ruleTargets.some(function (t) { return t !== 'metatile_outline'; });
      if (needsHatLoop) {
        const ruleSeenEdges = ruleTargets.indexOf('kite_edge') >= 0 ? new Set() : null;
        const ruleSeenVerts = (hasHexCenterTarget || ruleTargets.indexOf('kite_vertex') >= 0) ? new Set() : null;
        const ruleSeenKites = ruleTargets.indexOf('kite') >= 0 ? new Set() : null;

        for (let hi = 0; hi < hats.length; hi++) {
          const hat = hats[hi];
          if (!hatMatchesConditions(hat, rule, wormXfKeys)) continue;

          for (let ti = 0; ti < ruleTargets.length; ti++) {
            const tgt = ruleTargets[ti];
            if (tgt === 'metatile_outline') continue;

            if (tgt === 'hat') {
              recordRaw(rule.id, 'hat');
              const hatOwner = claimedHats.get(hat.xfKey);
              let covered = Boolean(hatOwner && hatOwner !== rule.id);
              if (!covered) {
                let allKitesTaken = true;
                for (let k = 0; k < 8; k++) {
                  const wk = hat.worldKites[k];
                  const kw = claimedKites.get(wk[0] + ',' + wk[1] + ',' + wk[2]);
                  if (!kw || kw === rule.id) {
                    allKitesTaken = false;
                    break;
                  }
                }
                if (allKitesTaken) covered = true;
              }
              if (covered) {
                recordCovered(rule.id, 'hat');
                continue;
              }

              claimedHats.set(hat.xfKey, rule.id);
              for (let k = 0; k < 8; k++) {
                const wk = hat.worldKites[k];
                const wkKey = wk[0] + ',' + wk[1] + ',' + wk[2];
                if (!claimedKites.has(wkKey)) claimedKites.set(wkKey, rule.id);
              }
              recordNet(rule.id, 'hat');
              const ax = axialToDisplay(hat.coreHex[0], hat.coreHex[1], originId);
              hatDraws.push({
                kindDraw: 'hat',
                ruleId: rule.id,
                layer: rLayer,
                ruleOrder: rOrder,
                hatId: hat.id,
                xfKey: hat.xfKey,
                poly: hat.poly,
                bounds: hat.bounds,
                center: hat.center,
                fillColor: rule.fillColor,
                fillAlpha: rule.fillAlpha,
                strokeColor: rule.strokeColor,
                lineWidth: rule.lineWidth,
                dashed: rule.dashed ? [6, 4] : null,
                label: suppressHatLabel ? '' : formatRuleLabel(rule.label, {
                  q: ax.q, r: ax.r, kinds: hat.kinds, hatIdx: hat.hatIdx, hatId: hat.id
                }),
                labelColor: rule.labelColor,
                labelSize: rule.labelSize,
                alwaysShowLabel: alwaysShow
              });
            } else if (tgt === 'hex_center') {
              const ca = hat.coreHex[0];
              const cb = hat.coreHex[1];
              const pk = ca + ',' + cb;
              if (ruleSeenVerts.has(pk)) continue;
              ruleSeenVerts.add(pk);

              recordRaw(rule.id, 'hex_center');
              const vo = claimedVertices.get(pk);
              if (vo && vo !== rule.id) {
                recordCovered(rule.id, 'hex_center');
                continue;
              }
              claimedVertices.set(pk, rule.id);
              recordNet(rule.id, 'hex_center');
              const ax = axialToDisplay(ca, cb, originId);
              vertexDraws.push({
                ruleId: rule.id,
                layer: rLayer,
                ruleOrder: rOrder,
                hatId: hat.id,
                pt: grid.eisToXY([ca, cb]),
                fillColor: rule.fillColor,
                fillAlpha: rule.fillAlpha,
                strokeColor: rule.strokeColor,
                lineWidth: rule.lineWidth,
                radius: rule.pointRadius || 7,
                label: formatRuleLabel(rule.label, {
                  q: ax.q, r: ax.r, kinds: hat.kinds, hatIdx: hat.hatIdx, hatId: hat.id
                }),
                labelColor: rule.labelColor,
                labelSize: rule.labelSize,
                alwaysShowLabel: alwaysShow
              });
            } else if (tgt === 'kite') {
              const nt = rule.neighborTarget || 'self';
              let targetKites = [];
              if (nt === 'hex_adj_1' || nt === 'hex_adj_2') {
                const missing = hat.missingCoreHex || findMissingCoreHexSectors(hat);
                const wk = nt === 'hex_adj_1' ? missing.adj1 : missing.adj2;
                if (wk) {
                  const wkKey = wk[0] + ',' + wk[1] + ',' + wk[2];
                  const owner = kiteToHat.get(wkKey);
                  if (owner) targetKites.push({ wk: wk, wkKey: wkKey, ownerHat: owner, kiteIdx: -1 });
                }
              } else if (nt === 'boundary_neighbors') {
                const extList = hat.boundaryExternals || findBoundaryExternalKites(hat);
                for (let ei = 0; ei < extList.length; ei++) {
                  const wk = extList[ei];
                  const wkKey = wk[0] + ',' + wk[1] + ',' + wk[2];
                  const owner = kiteToHat.get(wkKey);
                  if (owner) targetKites.push({ wk: wk, wkKey: wkKey, ownerHat: owner, kiteIdx: -1 });
                }
              } else {
                for (let k = 0; k < 8; k++) {
                  if (!kiteMatchesRole(k, rule)) continue;
                  const wk = hat.worldKites[k];
                  targetKites.push({
                    wk: wk,
                    wkKey: wk[0] + ',' + wk[1] + ',' + wk[2],
                    ownerHat: hat,
                    kiteIdx: k
                  });
                }
              }

              for (let ti2 = 0; ti2 < targetKites.length; ti2++) {
                const item = targetKites[ti2];
                if (ruleSeenKites.has(item.wkKey)) continue;
                ruleSeenKites.add(item.wkKey);

                recordRaw(rule.id, 'kite');
                const ko = claimedKites.get(item.wkKey);
                if (ko && ko !== rule.id) {
                  recordCovered(rule.id, 'kite');
                  continue;
                }
                claimedKites.set(item.wkKey, rule.id);
                recordNet(rule.id, 'kite');
                const verts = grid.kiteVerticesXY(item.wk[0], item.wk[1], item.wk[2]);
                const ax = axialToDisplay(item.wk[0], item.wk[1], originId);
                kiteDraws.push({
                  kindDraw: 'kite',
                  ruleId: rule.id,
                  layer: rLayer,
                  ruleOrder: rOrder,
                  wkKey: item.wkKey,
                  wk: item.wk,
                  ownerHatId: item.ownerHat.id,
                  poly: verts,
                  bounds: computePolyBounds(verts),
                  center: polyCenterXY(verts),
                  fillColor: rule.fillColor,
                  fillAlpha: rule.fillAlpha,
                  strokeColor: rule.strokeColor,
                  lineWidth: rule.lineWidth,
                  dashed: rule.dashed ? [5, 3] : null,
                  label: formatRuleLabel(rule.label, {
                    q: ax.q,
                    r: ax.r,
                    kinds: hat.kinds,
                    hatIdx: hat.hatIdx,
                    kiteIdx: item.kiteIdx >= 0 ? item.kiteIdx : undefined,
                    sector: item.wk[2],
                    hatId: item.ownerHat.id
                  }),
                  labelColor: rule.labelColor,
                  labelSize: rule.labelSize,
                  alwaysShowLabel: alwaysShow
                });
              }
            } else if (tgt === 'kite_vertex') {
              const vt = rule.vertexType || 'any';
              for (let k = 0; k < 8; k++) {
                if (!kiteMatchesRole(k, rule)) continue;
                const wk = hat.worldKites[k];
                const eisPts = grid.kiteVerticesEis(wk[0], wk[1], wk[2]);
                for (let vi = 0; vi < 4; vi++) {
                  const kindV = vi === 0 ? 'hex_center' : (vi === 2 ? 'hex_corner' : 'hex_midpoint');
                  if (vt !== 'any' && vt !== kindV) continue;
                  const pEis = eisPts[vi];
                  const pk = pEis[0] + ',' + pEis[1];
                  if (ruleSeenVerts.has(pk)) continue;
                  ruleSeenVerts.add(pk);

                  recordRaw(rule.id, 'kite_vertex');
                  const vo = claimedVertices.get(pk);
                  if (vo && vo !== rule.id) {
                    recordCovered(rule.id, 'kite_vertex');
                    continue;
                  }
                  claimedVertices.set(pk, rule.id);
                  recordNet(rule.id, 'kite_vertex');
                  const ax = axialToDisplay(wk[0], wk[1], originId);
                  vertexDraws.push({
                    ruleId: rule.id,
                    layer: rLayer,
                    ruleOrder: rOrder,
                    hatId: hat.id,
                    pt: grid.eisToXY(pEis),
                    fillColor: rule.fillColor,
                    fillAlpha: rule.fillAlpha,
                    strokeColor: rule.strokeColor,
                    lineWidth: rule.lineWidth,
                    radius: rule.pointRadius || 5,
                    label: formatRuleLabel(rule.label, {
                      q: ax.q, r: ax.r, kinds: hat.kinds, hatIdx: hat.hatIdx, kiteIdx: k, sector: wk[2], hatId: hat.id
                    }),
                    labelColor: rule.labelColor,
                    labelSize: rule.labelSize,
                    alwaysShowLabel: alwaysShow
                  });
                }
              }
            } else if (tgt === 'kite_edge') {
              const et = rule.edgeType || 'any';
              const checkL1 = et === 'metatile_border_L1' ? hier.metatilesByLevel[1] : null;
              const checkL2 = et === 'metatile_border_L2' ? hier.metatilesByLevel[2] : null;

              for (let k = 0; k < 8; k++) {
                if (!kiteMatchesRole(k, rule)) continue;
                const wk = hat.worldKites[k];
                const eisPts = grid.kiteVerticesEis(wk[0], wk[1], wk[2]);
                for (let e = 0; e < 4; e++) {
                  const aEis = eisPts[e];
                  const bEis = eisPts[(e + 1) % 4];
                  const kA = aEis[0] + ',' + aEis[1];
                  const kB = bEis[0] + ',' + bEis[1];
                  const ek = kA < kB ? (kA + '|' + kB) : (kB + '|' + kA);
                  if (ruleSeenEdges.has(ek)) continue;

                  const isShort = e === 1 || e === 2;
                  const isRadial = e === 0 || e === 3;
                  const nb = grid.kiteNeighbor(wk[0], wk[1], wk[2], e);
                  const nbOwner = kiteToHat.get(nb[0] + ',' + nb[1] + ',' + nb[2]);
                  const isBoundary = !nbOwner || nbOwner.xfKey !== hat.xfKey;

                  if (et === 'short_edge' && !isShort) continue;
                  if (et === 'long_edge' && isShort) continue;
                  if (et === 'hex_radial' && !isRadial) continue;
                  if (et === 'hat_boundary' && !isBoundary) continue;
                  if (et === 'hat_internal' && isBoundary) continue;

                  const aXY = grid.eisToXY(aEis);
                  const bXY = grid.eisToXY(bEis);
                  if (checkL1 && !edgeMatchesOutlineBorder(aXY, bXY, checkL1)) continue;
                  if (checkL2 && !edgeMatchesOutlineBorder(aXY, bXY, checkL2)) continue;

                  ruleSeenEdges.add(ek);
                  recordRaw(rule.id, 'kite_edge');
                  const eo = claimedEdges.get(ek);
                  if (eo && eo !== rule.id) {
                    recordCovered(rule.id, 'kite_edge');
                    continue;
                  }
                  claimedEdges.set(ek, rule.id);
                  recordNet(rule.id, 'kite_edge');
                  const ax = axialToDisplay(wk[0], wk[1], originId);
                  edgeDraws.push({
                    ruleId: rule.id,
                    layer: rLayer,
                    ruleOrder: rOrder,
                    aXY: aXY,
                    bXY: bXY,
                    strokeColor: rule.strokeColor,
                    lineWidth: rule.lineWidth,
                    dashed: rule.dashed ? [5, 3] : null,
                    label: formatRuleLabel(rule.label, {
                      q: ax.q, r: ax.r, kinds: hat.kinds, hatIdx: hat.hatIdx, kiteIdx: k, sector: wk[2], hatId: hat.id
                    }),
                    labelColor: rule.labelColor,
                    labelSize: rule.labelSize,
                    alwaysShowLabel: alwaysShow
                  });
                }
              }
            }
          }
        }
      }

      let primaryTgt = ruleTargets[0];
      for (let pi = 0; pi < TARGET_PRIORITY.length; pi++) {
        if (ruleTargets.indexOf(TARGET_PRIORITY[pi]) >= 0) {
          primaryTgt = TARGET_PRIORITY[pi];
          break;
        }
      }
      matchCounts[rule.id] = targetMatchCounts[rule.id][primaryTgt] || 0;
      rawMatchCounts[rule.id] = targetRawCounts[rule.id][primaryTgt] || 0;
      coveredCounts[rule.id] = targetCoveredCounts[rule.id][primaryTgt] || 0;
    }

    hatDraws.sort(sortDrawsBottomUp);
    kiteDraws.sort(sortDrawsBottomUp);
    outlineDraws.sort(sortDrawsBottomUp);
    edgeDraws.sort(sortDrawsBottomUp);
    vertexDraws.sort(sortDrawsBottomUp);
    const areaDraws = hatDraws.concat(kiteDraws).sort(sortDrawsBottomUp);

    return {
      hatDraws: hatDraws,
      kiteDraws: kiteDraws,
      areaDraws: areaDraws,
      outlineDraws: outlineDraws,
      edgeDraws: edgeDraws,
      vertexDraws: vertexDraws,
      matchCounts: matchCounts,
      rawMatchCounts: rawMatchCounts,
      coveredCounts: coveredCounts,
      targetMatchCounts: targetMatchCounts,
      targetRawCounts: targetRawCounts,
      targetCoveredCounts: targetCoveredCounts
    };
  }

  // =========================================================================
  // 4. Escáner de Gusanos Rápido (Global O(N) + Locales en radio acotado)
  // =========================================================================

  function evaluateRotationCandidate(hats, baseKiteSet, setBase, rotXf, rotXf2) {
    const rot1List = [];
    const setR1 = new Set();
    for (let i = 0; i < hats.length; i++) {
      const rx = grid.composeTransform(rotXf, hats[i].xf);
      const rKey = grid.xfKey(rx);
      rot1List.push({ xf: rx, xfKey: rKey });
      setR1.add(rKey);
    }

    let sameCount = 0;
    for (let i = 0; i < hats.length; i++) {
      if (setR1.has(hats[i].xfKey)) sameCount++;
    }

    const r1Inside = [];
    const kitesR1 = new Set();
    for (let i = 0; i < rot1List.length; i++) {
      const item = rot1List[i];
      for (let k = 0; k < 8; k++) {
        const wk = grid.transformKite(item.xf, htpf.HAT_KITES[k]);
        kitesR1.add(wk[0] + ',' + wk[1] + ',' + wk[2]);
      }
      if (!setBase.has(item.xfKey)) {
        const insideBase = htpf.HAT_KITES.every(function (k) {
          const wk = grid.transformKite(item.xf, k);
          return baseKiteSet.has(wk[0] + ',' + wk[1] + ',' + wk[2]);
        });
        if (insideBase) r1Inside.push(item.xfKey);
      }
    }

    const diffA = new Set();
    for (let i = 0; i < hats.length; i++) {
      const h = hats[i];
      if (setR1.has(h.xfKey)) continue;
      const inR1Footprint = htpf.HAT_KITES.every(function (k) {
        return kitesR1.has(grid.transformKite(h.xf, k).join(','));
      });
      if (inR1Footprint) diffA.add(h.xfKey);
    }

    let diffCSize = 0;
    if (rotXf2) {
      for (let i = 0; i < hats.length; i++) {
        const rx2 = grid.composeTransform(rotXf2, hats[i].xf);
        const k2 = grid.xfKey(rx2);
        if (!setBase.has(k2)) {
          const inBase = htpf.HAT_KITES.every(function (k) {
            return baseKiteSet.has(grid.transformKite(rx2, k).join(','));
          });
          if (inBase) diffCSize++;
        }
      }
    }

    return {
      sameCount: sameCount,
      wormCountA: diffA.size,
      wormCountB: r1Inside.length,
      wormCountC: diffCSize
    };
  }

  function filterRadiusHats(hats, cx, cy, maxR) {
    const out = [];
    const r2 = maxR * maxR;
    for (let i = 0; i < hats.length; i++) {
      const dx = hats[i].center.x - cx;
      const dy = hats[i].center.y - cy;
      if (dx * dx + dy * dy <= r2) out.push(hats[i]);
    }
    return out;
  }

  function buildSetsForHats(list) {
    const kiteSet = new Set();
    const xfSet = new Set();
    for (let i = 0; i < list.length; i++) {
      xfSet.add(list[i].xfKey);
      if (list[i].worldKites) {
        for (let k = 0; k < 8; k++) {
          const wk = list[i].worldKites[k];
          kiteSet.add(wk[0] + ',' + wk[1] + ',' + wk[2]);
        }
      } else {
        for (let k = 0; k < 8; k++) {
          kiteSet.add(grid.transformKite(list[i].xf, htpf.HAT_KITES[k]).join(','));
        }
      }
    }
    return { kiteSet: kiteSet, xfSet: xfSet };
  }

  function computeGlobalWormOnly(hats) {
    const sets = buildSetsForHats(hats);
    const globalR120 = { rot: 2, refl: 0, tx: 4, ty: -2 };
    const globalR240 = grid.composeTransform(globalR120, globalR120);
    const gEval = evaluateRotationCandidate(hats, sets.kiteSet, sets.xfSet, globalR120, globalR240);
    return {
      id: 'global_tht_120',
      title: 'Gusano Global 3× (T → H → T)',
      kindLabel: 'Simetría ternaria 120°',
      centerXY: { x: 2, y: 0 },
      rot1: globalR120,
      rot2: globalR240,
      hasVariantC: true,
      sameCount: gEval.sameCount,
      wormCountA: gEval.wormCountA,
      wormCountB: gEval.wormCountB,
      wormCountC: gEval.wormCountC
    };
  }

  /**
   * Busca el gusano global 3× (T→H→T) y los mejores gusanos locales 2× (P→P) y 3× (H).
   * Para parches grandes, acota cada candidato local a una ventana de radio 28.
   * @param {Array} hats
   * @param {boolean} [includeLocal=true]
   */
  function scanPatchWorms(hats, includeLocal) {
    const worms = [computeGlobalWormOnly(hats)];
    if (includeLocal === false) return worms;

    const invP0 = grid.invertTransform(htpf.BASE_HATS.P[0].xf);
    const p0Node = htpf.getDisjointLevel(0).P;
    const pCandidates = [];
    for (let i = 0; i < hats.length && pCandidates.length < 36; i++) {
      const h = hats[i];
      if (!h.kinds || h.kinds[0] !== 'P' || h.hatIdx !== 0) continue;
      const p0Xf = grid.composeTransform(h.xf, invP0);
      const ctr = htpf.transPt(grid.xfToAffine(p0Xf), p0Node.center);
      try {
        const r180 = grid.affineToExactXf([-1, 0, 2 * ctr.x, 0, -1, 2 * ctr.y]);
        const sub = hats.length > 350 ? filterRadiusHats(hats, ctr.x, ctr.y, 28) : hats;
        const subSets = buildSetsForHats(sub);
        const ev = evaluateRotationCandidate(sub, subSets.kiteSet, subSets.xfSet, r180, null);
        if (ev.sameCount >= 20 && ev.wormCountB >= 4) {
          pCandidates.push({
            id: 'local_pp_hat_' + h.id,
            title: 'Gusano Local 2× en P₀ (Hat #' + h.id + ')',
            kindLabel: 'Simetría binaria 180°',
            centerXY: ctr,
            rot1: r180,
            rot2: null,
            hasVariantC: false,
            sameCount: ev.sameCount,
            wormCountA: ev.wormCountA,
            wormCountB: ev.wormCountB,
            wormCountC: 0
          });
        }
      } catch (_) {}
    }
    pCandidates.sort(function (a, b) { return b.sameCount - a.sameCount; });
    for (let i = 0; i < Math.min(5, pCandidates.length); i++) {
      worms.push(pCandidates[i]);
    }

    const invH0 = grid.invertTransform(htpf.BASE_HATS.H[0].xf);
    const h0Node = htpf.getDisjointLevel(0).H;
    const hCandidates = [];
    const ang120 = (2 * Math.PI) / 3;
    const c120 = Math.cos(ang120);
    const s120 = Math.sin(ang120);
    for (let i = 0; i < hats.length && hCandidates.length < 24; i++) {
      const h = hats[i];
      if (!h.kinds || h.kinds[0] !== 'H' || h.hatIdx !== 0) continue;
      const h0Xf = grid.composeTransform(h.xf, invH0);
      const ctr = htpf.transPt(grid.xfToAffine(h0Xf), h0Node.center);
      if (Math.hypot(ctr.x - 2, ctr.y) < 1.2) continue;
      try {
        const r120 = grid.affineToExactXf([
          c120, -s120, ctr.x - (c120 * ctr.x - s120 * ctr.y),
          s120, c120, ctr.y - (s120 * ctr.x + c120 * ctr.y)
        ]);
        const r240 = grid.composeTransform(r120, r120);
        const sub = hats.length > 350 ? filterRadiusHats(hats, ctr.x, ctr.y, 28) : hats;
        const subSets = buildSetsForHats(sub);
        const ev = evaluateRotationCandidate(sub, subSets.kiteSet, subSets.xfSet, r120, r240);
        if (ev.sameCount >= 20 && ev.wormCountB >= 4) {
          hCandidates.push({
            id: 'local_h_hat_' + h.id,
            title: 'Gusano Local 3× en H₀ (Hat #' + h.id + ')',
            kindLabel: 'Rotación local 120°',
            centerXY: ctr,
            rot1: r120,
            rot2: r240,
            hasVariantC: true,
            sameCount: ev.sameCount,
            wormCountA: ev.wormCountA,
            wormCountB: ev.wormCountB,
            wormCountC: ev.wormCountC
          });
        }
      } catch (_) {}
    }
    hCandidates.sort(function (a, b) { return b.sameCount - a.sameCount; });
    for (let i = 0; i < Math.min(3, hCandidates.length); i++) {
      worms.push(hCandidates[i]);
    }

    return worms;
  }

  function makeEnrichedHat(src, hier, kiteToHat) {
    const xfKey = grid.xfKey(src.xf);
    const hierInfo = hier.byHatXfKey.get(xfKey);
    const fallbackKinds = (src.primaryCoord && src.primaryCoord.kinds) || [src.baseKind || 'H'];
    const worldKites = new Array(8);
    for (let k = 0; k < 8; k++) {
      worldKites[k] = grid.transformKite(src.xf, htpf.HAT_KITES[k]);
    }
    const poly = src.poly || htpf.getHatPolygonXY(src.xf);
    const h = {
      id: src.id,
      xf: src.xf,
      xfKey: xfKey,
      affine: grid.xfToAffine(src.xf),
      poly: poly,
      bounds: computePolyBounds(poly),
      center: src.center || polyCenterXY(poly),
      isReflected: src.xf.refl === 1,
      baseKind: src.baseKind || fallbackKinds[0],
      hatIdx: hierInfo ? hierInfo.hatIdx : (src.hatIdx != null ? src.hatIdx : 0),
      kinds: hierInfo ? hierInfo.kinds : (src.inheritedKinds || fallbackKinds),
      metaIds: hierInfo ? hierInfo.metaIds : [],
      inT4: Boolean(hierInfo),
      worldKites: worldKites,
      coreHex: [worldKites[0][0], worldKites[0][1]],
      primaryCoord: src.primaryCoord
    };
    h.missingCoreHex = findMissingCoreHexSectors(h);
    if (kiteToHat) {
      for (let k = 0; k < 8; k++) {
        const wk = worldKites[k];
        const wKey = wk[0] + ',' + wk[1] + ',' + wk[2];
        if (kiteToHat.has(wKey)) {
          throw new Error('Colisión geométrica de cometa en estudio: ' + wKey);
        }
        kiteToHat.set(wKey, h);
      }
    }
    return h;
  }

  function enrichHatList(rawHats, hier) {
    const kiteToHat = new Map();
    const byXf = new Map();
    const list = new Array(rawHats.length);

    for (let i = 0; i < rawHats.length; i++) {
      const h = makeEnrichedHat(rawHats[i], hier, kiteToHat);
      list[i] = h;
      byXf.set(h.xfKey, h);
    }

    return { hats: list, kiteToHat: kiteToHat, hatsByXfKey: byXf };
  }

  /**
   * Construye el parche exacto para la variante ('A' | 'B' | 'C') de un gusano detectado.
   * Garantiza 0 colisiones porque B y C son rotaciones rígidas exactas en D6×Z² de baseHats.
   */
  function buildWormVariantPatch(baseHats, worm, variantKey, hierArg, cachedBaseKiteToHat) {
    const hier = hierArg || buildAnchoredT4Hierarchy();
    const vKey = variantKey || 'A';

    if (!worm) {
      const baseRes = cachedBaseKiteToHat
        ? { hats: baseHats, kiteToHat: cachedBaseKiteToHat }
        : enrichHatList(baseHats, hier);
      return {
        variant: 'A',
        hats: baseRes.hats,
        kiteToHat: baseRes.kiteToHat,
        wormXfKeys: new Set(),
        ghostPolys: [],
        sameCount: baseHats.length,
        changedCount: 0
      };
    }

    const baseKeySet = new Set(baseHats.map(function (h) { return h.xfKey; }));
    const baseKiteSet = cachedBaseKiteToHat
      ? new Set(cachedBaseKiteToHat.keys())
      : buildSetsForHats(baseHats).kiteSet;

    if (vKey === 'A') {
      const r1Set = new Set();
      const r1KiteSet = new Set();
      for (let i = 0; i < baseHats.length; i++) {
        const rx = grid.composeTransform(worm.rot1, baseHats[i].xf);
        r1Set.add(grid.xfKey(rx));
        for (let k = 0; k < 8; k++) {
          r1KiteSet.add(grid.transformKite(rx, htpf.HAT_KITES[k]).join(','));
        }
      }

      const wormKeys = new Set();
      for (let i = 0; i < baseHats.length; i++) {
        const h = baseHats[i];
        if (!r1Set.has(h.xfKey)) {
          const inR1 = htpf.HAT_KITES.every(function (k) {
            return r1KiteSet.has(grid.transformKite(h.xf, k).join(','));
          });
          if (inR1) wormKeys.add(h.xfKey);
        }
      }

      const ghostPolys = [];
      for (let i = 0; i < baseHats.length; i++) {
        const rx = grid.composeTransform(worm.rot1, baseHats[i].xf);
        const rk = grid.xfKey(rx);
        if (!baseKeySet.has(rk)) {
          const insideBase = htpf.HAT_KITES.every(function (k) {
            return baseKiteSet.has(grid.transformKite(rx, k).join(','));
          });
          if (insideBase) ghostPolys.push(htpf.getHatPolygonXY(rx));
        }
      }

      const baseRes = cachedBaseKiteToHat
        ? { hats: baseHats, kiteToHat: cachedBaseKiteToHat }
        : enrichHatList(baseHats, hier);
      return {
        variant: 'A',
        hats: baseRes.hats,
        kiteToHat: baseRes.kiteToHat,
        wormXfKeys: wormKeys,
        ghostPolys: ghostPolys,
        sameCount: worm.sameCount,
        changedCount: wormKeys.size
      };
    }

    const activeRot = (vKey === 'C' && worm.rot2) ? worm.rot2 : worm.rot1;
    const rotatedRaw = baseHats.map(function (h) {
      const newXf = grid.composeTransform(activeRot, h.xf);
      const newPoly = htpf.getHatPolygonXY(newXf);
      return {
        id: h.id,
        xf: newXf,
        poly: newPoly,
        center: polyCenterXY(newPoly),
        baseKind: h.baseKind,
        hatIdx: h.hatIdx,
        inheritedKinds: h.kinds,
        primaryCoord: h.primaryCoord
      };
    });

    if (typeof hier.ensureBoundsCovered === 'function') {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let i = 0; i < rotatedRaw.length; i++) {
        const c = rotatedRaw[i].center;
        if (c.x < minX) minX = c.x;
        if (c.x > maxX) maxX = c.x;
        if (c.y < minY) minY = c.y;
        if (c.y > maxY) maxY = c.y;
      }
      hier.ensureBoundsCovered({ minX: minX, maxX: maxX, minY: minY, maxY: maxY });
    }

    const enrRot = enrichHatList(rotatedRaw, hier);
    const wormKeys = new Set();
    let sameCount = 0;
    for (let i = 0; i < enrRot.hats.length; i++) {
      const rh = enrRot.hats[i];
      if (baseKeySet.has(rh.xfKey)) {
        sameCount++;
      } else {
        const insideBase = htpf.HAT_KITES.every(function (k) {
          return baseKiteSet.has(grid.transformKite(rh.xf, k).join(','));
        });
        if (insideBase) wormKeys.add(rh.xfKey);
      }
    }

    const ghostPolys = [];
    const rotSet = new Set(enrRot.hats.map(function (h) { return h.xfKey; }));
    const rotKiteSet = new Set(enrRot.kiteToHat.keys());
    for (let i = 0; i < baseHats.length; i++) {
      const h = baseHats[i];
      if (!rotSet.has(h.xfKey)) {
        const insideRot = htpf.HAT_KITES.every(function (k) {
          return rotKiteSet.has(grid.transformKite(h.xf, k).join(','));
        });
        if (insideRot) ghostPolys.push(h.poly);
      }
    }

    return {
      variant: vKey,
      hats: enrRot.hats,
      kiteToHat: enrRot.kiteToHat,
      wormXfKeys: wormKeys,
      ghostPolys: ghostPolys,
      sameCount: sameCount,
      changedCount: wormKeys.size
    };
  }

  // =========================================================================
  // 5. Controlador de Sesión Rápido del Estudio (createMapStudioSession)
  // =========================================================================

  /**
   * Crea una sesión completa optimizada para el Estudio de Mapa de Juego.
   * @param {object} [opts]
   */
  function createMapStudioSession(opts) {
    const o = Object.assign({
      seed: 42,
      initialHatsCount: 201,
      originId: 'core4'
    }, opts || {});

    const hierH5 = createAnchoredH5Hierarchy();
    let curSeed = o.seed | 0;
    let originId = findOriginOption(o.originId).id;
    let walker = null;

    let frontierHatIds = new Set();
    let enrichedHats = [];
    let enrichedKiteToHat = new Map();
    let enrichedHatsByXf = new Map();
    let enrichedCount = 0;

    let biomeRules = createDefaultBiomeRules();
    let metatileGridRules = createDefaultMetatileGridRules();
    let worms = [];
    let localWormsStale = false;
    let selectedWormId = null;
    let wormVariant = 'A';
    let lastTravelTarget = null;
    let dataVersion = 1;
    let cachedBundle = null;
    let cachedBundleVer = -1;

    function bumpDataVersion() {
      dataVersion++;
    }

    function refreshHierarchyLabelsFromCache() {
      for (let i = 0; i < enrichedHats.length; i++) {
        const h = enrichedHats[i];
        const info = hierH5.byHatXfKey.get(h.xfKey);
        if (info) {
          h.kinds = info.kinds;
          h.metaIds = info.metaIds;
          h.hatIdx = info.hatIdx;
          h.inT4 = true;
        }
      }
    }

    function enrichIncremental() {
      if (!walker) return 0;
      const total = walker.hats.length;
      if (enrichedCount >= total) return 0;

      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let i = enrichedCount; i < total; i++) {
        const c = walker.hats[i].center;
        if (c.x < minX) minX = c.x;
        if (c.x > maxX) maxX = c.x;
        if (c.y < minY) minY = c.y;
        if (c.y > maxY) maxY = c.y;
      }
      if (Number.isFinite(minX)) {
        hierH5.ensureBoundsCovered({ minX: minX, maxX: maxX, minY: minY, maxY: maxY });
      }

      for (let i = enrichedCount; i < total; i++) {
        const eh = makeEnrichedHat(walker.hats[i], hierH5, enrichedKiteToHat);
        enrichedHats.push(eh);
        enrichedHatsByXf.set(eh.xfKey, eh);
      }
      enrichedCount = total;
      return total;
    }

    function refreshWormsAfterGrowth(forceFullLocal) {
      if (forceFullLocal || enrichedHats.length <= 360) {
        worms = scanPatchWorms(enrichedHats, true);
        localWormsStale = false;
      } else {
        const gw = computeGlobalWormOnly(enrichedHats);
        if (worms.length === 0) worms = [gw];
        else worms[0] = gw;
        localWormsStale = true;
      }
      const exists = worms.some(function (w) { return w.id === selectedWormId; });
      if (!exists && worms.length > 0) {
        selectedWormId = worms[0].id;
        wormVariant = 'A';
      }
    }

    function init() {
      walker = algo2.createInfiniteWalker({
        seed: curSeed,
        initialChain: cloneChain(T0_TO_T4_CHAIN)
      });
      frontierHatIds = new Set([0]);
      enrichedHats = [];
      enrichedKiteToHat = new Map();
      enrichedHatsByXf = new Map();
      enrichedCount = 0;

      const lim = Math.max(1, (o.initialHatsCount | 0) - 1);
      expandBatch(lim);
      refreshWormsAfterGrowth(true);
      bumpDataVersion();
    }

    /**
     * Expande hasta `maxAdd` sombreros nuevos usando frontera activa (BFS sin re-escanear interiores).
     */
    function expandBatch(maxAdd) {
      const lim = Math.max(1, maxAdd | 0);
      let added = 0;
      while (added < lim && frontierHatIds.size > 0) {
        const wave = Array.from(frontierHatIds);
        frontierHatIds.clear();
        for (let wi = 0; wi < wave.length && added < lim; wi++) {
          const hid = wave[wi];
          const hat = walker.hats[hid];
          const edges = walker.getExposedEdgesForHat(hat);
          let remainingUnvisited = false;
          for (let ei = 0; ei < edges.length; ei++) {
            const e = edges[ei];
            if (walker.occupiedWorldKites.has(e.nbKey)) continue;
            if (added >= lim) {
              remainingUnvisited = true;
              break;
            }
            const res = walker.stepAcrossBoundary(e.hatId, e.boundaryIdx);
            if (res.isNew) {
              added++;
              frontierHatIds.add(res.hat.id);
            }
          }
          if (remainingUnvisited) frontierHatIds.add(hid);
        }
      }
      if (added > 0) {
        enrichIncremental();
        refreshWormsAfterGrowth(false);
        bumpDataVersion();
      }
      return added;
    }

    function expandStepChunk(chunkSize, targetTotal) {
      const remain = targetTotal != null ? Math.max(0, (targetTotal | 0) - walker.hats.length) : chunkSize;
      if (remain <= 0) return 0;
      return expandBatch(Math.min(chunkSize, remain));
    }

    function expandToTarget(targetTotal) {
      const remain = Math.max(0, (targetTotal | 0) - walker.hats.length);
      if (remain <= 0) return 0;
      return expandBatch(remain);
    }

    function expandMore(count) {
      return expandBatch(count);
    }

    function expandViewportVisible(worldBounds, maxAdd) {
      const lim = Math.max(1, maxAdd || 160);
      const pad = 7;
      const b = {
        minX: worldBounds.minX - pad,
        maxX: worldBounds.maxX + pad,
        minY: worldBounds.minY - pad,
        maxY: worldBounds.maxY + pad
      };
      let added = 0;
      const wave = Array.from(frontierHatIds);
      for (let i = 0; i < wave.length && added < lim; i++) {
        const hid = wave[i];
        const h = walker.hats[hid];
        if (h.center.x < b.minX || h.center.x > b.maxX || h.center.y < b.minY || h.center.y > b.maxY) {
          continue;
        }
        const edges = walker.getExposedEdgesForHat(h);
        if (edges.length === 0) {
          frontierHatIds.delete(hid);
          continue;
        }
        for (let ei = 0; ei < edges.length && added < lim; ei++) {
          const e = edges[ei];
          if (walker.occupiedWorldKites.has(e.nbKey)) continue;
          const res = walker.stepAcrossBoundary(e.hatId, e.boundaryIdx);
          if (res.isNew) {
            added++;
            frontierHatIds.add(res.hat.id);
            wave.push(res.hat.id);
          }
        }
      }
      if (added > 0) {
        enrichIncremental();
        refreshWormsAfterGrowth(false);
        bumpDataVersion();
      }
      return added;
    }

    function expandAroundAxial(qDisp, rDisp, count) {
      const eis = displayAxialToEis(qDisp, rDisp, originId);
      const xy = grid.eisToXY(eis);
      lastTravelTarget = { q: qDisp | 0, r: rDisp | 0, eis: eis, xy: xy };

      let bridgeSteps = 0;
      for (let guard = 0; guard < 240; guard++) {
        let bestEdge = null;
        let bestD = Infinity;
        frontierHatIds.forEach(function (hid) {
          const edges = walker.getExposedEdgesForHat(walker.hats[hid]);
          if (edges.length === 0) {
            frontierHatIds.delete(hid);
            return;
          }
          for (let i = 0; i < edges.length; i++) {
            const d = Math.hypot(edges[i].midXY.x - xy.x, edges[i].midXY.y - xy.y);
            if (d < bestD) {
              bestD = d;
              bestEdge = edges[i];
            }
          }
        });
        if (!bestEdge || bestD <= 4.0) break;
        const stepRes = walker.stepAcrossBoundary(bestEdge.hatId, bestEdge.boundaryIdx);
        frontierHatIds.add(stepRes.hat.id);
        bridgeSteps++;
      }

      const aroundAdded = walker.fillViewport({
        minX: xy.x - 16,
        maxX: xy.x + 16,
        minY: xy.y - 14,
        maxY: xy.y + 14
      }, Math.max(25, count || 110));

      // Añadir todos los nuevos hats tras el desplazamiento a la frontera activa
      for (let hid = enrichedCount; hid < walker.hats.length; hid++) {
        frontierHatIds.add(hid);
      }
      enrichIncremental();
      refreshWormsAfterGrowth(false);
      bumpDataVersion();
      return { targetXY: xy, eis: eis, added: aroundAdded + bridgeSteps };
    }

    function stepAtWorldPoint(worldPt) {
      if (!worldPt) return null;
      let best = null;
      let bestD = 1.25;
      frontierHatIds.forEach(function (hid) {
        const edges = walker.getExposedEdgesForHat(walker.hats[hid]);
        for (let i = 0; i < edges.length; i++) {
          const d = Math.hypot(edges[i].midXY.x - worldPt.x, edges[i].midXY.y - worldPt.y);
          if (d < bestD) {
            bestD = d;
            best = edges[i];
          }
        }
      });
      if (!best) return null;
      const res = walker.stepAcrossBoundary(best.hatId, best.boundaryIdx);
      frontierHatIds.add(res.hat.id);
      enrichIncremental();
      refreshWormsAfterGrowth(false);
      bumpDataVersion();
      return res;
    }

    function getActiveWorm() {
      for (let i = 0; i < worms.length; i++) {
        if (worms[i].id === selectedWormId) return worms[i];
      }
      return worms[0] || null;
    }

    function getActivePatch() {
      const w = getActiveWorm();
      return buildWormVariantPatch(enrichedHats, w, wormVariant, hierH5, enrichedKiteToHat);
    }

    function inspectWorldPoint(worldPt) {
      if (!worldPt) return null;
      const bundle = getRenderBundle();
      const hats = bundle.hats;
      for (let i = 0; i < hats.length; i++) {
        const h = hats[i];
        if (worldPt.x < h.bounds.minX || worldPt.x > h.bounds.maxX ||
            worldPt.y < h.bounds.minY || worldPt.y > h.bounds.maxY) {
          continue;
        }
        if (htpf.pointInPoly(worldPt, h.poly)) {
          let hitKite = null;
          let hitKiteIdx = -1;
          for (let k = 0; k < 8; k++) {
            const wk = h.worldKites[k];
            const kVerts = grid.kiteVerticesXY(wk[0], wk[1], wk[2]);
            if (htpf.pointInPoly(worldPt, kVerts)) {
              hitKite = wk;
              hitKiteIdx = k;
              break;
            }
          }
          const refWk = hitKite || h.worldKites[0];
          const ax = axialToDisplay(refWk[0], refWk[1], originId);
          return {
            hat: h,
            kiteIdx: hitKiteIdx,
            worldKite: refWk,
            displayAxial: ax,
            inWorm: bundle.wormXfKeys.has(h.xfKey)
          };
        }
      }
      return null;
    }

    function getBaseBounds() {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (let i = 0; i < enrichedHats.length; i++) {
        const hb = enrichedHats[i].bounds;
        if (hb.minX < minX) minX = hb.minX;
        if (hb.minY < minY) minY = hb.minY;
        if (hb.maxX > maxX) maxX = hb.maxX;
        if (hb.maxY > maxY) maxY = hb.maxY;
      }
      return Number.isFinite(minX)
        ? { minX: minX, minY: minY, maxX: maxX, maxY: maxY }
        : { minX: -14, maxX: 16, minY: -14, maxY: 14 };
    }

    function getAllRules() {
      return biomeRules.concat(metatileGridRules);
    }

    function getRenderBundle() {
      if (cachedBundle && cachedBundleVer === dataVersion) {
        return cachedBundle;
      }

      const allRules = getAllRules();
      const patch = getActivePatch();
      const worm = getActiveWorm();
      const evalResult = evaluateRules({
        hats: patch.hats,
        kiteToHat: patch.kiteToHat,
        originId: originId,
        wormXfKeys: patch.wormXfKeys,
        hier: hierH5
      }, allRules);

      const hexMap = new Map();
      for (let i = 0; i < patch.hats.length; i++) {
        const h = patch.hats[i];
        for (let k = 0; k < 8; k++) {
          const wk = h.worldKites[k];
          const hk = wk[0] + ',' + wk[1];
          if (!hexMap.has(hk)) {
            const ax = axialToDisplay(wk[0], wk[1], originId);
            hexMap.set(hk, {
              ca: wk[0],
              cb: wk[1],
              q: ax.q,
              r: ax.r,
              centerXY: grid.eisToXY([wk[0], wk[1]]),
              vertsXY: grid.hexVerticesEis(wk[0], wk[1]).map(grid.eisToXY)
            });
          }
        }
      }

      let exposedEdges = [];
      if (wormVariant === 'A' && frontierHatIds.size <= 700) {
        frontierHatIds.forEach(function (hid) {
          const edges = walker.getExposedEdgesForHat(walker.hats[hid]);
          for (let ei = 0; ei < edges.length; ei++) exposedEdges.push(edges[ei]);
        });
      }

      cachedBundle = {
        dataVersion: dataVersion,
        seed: curSeed,
        originId: originId,
        originInfo: findOriginOption(originId),
        rootChainStr: walker.getStats().sharedRootChain,
        sharedRootHeight: walker.sharedRoot.length,
        hats: patch.hats,
        hexes: Array.from(hexMap.values()),
        exposedEdges: exposedEdges,
        activeWorm: worm,
        wormVariant: patch.variant,
        wormXfKeys: patch.wormXfKeys,
        ghostPolys: patch.ghostPolys,
        rules: allRules,
        biomeRules: biomeRules,
        metatileGridRules: metatileGridRules,
        evalResult: evalResult,
        lastTravelTarget: lastTravelTarget,
        bounds: getBaseBounds()
      };
      cachedBundleVer = dataVersion;
      return cachedBundle;
    }

    function syncRulePatchTargets(baseObj, patchObj) {
      const next = Object.assign({}, baseObj, patchObj);
      if (patchObj && 'targets' in patchObj) {
        next.targets = getRuleTargets(patchObj);
        next.target = next.targets[0];
      } else if (patchObj && 'target' in patchObj) {
        next.targets = getRuleTargets({ target: patchObj.target });
        next.target = next.targets[0];
      }
      if (patchObj && 'alwaysShowLabel' in patchObj) {
        next.alwaysShowLabel = Boolean(patchObj.alwaysShowLabel);
      }
      return next;
    }

    function updateRuleById(ruleId, patchObj) {
      for (let i = 0; i < biomeRules.length; i++) {
        if (biomeRules[i].id === ruleId) {
          biomeRules[i] = syncRulePatchTargets(biomeRules[i], patchObj);
          bumpDataVersion();
          return biomeRules[i];
        }
      }
      for (let i = 0; i < metatileGridRules.length; i++) {
        if (metatileGridRules[i].id === ruleId) {
          metatileGridRules[i] = syncRulePatchTargets(metatileGridRules[i], patchObj);
          bumpDataVersion();
          return metatileGridRules[i];
        }
      }
      return null;
    }

    function normalizeRuleDefaults(item, isGrid, defaultLv) {
      const copy = Object.assign({}, item);
      if (copy.layer == null) {
        copy.layer = isGrid ? ((defaultLv | 0) + 1) : 20;
      } else {
        copy.layer = Math.max(1, Math.min(99, copy.layer | 0));
      }
      if (copy.hatSlot == null) copy.hatSlot = 'any';
      copy.targets = getRuleTargets(copy);
      copy.target = copy.targets[0];
      copy.alwaysShowLabel = Boolean(copy.alwaysShowLabel);
      return copy;
    }

    function normalizeImportedRules(parsed) {
      if (parsed && !Array.isArray(parsed) && Array.isArray(parsed.biomeRules)) {
        biomeRules = cloneList(parsed.biomeRules).map(function (r) {
          return normalizeRuleDefaults(r, false, 0);
        });
        if (Array.isArray(parsed.metatileGridRules) && parsed.metatileGridRules.length > 0) {
          metatileGridRules = cloneList(parsed.metatileGridRules).map(function (r) {
            return normalizeRuleDefaults(r, true, r.outlineLevel);
          });
        }
        return true;
      }
      if (Array.isArray(parsed)) {
        const nextBiomes = [];
        const gridById = new Map();
        createDefaultMetatileGridRules().forEach(function (gr) {
          gridById.set(gr.id, gr);
        });
        for (let i = 0; i < parsed.length; i++) {
          const item = Object.assign({}, parsed[i]);
          if (item.isGridRule && gridById.has(item.id)) {
            gridById.set(item.id, normalizeRuleDefaults(item, true, item.outlineLevel));
          } else {
            nextBiomes.push(normalizeRuleDefaults(item, false, 0));
          }
        }
        biomeRules = nextBiomes;
        metatileGridRules = Array.from(gridById.values());
        return true;
      }
      throw new Error('Formato JSON inválido para reglas.');
    }

    function adjustRuleLayer(ruleId, delta) {
      for (let i = 0; i < biomeRules.length; i++) {
        if (biomeRules[i].id === ruleId) {
          const nextLv = Math.max(1, Math.min(99, normalizeRuleLayer(biomeRules[i]) + (delta | 0)));
          biomeRules[i] = Object.assign({}, biomeRules[i], { layer: nextLv });
          bumpDataVersion();
          return biomeRules[i];
        }
      }
      for (let i = 0; i < metatileGridRules.length; i++) {
        if (metatileGridRules[i].id === ruleId) {
          const nextLv = Math.max(1, Math.min(99, normalizeRuleLayer(metatileGridRules[i]) + (delta | 0)));
          metatileGridRules[i] = Object.assign({}, metatileGridRules[i], { layer: nextLv });
          bumpDataVersion();
          return metatileGridRules[i];
        }
      }
      return null;
    }

    init();

    return {
      STORAGE_KEY: STORAGE_KEY,
      getDataVersion: function () { return dataVersion; },
      getStats: function () {
        const st = walker.getStats();
        return {
          seed: curSeed,
          hatCount: st.hatCount,
          kiteCount: st.kiteCount,
          frontierCount: frontierHatIds.size,
          sharedRootHeight: st.sharedRootHeight,
          sharedRootChain: st.sharedRootChain,
          wormCount: worms.length,
          localWormsStale: localWormsStale
        };
      },
      getBiomeRules: function () { return biomeRules; },
      getMetatileGridRules: function () { return metatileGridRules; },
      getRules: getAllRules,
      setRules: function (nextRules) {
        normalizeImportedRules(nextRules);
        bumpDataVersion();
      },
      addRule: function (ruleObj) {
        const tpl = Object.assign({}, createDefaultBiomeRules()[4]);
        delete tpl.targets;
        const base = Object.assign(tpl, {
          layer: 35,
          hatSlot: 'any',
          L0: 'any', L1: 'any', L2: 'any', L3: 'any', L4: 'any'
        }, ruleObj || {}, {
          isGridRule: false,
          id: (ruleObj && ruleObj.id) || ('r_custom_' + Date.now() + '_' + Math.floor(Math.random() * 1000))
        });
        biomeRules.push(normalizeRuleDefaults(base, false, 0));
        bumpDataVersion();
        return biomeRules[biomeRules.length - 1];
      },
      updateRule: updateRuleById,
      adjustRuleLayer: adjustRuleLayer,
      updateMetatileGridRule: updateRuleById,
      deleteRule: function (ruleId) {
        biomeRules = biomeRules.filter(function (r) { return r.id !== ruleId; });
        bumpDataVersion();
      },
      moveRule: function (ruleId, dir) {
        const idx = biomeRules.findIndex(function (r) { return r.id === ruleId; });
        if (idx < 0) return false;
        const targetIdx = idx + dir;
        if (targetIdx < 0 || targetIdx >= biomeRules.length) return false;
        const tmp = biomeRules[idx];
        biomeRules[idx] = biomeRules[targetIdx];
        biomeRules[targetIdx] = tmp;
        bumpDataVersion();
        return true;
      },
      setGridLevelEnabled: function (level, enabled) {
        const lv = level | 0;
        const val = Boolean(enabled);
        for (let i = 0; i < metatileGridRules.length; i++) {
          if ((metatileGridRules[i].outlineLevel | 0) === lv) {
            metatileGridRules[i] = Object.assign({}, metatileGridRules[i], { enabled: val });
          }
        }
        bumpDataVersion();
      },
      setGridLevelLineWidth: function (level, width) {
        const lv = level | 0;
        const w = Math.max(0.5, Math.min(10, Number(width) || 1.5));
        for (let i = 0; i < metatileGridRules.length; i++) {
          if ((metatileGridRules[i].outlineLevel | 0) === lv) {
            metatileGridRules[i] = Object.assign({}, metatileGridRules[i], { lineWidth: w });
          }
        }
        bumpDataVersion();
      },
      setAllGridsEnabled: function (enabled) {
        const val = Boolean(enabled);
        for (let i = 0; i < metatileGridRules.length; i++) {
          metatileGridRules[i] = Object.assign({}, metatileGridRules[i], { enabled: val });
        }
        bumpDataVersion();
      },
      resetDefaultBiomeRules: function () {
        biomeRules = createDefaultBiomeRules();
        bumpDataVersion();
        return biomeRules;
      },
      resetDefaultMetatileGridRules: function () {
        metatileGridRules = createDefaultMetatileGridRules();
        bumpDataVersion();
        return metatileGridRules;
      },
      resetDefaultRules: function () {
        biomeRules = createDefaultBiomeRules();
        metatileGridRules = createDefaultMetatileGridRules();
        bumpDataVersion();
        return getAllRules();
      },
      exportRulesJson: function () {
        return JSON.stringify({
          version: 3,
          biomeRules: biomeRules,
          metatileGridRules: metatileGridRules
        }, null, 2);
      },
      importRulesJson: function (jsonStr) {
        const parsed = JSON.parse(jsonStr);
        normalizeImportedRules(parsed);
        bumpDataVersion();
        return getAllRules();
      },
      serializePersistedState: function (uiPrefs) {
        return {
          version: 3,
          storageKey: STORAGE_KEY,
          seed: curSeed,
          originId: originId,
          biomeRules: cloneList(biomeRules),
          metatileGridRules: cloneList(metatileGridRules),
          uiPrefs: Object.assign({}, uiPrefs || {})
        };
      },
      applyPersistedState: function (payload) {
        if (!payload || typeof payload !== 'object') return null;
        if (payload.originId) originId = findOriginOption(payload.originId).id;
        normalizeImportedRules(payload);
        if (payload.seed != null && (payload.seed | 0) !== curSeed) {
          curSeed = payload.seed | 0;
          wormVariant = 'A';
          init();
        } else {
          refreshHierarchyLabelsFromCache();
          bumpDataVersion();
        }
        return payload.uiPrefs || {};
      },
      setOriginHex: function (id) {
        originId = findOriginOption(id).id;
        bumpDataVersion();
        return originId;
      },
      getWorms: function () { return worms; },
      isLocalWormsStale: function () { return localWormsStale; },
      getActiveWorm: getActiveWorm,
      getWormVariant: function () { return wormVariant; },
      selectWorm: function (wormId, variantKey) {
        if (wormId) selectedWormId = wormId;
        if (variantKey) wormVariant = variantKey;
        bumpDataVersion();
        return { worm: getActiveWorm(), variant: wormVariant };
      },
      rescanLocalWorms: function () {
        refreshWormsAfterGrowth(true);
        bumpDataVersion();
        return worms;
      },
      rescanWorms: function () {
        refreshWormsAfterGrowth(true);
        bumpDataVersion();
        return worms;
      },
      expandBatch: expandBatch,
      expandStepChunk: expandStepChunk,
      expandToTarget: expandToTarget,
      expandMore: expandMore,
      expandViewportVisible: expandViewportVisible,
      expandAroundAxial: expandAroundAxial,
      stepAtWorldPoint: stepAtWorldPoint,
      inspectWorldPoint: inspectWorldPoint,
      getRenderBundle: getRenderBundle,
      getBounds: getBaseBounds,
      reset: function (newOpts) {
        if (newOpts && newOpts.seed != null) curSeed = newOpts.seed | 0;
        if (newOpts && newOpts.originId) originId = findOriginOption(newOpts.originId).id;
        lastTravelTarget = null;
        wormVariant = 'A';
        init();
        return getRenderBundle();
      }
    };
  }

  const api = {
    STORAGE_KEY: STORAGE_KEY,
    VALID_TARGETS: VALID_TARGETS,
    getRuleTargets: getRuleTargets,
    T0_TO_T4_CHAIN: T0_TO_T4_CHAIN,
    ORIGIN_HEX_OPTIONS: ORIGIN_HEX_OPTIONS,
    eisToAxial: eisToAxial,
    axialToDisplay: axialToDisplay,
    displayAxialToEis: displayAxialToEis,
    buildAnchoredT4Hierarchy: buildAnchoredT4Hierarchy,
    createAnchoredH5Hierarchy: createAnchoredH5Hierarchy,
    createDefaultBiomeRules: createDefaultBiomeRules,
    createDefaultMetatileGridRules: createDefaultMetatileGridRules,
    createDefaultRules: createDefaultRules,
    evaluateRules: evaluateRules,
    scanPatchWorms: scanPatchWorms,
    buildWormVariantPatch: buildWormVariantPatch,
    createMapStudioSession: createMapStudioSession
  };

  const ns = (globalScope.TathamHat = globalScope.TathamHat || {});
  ns.mapStudio = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
