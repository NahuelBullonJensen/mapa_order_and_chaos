/**
 * @fileoverview Definición geométrica de The Hat (13 lados, 8 cometas) y jerarquía HTPF sin recentrado.
 */
(function (globalScope) {
  'use strict';

  let grid = globalScope.TathamHat && globalScope.TathamHat.grid;
  if (!grid && typeof require === 'function') {
    grid = require('./hex-kite-grid.js');
  }

  const HR3 = grid.HR3;

  // Polígono canónico de 13 vértices sobre Z[omega] a escala entera 1x
  const HAT_HX = [0, -1, 0, 2, 2, 4, 5, 4, 3, 2, 0, 0, -1];
  const HAT_HY = [0, -1, -2, -2, -1, -2, -1, 0, 0, 2, 3, 2, 2];
  const HAT_VERTICES_EIS = HAT_HX.map(function (a, i) {
    return [a, HAT_HY[i]];
  });
  const HAT_VERTICES_XY = HAT_VERTICES_EIS.map(grid.eisToXY);

  // Las 8 cometas exactas (ca, cb, sector) que forman The Hat
  const HAT_KITES = [
    [0, 0, 4],
    [0, 0, 5],
    [4, -2, 1],
    [4, -2, 2],
    [2, 2, 4],
    [2, 2, 3],
    [0, 0, 0],
    [0, 0, 1]
  ];

  // Construir los 14 segmentos externos de cometa en orden continuo sobre el perímetro de The Hat
  const HAT_BOUNDARY_SEGMENTS = (function buildBoundarySegments() {
    const segCounts = new Map();
    for (let ki = 0; ki < HAT_KITES.length; ki++) {
      const vs = grid.kiteVerticesEis(HAT_KITES[ki][0], HAT_KITES[ki][1], HAT_KITES[ki][2]);
      for (let e = 0; e < 4; e++) {
        const a = vs[e];
        const b = vs[(e + 1) % 4];
        const k1 = a[0] + ',' + a[1] + '->' + b[0] + ',' + b[1];
        const k2 = b[0] + ',' + b[1] + '->' + a[0] + ',' + a[1];
        segCounts.set(k1, (segCounts.get(k1) || 0) + 1);
        segCounts.set(k2, (segCounts.get(k2) || 0) + 1);
      }
    }
    const raw = [];
    for (let ki = 0; ki < HAT_KITES.length; ki++) {
      const vs = grid.kiteVerticesEis(HAT_KITES[ki][0], HAT_KITES[ki][1], HAT_KITES[ki][2]);
      for (let e = 0; e < 4; e++) {
        const a = vs[e];
        const b = vs[(e + 1) % 4];
        const key = a[0] + ',' + a[1] + '->' + b[0] + ',' + b[1];
        if (segCounts.get(key) === 1) {
          raw.push({
            kiteIdx: ki,
            kiteEdge: e,
            aEis: a,
            bEis: b,
            aXY: grid.eisToXY(a),
            bXY: grid.eisToXY(b),
            isShort: e === 1 || e === 2
          });
        }
      }
    }
    // Ordenar en cadena continua empezando desde raw[0]
    const ordered = [raw[0]];
    const used = new Set([0]);
    while (ordered.length < raw.length) {
      const tail = ordered[ordered.length - 1].bEis;
      for (let i = 0; i < raw.length; i++) {
        if (!used.has(i) && raw[i].aEis[0] === tail[0] && raw[i].aEis[1] === tail[1]) {
          ordered.push(raw[i]);
          used.add(i);
          break;
        }
      }
    }
    return ordered.map(function (seg, idx) {
      return Object.assign({ boundaryIdx: idx }, seg);
    });
  })();

  // Operaciones afines flotantes solo para construir las intersecciones geométricas de contornos HTPF
  const IDENT_AFF = [1, 0, 0, 0, 1, 0];
  function pt(x, y) { return { x: x, y: y }; }
  function padd(p, q) { return { x: p.x + q.x, y: p.y + q.y }; }
  function psub(p, q) { return { x: p.x - q.x, y: p.y - q.y }; }
  function affMul(A, B) {
    return [
      A[0] * B[0] + A[1] * B[3],
      A[0] * B[1] + A[1] * B[4],
      A[0] * B[2] + A[1] * B[5] + A[2],
      A[3] * B[0] + A[4] * B[3],
      A[3] * B[1] + A[4] * B[4],
      A[3] * B[2] + A[4] * B[5] + A[5]
    ];
  }
  function affInv(T) {
    const d = T[0] * T[4] - T[1] * T[3];
    return [
      T[4] / d, -T[1] / d, (T[1] * T[5] - T[2] * T[4]) / d,
      -T[3] / d, T[0] / d, (T[2] * T[3] - T[0] * T[5]) / d
    ];
  }
  function affTrans(tx, ty) { return [1, 0, tx, 0, 1, ty]; }
  function affRot(ang) {
    const c = Math.cos(ang), s = Math.sin(ang);
    return [c, -s, 0, s, c, 0];
  }
  function affRotAbout(p, ang) {
    return affMul(affTrans(p.x, p.y), affMul(affRot(ang), affTrans(-p.x, -p.y)));
  }
  function transPt(M, P) {
    return { x: M[0] * P.x + M[1] * P.y + M[2], y: M[3] * P.x + M[4] * P.y + M[5] };
  }
  function matchSeg(p, q) {
    return [q.x - p.x, p.y - q.y, p.x, q.y - p.y, q.x - p.x, p.y];
  }
  function matchTwo(p1, q1, p2, q2) {
    return affMul(matchSeg(p2, q2), affInv(matchSeg(p1, q1)));
  }
  function intersectLines(p1, q1, p2, q2) {
    const d = (q2.y - p2.y) * (q1.x - p1.x) - (q2.x - p2.x) * (q1.y - p1.y);
    const u = ((q2.x - p2.x) * (p1.y - p2.y) - (q2.y - p2.y) * (p1.x - p2.x)) / d;
    return { x: p1.x + u * (q1.x - p1.x), y: p1.y + u * (q1.y - p1.y) };
  }

  // Contornos base de Nivel 0 a escala entera 2x (sin recentrado para conservar D6 x Z^2 exacto)
  const KINDS = ['H', 'T', 'P', 'F'];
  const BASE_OUTLINES = {
    H: [pt(0, 0), pt(8, 0), pt(9, 2 * HR3), pt(5, 10 * HR3), pt(3, 10 * HR3), pt(-1, 2 * HR3)],
    T: [pt(0, 0), pt(6, 0), pt(3, 6 * HR3)],
    P: [pt(0, 0), pt(8, 0), pt(6, 4 * HR3), pt(-2, 4 * HR3)],
    F: [pt(0, 0), pt(6, 0), pt(7, 2 * HR3), pt(6, 4 * HR3), pt(-2, 4 * HR3)]
  };

  // Transformaciones exactas de cada Hat dentro de las metateselas base H0, T0, P0, F0
  const BASE_HATS = {
    H: [
      { aff: matchTwo(HAT_VERTICES_XY[5], HAT_VERTICES_XY[7], BASE_OUTLINES.H[5], BASE_OUTLINES.H[0]), label: 'H' },
      { aff: matchTwo(HAT_VERTICES_XY[9], HAT_VERTICES_XY[11], BASE_OUTLINES.H[1], BASE_OUTLINES.H[2]), label: 'H' },
      { aff: matchTwo(HAT_VERTICES_XY[5], HAT_VERTICES_XY[7], BASE_OUTLINES.H[3], BASE_OUTLINES.H[4]), label: 'H' },
      { aff: affMul(affTrans(5, 2 * HR3), affMul([-0.5, -HR3, 0, HR3, -0.5, 0], [1, 0, 0, 0, -1, 0])), label: 'H1' }
    ],
    T: [
      { aff: [1, 0, 1, 0, 1, 2 * HR3], label: 'T' }
    ],
    P: [
      { aff: [1, 0, 3, 0, 1, 2 * HR3], label: 'P' },
      { aff: affMul(affTrans(0, 4 * HR3), affMul([0.5, HR3, 0, -HR3, 0.5, 0], IDENT_AFF)), label: 'P' }
    ],
    F: [
      { aff: [1, 0, 3, 0, 1, 2 * HR3], label: 'F' },
      { aff: affMul(affTrans(0, 4 * HR3), affMul([0.5, HR3, 0, -HR3, 0.5, 0], IDENT_AFF)), label: 'F' }
    ]
  };

  for (let ki = 0; ki < KINDS.length; ki++) {
    const k = KINDS[ki];
    BASE_HATS[k] = BASE_HATS[k].map(function (entry, idx) {
      const xf = grid.affineToExactXf(entry.aff);
      return {
        hatIdx: idx,
        baseKind: k,
        label: entry.label,
        isReflected: xf.refl === 1,
        xf: xf,
        affine: grid.xfToAffine(xf)
      };
    });
  }

  // Reglas de ensamblaje del parche de 29 metateselas (Smith, Myers, Kaplan, Goodman-Strauss)
  const PATCH_RULES = [
    ['H'], [0, 0, 'P', 2], [1, 0, 'H', 2], [2, 0, 'P', 2], [3, 0, 'H', 2], [4, 4, 'P', 2],
    [0, 4, 'F', 3], [2, 4, 'F', 3], [4, 1, 3, 2, 'F', 0], [8, 3, 'H', 0], [9, 2, 'P', 0], [10, 2, 'H', 0],
    [11, 4, 'P', 2], [12, 0, 'H', 2], [13, 0, 'F', 3], [14, 2, 'F', 1], [15, 3, 'H', 4], [8, 2, 'F', 1],
    [17, 3, 'H', 0], [18, 2, 'P', 0], [19, 2, 'H', 2], [20, 4, 'F', 3], [20, 0, 'P', 2], [22, 0, 'H', 2],
    [23, 4, 'F', 3], [23, 0, 'F', 3], [16, 0, 'P', 2], [9, 4, 0, 2, 'T', 2], [4, 0, 'F', 3]
  ];

  const DISJOINT_INDICES = {
    H: [0, 9, 16, 27, 26, 6, 1, 8, 10, 15],
    T: [11],
    P: [7, 2, 3, 4, 28],
    F: [21, 20, 22, 23, 24, 25]
  };

  function computeOutlineBound(shapeXY) {
    let cx = 0, cy = 0;
    for (let i = 0; i < shapeXY.length; i++) {
      cx += shapeXY[i].x;
      cy += shapeXY[i].y;
    }
    cx /= shapeXY.length;
    cy /= shapeXY.length;
    let maxR = 0;
    for (let i = 0; i < shapeXY.length; i++) {
      const r = Math.hypot(shapeXY[i].x - cx, shapeXY[i].y - cy);
      if (r > maxR) maxR = r;
    }
    return { center: { x: cx, y: cy }, outlineRadius: maxR };
  }

  function buildNextDisjointLevel(prevMap, level) {
    const patchChildren = [];
    for (let ri = 0; ri < PATCH_RULES.length; ri++) {
      const r = PATCH_RULES[ri];
      if (r.length === 1) {
        patchChildren.push({ affine: IDENT_AFF, xf: grid.IDENT_XF, node: prevMap[r[0]] });
      } else if (r.length === 4) {
        const c0 = patchChildren[r[0]];
        const Ppt = transPt(c0.affine, c0.node.shapeXY[(r[1] + 1) % c0.node.shapeXY.length]);
        const Qpt = transPt(c0.affine, c0.node.shapeXY[r[1]]);
        const ns = prevMap[r[2]];
        const aff = matchTwo(ns.shapeXY[r[3]], ns.shapeXY[(r[3] + 1) % ns.shapeXY.length], Ppt, Qpt);
        const xf = grid.affineToExactXf(aff);
        patchChildren.push({ affine: grid.xfToAffine(xf), xf: xf, node: ns });
      } else {
        const cP = patchChildren[r[0]];
        const cQ = patchChildren[r[2]];
        const Ppt = transPt(cQ.affine, cQ.node.shapeXY[r[3]]);
        const Qpt = transPt(cP.affine, cP.node.shapeXY[r[1]]);
        const ns = prevMap[r[4]];
        const aff = matchTwo(ns.shapeXY[r[5]], ns.shapeXY[(r[5] + 1) % ns.shapeXY.length], Ppt, Qpt);
        const xf = grid.affineToExactXf(aff);
        patchChildren.push({ affine: grid.xfToAffine(xf), xf: xf, node: ns });
      }
    }

    function ev(i, v) {
      const c = patchChildren[i];
      return transPt(c.affine, c.node.shapeXY[v]);
    }
    const bps1 = ev(8, 2);
    const bps2 = ev(21, 2);
    const rbps = transPt(affRotAbout(bps1, (-2 * Math.PI) / 3), bps2);
    const p72 = ev(7, 2);
    const p252 = ev(25, 2);
    const llc = intersectLines(bps1, rbps, ev(6, 2), p72);
    let w = psub(ev(6, 2), llc);

    const hShape = [llc, bps1];
    w = transPt(affRot(-Math.PI / 3), w);
    hShape.push(padd(hShape[1], w));
    hShape.push(ev(14, 2));
    w = transPt(affRot(-Math.PI / 3), w);
    hShape.push(psub(hShape[3], w));
    hShape.push(ev(6, 2));

    const pShape = [p72, padd(p72, psub(bps1, llc)), bps1, llc];
    const fShape = [bps2, ev(24, 2), ev(25, 0), p252, padd(p252, psub(llc, bps1))];
    const AAA = hShape[2];
    const BBB = padd(hShape[1], psub(hShape[4], hShape[5]));
    const CCC = transPt(affRotAbout(BBB, -Math.PI / 3), AAA);
    const tShape = [BBB, CCC, AAA];

    const shapes = { H: hShape, T: tShape, P: pShape, F: fShape };
    const nextMap = {};

    for (let ki = 0; ki < KINDS.length; ki++) {
      const kind = KINDS[ki];
      const shapeXY = shapes[kind];
      const bound = computeOutlineBound(shapeXY);
      const children = DISJOINT_INDICES[kind].map(function (pIdx, childIdx) {
        const ch = patchChildren[pIdx];
        return {
          childIdx: childIdx,
          patchIdx: pIdx,
          kind: ch.node.kind,
          xf: ch.xf,
          affine: ch.affine,
          node: ch.node
        };
      });

      // Calcular margen exacto de protrusión de hijos para que la poda nunca omita una tesela visible
      let maxProtrusion = 0;
      let totalLeaves = 0;
      for (let ci = 0; ci < children.length; ci++) {
        const ch = children[ci];
        totalLeaves += ch.node.leafCount;
        const chCenterWorld = transPt(ch.affine, ch.node.center);
        const dist = Math.hypot(chCenterWorld.x - bound.center.x, chCenterWorld.y - bound.center.y) + ch.node.boundRadius;
        if (dist > maxProtrusion) maxProtrusion = dist;
      }

      nextMap[kind] = {
        kind: kind,
        level: level,
        shapeXY: shapeXY,
        center: bound.center,
        outlineRadius: bound.outlineRadius,
        boundRadius: Math.max(bound.outlineRadius, maxProtrusion) + 0.05,
        leafCount: totalLeaves,
        children: children
      };
    }

    return nextMap;
  }

  const disjointLevelCache = [];

  function initDisjointBase() {
    const lv0 = {};
    for (let ki = 0; ki < KINDS.length; ki++) {
      const k = KINDS[ki];
      const shapeXY = BASE_OUTLINES[k];
      const bound = computeOutlineBound(shapeXY);
      const hats = BASE_HATS[k];
      // Calcular radio exacto que cubre los 13 vértices de cada Hat hijo
      let maxR = bound.outlineRadius;
      for (let hi = 0; hi < hats.length; hi++) {
        const h = hats[hi];
        for (let vi = 0; vi < HAT_VERTICES_EIS.length; vi++) {
          const vXY = grid.eisToXY(grid.applyTransform(h.xf, HAT_VERTICES_EIS[vi]));
          const d = Math.hypot(vXY.x - bound.center.x, vXY.y - bound.center.y);
          if (d > maxR) maxR = d;
        }
      }
      lv0[k] = {
        kind: k,
        level: 0,
        shapeXY: shapeXY,
        center: bound.center,
        outlineRadius: bound.outlineRadius,
        boundRadius: maxR + 0.05,
        leafCount: hats.length,
        hats: hats,
        children: []
      };
    }
    disjointLevelCache.push(lv0);
  }
  initDisjointBase();

  /**
   * Obtiene el nivel jerárquico disjunto (0..6) con cotas exactas para el Algoritmo 1.
   * @param {number} level
   */
  function getDisjointLevel(level) {
    const lv = Math.max(0, Math.min(6, level | 0));
    while (disjointLevelCache.length <= lv) {
      const nextIdx = disjointLevelCache.length;
      disjointLevelCache.push(buildNextDisjointLevel(disjointLevelCache[nextIdx - 1], nextIdx));
    }
    return disjointLevelCache[lv];
  }

  // Extracción de las reglas solapadas canónicas de Simon Tatham (H:13, T:7, P:11, F:11)
  function pointInPoly(p, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const intersect = ((yi > p.y) !== (yj > p.y)) &&
        (p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function polyOverlapsInterior(polyA, polyB) {
    let cx = 0, cy = 0;
    for (let i = 0; i < polyB.length; i++) {
      cx += polyB[i].x;
      cy += polyB[i].y;
    }
    cx /= polyB.length;
    cy /= polyB.length;
    if (pointInPoly({ x: cx, y: cy }, polyA)) return true;
    for (let i = 0; i < polyB.length; i++) {
      const p = polyB[i];
      const q = polyB[(i + 1) % polyB.length];
      if (pointInPoly({ x: (p.x + q.x) * 0.45 + cx * 0.1, y: (p.y + q.y) * 0.45 + cy * 0.1 }, polyA)) {
        return true;
      }
      if (pointInPoly({ x: p.x * 0.9 + cx * 0.1, y: p.y * 0.9 + cy * 0.1 }, polyA)) {
        return true;
      }
    }
    return false;
  }

  function localCanonicalSortKey(parentShape, childShape) {
    let px = 0, py = 0;
    for (let i = 0; i < parentShape.length; i++) {
      px += parentShape[i].x;
      py += parentShape[i].y;
    }
    px /= parentShape.length;
    py /= parentShape.length;
    const e0 = Math.atan2(parentShape[1].y - parentShape[0].y, parentShape[1].x - parentShape[0].x);
    const scale = Math.hypot(parentShape[1].x - parentShape[0].x, parentShape[1].y - parentShape[0].y);
    let cx = 0, cy = 0;
    for (let i = 0; i < childShape.length; i++) {
      cx += childShape[i].x;
      cy += childShape[i].y;
    }
    cx /= childShape.length;
    cy /= childShape.length;
    const dx = (cx - px) / scale;
    const dy = (cy - py) / scale;
    const c = Math.cos(-e0);
    const s = Math.sin(-e0);
    return [Math.round((dx * s + dy * c) * 100), Math.round((dx * c - dy * s) * 100)];
  }

  let overlappingCache = null;

  /**
   * Construye y cachea la expansión solapada canónica (H:13, T:7, P:11, F:11) de Simon Tatham.
   */
  function getOverlappingRules() {
    if (overlappingCache) return overlappingCache;

    const lv3 = getDisjointLevel(3);
    const lv4 = getDisjointLevel(4);

    function extractAtDepth(rootNode, depth) {
      const parents = [];
      const kids = [];
      function walk(node, aff, xf, d) {
        if (d === depth) {
          parents.push({
            kind: node.kind,
            xf: xf,
            shapeXY: node.shapeXY.map(function (p) { return transPt(aff, p); })
          });
        }
        if (d === depth + 1) {
          kids.push({
            kind: node.kind,
            xf: xf,
            shapeXY: node.shapeXY.map(function (p) { return transPt(aff, p); })
          });
          return;
        }
        for (let i = 0; i < node.children.length; i++) {
          const ch = node.children[i];
          const nextXf = grid.composeTransform(xf, ch.xf);
          walk(ch.node, grid.xfToAffine(nextXf), nextXf, d + 1);
        }
      }
      walk(rootNode, IDENT_AFF, grid.IDENT_XF, 0);

      const rBound = rootNode.center;
      const rules = {};
      for (let ki = 0; ki < KINDS.length; ki++) {
        const k = KINDS[ki];
        let best = null;
        let bestDist = Infinity;
        for (let pi = 0; pi < parents.length; pi++) {
          const p = parents[pi];
          if (p.kind !== k) continue;
          const b = computeOutlineBound(p.shapeXY);
          const dist = Math.hypot(b.center.x - rBound.x, b.center.y - rBound.y);
          if (dist < bestDist) {
            bestDist = dist;
            best = p;
          }
        }
        const invP = grid.invertTransform(best.xf);
        // Marcar cuáles de estos hijos coinciden exactamente con la partición disjunta de `best`
        const disjointKeys = new Set();
        const lv1 = getDisjointLevel(1);
        for (let di = 0; di < lv1[k].children.length; di++) {
          const dc = lv1[k].children[di];
          disjointKeys.add(dc.kind + ':' + grid.xfKey(dc.xf));
        }

        const list = kids
          .filter(function (c) { return polyOverlapsInterior(best.shapeXY, c.shapeXY); })
          .map(function (c) {
            const relXf = grid.composeTransform(invP, c.xf);
            return {
              kind: c.kind,
              xf: relXf,
              affine: grid.xfToAffine(relXf),
              isCore: depth === 2 && disjointKeys.has(c.kind + ':' + grid.xfKey(relXf)),
              sk: localCanonicalSortKey(best.shapeXY, c.shapeXY)
            };
          });

        list.sort(function (a, b) {
          return a.sk[0] - b.sk[0] || a.sk[1] - b.sk[1] || a.kind.localeCompare(b.kind);
        });
        for (let idx = 0; idx < list.length; idx++) {
          list[idx].slotIdx = idx;
        }
        rules[k] = list;
      }
      return rules;
    }

    const c1 = extractAtDepth(lv3.H, 2); // lv1 -> lv0
    const c2 = extractAtDepth(lv4.H, 2); // lv2 -> lv1 (verifica invariancia)

    overlappingCache = {
      order1: c1,
      order2: c2
    };
    return overlappingCache;
  }

  // Frecuencias asintóticas estacionarias del autovector dominante de la matriz de sustitución HTPF
  const STATIONARY_WEIGHTS = (function computeStationaryWeights() {
    const mat = {
      H: { H: 3, T: 1, P: 2, F: 2 },
      T: { H: 1, T: 0, P: 0, F: 0 },
      P: { H: 3, T: 0, P: 1, F: 1 },
      F: { H: 3, T: 0, P: 2, F: 3 }
    };
    let vec = { H: 0.25, T: 0.25, P: 0.25, F: 0.25 };
    for (let it = 0; it < 30; it++) {
      const next = { H: 0, T: 0, P: 0, F: 0 };
      let sum = 0;
      for (let i = 0; i < KINDS.length; i++) {
        const row = KINDS[i];
        let acc = 0;
        for (let j = 0; j < KINDS.length; j++) {
          const col = KINDS[j];
          acc += mat[row][col] * vec[col];
        }
        next[row] = acc;
        sum += acc;
      }
      for (let i = 0; i < KINDS.length; i++) {
        next[KINDS[i]] /= sum;
      }
      vec = next;
    }
    return vec;
  })();

  /**
   * Calcula las 8 cometas en coordenadas enteras del mundo para una transformación de Hat.
   */
  function getHatWorldKites(hatXf) {
    return HAT_KITES.map(function (k, idx) {
      const wk = grid.transformKite(hatXf, k);
      return {
        kiteIdx: idx,
        ca: wk[0],
        cb: wk[1],
        sector: wk[2],
        verticesXY: grid.kiteVerticesXY(wk[0], wk[1], wk[2])
      };
    });
  }

  /**
   * Devuelve los 13 vértices cartesianos de The Hat transformado por gridTransform o afín.
   */
  function getHatPolygonXY(xfOrAffine) {
    if (Array.isArray(xfOrAffine)) {
      return HAT_VERTICES_XY.map(function (p) { return transPt(xfOrAffine, p); });
    }
    return HAT_VERTICES_EIS.map(function (e) {
      return grid.eisToXY(grid.applyTransform(xfOrAffine, e));
    });
  }

  const api = {
    KINDS,
    HAT_HX,
    HAT_HY,
    HAT_VERTICES_EIS,
    HAT_VERTICES_XY,
    HAT_KITES,
    HAT_BOUNDARY_SEGMENTS,
    BASE_OUTLINES,
    BASE_HATS,
    STATIONARY_WEIGHTS,
    IDENT_AFF,
    transPt,
    affMul,
    affInv,
    getDisjointLevel,
    getOverlappingRules,
    getHatWorldKites,
    getHatPolygonXY,
    pointInPoly
  };

  const ns = (globalScope.TathamHat = globalScope.TathamHat || {});
  ns.htpf = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
