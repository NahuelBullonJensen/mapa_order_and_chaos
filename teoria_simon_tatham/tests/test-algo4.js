const assert = require('assert');
const fs = require('fs');
const path = require('path');

const prng = require('../common/prng.js');
const palette = require('../common/palette.js');
const grid = require('../common/hex-kite-grid.js');
const htpf = require('../common/htpf-system.js');
const renderer = require('../common/canvas-renderer.js');
const algo3 = require('../algoritmo_3_transductores_y_cuatro_colores/transducer-engine.js');
const algo4 = require('../algoritmo_4_seguimiento_y_h7h8/followup-engine.js');

function runDomMountSmokeTest() {
  const viewPath = path.resolve(__dirname, '../algoritmo_4_seguimiento_y_h7h8/followup-view.js');
  const viewSrc = fs.readFileSync(viewPath, 'utf8');
  assert.strictEqual(/\bwithWorld\b/.test(viewSrc), false, 'followup-view.js no debe llamar a withWorld()');
  assert.strictEqual(/\bonClick\s*:/.test(viewSrc), false, 'followup-view.js debe usar onClickWorld en createViewport');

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
    el.getBoundingClientRect = function () { return { left: 0, top: 0, width: 800, height: 460 }; };
    el.getContext = function () { return makeMockCtx(); };
    el.querySelectorAll = function (sel) {
      const out = [];
      function matches(node) {
        if (node === el) return false;
        if (sel === 'canvas') return node.tagName === 'CANVAS';
        if (sel === 'h4') return node.tagName === 'H4';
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
    algo3: algo3,
    algo4: algo4
  });
  global.document = { createElement: makeElement };
  global.requestAnimationFrame = function () { return 1; };
  global.cancelAnimationFrame = function () {};

  delete require.cache[viewPath];
  require(viewPath);
  const algo4View = global.TathamHat.algo4View;
  assert(algo4View, 'Debe exportar TathamHat.algo4View');

  const mountNames = [
    'mountEquivalenceLab',
    'mountH7H8Lab',
    'mountSingularTilingsLab',
    'mountStarsPropellersLab'
  ];

  const mounted = {};
  for (let i = 0; i < mountNames.length; i++) {
    const fnName = mountNames[i];
    const container = makeElement('div');
    const ctrl = algo4View[fnName](container);
    assert(ctrl, fnName + ' debe retornar un controlador válido');
    if (ctrl.viewport && typeof ctrl.viewport.renderNow === 'function') {
      ctrl.viewport.renderNow();
    }
    mounted[fnName] = ctrl;
  }

  // Cambiar modos en vivo y re-renderizar sin lanzar errores
  mounted.mountEquivalenceLab.setStep(2);
  mounted.mountEquivalenceLab.setStep(4);

  mounted.mountH7H8Lab.setShape('reflected_hat');
  mounted.mountH7H8Lab.viewport.renderNow();
  mounted.mountH7H8Lab.setShape('double_hat');
  mounted.mountH7H8Lab.viewport.renderNow();

  mounted.mountSingularTilingsLab.setHatSingular('twofold_PP');
  mounted.mountSingularTilingsLab.viewport.renderNow();
  mounted.mountSingularTilingsLab.setPentagridCartwheel(0);
  mounted.mountSingularTilingsLab.viewport.renderNow();

  mounted.mountStarsPropellersLab.setMode('periodic1');
  mounted.mountStarsPropellersLab.viewport.renderNow();
  mounted.mountStarsPropellersLab.setMode('limit_star');
  mounted.mountStarsPropellersLab.viewport.renderNow();

  return mountNames.length;
}

function run() {
  // 1. Cap. 11: Fusión por relaciones de equivalencia (Union-Find) y Buscador de Coordenadas
  const eq = algo4.buildEquivalenceAutomaton(['abc', 'abdbc']);
  assert.strictEqual(eq.quotientStates.length, 4, '{"abc","abdbc"} debe condensar a 4 clases de equivalencia');
  assert.strictEqual(eq.testString('abdbdbdbc'), true, 'Debe aceptar repeticiones de bd inducidas por equivalencia');
  assert.strictEqual(eq.testString('abd'), false, 'No debe aceptar prefijos incompletos');

  const cf = algo4.runCoordinateFinderModes(42);
  assert.strictEqual(cf.randomExtensions.length, 5);
  assert.strictEqual(cf.simplestPeriodic.input, 'A1 B (AB)^∞');

  // 2. Cap. 12: Expansiones exactas de aristas H7/H8
  const hatExp = algo4.expandHatOutlineStepByStep('hat');
  assert(Math.abs(hatExp.areaRatio - 8) < 1e-6, 'Hat normal debe expandirse a área +8× (H8)');
  assert.strictEqual(hatExp.cleanOutEdges.length, 42);
  assert(hatExp.closeErr < 1e-6);

  const antiHat = algo4.expandHatOutlineStepByStep('reflected_hat');
  assert(Math.abs(antiHat.areaRatio + 1) < 1e-6, 'Antitesela debe expandirse a Anti-Hat (-1×)');
  assert.strictEqual(antiHat.cleanOutEdges.length, 14);
  assert(antiHat.closeErr < 1e-6);

  const dblHat = algo4.expandHatOutlineStepByStep('double_hat');
  assert.strictEqual(dblHat.inputEdges.length, 20);
  assert(Math.abs(dblHat.outputInHats - 7) < 1e-6, 'Doble Hat debe equivaler exactamente a 7 Hats (H7)');
  assert(Math.abs(dblHat.areaRatio - 3.5) < 1e-6);

  const propExp = algo4.expandHatOutlineStepByStep('propeller');
  const hatArea = hatExp.inputArea;
  assert(Math.abs((propExp.outputArea - propExp.inputArea) / hatArea - 9) < 1e-6,
    'Hélice debe crecer exactamente en +9 Sombreros');

  const reflProp = algo4.expandHatOutlineStepByStep('reflected_propeller');
  assert(Math.abs(reflProp.areaRatio - 1) < 1e-6, 'Hélice reflejada debe mantener razón +1×');

  const starExp = algo4.expandHatOutlineStepByStep('star');
  assert(Math.abs(starExp.areaRatio - 1) < 1e-6, 'Estrella debe permanecer invariante (+1×)');
  assert.strictEqual(starExp.cleanOutEdges.length, 24);

  // 3. Cap. 13: Pentagrids singulares & Singulares exactos de The Hat en Z[ω]
  const pg0 = algo4.computePentagridTiling('threeway', 0);
  const pgPos = algo4.computePentagridTiling('threeway', 0.04);
  const pgNeg = algo4.computePentagridTiling('threeway', -0.04);
  assert(pg0.singularCount > 0, 'Pentagrid con ε=0 debe detectar hexágonos singulares');
  assert.strictEqual(pgPos.singularCount, 0, 'Con ε=+0.04 solo debe haber rombos P3');
  assert.strictEqual(pgNeg.singularCount, 0, 'Con ε=-0.04 solo debe haber rombos P3');

  const t3 = algo4.computeSingularHatTiling('threefold_THT', 3);
  const p2Sing = algo4.computeSingularHatTiling('twofold_PP', 2);
  const p3Sing = algo4.computeSingularHatTiling('twofold_PP', 3);
  assert.strictEqual(t3.sameCount + '/' + t3.diffCount, '128/41');
  assert.strictEqual(p2Sing.sameCount + '/' + p2Sing.diffCount, '66/30');
  assert.strictEqual(p3Sing.sameCount + '/' + p3Sing.diffCount, '546/112');

  // 4. Cap. 14: Periódico Estrellas + Hélices y montaje DOM de los 4 nuevos laboratorios
  const sp0 = algo4.generateStarPropellerPeriodic('periodic0');
  const sp1 = algo4.generateStarPropellerPeriodic('periodic1');
  assert(sp0.polygons.length > 0 && Number.isFinite(sp0.bounds.minX));
  assert(sp1.polygons.length > 0 && Number.isFinite(sp1.bounds.minX));

  const mountedLabsVerified = runDomMountSmokeTest();

  return {
    eqClasses: eq.quotientStates.length,
    h8Ratio: Number(hatExp.areaRatio.toFixed(2)),
    antiHatRatio: Number(antiHat.areaRatio.toFixed(2)),
    h7OutHats: Number(dblHat.outputInHats.toFixed(2)),
    propAddedHats: Number(((propExp.outputArea - propExp.inputArea) / hatArea).toFixed(2)),
    pentagridSingularsAt0: pg0.singularCount,
    hatSingP3: p3Sing.sameCount + '/' + p3Sing.diffCount,
    mountedLabsVerified: mountedLabsVerified
  };
}

module.exports = { run: run };
