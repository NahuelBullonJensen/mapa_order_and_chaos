'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const prng = require('../common/prng.js');
const palette = require('../common/palette.js');
const grid = require('../common/hex-kite-grid.js');
const htpf = require('../common/htpf-system.js');
const renderer = require('../common/canvas-renderer.js');
const algo1 = require('../algoritmo_1_expansion_recursiva/algo1-engine.js');
const algo2Tables = require('../algoritmo_2_coordenadas_combinatorias/algo2-tables.js');
const algo2 = require('../algoritmo_2_coordenadas_combinatorias/algo2-engine.js');
const algo3 = require('../algoritmo_3_transductores_y_cuatro_colores/transducer-engine.js');
const algo4 = require('../algoritmo_4_seguimiento_y_h7h8/followup-engine.js');
const comparador = require('../resumen_comparativo/comparador-engine.js');

function runDomMountSmokeTest() {
  const viewPath = path.resolve(__dirname, '../resumen_comparativo/comparador-view.js');
  const viewSrc = fs.readFileSync(viewPath, 'utf8');
  assert.strictEqual(/\bwithWorld\b/.test(viewSrc), false, 'comparador-view.js no debe llamar a withWorld()');
  assert.strictEqual(/\bonClick\s*:/.test(viewSrc), false, 'comparador-view.js debe usar onClickWorld en createViewport');

  function makeClassList() {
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
      }
    };
  }

  function makeMockCtx() {
    const noop = function () {};
    return {
      save: noop, restore: noop, beginPath: noop, closePath: noop,
      moveTo: noop, lineTo: noop, arc: noop, fill: noop, stroke: noop,
      fillRect: noop, strokeRect: noop, setTransform: noop, setLineDash: noop,
      fillText: noop, strokeText: noop,
      fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, lineJoin: 'round', lineCap: 'round',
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
      clientWidth: 640,
      clientHeight: 320,
      width: 640,
      height: 320,
      textContent: '',
      _innerHTML: ''
    };
    el.classList = makeClassList();
    if (el.attrs.class) el.classList.setFromStr(el.attrs.class);
    if (el.attrs.value != null) el.value = el.attrs.value;
    if (el.attrs.checked != null) el.checked = true;

    el.getAttribute = function (k) { return el.attrs[k] !== undefined ? el.attrs[k] : null; };
    el.setAttribute = function (k, v) { el.attrs[k] = String(v); };
    el.addEventListener = function (ev, fn) {
      if (!el.listeners[ev]) el.listeners[ev] = [];
      el.listeners[ev].push(fn);
    };
    el.getBoundingClientRect = function () { return { left: 0, top: 0, width: 640, height: 320 }; };
    el.getContext = function () { return makeMockCtx(); };
    el.closest = function () { return null; };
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
        const tagRe = /<(article|header|canvas|select|option|button|input|div|aside|ul|p|h3|h4|span|strong|label)\b([^>]*)>/gi;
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
    algo1: algo1,
    algo2Tables: algo2Tables,
    algo2: algo2,
    algo3: algo3,
    algo4: algo4,
    comparador: comparador
  });
  global.document = { createElement: makeElement };
  global.requestAnimationFrame = function () { return 1; };
  global.cancelAnimationFrame = function () {};

  delete require.cache[viewPath];
  require(viewPath);
  const comparadorView = global.TathamHat.comparadorView;
  assert(comparadorView, 'Debe exportar TathamHat.comparadorView');

  const container = makeElement('div');
  const ctrl = comparadorView.mountParallelComparatorLab(container);
  assert(ctrl, 'mountParallelComparatorLab debe retornar controlador válido');
  assert.strictEqual(ctrl.viewports.length, 4, 'Debe montar exactamente 4 viewports en paralelo');

  ctrl.viewports.forEach(function (vp) { vp.renderNow(); });
  ctrl.stepAll();
  ctrl.stepMany(15);
  ctrl.selectUseCase('infinite_world');
  ctrl.setColorMode('chirality');
  const bRes = ctrl.runBenchmark();
  assert(bRes && bRes.rows.length === 3, 'runBenchmark debe devolver 3 filas');
  ctrl.viewports.forEach(function (vp) { vp.renderNow(); });

  return ctrl.viewports.length;
}

function run() {
  // 1. Perfiles y recetas de casos de uso
  assert.strictEqual(comparador.ALGORITHM_PROFILES.length, 5, 'Debe haber 5 perfiles comparativos');
  assert.strictEqual(comparador.USE_CASE_RECIPES.length, 7, 'Debe haber 7 recetas de casos de uso');

  const profileIds = new Set(comparador.ALGORITHM_PROFILES.map(function (p) { return p.id; }));
  comparador.USE_CASE_RECIPES.forEach(function (r) {
    assert(profileIds.has(r.primaryAlgoId), 'primaryAlgoId inválido en receta: ' + r.id);
    assert(profileIds.has(r.secondaryAlgoId), 'secondaryAlgoId inválido en receta: ' + r.id);
  });

  // 2. Arena paralela sobre semilla 42, meta 32
  const arena = comparador.createParallelArena({ seed: 42, targetHats: 32 });
  const snap0 = arena.getSnapshot();
  assert.strictEqual(snap0.tick, 0);
  assert.strictEqual(snap0.lanes.algo1.hats, 0);
  assert.strictEqual(snap0.lanes.algo2.hats, 1);
  assert.strictEqual(snap0.lanes.algo3.hats, 0);
  assert.strictEqual(snap0.lanes.algo4.hats, 0);

  const progressed = arena.stepManyAll(10);
  assert.strictEqual(progressed, 10, 'stepManyAll(10) debe avanzar 10 ticks');

  const snapEnd = arena.runAllToTarget();
  assert.strictEqual(snapEnd.allDone, true, 'La arena debe alcanzar la meta en todos los carriles');

  assert(snapEnd.lanes.algo1.extraValue > 0, 'Alg. 1 debe haber podado hojas innecesarias');
  assert(snapEnd.lanes.algo1.hats >= 32, 'Alg. 1 debe alcanzar 32 Hats en su ventana');

  assert.strictEqual(snapEnd.lanes.algo2.hats, 32, 'Alg. 2 debe alcanzar exactamente 32 Hats sin colisiones');

  assert.strictEqual(snapEnd.lanes.algo3.hats, 32, 'Alg. 3 debe revelar 32 Hats sobre el muro F2');
  assert.strictEqual(snapEnd.lanes.algo3.state.conflicts, 0, 'Alg. 3 debe tener 0 conflictos de 4 colores');
  assert(snapEnd.lanes.algo3.extraValue > 0, 'Alg. 3 debe contabilizar transiciones reales del FST');

  assert(snapEnd.lanes.algo4.hats >= 32, 'Alg. 4 debe alcanzar >= 32 Hats netos');
  assert(snapEnd.lanes.algo4.extraValue > 0, 'Alg. 4 debe contabilizar espuelas canceladas');
  const hadAntiHat = snapEnd.lanes.algo4.state.stages.some(function (st) {
    return st.kind === 'reflected_hat' && st.deltaHats === -1 && st.completed;
  });
  assert.strictEqual(hadAntiHat, true, 'Alg. 4 debe ejecutar la etapa Anti-Hat (-1)');

  // 3. Benchmark comparativo real
  const bench = comparador.runComparativeBenchmark(42, [16, 32]);
  assert.strictEqual(bench.rows.length, 2);
  assert.strictEqual(bench.rows[0].targetHats, 16);
  assert.strictEqual(bench.rows[1].targetHats, 32);

  // 4. Montaje DOM simulado de los 4 viewports del Capítulo 15
  const mountedViewportsVerified = runDomMountSmokeTest();

  return {
    profiles: comparador.ALGORITHM_PROFILES.length,
    recipes: comparador.USE_CASE_RECIPES.length,
    race32Steps: {
      a1: snapEnd.lanes.algo1.steps,
      a2: snapEnd.lanes.algo2.steps,
      a3: snapEnd.lanes.algo3.steps,
      a4: snapEnd.lanes.algo4.steps
    },
    algo1PrunedSaved: snapEnd.lanes.algo1.extraValue,
    algo4NetHats: snapEnd.lanes.algo4.hats,
    mountedViewportsVerified: mountedViewportsVerified
  };
}

if (require.main === module) {
  console.log('Comparador OK:', run());
}

module.exports = { run };
