'use strict';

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
const ms = require('../mapa_juego/map-studio-engine.js');
const mapWebGL = require('../mapa_juego/map-webgl-renderer.js');

function makeMockStorage() {
  const store = new Map();
  return {
    getItem: function (k) { return store.has(k) ? store.get(k) : null; },
    setItem: function (k, v) { store.set(k, String(v)); },
    removeItem: function (k) { store.delete(k); }
  };
}

function makeMockElementFactory() {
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
      fillRect: noop, strokeRect: noop, clearRect: noop, setTransform: noop, setLineDash: noop,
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
      indeterminate: false,
      hidden: false,
      value: '',
      clientWidth: 1000,
      clientHeight: 720,
      width: 1000,
      height: 720,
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
    el.getBoundingClientRect = function () { return { left: 0, top: 0, width: 1000, height: 720 }; };
    el.getContext = function (type) {
      if (type === 'webgl2') return null;
      return makeMockCtx();
    };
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
        const tagRe = /<(section|nav|header|article|canvas|select|option|button|input|textarea|div|aside|ul|p|h1|h3|h4|span|strong|label)\b([^>]*)>/gi;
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

  return makeElement;
}

function runDomAndPersistenceSmokeTest() {
  const viewPath = path.resolve(__dirname, '../mapa_juego/map-studio-view.js');
  const glPath = path.resolve(__dirname, '../mapa_juego/map-webgl-renderer.js');
  const viewSrc = fs.readFileSync(viewPath, 'utf8');
  const glSrc = fs.readFileSync(glPath, 'utf8');
  assert.strictEqual(/\bwithWorld\b/.test(viewSrc), false, 'map-studio-view.js no debe llamar a withWorld()');
  assert.strictEqual(/\bonClick\s*:/.test(viewSrc), false, 'map-studio-view.js debe usar onClickWorld en createViewport');
  assert.strictEqual(/\bwithWorld\b/.test(glSrc), false, 'map-webgl-renderer.js no debe usar withWorld');
  assert.strictEqual(/\bonClick\s*:/.test(glSrc), false, 'map-webgl-renderer.js no debe usar onClick:');

  const makeElement = makeMockElementFactory();
  global.window = global.window || global;
  global.TathamHat = Object.assign(global.TathamHat || {}, {
    prng: prng,
    palette: palette,
    grid: grid,
    htpf: htpf,
    renderer: renderer,
    algo2Tables: algo2Tables,
    algo2: algo2,
    mapStudio: ms,
    mapWebGL: mapWebGL
  });
  global.document = { createElement: makeElement };
  global.requestAnimationFrame = function () { return 1; };
  global.cancelAnimationFrame = function () {};

  delete require.cache[viewPath];
  require(viewPath);
  const viewMod = global.TathamHat.mapStudioView;
  assert(viewMod, 'Debe exportar TathamHat.mapStudioView');

  const mockStorage = makeMockStorage();
  const container1 = makeElement('div');
  const app1 = viewMod.mountMapStudioApp(container1, { storage: mockStorage });
  assert(app1 && app1.viewport && app1.session && app1.glRenderer);
  assert.strictEqual(app1.glRenderer.supported, false, 'Debe degradar limpio sin WebGL2');

  app1.viewport.renderNow();
  app1.selectTab('grids');
  app1.setGridLevelEnabled(1, true);
  app1.session.updateMetatileGridRule('g_L2_T', { enabled: true, lineWidth: 4.5, label: 'T2-OK' });
  app1.session.updateRule('r_barbarian_kingdom', {
    layer: 22,
    hatSlot: '1',
    targets: ['hat', 'hex_center'],
    alwaysShowLabel: true
  });
  app1.session.adjustRuleLayer('r_barbarian_kingdom', +1);
  app1.viewport.camera.scale = 4.0;
  app1.viewport.renderNow();
  app1.setOriginHex('wingA');
  app1.setColorMode('chirality');
  app1.expandFast(300);
  app1.selectTab('worms');
  app1.setWormVariant('B');
  app1.viewport.renderNow();
  app1.setWormVariant('C');
  app1.viewport.renderNow();
  app1.setWormVariant('A');
  app1.selectTab('inspector');
  app1.selectTab('rules');
  app1.viewport.renderNow();

  assert.strictEqual(ms.STORAGE_KEY, 'tatham_hat_map_studio_v3');
  const rawSaved = mockStorage.getItem(ms.STORAGE_KEY);
  assert(rawSaved && rawSaved.length > 50, 'Debe persistir el estado v3 en storage');

  const container2 = makeElement('div');
  const app2 = viewMod.mountMapStudioApp(container2, { storage: mockStorage });
  const gL1Rules = app2.session.getMetatileGridRules().filter(function (r) { return r.outlineLevel === 1; });
  assert.strictEqual(gL1Rules.every(function (r) { return r.enabled; }), true, 'Grilla Nivel 1 debe persistir activada');
  const gL2T = app2.session.getMetatileGridRules().find(function (r) { return r.id === 'g_L2_T'; });
  assert.strictEqual(gL2T.enabled, true);
  assert.strictEqual(gL2T.lineWidth, 4.5);
  assert.strictEqual(gL2T.label, 'T2-OK');
  const rbRestored = app2.session.getBiomeRules().find(function (r) { return r.id === 'r_barbarian_kingdom'; });
  assert.strictEqual(rbRestored.layer, 23, 'Capa modificada debe persistir');
  assert.strictEqual(rbRestored.hatSlot, '1', 'hatSlot modificado debe persistir');
  assert.deepStrictEqual(rbRestored.targets, ['hat', 'hex_center'], 'targets multi-objetivo debe persistir');
  assert.strictEqual(rbRestored.alwaysShowLabel, true, 'alwaysShowLabel debe persistir');
  assert.strictEqual(app2.session.getRenderBundle().originId, 'wingA');
  app2.viewport.renderNow();

  return {
    persistedBytes: rawSaved.length,
    hatsAfterExpand300: app1.session.getStats().hatCount
  };
}

function assertZeroKiteCollisions(hats, label) {
  const seen = new Set();
  for (let i = 0; i < hats.length; i++) {
    for (let k = 0; k < 8; k++) {
      const wk = grid.transformKite(hats[i].xf, htpf.HAT_KITES[k]);
      const key = wk[0] + ',' + wk[1] + ',' + wk[2];
      assert(!seen.has(key), label + ': colisión de cometa en ' + key);
      seen.add(key);
    }
  }
}

function run() {
  // 1. Verificar WebGL2 triangulación exacta del Hat
  assert.strictEqual(mapWebGL.HAT_TRI_INDICES.length, 33);

  // 2. Verificar cadena inicial T0..T4 y jerarquía H5 podada sobre 2,500+ Hats
  const t0 = Date.now();
  const sessFast = ms.createMapStudioSession({ seed: 42, initialHatsCount: 201 });
  sessFast.expandBatch(2300);
  const fastMs = Date.now() - t0;
  const bundleFast = sessFast.getRenderBundle();
  assert(bundleFast.hats.length >= 2500);
  assert(fastMs < 1000);
  assertZeroKiteCollisions(bundleFast.hats, 'Frontera 2500 Hats');
  assert.strictEqual(bundleFast.hats.every(function (h) { return h.inT4; }), true);

  // 3. Verificar reglas v3: 9 Biomas + 20 Grillas L0-L4
  const defaultBiomes = ms.createDefaultBiomeRules();
  assert.strictEqual(defaultBiomes.length, 9, 'Deben existir 9 reglas de bioma por defecto');
  assert.strictEqual(ms.createDefaultMetatileGridRules().length, 20);

  // 4. Pradera/Bosque en k0 y k1 propias + Ciudades/Reino + hatSlot + Capas y conteo neto
  const sess = ms.createMapStudioSession({ seed: 42, initialHatsCount: 201 });
  const b = sess.getRenderBundle();
  const ev = b.evalResult;
  const mc = ev.matchCounts;
  const rawMc = ev.rawMatchCounts;
  const covMc = ev.coveredCounts;

  // Pradera k0 y Bosque k1 dentro de la propia antitesela H0⊂H1
  const pKites = ev.kiteDraws.filter(function (d) { return d.ruleId === 'r_meadow_adj1'; });
  const bKites = ev.kiteDraws.filter(function (d) { return d.ruleId === 'r_forest_adj2'; });
  assert(pKites.length >= 10 && pKites.length === bKites.length);
  for (let i = 0; i < pKites.length; i++) {
    assert.strictEqual(pKites[i].ownerHatId, bKites[i].ownerHatId, 'Pradera y Bosque pertenecen al mismo Hat antitesela');
    const hatOwner = b.hats.find(function (h) { return h.id === pKites[i].ownerHatId; });
    assert.strictEqual(hatOwner.isReflected, true);
    assert.strictEqual(pKites[i].wk.join(','), hatOwner.worldKites[0].join(','), 'Pradera debe coincidir exactamente con k0 propia');
    assert.strictEqual(bKites[i].wk.join(','), hatOwner.worldKites[1].join(','), 'Bosque debe coincidir exactamente con k1 propia');
  }

  // Verificar nuevas reglas CB, CI y RB
  const rCB = sess.getBiomeRules().find(function (r) { return r.id === 'r_barbarian_city'; });
  const rCI = sess.getBiomeRules().find(function (r) { return r.id === 'r_imperial_city'; });
  const rRB = sess.getBiomeRules().find(function (r) { return r.id === 'r_barbarian_kingdom'; });
  assert.strictEqual(rCB.label, 'CB');
  assert.strictEqual(rCB.fillColor, '#c26a28');
  assert.strictEqual(rCB.fillAlpha, 0.50);
  assert.strictEqual(rCI.label, 'CI');
  assert.strictEqual(rCI.fillColor, '#eab308');
  assert.strictEqual(rCI.fillAlpha, 0.50);
  assert.strictEqual(rRB.label, 'RB');
  assert.strictEqual(rRB.fillColor, '#7c4a21');
  assert.strictEqual(rRB.fillAlpha, 0.50);
  assert(mc.r_barbarian_city > 0 && mc.r_imperial_city > 0 && mc.r_barbarian_kingdom > 0);

  // Verificar invariante neto = bruto - pisado y conflicto C40(T0) sobre C30(CB)
  Object.keys(mc).forEach(function (rid) {
    assert.strictEqual(mc[rid], rawMc[rid] - covMc[rid], 'net debe ser raw - covered para ' + rid);
  });
  assert(covMc.r_barbarian_city >= 1, 'T0 (C40) debe pisar al menos 1 Ciudad Bárbara (C30)');
  assert(covMc.r_barbarian_kingdom >= 1, 'C40/C30/C15 deben pisar parte de Reino Bárbaro (C10)');

  // Subir Reino Bárbaro (C10 -> C45) debe pisar T0 (C40) completamente
  sess.updateRule('r_barbarian_kingdom', { layer: 45 });
  const evRb45 = sess.getRenderBundle().evalResult;
  assert.strictEqual(evRb45.matchCounts.r_t0_chain, 0, 'RB en capa 45 debe dejar T0 (capa 40) en 0 netos');
  assert.strictEqual(evRb45.coveredCounts.r_t0_chain, 1, 'T0 debe reportar 1 pisado');

  // Subir Gusano (C15 -> C80) debe pisar kites k0/k1 dentro del corredor del gusano
  sess.updateRule('r_worm_ridge', { layer: 80 });
  const evWorm80 = sess.getRenderBundle().evalResult;
  assert(evWorm80.coveredCounts.r_meadow_adj1 > 0, 'Gusano hat en capa 80 debe pisar k0 de capa 50 dentro del corredor');

  // Restaurar biomas y probar selector hatSlot en H0
  sess.resetDefaultBiomeRules();
  const h0Slot1 = sess.addRule({
    name: 'Test H0 slot #1',
    layer: 90,
    target: 'hat',
    L0: 'H', L1: 'any', L2: 'any', L3: 'any', L4: 'any',
    hatSlot: '1'
  });
  const evSlot1 = sess.getRenderBundle().evalResult;
  const slot1Draws = evSlot1.hatDraws.filter(function (d) { return d.ruleId === h0Slot1.id; });
  assert(slot1Draws.length > 5 && slot1Draws.every(function (d) {
    const h = b.hats.find(function (x) { return x.id === d.hatId; });
    return h.hatIdx === 1 && !h.isReflected;
  }), 'hatSlot=1 en H0 debe seleccionar solo la tesela #1 no reflejada');
  sess.deleteRule(h0Slot1.id);

  // Reglas multi-objetivo ('hat' + 'hex_center' y 'hat' + 'kite') + alwaysShowLabel
  const multiHatHex = sess.addRule({
    name: 'Test Multi Hat+Hex',
    layer: 85,
    targets: ['hat', 'hex_center'],
    alwaysShowLabel: true,
    L0: 'T', L1: 'H', L2: 'any', L3: 'any', L4: 'any',
    label: 'MULTI'
  });
  const multiHatKite = sess.addRule({
    name: 'Test Multi Hat+Kite',
    layer: 82,
    targets: ['hat', 'kite'],
    L0: 'H', L1: 'H', L2: 'any', L3: 'any', L4: 'any',
    chirality: 'antitile',
    neighborTarget: 'self',
    kiteRole: 'k0',
    label: 'HK'
  });
  const evMulti = sess.getRenderBundle().evalResult;
  const mhDraws = evMulti.hatDraws.filter(function (d) { return d.ruleId === multiHatHex.id; });
  const mvDraws = evMulti.vertexDraws.filter(function (d) { return d.ruleId === multiHatHex.id; });
  assert(mhDraws.length > 0 && mvDraws.length > 0, 'Multi Hat+Hex debe emitir sombreros y centros');
  assert(mhDraws.every(function (d) { return d.label === '' && d.alwaysShowLabel === true; }), 'Hat debe suprimir texto duplicado cuando coexiste con hex_center');
  assert(mvDraws.every(function (d) { return d.label === 'MULTI' && d.alwaysShowLabel === true; }), 'hex_center debe conservar etiqueta MULTI y alwaysShowLabel');
  assert(evMulti.targetMatchCounts[multiHatHex.id].hat > 0 && evMulti.targetMatchCounts[multiHatHex.id].hex_center > 0);
  const mkHats = evMulti.hatDraws.filter(function (d) { return d.ruleId === multiHatKite.id; });
  const mkKites = evMulti.kiteDraws.filter(function (d) { return d.ruleId === multiHatKite.id; });
  assert(mkHats.length > 0 && mkKites.length > 0, 'Multi Hat+Kite no debe autobloquear sus propias cometas');
  assert.strictEqual(evMulti.targetCoveredCounts[multiHatKite.id].kite, 0, 'Kite del mismo ruleId no debe marcarse pisada por sí misma');
  sess.deleteRule(multiHatHex.id);
  sess.deleteRule(multiHatKite.id);

  // Grillas maestro L1
  sess.setGridLevelEnabled(1, true);
  const mcL1 = sess.getRenderBundle().evalResult.matchCounts;
  assert(mcL1.g_L1_H > 0 && mcL1.g_L1_T > 0 && mcL1.g_L1_P > 0 && mcL1.g_L1_F > 0);
  sess.setGridLevelEnabled(1, false);

  // Round-trip JSON v3
  const exportedJsonV3 = sess.exportRulesJson();
  const parsedV3 = JSON.parse(exportedJsonV3);
  assert.strictEqual(parsedV3.version, 3);
  sess.deleteRule('r_radial_edges');
  assert.strictEqual(sess.getBiomeRules().length, 8);
  sess.importRulesJson(exportedJsonV3);
  assert.strictEqual(sess.getBiomeRules().length, 9);

  // 5. Gusanos y viaje axial
  const worms = sess.getWorms();
  const gWorm = worms.find(function (wm) { return wm.id === 'global_tht_120'; });
  const patchB = ms.buildWormVariantPatch(b.hats, gWorm, 'B', ms.createAnchoredH5Hierarchy());
  assertZeroKiteCollisions(patchB.hats, 'Variante B');
  const travelRes = sess.expandAroundAxial(6, -3, 35);
  assert(travelRes.added > 0);

  // 6. Smoke test DOM + localStorage v3
  const domRes = runDomAndPersistenceSmokeTest();

  return {
    fast2500Ms: fastMs,
    fastHatsTotal: bundleFast.hats.length,
    defaultBiomes: defaultBiomes.length,
    cbNetAndCov: mc.r_barbarian_city + '/' + covMc.r_barbarian_city,
    ciNet: mc.r_imperial_city,
    rbNetAndCov: mc.r_barbarian_kingdom + '/' + covMc.r_barbarian_kingdom,
    meadowK0Count: pKites.length,
    persistedBytes: domRes.persistedBytes,
    domExpandTotal: domRes.hatsAfterExpand300
  };
}

if (require.main === module) {
  console.log('MapStudio v3 OK:', run());
}

module.exports = { run };
