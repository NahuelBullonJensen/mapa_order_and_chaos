/**
 * @fileoverview Interfaz runtime del Mapa del Juego (`mapa_del_juego/index.html`):
 *  - Streaming automático por ventana sin límite de desplazamiento infinito (T0⊂H1⊂T2⊂...⊂T12)
 *  - Gusano Global 3× (T→H→T) Variante A (0°) + Reglas JSON v3 desde `teoria_simon_tatham`
 *  - Zoom Out acotado al cuadrado inscrito en T4; Zoom In hasta 1/16 de cometa (aldeas/edificios)
 *  - Barra de coordenadas editable, tabla persistente de checkpoints y render WebGL2 con origen flotante
 */
(function (globalScope) {
  'use strict';

  const ns = (globalScope.OACGameMap = globalScope.OACGameMap || {});
  const grid = ns.grid || (typeof require === 'function' ? require('../core/hex-kite-grid.js') : null);
  const engine = ns.engine || (typeof require === 'function' ? require('../core/streaming-world-engine.js') : null);
  const webglMod = ns.webgl || (typeof require === 'function' ? require('../render/floating-webgl-renderer.js') : null);
  const checkpointsMod = ns.checkpoints || (typeof require === 'function' ? require('./checkpoints-store.js') : null);

  const RULES_STORAGE_KEY = 'oac_game_map_rules_v1';

  const TARGET_SHORT = Object.freeze({
    hat: 'Hat',
    kite: 'Kite',
    hex_center: 'Hex',
    kite_vertex: 'Vért',
    kite_edge: 'Arista',
    metatile_outline: 'Meta'
  });

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function hexToRgba(hex, alpha) {
    const a = alpha != null ? Math.max(0, Math.min(1, Number(alpha))) : 1;
    const h = String(hex || '#38bdf8').replace('#', '');
    if (h.length === 3) {
      return 'rgba(' + parseInt(h[0] + h[0], 16) + ',' + parseInt(h[1] + h[1], 16) + ',' + parseInt(h[2] + h[2], 16) + ',' + a + ')';
    }
    if (h.length === 6) {
      return 'rgba(' + parseInt(h.slice(0, 2), 16) + ',' + parseInt(h.slice(2, 4), 16) + ',' + parseInt(h.slice(4, 6), 16) + ',' + a + ')';
    }
    return hex;
  }

  function rectsOverlap(a, b) {
    if (!a || !b) return true;
    return a.maxX >= b.minX && a.minX <= b.maxX && a.maxY >= b.minY && a.minY <= b.maxY;
  }

  function ptInBounds(pt, b) {
    return pt.x >= b.minX - 2 && pt.x <= b.maxX + 2 && pt.y >= b.minY - 2 && pt.y <= b.maxY + 2;
  }

  function segInBounds(a, b, view) {
    return Math.max(a.x, b.x) >= view.minX - 1 && Math.min(a.x, b.x) <= view.maxX + 1 &&
           Math.max(a.y, b.y) >= view.minY - 1 && Math.min(a.y, b.y) <= view.maxY + 1;
  }

  function getRuleTargetsList(r) {
    return Array.isArray(r.targets) && r.targets.length > 0 ? r.targets : [r.target || 'hat'];
  }

  /**
   * Monta la aplicación completa de Mapa del Juego dentro de `containerEl`.
   * @param {HTMLElement} containerEl
   * @param {object} [opts]
   */
  function mountGameMapApp(containerEl, opts) {
    const o = opts || {};
    let storage = o.storage || null;
    if (!storage) {
      try { storage = globalScope.localStorage || null; } catch (_) { storage = null; }
    }

    let persistedRulesObj = null;
    let initialOriginId = 'core4';
    if (storage) {
      try {
        const raw = storage.getItem(RULES_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.rules) persistedRulesObj = parsed.rules;
          if (parsed && parsed.originId) initialOriginId = parsed.originId;
        }
      } catch (_) {}
    }

    const session = engine.createStreamingWorldSession({
      originId: initialOriginId,
      rulesPayload: o.initialRulesPayload || persistedRulesObj || globalScope.OAC_DEFAULT_RULES
    });
    const checkpointsStore = checkpointsMod.createCheckpointsStore({ storage: storage });

    const state = {
      activeTab: 'coords',
      panelCollapsed: false,
      colorMode: 'htpf',
      showHexes: true,
      showKites: false,
      showCoords: true,
      showSubKites: true,
      showT4Frame: false,
      highlightWorm: true,
      selectedInspect: null,
      hoverInfo: null,
      jsonStatusMsg: ''
    };

    const camera = {
      x: 0,
      y: 0,
      scale: 32
    };

    containerEl.innerHTML = [
      '<div class="gm-shell" data-role="shell">',
      '  <div class="gm-stage" data-role="stage">',
      '    <canvas class="gm-canvas-gl" data-role="gl-canvas"></canvas>',
      '    <canvas class="gm-canvas-2d" data-role="overlay-canvas"></canvas>',
      '    <div class="gm-hud-top">',
      '      <div class="gm-hud-card">',
      '        <span class="gm-live-coords" data-role="live-coords">(0, 0) · L0..L4</span>',
      '      </div>',
      '      <form class="gm-hud-card gm-quick-jump" data-role="quick-jump-form">',
      '        <label>q<input type="number" step="1" data-role="hud-q" value="0" /></label>',
      '        <label>r<input type="number" step="1" data-role="hud-r" value="0" /></label>',
      '        <label>Zoom<input type="number" step="any" data-role="hud-zoom" value="32" /></label>',
      '        <button type="submit" class="gm-btn primary sm" data-action="hud-go">Ir</button>',
      '        <button type="button" class="gm-btn sm" data-action="toggle-panel" title="Ocultar o mostrar panel">Panel ▸</button>',
      '      </form>',
      '    </div>',
      '    <div class="gm-hud-bottom">',
      '      <div class="gm-scale-box" data-role="scale-box">',
      '        <div class="gm-scale-bar-row">',
      '          <div class="gm-scale-line" data-role="scale-line" style="width:96px"></div>',
      '          <span class="gm-scale-txt" data-role="scale-txt">3 u</span>',
      '        </div>',
      '        <div class="gm-scale-sub" data-role="scale-sub">32 px/u · Ventana 0 Hats</div>',
      '      </div>',
      '      <div class="gm-presets">',
      '        <button type="button" class="gm-btn sm" data-preset="t4_min">T₄ Max Out</button>',
      '        <button type="button" class="gm-btn sm" data-preset="region">Región</button>',
      '        <button type="button" class="gm-btn sm" data-preset="hats">Hats</button>',
      '        <button type="button" class="gm-btn sm" data-preset="kite">Kite</button>',
      '        <button type="button" class="gm-btn sm" data-preset="village">Aldea 1/16</button>',
      '        <button type="button" class="gm-btn sm" data-preset="detail">Detalle</button>',
      '        <label class="gm-chip"><input type="checkbox" data-toggle="showSubKites" checked />1/16 Kite</label>',
      '        <label class="gm-chip"><input type="checkbox" data-toggle="showT4Frame" />Marco T₄</label>',
      '        <label class="gm-chip"><input type="checkbox" data-toggle="highlightWorm" checked />Gusano A</label>',
      '      </div>',
      '    </div>',
      '  </div>',
      '  <aside class="gm-sidebar" data-role="sidebar">',
      '    <div class="gm-side-head">',
      '      <h1 class="gm-side-title">Mapa del Juego · Order &amp; Chaos</h1>',
      '      <p class="gm-side-sub">Algo 2 (T₀⊂H₁⊂T₂…) + Gusano Global 3× (Variante A 0°)</p>',
      '      <div class="gm-metrics-strip" data-role="metrics-strip"></div>',
      '    </div>',
      '    <div class="gm-tabs">',
      '      <button type="button" class="gm-tab-btn active" data-tab="coords">Coordenadas</button>',
      '      <button type="button" class="gm-tab-btn" data-tab="rules">Reglas JSON v3</button>',
      '      <button type="button" class="gm-tab-btn" data-tab="inspector">Inspector</button>',
      '    </div>',
      '    <div class="gm-tab-body">',
      '      <div class="gm-tab-pane" data-pane="coords"></div>',
      '      <div class="gm-tab-pane" data-pane="rules" hidden></div>',
      '      <div class="gm-tab-pane" data-pane="inspector" hidden></div>',
      '    </div>',
      '  </aside>',
      '</div>'
    ].join('');

    const shellEl = containerEl.querySelector('[data-role="shell"]');
    const stageEl = containerEl.querySelector('[data-role="stage"]');
    const glCanvas = containerEl.querySelector('[data-role="gl-canvas"]');
    const ovCanvas = containerEl.querySelector('[data-role="overlay-canvas"]');
    const liveCoordsEl = containerEl.querySelector('[data-role="live-coords"]');
    const hudQInput = containerEl.querySelector('[data-role="hud-q"]');
    const hudRInput = containerEl.querySelector('[data-role="hud-r"]');
    const hudZoomInput = containerEl.querySelector('[data-role="hud-zoom"]');
    const scaleLineEl = containerEl.querySelector('[data-role="scale-line"]');
    const scaleTxtEl = containerEl.querySelector('[data-role="scale-txt"]');
    const scaleSubEl = containerEl.querySelector('[data-role="scale-sub"]');
    const metricsStripEl = containerEl.querySelector('[data-role="metrics-strip"]');
    const coordsPaneEl = containerEl.querySelector('[data-pane="coords"]');
    const rulesPaneEl = containerEl.querySelector('[data-pane="rules"]');
    const inspectorPaneEl = containerEl.querySelector('[data-pane="inspector"]');

    const glRenderer = webglMod.createFloatingWebGLRenderer(glCanvas);
    const ctx = ovCanvas && typeof ovCanvas.getContext === 'function' ? ovCanvas.getContext('2d') : null;

    function getCssSize() {
      const rect = stageEl && typeof stageEl.getBoundingClientRect === 'function'
        ? stageEl.getBoundingClientRect()
        : null;
      const w = rect && rect.width > 40 ? rect.width : (stageEl.clientWidth || 1000);
      const h = rect && rect.height > 40 ? rect.height : (stageEl.clientHeight || 680);
      return { width: w, height: h };
    }

    function getZoomLimits() {
      const css = getCssSize();
      return engine.computeZoomLimits(css.width, css.height);
    }

    function clampCamera() {
      const lim = getZoomLimits();
      if (!Number.isFinite(camera.scale)) camera.scale = lim.minScale;
      camera.scale = Math.max(lim.minScale, Math.min(lim.maxScale, camera.scale));
      if (!Number.isFinite(camera.x)) camera.x = 0;
      if (!Number.isFinite(camera.y)) camera.y = 0;
      const maxRange = 300000;
      camera.x = Math.max(-maxRange, Math.min(maxRange, camera.x));
      camera.y = Math.max(-maxRange, Math.min(maxRange, camera.y));
    }

    function getViewportBounds() {
      const css = getCssSize();
      const hw = (css.width * 0.5) / camera.scale;
      const hh = (css.height * 0.5) / camera.scale;
      return {
        minX: camera.x - hw,
        maxX: camera.x + hw,
        minY: camera.y - hh,
        maxY: camera.y + hh
      };
    }

    function worldToScreen(pt) {
      const css = getCssSize();
      return {
        x: (pt.x - camera.x) * camera.scale + css.width * 0.5,
        y: css.height * 0.5 - (pt.y - camera.y) * camera.scale
      };
    }

    function screenToWorld(sx, sy) {
      const css = getCssSize();
      return {
        x: camera.x + (sx - css.width * 0.5) / camera.scale,
        y: camera.y + (css.height * 0.5 - sy) / camera.scale
      };
    }

    function drawPoly2D(pts, optsPoly) {
      if (!ctx || !pts || pts.length < 2) return;
      ctx.save();
      ctx.beginPath();
      const p0 = worldToScreen(pts[0]);
      ctx.moveTo(p0.x, p0.y);
      for (let i = 1; i < pts.length; i++) {
        const pi = worldToScreen(pts[i]);
        ctx.lineTo(pi.x, pi.y);
      }
      ctx.closePath();
      if (optsPoly.dashed) ctx.setLineDash(optsPoly.dashed);
      if (optsPoly.fill) {
        ctx.fillStyle = optsPoly.fill;
        ctx.fill();
      }
      if (optsPoly.stroke) {
        ctx.strokeStyle = optsPoly.stroke;
        ctx.lineWidth = optsPoly.lineWidth || 1;
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawSegment2D(a, b, optsSeg) {
      if (!ctx) return;
      const sa = worldToScreen(a);
      const sb = worldToScreen(b);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(sa.x, sa.y);
      ctx.lineTo(sb.x, sb.y);
      if (optsSeg.dashed) ctx.setLineDash(optsSeg.dashed);
      ctx.strokeStyle = optsSeg.stroke || '#ffffff';
      ctx.lineWidth = optsSeg.lineWidth || 1;
      ctx.stroke();
      ctx.restore();
    }

    function drawWorldText2D(pt, text, optsTxt) {
      if (!ctx || !text) return;
      const sp = worldToScreen(pt);
      ctx.save();
      ctx.font = optsTxt.font || '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (optsTxt.halo) {
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(7, 10, 15, 0.85)';
        ctx.strokeText(text, sp.x, sp.y);
      }
      ctx.fillStyle = optsTxt.color || '#ffffff';
      ctx.fillText(text, sp.x, sp.y);
      ctx.restore();
    }

    function drawOverlayRuleList(draws, viewBounds, drawGeometry) {
      const sc = camera.scale;
      for (let i = 0; i < draws.length; i++) {
        const d = draws[i];
        if (!rectsOverlap(d.bounds, viewBounds)) continue;
        if (drawGeometry || d.dashed) {
          drawPoly2D(d.poly, {
            fill: drawGeometry ? hexToRgba(d.fillColor, d.fillAlpha) : null,
            stroke: d.strokeColor,
            lineWidth: d.lineWidth,
            dashed: d.dashed
          });
        }
        const minScale = d.kindDraw === 'kite' ? 7.0 : 3.2;
        if (d.label && (d.alwaysShowLabel || sc >= minScale)) {
          const baseSize = d.labelSize || 11;
          const fontSize = (!d.alwaysShowLabel && sc < 8)
            ? Math.max(7.5, Math.round(baseSize * (0.55 + 0.45 * (sc / 8))))
            : baseSize;
          drawWorldText2D(d.center, d.label, {
            color: d.labelColor || '#ffffff',
            font: '700 ' + fontSize + 'px system-ui, sans-serif',
            halo: true
          });
        }
      }
    }

    function drawOverlayOutlines(outlines, viewBounds, drawAll) {
      const sc = camera.scale;
      for (let i = 0; i < outlines.length; i++) {
        const d = outlines[i];
        if (!rectsOverlap(d.bounds, viewBounds)) continue;
        if (drawAll || d.dashed) {
          drawPoly2D(d.pts, {
            fill: drawAll && d.fillAlpha > 0.01 ? hexToRgba(d.fillColor, d.fillAlpha) : null,
            stroke: d.strokeColor,
            lineWidth: d.lineWidth,
            dashed: d.dashed
          });
        }
        if (d.label && (d.alwaysShowLabel || sc >= 3.0)) {
          drawWorldText2D(d.center, d.label, {
            color: d.labelColor || d.strokeColor,
            font: '700 ' + (d.labelSize || 12) + 'px ui-monospace, monospace',
            halo: true
          });
        }
      }
    }

    function drawOverlayEdges(edges, viewBounds, drawAll) {
      const sc = camera.scale;
      for (let i = 0; i < edges.length; i++) {
        const d = edges[i];
        if (!segInBounds(d.aXY, d.bXY, viewBounds)) continue;
        if (drawAll || d.dashed) {
          drawSegment2D(d.aXY, d.bXY, {
            stroke: d.strokeColor,
            lineWidth: d.lineWidth,
            dashed: d.dashed
          });
        }
        if (d.label && (d.alwaysShowLabel || sc >= 9.0)) {
          drawWorldText2D(
            { x: (d.aXY.x + d.bXY.x) * 0.5, y: (d.aXY.y + d.bXY.y) * 0.5 },
            d.label,
            { color: d.labelColor || '#ffffff', font: '700 ' + (d.labelSize || 10) + 'px ui-monospace, monospace', halo: true }
          );
        }
      }
    }

    function drawFallbackScene(b, viewBounds) {
      if (!ctx) return;
      const css = getCssSize();
      ctx.fillStyle = '#0b0d12';
      ctx.fillRect(0, 0, css.width, css.height);

      for (let i = 0; i < b.hats.length; i++) {
        const h = b.hats[i];
        if (!rectsOverlap(h.bounds, viewBounds)) continue;
        const st = webglMod.getTileStyle(h.kinds[0] || h.baseKind, h.isReflected, state.colorMode);
        drawPoly2D(h.poly, {
          fill: hexToRgba(st.fill, state.colorMode === 'chirality' ? 0.88 : 0.70),
          stroke: 'rgba(11, 13, 18, 0.8)',
          lineWidth: 1.0
        });
      }

      if (state.showKites && camera.scale >= 12) {
        for (let i = 0; i < b.hats.length; i++) {
          const h = b.hats[i];
          if (!rectsOverlap(h.bounds, viewBounds)) continue;
          for (let k = 0; k < 8; k++) {
            const wk = h.worldKites[k];
            drawPoly2D(grid.kiteVerticesXY(wk[0], wk[1], wk[2]), {
              fill: null,
              stroke: 'rgba(148, 163, 184, 0.25)',
              lineWidth: 0.7
            });
          }
        }
      }

      if (state.showHexes) {
        for (let i = 0; i < b.hexes.length; i++) {
          const hx = b.hexes[i];
          const isOrig = hx.q === 0 && hx.r === 0;
          drawPoly2D(hx.vertsXY, {
            fill: null,
            stroke: isOrig ? 'rgba(250, 204, 21, 0.85)' : 'rgba(56, 189, 248, 0.24)',
            lineWidth: isOrig ? 2.2 : 0.9
          });
        }
      }

      const ev = b.evalResult;
      drawOverlayRuleList(ev.areaDraws || ev.hatDraws.concat(ev.kiteDraws), viewBounds, true);
      drawOverlayOutlines(ev.outlineDraws, viewBounds, true);
      drawOverlayEdges(ev.edgeDraws, viewBounds, true);

      if (state.highlightWorm && b.wormXfKeys && b.wormXfKeys.size > 0) {
        for (let i = 0; i < b.hats.length; i++) {
          const h = b.hats[i];
          if (rectsOverlap(h.bounds, viewBounds) && b.wormXfKeys.has(h.xfKey)) {
            drawPoly2D(h.poly, { fill: null, stroke: '#38bdf8', lineWidth: 2.0 });
          }
        }
      }
    }

    function updateScaleHud(b) {
      const sc = camera.scale;
      const targets = [
        { u: 50, lbl: '50 u' },
        { u: 25, lbl: '25 u' },
        { u: 10, lbl: '10 u' },
        { u: 5, lbl: '5 u' },
        { u: 2, lbl: '2 u' },
        { u: 1, lbl: '1 u (lado corto)' },
        { u: 0.25, lbl: '0.25 u (1/16 Kite)' },
        { u: 0.05, lbl: '0.05 u (Edificio/Aldeano)' },
        { u: 0.01, lbl: '0.01 u' }
      ];
      let chosen = targets[0];
      for (let i = 0; i < targets.length; i++) {
        const px = targets[i].u * sc;
        if (px >= 55 && px <= 165) {
          chosen = targets[i];
          break;
        }
      }
      if (chosen === targets[0] && targets[targets.length - 1].u * sc > 165) {
        chosen = targets[targets.length - 1];
      }
      const barPx = Math.max(36, Math.min(180, Math.round(chosen.u * sc)));
      if (scaleLineEl) scaleLineEl.style.width = barPx + 'px';
      if (scaleTxtEl) scaleTxtEl.textContent = chosen.lbl;

      let scaleMode = 'Macro T₄';
      if (sc >= 1200) scaleMode = 'Aldea 1/16 Kite';
      else if (sc >= 260) scaleMode = 'Sub-Kites 1/16';
      else if (sc >= 85) scaleMode = 'Kites';
      else if (sc >= 22) scaleMode = 'Sombreros (Hat)';
      if (scaleSubEl) {
        scaleSubEl.textContent = sc.toFixed(sc >= 100 ? 0 : 1) + ' px/u · ' + scaleMode +
          ' · ' + b.hats.length + ' Hats (T' + b.rootLevel + ')';
      }
    }

    function syncCameraInputs() {
      const ax = engine.worldXYToAxial(camera.x, camera.y, session.getOriginId());
      if (hudQInput && (!globalScope.document || globalScope.document.activeElement !== hudQInput)) {
        hudQInput.value = String(ax.q);
      }
      if (hudRInput && (!globalScope.document || globalScope.document.activeElement !== hudRInput)) {
        hudRInput.value = String(ax.r);
      }
      if (hudZoomInput && (!globalScope.document || globalScope.document.activeElement !== hudZoomInput)) {
        hudZoomInput.value = String(camera.scale >= 20 ? Math.round(camera.scale) : Number(camera.scale.toFixed(2)));
      }
    }

    function updateMetricsStrip(b) {
      if (!metricsStripEl) return;
      const stats = session.getStats();
      const lim = getZoomLimits();
      metricsStripEl.innerHTML = [
        '<span class="gm-pill">T' + stats.rootLevel + ' raíz</span>',
        '<span class="gm-pill">' + stats.hatCount + ' Hats en ventana</span>',
        '<span class="gm-pill">' + stats.wormHatCount + ' Gusano A</span>',
        '<span class="gm-pill">Zoom ' + lim.minScale.toFixed(1) + '–' + lim.maxScale + '</span>',
        '<span class="gm-pill">' + (glRenderer.supported ? 'WebGL2 FloatOrigin' : 'Canvas 2D') + '</span>'
      ].join('');
      void b;
    }

    let lastSyncedDataVer = -1;
    let rafId = 0;

    function renderNow() {
      clampCamera();
      const css = getCssSize();
      const dpr = Math.min(2.5, globalScope.devicePixelRatio || 1);
      const viewBounds = getViewportBounds();
      const streamRes = session.updateForViewport(viewBounds, false);
      const b = streamRes.bundle;

      if (glRenderer.supported) {
        glRenderer.syncGeometry(b, {
          colorMode: state.colorMode,
          showHexes: state.showHexes,
          showKites: state.showKites && camera.scale >= 12,
          highlightWorm: state.highlightWorm
        }, camera);
        glRenderer.render(camera, css.width, css.height, dpr);
      }

      if (ctx) {
        const pxW = Math.max(1, Math.round(css.width * dpr));
        const pxH = Math.max(1, Math.round(css.height * dpr));
        if (ovCanvas.width !== pxW || ovCanvas.height !== pxH) {
          ovCanvas.width = pxW;
          ovCanvas.height = pxH;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, css.width, css.height);

        if (glRenderer.supported) {
          const ev = b.evalResult;
          drawOverlayRuleList(ev.areaDraws || ev.hatDraws.concat(ev.kiteDraws), viewBounds, false);
          drawOverlayOutlines(ev.outlineDraws, viewBounds, false);
          drawOverlayEdges(ev.edgeDraws, viewBounds, false);
        } else {
          drawFallbackScene(b, viewBounds);
        }

        // Grilla 1/16 por cometa cuando Zoom >= 260
        if (state.showSubKites && camera.scale >= 260) {
          const subStroke = camera.scale >= 900 ? 'rgba(56, 189, 248, 0.34)' : 'rgba(56, 189, 248, 0.20)';
          for (let i = 0; i < b.hats.length; i++) {
            const h = b.hats[i];
            if (!rectsOverlap(h.bounds, viewBounds)) continue;
            for (let k = 0; k < 8; k++) {
              const wk = h.worldKites[k];
              const kVerts = grid.kiteVerticesXY(wk[0], wk[1], wk[2]);
              const segs = engine.getSubKiteGridSegments(kVerts);
              for (let si = 0; si < segs.length; si++) {
                drawSegment2D(segs[si].a, segs[si].b, { stroke: subStroke, lineWidth: 0.9 });
              }
            }
          }
          if (state.hoverInfo && state.hoverInfo.kiteVerts && state.hoverInfo.subKite) {
            const cellPoly = engine.getSubKiteCellPoly(
              state.hoverInfo.kiteVerts,
              state.hoverInfo.subKite.subU,
              state.hoverInfo.subKite.subV
            );
            drawPoly2D(cellPoly, {
              fill: 'rgba(250, 204, 21, 0.16)',
              stroke: '#fde047',
              lineWidth: 1.6
            });
          }
        }

        // Marco visual opcional del cuadrado inscrito en T4
        if (state.showT4Frame) {
          const sq = engine.T4_INSCRIBED_SQUARE;
          drawPoly2D(sq.t4Poly, { fill: null, stroke: '#ffe600', lineWidth: 2.2, dashed: [8, 5] });
          drawPoly2D([
            { x: sq.minX, y: sq.minY },
            { x: sq.maxX, y: sq.minY },
            { x: sq.maxX, y: sq.maxY },
            { x: sq.minX, y: sq.maxY }
          ], { fill: null, stroke: '#38bdf8', lineWidth: 2.0, dashed: [6, 4] });
        }

        // Vértices y centros hexagonales ('hex_center' / 'kite_vertex')
        const vDraws = b.evalResult.vertexDraws;
        const vScale = camera.scale;
        for (let i = 0; i < vDraws.length; i++) {
          const d = vDraws[i];
          if (!ptInBounds(d.pt, viewBounds)) continue;
          const zoomFactor = (!d.alwaysShowLabel && vScale < 4)
            ? Math.max(0.55, 0.55 + 0.45 * (vScale / 4))
            : 1;
          const rPx = Math.max(3.5, (d.radius || 7) * zoomFactor);
          const fPx = Math.max(7, Math.round((d.labelSize || 10) * zoomFactor));
          const sp = worldToScreen(d.pt);
          ctx.save();
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, rPx, 0, Math.PI * 2);
          ctx.fillStyle = hexToRgba(d.fillColor, d.fillAlpha);
          ctx.fill();
          ctx.strokeStyle = d.strokeColor || '#ffffff';
          ctx.lineWidth = d.lineWidth || 1.8;
          ctx.stroke();
          if (d.label) {
            ctx.fillStyle = d.labelColor || '#ffffff';
            ctx.font = '700 ' + fPx + 'px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(d.label, sp.x, sp.y);
          }
          ctx.restore();
        }

        // Coordenadas axiales (q, r) visibles en rango medio-cercano
        if (state.showCoords && camera.scale >= 12) {
          for (let i = 0; i < b.hexes.length; i++) {
            const hx = b.hexes[i];
            if (!ptInBounds(hx.centerXY, viewBounds)) continue;
            const isOrig = hx.q === 0 && hx.r === 0;
            drawWorldText2D(
              { x: hx.centerXY.x, y: hx.centerXY.y - 0.55 },
              isOrig ? '(0,0)' : (hx.q + ',' + hx.r),
              {
                color: isOrig ? '#fde047' : 'rgba(226, 232, 240, 0.72)',
                font: (isOrig ? '700 11px' : '600 9.5px') + ' ui-monospace, monospace',
                halo: true
              }
            );
          }
        }
      }

      updateScaleHud(b);
      syncCameraInputs();
      if (b.dataVersion !== lastSyncedDataVer) {
        lastSyncedDataVer = b.dataVersion;
        updateMetricsStrip(b);
        if (state.activeTab === 'rules') renderRulesPane();
      }
    }

    function requestRender() {
      if (rafId || typeof globalScope.requestAnimationFrame !== 'function') {
        if (typeof globalScope.requestAnimationFrame !== 'function') renderNow();
        return;
      }
      rafId = globalScope.requestAnimationFrame(function () {
        rafId = 0;
        renderNow();
      });
    }

    function persistRules() {
      if (!storage) return;
      try {
        storage.setItem(RULES_STORAGE_KEY, JSON.stringify({
          version: 1,
          originId: session.getOriginId(),
          rules: JSON.parse(session.exportRulesJson())
        }));
      } catch (_) {}
    }

    function jumpToAxial(q, r, scaleOpt) {
      const xy = engine.axialToWorldXY(q, r, session.getOriginId());
      camera.x = xy.x;
      camera.y = xy.y;
      if (scaleOpt === 'min') {
        camera.scale = getZoomLimits().minScale;
      } else if (scaleOpt != null && Number.isFinite(Number(scaleOpt))) {
        camera.scale = Number(scaleOpt);
      }
      clampCamera();
      renderNow();
      if (state.activeTab === 'coords') renderCoordsPane();
    }

    function jumpToXY(x, y, scaleOpt) {
      camera.x = Number(x) || 0;
      camera.y = Number(y) || 0;
      if (scaleOpt === 'min') {
        camera.scale = getZoomLimits().minScale;
      } else if (scaleOpt != null && Number.isFinite(Number(scaleOpt))) {
        camera.scale = Number(scaleOpt);
      }
      clampCamera();
      renderNow();
      if (state.activeTab === 'coords') renderCoordsPane();
    }

    function applyPreset(presetId) {
      const lim = getZoomLimits();
      if (presetId === 't4_min') camera.scale = lim.minScale;
      else if (presetId === 'region') camera.scale = Math.max(lim.minScale, 10);
      else if (presetId === 'hats') camera.scale = Math.max(lim.minScale, 34);
      else if (presetId === 'kite') camera.scale = 320;
      else if (presetId === 'village') camera.scale = 2200;
      else if (presetId === 'detail') camera.scale = 8000;
      clampCamera();
      renderNow();
      if (state.activeTab === 'coords') renderCoordsPane();
    }

    function renderCoordsPane() {
      const curAx = engine.worldXYToAxial(camera.x, camera.y, session.getOriginId());
      const cps = checkpointsStore.list();
      const sq = engine.T4_INSCRIBED_SQUARE;
      const lim = getZoomLimits();

      coordsPaneEl.innerHTML = [
        '<div class="gm-card">',
        '  <h3>Viajar por Coordenadas</h3>',
        '  <div class="gm-grid-3">',
        '    <label class="gm-field">q axial<input type="number" step="1" data-jump-in="q" value="' + curAx.q + '" /></label>',
        '    <label class="gm-field">r axial<input type="number" step="1" data-jump-in="r" value="' + curAx.r + '" /></label>',
        '    <label class="gm-field">Zoom (px/u)<input type="number" step="any" data-jump-in="scale" value="' + Math.round(camera.scale) + '" /></label>',
        '  </div>',
        '  <div class="gm-grid-2">',
        '    <button type="button" class="gm-btn primary" data-action="jump-axial">Ir a (q, r)</button>',
        '    <button type="button" class="gm-btn" data-action="go-origin">Centrar (0, 0)</button>',
        '  </div>',
        '  <div class="gm-grid-2">',
        '    <label class="gm-field">x cartesiano<input type="number" step="0.5" data-jump-in="x" value="' + camera.x.toFixed(2) + '" /></label>',
        '    <label class="gm-field">y cartesiano<input type="number" step="0.5" data-jump-in="y" value="' + camera.y.toFixed(2) + '" /></label>',
        '  </div>',
        '  <div class="gm-grid-2">',
        '    <button type="button" class="gm-btn" data-action="jump-xy">Ir a (x, y)</button>',
        '    <label class="gm-field">Hexágono (0,0)',
        '      <select data-role="origin-select">',
        engine.ORIGIN_HEX_OPTIONS.map(function (opt) {
          return '<option value="' + opt.id + '" ' + (session.getOriginId() === opt.id ? 'selected' : '') + '>' + escHtml(opt.label) + '</option>';
        }).join(''),
        '      </select>',
        '    </label>',
        '  </div>',
        '  <p class="gm-note">Cuadrado inscrito T₄: <strong>' + sq.side.toFixed(1) + '×' + sq.side.toFixed(1) + ' u</strong> · Zoom mínimo: <strong>' + lim.minScale.toFixed(2) + ' px/u</strong> · Máximo: <strong>' + lim.maxScale + ' px/u</strong>.</p>',
        '</div>',
        '<div class="gm-card">',
        '  <h3>Guardar Checkpoint</h3>',
        '  <div class="gm-grid-2">',
        '    <label class="gm-field">Nombre<input type="text" data-cp-in="name" placeholder="Ej: Fortaleza Norte" /></label>',
        '    <label class="gm-field">Etiqueta / Nota<input type="text" data-cp-in="tag" placeholder="Ciudad, Gusano..." /></label>',
        '  </div>',
        '  <button type="button" class="gm-btn primary" data-action="save-cp">+ Guardar posición actual</button>',
        '</div>',
        '<div class="gm-card">',
        '  <h3>Checkpoints Guardados (' + cps.length + ')</h3>',
        '  <table class="gm-cp-table">',
        '    <thead><tr><th>Lugar</th><th>(q, r)</th><th>Zoom</th><th></th></tr></thead>',
        '    <tbody>',
        cps.map(function (cp) {
          const zTxt = cp.scale === 'min' ? 'T₄ Min' : (Math.round(Number(cp.scale)) + '×');
          return [
            '<tr>',
            '  <td><div class="gm-cp-name">' + escHtml(cp.name) + '</div><div class="gm-cp-meta">' + escHtml(cp.tag) + (cp.note ? ' · ' + escHtml(cp.note) : '') + '</div></td>',
            '  <td class="gm-cp-coord">(' + cp.q + ', ' + cp.r + ')</td>',
            '  <td class="gm-cp-coord">' + zTxt + '</td>',
            '  <td><div class="gm-cp-actions">',
            '    <button type="button" class="gm-btn primary sm" data-cp-go="' + escHtml(cp.id) + '" title="Ir a este punto">Ir</button>',
            '    <button type="button" class="gm-btn sm" data-cp-upd="' + escHtml(cp.id) + '" title="Actualizar con la cámara actual">↻</button>',
            '    <button type="button" class="gm-btn danger sm" data-cp-del="' + escHtml(cp.id) + '" title="Borrar">×</button>',
            '  </div></td>',
            '</tr>'
          ].join('');
        }).join(''),
        '    </tbody>',
        '  </table>',
        '  <div class="gm-grid-2">',
        '    <button type="button" class="gm-btn sm" data-action="export-cps">Exportar JSON</button>',
        '    <button type="button" class="gm-btn sm" data-action="reset-cps">Restaurar base</button>',
        '  </div>',
        '  <label class="gm-field">Respaldo / Pegar Checkpoints JSON<textarea rows="2" data-role="cp-json" placeholder="Pega JSON de checkpoints o exporta..."></textarea></label>',
        '  <button type="button" class="gm-btn sm" data-action="import-cps">Importar Checkpoints</button>',
        '</div>'
      ].join('');
    }

    function renderRulesPane() {
      const b = session.getBundle();
      const ev = b ? b.evalResult : { matchCounts: {} };
      const biomes = session.getBiomeRules().slice().sort(function (a, c) {
        return (Number(c.layer) || 20) - (Number(a.layer) || 20);
      });
      const grids = session.getMetatileGridRules();

      const levelHtml = [0, 1, 2, 3, 4].map(function (lv) {
        const sub = grids.filter(function (g) { return (g.outlineLevel | 0) === lv; });
        const en = sub.filter(function (g) { return g.enabled; }).length;
        return '<label class="gm-chip"><input type="checkbox" data-grid-lv="' + lv + '" ' + (en === sub.length && sub.length > 0 ? 'checked' : '') + ' />L' + lv + '</label>';
      }).join('');

      rulesPaneEl.innerHTML = [
        '<div class="gm-card">',
        '  <h3>Cargar Reglas desde Editor (JSON v3)</h3>',
        '  <label class="gm-field">Archivo `.json` exportado de `mapa_juego.html`<input type="file" accept=".json,application/json" data-role="rules-file" /></label>',
        '  <label class="gm-field">O pegar JSON v3 directamente<textarea rows="3" data-role="rules-json" placeholder="Pega aquí el JSON exportado de teoria_simon_tatham/mapa_juego.html...">' + escHtml(state.jsonStatusMsg) + '</textarea></label>',
        '  <div class="gm-grid-2">',
        '    <button type="button" class="gm-btn primary sm" data-action="import-rules">Aplicar JSON v3</button>',
        '    <button type="button" class="gm-btn sm" data-action="reset-rules">Restaurar defecto</button>',
        '  </div>',
        '  <button type="button" class="gm-btn sm" data-action="export-godot">Exportar paquete Godot / JSON</button>',
        '</div>',
        '<div class="gm-card">',
        '  <h3>Color Base &amp; Grillas L0–L4</h3>',
        '  <div class="gm-grid-2">',
        '    <label class="gm-field">Paleta base',
        '      <select data-role="color-mode">',
        '        <option value="htpf" ' + (state.colorMode === 'htpf' ? 'selected' : '') + '>HTPF + Antiteselas</option>',
        '        <option value="chirality" ' + (state.colorMode === 'chirality' ? 'selected' : '') + '>Solo Quiralidad</option>',
        '        <option value="classic" ' + (state.colorMode === 'classic' ? 'selected' : '') + '>Clásico Azul</option>',
        '      </select>',
        '    </label>',
        '    <div class="gm-field"><span>Capas visuales</span>',
        '      <div style="display:flex;gap:5px;flex-wrap:wrap">',
        '        <label class="gm-chip"><input type="checkbox" data-toggle="showHexes" ' + (state.showHexes ? 'checked' : '') + ' />Hex</label>',
        '        <label class="gm-chip"><input type="checkbox" data-toggle="showKites" ' + (state.showKites ? 'checked' : '') + ' />Kites</label>',
        '        <label class="gm-chip"><input type="checkbox" data-toggle="showCoords" ' + (state.showCoords ? 'checked' : '') + ' />q,r</label>',
        '      </div>',
        '    </div>',
        '  </div>',
        '  <div class="gm-grid-levels">' + levelHtml + '</div>',
        '</div>',
        '<div class="gm-card">',
        '  <h3>Biomas Activos (' + biomes.length + ')</h3>',
        '  <div class="gm-rules-list">',
        biomes.map(function (r) {
          const cnt = ev.matchCounts[r.id] || 0;
          const tList = getRuleTargetsList(r);
          return [
            '<label class="gm-rule-row">',
            '  <input type="checkbox" data-rule-toggle="' + escHtml(r.id) + '" ' + (r.enabled ? 'checked' : '') + ' />',
            '  <span class="gm-pill">C' + (r.layer || 20) + '</span>',
            '  <span class="gm-rule-swatch" style="background:' + escHtml(r.fillColor) + ';border-color:' + escHtml(r.strokeColor) + '"></span>',
            '  <span class="gm-rule-name">' + escHtml(r.name) + '</span>',
            '  <span class="gm-pill">' + tList.map(function (t) { return TARGET_SHORT[t] || t; }).join('+') + '</span>',
            '  <span class="gm-pill">' + cnt + '</span>',
            '</label>'
          ].join('');
        }).join(''),
        '  </div>',
        '</div>'
      ].join('');
    }

    function renderInspectorPane() {
      const info = state.selectedInspect || state.hoverInfo;
      if (!info || !info.hat) {
        inspectorPaneEl.innerHTML = [
          '<div class="gm-card">',
          '  <h3>Inspector de Casilla / Micro-grilla 1/16 Kite</h3>',
          '  <p class="gm-note">Haz clic sobre cualquier tesela o haz zoom profundo (&gt; 260×) para inspeccionar sombrero, cadena L0..L4, cometa k# y micro-celda 1/16 de aldea.</p>',
          '</div>'
        ].join('');
        return;
      }
      const h = info.hat;
      const sk = info.subKite;
      inspectorPaneEl.innerHTML = [
        '<div class="gm-card">',
        '  <h3>Tesela Inspeccionada</h3>',
        '  <div class="gm-stat-row"><span>Axial hexágono (q, r)</span><strong>(' + info.axial.q + ', ' + info.axial.r + ')</strong></div>',
        '  <div class="gm-stat-row"><span>Jerarquía L0..L4</span><strong>' + escHtml((h.kinds || []).join(' ⊂ ')) + '</strong></div>',
        '  <div class="gm-stat-row"><span>Tesela en L0 (slot)</span><strong>#' + h.hatIdx + ' (' + (h.isReflected ? 'Antitesela' : 'Normal') + ')</strong></div>',
        '  <div class="gm-stat-row"><span>Cometa interna</span><strong>' + (info.kiteIdx >= 0 ? 'k' + info.kiteIdx : '—') + '</strong></div>',
        '  <div class="gm-stat-row"><span>Micro-celda 1/16 Kite</span><strong>' + (sk ? '[' + sk.subU + ', ' + sk.subV + '] (u=' + sk.u + ', v=' + sk.v + ')' : '—') + '</strong></div>',
        '  <div class="gm-stat-row"><span>Gusano Global 3× (A)</span><strong>' + (info.inWormA ? 'Sí (Corredor)' : 'No (Simetría 120°)') + '</strong></div>',
        '  <div class="gm-stat-row"><span>Transformación xfKey</span><strong>' + escHtml(h.xfKey) + '</strong></div>',
        '</div>',
        '<div class="gm-card">',
        '  <h3>Reglas aplicadas aquí (' + info.matchingRules.length + ')</h3>',
        info.matchingRules.length === 0
          ? '<p class="gm-note">Solo relleno base sin regla superpuesta.</p>'
          : info.matchingRules.map(function (txt) {
              return '<div class="gm-pill">' + escHtml(txt) + '</div>';
            }).join(''),
        '</div>'
      ].join('');
    }

    function selectTab(tabName) {
      state.activeTab = tabName;
      const btns = containerEl.querySelectorAll('[data-tab]');
      for (let i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('active', btns[i].getAttribute('data-tab') === tabName);
      }
      coordsPaneEl.hidden = tabName !== 'coords';
      rulesPaneEl.hidden = tabName !== 'rules';
      inspectorPaneEl.hidden = tabName !== 'inspector';
      if (tabName === 'coords') renderCoordsPane();
      else if (tabName === 'rules') renderRulesPane();
      else renderInspectorPane();
    }

    function updateHoverAtClientPoint(clientX, clientY) {
      if (!ovCanvas || typeof ovCanvas.getBoundingClientRect !== 'function') return;
      const rect = ovCanvas.getBoundingClientRect();
      const wPt = screenToWorld(clientX - rect.left, clientY - rect.top);
      const hit = session.inspectWorldPoint(wPt);
      state.hoverInfo = hit;
      if (hit && hit.hat) {
        const sk = hit.subKite;
        const kTxt = hit.kiteIdx >= 0 ? ' · k' + hit.kiteIdx : '';
        const skTxt = sk ? ' · 1/16[' + sk.subU + ',' + sk.subV + ']' : '';
        const wTxt = hit.inWormA ? ' · Gusano A' : '';
        liveCoordsEl.textContent = '(' + hit.axial.q + ', ' + hit.axial.r + ') · ' +
          (hit.hat.kinds || []).join('⊂') + kTxt + skTxt + wTxt;
      } else {
        const ax = engine.worldXYToAxial(wPt.x, wPt.y, session.getOriginId());
        liveCoordsEl.textContent = '(' + ax.q + ', ' + ax.r + ') · x=' + wPt.x.toFixed(1) + ', y=' + wPt.y.toFixed(1);
      }
      if (state.showSubKites && camera.scale >= 260) requestRender();
    }

    // Eventos del lienzo (Pan + Zoom centrado en cursor + Clic inspector)
    let isPanning = false;
    let panMoved = false;
    let panStart = { sx: 0, sy: 0, cx: 0, cy: 0 };

    if (ovCanvas && ovCanvas.addEventListener) {
      ovCanvas.addEventListener('mousedown', function (ev) {
        if (ev.button !== 0) return;
        isPanning = true;
        panMoved = false;
        panStart = { sx: ev.clientX, sy: ev.clientY, cx: camera.x, cy: camera.y };
        ovCanvas.classList.add('is-panning');
      });

      ovCanvas.addEventListener('mousemove', function (ev) {
        if (isPanning) {
          const dx = ev.clientX - panStart.sx;
          const dy = ev.clientY - panStart.sy;
          if (Math.hypot(dx, dy) > 3) panMoved = true;
          camera.x = panStart.cx - dx / camera.scale;
          camera.y = panStart.cy + dy / camera.scale;
          requestRender();
        } else {
          updateHoverAtClientPoint(ev.clientX, ev.clientY);
        }
      });

      const endPan = function (ev) {
        if (!isPanning) return;
        isPanning = false;
        ovCanvas.classList.remove('is-panning');
        if (!panMoved && ev && typeof ovCanvas.getBoundingClientRect === 'function') {
          const rect = ovCanvas.getBoundingClientRect();
          const wPt = screenToWorld(ev.clientX - rect.left, ev.clientY - rect.top);
          state.selectedInspect = session.inspectWorldPoint(wPt);
          if (state.activeTab === 'inspector') renderInspectorPane();
        }
      };

      ovCanvas.addEventListener('mouseup', endPan);
      ovCanvas.addEventListener('mouseleave', function () {
        if (isPanning) {
          isPanning = false;
          ovCanvas.classList.remove('is-panning');
        }
      });

      ovCanvas.addEventListener('wheel', function (ev) {
        ev.preventDefault();
        const rect = ovCanvas.getBoundingClientRect ? ovCanvas.getBoundingClientRect() : { left: 0, top: 0 };
        const sx = ev.clientX - rect.left;
        const sy = ev.clientY - rect.top;
        const before = screenToWorld(sx, sy);
        const factor = Math.exp(-ev.deltaY * 0.0014);
        camera.scale *= factor;
        clampCamera();
        const css = getCssSize();
        camera.x = before.x - (sx - css.width * 0.5) / camera.scale;
        camera.y = before.y - (css.height * 0.5 - sy) / camera.scale;
        clampCamera();
        requestRender();
      }, { passive: false });
    }

    // Delegación sin `.closest(...)` en contenedor raíz
    containerEl.addEventListener('click', function (ev) {
      const el = ev.target;
      if (!el || !el.getAttribute) return;

      const tabKey = el.getAttribute('data-tab');
      if (tabKey) { selectTab(tabKey); return; }

      const presetKey = el.getAttribute('data-preset');
      if (presetKey) { applyPreset(presetKey); return; }

      const cpGoId = el.getAttribute('data-cp-go');
      if (cpGoId) {
        const cp = checkpointsStore.get(cpGoId);
        if (cp) {
          if (cp.originId && cp.originId !== session.getOriginId()) {
            session.setOriginHex(cp.originId);
            persistRules();
          }
          if (cp.x != null && cp.y != null) jumpToXY(cp.x, cp.y, cp.scale);
          else jumpToAxial(cp.q, cp.r, cp.scale);
        }
        return;
      }

      const cpUpdId = el.getAttribute('data-cp-upd');
      if (cpUpdId) {
        const ax = engine.worldXYToAxial(camera.x, camera.y, session.getOriginId());
        const lim = getZoomLimits();
        const isMin = Math.abs(camera.scale - lim.minScale) < 0.08;
        checkpointsStore.update(cpUpdId, {
          q: ax.q,
          r: ax.r,
          x: Number(camera.x.toFixed(4)),
          y: Number(camera.y.toFixed(4)),
          scale: isMin ? 'min' : Number(camera.scale.toFixed(2)),
          originId: session.getOriginId()
        });
        renderCoordsPane();
        return;
      }

      const cpDelId = el.getAttribute('data-cp-del');
      if (cpDelId) {
        checkpointsStore.remove(cpDelId);
        renderCoordsPane();
        return;
      }

      const act = el.getAttribute('data-action');
      if (!act) return;

      if (act === 'toggle-panel') {
        state.panelCollapsed = !state.panelCollapsed;
        shellEl.classList.toggle('panel-collapsed', state.panelCollapsed);
        el.textContent = state.panelCollapsed ? '◂ Panel' : 'Panel ▸';
        requestRender();
      } else if (act === 'jump-axial') {
        const qEl = coordsPaneEl.querySelector('[data-jump-in="q"]');
        const rEl = coordsPaneEl.querySelector('[data-jump-in="r"]');
        const sEl = coordsPaneEl.querySelector('[data-jump-in="scale"]');
        jumpToAxial(Number(qEl && qEl.value), Number(rEl && rEl.value), sEl ? Number(sEl.value) : null);
      } else if (act === 'jump-xy') {
        const xEl = coordsPaneEl.querySelector('[data-jump-in="x"]');
        const yEl = coordsPaneEl.querySelector('[data-jump-in="y"]');
        const sEl = coordsPaneEl.querySelector('[data-jump-in="scale"]');
        jumpToXY(Number(xEl && xEl.value), Number(yEl && yEl.value), sEl ? Number(sEl.value) : null);
      } else if (act === 'go-origin') {
        jumpToAxial(0, 0, null);
      } else if (act === 'save-cp') {
        const nameEl = coordsPaneEl.querySelector('[data-cp-in="name"]');
        const tagEl = coordsPaneEl.querySelector('[data-cp-in="tag"]');
        const ax = engine.worldXYToAxial(camera.x, camera.y, session.getOriginId());
        const lim = getZoomLimits();
        const isMin = Math.abs(camera.scale - lim.minScale) < 0.08;
        const name = nameEl && nameEl.value.trim() ? nameEl.value.trim() : ('Punto (' + ax.q + ', ' + ax.r + ')');
        const tag = tagEl && tagEl.value.trim() ? tagEl.value.trim() : 'Marcador';
        checkpointsStore.add({
          name: name,
          tag: tag,
          q: ax.q,
          r: ax.r,
          x: Number(camera.x.toFixed(4)),
          y: Number(camera.y.toFixed(4)),
          scale: isMin ? 'min' : Number(camera.scale.toFixed(2)),
          originId: session.getOriginId()
        });
        renderCoordsPane();
      } else if (act === 'export-cps') {
        const box = coordsPaneEl.querySelector('[data-role="cp-json"]');
        if (box) box.value = checkpointsStore.exportJson();
      } else if (act === 'reset-cps') {
        checkpointsStore.resetDefaults();
        renderCoordsPane();
      } else if (act === 'import-cps') {
        const box = coordsPaneEl.querySelector('[data-role="cp-json"]');
        if (box && box.value.trim()) {
          checkpointsStore.importJson(box.value);
          renderCoordsPane();
        }
      } else if (act === 'import-rules') {
        const box = rulesPaneEl.querySelector('[data-role="rules-json"]');
        if (box && box.value.trim()) {
          try {
            session.loadRulesPayload(box.value);
            persistRules();
            state.jsonStatusMsg = box.value;
            renderRulesPane();
            renderNow();
          } catch (err) {
            state.jsonStatusMsg = 'Error JSON: ' + (err && err.message ? err.message : String(err));
            renderRulesPane();
          }
        }
      } else if (act === 'reset-rules') {
        session.resetDefaultRules();
        persistRules();
        state.jsonStatusMsg = '';
        renderRulesPane();
        renderNow();
      } else if (act === 'export-godot') {
        const pkg = {
          version: 1,
          originId: session.getOriginId(),
          worldSpec: {
            chain: 'T0<H1<T2<H3<T4<...',
            worm: 'global_3x_THT_variantA_0deg',
            t4InscribedSquare: {
              side: engine.T4_INSCRIBED_SQUARE.side,
              cx: engine.T4_INSCRIBED_SQUARE.cx,
              cy: engine.T4_INSCRIBED_SQUARE.cy
            }
          },
          rules: JSON.parse(session.exportRulesJson()),
          checkpoints: checkpointsStore.list()
        };
        state.jsonStatusMsg = JSON.stringify(pkg, null, 2);
        renderRulesPane();
      }
    });

    containerEl.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (ev.target && ev.target.getAttribute('data-role') === 'quick-jump-form') {
        jumpToAxial(Number(hudQInput.value), Number(hudRInput.value), Number(hudZoomInput.value));
      }
    });

    containerEl.addEventListener('change', function (ev) {
      const el = ev.target;
      if (!el || !el.getAttribute) return;

      const togKey = el.getAttribute('data-toggle');
      if (togKey) {
        state[togKey] = Boolean(el.checked);
        if (togKey === 'showHexes' || togKey === 'showKites') {
          if (glRenderer.supported) {
            session.updateForViewport(getViewportBounds(), false);
          }
        }
        renderNow();
        return;
      }

      if (el.getAttribute('data-role') === 'origin-select') {
        session.setOriginHex(el.value);
        persistRules();
        renderCoordsPane();
        renderNow();
        return;
      }

      if (el.getAttribute('data-role') === 'color-mode') {
        state.colorMode = el.value;
        renderNow();
        return;
      }

      const gridLv = el.getAttribute('data-grid-lv');
      if (gridLv != null) {
        session.setGridLevelEnabled(Number(gridLv), el.checked);
        persistRules();
        renderNow();
        renderRulesPane();
        return;
      }

      const ruleId = el.getAttribute('data-rule-toggle');
      if (ruleId) {
        session.toggleRuleEnabled(ruleId, el.checked);
        persistRules();
        renderNow();
        renderRulesPane();
        return;
      }

      if (el.getAttribute('data-role') === 'rules-file' && el.files && el.files[0]) {
        const reader = new globalScope.FileReader();
        reader.onload = function () {
          try {
            session.loadRulesPayload(String(reader.result || ''));
            persistRules();
            state.jsonStatusMsg = 'Archivo cargado: ' + el.files[0].name;
            renderRulesPane();
            renderNow();
          } catch (err) {
            state.jsonStatusMsg = 'Error archivo JSON: ' + err.message;
            renderRulesPane();
          }
        };
        reader.readAsText(el.files[0]);
      }
    });

    const onKeyDown = function (ev) {
      const active = globalScope.document && globalScope.document.activeElement;
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT')) {
        return;
      }
      const stepWorld = 70 / camera.scale;
      let handled = true;
      if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') camera.x -= stepWorld;
      else if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') camera.x += stepWorld;
      else if (ev.key === 'ArrowUp' || ev.key === 'w' || ev.key === 'W') camera.y += stepWorld;
      else if (ev.key === 'ArrowDown' || ev.key === 's' || ev.key === 'S') camera.y -= stepWorld;
      else if (ev.key === '+' || ev.key === '=') camera.scale *= 1.25;
      else if (ev.key === '-') camera.scale /= 1.25;
      else handled = false;
      if (handled) {
        ev.preventDefault();
        clampCamera();
        requestRender();
      }
    };

    const onResize = function () {
      clampCamera();
      requestRender();
    };

    if (globalScope.addEventListener) {
      globalScope.addEventListener('keydown', onKeyDown);
      globalScope.addEventListener('resize', onResize);
    }

    selectTab('coords');
    clampCamera();
    renderNow();

    return {
      session: session,
      checkpointsStore: checkpointsStore,
      glRenderer: glRenderer,
      camera: camera,
      getZoomLimits: getZoomLimits,
      getViewportBounds: getViewportBounds,
      jumpToAxial: jumpToAxial,
      jumpToXY: jumpToXY,
      applyPreset: applyPreset,
      selectTab: selectTab,
      renderNow: renderNow,
      setScale: function (s) {
        camera.scale = Number(s);
        clampCamera();
        renderNow();
      },
      destroy: function () {
        if (globalScope.removeEventListener) {
          globalScope.removeEventListener('keydown', onKeyDown);
          globalScope.removeEventListener('resize', onResize);
        }
        if (glRenderer && glRenderer.destroy) glRenderer.destroy();
      }
    };
  }

  const api = {
    RULES_STORAGE_KEY: RULES_STORAGE_KEY,
    mountGameMapApp: mountGameMapApp
  };

  ns.app = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
