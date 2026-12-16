/**
 * @fileoverview Sistema jerárquico HTPF infinito (Niveles 0..12) sobre D6 x Z[omega] para Mapa del Juego.
 */
(function (globalScope) {
  'use strict';

  const ns = (globalScope.OACGameMap = globalScope.OACGameMap || {});
  const grid = ns.grid || (typeof require === 'function' ? require('./hex-kite-grid.js') : null);
  const HR3 = grid.HR3;

  const MAX_LEVEL = 12;

  const HAT_HX = [0, -1, 0, 2, 2, 4, 5, 4, 3, 2, 0, 0, -1];
  const HAT_HY = [0, -1, -2, -2, -1, -2, -1, 0, 0, 2, 3, 2, 2];
  const HAT_VERTICES_EIS = HAT_HX.map(function (a, i) {
    return [a, HAT_HY[i]];
  });
  const HAT_VERTICES_XY = HAT_VERTICES_EIS.map(grid.eisToXY);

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

  const KINDS = ['H', 'T', 'P', 'F'];
  const BASE_OUTLINES = {
    H: [pt(0, 0), pt(8, 0), pt(9, 2 * HR3), pt(5, 10 * HR3), pt(3, 10 * HR3), pt(-1, 2 * HR3)],
    T: [pt(0, 0), pt(6, 0), pt(3, 6 * HR3)],
    P: [pt(0, 0), pt(8, 0), pt(6, 4 * HR3), pt(-2, 4 * HR3)],
    F: [pt(0, 0), pt(6, 0), pt(7, 2 * HR3), pt(6, 4 * HR3), pt(-2, 4 * HR3)]
  };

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
        const nsNode = prevMap[r[2]];
        const aff = matchTwo(nsNode.shapeXY[r[3]], nsNode.shapeXY[(r[3] + 1) % nsNode.shapeXY.length], Ppt, Qpt);
        const xf = grid.affineToExactXf(aff);
        patchChildren.push({ affine: grid.xfToAffine(xf), xf: xf, node: nsNode });
      } else {
        const cP = patchChildren[r[0]];
        const cQ = patchChildren[r[2]];
        const Ppt = transPt(cQ.affine, cQ.node.shapeXY[r[3]]);
        const Qpt = transPt(cP.affine, cP.node.shapeXY[r[1]]);
        const nsNode = prevMap[r[4]];
        const aff = matchTwo(nsNode.shapeXY[r[5]], nsNode.shapeXY[(r[5] + 1) % nsNode.shapeXY.length], Ppt, Qpt);
        const xf = grid.affineToExactXf(aff);
        patchChildren.push({ affine: grid.xfToAffine(xf), xf: xf, node: nsNode });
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
   * Obtiene el nivel jerárquico disjunto (0..12) bajo demanda.
   * @param {number} level
   */
  function getDisjointLevel(level) {
    const lv = Math.max(0, Math.min(MAX_LEVEL, level | 0));
    while (disjointLevelCache.length <= lv) {
      const nextIdx = disjointLevelCache.length;
      disjointLevelCache.push(buildNextDisjointLevel(disjointLevelCache[nextIdx - 1], nextIdx));
    }
    return disjointLevelCache[lv];
  }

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

  function getHatPolygonXY(xfOrAffine) {
    if (Array.isArray(xfOrAffine)) {
      return HAT_VERTICES_XY.map(function (p) { return transPt(xfOrAffine, p); });
    }
    return HAT_VERTICES_EIS.map(function (e) {
      return grid.eisToXY(grid.applyTransform(xfOrAffine, e));
    });
  }

  const api = {
    MAX_LEVEL: MAX_LEVEL,
    KINDS: KINDS,
    HAT_HX: HAT_HX,
    HAT_HY: HAT_HY,
    HAT_VERTICES_EIS: HAT_VERTICES_EIS,
    HAT_VERTICES_XY: HAT_VERTICES_XY,
    HAT_KITES: HAT_KITES,
    HAT_BOUNDARY_SEGMENTS: HAT_BOUNDARY_SEGMENTS,
    BASE_OUTLINES: BASE_OUTLINES,
    BASE_HATS: BASE_HATS,
    IDENT_AFF: IDENT_AFF,
    transPt: transPt,
    affMul: affMul,
    affInv: affInv,
    getDisjointLevel: getDisjointLevel,
    getHatPolygonXY: getHatPolygonXY,
    pointInPoly: pointInPoly
  };

  ns.htpf = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
