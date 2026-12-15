const assert = require('assert');
const fs = require('fs');
const path = require('path');

const prng = require('../common/prng.js');
const palette = require('../common/palette.js');
const grid = require('../common/hex-kite-grid.js');
const htpf = require('../common/htpf-system.js');
const renderer = require('../common/canvas-renderer.js');
const algo2Tables = require('../algoritmo_2_coordenadas_combinatorias/algo2-tables.js');
const algo2 = require('../algoritmo_2_coordenadas_combinatorias/algo2-engine.js');
const algo3 = require('../algoritmo_3_transductores_y_cuatro_colores/transducer-engine.js');

function runDomMountSmokeTest() {
  const viewPath = path.resolve(__dirname, '../algoritmo_3_transductores_y_cuatro_colores/transducer-view.js');
  const viewSrc = fs.readFileSync(viewPath, 'utf8');
  assert.strictEqual(/\bwithWorld\b/.test(viewSrc), false, 'transducer-view.js no debe llamar a withWorld()');
  assert.strictEqual(/\bonClick\s*:/.test(viewSrc), false, 'transducer-view.js debe usar onClickWorld en createViewport');

  // Mock DOM ligero para ejecutar los 5 laboratorios en Node y verificar cero excepciones en montaje y clic
  function makeClassList(el) {
    const set = new Set();
    return {
      add: function (c) { set.add(c); },
      remove: function (c) { set.delete(c); },
      toggle: function (c, force) {
        if (force === undefined) {
          if (set.has(c)) set.delete(c); else set.add(c);
        } else if (force) set.add(c); else set.delete(c);
      },
      contains: function (c) { return set.has(c); },
      setFromStr: function (s) {
        set.clear();
        String(s || '').split(/\s+/).filter(Boolean).forEach(function (c) { set.add(c); });
      },
      toStr: function () { return Array.from(set).join(' '); }
    };
  }

  function makeMockCtx() {
    const noop = function () {};
    return {
      save: noop, restore: noop, beginPath: noop, closePath: noop,
      moveTo: noop, lineTo: noop, arc: noop, fill: noop, stroke: noop,
      fillRect: noop, strokeRect: noop, setTransform: noop, setLineDash: noop,
      fillText: noop,
      fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, lineJoin: 'round',
      globalAlpha: 1, font: '12px sans-serif', textAlign: 'left', textBaseline: 'top'
    };
  }

  function makeElement(tagName, attrs) {
    const el = {
      tagName: String(tagName || 'DIV').toUpperCase(),
      attrs: Object.assign({}, attrs || {}),
      children: [],
      listeners: {},
      style: {},
      checked: false,
      value: '',
      clientWidth: 800,
      clientHeight: 460,
      width: 800,
      height: 460,
      _innerHTML: ''
    };
    el.classList = makeClassList(el);
    if (el.attrs.class) el.classList.setFromStr(el.attrs.class);
    if (el.attrs.value != null) el.value = el.attrs.value;
    if (el.attrs.checked != null) el.checked = true;

    el.getAttribute = function (k) { return el.attrs[k] !== undefined ? el.attrs[k] : null; };
    el.setAttribute = function (k, v) { el.attrs[k] = String(v); };
    el.addEventListener = function (ev, fn) {
      if (!el.listeners[ev]) el.listeners[ev] = [];
      el.listeners[ev].push(fn);
    };
    el.dispatchEvent = function (ev) {
      const list = el.listeners[ev.type] || [];
      for (let i = 0; i < list.length; i++) list[i](ev);
    };
    el.click = function () {
      el.dispatchEvent({ type: 'click', target: el, preventDefault: function () {} });
    };
    el.getBoundingClientRect = function () { return { left: 0, top: 0, width: 800, height: 460 }; };
    el.getContext = function () { return makeMockCtx(); };

    el.querySelectorAll = function (sel) {
      const out = [];
      function matches(node) {
        if (node === el) return false;
        if (sel === 'canvas') return node.tagName === 'CANVAS';
        const mAttr = sel.match(/^\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]$/);
        if (mAttr) {
          const val = node.getAttribute(mAttr[1]);
          if (val === null) return false;
          return mAttr[2] !== undefined ? val === mAttr[2] : true;
        }
        return false;
      }
      function walk(node) {
        for (let i = 0; i < node.children.length; i++) {
          const c = node.children[i];
          if (matches(c)) out.push(c);
          walk(c);
        }
      }
      walk(el);
      return out;
    };
    el.querySelector = function (sel) { return el.querySelectorAll(sel)[0] || null; };

    Object.defineProperty(el, 'innerHTML', {
      get: function () { return el._innerHTML; },
      set: function (html) {
        el._innerHTML = String(html || '');
        el.children = [];
        // Parseo liviano de etiquetas interactivas relevantes para pruebas de montaje y eventos
        const tagRe = /<(canvas|select|option|button|input|div|aside|ul|p|h3|h4|span)\b([^>]*)>/gi;
        let m;
        let lastSelect = null;
        while ((m = tagRe.exec(el._innerHTML)) !== null) {
          const tag = m[1];
          const rawAttrs = m[2];
          const attrsObj = {};
          const aRe = /([a-zA-Z0-9_-]+)(?:="([^"]*)")?/g;
          let am;
          while ((am = aRe.exec(rawAttrs)) !== null) {
            attrsObj[am[1]] = am[2] !== undefined ? am[2] : '';
          }
          const child = makeElement(tag, attrsObj);
          el.children.push(child);
          if (tag.toLowerCase() === 'select') lastSelect = child;
          if (tag.toLowerCase() === 'option' && lastSelect && attrsObj.selected !== undefined && attrsObj.value != null) {
            lastSelect.value = attrsObj.value;
          }
        }
      }
    });
    return el;
  }

  global.window = global.window || global;
  global.TathamHat = Object.assign(global.TathamHat || {}, {
    prng: prng,
    palette: palette,
    grid: grid,
    htpf: htpf,
    renderer: renderer,
    algo2Tables: algo2Tables,
    algo2: algo2,
    algo3: algo3
  });
  global.document = {
    createElement: makeElement
  };
  global.requestAnimationFrame = function () { return 1; };
  global.cancelAnimationFrame = function () {};

  delete require.cache[viewPath];
  require(viewPath);
  const algo3View = global.TathamHat.algo3View;
  assert(algo3View, 'Debe exportar TathamHat.algo3View');

  const mountNames = [
    'mountFourColorLab',
    'mountInfiniteWallLab',
    'mountTransducerWorkbench',
    'mountHtpfAmbiguityLab',
    'mountSymmetryAndAutomataLab'
  ];

  const mounted = {};
  for (let i = 0; i < mountNames.length; i++) {
    const fnName = mountNames[i];
    const container = makeElement('div');
    const ctrl = algo3View[fnName](container);
    assert(ctrl, fnName + ' debe retornar un controlador válido');
    if (ctrl.viewport && typeof ctrl.viewport.renderNow === 'function') {
      ctrl.viewport.renderNow();
    }
    mounted[fnName] = { container: container, ctrl: ctrl };
  }

  // Ejercer eventos reales sin perder cámara ni lanzar errores
  mounted.mountFourColorLab.ctrl.toggleChirality();
  mounted.mountFourColorLab.ctrl.viewport.renderNow();
  mounted.mountFourColorLab.ctrl.highlightOverlapPair();
  mounted.mountFourColorLab.ctrl.viewport.renderNow();

  mounted.mountInfiniteWallLab.ctrl.setDepth(2);
  mounted.mountInfiniteWallLab.ctrl.viewport.renderNow();

  mounted.mountTransducerWorkbench.ctrl.selectPreset('spur_broken');
  mounted.mountTransducerWorkbench.ctrl.selectPreset('spur_fixed');
  mounted.mountTransducerWorkbench.ctrl.selectPreset('htpf_ambiguous');

  mounted.mountHtpfAmbiguityLab.ctrl.setVariant('diff');
  mounted.mountHtpfAmbiguityLab.ctrl.viewport.renderNow();

  mounted.mountSymmetryAndAutomataLab.ctrl.setMode('auraE2');
  mounted.mountSymmetryAndAutomataLab.ctrl.viewport.renderNow();

  return mountNames.length;
}

function run() {
  // 1. Cap. 6: Coloración sistemática en 4 colores + cociente hexagonal
  const patchH2 = algo2.createCoordinatePatch({ rootKind: 'H', rootLevel: 2 });
  const fc = algo3.computeHatFourColouring(patchH2.tiles);
  assert.strictEqual(fc.conflicts, 0, 'La 4-coloración de H2 debe tener 0 conflictos');
  assert.strictEqual(fc.specialCount, 22, 'H2 debe tener 22 antiteselas especiales');
  assert.strictEqual(fc.fusedPairs.length, 22, 'Cada antitesela debe emparejarse con H[2]');
  assert(fc.quotientEdges.length > 200, 'Debe construir el grafo cociente hexagonal');
  assert(fc.kitemapOverlapPair && fc.kitemapOverlapPair.cU !== fc.kitemapOverlapPair.cV, 'Debe encontrar un par no azul válido');

  // 2. Cap. 7: Muros infinitos exactos (F_0 ⊂ F_1 ⊂ F_2 ⊂ F_3)
  const wall3 = algo3.buildInfiniteWallExpansion(4, 3);
  assert.strictEqual(wall3.tiles.length, 770, 'F_3 anclado debe tener 770 sombreros');
  assert.strictEqual(wall3.exposedAnchorEdges, 14, 'Las 14 aristas exteriores de F_0 permanecen expuestas');
  assert.deepStrictEqual(wall3.levelCounts, [2, 16, 112, 770]);

  const sufP2 = algo3.simulateRandomSuffixExperiment('p2', 6, 2024);
  assert(sufP2.rows.length === 6 && sufP2.rows.every(function (r) { return r.output.indexOf('B2,A,B,A,B') === 0; }),
    'En P2 todo sufijo aleatorio debe iniciar igual');

  // 3. Cap. 8: Transductor real Penrose P2 (29 estados DFA), completitud, (s,r) y espuelas
  const p2 = algo3.buildPenroseP2System();
  assert.strictEqual(p2.fst.states.length, 29, 'Penrose P2 debe determinizarse en 29 estados DFA');
  assert.strictEqual(p2.fst.diverged, false);
  assert.strictEqual(p2.completeness.complete, true, 'Penrose P2 debe pasar el test de completitud');
  assert.strictEqual(p2.completeness.missing.length, 0);

  const abbu = algo3.runTransducerFinite(p2.fst, ['A1', 'B', 'B', 'U']);
  assert.strictEqual(abbu.ok, true);
  assert.strictEqual(abbu.output, 'B2,U,U,U,');

  const wallInf = algo3.runTransducerInfinitary(p2.fst, ['A1', 'B'], ['A', 'B']);
  assert.strictEqual(wallInf.ok, true);
  assert.strictEqual(wallInf.outPrefix + '|' + wallInf.outPeriod, 'B2,|A,B,');

  const sunInf = algo3.runTransducerInfinitary(p2.fst, ['A2'], ['V', 'B', 'U', 'A']);
  assert.strictEqual(sunInf.ok, true);
  assert.strictEqual(sunInf.outPrefix + '|' + sunInf.outPeriod, 'B1,|U,A,V,B,');

  const demoFst = algo3.buildDeterministicTransducer(algo3.getPresetFstSpec('article_demo'));
  assert.strictEqual(algo3.runTransducerFinite(demoFst, ['a', 'b']).output, 'x');
  assert.strictEqual(algo3.runTransducerFinite(demoFst, ['a', 'c']).output, 'yy');

  const spurBroken = algo3.getPresetFstSpec('spur_broken');
  const spurFixed = algo3.getPresetFstSpec('spur_fixed');
  assert.strictEqual(spurBroken.completeness.complete, false, 'Espuela sin arreglo debe fallar completitud');
  assert.strictEqual(spurFixed.completeness.complete, true, 'Espuela con slide-sideways debe ser completa');

  const htpfAmb = algo3.getPresetFstSpec('htpf_ambiguous');
  assert.strictEqual(htpfAmb.prebuiltFst.diverged, true, 'HTPF ambiguo debe divergir al intentar determinizar');

  // 4. Cap. 9: Diff exacto Z[ω] bajo rotación 120° de H + poda NFA
  const d1 = algo3.computeExactH120Diff(1);
  const d2 = algo3.computeExactH120Diff(2);
  const d3 = algo3.computeExactH120Diff(3);
  assert.strictEqual(d1.sameCount + '/' + d1.diffCount, '14/11');
  assert.strictEqual(d2.sameCount + '/' + d2.diffCount, '128/41');
  assert.strictEqual(d3.sameCount + '/' + d3.diffCount, '1003/153');
  assert.strictEqual(d1.diffFCount + d2.diffFCount + d3.diffFCount, 0, 'Ningún sombrero F cambia bajo rotación 120°');

  // 5. Cap. 10: Simetrías exactas sin solapamiento de cometas y buscador de ciclos
  const s3a = algo3.generateSymmetricHatPatch('threefoldA', 2);
  const s3b = algo3.generateSymmetricHatPatch('threefoldB', 2);
  const s2 = algo3.generateSymmetricHatPatch('twofold', 2);
  assert.strictEqual(s3a.tiles.length, 336);
  assert.strictEqual(s3b.tiles.length, 336);
  assert.strictEqual(s2.tiles.length, 224);
  assert.strictEqual(s3a.kiteOverlaps + s3b.kiteOverlaps + s2.kiteOverlaps, 0, 'Las simetrías tienen 0 cometas solapadas');

  const cyc = algo3.findInfiniteWallCycles(p2);
  assert(cyc.cycles.length >= 2, 'Debe descubrir ciclos de muro infinito en P2');
  assert(cyc.multiCycleNode, 'Debe existir nodo con >= 2 ciclos para muros aperiódicos');

  const mountedCount = runDomMountSmokeTest();

  return {
    fourColorConflicts: fc.conflicts,
    wallAnchorEdges: wall3.exposedAnchorEdges,
    p2DfaStates: p2.fst.states.length,
    p2Missing: p2.completeness.missing.length,
    h120DiffLv3: d3.sameCount + '/' + d3.diffCount + ' (diffF=' + d3.diffFCount + ')',
    symOverlaps: 0,
    wallCyclesFound: cyc.cycles.length,
    mountedLabsVerified: mountedCount
  };
}

module.exports = { run: run };
