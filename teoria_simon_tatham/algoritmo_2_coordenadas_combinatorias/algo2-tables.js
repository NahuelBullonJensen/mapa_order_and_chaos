/**
 * @fileoverview Construcción exacta sobre Z[omega] de las tablas kitemap, metamap y parentChoices para The Hat.
 */
(function (globalScope) {
  'use strict';

  let grid = globalScope.TathamHat && globalScope.TathamHat.grid;
  let htpf = globalScope.TathamHat && globalScope.TathamHat.htpf;
  if (typeof require === 'function') {
    if (!grid) grid = require('../common/hex-kite-grid.js');
    if (!htpf) htpf = require('../common/htpf-system.js');
  }

  let cachedTables = null;

  /**
   * Construye y cachea kitemap, metamap y opciones ponderadas de ancestros.
   */
  function getTables() {
    if (cachedTables) return cachedTables;

    const overlapping = htpf.getOverlappingRules();
    const order1 = overlapping.order1; // H:13, T:7, P:11, F:11
    const order2 = overlapping.order2; // H:13, T:7, P:11, F:11
    const KINDS = htpf.KINDS;
    const BASE_HATS = htpf.BASE_HATS;
    const HAT_KITES = htpf.HAT_KITES;

    // 1) Construir kitemap[m1Kind]["m0Idx,hatIdx,kiteIdx"][kiteEdge 0..3]
    const kitemap = {};
    const kitemapStats = {};

    for (let ki = 0; ki < KINDS.length; ki++) {
      const m1Kind = KINDS[ki];
      kitemap[m1Kind] = {};
      const kiteLookup = new Map();
      const m0List = order1[m1Kind];

      for (let m0Idx = 0; m0Idx < m0List.length; m0Idx++) {
        const m0 = m0List[m0Idx];
        const hats = BASE_HATS[m0.kind];
        for (let hatIdx = 0; hatIdx < hats.length; hatIdx++) {
          const totXf = grid.composeTransform(m0.xf, hats[hatIdx].xf);
          for (let kiteIdx = 0; kiteIdx < HAT_KITES.length; kiteIdx++) {
            const wk = grid.transformKite(totXf, HAT_KITES[kiteIdx]);
            const key = wk[0] + ',' + wk[1] + ',' + wk[2];
            if (!kiteLookup.has(key)) {
              kiteLookup.set(key, {
                m0Idx: m0Idx,
                hatIdx: hatIdx,
                kiteIdx: kiteIdx,
                totXf: totXf
              });
            }
          }
        }
      }

      let insideEdges = 0;
      let outsideEdges = 0;

      for (let m0Idx = 0; m0Idx < m0List.length; m0Idx++) {
        const m0 = m0List[m0Idx];
        const hats = BASE_HATS[m0.kind];
        for (let hatIdx = 0; hatIdx < hats.length; hatIdx++) {
          const totXf = grid.composeTransform(m0.xf, hats[hatIdx].xf);
          const invCurHat = grid.invertTransform(totXf);
          for (let kiteIdx = 0; kiteIdx < HAT_KITES.length; kiteIdx++) {
            const localKite = HAT_KITES[kiteIdx];
            const worldKite = grid.transformKite(totXf, localKite);
            const localVertsWorld = grid.kiteVerticesEis(localKite[0], localKite[1], localKite[2])
              .map(function (p) { return grid.applyTransform(totXf, p); });
            const worldKiteVerts = grid.kiteVerticesEis(worldKite[0], worldKite[1], worldKite[2]);
            const row = [null, null, null, null];

            for (let e = 0; e < 4; e++) {
              const a = localVertsWorld[e];
              const b = localVertsWorld[(e + 1) % 4];
              let worldEdge = -1;
              for (let we = 0; we < 4; we++) {
                const qa = worldKiteVerts[we];
                const qb = worldKiteVerts[(we + 1) % 4];
                const sameDir = a[0] === qa[0] && a[1] === qa[1] && b[0] === qb[0] && b[1] === qb[1];
                const oppDir = a[0] === qb[0] && a[1] === qb[1] && b[0] === qa[0] && b[1] === qa[1];
                if (sameDir || oppDir) {
                  worldEdge = we;
                  break;
                }
              }
              const nbWorld = grid.kiteNeighbor(worldKite[0], worldKite[1], worldKite[2], worldEdge);
              const hit = kiteLookup.get(nbWorld[0] + ',' + nbWorld[1] + ',' + nbWorld[2]);
              if (hit) {
                const deltaXf = grid.composeTransform(invCurHat, hit.totXf);
                row[e] = {
                  m0Idx: hit.m0Idx,
                  m0Kind: m0List[hit.m0Idx].kind,
                  hatIdx: hit.hatIdx,
                  kiteIdx: hit.kiteIdx,
                  isSameHat: hit.m0Idx === m0Idx && hit.hatIdx === hatIdx,
                  deltaXf: deltaXf
                };
                insideEdges++;
              } else {
                outsideEdges++;
              }
            }
            kitemap[m1Kind][m0Idx + ',' + hatIdx + ',' + kiteIdx] = row;
          }
        }
      }
      kitemapStats[m1Kind] = { insideEdges: insideEdges, outsideEdges: outsideEdges };
    }

    // 2) Construir metamap[m2Kind]["i1,i0"] -> lista de [altI1, altI0]
    const metamap = {};
    const metamapStats = {};
    for (let ki = 0; ki < KINDS.length; ki++) {
      const m2Kind = KINDS[ki];
      metamap[m2Kind] = {};
      const byWorldChild = new Map();
      const m1List = order2[m2Kind];

      for (let i1 = 0; i1 < m1List.length; i1++) {
        const m1 = m1List[i1];
        const m0List = order1[m1.kind];
        for (let i0 = 0; i0 < m0List.length; i0++) {
          const m0 = m0List[i0];
          const compXf = grid.composeTransform(m1.xf, m0.xf);
          const gk = m0.kind + ':' + grid.xfKey(compXf);
          if (!byWorldChild.has(gk)) byWorldChild.set(gk, []);
          byWorldChild.get(gk).push([i1, i0]);
        }
      }

      let rewriteRulesCount = 0;
      byWorldChild.forEach(function (list) {
        for (let a = 0; a < list.length; a++) {
          const i1 = list[a][0];
          const i0 = list[a][1];
          const alts = list.filter(function (pair) {
            return pair[0] !== i1 || pair[1] !== i0;
          });
          metamap[m2Kind][i1 + ',' + i0] = alts;
          if (alts.length > 0) rewriteRulesCount++;
        }
      });
      metamapStats[m2Kind] = { totalEntries: byWorldChild.size, ambiguousEntries: rewriteRulesCount };
    }

    // 3) Construir parentChoices[childKind] desde los hijos núcleo (partición disjunta 10/1/5/6)
    // con peso estacionario exacto w_{parentKind} por cada ranura padre.
    const parentChoices = { H: [], T: [], P: [], F: [] };
    for (let ki = 0; ki < KINDS.length; ki++) {
      const pKind = KINDS[ki];
      const children = order1[pKind];
      for (let idx = 0; idx < children.length; idx++) {
        const ch = children[idx];
        if (!ch.isCore) continue;
        parentChoices[ch.kind].push({
          parentKind: pKind,
          slotIdx: idx,
          weight: htpf.STATIONARY_WEIGHTS[pKind]
        });
      }
    }

    cachedTables = {
      order1: order1,
      order2: order2,
      kitemap: kitemap,
      metamap: metamap,
      parentChoices: parentChoices,
      stats: {
        kitemap: kitemapStats,
        metamap: metamapStats
      }
    };
    return cachedTables;
  }

  const api = { getTables: getTables };
  const ns = (globalScope.TathamHat = globalScope.TathamHat || {});
  ns.algo2Tables = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
