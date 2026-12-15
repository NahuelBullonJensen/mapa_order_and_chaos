/**
 * @fileoverview Algoritmo 1 de Simon Tatham: expansión recursiva desde raíz aleatoria con poda espacial y simulación de deriva flotante.
 */
(function (globalScope) {
  'use strict';

  let prngMod = globalScope.TathamHat && globalScope.TathamHat.prng;
  let grid = globalScope.TathamHat && globalScope.TathamHat.grid;
  let htpf = globalScope.TathamHat && globalScope.TathamHat.htpf;
  if (typeof require === 'function') {
    if (!prngMod) prngMod = require('../common/prng.js');
    if (!grid) grid = require('../common/hex-kite-grid.js');
    if (!htpf) htpf = require('../common/htpf-system.js');
  }

  /**
   * Cuantiza un número en coma flotante a `mantissaBits` bits de significando.
   */
  function quantizeFloat(val, mantissaBits) {
    if (mantissaBits >= 53 || val === 0 || !Number.isFinite(val)) return val;
    const sign = val < 0 ? -1 : 1;
    const abs = Math.abs(val);
    const exp = Math.floor(Math.log2(abs));
    const scale = Math.pow(2, mantissaBits - 1 - exp);
    return sign * (Math.round(abs * scale) / scale);
  }

  function quantizeAffine(aff, mantissaBits) {
    if (mantissaBits >= 53) return aff;
    return aff.map(function (v) { return quantizeFloat(v, mantissaBits); });
  }

  function affMulFloat(A, B, bits) {
    const raw = htpf.affMul(A, B);
    return quantizeAffine(raw, bits);
  }

  /**
   * Comprueba si un círculo (cx, cy, r) intersecta un rectángulo axis-aligned.
   */
  function circleIntersectsRect(cx, cy, r, rect) {
    const closestX = Math.max(rect.minX, Math.min(cx, rect.maxX));
    const closestY = Math.max(rect.minY, Math.min(cy, rect.maxY));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy <= r * r;
  }

  function segsIntersect(a, b, c, d) {
    function orient(p, q, r) {
      return (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    }
    const o1 = orient(a, b, c);
    const o2 = orient(a, b, d);
    const o3 = orient(c, d, a);
    const o4 = orient(c, d, b);
    return (o1 * o2 < 0) && (o3 * o4 < 0);
  }

  /**
   * Prueba exacta de intersección entre un polígono arbitrario y un rectángulo.
   */
  function polyIntersectsRect(poly, rect) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
      if (p.x >= rect.minX && p.x <= rect.maxX && p.y >= rect.minY && p.y <= rect.maxY) {
        return true;
      }
    }
    if (maxX < rect.minX || minX > rect.maxX || maxY < rect.minY || minY > rect.maxY) {
      return false;
    }
    const rectPts = [
      { x: rect.minX, y: rect.minY },
      { x: rect.maxX, y: rect.minY },
      { x: rect.maxX, y: rect.maxY },
      { x: rect.minX, y: rect.maxY }
    ];
    for (let i = 0; i < rectPts.length; i++) {
      if (htpf.pointInPoly(rectPts[i], poly)) return true;
    }
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      for (let j = 0; j < rectPts.length; j++) {
        if (segsIntersect(a, b, rectPts[j], rectPts[(j + 1) % 4])) return true;
      }
    }
    return false;
  }

  /**
   * Simulación del Capítulo 1: deriva numérica en coma flotante vs red exacta + costo exponencial sin poda.
   * @param {object} opts
   */
  function createFloatDriftDemo(opts) {
    const o = Object.assign({
      level: 2,
      mantissaBits: 12,
      rootKind: 'H',
      viewportRadius: 8.5
    }, opts || {});

    const level = Math.max(0, Math.min(3, o.level | 0));
    const mantissaBits = Math.max(7, Math.min(53, o.mantissaBits | 0));
    const rootNode = htpf.getDisjointLevel(level)[o.rootKind || 'H'];

    // Desplazar la raíz a una coordenada lejana si hay baja precisión para evidenciar pérdida de bits
    const worldShift = mantissaBits < 53 ? 12 : 0;
    const initFloatAff = quantizeAffine([1, 0, worldShift, 0, 1, worldShift], mantissaBits);
    const hats = [];

    function walk(node, exactXf, floatAff) {
      if (node.level === 0) {
        for (let i = 0; i < node.hats.length; i++) {
          const h = node.hats[i];
          const childExact = grid.composeTransform(exactXf, h.xf);
          const childFloatAff = affMulFloat(floatAff, quantizeAffine(h.affine, mantissaBits), mantissaBits);
          const exactPoly = htpf.getHatPolygonXY(childExact).map(function (p) {
            return { x: p.x + worldShift, y: p.y + worldShift };
          });
          const floatPoly = htpf.HAT_VERTICES_XY.map(function (p) {
            const q = htpf.transPt(childFloatAff, p);
            return {
              x: quantizeFloat(q.x, mantissaBits),
              y: quantizeFloat(q.y, mantissaBits)
            };
          });
          hats.push({
            kind: node.kind,
            isReflected: childExact.refl === 1,
            exactPoly: exactPoly,
            floatPoly: floatPoly
          });
        }
        return;
      }
      for (let i = 0; i < node.children.length; i++) {
        const ch = node.children[i];
        const nextExact = grid.composeTransform(exactXf, ch.xf);
        const nextFloat = affMulFloat(floatAff, quantizeAffine(ch.affine, mantissaBits), mantissaBits);
        walk(ch.node, nextExact, nextFloat);
      }
    }

    walk(rootNode, grid.IDENT_XF, initFloatAff);

    const cx = rootNode.center.x + worldShift;
    const cy = rootNode.center.y + worldShift;
    const vr = o.viewportRadius;
    const viewportRect = {
      minX: cx - vr,
      maxX: cx + vr,
      minY: cy - vr * 0.72,
      maxY: cy + vr * 0.72
    };

    // Medir deriva máxima respecto al polígono exacto y contar cuántas teselas quedan fuera del viewport
    let maxDrift = 0;
    let avgDrift = 0;
    let totalVerts = 0;
    let insideCount = 0;
    const crackMarkers = [];

    for (let i = 0; i < hats.length; i++) {
      const h = hats[i];
      const inside = polyIntersectsRect(h.exactPoly, viewportRect);
      h.insideViewport = inside;
      if (inside) insideCount++;

      let tileMax = 0;
      let worstFloatPt = null;
      let worstExactPt = null;
      for (let vi = 0; vi < h.exactPoly.length; vi++) {
        const ep = h.exactPoly[vi];
        const fp = h.floatPoly[vi];
        const d = Math.hypot(ep.x - fp.x, ep.y - fp.y);
        avgDrift += d;
        totalVerts++;
        if (d > tileMax) {
          tileMax = d;
          worstFloatPt = fp;
          worstExactPt = ep;
        }
        if (d > maxDrift) maxDrift = d;
      }
      if (tileMax > 0.04 && crackMarkers.length < 220) {
        crackMarkers.push({ from: worstExactPt, to: worstFloatPt, gap: tileMax });
      }
    }

    const totalCount = hats.length;
    const wastedCount = totalCount - insideCount;
    const wastedPercent = totalCount > 0 ? (wastedCount / totalCount) * 100 : 0;

    return {
      level,
      mantissaBits,
      rootKind: o.rootKind,
      rootCenter: { x: cx, y: cy },
      rootBounds: {
        minX: cx - rootNode.boundRadius,
        maxX: cx + rootNode.boundRadius,
        minY: cy - rootNode.boundRadius,
        maxY: cy + rootNode.boundRadius
      },
      viewportRect,
      hats,
      crackMarkers,
      metrics: {
        totalGenerated: totalCount,
        insideViewport: insideCount,
        wastedCount: wastedCount,
        wastedPercent: wastedPercent,
        maxDrift: maxDrift,
        avgDrift: totalVerts > 0 ? avgDrift / totalVerts : 0
      }
    };
  }

  /**
   * Crea una sesión interactiva paso a paso del Algoritmo 1 de Simon Tatham.
   * @param {object} opts
   */
  function createRecursiveSession(opts) {
    const o = Object.assign({
      seed: 42,
      rootLevel: 2,
      rootKind: 'auto',
      viewportHalfW: 8.5,
      viewportHalfH: 6.2,
      borderMode: false
    }, opts || {});

    const rng = prngMod.create(o.seed);
    const rootLevel = Math.max(1, Math.min(4, o.rootLevel | 0));
    const rootKind = o.rootKind && o.rootKind !== 'auto'
      ? o.rootKind
      : rng.pickWeighted(htpf.KINDS, function (k) { return htpf.STATIONARY_WEIGHTS[k]; });

    const lvMap = htpf.getDisjointLevel(rootLevel);
    const rootDef = lvMap[rootKind];

    // Colocar la ventana aleatoria en el interior seguro (o cerca del borde distorsionado si el usuario lo activa)
    const span = rootDef.outlineRadius * (o.borderMode ? 0.88 : 0.34);
    const angle = rng.nextFloat() * Math.PI * 2;
    const dist = o.borderMode
      ? rootDef.outlineRadius * (0.72 + 0.18 * rng.nextFloat())
      : Math.sqrt(rng.nextFloat()) * span;
    const vx = rootDef.center.x + Math.cos(angle) * dist;
    const vy = rootDef.center.y + Math.sin(angle) * dist;
    const viewportRect = {
      minX: vx - o.viewportHalfW,
      maxX: vx + o.viewportHalfW,
      minY: vy - o.viewportHalfH,
      maxY: vy + o.viewportHalfH
    };

    const nodes = new Map();
    const pendingStack = [];
    let nextNodeSeq = 0;

    function createMetaNode(def, xf, parentId, childIdx) {
      const id = 'n' + (nextNodeSeq++);
      const aff = grid.xfToAffine(xf);
      const centerWorld = htpf.transPt(aff, def.center);
      const shapeWorld = def.shapeXY.map(function (p) { return htpf.transPt(aff, p); });
      const node = {
        id: id,
        parentId: parentId,
        childIdx: childIdx,
        isLeafHat: false,
        kind: def.kind,
        level: def.level,
        xf: xf,
        affine: aff,
        shapeXY: shapeWorld,
        center: centerWorld,
        boundRadius: def.boundRadius,
        leafCount: def.leafCount,
        state: 'pending',
        childrenIds: []
      };
      nodes.set(id, node);
      return node;
    }

    function createHatNode(hatDef, parentXf, parentId, hatIdx) {
      const id = 'h' + (nextNodeSeq++);
      const totalXf = grid.composeTransform(parentXf, hatDef.xf);
      const poly = htpf.getHatPolygonXY(totalXf);
      let cx = 0, cy = 0;
      for (let i = 0; i < poly.length; i++) {
        cx += poly[i].x;
        cy += poly[i].y;
      }
      cx /= poly.length;
      cy /= poly.length;
      let maxR = 0;
      for (let i = 0; i < poly.length; i++) {
        const r = Math.hypot(poly[i].x - cx, poly[i].y - cy);
        if (r > maxR) maxR = r;
      }
      const node = {
        id: id,
        parentId: parentId,
        childIdx: hatIdx,
        isLeafHat: true,
        kind: hatDef.baseKind,
        label: hatDef.label,
        isReflected: totalXf.refl === 1,
        level: -1,
        xf: totalXf,
        poly: poly,
        center: { x: cx, y: cy },
        boundRadius: maxR + 0.05,
        leafCount: 1,
        state: 'pending',
        childrenIds: []
      };
      nodes.set(id, node);
      return node;
    }

    const stats = {
      steps: 0,
      visitedNodes: 0,
      expandedMetatiles: 0,
      prunedBranches: 0,
      prunedLeavesSaved: 0,
      drawnHats: 0,
      totalLeavesInRoot: rootDef.leafCount
    };

    let rootNodeId = null;
    let lastActiveId = null;
    let finished = false;

    function reset() {
      nodes.clear();
      pendingStack.length = 0;
      nextNodeSeq = 0;
      stats.steps = 0;
      stats.visitedNodes = 0;
      stats.expandedMetatiles = 0;
      stats.prunedBranches = 0;
      stats.prunedLeavesSaved = 0;
      stats.drawnHats = 0;
      lastActiveId = null;
      finished = false;

      const rootNode = createMetaNode(rootDef, grid.IDENT_XF, null, 0);
      rootNodeId = rootNode.id;
      pendingStack.push(rootNode.id);
    }

    function step() {
      if (pendingStack.length === 0) {
        finished = true;
        lastActiveId = null;
        return null;
      }
      const id = pendingStack.pop();
      const node = nodes.get(id);
      lastActiveId = id;
      stats.steps++;
      stats.visitedNodes++;

      if (node.isLeafHat) {
        const hit = polyIntersectsRect(node.poly, viewportRect);
        if (hit) {
          node.state = 'leaf';
          stats.drawnHats++;
        } else {
          node.state = 'pruned';
          stats.prunedBranches++;
          stats.prunedLeavesSaved += 1;
        }
      } else {
        const overlaps = circleIntersectsRect(node.center.x, node.center.y, node.boundRadius, viewportRect);
        if (!overlaps) {
          node.state = 'pruned';
          stats.prunedBranches++;
          stats.prunedLeavesSaved += node.leafCount;
        } else {
          node.state = 'expanded';
          stats.expandedMetatiles++;
          if (node.level === 0) {
            const baseDef = htpf.getDisjointLevel(0)[node.kind];
            const childIds = [];
            for (let hi = 0; hi < baseDef.hats.length; hi++) {
              const hn = createHatNode(baseDef.hats[hi], node.xf, node.id, hi);
              childIds.push(hn.id);
            }
            node.childrenIds = childIds;
            for (let i = childIds.length - 1; i >= 0; i--) {
              pendingStack.push(childIds[i]);
            }
          } else {
            const metaDef = htpf.getDisjointLevel(node.level)[node.kind];
            const childIds = [];
            for (let ci = 0; ci < metaDef.children.length; ci++) {
              const ch = metaDef.children[ci];
              const cn = createMetaNode(ch.node, grid.composeTransform(node.xf, ch.xf), node.id, ci);
              childIds.push(cn.id);
            }
            node.childrenIds = childIds;
            for (let i = childIds.length - 1; i >= 0; i--) {
              pendingStack.push(childIds[i]);
            }
          }
        }
      }

      if (pendingStack.length === 0) finished = true;
      return node;
    }

    function stepMany(count) {
      let last = null;
      for (let i = 0; i < count && !finished; i++) {
        last = step();
      }
      return last;
    }

    function runToEnd() {
      while (!finished) step();
    }

    /**
     * Expande toda la raíz sin poda para validar matemáticamente que no faltó ninguna tesela visible.
     */
    function collectAllExactIntersectingHatsUnpruned() {
      const out = [];
      function walkUnpruned(def, xf) {
        if (def.level === 0) {
          for (let i = 0; i < def.hats.length; i++) {
            const totalXf = grid.composeTransform(xf, def.hats[i].xf);
            const poly = htpf.getHatPolygonXY(totalXf);
            if (polyIntersectsRect(poly, viewportRect)) {
              out.push({ xfKey: grid.xfKey(totalXf), xf: totalXf, poly: poly });
            }
          }
          return;
        }
        for (let i = 0; i < def.children.length; i++) {
          const ch = def.children[i];
          walkUnpruned(ch.node, grid.composeTransform(xf, ch.xf));
        }
      }
      walkUnpruned(rootDef, grid.IDENT_XF);
      return out;
    }

    reset();

    return {
      seed: rng.initialSeed,
      rootLevel,
      rootKind,
      rootDef,
      viewportRect,
      nodes,
      getRootId: function () { return rootNodeId; },
      getLastActiveId: function () { return lastActiveId; },
      isFinished: function () { return finished; },
      getStats: function () { return Object.assign({}, stats); },
      getDrawnHats: function () {
        const list = [];
        nodes.forEach(function (n) {
          if (n.isLeafHat && n.state === 'leaf') list.push(n);
        });
        return list;
      },
      step,
      stepMany,
      runToEnd,
      reset,
      collectAllExactIntersectingHatsUnpruned
    };
  }

  const api = {
    quantizeFloat,
    circleIntersectsRect,
    polyIntersectsRect,
    createFloatDriftDemo,
    createRecursiveSession
  };

  const ns = (globalScope.TathamHat = globalScope.TathamHat || {});
  ns.algo1 = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
