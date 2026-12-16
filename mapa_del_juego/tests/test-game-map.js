/**
 * @fileoverview Suite de pruebas automatizadas para `mapa_del_juego/` (streaming, T4 square zoom, Algo 2, Gusano A, 1/16 kite, checkpoints y DOM).
 */
'use strict';

const assert = require('assert');
const defaultRules = require('../rules/default-map-rules.js');
const grid = require('../src/core/hex-kite-grid.js');
const htpf = require('../src/core/htpf-infinite.js');
const rulesMod = require('../src/core/rules-evaluator.js');
const engine = require('../src/core/streaming-world-engine.js');
const checkpointsMod = require('../src/ui/checkpoints-store.js');
const algo2 = require('../../teoria_simon_tatham/algoritmo_2_coordenadas_combinatorias/algo2-engine.js');

function makeMockStorage() {
  const map = new Map();
  return {
    getItem: function (k) { return map.has(k) ? map.get(k) : null; },
    setItem: function (k, v) { map.set(String(k), String(v)); },
    removeItem: function (k) { map.delete(String(k)); },
    _dump: function () { return map; }
  };
}

function makeMockCanvas2d() {
  return {
    beginPath: function () {},
    moveTo: function () {},
    lineTo: function () {},
    closePath: function () {},
    arc: function () {},
    fill: function () {},
    stroke: function () {},
    setLineDash: function () {},
    save: function () {},
    restore: function () {},
    clearRect: function () {},
    fillRect: function () {},
    fillText: function () {},
    strokeText: function () {},
    setTransform: function () {}
  };
}

function makeMockElement(tag) {
  const el = {
    tagName: String(tag || 'div').toUpperCase(),
    attributes: {},
    style: {},
    value: '',
    checked: false,
    hidden: false,
    className: '',
    listeners: {},
    children: [],
    classList: {
      toggle: function () {},
      add: function () {},
      remove: function () {}
    },
    addEventListener: function (type, fn) {
      if (!el.listeners[type]) el.listeners[type] = [];
      el.listeners[type].push(fn);
    },
    dispatchEvent: function (ev) {
      const list = el.listeners[ev.type] || [];
      ev.target = ev.target || el;
      ev.preventDefault = ev.preventDefault || function () {};
      for (let i = 0; i < list.length; i++) list[i](ev);
    },
    setAttribute: function (k, v) { el.attributes[k] = String(v); },
    getAttribute: function (k) { return el.attributes[k] != null ? el.attributes[k] : null; },
    getBoundingClientRect: function () { return { left: 0, top: 0, width: 1200, height: 720 }; },
    getContext: function (kind) {
      if (kind === '2d') return makeMockCanvas2d();
      return null;
    },
    querySelector: function (sel) {
      return el.querySelectorAll(sel)[0] || null;
    },
    querySelectorAll: function (sel) {
      if (el._cache && el._cache[sel]) return el._cache[sel];
      return [];
    },
    _innerHTML: ''
  };

  Object.defineProperty(el, 'innerHTML', {
    get: function () { return el._innerHTML; },
    set: function (html) {
      el._innerHTML = String(html || '');
      el._cache = buildSelectorIndex(el._innerHTML);
    }
  });
  return el;
}

function buildSelectorIndex(html) {
  const cache = {};
  const tagRe = /<([a-z0-9-]+)([^>]*)>/gi;
  let m;
  const all = [];
  while ((m = tagRe.exec(html)) !== null) {
    const node = makeMockElement(m[1]);
    const attrsStr = m[2] || '';
    const attrRe = /([a-z0-9_-]+)(?:="([^"]*)")?/gi;
    let am;
    while ((am = attrRe.exec(attrsStr)) !== null) {
      if (am[1]) {
        node.attributes[am[1]] = am[2] != null ? am[2] : '';
        if (am[1] === 'value') node.value = am[2] || '';
        if (am[1] === 'checked') node.checked = true;
      }
    }
    all.push(node);
  }
  cache['[data-role="shell"]'] = all.filter(function (n) { return n.attributes['data-role'] === 'shell'; });
  cache['[data-role="stage"]'] = all.filter(function (n) { return n.attributes['data-role'] === 'stage'; });
  cache['[data-role="gl-canvas"]'] = all.filter(function (n) { return n.attributes['data-role'] === 'gl-canvas'; });
  cache['[data-role="overlay-canvas"]'] = all.filter(function (n) { return n.attributes['data-role'] === 'overlay-canvas'; });
  cache['[data-role="live-coords"]'] = all.filter(function (n) { return n.attributes['data-role'] === 'live-coords'; });
  cache['[data-role="hud-q"]'] = all.filter(function (n) { return n.attributes['data-role'] === 'hud-q'; });
  cache['[data-role="hud-r"]'] = all.filter(function (n) { return n.attributes['data-role'] === 'hud-r'; });
  cache['[data-role="hud-zoom"]'] = all.filter(function (n) { return n.attributes['data-role'] === 'hud-zoom'; });
  cache['[data-role="scale-line"]'] = all.filter(function (n) { return n.attributes['data-role'] === 'scale-line'; });
  cache['[data-role="scale-txt"]'] = all.filter(function (n) { return n.attributes['data-role'] === 'scale-txt'; });
  cache['[data-role="scale-sub"]'] = all.filter(function (n) { return n.attributes['data-role'] === 'scale-sub'; });
  cache['[data-role="metrics-strip"]'] = all.filter(function (n) { return n.attributes['data-role'] === 'metrics-strip'; });
  cache['[data-pane="coords"]'] = all.filter(function (n) { return n.attributes['data-pane'] === 'coords'; });
  cache['[data-pane="rules"]'] = all.filter(function (n) { return n.attributes['data-pane'] === 'rules'; });
  cache['[data-pane="inspector"]'] = all.filter(function (n) { return n.attributes['data-pane'] === 'inspector'; });
  cache['[data-tab]'] = all.filter(function (n) { return n.attributes['data-tab'] != null; });
  return cache;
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
  // 1. Verificar cuadrado inscrito dentro de T4 y límites exactos de zoom out/in
  const sq = engine.T4_INSCRIBED_SQUARE;
  assert(sq.side > 125 && sq.side < 140, 'Cuadrado inscrito T4 debe rondar 130.5 u');
  const sqCorners = [
    { x: sq.minX, y: sq.minY },
    { x: sq.maxX, y: sq.minY },
    { x: sq.maxX, y: sq.maxY },
    { x: sq.minX, y: sq.maxY }
  ];
  sqCorners.forEach(function (c, idx) {
    assert.strictEqual(htpf.pointInPoly(c, sq.t4Poly), true, 'Esquina ' + idx + ' del cuadrado debe yacer dentro de T4');
  });
  const lim1200 = engine.computeZoomLimits(1200, 720);
  assert.strictEqual(lim1200.maxScale, 12000);
  assert(1200 / lim1200.minScale < sq.side, 'Ancho visible en zoom out mínimo debe ser menor que lado de T4');
  assert(720 / lim1200.minScale < sq.side, 'Alto visible en zoom out mínimo debe ser menor que lado de T4');

  // 2. Verificar HTPF infinito hasta Nivel 12 y centros en (2, 0) para T pares
  const lv12 = htpf.getDisjointLevel(12);
  assert.strictEqual(lv12.T.level, 12);
  assert(lv12.T.leafCount > 5e9, 'T12 debe superar 5 mil millones de Hats');
  const root6 = engine.getAnchoredRootInfo(6);
  const root8 = engine.getAnchoredRootInfo(8);
  assert(Math.hypot(root6.center.x - 2, root6.center.y) < 1e-3, 'T6 anclado conserva centro en (2, 0)');
  assert(Math.hypot(root8.center.x - 2, root8.center.y) < 1e-3, 'T8 anclado conserva centro en (2, 0)');

  // 3. Coincidencia 100% con Algoritmo 2 en cadena T0..T6
  const chainT6 = [
    { kind: 'T', parentSlot: 7 },
    { kind: 'H', parentSlot: 3 },
    { kind: 'T', parentSlot: 7 },
    { kind: 'H', parentSlot: 3 },
    { kind: 'T', parentSlot: 7 },
    { kind: 'H', parentSlot: 3 },
    { kind: 'T', parentSlot: null }
  ];
  const walker = algo2.createInfiniteWalker({ seed: 42, initialChain: chainT6 });
  walker.fillViewport({ minX: -28, maxX: 28, minY: -28, maxY: 28 }, 550);
  const sess = engine.createStreamingWorldSession({ rulesPayload: defaultRules });
  const originStream = sess.updateForViewport({ minX: -22, maxX: 22, minY: -22, maxY: 22 });
  const streamXfSet = new Set(originStream.bundle.hats.map(function (h) { return h.xfKey; }));
  let algoChecked = 0;
  for (let i = 0; i < walker.hats.length; i++) {
    const ah = walker.hats[i];
    if (ah.center.x >= -20 && ah.center.x <= 20 && ah.center.y >= -20 && ah.center.y <= 20) {
      algoChecked++;
      assert(streamXfSet.has(ah.xfKey), 'Streaming engine debe coincidir con Algoritmo 2 en xfKey ' + ah.xfKey);
    }
  }
  assert(algoChecked > 80, 'Debe verificar >80 sombreros internos contra Algoritmo 2');
  assert(originStream.bundle.wormXfKeys.size >= 40, 'Gusano Global 3x (Variante A) debe marcar >=40 Hats cerca de (0,0)');

  // 4. Streaming remoto (teletransportación axial) con caché acotada y 0 colisiones
  const tStart = Date.now();
  const far1 = engine.axialToWorldXY(500, -350, 'core4');
  const farRes1 = sess.updateForViewport({
    minX: far1.x - 40, maxX: far1.x + 40,
    minY: far1.y - 30, maxY: far1.y + 30
  });
  const far2 = engine.axialToWorldXY(-800, 600, 'core4');
  const farRes2 = sess.updateForViewport({
    minX: far2.x - 45, maxX: far2.x + 45,
    minY: far2.y - 35, maxY: far2.y + 35
  });
  const streamMs = Date.now() - tStart;
  assert(farRes1.bundle.hats.length < 3500 && farRes2.bundle.hats.length < 3500, 'Streaming debe mantener ventana acotada');
  assert(farRes1.bundle.rootLevel >= 8 && farRes2.bundle.rootLevel >= 8, 'Debe escalar automáticamente de nivel raíz T8+');
  assertZeroKiteCollisions(farRes1.bundle.hats, 'Ventana remota 1');
  assertZeroKiteCollisions(farRes2.bundle.hats, 'Ventana remota 2');
  assert.strictEqual(farRes1.bundle.wormXfKeys.size, 0, 'Sector simétrico fuera de brazos del Gusano A debe tener 0 hits de gusano');

  // Verificar los corredores distantes del Gusano Global 3x (Variante A) a radio ~1200 en T8
  const rayN = sess.updateForViewport({ minX: 2 - 45, maxX: 2 + 45, minY: 1200 - 45, maxY: 1200 + 45 });
  const raySE = sess.updateForViewport({ minX: 1041 - 45, maxX: 1041 + 45, minY: -600 - 45, maxY: -600 + 45 });
  assert.strictEqual(rayN.bundle.rootLevel, 8);
  assert.strictEqual(raySE.bundle.rootLevel, 8);
  assert(rayN.bundle.wormXfKeys.size > 150, 'Corredor +90° a r=1200 debe detectar >150 Hats de Gusano A');
  assert(raySE.bundle.wormXfKeys.size > 150, 'Corredor -30° a r=1200 debe detectar >150 Hats de Gusano A');
  assertZeroKiteCollisions(rayN.bundle.hats, 'Corredor Gusano +90°');
  assertZeroKiteCollisions(raySE.bundle.hats, 'Corredor Gusano -30°');

  // 5. Verificar invariante neto = bruto - pisado y sub-grilla 1/16 de Kite
  const ev = originStream.bundle.evalResult;
  Object.keys(ev.matchCounts).forEach(function (rid) {
    assert.strictEqual(ev.matchCounts[rid], ev.rawMatchCounts[rid] - ev.coveredCounts[rid], 'Invariante neto para ' + rid);
  });
  sess.updateForViewport({ minX: -22, maxX: 22, minY: -22, maxY: 22 });
  const inspectOrigin = sess.inspectWorldPoint({ x: 0.75, y: 0.1 });
  assert(inspectOrigin && inspectOrigin.hat && inspectOrigin.kiteIdx >= 0 && inspectOrigin.subKite);
  assert(inspectOrigin.subKite.subU >= 0 && inspectOrigin.subKite.subU <= 3);
  assert(inspectOrigin.subKite.subV >= 0 && inspectOrigin.subKite.subV <= 3);
  const segs16 = engine.getSubKiteGridSegments(grid.kiteVerticesXY(0, 0, 0));
  assert.strictEqual(segs16.length, 6, 'Una cometa dividida en 4x4 (1/16) genera exactamente 6 segmentos interiores');

  // 6. Checkpoints CRUD + persistencia + export/import JSON
  const mockStorage = makeMockStorage();
  const cpStore1 = checkpointsMod.createCheckpointsStore({ storage: mockStorage });
  assert.strictEqual(cpStore1.list().length, 4, 'Debe arrancar con 4 checkpoints base');
  const addedCp = cpStore1.add({ name: 'Ciudad Oeste', tag: 'Ciudad', q: -42, r: 19, scale: 180 });
  const cpJson = cpStore1.exportJson();
  const cpStore2 = checkpointsMod.createCheckpointsStore({ storage: mockStorage });
  assert.strictEqual(cpStore2.list().length, 5, 'Checkpoint guardado debe persistir al recargar');
  assert.strictEqual(cpStore2.get(addedCp.id).q, -42);
  cpStore2.remove(addedCp.id);
  assert.strictEqual(cpStore2.list().length, 4);
  cpStore2.importJson(cpJson);
  assert.strictEqual(cpStore2.list().length, 5);

  // 7. Montaje completo DOM + clamping T4..12000 + importación JSON v3 + navegación checkpoints
  global.OAC_DEFAULT_RULES = defaultRules;
  global.document = { createElement: makeMockElement, activeElement: null };
  global.requestAnimationFrame = function () { return 1; };
  global.cancelAnimationFrame = function () {};

  delete require.cache[require.resolve('../src/ui/game-map-app.js')];
  const appMod = require('../src/ui/game-map-app.js');
  const rootEl = makeMockElement('div');
  const app = appMod.mountGameMapApp(rootEl, {
    storage: mockStorage,
    initialRulesPayload: defaultRules
  });
  assert(app && app.session && app.checkpointsStore);
  assert.strictEqual(app.glRenderer.supported, false, 'Headless Node debe degradar limpio a Canvas 2D');

  const appLim = app.getZoomLimits();
  app.setScale(0.1);
  assert.strictEqual(app.camera.scale, appLim.minScale, 'Zoom out no debe poder bajar de minScale (T4)');
  app.setScale(999999);
  assert.strictEqual(app.camera.scale, 12000, 'Zoom in debe quedar acotado a 12,000');

  app.jumpToAxial(120, -85, 2200);
  const bRemote = app.session.getBundle();
  assert(bRemote.hats.length > 0 && bRemote.rootLevel >= 6);
  app.selectTab('rules');
  app.selectTab('inspector');
  app.selectTab('coords');
  app.destroy();

  // 8. Validar contrato Godot JSON (zoom 98, pradera por defecto, 4 murallas activas y slot reservado)
  const fs = require('fs');
  const path = require('path');
  const zoomSpec = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'godot_contract', 'zoom_views_spec.json'), 'utf8'));
  const domCat = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'godot_contract', 'domain_catalog.json'), 'utf8'));
  assert.strictEqual(zoomSpec.landscape_threshold, 98);
  assert.strictEqual(domCat.default_biome, 'meadow_default');
  assert.strictEqual(domCat.biomes.sea_worm.is_water, true);
  assert.strictEqual(domCat.walls.imperial_capital.rule_id, 'r_t0_chain');
  assert.strictEqual(domCat.walls.imperial_fortress.enabled, false);

  return {
    t4SquareSide: sq.side,
    minScale1200: Number(lim1200.minScale.toFixed(2)),
    algo2Matched: algoChecked,
    originWormA: originStream.bundle.wormXfKeys.size,
    remoteStreamMs: streamMs,
    remoteRootLv: Math.max(farRes1.bundle.rootLevel, farRes2.bundle.rootLevel),
    checkpointsRestored: cpStore2.list().length
  };
}

if (require.main === module) {
  console.log('Mapa del Juego OK:', run());
}

module.exports = { run: run };
