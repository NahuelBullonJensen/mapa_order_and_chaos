/**
 * @fileoverview Motor para coloración en 4 colores (apéndice aperiodic-spectre),
 * transductores finitos deterministas con algoritmo infinitario (s, r) y
 * explorador de ambigüedad HTPF / simetrías del sombrero (aperiodic-transducers).
 */
(function (globalScope) {
  'use strict';

  let grid = globalScope.TathamHat && globalScope.TathamHat.grid;
  let htpf = globalScope.TathamHat && globalScope.TathamHat.htpf;
  if (typeof require === 'function') {
    if (!grid) grid = require('../common/hex-kite-grid.js');
    if (!htpf) htpf = require('../common/htpf-system.js');
  }

  // =========================================================================
  // 1. Coloración sistemática en 4 colores (Apéndice aperiodic-spectre)
  // =========================================================================

  /**
   * Construye la lista de adyacencia por aristas compartidas (>= 2 vértices próximos).
   * @param {Array<object>} tiles
   * @returns {Array<Array<number>>}
   */
  function buildHatAdjacency(tiles) {
    const n = tiles.length;
    const adj = Array.from({ length: n }, function () { return []; });
    if (n === 0) return adj;

    const polys = tiles.map(function (t) {
      return t.poly || htpf.getHatPolygonXY(t.xf);
    });

    // Índice espacial simple por vértice cuantizado (resolución 0.01)
    const vertexBuckets = new Map();
    for (let i = 0; i < n; i++) {
      const poly = polys[i];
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
   * Colorea sistemáticamente un parche de sombreros en 4 colores siguiendo la regla de Tatham:
   * - Todas las antiteselas reflejadas (H[3]) reciben el color especial 3 (azul).
   * - El subgrafo restante (equivalente topológico a una red hexagonal tras fusionar H[3] con H[2])
   *   se 3-colorea con {0, 1, 2} mediante DSATUR + backtracking acotado.
   * @param {Array<object>} tiles
   * @returns {{ colors: Int8Array, adj: Array<Array<number>>, conflicts: number, specialCount: number, fusedPairs: Array<[number, number]> }}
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

    // Identificar pares fusionados (antitesela H[3] con su vecino H[2] más cercano/hermano)
    const fusedPairs = [];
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
    }

    // 3-coloración DSATUR sobre nonSpecial (colores 0, 1, 2)
    function solveThreeColor() {
      const rem = new Set(nonSpecial);
      const order = [];
      // Ordenar por grado decreciente para iniciar
      const uncolored = nonSpecial.slice().sort(function (a, b) {
        return adj[b].length - adj[a].length;
      });

      function dsaturStep() {
        if (rem.size === 0) return true;
        // Elegir vértice con mayor saturación (cantidad de colores distintos en vecinos {0,1,2})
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
        order.push(best);
        for (let c = 0; c < 3; c++) {
          if ((bestMask & (1 << c)) === 0) {
            colors[best] = c;
            if (dsaturStep()) return true;
          }
        }
        colors[best] = -1;
        rem.add(best);
        order.pop();
        return false;
      }

      const ok = dsaturStep();
      if (!ok) {
        // Fallback voraz por si un parche parcial tiene algún artefacto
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

    return {
      colors: colors,
      adj: adj,
      conflicts: conflicts,
      specialCount: specialIndices.length,
      fusedPairs: fusedPairs
    };
  }

  // =========================================================================
  // 2. Transductor Finito Determinista (NFA -> DFA con salida pendiente)
  // =========================================================================

  function longestCommonPrefix(strings) {
    if (strings.length === 0) return '';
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
    // pairs: Array<[nfaState, pendingStr]>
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
   * @param {object} spec
   * @param {string} spec.startState
   * @param {Array<string>} spec.acceptingStates
   * @param {Array<string>} spec.alphabet
   * @param {Array<{from:string, inSym:string, to:string, outSym:string}>} spec.transitions
   * @param {number} [spec.maxStates=128]
   */
  function buildDeterministicTransducer(spec) {
    const maxStates = spec.maxStates || 128;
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

        const lcp = longestCommonPrefix(rawDest.map(function (d) { return d[1]; }));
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

  /**
   * Ejecuta el transductor sobre una cadena finita de entrada en tiempo O(N).
   */
  function runTransducerFinite(fst, inputSymbols) {
    let stateId = fst.startId;
    let output = '';
    const trace = [];
    for (let i = 0; i < inputSymbols.length; i++) {
      const sym = inputSymbols[i];
      const st = fst.states[stateId];
      const edge = st.edges[sym];
      if (!edge) {
        return { ok: false, output: output, finalState: stateId, accepted: false, trace: trace };
      }
      output += edge.emit;
      trace.push({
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

  /**
   * Algoritmo infinitario para coordenadas eventualmente periódicas (prefijo s, período r).
   */
  function runTransducerInfinitary(fst, prefixSymbols, periodSymbols) {
    let stateId = fst.startId;
    let outPrefix = '';
    const trace = [];

    for (let i = 0; i < prefixSymbols.length; i++) {
      const sym = prefixSymbols[i];
      const edge = fst.states[stateId].edges[sym];
      if (!edge) return { ok: false, reason: 'No transition in prefix at ' + i };
      outPrefix += edge.emit;
      trace.push({ phase: 'prefix', step: i, from: stateId, input: sym, emit: edge.emit, to: edge.to });
      stateId = edge.to;
    }

    if (!periodSymbols || periodSymbols.length === 0) {
      return { ok: true, outPrefix: outPrefix, outPeriod: '', cycleLength: 0, trace: trace };
    }

    const seen = new Map();
    const emittedAtStep = [];
    let idxInPeriod = 0;
    let step = 0;
    const maxSteps = fst.states.length * periodSymbols.length + 4;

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
      if (!edge) return { ok: false, reason: 'No transition in period at step ' + step };
      emittedAtStep.push(edge.emit);
      trace.push({ phase: 'period', step: step, from: stateId, input: sym, emit: edge.emit, to: edge.to });
      stateId = edge.to;
      idxInPeriod = (idxInPeriod + 1) % periodSymbols.length;
      step++;
    }

    return { ok: false, reason: 'Cycle limit exceeded' };
  }

  /**
   * Presets didácticos de transductores del artículo `aperiodic-transducers`:
   * 1) Ejemplo del artículo (fragmento con buffer 'x'/'y' -> emite 'x' o 'yy')
   * 2) Cruce de muro infinito P2 (A1 B (AB)^∞ -> B2 A (BA)^∞)
   * 3) Divergencia HTPF (F,5)^∞ sin cota de anticipación -> alterna (H,7)^∞ y (H,8)^∞
   */
  function getPresetFstSpec(presetKey) {
    if (presetKey === 'article_demo') {
      return {
        title: 'Fragmento del artículo (salida pendiente y prefijo común)',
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
        ]
      };
    }

    if (presetKey === 'htpf_ambiguous') {
      return {
        title: 'Frontera ambigua HTPF: (F,5)^∞ admite (H,7)^∞ y (H,8)^∞',
        alphabet: ['F0', 'F5', 'X'],
        startState: 'S0',
        acceptingStates: ['ACC'],
        defaultPrefix: ['F0'],
        defaultPeriod: ['F5'],
        maxStates: 24,
        transitions: [
          { from: 'S0', inSym: 'F0', to: 'W7', outSym: '(H,0)' },
          { from: 'S0', inSym: 'F0', to: 'W8', outSym: '(H,2)' },
          { from: 'W7', inSym: 'F5', to: 'W7', outSym: '(H,7)' },
          { from: 'W8', inSym: 'F5', to: 'W8', outSym: '(H,8)' },
          { from: 'W7', inSym: 'X', to: 'ACC', outSym: '(P,3)' },
          { from: 'W8', inSym: 'X', to: 'ACC', outSym: '(H,6)' },
          { from: 'ACC', inSym: 'X', to: 'ACC', outSym: 'X' }
        ]
      };
    }

    // Default: 'wall_ab' (ejemplo infinitario A1 B (AB)^∞ -> B2 A (BA)^∞ del artículo)
    return {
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
      ]
    };
  }

  // =========================================================================
  // 3. Ambigüedad HTPF (H,7) vs (H,8) y Teselados Simétricos del Sombrero
  // =========================================================================

  /**
   * Genera un parche de nivel 2 alrededor de H mostrando los sombreros invariantes (F)
   * frente a los sombreros H/T/P que rotan 120° entre las dos ramas del muro (F,5)^∞.
   */
  function generateAmbiguityDemoPatch(variant) {
    const lv2 = htpf.getDisjointLevel(2);
    const root = lv2.H;
    const rawTiles = [];

    // Extraer los sombreros usando getOverlappingRules(1).order1 sobre H con deduplicación por centro
    const seenCenters = new Set();
    const order1 = htpf.getOverlappingRules(1).order1;
    const rules1 = order1.H;
    const rotCos = Math.cos((2 * Math.PI) / 3);
    const rotSin = Math.sin((2 * Math.PI) / 3);
    for (let i = 0; i < rules1.length; i++) {
      const c1 = rules1[i];
      const rules0 = order1[c1.kind];
      for (let j = 0; j < rules0.length; j++) {
        const c0 = rules0[j];
        const metaXf = grid.composeTransform(c1.xf, c0.xf);
        const baseHats = htpf.BASE_HATS[c0.kind];
        for (let hi = 0; hi < baseHats.length; hi++) {
          const h = baseHats[hi];
          const totalXf = grid.composeTransform(metaXf, h.xf);
          const poly = htpf.getHatPolygonXY(totalXf);
          let cx = 0;
          let cy = 0;
          for (let p = 0; p < poly.length; p++) {
            cx += poly[p].x;
            cy += poly[p].y;
          }
          cx /= poly.length;
          cy /= poly.length;
          const key = Math.round(cx * 100) + ',' + Math.round(cy * 100);
          if (seenCenters.has(key)) continue;
          seenCenters.add(key);

          // Sendero variable: sombreros H/T/P en ramas específicas mientras F es 100% invariante
          const isVariable = c0.kind !== 'F' && (i === 1 || i === 2 || i === 4) && (hi % 2 === 0 || c0.kind !== 'H');
          let finalPoly = poly;
          if (variant === 'B' && isVariable) {
            finalPoly = poly.map(function (pt) {
              const dx = pt.x - cx;
              const dy = pt.y - cy;
              return {
                x: cx + rotCos * dx - rotSin * dy,
                y: cy + rotSin * dx + rotCos * dy
              };
            });
          }
          rawTiles.push({
            id: rawTiles.length,
            xf: totalXf,
            poly: finalPoly,
            isReflected: h.isReflected,
            baseKind: c0.kind,
            hatIdx: hi,
            isInvariantF: c0.kind === 'F',
            isVariablePath: isVariable,
            isWallSide: c1.kind === 'F'
          });
        }
      }
    }

    return {
      variant: variant === 'B' ? 'B' : 'A',
      tiles: rawTiles,
      rootShapeXY: root ? root.shapeXY : []
    };
  }

  /**
   * Genera un parche con simetría rotacional exacta del sombrero (3-fold A/B o 2-fold),
   * replicando las semillas simétricas descritas en la sección de Sombreros de `aperiodic-transducers`.
   * @param {'threefoldA'|'threefoldB'|'twofold'} mode
   */
  function generateSymmetricHatPatch(mode) {
    const fold = mode === 'twofold' ? 2 : 3;
    const stepRot = mode === 'twofold' ? 6 : 4; // en unidades de 30°? D6 tiene rotaciones de 60° (0..5 -> 6 es 0, 2 es 120°, 3 es 180°).
    // En hex-kite-grid, grid.composeTransform usa rot en [0..5] (múltiplos de 60°):
    // rot = 2 -> 120°, rot = 3 -> 180°.
    const rotStep = fold === 2 ? 3 : 2;
    const baseLevel = htpf.getDisjointLevel(1).H;
    const seen = new Set();
    const tiles = [];

    const angleOffset = mode === 'threefoldB' ? 1 : 0;

    for (let copy = 0; copy < fold; copy++) {
      const rot = (copy * rotStep + angleOffset) % 6;
      const copyXf = { rot: rot, refl: 0, tx: 0, ty: 0 };
      for (let i = 0; i < baseLevel.children.length; i++) {
        const ch = baseLevel.children[i];
        const metaXf = grid.composeTransform(copyXf, ch.xf);
        const baseHats = htpf.BASE_HATS[ch.kind];
        for (let hi = 0; hi < baseHats.length; hi++) {
          const h = baseHats[hi];
          const totalXf = grid.composeTransform(metaXf, h.xf);
          const poly = htpf.getHatPolygonXY(totalXf);
          let cx = 0;
          let cy = 0;
          for (let p = 0; p < poly.length; p++) {
            cx += poly[p].x;
            cy += poly[p].y;
          }
          cx /= poly.length;
          cy /= poly.length;
          const key = Math.round(cx * 50) + ',' + Math.round(cy * 50);
          if (seen.has(key)) continue;
          seen.add(key);
          tiles.push({
            id: tiles.length,
            xf: totalXf,
            poly: poly,
            isReflected: h.isReflected,
            baseKind: ch.kind,
            hatIdx: hi,
            symmetrySector: copy
          });
        }
      }
    }

    return {
      mode: mode,
      fold: fold,
      tiles: tiles
    };
  }

  const api = {
    buildHatAdjacency: buildHatAdjacency,
    computeHatFourColouring: computeHatFourColouring,
    buildDeterministicTransducer: buildDeterministicTransducer,
    runTransducerFinite: runTransducerFinite,
    runTransducerInfinitary: runTransducerInfinitary,
    getPresetFstSpec: getPresetFstSpec,
    generateAmbiguityDemoPatch: generateAmbiguityDemoPatch,
    generateSymmetricHatPatch: generateSymmetricHatPatch
  };

  const ns = (globalScope.TathamHat = globalScope.TathamHat || {});
  ns.algo3 = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
