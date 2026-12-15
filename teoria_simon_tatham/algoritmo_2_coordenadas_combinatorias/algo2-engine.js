/**
 * @fileoverview Motor de coordenadas combinatorias (Cap. 3) y Algoritmo 2 "making it up as you go along" (Cap. 5).
 */
(function (globalScope) {
  'use strict';

  let prngMod = globalScope.TathamHat && globalScope.TathamHat.prng;
  let grid = globalScope.TathamHat && globalScope.TathamHat.grid;
  let htpf = globalScope.TathamHat && globalScope.TathamHat.htpf;
  let tablesMod = globalScope.TathamHat && globalScope.TathamHat.algo2Tables;
  if (typeof require === 'function') {
    if (!prngMod) prngMod = require('../common/prng.js');
    if (!grid) grid = require('../common/hex-kite-grid.js');
    if (!htpf) htpf = require('../common/htpf-system.js');
    if (!tablesMod) tablesMod = require('./algo2-tables.js');
  }

  /**
   * Construye un parche jerárquico para inspeccionar y editar coordenadas combinatorias (Capítulo 3).
   * @param {object} [opts]
   */
  function createCoordinatePatch(opts) {
    const o = Object.assign({
      rootKind: 'H',
      rootLevel: 2
    }, opts || {});

    const rootLevel = Math.max(1, Math.min(3, o.rootLevel | 0));
    const rootKind = o.rootKind || 'H';
    const rootDef = htpf.getDisjointLevel(rootLevel)[rootKind];
    const tables = tablesMod.getTables();
    const order1 = tables.order1;

    const tiles = [];
    const tilesByPathKey = new Map();
    const metasByLevelAndKey = new Map(); // para detectar alias solapados en bordes

    function recordLevelNode(level, kind, xf) {
      if (!metasByLevelAndKey.has(level)) metasByLevelAndKey.set(level, []);
      metasByLevelAndKey.get(level).push({ kind: kind, xf: xf });
    }

    function walk(def, xf, chain) {
      const aff = grid.xfToAffine(xf);
      const poly = def.shapeXY.map(function (p) { return htpf.transPt(aff, p); });
      const nodeRec = {
        level: def.level,
        kind: def.kind,
        slotIdx: chain.length > 0 ? chain[chain.length - 1].slotIdx : 0,
        siblingCount: chain.length > 0 ? chain[chain.length - 1].siblingCount : 1,
        shapeXY: poly,
        xf: xf
      };
      const nextChain = chain.concat([nodeRec]);
      recordLevelNode(def.level, def.kind, xf);

      if (def.level === 0) {
        for (let hi = 0; hi < def.hats.length; hi++) {
          const h = def.hats[hi];
          const totalXf = grid.composeTransform(xf, h.xf);
          const hatPoly = htpf.getHatPolygonXY(totalXf);
          const indices = nextChain.slice(1).map(function (c) { return c.slotIdx; }).concat([hi]);
          const pathKey = indices.join('.');
          const tile = {
            id: tiles.length,
            rootKind: rootKind,
            rootLevel: rootLevel,
            indices: indices,
            pathKey: pathKey,
            ancestors: nextChain,
            hatIdx: hi,
            hatSiblingCount: def.hats.length,
            baseKind: def.kind,
            label: h.label,
            isReflected: totalXf.refl === 1,
            xf: totalXf,
            xfKey: grid.xfKey(totalXf),
            poly: hatPoly,
            aliases: []
          };
          tiles.push(tile);
          tilesByPathKey.set(pathKey, tile);
        }
        return;
      }

      for (let ci = 0; ci < def.children.length; ci++) {
        const ch = def.children[ci];
        walk(ch.node, grid.composeTransform(xf, ch.xf), nextChain.map(function (x) { return x; }).map(function (x) { return x; }));
      }
    }

    // Versión limpia de walk que pasa el slotIdx real de cada hijo
    function buildTree(def, xf, ancestors, slotIdx, siblingCount) {
      const aff = grid.xfToAffine(xf);
      const poly = def.shapeXY.map(function (p) { return htpf.transPt(aff, p); });
      const rec = {
        level: def.level,
        kind: def.kind,
        slotIdx: slotIdx,
        siblingCount: siblingCount,
        shapeXY: poly,
        xf: xf
      };
      const nextAncestors = ancestors.concat([rec]);
      recordLevelNode(def.level, def.kind, xf);

      if (def.level === 0) {
        for (let hi = 0; hi < def.hats.length; hi++) {
          const h = def.hats[hi];
          const totalXf = grid.composeTransform(xf, h.xf);
          const hatPoly = htpf.getHatPolygonXY(totalXf);
          const indices = nextAncestors.slice(1).map(function (a) { return a.slotIdx; }).concat([hi]);
          const pathKey = indices.join('.');
          const tile = {
            id: tiles.length,
            rootKind: rootKind,
            rootLevel: rootLevel,
            indices: indices,
            pathKey: pathKey,
            ancestors: nextAncestors,
            hatIdx: hi,
            hatSiblingCount: def.hats.length,
            baseKind: def.kind,
            label: h.label,
            isReflected: totalXf.refl === 1,
            xf: totalXf,
            xfKey: grid.xfKey(totalXf),
            poly: hatPoly,
            aliases: []
          };
          tiles.push(tile);
          tilesByPathKey.set(pathKey, tile);
        }
        return;
      }

      for (let ci = 0; ci < def.children.length; ci++) {
        const ch = def.children[ci];
        buildTree(ch.node, grid.composeTransform(xf, ch.xf), nextAncestors, ci, def.children.length);
      }
    }

    buildTree(rootDef, grid.IDENT_XF, [], 0, 1);

    // Detectar qué teselas poseen múltiples rutas válidas al usar los padres solapados (Nivel 1 -> 0)
    const lv1Metas = metasByLevelAndKey.get(1) || [];
    const m0ToM1Parents = new Map();
    for (let mi = 0; mi < lv1Metas.length; mi++) {
      const m1 = lv1Metas[mi];
      const ovKids = order1[m1.kind];
      for (let si = 0; si < ovKids.length; si++) {
        const child = ovKids[si];
        const m0Xf = grid.composeTransform(m1.xf, child.xf);
        const key = child.kind + ':' + grid.xfKey(m0Xf);
        if (!m0ToM1Parents.has(key)) m0ToM1Parents.set(key, []);
        m0ToM1Parents.get(key).push({
          m1IdxInPatch: mi,
          m1Kind: m1.kind,
          ovSlotIdx: si,
          isCore: child.isCore
        });
      }
    }

    for (let ti = 0; ti < tiles.length; ti++) {
      const t = tiles[ti];
      const m0Anc = t.ancestors[t.ancestors.length - 1];
      const key = m0Anc.kind + ':' + grid.xfKey(m0Anc.xf);
      const hits = m0ToM1Parents.get(key) || [];
      if (hits.length > 1) {
        t.aliases = hits.map(function (h) {
          return {
            m1Kind: h.m1Kind,
            m1IdxInPatch: h.m1IdxInPatch,
            ovSlotIdx: h.ovSlotIdx,
            isCore: h.isCore,
            text: (h.isCore ? 'Núcleo ' : 'Solape ') + h.m1Kind + '[' + h.ovSlotIdx + '] → ' + m0Anc.kind + '₀ → Hat ' + t.hatIdx
          };
        });
      }
    }

    /**
     * Resuelve un arreglo editado de índices [idx_{k-1}, ..., idx_0, hatIdx] ajustando rangos si cambia el tipo hijo.
     */
    function resolveEditedIndices(rawIndices) {
      let node = rootDef;
      const clampedIndices = [];
      let wasAdjusted = false;

      for (let lvIdx = 0; lvIdx < rootLevel; lvIdx++) {
        const maxC = node.children.length;
        let idx = parseInt(rawIndices[lvIdx], 10);
        if (!Number.isFinite(idx)) idx = 0;
        const clamped = Math.max(0, Math.min(maxC - 1, idx));
        if (clamped !== idx) wasAdjusted = true;
        clampedIndices.push(clamped);
        node = node.children[clamped].node;
      }

      let hatIdx = parseInt(rawIndices[rootLevel], 10);
      if (!Number.isFinite(hatIdx)) hatIdx = 0;
      const maxHats = node.hats.length;
      const clampedHat = Math.max(0, Math.min(maxHats - 1, hatIdx));
      if (clampedHat !== hatIdx) wasAdjusted = true;
      clampedIndices.push(clampedHat);

      const tile = tilesByPathKey.get(clampedIndices.join('.')) || tiles[0];
      return { tile: tile, wasAdjusted: wasAdjusted };
    }

    const b = rootDef.shapeXY.reduce(function (acc, p) {
      return {
        minX: Math.min(acc.minX, p.x),
        maxX: Math.max(acc.maxX, p.x),
        minY: Math.min(acc.minY, p.y),
        maxY: Math.max(acc.maxY, p.y)
      };
    }, { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });

    return {
      rootKind,
      rootLevel,
      rootBounds: { minX: b.minX - 2, maxX: b.maxX + 2, minY: b.minY - 2, maxY: b.maxY + 2 },
      tiles,
      resolveEditedIndices
    };
  }

  /**
   * Formatea una coordenada combinatoria en notación compacta legible.
   */
  function formatCoord(coord) {
    const parts = [];
    for (let i = coord.kinds.length - 1; i >= 1; i--) {
      parts.push(coord.kinds[i] + i + '[' + coord.slots[i - 1] + ']');
    }
    parts.push(coord.kinds[0] + '₀→hat' + coord.hatIdx + '→k' + coord.kiteIdx);
    return parts.join(' · ');
  }

  /**
   * Algoritmo 2 completo: caminante infinito sobre coordenadas combinatorias puras e invención perezosa de padres.
   * @param {object} [opts]
   */
  function createInfiniteWalker(opts) {
    const o = Object.assign({
      seed: 777,
      initialKind: 'H'
    }, opts || {});

    const tables = tablesMod.getTables();
    const order1 = tables.order1;
    const kitemap = tables.kitemap;
    const metamap = tables.metamap;
    const parentChoices = tables.parentChoices;
    const rng = prngMod.create(o.seed);

    const sharedRoot = [{ kind: o.initialKind, parentSlot: null }];
    const hatsByXfKey = new Map();
    const occupiedWorldKites = new Map();
    let totalStepsTaken = 0;

    function extendCoordTo(coord, level, traceEvents) {
      while (sharedRoot.length <= level) {
        const topLevel = sharedRoot.length - 1;
        const topKind = sharedRoot[topLevel].kind;
        const options = parentChoices[topKind];
        const pick = rng.pickWeighted(options, function (opt) { return opt.weight; });
        sharedRoot[topLevel].parentSlot = pick.slotIdx;
        sharedRoot.push({ kind: pick.parentKind, parentSlot: null });
        if (traceEvents) {
          traceEvents.inventedParents.push({
            newTopLevel: sharedRoot.length - 1,
            childKind: topKind,
            parentKind: pick.parentKind,
            slotIdx: pick.slotIdx,
            weightPct: (pick.weight * 100).toFixed(1)
          });
        }
      }
      while (coord.kinds.length <= level) {
        const L = coord.kinds.length - 1;
        coord.slots.push(sharedRoot[L].parentSlot);
        coord.kinds.push(sharedRoot[L + 1].kind);
      }
    }

    function stepKite(coord, edge, traceEvents) {
      function tryStep(cur, maxLv, visited) {
        extendCoordTo(cur, Math.max(1, maxLv), traceEvents);
        const m1Kind = cur.kinds[1];
        const m0Slot = cur.slots[0];
        const hit = kitemap[m1Kind][m0Slot + ',' + cur.hatIdx + ',' + cur.kiteIdx][edge];

        if (traceEvents && traceEvents.kitemapAttempts.length < 18) {
          traceEvents.kitemapAttempts.push({
            m1Kind: m1Kind,
            key: m0Slot + ',' + cur.hatIdx + ',' + cur.kiteIdx,
            edge: edge,
            status: hit ? 'HIT' : 'OUTSIDE'
          });
        }

        if (hit) {
          const next = {
            kiteIdx: hit.kiteIdx,
            hatIdx: hit.hatIdx,
            slots: cur.slots.slice(),
            kinds: cur.kinds.slice()
          };
          next.slots[0] = hit.m0Idx;
          next.kinds[0] = order1[m1Kind][hit.m0Idx].kind;
          return { nextCoord: next, deltaXf: hit.deltaXf };
        }

        const sig = cur.slots.slice(0, maxLv).join(',');
        if (visited.has(sig)) return null;
        visited.add(sig);

        for (let lv = 2; lv <= maxLv; lv++) {
          const pKind = cur.kinds[lv];
          const alts = metamap[pKind][cur.slots[lv - 1] + ',' + cur.slots[lv - 2]] || [];
          for (let ai = 0; ai < alts.length; ai++) {
            const nHigh = alts[ai][0];
            const nLow = alts[ai][1];
            const alt = {
              kiteIdx: cur.kiteIdx,
              hatIdx: cur.hatIdx,
              slots: cur.slots.slice(),
              kinds: cur.kinds.slice()
            };
            alt.slots[lv - 1] = nHigh;
            alt.slots[lv - 2] = nLow;
            alt.kinds[lv - 1] = order1[pKind][nHigh].kind;
            alt.kinds[lv - 2] = order1[alt.kinds[lv - 1]][nLow].kind;

            if (traceEvents && traceEvents.metamapRewrites.length < 18) {
              traceEvents.metamapRewrites.push({
                level: lv,
                parentKind: pKind,
                from: cur.slots[lv - 1] + ',' + cur.slots[lv - 2],
                to: nHigh + ',' + nLow
              });
            }

            const res = tryStep(alt, maxLv, visited);
            if (res) return res;
          }
        }
        return null;
      }

      for (let maxLv = 1; maxLv < 26; maxLv++) {
        const res = tryStep(coord, maxLv, new Set());
        if (res) return res;
      }
      throw new Error('No se encontró transición combinatoria válida tras 26 niveles.');
    }

    /**
     * Genera las 8 coordenadas combinatorias internas de un Hat (todas comparten m0, hatIdx y ancestros).
     */
    function computeInternalKiteCoords(seedCoord) {
      const byKite = new Array(8);
      for (let k = 0; k < 8; k++) {
        byKite[k] = {
          kiteIdx: k,
          hatIdx: seedCoord.hatIdx,
          slots: seedCoord.slots.slice(),
          kinds: seedCoord.kinds.slice()
        };
      }
      return byKite;
    }

    function registerHat(hatCoord, hatXf, discoveredByStep) {
      const hk = grid.xfKey(hatXf);
      if (hatsByXfKey.has(hk)) {
        return { isNew: false, hat: hatsByXfKey.get(hk) };
      }

      const poly = htpf.getHatPolygonXY(hatXf);
      let cx = 0, cy = 0;
      for (let i = 0; i < poly.length; i++) {
        cx += poly[i].x;
        cy += poly[i].y;
      }
      cx /= poly.length;
      cy /= poly.length;

      // Validar que ninguna de sus 8 cometas choque con un Hat distinto (invariante de consistencia global)
      for (let k = 0; k < 8; k++) {
        const wk = grid.transformKite(hatXf, htpf.HAT_KITES[k]);
        const wKey = wk[0] + ',' + wk[1] + ',' + wk[2];
        const prevOwner = occupiedWorldKites.get(wKey);
        if (prevOwner && prevOwner !== hk) {
          throw new Error('Colisión geométrica en cometa ' + wKey + ': ' + prevOwner + ' vs ' + hk);
        }
        occupiedWorldKites.set(wKey, hk);
      }

      const kiteCoords = computeInternalKiteCoords(hatCoord, hk);
      const hatRecord = {
        id: hatsByXfKey.size,
        xf: hatXf,
        xfKey: hk,
        poly: poly,
        center: { x: cx, y: cy },
        baseKind: hatCoord.kinds[0],
        hatIdx: hatCoord.hatIdx,
        isReflected: hatXf.refl === 1,
        primaryCoord: hatCoord,
        kiteCoords: kiteCoords,
        discoveredOrder: discoveredByStep
      };
      hatsByXfKey.set(hk, hatRecord);
      return { isNew: true, hat: hatRecord };
    }

    // Inicializar con una única tesela The Hat en el origen
    const rootStartCoord = {
      kiteIdx: 0,
      hatIdx: 0,
      slots: [],
      kinds: [o.initialKind]
    };
    const initReg = registerHat(rootStartCoord, grid.IDENT_XF, 0);
    const hatsOrder = [initReg.hat];
    let lastTrace = null;

    function getExposedEdgesForHat(hat) {
      const exposed = [];
      for (let bi = 0; bi < htpf.HAT_BOUNDARY_SEGMENTS.length; bi++) {
        const seg = htpf.HAT_BOUNDARY_SEGMENTS[bi];
        const worldKite = grid.transformKite(hat.xf, htpf.HAT_KITES[seg.kiteIdx]);
        const aEisW = grid.applyTransform(hat.xf, seg.aEis);
        const bEisW = grid.applyTransform(hat.xf, seg.bEis);
        const worldKiteVerts = grid.kiteVerticesEis(worldKite[0], worldKite[1], worldKite[2]);
        let worldEdge = -1;
        for (let we = 0; we < 4; we++) {
          const qa = worldKiteVerts[we];
          const qb = worldKiteVerts[(we + 1) % 4];
          if ((aEisW[0] === qa[0] && aEisW[1] === qa[1] && bEisW[0] === qb[0] && bEisW[1] === qb[1]) ||
              (aEisW[0] === qb[0] && aEisW[1] === qb[1] && bEisW[0] === qa[0] && bEisW[1] === qa[1])) {
            worldEdge = we;
            break;
          }
        }
        const nbWorld = grid.kiteNeighbor(worldKite[0], worldKite[1], worldKite[2], worldEdge);
        const nbKey = nbWorld[0] + ',' + nbWorld[1] + ',' + nbWorld[2];
        if (!occupiedWorldKites.has(nbKey)) {
          const a = grid.eisToXY(aEisW);
          const b = grid.eisToXY(bEisW);
          exposed.push({
            hatId: hat.id,
            hatXfKey: hat.xfKey,
            boundaryIdx: bi,
            kiteIdx: seg.kiteIdx,
            kiteEdge: seg.kiteEdge,
            nbKey: nbKey,
            aXY: a,
            bXY: b,
            midXY: { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 }
          });
        }
      }
      return exposed;
    }

    function getExposedBoundaryEdges() {
      const exposed = [];
      for (let hi = 0; hi < hatsOrder.length; hi++) {
        const hatEdges = getExposedEdgesForHat(hatsOrder[hi]);
        for (let ei = 0; ei < hatEdges.length; ei++) {
          exposed.push(hatEdges[ei]);
        }
      }
      return exposed;
    }

    function stepAcrossBoundary(hatId, boundaryIdx) {
      const hat = hatsOrder[hatId];
      if (!hat) throw new Error('Hat inexistente: ' + hatId);
      const seg = htpf.HAT_BOUNDARY_SEGMENTS[boundaryIdx];
      const startCoord = hat.kiteCoords[seg.kiteIdx];

      const traceEvents = {
        stepNumber: totalStepsTaken + 1,
        fromHatId: hatId,
        boundaryIdx: boundaryIdx,
        kiteIdx: seg.kiteIdx,
        kiteEdge: seg.kiteEdge,
        coordBefore: formatCoord(startCoord),
        kitemapAttempts: [],
        metamapRewrites: [],
        inventedParents: []
      };

      const res = stepKite(startCoord, seg.kiteEdge, traceEvents);
      const nextHatXf = grid.composeTransform(hat.xf, res.deltaXf);
      totalStepsTaken++;
      const reg = registerHat(res.nextCoord, nextHatXf, totalStepsTaken);
      if (reg.isNew) {
        hatsOrder.push(reg.hat);
      }

      traceEvents.toHatId = reg.hat.id;
      traceEvents.isNewHat = reg.isNew;
      traceEvents.coordAfter = formatCoord(res.nextCoord);
      traceEvents.sharedRootTop = sharedRoot[sharedRoot.length - 1].kind + (sharedRoot.length - 1);
      traceEvents.sharedRootHeight = sharedRoot.length;
      lastTrace = traceEvents;

      return {
        isNew: reg.isNew,
        hat: reg.hat,
        trace: traceEvents
      };
    }

    /**
     * Expande el parche por BFS incremental cruzando aristas expuestas dentro de `worldRect` (modo pan infinito).
     */
    function fillViewport(worldRect, maxNewTiles) {
      const limit = maxNewTiles || 140;
      const pad = 3.2;
      const expandedRect = {
        minX: worldRect.minX - pad,
        maxX: worldRect.maxX + pad,
        minY: worldRect.minY - pad,
        maxY: worldRect.maxY + pad
      };

      const queue = [];
      for (let hi = 0; hi < hatsOrder.length; hi++) {
        const hat = hatsOrder[hi];
        if (hat.center.x < expandedRect.minX - 6 || hat.center.x > expandedRect.maxX + 6 ||
            hat.center.y < expandedRect.minY - 6 || hat.center.y > expandedRect.maxY + 6) {
          continue;
        }
        const edges = getExposedEdgesForHat(hat);
        for (let ei = 0; ei < edges.length; ei++) {
          const e = edges[ei];
          if (e.midXY.x >= expandedRect.minX && e.midXY.x <= expandedRect.maxX &&
              e.midXY.y >= expandedRect.minY && e.midXY.y <= expandedRect.maxY) {
            queue.push(e);
          }
        }
      }

      let added = 0;
      let cursor = 0;
      while (added < limit && cursor < queue.length) {
        const e = queue[cursor++];
        if (occupiedWorldKites.has(e.nbKey)) continue;
        const stepRes = stepAcrossBoundary(e.hatId, e.boundaryIdx);
        if (stepRes.isNew) {
          added++;
          const newEdges = getExposedEdgesForHat(stepRes.hat);
          for (let ni = 0; ni < newEdges.length; ni++) {
            const ne = newEdges[ni];
            if (ne.midXY.x >= expandedRect.minX && ne.midXY.x <= expandedRect.maxX &&
                ne.midXY.y >= expandedRect.minY && ne.midXY.y <= expandedRect.maxY) {
              queue.push(ne);
            }
          }
        }
      }
      return added;
    }

    return {
      seed: rng.initialSeed,
      sharedRoot: sharedRoot,
      hats: hatsOrder,
      hatsByXfKey: hatsByXfKey,
      occupiedWorldKites: occupiedWorldKites,
      getLastTrace: function () { return lastTrace; },
      getStats: function () {
        return {
          hatCount: hatsOrder.length,
          kiteCount: occupiedWorldKites.size,
          sharedRootHeight: sharedRoot.length,
          sharedRootChain: sharedRoot.map(function (r, lv) {
            return r.kind + lv + (r.parentSlot != null ? '[' + r.parentSlot + ']' : '');
          }).reverse().join(' → '),
          totalSteps: totalStepsTaken
        };
      },
      getExposedEdgesForHat: getExposedEdgesForHat,
      getExposedBoundaryEdges: getExposedBoundaryEdges,
      stepAcrossBoundary: stepAcrossBoundary,
      stepKiteRaw: stepKite,
      fillViewport: fillViewport
    };
  }

  const api = {
    createCoordinatePatch,
    createInfiniteWalker,
    formatCoord
  };

  const ns = (globalScope.TathamHat = globalScope.TathamHat || {});
  ns.algo2 = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
