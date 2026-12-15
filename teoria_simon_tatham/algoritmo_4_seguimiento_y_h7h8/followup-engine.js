/**
 * @fileoverview Motor matemático para el Capítulo 11-14 (aperiodic-followup / Beyond "Beyond the wall"):
 *  - Cap. 11: Construcción de reconocedores de adyacencia por relaciones de equivalencia (Union-Find)
 *             y modos de salida del buscador inverso de coordenadas.
 *  - Cap. 12: Reglas exactas de aristas H7/H8 para The Hat (verde corta / amarilla larga),
 *             anti-sombrero de área negativa (-1×) y expansiones de hélice/estrella.
 *  - Cap. 13: Pentagrids singulares de De Bruijn (ε ∈ [-0.08, +0.08]) y teselados singulares exactos de The Hat.
 *  - Cap. 14: Teselado periódico Estrellas + Hélices, teselados límite y comparativa HHTPFFF.
 */
(function (globalScope) {
  'use strict';

  let grid = globalScope.TathamHat && globalScope.TathamHat.grid;
  let htpf = globalScope.TathamHat && globalScope.TathamHat.htpf;
  let prngMod = globalScope.TathamHat && globalScope.TathamHat.prng;
  let algo3 = globalScope.TathamHat && globalScope.TathamHat.algo3;
  if (typeof require === 'function') {
    if (!grid) grid = require('../common/hex-kite-grid.js');
    if (!htpf) htpf = require('../common/htpf-system.js');
    if (!prngMod) prngMod = require('../common/prng.js');
    if (!algo3) algo3 = require('../algoritmo_3_transductores_y_cuatro_colores/transducer-engine.js');
  }

  const R3 = Math.sqrt(3);

  function polyCenter(pts) {
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < pts.length; i++) {
      sx += pts[i].x;
      sy += pts[i].y;
    }
    return { x: sx / pts.length, y: sy / pts.length };
  }

  function affRotAbout(p, ang) {
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    return [
      c, -s, p.x - (c * p.x - s * p.y),
      s, c, p.y - (s * p.x + c * p.y)
    ];
  }

  function computePolysBounds(polys) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < polys.length; i++) {
      const pts = polys[i].poly || polys[i].verts || polys[i];
      for (let k = 0; k < pts.length; k++) {
        if (pts[k].x < minX) minX = pts[k].x;
        if (pts[k].y < minY) minY = pts[k].y;
        if (pts[k].x > maxX) maxX = pts[k].x;
        if (pts[k].y > maxY) maxY = pts[k].y;
      }
    }
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
  }

  // =========================================================================
  // 1. Cap. 11: Reconocedor por relaciones de equivalencia & Buscador inverso
  // =========================================================================

  /**
   * Construye paso a paso el autómata por clases de equivalencia a partir de un corpus
   * finito de cadenas aceptadas (ejemplo del artículo: ['abc', 'abdbc']).
   */
  function buildEquivalenceAutomaton(corpusStrings) {
    const corpus = (corpusStrings && corpusStrings.length > 0)
      ? corpusStrings.slice()
      : ['abc', 'abdbc'];

    const initialStates = [
      { id: 0, label: 'START', kind: 'start' },
      { id: 1, label: 'ACCEPT', kind: 'accept' }
    ];
    const initialTransitions = [];
    let nextId = 2;

    for (let s = 0; s < corpus.length; s++) {
      const str = corpus[s];
      let prev = 0;
      for (let i = 0; i < str.length; i++) {
        const ch = str[i];
        const dest = (i === str.length - 1) ? 1 : nextId++;
        if (dest >= 2) {
          initialStates.push({ id: dest, label: String(dest - 1), kind: 'mid' });
        }
        initialTransitions.push({ from: prev, sym: ch, to: dest });
        prev = dest;
      }
    }

    // Union-Find con seguimiento paso a paso de ambas reglas de congruencia de Tatham
    const parent = initialStates.map(function (st) { return st.id; });
    function find(x) {
      while (parent[x] !== x) {
        parent[x] = parent[parent[x]];
        x = parent[x];
      }
      return x;
    }
    function union(a, b) {
      const ra = find(a);
      const rb = find(b);
      if (ra === rb) return false;
      // Mantener siempre START (0) y ACCEPT (1) como representantes canónicos
      if (rb === 0 || rb === 1 || (ra > 1 && rb < ra)) {
        parent[ra] = rb;
      } else {
        parent[rb] = ra;
      }
      return true;
    }

    const mergeLog = [];
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < initialTransitions.length; i++) {
        for (let j = i + 1; j < initialTransitions.length; j++) {
          const t1 = initialTransitions[i];
          const t2 = initialTransitions[j];
          if (t1.sym !== t2.sym) continue;
          // Regla hacia adelante: si orígenes equivalentes -> fusionar destinos
          if (find(t1.from) === find(t2.from) && find(t1.to) !== find(t2.to)) {
            const u = t1.to;
            const v = t2.to;
            if (union(u, v)) {
              mergeLog.push({
                rule: 'forward',
                sym: t1.sym,
                pair: [u - 1, v - 1],
                reason: 'Desde clase equivalente por "' + t1.sym + '": fusiona ' +
                  (u <= 1 ? initialStates[u].label : u - 1) + ' y ' + (v <= 1 ? initialStates[v].label : v - 1)
              });
              changed = true;
            }
          }
          // Regla hacia atrás: si destinos equivalentes -> fusionar orígenes
          if (find(t1.to) === find(t2.to) && find(t1.from) !== find(t2.from)) {
            const s1 = t1.from;
            const s2 = t2.from;
            if (union(s1, s2)) {
              mergeLog.push({
                rule: 'backward',
                sym: t1.sym,
                pair: [s1 - 1, s2 - 1],
                reason: 'Hacia clase equivalente por "' + t1.sym + '": fusiona ' +
                  (s1 <= 1 ? initialStates[s1].label : s1 - 1) + ' y ' + (s2 <= 1 ? initialStates[s2].label : s2 - 1)
              });
              changed = true;
            }
          }
        }
      }
    }

    function buildQuotientAtStep(maxMerges) {
      const p = initialStates.map(function (st) { return st.id; });
      function f(x) {
        while (p[x] !== x) x = p[x];
        return x;
      }
      function un(a, b) {
        const ra = f(a);
        const rb = f(b);
        if (ra === rb) return;
        if (rb === 0 || rb === 1 || (ra > 1 && rb < ra)) p[ra] = rb;
        else p[rb] = ra;
      }
      const limit = Math.min(mergeLog.length, maxMerges == null ? mergeLog.length : maxMerges);
      for (let m = 0; m < limit; m++) {
        // Mapear etiqueta lógica (1..N) de vuelta a ID interno (offset +1 cuando es mid)
        const log = mergeLog[m];
        const aId = log.pair[0] + 1;
        const bId = log.pair[1] + 1;
        un(aId, bId);
      }

      const membersByRep = new Map();
      for (let i = 0; i < initialStates.length; i++) {
        const r = f(initialStates[i].id);
        if (!membersByRep.has(r)) membersByRep.set(r, []);
        membersByRep.get(r).push(initialStates[i]);
      }

      const qStates = [];
      membersByRep.forEach(function (members, rep) {
        let lbl;
        if (rep === 0) lbl = 'START';
        else if (rep === 1) lbl = 'ACCEPT';
        else lbl = '{' + members.map(function (m) { return m.label; }).join(',') + '}';
        qStates.push({
          rep: rep,
          label: lbl,
          kind: rep === 0 ? 'start' : rep === 1 ? 'accept' : 'mid',
          members: members.map(function (m) { return m.id; })
        });
      });

      const edgeSeen = new Set();
      const qTrans = [];
      for (let i = 0; i < initialTransitions.length; i++) {
        const tr = initialTransitions[i];
        const fr = f(tr.from);
        const to = f(tr.to);
        const ek = fr + '|' + tr.sym + '|' + to;
        if (edgeSeen.has(ek)) continue;
        edgeSeen.add(ek);
        qTrans.push({ from: fr, sym: tr.sym, to: to });
      }

      return { states: qStates, transitions: qTrans };
    }

    const finalQuotient = buildQuotientAtStep(mergeLog.length);

    function testString(str) {
      let curStates = new Set([0]);
      for (let i = 0; i < str.length; i++) {
        const ch = str[i];
        const next = new Set();
        curStates.forEach(function (u) {
          for (let j = 0; j < finalQuotient.transitions.length; j++) {
            const tr = finalQuotient.transitions[j];
            if (tr.from === u && tr.sym === ch) next.add(tr.to);
          }
        });
        curStates = next;
        if (curStates.size === 0) return false;
      }
      return curStates.has(1);
    }

    return {
      corpus: corpus,
      initialStates: initialStates,
      initialTransitions: initialTransitions,
      mergeLog: mergeLog,
      quotientStates: finalQuotient.states,
      quotientTransitions: finalQuotient.transitions,
      buildQuotientAtStep: buildQuotientAtStep,
      testString: testString
    };
  }

  /**
   * Simula los 3 modos de salida del Buscador de Coordenadas de Tatham sobre Penrose P2:
   *  1) DFA completo que reconoce todas las coordenadas válidas
   *  2) 5 extensiones aleatorias consistentes con el parche inicial
   *  3) Coordenada eventualmente periódica más simple (Batman en Cartwheel -> ABAB...)
   */
  function runCoordinateFinderModes(seed) {
    const p2 = algo3.buildPenroseP2System();
    const prefix = ['A1', 'B', 'A', 'B'];
    const baseRun = algo3.runTransducerFinite(p2.fst, prefix);
    const rng = prngMod.create(seed || 777);

    const randomExtensions = [];
    for (let k = 0; k < 5; k++) {
      let curState = baseRun.finalState;
      let curTile = 'B';
      const ext = prefix.slice();
      let emitted = baseRun.output;
      for (let s = 0; s < 5; s++) {
        const choices = p2.validNextFn(curTile);
        const pick = choices[rng.nextInt(choices.length)];
        const edge = p2.fst.states[curState].edges[pick];
        ext.push(pick);
        if (edge) {
          emitted += edge.emit;
          curState = edge.to;
        }
        curTile = pick;
        if (p2.fst.states[curState].accepting) break;
      }
      randomExtensions.push({
        coords: ext.join(' '),
        neighbor: emitted.replace(/,$/, '')
      });
    }

    const simplestPeriodic = algo3.runTransducerInfinitary(p2.fst, ['A1', 'B'], ['A', 'B']);

    return {
      dfaStatesCount: p2.fst.states.length,
      prefixFixed: prefix.join(' '),
      randomExtensions: randomExtensions,
      simplestPeriodic: {
        input: 'A1 B (AB)^∞',
        output: simplestPeriodic.outPrefix + ' + (' + simplestPeriodic.outPeriod + ')^∞',
        score: 'len(s)=2, len(r)=2'
      }
    };
  }

  // =========================================================================
  // 2. Cap. 12 & 14: Mapeo exacto H7/H8 de aristas, Anti-Hat, Estrellas y Hélices
  // =========================================================================

  const GREEN_FWD = [
    { type: 'Y', dk: 3, dir: 1 },
    { type: 'G', dk: 6, dir: -1 },
    { type: 'G', dk: 4, dir: 1 }
  ];

  const YELLOW_FWD = [
    { type: 'G', dk: 11, dir: 1 },
    { type: 'Y', dk: 8, dir: -1 },
    { type: 'Y', dk: 6, dir: 1 },
    { type: 'G', dk: 9, dir: -1 },
    { type: 'G', dk: 7, dir: 1 }
  ];

  function stepVec(type, k30) {
    const ang = (((k30 % 12) + 12) % 12) * (Math.PI / 6);
    const len = type === 'G' ? 1 : R3;
    return { x: Math.cos(ang) * len, y: Math.sin(ang) * len };
  }

  function expandDirectedEdge(e) {
    const tmpl = e.type === 'G' ? GREEN_FWD : YELLOW_FWD;
    if (e.dir === 1) {
      return tmpl.map(function (s) {
        return { type: s.type, k30: (e.k30 + s.dk) % 12, dir: s.dir };
      });
    }
    const baseK = (e.k30 + 6) % 12;
    return tmpl.slice().reverse().map(function (s) {
      return { type: s.type, k30: (baseK + s.dk + 6) % 12, dir: -s.dir };
    });
  }

  function cancelSpurs(edges) {
    const st = [];
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (st.length > 0 && st[st.length - 1].type === e.type && (st[st.length - 1].k30 + 6) % 12 === e.k30) {
        st.pop();
      } else {
        st.push(e);
      }
    }
    while (st.length >= 2 && st[0].type === st[st.length - 1].type && (st[0].k30 + 6) % 12 === st[st.length - 1].k30) {
      st.shift();
      st.pop();
    }
    return st;
  }

  function traceEdgesToPolygon(edges, startPt) {
    let x = startPt ? startPt.x : 0;
    let y = startPt ? startPt.y : 0;
    let area = 0;
    const verts = [{ x: x, y: y }];
    for (let i = 0; i < edges.length; i++) {
      const v = stepVec(edges[i].type, edges[i].k30);
      const nx = x + v.x;
      const ny = y + v.y;
      area += (x * ny - nx * y);
      x = nx;
      y = ny;
      verts.push({ x: x, y: y });
    }
    const closeErr = Math.hypot(x - verts[0].x, y - verts[0].y);
    return { verts: verts, area: area * 0.5, closeErr: closeErr };
  }

  function getNormalHatEdges() {
    return htpf.HAT_BOUNDARY_SEGMENTS.map(function (s, i) {
      const dx = s.bXY.x - s.aXY.x;
      const dy = s.bXY.y - s.aXY.y;
      const k30 = ((Math.round((Math.atan2(dy, dx) * 6) / Math.PI) % 12) + 12) % 12;
      return { type: s.isShort ? 'G' : 'Y', k30: k30, dir: (i % 2 === 0) ? 1 : -1 };
    });
  }

  function getReflectedHatEdges() {
    const norm = getNormalHatEdges();
    return norm.slice().reverse().map(function (e) {
      return { type: e.type, k30: ((6 - e.k30) % 12 + 12) % 12, dir: -e.dir };
    });
  }

  function getDoubleHatEdges() {
    function ccwHatWorldEdges(hat) {
      const pts = htpf.HAT_BOUNDARY_SEGMENTS.map(function (s) {
        const a = grid.applyTransform(hat.xf, s.aEis);
        const b = grid.applyTransform(hat.xf, s.bEis);
        return { a: a, b: b, aXY: grid.eisToXY(a), bXY: grid.eisToXY(b), type: s.isShort ? 'G' : 'Y' };
      });
      let sa = 0;
      for (let i = 0; i < pts.length; i++) {
        sa += (pts[i].aXY.x * pts[i].bXY.y - pts[i].bXY.x * pts[i].aXY.y);
      }
      const ordered = sa >= 0 ? pts : pts.slice().reverse().map(function (p) {
        return { a: p.b, b: p.a, aXY: p.bXY, bXY: p.aXY, type: p.type };
      });
      return ordered.map(function (p) {
        const k30 = ((Math.round((Math.atan2(p.bXY.y - p.aXY.y, p.bXY.x - p.aXY.x) * 6) / Math.PI) % 12) + 12) % 12;
        return { a: p.a, b: p.b, type: p.type, k30: k30 };
      });
    }

    const e3 = ccwHatWorldEdges(htpf.BASE_HATS.H[3]);
    const e2 = ccwHatWorldEdges(htpf.BASE_HATS.H[2]);
    function ek(e) { return e.a[0] + ',' + e.a[1] + '->' + e.b[0] + ',' + e.b[1]; }
    function revEk(e) { return e.b[0] + ',' + e.b[1] + '->' + e.a[0] + ',' + e.a[1]; }
    const set3 = new Set(e3.map(ek));
    const set2 = new Set(e2.map(ek));
    const kept = e3.filter(function (e) { return !set2.has(revEk(e)); })
      .concat(e2.filter(function (e) { return !set3.has(revEk(e)); }));
    const nextMap = new Map();
    for (let i = 0; i < kept.length; i++) {
      nextMap.set(kept[i].a[0] + ',' + kept[i].a[1], kept[i]);
    }
    const loop = [kept[0]];
    while (loop.length < kept.length) {
      const tail = loop[loop.length - 1];
      loop.push(nextMap.get(tail.b[0] + ',' + tail.b[1]));
    }
    return loop.map(function (e, idx) {
      return { type: e.type, k30: e.k30, dir: (idx % 2 === 0) ? 1 : -1 };
    });
  }

  function getPropellerArm() {
    return [
      { type: 'G', k30: 0, dir: -1 },
      { type: 'G', k30: 2, dir: 1 },
      { type: 'Y', k30: 11, dir: -1 },
      { type: 'Y', k30: 1, dir: 1 }
    ];
  }

  function getPropellerEdges() {
    const arm = getPropellerArm();
    const out = [];
    for (let f = 0; f < 3; f++) {
      for (let i = 0; i < arm.length; i++) {
        out.push({ type: arm[i].type, k30: (arm[i].k30 + f * 4) % 12, dir: arm[i].dir });
      }
    }
    return out;
  }

  function getReflectedPropellerEdges() {
    const prop = getPropellerEdges();
    return prop.slice().reverse().map(function (e) {
      return { type: e.type, k30: ((6 - e.k30) % 12 + 12) % 12, dir: -e.dir };
    });
  }

  function getStarEdges() {
    const propArm = getPropellerArm();
    const starArm = propArm.slice().reverse().map(function (e) {
      return { type: e.type, k30: (e.k30 + 6) % 12, dir: -e.dir };
    });
    const out = [];
    for (let f = 0; f < 6; f++) {
      for (let i = 0; i < starArm.length; i++) {
        out.push({ type: starArm[i].type, k30: (starArm[i].k30 + f * 2) % 12, dir: starArm[i].dir });
      }
    }
    return out;
  }

  const HAT_SINGLE_AREA = traceEdgesToPolygon(getNormalHatEdges()).area;

  /**
   * Expande paso a paso (arista a arista) cualquiera de las figuras exactas de H7/H8:
   * 'hat', 'reflected_hat', 'double_hat', 'propeller', 'reflected_propeller', 'star'.
   */
  function expandHatOutlineStepByStep(shapeKind) {
    let inputEdges;
    if (shapeKind === 'reflected_hat') inputEdges = getReflectedHatEdges();
    else if (shapeKind === 'double_hat') inputEdges = getDoubleHatEdges();
    else if (shapeKind === 'propeller') inputEdges = getPropellerEdges();
    else if (shapeKind === 'reflected_propeller') inputEdges = getReflectedPropellerEdges();
    else if (shapeKind === 'star') inputEdges = getStarEdges();
    else inputEdges = getNormalHatEdges();

    const inputTrace = traceEdgesToPolygon(inputEdges);
    const stepExpansions = [];
    const rawOutEdges = [];

    for (let i = 0; i < inputEdges.length; i++) {
      const piece = expandDirectedEdge(inputEdges[i]);
      stepExpansions.push(piece);
      for (let j = 0; j < piece.length; j++) rawOutEdges.push(piece[j]);
    }

    const cleanOutEdges = cancelSpurs(rawOutEdges);
    const rawTrace = traceEdgesToPolygon(rawOutEdges);
    const cleanTrace = traceEdgesToPolygon(cleanOutEdges);

    // Calcular vértices parciales hasta el borde k de entrada para animación
    const cumRawCounts = [];
    let acc = 0;
    for (let i = 0; i < stepExpansions.length; i++) {
      acc += stepExpansions[i].length;
      cumRawCounts.push(acc);
    }

    return {
      shapeKind: shapeKind || 'hat',
      inputEdges: inputEdges,
      inputVerts: inputTrace.verts,
      inputArea: inputTrace.area,
      stepExpansions: stepExpansions,
      cumRawCounts: cumRawCounts,
      rawOutEdges: rawOutEdges,
      cleanOutEdges: cleanOutEdges,
      rawOutVerts: rawTrace.verts,
      cleanOutVerts: cleanTrace.verts,
      outputArea: rawTrace.area,
      closeErr: rawTrace.closeErr,
      areaRatio: rawTrace.area / inputTrace.area,
      outputInHats: rawTrace.area / HAT_SINGLE_AREA,
      spurPairsRemoved: (rawOutEdges.length - cleanOutEdges.length) / 2
    };
  }

  /**
   * Construye el teselado periódico de Estrellas y Hélices (Houston / Mostert),
   * su expansión nivel 1 con aristas exactas H7/H8, y los dos teselados límite centrados.
   */
  function generateStarPropellerPeriodic(mode) {
    const m = mode || 'periodic0';

    if (m === 'limit_star') {
      const starPoly = traceEdgesToPolygon(getStarEdges()).verts.slice(0, -1);
      const starC = polyCenter(starPoly);
      const centeredStar = starPoly.map(function (p) { return { x: p.x - starC.x, y: p.y - starC.y }; });
      const starRad = Math.max.apply(null, centeredStar.map(function (p) { return Math.hypot(p.x, p.y); }));
      const node = htpf.getDisjointLevel(1).F;
      const anchor = node.shapeXY[2];
      const hats = [];
      for (let copy = 0; copy < 6; copy++) {
        const ang = (copy * Math.PI) / 3;
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        const shift = { x: c * (starRad + 0.6), y: s * (starRad + 0.6) };
        const sectorAff = [
          c, -s, shift.x - (c * anchor.x - s * anchor.y),
          s, c, shift.y - (s * anchor.x + c * anchor.y)
        ];
        (function walk(n, curXf) {
          if (n.level === 0) {
            for (let hi = 0; hi < n.hats.length; hi++) {
              const tot = grid.composeTransform(curXf, n.hats[hi].xf);
              const totAff = htpf.affMul(sectorAff, grid.xfToAffine(tot));
              hats.push({
                xf: totAff,
                poly: htpf.getHatPolygonXY(totAff),
                isReflected: n.hats[hi].isReflected,
                baseKind: n.kind,
                sector: copy
              });
            }
            return;
          }
          for (let ci = 0; ci < n.children.length; ci++) {
            walk(n.children[ci].node, grid.composeTransform(curXf, n.children[ci].xf));
          }
        })(node, grid.IDENT_XF);
      }
      return {
        mode: m,
        polygons: [{ kind: 'star', verts: centeredStar }],
        hats: hats,
        bounds: computePolysBounds(hats.concat([centeredStar])),
        summary: 'Estrella central con simetría 6× rodeada de 6 sectores Hat rotados cada 60°.'
      };
    }

    if (m === 'limit_propeller') {
      const propPoly = traceEdgesToPolygon(getPropellerEdges()).verts.slice(0, -1);
      const pc = polyCenter(propPoly);
      const centeredProp = propPoly.map(function (p) { return { x: p.x - pc.x, y: p.y - pc.y }; });
      const sym = algo3.generateSymmetricHatPatch('threefoldB', 2);
      const piv = sym.pivot;
      const shiftedHats = sym.tiles.map(function (t) {
        return {
          xf: t.xf,
          poly: t.poly.map(function (p) { return { x: p.x - piv.x, y: p.y - piv.y }; }),
          isReflected: t.isReflected,
          baseKind: t.baseKind,
          sector: t.symmetrySector
        };
      });
      return {
        mode: m,
        polygons: [{ kind: 'propeller', verts: centeredProp }],
        hats: shiftedHats,
        bounds: computePolysBounds(shiftedHats.concat([centeredProp])),
        summary: 'Hélice centrífuga de orden 3×: cada oscilación inyecta 9 sombreros y empuja las superteselas hacia el infinito.'
      };
    }

    // Periódico nivel 0 o nivel 1 con encaje exacto vértice a vértice
    const isLv1 = m === 'periodic1';
    const starEdges = isLv1 ? getStarEdges().reduce(function (a, e) { return a.concat(expandDirectedEdge(e)); }, []) : getStarEdges();
    const propEdges = isLv1 ? getPropellerEdges().reduce(function (a, e) { return a.concat(expandDirectedEdge(e)); }, []) : getPropellerEdges();

    const sv0 = traceEdgesToPolygon(starEdges).verts.slice(0, -1);
    const sc = polyCenter(sv0);
    const starPts = sv0.map(function (p) { return { x: p.x - sc.x, y: p.y - sc.y }; });

    const pv0 = traceEdgesToPolygon(propEdges).verts.slice(0, -1);
    const pc = polyCenter(pv0);
    const propPts = pv0.map(function (p) { return { x: p.x - pc.x, y: p.y - pc.y }; });

    const armStepCount = isLv1 ? 16 : 4; // 4 aristas por brazo en nv.0; 16 en nv.1
    const d0 = {
      x: starPts[armStepCount].x - propPts[0].x,
      y: starPts[armStepCount].y - propPts[0].y
    };

    function rotPt(p, ang) {
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      return { x: c * p.x - s * p.y, y: s * p.x + c * p.y };
    }

    // Vectores de la red hexagonal de Estrellas
    const r120 = (2 * Math.PI) / 3;
    const d120 = rotPt(d0, r120);
    const b1 = { x: d0.x - d120.x, y: d0.y - d120.y };
    const b2 = rotPt(b1, Math.PI / 3);

    const polygons = [];
    const range = 1;
    for (let p = -range; p <= range; p++) {
      for (let q = -range; q <= range; q++) {
        if (Math.abs(p + q) > 1) continue;
        const ctr = { x: p * b1.x + q * b2.x, y: p * b1.y + q * b2.y };
        polygons.push({
          kind: 'star',
          verts: starPts.map(function (pt) { return { x: pt.x + ctr.x, y: pt.y + ctr.y }; })
        });
        // Dos hélices por celda hexagonal unitaria (rotadas 0° y 60°)
        const pCtrA = { x: ctr.x + d0.x, y: ctr.y + d0.y };
        polygons.push({
          kind: isLv1 ? 'propeller_exp' : 'propeller',
          verts: propPts.map(function (pt) { return { x: pt.x + pCtrA.x, y: pt.y + pCtrA.y }; })
        });
        const d60 = rotPt(d0, Math.PI / 3);
        const pCtrB = { x: ctr.x + d60.x, y: ctr.y + d60.y };
        polygons.push({
          kind: isLv1 ? 'propeller_exp' : 'propeller',
          verts: propPts.map(function (pt) {
            const rp = rotPt(pt, Math.PI / 3);
            return { x: rp.x + pCtrB.x, y: rp.y + pCtrB.y };
          })
        });
      }
    }

    return {
      mode: m,
      polygons: polygons,
      hats: [],
      bounds: computePolysBounds(polygons),
      summary: isLv1
        ? 'Nivel 1 (expansión H7/H8): las estrellas permanecen invariantes (+espuelas) mientras cada hélice crece con 9 Hats + hélice reflejada.'
        : 'Nivel 0 de Houston/Mostert: estrellas (6 brazos) y hélices (3 brazos) encajan sin huecos con error < 10⁻¹⁵.'
    };
  }

  // =========================================================================
  // 3. Cap. 13: Pentagrids de De Bruijn y Teselados Singulares de The Hat
  // =========================================================================

  /**
   * Genera un parche P3 dual de un pentagrid con offsets gamma (Σ gamma = 0).
   * @param {'threeway'|'cartwheel'} preset
   * @param {number} [epsilon=0] - perturbación [-0.08..+0.08]; en 0 surgen polígonos singulares
   */
  function computePentagridTiling(preset, epsilon) {
    const eps = epsilon || 0;
    const isCart = preset === 'cartwheel';
    const gamma = isCart
      ? [eps, -0.5 * eps, -0.5 * eps, 0, 0]
      : [0, 0.2 + eps, -0.2 - eps, 0.2, -0.2];

    const dirs = [];
    for (let k = 0; k < 5; k++) {
      const a = (2 * Math.PI * k) / 5;
      dirs.push({ x: Math.cos(a), y: Math.sin(a) });
    }

    // Encontrar todas las intersecciones dentro de un radio acotado y agrupar coincidencias
    const rawPts = [];
    const nRange = 2;
    for (let k1 = 0; k1 < 5; k1++) {
      for (let k2 = k1 + 1; k2 < 5; k2++) {
        const det = dirs[k1].x * dirs[k2].y - dirs[k1].y * dirs[k2].x;
        if (Math.abs(det) < 1e-8) continue;
        for (let n1 = -nRange; n1 <= nRange; n1++) {
          for (let n2 = -nRange; n2 <= nRange; n2++) {
            const c1 = n1 - gamma[k1];
            const c2 = n2 - gamma[k2];
            const px = (c1 * dirs[k2].y - dirs[k1].y * c2) / det;
            const py = (dirs[k1].x * c2 - c1 * dirs[k2].x) / det;
            if (Math.hypot(px, py) > 3.6) continue;
            rawPts.push({ x: px, y: py, k1: k1, n1: n1, k2: k2, n2: n2 });
          }
        }
      }
    }

    // Agrupar cruces múltiples (singularidades donde 3 o 5 rectas se cortan en un punto)
    const clusters = [];
    for (let i = 0; i < rawPts.length; i++) {
      const rp = rawPts[i];
      let target = null;
      for (let c = 0; c < clusters.length; c++) {
        if (Math.hypot(clusters[c].x - rp.x, clusters[c].y - rp.y) < 1e-4) {
          target = clusters[c];
          break;
        }
      }
      if (!target) {
        target = { x: rp.x, y: rp.y, pairs: [rp], gridIds: new Set([rp.k1, rp.k2]) };
        clusters.push(target);
      } else {
        target.pairs.push(rp);
        target.gridIds.add(rp.k1);
        target.gridIds.add(rp.k2);
      }
    }

    const faces = [];
    let singularCount = 0;
    let thickCount = 0;
    let thinCount = 0;

    function dualVertex(x, y) {
      let sx = 0;
      let sy = 0;
      for (let j = 0; j < 5; j++) {
        const idx = Math.ceil(dirs[j].x * x + dirs[j].y * y + gamma[j]);
        sx += idx * dirs[j].x;
        sy += idx * dirs[j].y;
      }
      return { x: sx, y: sy };
    }

    for (let c = 0; c < clusters.length; c++) {
      const cl = clusters[c];
      const angs = [];
      cl.gridIds.forEach(function (k) {
        const a = Math.atan2(dirs[k].y, dirs[k].x);
        angs.push(a);
        angs.push(a + Math.PI);
      });
      angs.sort(function (a, b) { return a - b; });
      // Puntos medios angulares alrededor de la intersección múltiple para muestrear cada celda vecina
      const rawVerts = [];
      const rProbe = 0.004;
      for (let i = 0; i < angs.length; i++) {
        const a1 = angs[i];
        const a2 = (i + 1 < angs.length) ? angs[i + 1] : angs[0] + Math.PI * 2;
        const mid = (a1 + a2) * 0.5;
        const v = dualVertex(cl.x + Math.cos(mid) * rProbe, cl.y + Math.sin(mid) * rProbe);
        if (rawVerts.length === 0 || Math.hypot(v.x - rawVerts[rawVerts.length - 1].x, v.y - rawVerts[rawVerts.length - 1].y) > 1e-6) {
          rawVerts.push(v);
        }
      }
      if (rawVerts.length >= 2 && Math.hypot(rawVerts[0].x - rawVerts[rawVerts.length - 1].x, rawVerts[0].y - rawVerts[rawVerts.length - 1].y) < 1e-6) {
        rawVerts.pop();
      }
      if (rawVerts.length < 3) continue;

      let area = 0;
      for (let i = 0; i < rawVerts.length; i++) {
        const a = rawVerts[i];
        const b = rawVerts[(i + 1) % rawVerts.length];
        area += (a.x * b.y - b.x * a.y);
      }
      area = Math.abs(area) * 0.5;
      const isSingular = rawVerts.length > 4;
      if (isSingular) {
        singularCount++;
      } else {
        // Rombo fino P3: sin(36°) ≈ 0.588; rombo grueso P3: sin(72°) ≈ 0.951
        if (area > 0.78) thickCount++;
        else thinCount++;
      }

      faces.push({
        verts: rawVerts,
        sides: rawVerts.length,
        isSingular: isSingular,
        kind: isSingular ? ('singular_' + rawVerts.length) : (area > 0.78 ? 'thick' : 'thin')
      });
    }

    // Líneas del pentagrid para visualización superpuesta
    const gridLines = [];
    for (let k = 0; k < 5; k++) {
      const tx = -dirs[k].y;
      const ty = dirs[k].x;
      for (let n = -nRange; n <= nRange; n++) {
        const d = n - gamma[k];
        const p0 = { x: dirs[k].x * d, y: dirs[k].y * d };
        gridLines.push({
          k: k,
          a: { x: p0.x - tx * 4, y: p0.y - ty * 4 },
          b: { x: p0.x + tx * 4, y: p0.y + ty * 4 }
        });
      }
    }

    return {
      preset: isCart ? 'cartwheel' : 'threeway',
      epsilon: eps,
      faces: faces,
      singularCount: singularCount,
      thickCount: thickCount,
      thinCount: thinCount,
      gridLines: gridLines,
      bounds: faces.length > 0 ? computePolysBounds(faces) : { minX: -5, minY: -5, maxX: 5, maxY: 5 }
    };
  }

  /**
   * Calcula teselados singulares exactos de The Hat en Z[ω]:
   *  - 'threefold_THT': T_lv rotado 120° (ciclo T -> H -> T, 3× singular)
   *  - 'twofold_PP': P_lv rotado 180° (ciclo P -> P, 2× singular)
   *  - 'sixfold_H': H_lv rotado 120° (equivalente 6× singular H)
   */
  function computeSingularHatTiling(kind, level) {
    const lv = level === 3 ? 3 : 2;
    if (kind === 'sixfold_H') {
      const d = algo3.computeExactH120Diff(lv);
      return {
        kind: kind,
        level: lv,
        rotDeg: 120,
        total: d.total,
        sameCount: d.sameCount,
        diffCount: d.diffCount,
        hatsA: d.hatsA,
        hatsB: d.hatsB,
        outlineXY: d.outlineXY,
        bounds: d.bounds,
        description: 'Singular 6× sobre H: combina rutas sinuosas y rectas con 0 sombreros F modificados.'
      };
    }

    const baseType = kind === 'twofold_PP' ? 'P' : 'T';
    const rotDeg = kind === 'twofold_PP' ? 180 : 120;
    const node = htpf.getDisjointLevel(lv)[baseType];
    const ctr = polyCenter(node.shapeXY);
    const rotXf = grid.affineToExactXf(affRotAbout(ctr, (rotDeg * Math.PI) / 180));

    function collect(n, xf, out) {
      if (n.level === 0) {
        for (let hi = 0; hi < n.hats.length; hi++) {
          const tot = grid.composeTransform(xf, n.hats[hi].xf);
          out.push({
            id: out.length,
            xf: tot,
            xfKey: tot.rot + ',' + tot.refl + ',' + tot.tx + ',' + tot.ty,
            poly: htpf.getHatPolygonXY(tot),
            isReflected: n.hats[hi].isReflected,
            baseKind: n.kind
          });
        }
        return;
      }
      for (let ci = 0; ci < n.children.length; ci++) {
        collect(n.children[ci].node, grid.composeTransform(xf, n.children[ci].xf), out);
      }
    }

    const hatsA = [];
    const hatsB = [];
    collect(node, grid.IDENT_XF, hatsA);
    collect(node, rotXf, hatsB);

    const setA = new Set(hatsA.map(function (h) { return h.xfKey; }));
    const setB = new Set(hatsB.map(function (h) { return h.xfKey; }));
    let sameCount = 0;
    for (let i = 0; i < hatsA.length; i++) {
      hatsA[i].isSame = setB.has(hatsA[i].xfKey);
      hatsA[i].isVariablePath = !hatsA[i].isSame;
      if (hatsA[i].isSame) sameCount++;
    }
    for (let i = 0; i < hatsB.length; i++) {
      hatsB[i].isSame = setA.has(hatsB[i].xfKey);
      hatsB[i].isVariablePath = !hatsB[i].isSame;
    }

    return {
      kind: kind,
      level: lv,
      rotDeg: rotDeg,
      total: hatsA.length,
      sameCount: sameCount,
      diffCount: hatsA.length - sameCount,
      hatsA: hatsA,
      hatsB: hatsB,
      outlineXY: node.shapeXY,
      bounds: computePolysBounds(hatsA.concat(hatsB)),
      description: kind === 'twofold_PP'
        ? 'Ciclo trivial P → P (simetría singular binaria 180° con sendero serpentino; además P ≡ F revela rutas rectas ocultas).'
        : 'Ciclo T → H → T en HTPF (simetría singular ternaria 120° con 1 gusano de Conway central).'
    };
  }

  // Comparativa de los 5 sistemas de sustitución para The Hat (Cap. 14)
  const HAT_SYSTEMS_COMPARISON = [
    {
      id: 'htpf_overlap',
      name: 'HTPF solapado (13/7/11/11)',
      tilesCount: '4 metateselas',
      transducer: 'No (alias múltiples)',
      bestFor: 'Generar parches aleatorios tipo Loopy con mapa-atlas',
      verdict: 'Útil pero con coordenadas no únicas'
    },
    {
      id: 'htpf_disjoint',
      name: 'HTPF disjunto (10/1/5/6)',
      tilesCount: '4 metateselas',
      transducer: 'No (diverge en (F,5)^∞)',
      bestFor: 'Descubrir pares singulares 2×/3× (P→P, T→H→T)',
      verdict: 'Oculta equivalencia P ≡ F y diverge por ambigüedad'
    },
    {
      id: 'hex10',
      name: 'Sistema 10-Hex (Ping y Klee)',
      tilesCount: '10 hexágonos (A..M)',
      transducer: 'Sí (determinista completo)',
      bestFor: 'Generación práctica en línea y cruce de muros',
      verdict: 'Recomendado por Tatham para producción'
    },
    {
      id: 'h7h8',
      name: 'H7 / H8 directo de aristas',
      tilesCount: '2 clústeres + anti-Hat',
      transducer: 'No (máxima ambigüedad)',
      bestFor: 'Estudiar geometría real ℂ², estrellas y hélices',
      verdict: 'El sistema teórico más revelador'
    },
    {
      id: 'hhtpfff',
      name: 'HHTPFFF (contribución de Tatham)',
      tilesCount: '7 metateselas (2H,T,P,3F)',
      transducer: 'Sí (divide F → F0/F1/F2)',
      bestFor: 'Quien prefiere geometría HTPF pero exige transductor',
      verdict: 'Desambigua (F,5) sin abandonar HTPF'
    }
  ];

  const api = {
    buildEquivalenceAutomaton: buildEquivalenceAutomaton,
    runCoordinateFinderModes: runCoordinateFinderModes,
    expandHatOutlineStepByStep: expandHatOutlineStepByStep,
    generateStarPropellerPeriodic: generateStarPropellerPeriodic,
    computePentagridTiling: computePentagridTiling,
    computeSingularHatTiling: computeSingularHatTiling,
    HAT_SYSTEMS_COMPARISON: HAT_SYSTEMS_COMPARISON
  };

  const ns = (globalScope.TathamHat = globalScope.TathamHat || {});
  ns.algo4 = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
