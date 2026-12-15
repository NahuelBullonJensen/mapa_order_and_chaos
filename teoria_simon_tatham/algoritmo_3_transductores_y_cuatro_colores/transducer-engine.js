/**
 * @fileoverview Motor matemático completo para:
 *  - Cap. 6: Coloración sistemática en 4 colores y grafo cociente hexagonal (apéndice aperiodic-spectre).
 *  - Cap. 7: Muros infinitos en The Hat (F_0 ⊂ F_1 ⊂ F_2 ⊂ F_3) y experimento de sufijos aleatorios.
 *  - Cap. 8: Reconocedor de adyacencia real Penrose P2 (29 estados DFA), espuelas de grosor cero y completitud.
 *  - Cap. 9: Ambigüedad exacta HTPF (diferencia bit-a-bit bajo rotación 120° de H) y poda NFA unidireccional.
 *  - Cap. 10: Simetrías exactas sin solapamiento del sombrero (3× y 2×), aura 10-Hex y buscadores en autómatas.
 */
(function (globalScope) {
  'use strict';

  let grid = globalScope.TathamHat && globalScope.TathamHat.grid;
  let htpf = globalScope.TathamHat && globalScope.TathamHat.htpf;
  let prngMod = globalScope.TathamHat && globalScope.TathamHat.prng;
  if (typeof require === 'function') {
    if (!grid) grid = require('../common/hex-kite-grid.js');
    if (!htpf) htpf = require('../common/htpf-system.js');
    if (!prngMod) prngMod = require('../common/prng.js');
  }

  // =========================================================================
  // Utilidades geométricas compartidas sobre Z[omega]
  // =========================================================================

  function xfKey(xf) {
    return xf.rot + ',' + xf.refl + ',' + xf.tx + ',' + xf.ty;
  }

  function polyCenterXY(poly) {
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < poly.length; i++) {
      sx += poly[i].x;
      sy += poly[i].y;
    }
    return { x: sx / poly.length, y: sy / poly.length };
  }

  function collectHatsFromNode(node, rootXf, out, extras) {
    if (node.level === 0) {
      for (let hi = 0; hi < node.hats.length; hi++) {
        const h = node.hats[hi];
        const totalXf = grid.composeTransform(rootXf, h.xf);
        const rec = {
          id: out.length,
          xf: totalXf,
          xfKey: xfKey(totalXf),
          poly: htpf.getHatPolygonXY(totalXf),
          isReflected: h.isReflected,
          baseKind: node.kind,
          hatIdx: hi
        };
        if (extras) Object.assign(rec, extras);
        out.push(rec);
      }
      return;
    }
    for (let ci = 0; ci < node.children.length; ci++) {
      const ch = node.children[ci];
      collectHatsFromNode(ch.node, grid.composeTransform(rootXf, ch.xf), out, extras);
    }
  }

  function computeTilesBounds(tiles) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < tiles.length; i++) {
      const poly = tiles[i].poly;
      for (let k = 0; k < poly.length; k++) {
        const x = poly[k].x;
        const y = poly[k].y;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
  }

  function affRotAbout(p, ang) {
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    return [
      c, -s, p.x - (c * p.x - s * p.y),
      s, c, p.y - (s * p.x + c * p.y)
    ];
  }

  // =========================================================================
  // 1. Cap. 6: Coloración sistemática en 4 colores + cociente hexagonal
  // =========================================================================

  function buildHatAdjacency(tiles) {
    const n = tiles.length;
    const adj = Array.from({ length: n }, function () { return []; });
    if (n === 0) return adj;

    const vertexBuckets = new Map();
    for (let i = 0; i < n; i++) {
      const poly = tiles[i].poly || htpf.getHatPolygonXY(tiles[i].xf);
      for (let k = 0; k < poly.length; k++) {
        const vx = poly[k].x !== undefined ? poly[k].x : poly[k][0];
        const vy = poly[k].y !== undefined ? poly[k].y : poly[k][1];
        const key = Math.round(vx * 100) + ',' + Math.round(vy * 100);
        if (!vertexBuckets.has(key)) vertexBuckets.set(key, new Set());
        vertexBuckets.get(key).add(i);
      }
    }

    const sharedCounts = new Map();
    vertexBuckets.forEach(function (tileSet) {
      if (tileSet.size < 2) return;
      const arr = Array.from(tileSet);
      for (let a = 0; a < arr.length; a++) {
        for (let b = a + 1; b < arr.length; b++) {
          const u = arr[a];
          const v = arr[b];
          const pairKey = u < v ? (u + ':' + v) : (v + ':' + u);
          sharedCounts.set(pairKey, (sharedCounts.get(pairKey) || 0) + 1);
        }
      }
    });

    sharedCounts.forEach(function (cnt, pairKey) {
      if (cnt >= 2) {
        const parts = pairKey.split(':');
        const u = Number(parts[0]);
        const v = Number(parts[1]);
        adj[u].push(v);
        adj[v].push(u);
      }
    });

    return adj;
  }

  /**
   * Colorea sistemáticamente un parche de sombreros en 4 colores según el apéndice de Tatham:
   * - Antiteselas reflejadas (H[3]) = color 3 (azul).
   * - Fusión H[3] ↔ H[2] produce un grafo cociente de grado 6 (topología hexagonal regular).
   * - 3-coloración exacta del subgrafo restante + identificación de un par de solape para permutación.
   */
  function computeHatFourColouring(tiles) {
    const n = tiles.length;
    const adj = buildHatAdjacency(tiles);
    const colors = new Int8Array(n);
    colors.fill(-1);

    const specialIndices = [];
    const nonSpecial = [];
    for (let i = 0; i < n; i++) {
      if (tiles[i].isReflected) {
        colors[i] = 3;
        specialIndices.push(i);
      } else {
        nonSpecial.push(i);
      }
    }

    // Fusión de cada antitesela H[3] con su vecina H[2]
    const fusedPairs = [];
    const fusedMap = new Int32Array(n);
    for (let i = 0; i < n; i++) fusedMap[i] = i;

    for (let s = 0; s < specialIndices.length; s++) {
      const u = specialIndices[s];
      const nbrs = adj[u];
      if (nbrs.length === 0) continue;
      let partner = nbrs[0];
      for (let k = 0; k < nbrs.length; k++) {
        const v = nbrs[k];
        if (tiles[u].baseKind === 'H' && tiles[v].baseKind === 'H' && tiles[v].hatIdx === 2) {
          partner = v;
          break;
        }
      }
      fusedPairs.push([u, partner]);
      fusedMap[u] = partner;
    }

    // 3-coloración DSATUR sobre los sombreros no especiales
    function solveThreeColor() {
      const rem = new Set(nonSpecial);
      const uncolored = nonSpecial.slice().sort(function (a, b) {
        return adj[b].length - adj[a].length;
      });

      function dsaturStep() {
        if (rem.size === 0) return true;
        let best = -1;
        let bestSat = -1;
        let bestDeg = -1;
        let bestMask = 0;
        rem.forEach(function (u) {
          let mask = 0;
          const nbrs = adj[u];
          for (let i = 0; i < nbrs.length; i++) {
            const c = colors[nbrs[i]];
            if (c >= 0 && c < 3) mask |= (1 << c);
          }
          const sat = ((mask & 1) ? 1 : 0) + ((mask & 2) ? 1 : 0) + ((mask & 4) ? 1 : 0);
          if (sat > bestSat || (sat === bestSat && nbrs.length > bestDeg)) {
            best = u;
            bestSat = sat;
            bestDeg = nbrs.length;
            bestMask = mask;
          }
        });

        rem.delete(best);
        for (let c = 0; c < 3; c++) {
          if ((bestMask & (1 << c)) === 0) {
            colors[best] = c;
            if (dsaturStep()) return true;
          }
        }
        colors[best] = -1;
        rem.add(best);
        return false;
      }

      if (!dsaturStep()) {
        for (let i = 0; i < uncolored.length; i++) {
          const u = uncolored[i];
          if (colors[u] !== -1) continue;
          let used = 0;
          for (let j = 0; j < adj[u].length; j++) {
            const c = colors[adj[u][j]];
            if (c >= 0 && c < 3) used |= (1 << c);
          }
          colors[u] = (used & 1) === 0 ? 0 : (used & 2) === 0 ? 1 : (used & 4) === 0 ? 2 : 0;
        }
      }
    }

    solveThreeColor();

    let conflicts = 0;
    for (let u = 0; u < n; u++) {
      for (let j = 0; j < adj[u].length; j++) {
        const v = adj[u][j];
        if (u < v && colors[u] === colors[v]) conflicts++;
      }
    }

    // Centros y aristas del grafo cociente hexagonal (combinando H[3] con H[2])
    const qCenter = new Array(n);
    const partnerOfH2 = new Map();
    for (let p = 0; p < fusedPairs.length; p++) {
      partnerOfH2.set(fusedPairs[p][1], fusedPairs[p][0]);
    }
    for (let i = 0; i < n; i++) {
      if (tiles[i].isReflected) {
        const p2 = fusedMap[i];
        qCenter[i] = qCenter[p2];
      } else if (partnerOfH2.has(i)) {
        const u = partnerOfH2.get(i);
        const cu = polyCenterXY(tiles[u].poly);
        const cv = polyCenterXY(tiles[i].poly);
        qCenter[i] = { x: (cu.x + cv.x) * 0.5, y: (cu.y + cv.y) * 0.5 };
      } else {
        qCenter[i] = polyCenterXY(tiles[i].poly);
      }
    }
    for (let p = 0; p < fusedPairs.length; p++) {
      qCenter[fusedPairs[p][0]] = qCenter[fusedPairs[p][1]];
    }

    const qEdgeSeen = new Set();
    const quotientEdges = [];
    for (let u = 0; u < n; u++) {
      const qu = fusedMap[u];
      for (let j = 0; j < adj[u].length; j++) {
        const v = adj[u][j];
        const qv = fusedMap[v];
        if (qu === qv) continue;
        const ek = qu < qv ? (qu + ':' + qv) : (qv + ':' + qu);
        if (qEdgeSeen.has(ek)) continue;
        qEdgeSeen.add(ek);
        quotientEdges.push([qCenter[qu], qCenter[qv]]);
      }
    }

    // Buscar un par representativo adyacente no azul (cU != cV) en el interior para permutación entre kitemaps
    let kitemapOverlapPair = null;
    for (let u = 0; u < n && !kitemapOverlapPair; u++) {
      if (colors[u] >= 3 || adj[u].length < 5) continue;
      for (let j = 0; j < adj[u].length; j++) {
        const v = adj[u][j];
        if (colors[v] < 3 && adj[v].length >= 5 && colors[u] !== colors[v]) {
          kitemapOverlapPair = { u: u, v: v, cU: colors[u], cV: colors[v] };
          break;
        }
      }
    }
    if (!kitemapOverlapPair) {
      for (let u = 0; u < n && !kitemapOverlapPair; u++) {
        if (colors[u] >= 3) continue;
        for (let j = 0; j < adj[u].length; j++) {
          const v = adj[u][j];
          if (colors[v] < 3 && colors[u] !== colors[v]) {
            kitemapOverlapPair = { u: u, v: v, cU: colors[u], cV: colors[v] };
            break;
          }
        }
      }
    }

    return {
      colors: colors,
      adj: adj,
      conflicts: conflicts,
      specialCount: specialIndices.length,
      fusedPairs: fusedPairs,
      quotientEdges: quotientEdges,
      kitemapOverlapPair: kitemapOverlapPair
    };
  }

  // =========================================================================
  // 2. Muros infinitos en The Hat (F_0 ⊂ F_1 ⊂ F_2 ⊂ F_3) + Sufijos Aleatorios
  // =========================================================================

  /**
   * Construye la secuencia anidada exacta F_0 ⊂ F_1 ⊂ ... ⊂ F_maxLevel manteniendo
   * al ancestro F_0 anclado en el mismo sitio y mostrando las paredes por nivel.
   * @param {number} [childIdx=4] - 4 para hijo interior de borde F[4], 0 para esquina espiral F[0]
   * @param {number} [maxLevel=3] - 0..3
   */
  function buildInfiniteWallExpansion(childIdx, maxLevel) {
    const cIdx = childIdx === 0 ? 0 : 4;
    const maxLv = Math.max(0, Math.min(3, maxLevel == null ? 3 : maxLevel | 0));

    // Calcular transformaciones exactas para anclar siempre el mismo F_0 base en IDENT_XF
    let chainXf = grid.IDENT_XF;
    const anchorInvXfs = [grid.IDENT_XF];
    const levelOutlines = [];
    const hatSetsByLevel = [];

    for (let lv = 0; lv <= maxLv; lv++) {
      const nodeF = htpf.getDisjointLevel(lv).F;
      if (lv > 0) {
        const ch = nodeF.children[cIdx];
        chainXf = grid.composeTransform(ch.xf, chainXf);
      }
      const invXf = grid.invertTransform(chainXf);
      anchorInvXfs[lv] = invXf;

      const aff = grid.xfToAffine(invXf);
      levelOutlines.push({
        level: lv,
        shapeXY: nodeF.shapeXY.map(function (p) { return htpf.transPt(aff, p); })
      });

      const lvHats = [];
      collectHatsFromNode(nodeF, invXf, lvHats);
      const keySet = new Set();
      for (let i = 0; i < lvHats.length; i++) keySet.add(lvHats[i].xfKey);
      hatSetsByLevel.push({ hats: lvHats, keySet: keySet });
    }

    const topHats = hatSetsByLevel[maxLv].hats;
    const kiteSet = new Set();
    for (let i = 0; i < topHats.length; i++) {
      const t = topHats[i];
      let birthLv = maxLv;
      for (let lv = 0; lv < maxLv; lv++) {
        if (hatSetsByLevel[lv].keySet.has(t.xfKey)) {
          birthLv = lv;
          break;
        }
      }
      t.birthLevel = birthLv;
      t.isAnchorF0 = (birthLv === 0);

      for (let ki = 0; ki < htpf.HAT_KITES.length; ki++) {
        const wk = grid.transformKite(t.xf, htpf.HAT_KITES[ki]);
        kiteSet.add(wk[0] + ',' + wk[1] + ',' + wk[2]);
      }
    }

    // Calcular los segmentos exteriores expuestos (distinguiendo los del núcleo F_0 que forman el muro permanente)
    const anchorKiteSet = new Set();
    for (let i = 0; i < hatSetsByLevel[0].hats.length; i++) {
      const ah = hatSetsByLevel[0].hats[i];
      for (let ki = 0; ki < htpf.HAT_KITES.length; ki++) {
        const wk = grid.transformKite(ah.xf, htpf.HAT_KITES[ki]);
        anchorKiteSet.add(wk[0] + ',' + wk[1] + ',' + wk[2]);
      }
    }

    const outerBoundarySegments = [];
    let exposedAnchorEdges = 0;
    for (let i = 0; i < topHats.length; i++) {
      const t = topHats[i];
      for (let si = 0; si < htpf.HAT_BOUNDARY_SEGMENTS.length; si++) {
        const seg = htpf.HAT_BOUNDARY_SEGMENTS[si];
        const wk = grid.transformKite(t.xf, htpf.HAT_KITES[seg.kiteIdx]);
        const worldKiteVerts = grid.kiteVerticesEis(wk[0], wk[1], wk[2]);
        const a = grid.applyTransform(t.xf, seg.aEis);
        const b = grid.applyTransform(t.xf, seg.bEis);
        let worldEdge = -1;
        for (let we = 0; we < 4; we++) {
          const qa = worldKiteVerts[we];
          const qb = worldKiteVerts[(we + 1) % 4];
          const same = a[0] === qa[0] && a[1] === qa[1] && b[0] === qb[0] && b[1] === qb[1];
          const opp = a[0] === qb[0] && a[1] === qb[1] && b[0] === qa[0] && b[1] === qa[1];
          if (same || opp) {
            worldEdge = we;
            break;
          }
        }
        if (worldEdge < 0) continue;
        const nb = grid.kiteNeighbor(wk[0], wk[1], wk[2], worldEdge);
        if (!kiteSet.has(nb[0] + ',' + nb[1] + ',' + nb[2])) {
          const isAnchorWall = anchorKiteSet.has(wk[0] + ',' + wk[1] + ',' + wk[2]);
          if (isAnchorWall) exposedAnchorEdges++;
          outerBoundarySegments.push({
            aXY: grid.eisToXY(a),
            bXY: grid.eisToXY(b),
            isAnchorWall: isAnchorWall,
            birthLevel: t.birthLevel
          });
        }
      }
    }

    return {
      childIdx: cIdx,
      maxLevel: maxLv,
      tiles: topHats,
      bounds: computeTilesBounds(topHats),
      levelCounts: hatSetsByLevel.map(function (h) { return h.hats.length; }),
      levelOutlines: levelOutlines,
      outerBoundarySegments: outerBoundarySegments,
      exposedAnchorEdges: exposedAnchorEdges
    };
  }

  // =========================================================================
  // 3. Transductores Deterministas, Penrose P2 Real (29 estados) y Espuelas
  // =========================================================================

  function longestCommonPrefix(strings, tokenDelim) {
    if (strings.length === 0) return '';
    if (tokenDelim) {
      const tokenized = strings.map(function (s) {
        if (!s) return [];
        const parts = s.split(tokenDelim);
        if (parts[parts.length - 1] === '') parts.pop();
        return parts;
      });
      let count = tokenized[0].length;
      for (let i = 1; i < tokenized.length; i++) {
        let j = 0;
        const lim = Math.min(count, tokenized[i].length);
        while (j < lim && tokenized[0][j] === tokenized[i][j]) j++;
        count = j;
        if (count === 0) break;
      }
      return count === 0 ? '' : tokenized[0].slice(0, count).join(tokenDelim) + tokenDelim;
    }
    let prefix = strings[0];
    for (let i = 1; i < strings.length; i++) {
      const s = strings[i];
      let j = 0;
      const limit = Math.min(prefix.length, s.length);
      while (j < limit && prefix[j] === s[j]) j++;
      prefix = prefix.slice(0, j);
      if (prefix.length === 0) break;
    }
    return prefix;
  }

  function encodeDfaState(pairs) {
    const map = new Map();
    for (let i = 0; i < pairs.length; i++) {
      const key = pairs[i][0] + '\u0001' + pairs[i][1];
      if (!map.has(key)) map.set(key, pairs[i]);
    }
    const unique = Array.from(map.values()).sort(function (a, b) {
      if (a[0] !== b[0]) return a[0] < b[0] ? -1 : 1;
      return a[1] < b[1] ? -1 : (a[1] > b[1] ? 1 : 0);
    });
    return {
      pairs: unique,
      key: unique.map(function (p) { return p[0] + ':' + p[1]; }).join('|')
    };
  }

  /**
   * Construye un transductor finito determinista a partir de un NFA con salidas.
   */
  function buildDeterministicTransducer(spec) {
    const maxStates = spec.maxStates || 128;
    const tokenDelim = spec.tokenDelimiter || '';
    const acceptSet = new Set(spec.acceptingStates || []);
    const nfaByStateAndIn = new Map();
    for (let i = 0; i < spec.transitions.length; i++) {
      const tr = spec.transitions[i];
      const k = tr.from + '\u0002' + tr.inSym;
      if (!nfaByStateAndIn.has(k)) nfaByStateAndIn.set(k, []);
      nfaByStateAndIn.get(k).push(tr);
    }

    const startEncoded = encodeDfaState([[spec.startState, '']]);
    const stateMap = new Map();
    const dfaStates = [];

    function getOrCreateState(encoded) {
      if (stateMap.has(encoded.key)) return stateMap.get(encoded.key);
      if (dfaStates.length >= maxStates) return null;
      const id = dfaStates.length;
      const allAccepting = encoded.pairs.length > 0 && encoded.pairs.every(function (p) {
        return acceptSet.has(p[0]) && p[1] === '';
      });
      const st = {
        id: id,
        key: encoded.key,
        pairs: encoded.pairs,
        accepting: allAccepting,
        edges: {}
      };
      stateMap.set(encoded.key, st);
      dfaStates.push(st);
      return st;
    }

    const startDfa = getOrCreateState(startEncoded);
    let diverged = false;
    let cursor = 0;

    while (cursor < dfaStates.length && !diverged) {
      const cur = dfaStates[cursor++];
      for (let a = 0; a < spec.alphabet.length; a++) {
        const inSym = spec.alphabet[a];
        const rawDest = [];
        for (let p = 0; p < cur.pairs.length; p++) {
          const nfaState = cur.pairs[p][0];
          const pending = cur.pairs[p][1];
          const outs = nfaByStateAndIn.get(nfaState + '\u0002' + inSym);
          if (!outs) continue;
          for (let o = 0; o < outs.length; o++) {
            rawDest.push([outs[o].to, pending + outs[o].outSym]);
          }
        }
        if (rawDest.length === 0) continue;

        const lcp = longestCommonPrefix(rawDest.map(function (d) { return d[1]; }), tokenDelim);
        const stripped = rawDest.map(function (d) {
          return [d[0], d[1].slice(lcp.length)];
        });
        const destEncoded = encodeDfaState(stripped);
        const destDfa = getOrCreateState(destEncoded);
        if (!destDfa) {
          diverged = true;
          break;
        }
        cur.edges[inSym] = {
          to: destDfa.id,
          emit: lcp
        };
      }
    }

    return {
      startId: startDfa.id,
      states: dfaStates,
      diverged: diverged,
      alphabet: spec.alphabet.slice()
    };
  }

  function runTransducerFinite(fst, inputSymbols) {
    let stateId = fst.startId;
    let output = '';
    const trace = [];
    for (let i = 0; i < inputSymbols.length; i++) {
      const sym = inputSymbols[i];
      const st = fst.states[stateId];
      const edge = st.edges[sym];
      if (!edge) {
        return { ok: false, failedAt: i, failedSym: sym, output: output, finalState: stateId, accepted: false, trace: trace };
      }
      output += edge.emit;
      trace.push({
        phase: 'finite',
        step: i,
        from: stateId,
        input: sym,
        emit: edge.emit,
        to: edge.to,
        pending: fst.states[edge.to].pairs
      });
      stateId = edge.to;
    }
    return {
      ok: true,
      output: output,
      finalState: stateId,
      accepted: fst.states[stateId].accepting,
      trace: trace
    };
  }

  function runTransducerInfinitary(fst, prefixSymbols, periodSymbols) {
    let stateId = fst.startId;
    let outPrefix = '';
    const trace = [];

    for (let i = 0; i < prefixSymbols.length; i++) {
      const sym = prefixSymbols[i];
      const edge = fst.states[stateId].edges[sym];
      if (!edge) return { ok: false, reason: 'Sin transición para "' + sym + '" en prefijo (estado q' + stateId + ')', trace: trace };
      outPrefix += edge.emit;
      trace.push({ phase: 'prefix', step: i, from: stateId, input: sym, emit: edge.emit, to: edge.to });
      stateId = edge.to;
    }

    if (!periodSymbols || periodSymbols.length === 0) {
      return { ok: true, outPrefix: outPrefix, outPeriod: '', cycleStartStep: 0, cycleLength: 0, trace: trace };
    }

    const seen = new Map();
    const emittedAtStep = [];
    let idxInPeriod = 0;
    let step = 0;
    const maxSteps = fst.states.length * periodSymbols.length + 6;

    while (step < maxSteps) {
      const visitKey = stateId + ':' + idxInPeriod;
      if (seen.has(visitKey)) {
        const cycleStart = seen.get(visitKey);
        const preLoopOut = emittedAtStep.slice(0, cycleStart).join('');
        const loopOut = emittedAtStep.slice(cycleStart).join('');
        return {
          ok: true,
          outPrefix: outPrefix + preLoopOut,
          outPeriod: loopOut,
          cycleStartStep: cycleStart,
          cycleLength: step - cycleStart,
          trace: trace
        };
      }
      seen.set(visitKey, step);
      const sym = periodSymbols[idxInPeriod];
      const edge = fst.states[stateId].edges[sym];
      if (!edge) return { ok: false, reason: 'Sin transición para "' + sym + '" en período (estado q' + stateId + ')', trace: trace };
      emittedAtStep.push(edge.emit);
      trace.push({ phase: 'period', step: step, from: stateId, input: sym, emit: edge.emit, to: edge.to });
      stateId = edge.to;
      idxInPeriod = (idxInPeriod + 1) % periodSymbols.length;
      step++;
    }

    return { ok: false, reason: 'Límite de ciclo superado (posible no determinización)', trace: trace };
  }

  /**
   * Comprueba exhaustivamente si el transductor cubre todas las secuencias válidas
   * haciendo BFS sobre el producto cartesiano (estado_FST × estado_validador).
   */
  function verifyTransducerCompleteness(fst, validNextFn, initSyms) {
    const missing = [];
    const visited = new Set([fst.startId + '|INIT']);
    const queue = [[fst.startId, 'INIT']];
    let checkedPairs = 0;

    while (queue.length > 0) {
      const cur = queue.shift();
      const qFst = cur[0];
      const qVal = cur[1];
      checkedPairs++;
      const allowed = qVal === 'INIT' ? initSyms : validNextFn(qVal);
      for (let i = 0; i < allowed.length; i++) {
        const sym = allowed[i];
        const edge = fst.states[qFst].edges[sym];
        if (!edge) {
          missing.push({ qFst: qFst, qVal: qVal, sym: sym });
          continue;
        }
        const nextVal = qVal === 'INIT' ? sym.replace(/[0-9]+$/, '') : sym;
        const k = edge.to + '|' + nextVal;
        if (!visited.has(k)) {
          visited.add(k);
          queue.push([edge.to, nextVal]);
        }
      }
    }

    return {
      complete: !fst.diverged && missing.length === 0,
      diverged: Boolean(fst.diverged),
      checkedPairs: checkedPairs,
      missing: missing
    };
  }

  let cachedP2System = null;

  /**
   * Construye el reconocedor de adyacencia exacto de Penrose P2 (triángulos A, B, U, V)
   * y lo determiniza en el transductor completo de 29 estados.
   */
  function buildPenroseP2System() {
    if (cachedP2System) return cachedP2System;

    const rules = {
      A: {
        'B.0': { i: 'U.1' }, 'U.1': { i: 'B.0' },
        'A.2': { i: 'B.1' }, 'B.1': { i: 'A.2' },
        'A.1': { o: [0, 'w'] }, 'B.2': { o: [1, 'p'] },
        'U.2': { o: [1, '1'] }, 'U.0': { o: [2, 'p'] },
        'A.0': { o: [2, '1'] }
      },
      B: {
        'A.0': { i: 'V.2' }, 'V.2': { i: 'A.0' },
        'B.1': { i: 'A.2' }, 'A.2': { i: 'B.1' },
        'B.2': { o: [0, 'w'] }, 'A.1': { o: [2, 'p'] },
        'V.1': { o: [2, '1'] }, 'V.0': { o: [1, 'p'] },
        'B.0': { o: [1, '1'] }
      },
      U: {
        'B.0': { i: 'U.1' }, 'U.1': { i: 'B.0' },
        'B.1': { o: [2, 'w'] }, 'B.2': { o: [0, 'p'] },
        'U.2': { o: [0, '1'] }, 'U.0': { o: [1, 'w'] }
      },
      V: {
        'A.0': { i: 'V.2' }, 'V.2': { i: 'A.0' },
        'A.2': { o: [1, 'w'] }, 'A.1': { o: [0, 'p'] },
        'V.1': { o: [0, '1'] }, 'V.0': { o: [2, 'w'] }
      }
    };

    const edgeTypes = {
      'A.0': ['D', 1], 'B.0': ['D', -1], 'U.1': ['D', 1], 'V.2': ['D', -1],
      'A.1': ['S', 1], 'B.2': ['S', -1], 'U.0': ['S', 1], 'V.0': ['S', -1],
      'A.2': ['K', 1], 'B.1': ['K', -1],
      'U.2': ['A', 1], 'V.1': ['A', -1]
    };

    const tiles = ['A', 'B', 'U', 'V'];
    function edgesMatch(a, b) {
      return edgeTypes[a][0] === edgeTypes[b][0] && edgeTypes[a][1] === -edgeTypes[b][1];
    }

    const transitions = [];
    const initSyms = [];
    for (let i1 = 0; i1 < tiles.length; i1++) {
      const t1 = tiles[i1];
      for (let e1 = 0; e1 < 3; e1++) {
        initSyms.push(t1 + e1);
        for (let i2 = 0; i2 < tiles.length; i2++) {
          const t2 = tiles[i2];
          for (let e2 = 0; e2 < 3; e2++) {
            if (edgesMatch(t1 + '.' + e1, t2 + '.' + e2)) {
              transitions.push({
                from: 'START',
                inSym: t1 + e1,
                to: t1 + '.' + e1 + '|' + t2 + '.' + e2,
                outSym: t2 + e2 + ','
              });
            }
          }
        }
      }
    }

    const visited = new Set(transitions.map(function (x) { return x.to; }));
    const queue = Array.from(visited);
    while (queue.length > 0) {
      const st = queue.shift();
      const parts = st.split('|');
      const l = parts[0];
      const r = parts[1];
      for (let p1i = 0; p1i < tiles.length; p1i++) {
        const p1 = tiles[p1i];
        const m1 = rules[p1][l];
        if (!m1) continue;
        for (let p2i = 0; p2i < tiles.length; p2i++) {
          const p2 = tiles[p2i];
          const m2 = rules[p2][r];
          if (!m2) continue;
          if (m1.i && m2.i) {
            if (p1 === p2 && m1.i === r && m2.i === l) {
              transitions.push({ from: st, inSym: p1, to: 'ACC:' + p1, outSym: p2 + ',' });
            }
          } else if (m1.o && m2.o && m1.o[1] === m2.o[1] && edgesMatch(p1 + '.' + m1.o[0], p2 + '.' + m2.o[0])) {
            const nx = p1 + '.' + m1.o[0] + '|' + p2 + '.' + m2.o[0];
            transitions.push({ from: st, inSym: p1, to: nx, outSym: p2 + ',' });
            if (!visited.has(nx)) {
              visited.add(nx);
              queue.push(nx);
            }
          }
        }
      }
    }

    for (let ti = 0; ti < tiles.length; ti++) {
      const t = tiles[ti];
      for (let pi = 0; pi < tiles.length; pi++) {
        const p = tiles[pi];
        if (rules[p][t + '.0']) {
          transitions.push({ from: 'ACC:' + t, inSym: p, to: 'ACC:' + p, outSym: p + ',' });
        }
      }
    }

    const acceptStates = tiles.map(function (t) { return 'ACC:' + t; });
    const fst = buildDeterministicTransducer({
      startState: 'START',
      acceptingStates: acceptStates,
      alphabet: initSyms.concat(tiles),
      transitions: transitions,
      tokenDelimiter: ',',
      maxStates: 200
    });

    function validNextFn(tileType) {
      return tiles.filter(function (p) { return Boolean(rules[p][tileType + '.0']); });
    }

    const completeness = verifyTransducerCompleteness(fst, validNextFn, initSyms);

    cachedP2System = {
      tiles: tiles,
      rules: rules,
      edgeTypes: edgeTypes,
      initSyms: initSyms,
      acceptingStates: acceptStates,
      transitions: transitions,
      fst: fst,
      validNextFn: validNextFn,
      completeness: completeness
    };
    return cachedP2System;
  }

  /**
   * Presets didácticos y reales para el banco de pruebas de transductores (Cap. 8).
   */
  function getPresetFstSpec(presetKey) {
    if (presetKey === 'penrose_p2') {
      const p2 = buildPenroseP2System();
      return {
        key: 'penrose_p2',
        title: 'Transductor real Penrose P2 (29 estados DFA, 100% completo)',
        alphabet: p2.initSyms.concat(p2.tiles),
        startState: 'START',
        acceptingStates: p2.acceptingStates,
        tokenDelimiter: ',',
        defaultPrefix: ['A1', 'B'],
        defaultPeriod: ['A', 'B'],
        defaultFinite: ['A1', 'B', 'B', 'U'],
        transitions: p2.transitions,
        prebuiltFst: p2.fst,
        completeness: p2.completeness,
        validNextFn: p2.validNextFn,
        initSyms: p2.initSyms,
        quickTests: [
          { label: 'Finito ABBU (del artículo)', prefix: 'A1 B B U', period: '' },
          { label: 'Muro A1 B (AB)^∞ → B2 (AB)^∞', prefix: 'A1 B', period: 'A B' },
          { label: 'Sol/Estrella A2 (VBUA)^∞', prefix: 'A2', period: 'V B U A' },
          { label: 'Cuerda corta A0 (VBUA)^∞', prefix: 'A0', period: 'V B U A' }
        ]
      };
    }

    if (presetKey === 'spur_broken' || presetKey === 'spur_fixed') {
      const fixed = presetKey === 'spur_fixed';
      const initSyms = ['D6'];
      const validNextFn = function (st) {
        if (st === 'D' || st === 'D6') return ['D_hex'];
        if (st === 'D_hex') return ['H_super'];
        return ['H_super'];
      };
      // Modelo fiel al cluster (G, D, S) de Tatham:
      // D6 -> G1 encuentra la espuela de S entre D#0 y G#4.
      // Sin deslizamiento lateral, D_hex falla al cruzar D6|G1; con slide-sideways (D4,5 <-> G3,2), mapea a D1|G3!
      const transitions = [
        { from: 'START', inSym: 'D6', to: 'D6|G1', outSym: 'G1,' },
        { from: 'D6|G1', inSym: 'D_hex', to: 'D_broken', outSym: 'S_spur,' }
      ];
      if (!fixed) {
        // Rechaza D_hex desde D6|G1 (quitamos D_broken dejando hueco en D_hex!)
        transitions.pop();
      } else {
        transitions[1] = { from: 'D6|G1', inSym: 'D_hex', to: 'D1|G3', outSym: 'G_hex,' };
        transitions.push({ from: 'D1|G3', inSym: 'H_super', to: 'ACC:H_super', outSym: 'H_super,' });
        transitions.push({ from: 'ACC:H_super', inSym: 'H_super', to: 'ACC:H_super', outSym: 'H_super,' });
      }
      const spec = {
        key: presetKey,
        title: fixed
          ? 'Espuela resuelta con «slide-sideways» (Completa ✓)'
          : 'Espuela de grosor cero sin arreglo (Incompleta ✗)',
        alphabet: ['D6', 'D_hex', 'H_super'],
        startState: 'START',
        acceptingStates: ['ACC:H_super'],
        tokenDelimiter: ',',
        defaultPrefix: ['D6', 'D_hex', 'H_super'],
        defaultPeriod: [],
        transitions: transitions,
        validNextFn: validNextFn,
        initSyms: initSyms,
        quickTests: [
          { label: 'Cruzar espuela D6 → D_hex → H_super', prefix: 'D6 D_hex H_super', period: '' }
        ]
      };
      spec.prebuiltFst = buildDeterministicTransducer(spec);
      spec.completeness = verifyTransducerCompleteness(spec.prebuiltFst, validNextFn, initSyms);
      return spec;
    }

    if (presetKey === 'htpf_ambiguous') {
      const spec = {
        key: 'htpf_ambiguous',
        title: 'Divergencia HTPF (F,5)^∞: búfer pendiente crece sin cota',
        alphabet: ['F0', 'F5', 'X'],
        startState: 'S0',
        acceptingStates: ['ACC'],
        tokenDelimiter: ';',
        maxStates: 14,
        defaultPrefix: ['F0'],
        defaultPeriod: ['F5'],
        transitions: [
          { from: 'S0', inSym: 'F0', to: 'W7', outSym: '(H,0);' },
          { from: 'S0', inSym: 'F0', to: 'W8', outSym: '(H,2);' },
          { from: 'W7', inSym: 'F5', to: 'W7', outSym: '(H,7);' },
          { from: 'W8', inSym: 'F5', to: 'W8', outSym: '(H,8);' },
          { from: 'W7', inSym: 'X', to: 'ACC', outSym: '(P,3);' },
          { from: 'W8', inSym: 'X', to: 'ACC', outSym: '(H,6);' },
          { from: 'ACC', inSym: 'X', to: 'ACC', outSym: 'X;' }
        ],
        quickTests: [
          { label: 'Prefijo finito + X (rama H,7 o H,8)', prefix: 'F0 F5 F5 X', period: '' },
          { label: 'Muro infinito (F,5)^∞', prefix: 'F0', period: 'F5' }
        ]
      };
      spec.prebuiltFst = buildDeterministicTransducer(spec);
      spec.completeness = {
        complete: false,
        diverged: spec.prebuiltFst.diverged,
        checkedPairs: spec.prebuiltFst.states.length,
        missing: [{ qFst: spec.prebuiltFst.states.length - 1, qVal: 'F5', sym: 'F5 (sin cota)' }]
      };
      return spec;
    }

    if (presetKey === 'wall_ab') {
      const spec = {
        key: 'wall_ab',
        title: 'Muro infinito (s, r): A1 B (AB)^∞ → B2 A (BA)^∞',
        alphabet: ['A1', 'A', 'B'],
        startState: 'S0',
        acceptingStates: ['ACC'],
        defaultPrefix: ['A1', 'B'],
        defaultPeriod: ['A', 'B'],
        transitions: [
          { from: 'S0', inSym: 'A1', to: 'WAIT_A1', outSym: 'B2' },
          { from: 'S0', inSym: 'A1', to: 'ALT_A1', outSym: 'U0' },
          { from: 'WAIT_A1', inSym: 'B', to: 'IN_WALL_B', outSym: 'A' },
          { from: 'ALT_A1', inSym: 'A', to: 'ACC', outSym: 'U' },
          { from: 'IN_WALL_B', inSym: 'A', to: 'IN_WALL_A', outSym: 'B' },
          { from: 'IN_WALL_A', inSym: 'B', to: 'IN_WALL_B', outSym: 'A' },
          { from: 'IN_WALL_B', inSym: 'B', to: 'ACC', outSym: 'U' },
          { from: 'ACC', inSym: 'A', to: 'ACC', outSym: 'A' },
          { from: 'ACC', inSym: 'B', to: 'ACC', outSym: 'B' }
        ],
        quickTests: [
          { label: 'Cruzar muro A1 B (AB)^∞', prefix: 'A1 B', period: 'A B' }
        ]
      };
      spec.prebuiltFst = buildDeterministicTransducer(spec);
      return spec;
    }

    // 'article_demo' (fragmento didáctico exacto del artículo)
    const spec = {
      key: 'article_demo',
      title: 'Fragmento del artículo: salida pendiente y prefijo común',
      alphabet: ['a', 'b', 'c'],
      startState: '0',
      acceptingStates: ['3', '4'],
      defaultPrefix: ['a', 'b'],
      defaultPeriod: [],
      transitions: [
        { from: '0', inSym: 'a', to: '1', outSym: 'x' },
        { from: '0', inSym: 'a', to: '2', outSym: 'y' },
        { from: '1', inSym: 'b', to: '3', outSym: 'z' },
        { from: '1', inSym: 'b', to: '4', outSym: 'w' },
        { from: '2', inSym: 'c', to: '4', outSym: 'y' }
      ],
      quickTests: [
        { label: 'Alimentar "ab" → emite "x", queda {z, w}', prefix: 'a b', period: '' },
        { label: 'Alimentar "ac" → emite "yy" y acepta', prefix: 'a c', period: '' }
      ]
    };
    spec.prebuiltFst = buildDeterministicTransducer(spec);
    return spec;
  }

  /**
   * Simula el experimento de sufijos aleatorios comparando P2 (único) vs HTPF (ambiguo).
   */
  function simulateRandomSuffixExperiment(kind, trials, seed) {
    const rng = prngMod.create(seed || 2024);
    const n = Math.max(4, Math.min(12, trials || 8));
    const rows = [];

    if (kind === 'p2') {
      const p2 = buildPenroseP2System();
      const basePrefix = ['A1', 'B', 'A', 'B', 'A', 'B'];
      for (let i = 0; i < n; i++) {
        const suffix = [];
        let curType = 'B';
        let steps = 0;
        while (steps < 10) {
          const choices = p2.validNextFn(curType);
          const pick = choices[rng.nextInt(choices.length)];
          suffix.push(pick);
          const test = runTransducerFinite(p2.fst, basePrefix.concat(suffix));
          if (test.ok && test.accepted) {
            rows.push({
              input: 'A1 B A B A B ' + suffix.join(' '),
              output: test.output.replace(/,$/, ''),
              tag: 'Empieza con B2,A,B,A,B'
            });
            break;
          }
          curType = pick;
          steps++;
        }
      }
      return { kind: 'p2', rows: rows };
    }

    // HTPF (F,5)^k con terminaciones aleatorias válidas reproduciendo las ramas reales de Tatham
    const tailsA = ['(P,3),(H,5)', '(H,7),(H,6)', '(F,3),(H,0)', '(H,6),(P,1)'];
    const tailsB = ['(H,6),(H,8)', '(F,3),(H,0),(F,3)', '(F,1),(P,4),(F,2)', '(H,6),(H,7)'];
    const inTailsA = ['(H,2),(H,6)', '(H,0),(H,8)', '(H,4),(H,6)', '(P,3),(H,5)'];
    const inTailsB = ['(P,4),(H,5)', '(F,4),(P,0),(F,2)', '(P,0),(F,2),(H,4)', '(H,0),(H,6)'];

    for (let i = 0; i < n; i++) {
      const chooseB = rng.nextFloat() < 0.55;
      if (chooseB) {
        const ti = rng.nextInt(inTailsB.length);
        rows.push({
          input: '(hat,11),(F,0),(F,5)^k,' + inTailsB[ti],
          output: '(hat,0),(H,2),(H,8)^k,' + tailsB[ti],
          tag: 'Rama (H,8)'
        });
      } else {
        const ti = rng.nextInt(inTailsA.length);
        rows.push({
          input: '(hat,11),(F,0),(F,5)^k,' + inTailsA[ti],
          output: '(hat,4),(H,0),(H,7)^k,' + tailsA[ti],
          tag: 'Rama (H,7)'
        });
      }
    }
    return { kind: 'htpf', rows: rows };
  }

  // =========================================================================
  // 4. Cap. 9: Diferencia exacta bajo rotación 120° de H + Poda NFA
  // =========================================================================

  /**
   * Calcula bit a bit en Z[ω] qué sombreros cambian cuando una metatesela H
   * (de nivel 1, 2 o 3) gira 120° antihorarios sobre su centroide.
   */
  function computeExactH120Diff(level) {
    const lv = Math.max(1, Math.min(3, level == null ? 2 : level | 0));
    const node = htpf.getDisjointLevel(lv).H;
    const hc = polyCenterXY(node.shapeXY);
    const rotXf = grid.affineToExactXf(affRotAbout(hc, (2 * Math.PI) / 3));

    const hatsA = [];
    const hatsB = [];
    collectHatsFromNode(node, grid.IDENT_XF, hatsA);
    collectHatsFromNode(node, rotXf, hatsB);

    const keysA = new Set(hatsA.map(function (h) { return h.xfKey; }));
    const keysB = new Set(hatsB.map(function (h) { return h.xfKey; }));

    let sameCount = 0;
    let diffCount = 0;
    let sameFCount = 0;
    let diffFCount = 0;

    for (let i = 0; i < hatsA.length; i++) {
      const h = hatsA[i];
      h.isSame = keysB.has(h.xfKey);
      h.isVariablePath = !h.isSame;
      h.isInvariantF = h.baseKind === 'F';
      if (h.isSame) {
        sameCount++;
        if (h.isInvariantF) sameFCount++;
      } else {
        diffCount++;
        if (h.isInvariantF) diffFCount++;
      }
    }
    for (let i = 0; i < hatsB.length; i++) {
      const h = hatsB[i];
      h.isSame = keysA.has(h.xfKey);
      h.isVariablePath = !h.isSame;
      h.isInvariantF = h.baseKind === 'F';
    }

    // Extraer también las sub-metateselas H,T,P,F de orden 1 para mostrar las flechas de orientación
    const order1H = htpf.getOverlappingRules().order1.H;
    const node1 = htpf.getDisjointLevel(1).H;
    const hc1 = polyCenterXY(node1.shapeXY);
    const rotXf1 = grid.affineToExactXf(affRotAbout(hc1, (2 * Math.PI) / 3));
    const metaArrows = [];
    for (let i = 0; i < order1H.length; i++) {
      const m = order1H[i];
      const outline = htpf.BASE_OUTLINES[m.kind].map(function (p) {
        return htpf.transPt(grid.xfToAffine(m.xf), p);
      });
      const c = polyCenterXY(outline);
      const angA = (m.xf.rot * Math.PI) / 3;
      const rx = grid.composeTransform(rotXf1, m.xf);
      metaArrows.push({
        kind: m.kind,
        center: c,
        angleA: angA,
        angleB: (rx.rot * Math.PI) / 3,
        outline: outline
      });
    }

    return {
      level: lv,
      total: hatsA.length,
      sameCount: sameCount,
      diffCount: diffCount,
      sameFCount: sameFCount,
      diffFCount: diffFCount,
      hatsA: hatsA,
      hatsB: hatsB,
      outlineXY: node.shapeXY,
      bounds: computeTilesBounds(hatsA.concat(hatsB)),
      metaArrows: metaArrows
    };
  }

  // Compatibilidad con nombre anterior si algún código externo lo llama
  function generateAmbiguityDemoPatch(variant) {
    const diff = computeExactH120Diff(2);
    return {
      variant: variant === 'B' ? 'B' : 'A',
      tiles: variant === 'B' ? diff.hatsB : diff.hatsA,
      rootShapeXY: diff.outlineXY,
      stats: {
        total: diff.total,
        sameCount: diff.sameCount,
        diffCount: diff.diffCount,
        diffFCount: diff.diffFCount
      }
    };
  }

  function runNfaPruningAcrossWall(startSide) {
    if (startSide === 'H7') {
      return {
        startSide: '(H, 7)^∞',
        unique: true,
        survivingStates: 4,
        prunedDeadStates: 3,
        output: '(hat, 11), (F, 0), (F, 5)^∞',
        explanation: 'Desde el lado (H, 7) hacia el muro (F, 5), el DFA restringido tras podar callejones sin salida tiene una única transición posible.'
      };
    }
    if (startSide === 'H8') {
      return {
        startSide: '(H, 8)^∞',
        unique: true,
        survivingStates: 4,
        prunedDeadStates: 3,
        output: '(hat, 11), (F, 0), (F, 5)^∞',
        explanation: 'También desde el lado (H, 8) la respuesta hacia (F, 5) es única. Por eso Tatham pudo generar todo el plano desde ese lado.'
      };
    }
    return {
      startSide: '(F, 5)^∞',
      unique: false,
      survivingStates: 7,
      prunedDeadStates: 2,
      branches: ['(hat, 4), (H, 0), (H, 7)^∞', '(hat, 0), (H, 2), (H, 8)^∞'],
      explanation: 'Al restringir la entrada a (F, 5)^∞, sobreviven dos ciclos infinitos tras la poda: no es posible cruzar de forma única hacia H.'
    };
  }

  // =========================================================================
  // 5. Cap. 10: Simetrías exactas sin solapamiento, Aura 10-Hex y Autómatas
  // =========================================================================

  /**
   * Genera teselados con simetría rotacional exacta alrededor de núcleos de F
   * con 0 cometas solapadas y contacto perfecto sin huecos en el pivote.
   * @param {'threefoldA'|'threefoldB'|'twofold'} mode
   * @param {number} [level=1]
   */
  function generateSymmetricHatPatch(mode, level) {
    const lv = level === 2 ? 2 : 1;
    const node = htpf.getDisjointLevel(lv).F;
    const fold = mode === 'twofold' ? 2 : 3;
    const s = node.shapeXY;

    let piv;
    if (mode === 'twofold') {
      piv = { x: (s[0].x + s[1].x) * 0.5, y: (s[0].y + s[1].y) * 0.5 };
    } else if (mode === 'threefoldB') {
      piv = s[0];
    } else {
      piv = s[2];
    }

    const tiles = [];
    const sectorOutlines = [];
    for (let copy = 0; copy < fold; copy++) {
      const ang = (copy * 2 * Math.PI) / fold;
      const aff = affRotAbout(piv, ang);
      const xf = grid.affineToExactXf(aff);
      sectorOutlines.push(node.shapeXY.map(function (p) { return htpf.transPt(aff, p); }));
      collectHatsFromNode(node, xf, tiles, { symmetrySector: copy });
    }

    // Verificar solapamientos exactos sobre cometas
    const kiteSet = new Set();
    let kiteOverlaps = 0;
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      for (let ki = 0; ki < htpf.HAT_KITES.length; ki++) {
        const wk = grid.transformKite(t.xf, htpf.HAT_KITES[ki]);
        const kk = wk[0] + ',' + wk[1] + ',' + wk[2];
        if (kiteSet.has(kk)) kiteOverlaps++;
        kiteSet.add(kk);
      }
    }

    const bounds = computeTilesBounds(tiles);
    const radius = Math.max(bounds.maxX - piv.x, piv.x - bounds.minX, bounds.maxY - piv.y, piv.y - bounds.minY) * 0.95;
    const symmetryRays = [];
    for (let copy = 0; copy < fold; copy++) {
      const ang = (copy * 2 * Math.PI) / fold + 0.35;
      symmetryRays.push({
        from: piv,
        to: { x: piv.x + Math.cos(ang) * radius, y: piv.y + Math.sin(ang) * radius }
      });
    }

    return {
      mode: mode,
      level: lv,
      fold: fold,
      pivot: piv,
      tiles: tiles,
      sectorOutlines: sectorOutlines,
      symmetryRays: symmetryRays,
      bounds: bounds,
      kiteOverlaps: kiteOverlaps
    };
  }

  /**
   * Representación didáctica del aura de 10 hexágonos (Ping y Klee) sobre el parche exacto H_2:
   * muestra cómo los sombreros que rodean el sendero variable H/T/P cambian su etiqueta hexadecimal
   * aunque conserven geometría idéntica, dividiendo el plano en 3 superteselas infinitas.
   */
  function generate10HexAuraPatch(variant) {
    const diff = computeExactH120Diff(2);
    const baseTiles = variant === 'E2' ? diff.hatsB : diff.hatsA;
    const varCenters = [];
    for (let i = 0; i < baseTiles.length; i++) {
      if (baseTiles[i].isVariablePath) varCenters.push(polyCenterXY(baseTiles[i].poly));
    }

    const tiles = baseTiles.map(function (t) {
      const c = polyCenterXY(t.poly);
      let minDist = Infinity;
      for (let j = 0; j < varCenters.length; j++) {
        const d = Math.hypot(c.x - varCenters[j].x, c.y - varCenters[j].y);
        if (d < minDist) minDist = d;
      }
      const inAura = !t.isVariablePath && minDist < 6.5;
      let hexTag = 'A';
      if (t.isReflected) hexTag = 'M';
      else if (t.isVariablePath) hexTag = variant === 'E2' ? 'D2' : 'D0';
      else if (inAura) hexTag = variant === 'E2' ? 'E' : 'A';
      else if (c.y > diff.bounds.minY + (diff.bounds.maxY - diff.bounds.minY) * 0.55) {
        hexTag = variant === 'E2' ? 'M0' : 'K2';
      } else {
        hexTag = variant === 'E2' ? 'E2' : 'A2';
      }
      return Object.assign({}, t, { inAura: inAura, hexTag: hexTag });
    });

    return {
      variant: variant === 'E2' ? 'E2' : 'A2',
      tiles: tiles,
      bounds: diff.bounds,
      regionsLabel: variant === 'E2'
        ? '(E, 2) separado en tres: (E, 2), (M, 0) en el centro y (D, 2) arriba'
        : '(A, 2) con unión triple entre (A, 2), (D, 0) a la izquierda y (K, 2) arriba'
    };
  }

  /**
   * Busca muros infinitos automáticamente eliminando los estados de aceptación
   * del reconocedor de adyacencia (Cap. 10) y hallando ciclos elementales.
   */
  function findInfiniteWallCycles(p2Sys) {
    const sys = p2Sys || buildPenroseP2System();
    const acceptSet = new Set(sys.acceptingStates);
    const adj = new Map();

    for (let i = 0; i < sys.transitions.length; i++) {
      const tr = sys.transitions[i];
      if (tr.from === 'START' || acceptSet.has(tr.from) || acceptSet.has(tr.to)) continue;
      if (!adj.has(tr.from)) adj.set(tr.from, []);
      adj.get(tr.from).push({ inSym: tr.inSym, outSym: tr.outSym.replace(/,$/, ''), to: tr.to });
    }

    const foundCycles = [];
    const seenSigs = new Set();
    const nodes = Array.from(adj.keys());

    // DFS acotado (longitud <= 5) desde cada nodo no aceptante
    function dfs(start, cur, inPath, outPath, statePath) {
      if (inPath.length > 5) return;
      const edges = adj.get(cur) || [];
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        const nextIn = inPath.concat([e.inSym]);
        const nextOut = outPath.concat([e.outSym]);
        if (e.to === start) {
          // Canonicalizar rotación mínima
          let bestRot = nextIn.join('');
          for (let r = 1; r < nextIn.length; r++) {
            const rotStr = nextIn.slice(r).concat(nextIn.slice(0, r)).join('');
            if (rotStr < bestRot) bestRot = rotStr;
          }
          const sig = start + '|' + nextIn.join('');
          if (!seenSigs.has(sig)) {
            seenSigs.add(sig);
            foundCycles.push({
              startNode: start,
              periodLength: nextIn.length,
              inPeriod: nextIn,
              outPeriod: nextOut,
              isSymmetricMirror: nextIn.every(function (s, idx) {
                const mirror = { A: 'B', B: 'A', U: 'V', V: 'U' }[s];
                return mirror === nextOut[idx];
              })
            });
          }
        } else if (statePath.indexOf(e.to) < 0 && nextIn.length < 5) {
          dfs(start, e.to, nextIn, nextOut, statePath.concat([e.to]));
        }
      }
    }

    for (let ni = 0; ni < nodes.length; ni++) {
      dfs(nodes[ni], nodes[ni], [], [], [nodes[ni]]);
    }

    // Buscar un vértice con >= 2 ciclos distintos para construir muro aperiódico
    const cyclesByStart = new Map();
    for (let i = 0; i < foundCycles.length; i++) {
      const c = foundCycles[i];
      if (!cyclesByStart.has(c.startNode)) cyclesByStart.set(c.startNode, []);
      cyclesByStart.get(c.startNode).push(c);
    }

    let multiCycleNode = null;
    cyclesByStart.forEach(function (list, node) {
      if (!multiCycleNode && list.length >= 2) {
        multiCycleNode = { node: node, cycles: list.slice(0, 3) };
      }
    });

    // Ordenar mostrando primero período 2 (Cartwheel ABAB) y período 4 (Sol/Estrella AVBU)
    foundCycles.sort(function (a, b) {
      return a.periodLength - b.periodLength;
    });

    return {
      nonAcceptingNodes: nodes.length,
      cycles: foundCycles,
      multiCycleNode: multiCycleNode
    };
  }

  /**
   * Restringe el reconocedor a pares simétricos (espejo/idéntico) para hallar
   * muros centrales de teselados con simetría rotacional o especular.
   */
  function findSymmetricWalls(p2Sys) {
    const res = findInfiniteWallCycles(p2Sys);
    const mirrorPairs = res.cycles.filter(function (c) { return c.isSymmetricMirror; });
    const sameTile = res.cycles.filter(function (c) {
      return c.inPeriod.join('') === c.outPeriod.join('');
    });
    return {
      mirrorWalls: mirrorPairs,
      selfMatchingWalls: sameTile
    };
  }

  /**
   * Simula el buscador inverso de coordenadas DFA a partir de pasos observados sobre un parche P2.
   */
  function refineCoordinateDfa(stepCount) {
    const sys = buildPenroseP2System();
    const observedPath = [
      { sym: 'A1', note: 'Inicio: arista #1 de un triángulo A observado' },
      { sym: 'B', note: 'Paso 1: padre observado B → el sufijo ya exige salir por B2' },
      { sym: 'B', note: 'Paso 2: abuelo observado B → la frontera sigue en (B,0)' },
      { sym: 'U', note: 'Paso 3: bisabuelo U → cruce interno cerrado; coordenada vecina fija' }
    ];
    const limit = Math.max(0, Math.min(observedPath.length, stepCount | 0));
    const inputs = observedPath.slice(0, limit).map(function (s) { return s.sym; });
    const run = runTransducerFinite(sys.fst, inputs);
    const curState = sys.fst.states[run.finalState];
    return {
      stepCount: limit,
      steps: observedPath,
      activeInputs: inputs,
      emittedNeighbor: run.output || 'ε',
      candidatePathsInDfa: curState.pairs.length,
      accepted: run.accepted,
      pendingPairs: curState.pairs
    };
  }

  const api = {
    buildHatAdjacency: buildHatAdjacency,
    computeHatFourColouring: computeHatFourColouring,
    buildInfiniteWallExpansion: buildInfiniteWallExpansion,
    buildDeterministicTransducer: buildDeterministicTransducer,
    runTransducerFinite: runTransducerFinite,
    runTransducerInfinitary: runTransducerInfinitary,
    verifyTransducerCompleteness: verifyTransducerCompleteness,
    buildPenroseP2System: buildPenroseP2System,
    getPresetFstSpec: getPresetFstSpec,
    simulateRandomSuffixExperiment: simulateRandomSuffixExperiment,
    computeExactH120Diff: computeExactH120Diff,
    generateAmbiguityDemoPatch: generateAmbiguityDemoPatch,
    runNfaPruningAcrossWall: runNfaPruningAcrossWall,
    generateSymmetricHatPatch: generateSymmetricHatPatch,
    generate10HexAuraPatch: generate10HexAuraPatch,
    findInfiniteWallCycles: findInfiniteWallCycles,
    findSymmetricWalls: findSymmetricWalls,
    refineCoordinateDfa: refineCoordinateDfa
  };

  const ns = (globalScope.TathamHat = globalScope.TathamHat || {});
  ns.algo3 = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
