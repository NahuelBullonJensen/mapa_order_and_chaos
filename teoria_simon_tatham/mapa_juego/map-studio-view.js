/**
 * @fileoverview Interfaz v2 del Estudio de Mapa de Juego (mapa_juego.html):
 *  - Doble lienzo: WebGL2 instanciado para 5,000+ Hats a 60 FPS + overlay 2D con frustum culling
 *  - Persistencia automática en localStorage (tatham_hat_map_studio_v2) + JSON v2
 *  - Pestaña dedicada Grillas L0-L4 (20 reglas pre-escritas con checkbox maestro por nivel)
 *  - Expansión rápida no bloqueante (+250 / +1.000 / +5.000 Hats) + Auto-expandir al hacer pan
 */
(function (globalScope) {
  'use strict';

  const ns = (globalScope.TathamHat = globalScope.TathamHat || {});
  const palette = ns.palette;
  const renderer = ns.renderer;
  const grid = ns.grid;
  const ms = ns.mapStudio;
  const mapWebGL = ns.mapWebGL;

  const TARGET_ORDER = ['hat', 'kite', 'hex_center', 'kite_vertex', 'kite_edge', 'metatile_outline'];
  const TARGET_LABELS = Object.freeze({
    hat: 'Sombrero completo (Hat)',
    kite: 'Cometa (Kite) / Vecina',
    hex_center: 'Centro de Hexágono',
    kite_vertex: 'Vértices de Kite',
    kite_edge: 'Rectas / Aristas de Kite',
    metatile_outline: 'Contorno Metatesela'
  });
  const TARGET_SHORT = Object.freeze({
    hat: 'Hat',
    kite: 'Kite',
    hex_center: 'Hex',
    kite_vertex: 'Vért',
    kite_edge: 'Arista',
    metatile_outline: 'Meta'
  });

  function getRuleTargetsSafe(rule) {
    if (ms && typeof ms.getRuleTargets === 'function') return ms.getRuleTargets(rule);
    if (rule && Array.isArray(rule.targets) && rule.targets.length > 0) return rule.targets;
    return [rule && rule.target ? rule.target : 'hat'];
  }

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

  /**
   * Monta el Estudio de Mapa de Juego en `container`.
   * @param {HTMLElement} container
   * @param {object} [opts]
   */
  function mountMapStudioApp(container, opts) {
    if (!container) return null;
    const o = opts || {};

    const session = ms.createMapStudioSession({
      seed: 42,
      initialHatsCount: 201,
      originId: 'core4'
    });

    const state = {
      activeTab: 'rules',
      selectedRuleId: session.getBiomeRules()[0] ? session.getBiomeRules()[0].id : null,
      showHexes: true,
      showKites: true,
      showCoords: true,
      colorMode: 'htpf',
      clickMode: 'inspect',
      autoExpandPan: false,
      highlightWorm: true,
      showWormGhosts: true,
      showWormCenter: true,
      inspected: null,
      jsonMessage: '',
      expandingTarget: 0
    };

    // Cargar persistencia desde localStorage si existe
    let storageApi = o.storage || null;
    if (!storageApi) {
      try {
        storageApi = globalScope.localStorage || null;
      } catch (_) {
        storageApi = null;
      }
    }
    let storageAvailable = Boolean(storageApi && typeof storageApi.getItem === 'function' && typeof storageApi.setItem === 'function');
    let storageStatusText = storageAvailable ? 'Guardado local listo ✓' : 'Sin localStorage (usar JSON)';

    if (storageAvailable) {
      try {
        const rawSaved = storageApi.getItem(ms.STORAGE_KEY);
        if (rawSaved) {
          const parsed = JSON.parse(rawSaved);
          const prefs = session.applyPersistedState(parsed);
          if (prefs) {
            if (typeof prefs.showHexes === 'boolean') state.showHexes = prefs.showHexes;
            if (typeof prefs.showKites === 'boolean') state.showKites = prefs.showKites;
            if (typeof prefs.showCoords === 'boolean') state.showCoords = prefs.showCoords;
            if (prefs.colorMode === 'chirality' || prefs.colorMode === 'htpf') state.colorMode = prefs.colorMode;
            if (prefs.clickMode === 'expand' || prefs.clickMode === 'inspect') state.clickMode = prefs.clickMode;
            if (typeof prefs.autoExpandPan === 'boolean') state.autoExpandPan = prefs.autoExpandPan;
            if (typeof prefs.highlightWorm === 'boolean') state.highlightWorm = prefs.highlightWorm;
            if (typeof prefs.showWormGhosts === 'boolean') state.showWormGhosts = prefs.showWormGhosts;
            if (typeof prefs.showWormCenter === 'boolean') state.showWormCenter = prefs.showWormCenter;
            if (prefs.activeTab) state.activeTab = prefs.activeTab;
          }
          storageStatusText = 'Estado restaurado ✓';
        }
      } catch (_) {
        storageStatusText = 'Error leyendo storage';
      }
    }

    function persistState() {
      if (!storageAvailable) return;
      try {
        const payload = session.serializePersistedState({
          showHexes: state.showHexes,
          showKites: state.showKites,
          showCoords: state.showCoords,
          colorMode: state.colorMode,
          clickMode: state.clickMode,
          autoExpandPan: state.autoExpandPan,
          highlightWorm: state.highlightWorm,
          showWormGhosts: state.showWormGhosts,
          showWormCenter: state.showWormCenter,
          activeTab: state.activeTab
        });
        storageApi.setItem(ms.STORAGE_KEY, JSON.stringify(payload));
        storageStatusText = 'Guardado ✓';
      } catch (_) {
        storageStatusText = 'Sin cuota storage';
      }
      if (saveStatusEl) saveStatusEl.textContent = storageStatusText;
    }

    let cachedBundle = session.getRenderBundle();
    if (cachedBundle.hats.length > 0) {
      state.inspected = session.inspectWorldPoint(cachedBundle.hats[0].center);
    }

    container.innerHTML = [
      '<div class="studio-shell">',
      '  <header class="studio-topbar">',
      '    <div class="studio-brand">',
      '      <a href="./index.html" class="btn btn-sm">← Guía teórica</a>',
      '      <div>',
      '        <h1 class="studio-title">Estudio de Mapa de Juego · The Hat</h1>',
      '        <div class="studio-subtitle" data-role="top-status"></div>',
      '      </div>',
      '    </div>',
      '    <div class="studio-toolbar-controls">',
      '      <button type="button" class="btn btn-sm btn-primary" data-expand-delta="250">+250</button>',
      '      <button type="button" class="btn btn-sm btn-primary" data-expand-delta="1000">+1.000</button>',
      '      <button type="button" class="btn btn-sm" data-expand-delta="5000">+5.000</button>',
      '      <label class="select-label">Meta',
      '        <select class="select-sm" data-role="target-hats-select">',
      '          <option value="200">200 Hats</option>',
      '          <option value="1000">1.000 Hats</option>',
      '          <option value="2500">2.500 Hats</option>',
      '          <option value="5000">5.000 Hats</option>',
      '          <option value="10000">10.000 Hats</option>',
      '        </select>',
      '      </label>',
      '      <label class="toggle-chip" title="Rellena teselas nuevas automáticamente al arrastrar"><input type="checkbox" data-toggle="autoExpandPan" ' + (state.autoExpandPan ? 'checked' : '') + ' />Auto-pan</label>',
      '      <span class="coord-nav-group">',
      '        <label class="select-label">q<input type="number" class="num-sm" value="0" data-role="nav-q" /></label>',
      '        <label class="select-label">r<input type="number" class="num-sm" value="0" data-role="nav-r" /></label>',
      '        <button type="button" class="btn btn-sm" data-action="go-axial">Ir a (q,r)</button>',
      '      </span>',
      '      <label class="select-label">Origen',
      '        <select class="select-sm" data-role="origin-select"></select>',
      '      </label>',
      '      <label class="toggle-chip"><input type="checkbox" data-toggle="showHexes" ' + (state.showHexes ? 'checked' : '') + ' />Hex</label>',
      '      <label class="toggle-chip"><input type="checkbox" data-toggle="showKites" ' + (state.showKites ? 'checked' : '') + ' />Kites</label>',
      '      <label class="toggle-chip"><input type="checkbox" data-toggle="showCoords" ' + (state.showCoords ? 'checked' : '') + ' />(q,r)</label>',
      '      <button type="button" class="btn btn-sm" data-action="toggle-chirality">Teselas vs Antiteselas</button>',
      '      <button type="button" class="btn btn-sm" data-action="toggle-clickmode">Modo: Inspeccionar</button>',
      '      <button type="button" class="btn btn-sm" data-action="center-t0">⌖ Centrar T₀</button>',
      '      <button type="button" class="btn btn-sm" data-action="new-seed">🎲 Semilla</button>',
      '    </div>',
      '  </header>',
      '',
      '  <div class="studio-main">',
      '    <section class="studio-canvas-stage">',
      '      <canvas class="studio-gl-canvas" data-role="gl-canvas"></canvas>',
      '      <canvas class="studio-canvas" data-role="canvas"></canvas>',
      '      <div class="studio-hud-badges">',
      '        <span class="mini-pill" data-role="engine-badge"></span>',
      '        <span class="mini-pill" data-role="save-status">' + escHtml(storageStatusText) + '</span>',
      '        <span class="mini-pill" data-role="expand-progress" hidden></span>',
      '      </div>',
      '      <div class="canvas-hint" data-role="canvas-hint"></div>',
      '    </section>',
      '',
      '    <aside class="studio-sidebar">',
      '      <nav class="studio-tabs" aria-label="Paneles del estudio">',
      '        <button type="button" class="studio-tab" data-tab="rules">Biomas y Reglas</button>',
      '        <button type="button" class="studio-tab" data-tab="grids">Grillas L0–L4</button>',
      '        <button type="button" class="studio-tab" data-tab="worms">Gusanos</button>',
      '        <button type="button" class="studio-tab" data-tab="inspector">Inspector</button>',
      '      </nav>',
      '      <div class="studio-panel-body">',
      '        <div data-panel="rules"></div>',
      '        <div data-panel="grids" hidden></div>',
      '        <div data-panel="worms" hidden></div>',
      '        <div data-panel="inspector" hidden></div>',
      '      </div>',
      '    </aside>',
      '  </div>',
      '</div>'
    ].join('\n');

    const topStatusEl = container.querySelector('[data-role="top-status"]');
    const originSelectEl = container.querySelector('[data-role="origin-select"]');
    const fastTargetSelectEl = container.querySelector('[data-role="target-hats-select"]');
    const navQEl = container.querySelector('[data-role="nav-q"]');
    const navREl = container.querySelector('[data-role="nav-r"]');
    const chiralityBtn = container.querySelector('[data-action="toggle-chirality"]');
    const clickModeBtn = container.querySelector('[data-action="toggle-clickmode"]');
    const glCanvas = container.querySelector('[data-role="gl-canvas"]');
    const canvas = container.querySelector('[data-role="canvas"]');
    const hintEl = container.querySelector('[data-role="canvas-hint"]');
    const engineBadgeEl = container.querySelector('[data-role="engine-badge"]');
    const saveStatusEl = container.querySelector('[data-role="save-status"]');
    const expandProgressEl = container.querySelector('[data-role="expand-progress"]');

    const rulesPanelEl = container.querySelector('[data-panel="rules"]');
    const gridsPanelEl = container.querySelector('[data-panel="grids"]');
    const wormsPanelEl = container.querySelector('[data-panel="worms"]');
    const inspectorPanelEl = container.querySelector('[data-panel="inspector"]');

    originSelectEl.innerHTML = ms.ORIGIN_HEX_OPTIONS.map(function (opt) {
      return '<option value="' + escHtml(opt.id) + '">' + escHtml(opt.label) + '</option>';
    }).join('');
    originSelectEl.value = cachedBundle.originId;

    const glRenderer = mapWebGL ? mapWebGL.createMapWebGLRenderer(glCanvas) : { supported: false };
    engineBadgeEl.textContent = glRenderer.supported ? 'GPU WebGL2 + Overlay' : 'Canvas 2D Culled';

    let panExpandTimer = 0;
    let expandJobTimer = 0;

    function cancelPendingJobs() {
      if (panExpandTimer) {
        clearTimeout(panExpandTimer);
        panExpandTimer = 0;
      }
      if (expandJobTimer) {
        clearTimeout(expandJobTimer);
        expandJobTimer = 0;
      }
      state.expandingTarget = 0;
      if (expandProgressEl) expandProgressEl.hidden = true;
    }

    function drawFallbackFullScene(b, viewBounds) {
      viewport.clear();
      const hats = b.hats;
      for (let i = 0; i < hats.length; i++) {
        const h = hats[i];
        if (!rectsOverlap(h.bounds, viewBounds)) continue;
        viewport.drawHat(h.poly, {
          kind: h.kinds[0] || h.baseKind,
          isReflected: h.isReflected,
          colorMode: state.colorMode,
          alpha: state.colorMode === 'chirality' ? 0.90 : 0.72
        });
      }

      if (state.showKites) {
        for (let i = 0; i < hats.length; i++) {
          const h = hats[i];
          if (!rectsOverlap(h.bounds, viewBounds)) continue;
          for (let k = 0; k < 8; k++) {
            const wk = h.worldKites[k];
            viewport.drawPolygon(grid.kiteVerticesXY(wk[0], wk[1], wk[2]), {
              fill: null,
              stroke: 'rgba(15, 23, 42, 0.40)',
              lineWidth: 0.75,
              dashed: [3, 3]
            });
          }
        }
      }

      if (state.showHexes) {
        for (let i = 0; i < b.hexes.length; i++) {
          const hx = b.hexes[i];
          if (!ptInBounds(hx.centerXY, viewBounds)) continue;
          const isOrig = hx.q === 0 && hx.r === 0;
          viewport.drawPolygon(hx.vertsXY, {
            fill: isOrig ? 'rgba(250, 204, 21, 0.08)' : null,
            stroke: isOriginStroke(isOrig),
            lineWidth: isOrig ? 2.1 : 0.9
          });
        }
      }

      const ev = b.evalResult;
      drawOverlayRuleList(ev.areaDraws || ev.hatDraws.concat(ev.kiteDraws), viewBounds, true);
      drawOverlayOutlines(ev.outlineDraws, viewBounds, true);
      drawOverlayEdges(ev.edgeDraws, viewBounds, true);
    }

    function isOriginStroke(isOrig) {
      return isOrig ? 'rgba(250, 204, 21, 0.85)' : 'rgba(56, 189, 248, 0.24)';
    }

    function drawOverlayRuleList(draws, viewBounds, drawGeometry) {
      const sc = viewport.camera.scale;
      for (let i = 0; i < draws.length; i++) {
        const d = draws[i];
        if (!rectsOverlap(d.bounds, viewBounds)) continue;
        if (drawGeometry || d.dashed) {
          viewport.drawPolygon(d.poly, {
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
          viewport.drawWorldText(d.center, d.label, {
            color: d.labelColor || '#ffffff',
            font: '700 ' + fontSize + 'px system-ui, sans-serif',
            halo: true
          });
        }
      }
    }

    function drawOverlayOutlines(outlines, viewBounds, drawAll) {
      const sc = viewport.camera.scale;
      for (let i = 0; i < outlines.length; i++) {
        const d = outlines[i];
        if (!rectsOverlap(d.bounds, viewBounds)) continue;
        if (drawAll || d.dashed) {
          viewport.drawPolygon(d.pts, {
            fill: drawAll && d.fillAlpha > 0.01 ? hexToRgba(d.fillColor, d.fillAlpha) : null,
            stroke: d.strokeColor,
            lineWidth: d.lineWidth,
            dashed: d.dashed
          });
        }
        if (d.label && (d.alwaysShowLabel || sc >= 3.0)) {
          viewport.drawWorldText(d.center, d.label, {
            color: d.labelColor || d.strokeColor,
            font: '700 ' + (d.labelSize || 12) + 'px ui-monospace, monospace',
            halo: true
          });
        }
      }
    }

    function drawOverlayEdges(edges, viewBounds, drawAll) {
      const sc = viewport.camera.scale;
      for (let i = 0; i < edges.length; i++) {
        const d = edges[i];
        if (!segInBounds(d.aXY, d.bXY, viewBounds)) continue;
        if (drawAll || d.dashed) {
          viewport.drawSegment(d.aXY, d.bXY, {
            stroke: d.strokeColor,
            lineWidth: d.lineWidth,
            dashed: d.dashed
          });
        }
        if (d.label && (d.alwaysShowLabel || sc >= 9.0)) {
          viewport.drawWorldText(
            { x: (d.aXY.x + d.bXY.x) * 0.5, y: (d.aXY.y + d.bXY.y) * 0.5 },
            d.label,
            { color: d.labelColor || '#ffffff', font: '700 ' + (d.labelSize || 10) + 'px ui-monospace, monospace', halo: true }
          );
        }
      }
    }

    const viewport = renderer.createViewport(canvas, {
      minScale: 1.0,
      maxScale: 180,
      onRender: function () {
        const b = cachedBundle;
        const ctx = viewport.ctx;
        const css = viewport.getCssSize();
        const dpr = Math.min(2.5, globalScope.devicePixelRatio || 1);
        const viewBounds = viewport.getWorldBounds();

        if (glRenderer.supported) {
          glRenderer.syncGeometry(b, {
            colorMode: state.colorMode,
            showHexes: state.showHexes,
            showKites: state.showKites,
            highlightWorm: state.highlightWorm
          });
          glRenderer.render(viewport.camera, css.width, css.height, dpr);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, css.width, css.height);

          const ev = b.evalResult;
          drawOverlayRuleList(ev.areaDraws || ev.hatDraws.concat(ev.kiteDraws), viewBounds, false);
          drawOverlayOutlines(ev.outlineDraws, viewBounds, false);
          drawOverlayEdges(ev.edgeDraws, viewBounds, false);
        } else {
          drawFallbackFullScene(b, viewBounds);
          if (state.highlightWorm && b.wormXfKeys && b.wormXfKeys.size > 0) {
            for (let i = 0; i < b.hats.length; i++) {
              const h = b.hats[i];
              if (rectsOverlap(h.bounds, viewBounds) && b.wormXfKeys.has(h.xfKey)) {
                viewport.drawPolygon(h.poly, { fill: null, stroke: '#38bdf8', lineWidth: 2.0 });
              }
            }
          }
        }

        // Fantasmas del gusano activo (siempre punteado en overlay culled)
        if (state.showWormGhosts && b.ghostPolys && b.ghostPolys.length > 0) {
          for (let i = 0; i < b.ghostPolys.length; i++) {
            const gp = b.ghostPolys[i];
            if (!ptInBounds(gp[0], { minX: viewBounds.minX - 5, maxX: viewBounds.maxX + 5, minY: viewBounds.minY - 5, maxY: viewBounds.maxY + 5 })) {
              continue;
            }
            viewport.drawPolygon(gp, {
              fill: null,
              stroke: 'rgba(250, 204, 21, 0.72)',
              lineWidth: 1.7,
              dashed: [5, 4]
            });
          }
        }

        if (state.showWormCenter && b.activeWorm && ptInBounds(b.activeWorm.centerXY, viewBounds)) {
          const sp = viewport.worldToScreen(b.activeWorm.centerXY);
          ctx.save();
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, 10, 0, Math.PI * 2);
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2.2;
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(sp.x - 14, sp.y);
          ctx.lineTo(sp.x + 14, sp.y);
          ctx.moveTo(sp.x, sp.y - 14);
          ctx.lineTo(sp.x, sp.y + 14);
          ctx.stroke();
          ctx.restore();
        }

        // Vértices y centros hexagonales ('hex_center' / 'kite_vertex') culled
        const vDraws = b.evalResult.vertexDraws;
        const vScale = viewport.camera.scale;
        for (let i = 0; i < vDraws.length; i++) {
          const d = vDraws[i];
          if (!ptInBounds(d.pt, viewBounds)) continue;
          const zoomFactor = (!d.alwaysShowLabel && vScale < 4)
            ? Math.max(0.55, 0.55 + 0.45 * (vScale / 4))
            : 1;
          const rPx = Math.max(3.5, (d.radius || 7) * zoomFactor);
          const fPx = Math.max(7, Math.round((d.labelSize || 10) * zoomFactor));
          const sp = viewport.worldToScreen(d.pt);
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

        // Coordenadas axiales (q,r) dentro de viewBounds
        if (state.showCoords && viewport.camera.scale >= 11) {
          for (let i = 0; i < b.hexes.length; i++) {
            const hx = b.hexes[i];
            if (!ptInBounds(hx.centerXY, viewBounds)) continue;
            const isOrig = hx.q === 0 && hx.r === 0;
            viewport.drawWorldText(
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

        // Aristas libres en modo expandir
        if (state.clickMode === 'expand' && b.exposedEdges) {
          for (let i = 0; i < b.exposedEdges.length; i++) {
            const e = b.exposedEdges[i];
            if (!segInBounds(e.aXY, e.bXY, viewBounds)) continue;
            viewport.drawSegment(e.aXY, e.bXY, { stroke: '#34d399', lineWidth: 2.3 });
          }
        }

        // Tesela / cometa inspeccionada
        if (state.inspected && state.inspected.hat) {
          const ih = state.inspected.hat;
          viewport.drawPolygon(ih.poly, { fill: null, stroke: '#ffffff', lineWidth: 2.8 });
          if (state.inspected.worldKite) {
            const wk = state.inspected.worldKite;
            viewport.drawPolygon(grid.kiteVerticesXY(wk[0], wk[1], wk[2]), {
              fill: 'rgba(56, 189, 248, 0.25)',
              stroke: '#38bdf8',
              lineWidth: 2.2
            });
          }
        }
      },
      onClickWorld: function (worldPt) {
        if (state.clickMode === 'expand') {
          if (cachedBundle.wormVariant !== 'A') {
            session.selectWorm(cachedBundle.activeWorm ? cachedBundle.activeWorm.id : null, 'A');
          }
          const res = session.stepAtWorldPoint(worldPt);
          if (res) {
            refreshBundle(false);
            state.inspected = session.inspectWorldPoint(res.hat.center);
            renderInspectorPanel();
            return;
          }
        }
        state.inspected = session.inspectWorldPoint(worldPt);
        renderInspectorPanel();
        viewport.requestRender();
      },
      onCameraChange: function (worldBounds) {
        if (!state.autoExpandPan || state.expandingTarget > 0) return;
        if (panExpandTimer) clearTimeout(panExpandTimer);
        panExpandTimer = setTimeout(function () {
          panExpandTimer = 0;
          if (!state.autoExpandPan) return;
          const added = session.expandViewportVisible(worldBounds, 180);
          if (added > 0) {
            refreshBundle(false);
          }
        }, 90);
      }
    });

    function updateTopStatus() {
      const b = cachedBundle;
      topStatusEl.textContent = 'Cadena raíz: ' + b.rootChainStr +
        ' · ' + b.hats.length + ' Hats · Variante ' + b.wormVariant +
        (b.activeWorm ? (' (' + b.activeWorm.title + ')') : '');
      chiralityBtn.classList.toggle('active', state.colorMode === 'chirality');
      clickModeBtn.textContent = state.clickMode === 'expand' ? 'Modo: Expandir arista' : 'Modo: Inspeccionar';
      clickModeBtn.classList.toggle('active', state.clickMode === 'expand');
      hintEl.textContent = state.clickMode === 'expand'
        ? 'Clic sobre arista verde: agregar Hat · Arrastrar: pan · Rueda: zoom.'
        : 'Clic en tesela/cometa: inspeccionar L0..L4, (q,r) y reglas · Rueda: zoom.';
    }

    // -----------------------------------------------------------------------
    // Pestaña 1: Biomas y Reglas
    // -----------------------------------------------------------------------

    function formatRuleCountTooltip(rid, net, raw, cov, ev, ruleObj) {
      const base = 'Netos: ' + net + ' | Brutos: ' + raw + ' | Pisados: ' + cov;
      const tCounts = ev.targetMatchCounts && ev.targetMatchCounts[rid];
      const tList = ruleObj ? getRuleTargetsSafe(ruleObj) : (tCounts ? Object.keys(tCounts) : []);
      if (!tCounts || tList.length <= 1) return base;
      const parts = tList.map(function (t) {
        return (TARGET_SHORT[t] || t) + ': ' + (tCounts[t] || 0);
      });
      return base + ' [' + parts.join(' · ') + ']';
    }

    function updateBiomeBadgeCounts() {
      const ev = cachedBundle.evalResult;
      const counts = ev.matchCounts;
      const raws = ev.rawMatchCounts || counts;
      const covs = ev.coveredCounts || {};
      const byId = new Map();
      session.getBiomeRules().forEach(function (r) { byId.set(r.id, r); });

      const pills = rulesPanelEl.querySelectorAll('[data-rule-count]');
      for (let i = 0; i < pills.length; i++) {
        const rid = pills[i].getAttribute('data-rule-count');
        const net = counts[rid] != null ? counts[rid] : 0;
        const raw = raws[rid] != null ? raws[rid] : net;
        const cov = covs[rid] != null ? covs[rid] : 0;
        pills[i].textContent = net + ' hits';
        pills[i].setAttribute('title', formatRuleCountTooltip(rid, net, raw, cov, ev, byId.get(rid)));
      }

      const covPills = rulesPanelEl.querySelectorAll('[data-rule-cov]');
      for (let i = 0; i < covPills.length; i++) {
        const rid = covPills[i].getAttribute('data-rule-cov');
        const cov = covs[rid] != null ? covs[rid] : 0;
        covPills[i].textContent = '−' + cov;
        covPills[i].hidden = cov <= 0;
      }

      const edCountsEl = rulesPanelEl.querySelector('[data-role="editor-counts"]');
      if (edCountsEl && state.selectedRuleId) {
        const net = counts[state.selectedRuleId] || 0;
        const raw = raws[state.selectedRuleId] != null ? raws[state.selectedRuleId] : net;
        const cov = covs[state.selectedRuleId] || 0;
        let txt = 'Netos: ' + net + ' · Brutos: ' + raw + ' · Pisados por capa mayor: ' + cov;
        const selObj = byId.get(state.selectedRuleId);
        const tCounts = ev.targetMatchCounts && ev.targetMatchCounts[state.selectedRuleId];
        const tList = selObj ? getRuleTargetsSafe(selObj) : [];
        if (tCounts && tList.length > 1) {
          txt += ' (' + tList.map(function (t) {
            return (TARGET_SHORT[t] || t) + ': ' + (tCounts[t] || 0);
          }).join(' | ') + ')';
        }
        edCountsEl.textContent = txt;
      }
    }

    function renderRulesListOnly() {
      const rules = session.getBiomeRules().slice().sort(function (a, b) {
        return (Number(b.layer) || 20) - (Number(a.layer) || 20);
      });
      const ev = cachedBundle.evalResult;
      const counts = ev.matchCounts;
      const raws = ev.rawMatchCounts || counts;
      const covs = ev.coveredCounts || {};
      const listBox = rulesPanelEl.querySelector('[data-role="rules-list"]');
      if (!listBox) return renderRulesPanel();

      listBox.innerHTML = rules.map(function (r) {
        const isSel = r.id === state.selectedRuleId;
        const layerVal = r.layer != null ? r.layer : 20;
        const cnt = counts[r.id] != null ? counts[r.id] : 0;
        const raw = raws[r.id] != null ? raws[r.id] : cnt;
        const cov = covs[r.id] != null ? covs[r.id] : 0;
        const tList = getRuleTargetsSafe(r);
        const multiBadge = tList.length > 1
          ? '  <span class="mini-pill rule-targets-pill" title="Objetivos: ' + escHtml(tList.map(function (t) { return TARGET_SHORT[t] || t; }).join(', ')) + '">' + tList.length + ' obj</span>'
          : '';
        return [
          '<div class="rule-row ' + (isSel ? 'selected' : '') + '" data-rule-row="' + escHtml(r.id) + '">',
          '  <label class="rule-check"><input type="checkbox" data-rule-toggle="' + escHtml(r.id) + '" ' + (r.enabled ? 'checked' : '') + ' /></label>',
          '  <span class="mini-pill rule-layer-pill" data-rule-layer-pill="' + escHtml(r.id) + '">C' + layerVal + '</span>',
          '  <button type="button" class="rule-name-btn" data-rule-select="' + escHtml(r.id) + '">',
          '    <span class="rule-swatch" style="background:' + escHtml(r.fillColor) + ';border-color:' + escHtml(r.strokeColor) + '"></span>',
          '    <span class="rule-title-txt">' + escHtml(r.name) + '</span>',
          '  </button>',
          multiBadge,
          '  <span class="mini-pill" data-rule-count="' + escHtml(r.id) + '" title="' + escHtml(formatRuleCountTooltip(r.id, cnt, raw, cov, ev, r)) + '">' + cnt + ' hits</span>',
          '  <span class="mini-pill rule-cov-pill" data-rule-cov="' + escHtml(r.id) + '" ' + (cov <= 0 ? 'hidden' : '') + ' title="Hits pisados por una capa mayor">−' + cov + '</span>',
          '  <div class="rule-row-btns">',
          '    <button type="button" class="btn-mini" data-rule-up="' + escHtml(r.id) + '" title="Subir capa (+1)">▲</button>',
          '    <button type="button" class="btn-mini" data-rule-down="' + escHtml(r.id) + '" title="Bajar capa (−1)">▼</button>',
          '    <button type="button" class="btn-mini" data-rule-del="' + escHtml(r.id) + '" title="Eliminar regla">×</button>',
          '  </div>',
          '</div>'
        ].filter(Boolean).join('');
      }).join('');
    }

    function makeDepthOptions(curVal) {
      return ['any', 'H', 'T', 'P', 'F'].map(function (v) {
        return '<option value="' + v + '" ' + (curVal === v ? 'selected' : '') + '>' + (v === 'any' ? '*' : v) + '</option>';
      }).join('');
    }

    function renderRulesPanel() {
      const rules = session.getBiomeRules();
      let selRule = null;
      for (let i = 0; i < rules.length; i++) {
        if (rules[i].id === state.selectedRuleId) { selRule = rules[i]; break; }
      }
      if (!selRule && rules.length > 0) {
        selRule = rules[0];
        state.selectedRuleId = selRule.id;
      }

      const selTargets = selRule ? getRuleTargetsSafe(selRule) : ['hat'];
      const editorHtml = !selRule
        ? '<p class="muted-note">No hay reglas de bioma seleccionadas. Crea una nueva arriba.</p>'
        : [
          '<div class="rule-editor" data-role="rule-editor">',
          '  <h4>Editar regla seleccionada</h4>',
          '  <div class="ed-layer-stats" data-role="editor-counts"></div>',
          '  <label class="ed-field">Nombre<input type="text" data-ed="name" value="' + escHtml(selRule.name) + '" /></label>',
          '  <div class="ed-field">',
          '    <span>Elementos destino (1 o más)</span>',
          '    <div class="ed-targets-grid" data-role="ed-targets">',
          TARGET_ORDER.map(function (tKey) {
            const chk = selTargets.indexOf(tKey) >= 0 ? 'checked' : '';
            return '<label class="ed-target-chip"><input type="checkbox" data-ed-target="' + tKey + '" ' + chk + ' /><span>' + escHtml(TARGET_LABELS[tKey]) + '</span></label>';
          }).join(''),
          '    </div>',
          '  </div>',
          '  <div class="ed-grid-3">',
          '    <label class="ed-field">Quiralidad Hat',
          '      <select data-ed="chirality">',
          '        <option value="any" ' + (selRule.chirality === 'any' ? 'selected' : '') + '>Cualquiera</option>',
          '        <option value="antitile" ' + (selRule.chirality === 'antitile' ? 'selected' : '') + '>Antitesela (Reflejada)</option>',
          '        <option value="normal" ' + (selRule.chirality === 'normal' ? 'selected' : '') + '>Normal (No reflejada)</option>',
          '      </select>',
          '    </label>',
          '    <label class="ed-field">Capa (1–99, mayor = pisa)<input type="number" min="1" max="99" step="1" data-ed="layer" value="' + (selRule.layer != null ? selRule.layer : 20) + '" /></label>',
          '    <label class="ed-field">Tesela en L0',
          '      <select data-ed="hatSlot">',
          '        <option value="any" ' + ((selRule.hatSlot == null || selRule.hatSlot === 'any') ? 'selected' : '') + '>Todas (*)</option>',
          '        <option value="0" ' + (String(selRule.hatSlot) === '0' ? 'selected' : '') + '>#0 (1.ª en L0)</option>',
          '        <option value="1" ' + (String(selRule.hatSlot) === '1' ? 'selected' : '') + '>#1 (2.ª en H₀/P₀/F₀)</option>',
          '        <option value="2" ' + (String(selRule.hatSlot) === '2' ? 'selected' : '') + '>#2 (3.ª en H₀)</option>',
          '        <option value="3" ' + (String(selRule.hatSlot) === '3' ? 'selected' : '') + '>#3 (Antitesela H₀)</option>',
          '      </select>',
          '    </label>',
          '  </div>',
          '  <div class="ed-depths">',
          '    <span>Profundidades:</span>',
          '    <label>L0<select data-ed="L0">' + makeDepthOptions(selRule.L0) + '</select></label>',
          '    <label>L1<select data-ed="L1">' + makeDepthOptions(selRule.L1) + '</select></label>',
          '    <label>L2<select data-ed="L2">' + makeDepthOptions(selRule.L2) + '</select></label>',
          '    <label>L3<select data-ed="L3">' + makeDepthOptions(selRule.L3) + '</select></label>',
          '    <label>L4<select data-ed="L4">' + makeDepthOptions(selRule.L4) + '</select></label>',
          '  </div>',
          '  <div class="ed-grid-2">',
          '    <label class="ed-field">Cometa / Vecina',
          '      <select data-ed="neighborTarget">',
          '        <option value="self" ' + (selRule.neighborTarget === 'self' ? 'selected' : '') + '>Propias del Hat</option>',
          '        <option value="hex_adj_1" ' + (selRule.neighborTarget === 'hex_adj_1' ? 'selected' : '') + '>Adyacente Hex #1</option>',
          '        <option value="hex_adj_2" ' + (selRule.neighborTarget === 'hex_adj_2' ? 'selected' : '') + '>Adyacente Hex #2</option>',
          '        <option value="boundary_neighbors" ' + (selRule.neighborTarget === 'boundary_neighbors' ? 'selected' : '') + '>Todas las vecinas externas</option>',
          '      </select>',
          '    </label>',
          '    <label class="ed-field">Rol Kite dentro del Hat',
          '      <select data-ed="kiteRole">',
          '        <option value="any" ' + (selRule.kiteRole === 'any' ? 'selected' : '') + '>Las 8 cometas</option>',
          '        <option value="core4" ' + (selRule.kiteRole === 'core4' ? 'selected' : '') + '>4 Núcleo hexágono</option>',
          '        <option value="wingA" ' + (selRule.kiteRole === 'wingA' ? 'selected' : '') + '>2 Ala A (k2, k3)</option>',
          '        <option value="wingB" ' + (selRule.kiteRole === 'wingB' ? 'selected' : '') + '>2 Ala B (k4, k5)</option>',
          ['k0', 'k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7'].map(function (kv) {
            return '<option value="' + kv + '" ' + (selRule.kiteRole === kv ? 'selected' : '') + '>Kite ' + kv + '</option>';
          }).join(''),
          '      </select>',
          '    </label>',
          '  </div>',
          '  <div class="ed-grid-2">',
          '    <label class="ed-field">Filtro Vértice',
          '      <select data-ed="vertexType">',
          '        <option value="any" ' + (selRule.vertexType === 'any' ? 'selected' : '') + '>Todos los vértices</option>',
          '        <option value="hex_center" ' + (selRule.vertexType === 'hex_center' ? 'selected' : '') + '>Centro de hexágono</option>',
          '        <option value="hex_corner" ' + (selRule.vertexType === 'hex_corner' ? 'selected' : '') + '>Esquina del hexágono</option>',
          '        <option value="hex_midpoint" ' + (selRule.vertexType === 'hex_midpoint' ? 'selected' : '') + '>Punto medio arista hex.</option>',
          '      </select>',
          '    </label>',
          '    <label class="ed-field">Filtro Recta / Arista',
          '      <select data-ed="edgeType">',
          '        <option value="any" ' + (selRule.edgeType === 'any' ? 'selected' : '') + '>Todas las rectas</option>',
          '        <option value="hat_boundary" ' + (selRule.edgeType === 'hat_boundary' ? 'selected' : '') + '>Borde externo del Hat</option>',
          '        <option value="hat_internal" ' + (selRule.edgeType === 'hat_internal' ? 'selected' : '') + '>Internas del Hat</option>',
          '        <option value="hex_radial" ' + (selRule.edgeType === 'hex_radial' ? 'selected' : '') + '>Radiales al centro hex.</option>',
          '        <option value="short_edge" ' + (selRule.edgeType === 'short_edge' ? 'selected' : '') + '>Cortas (long. 1)</option>',
          '        <option value="long_edge" ' + (selRule.edgeType === 'long_edge' ? 'selected' : '') + '>Largas (long. √3)</option>',
          '        <option value="metatile_border_L1" ' + (selRule.edgeType === 'metatile_border_L1' ? 'selected' : '') + '>Borde metatesela L1</option>',
          '        <option value="metatile_border_L2" ' + (selRule.edgeType === 'metatile_border_L2' ? 'selected' : '') + '>Borde metatesela L2</option>',
          '      </select>',
          '    </label>',
          '  </div>',
          '  <div class="ed-grid-3">',
          '    <label class="ed-field">Nivel Contorno<select data-ed="outlineLevel">' + [0, 1, 2, 3, 4].map(function (lv) {
            return '<option value="' + lv + '" ' + (Number(selRule.outlineLevel) === lv ? 'selected' : '') + '>L' + lv + '</option>';
          }).join('') + '</select></label>',
          '    <label class="ed-field">Tipo Contorno<select data-ed="outlineKind">' + makeDepthOptions(selRule.outlineKind || 'any') + '</select></label>',
          '    <label class="ed-field">Gusano',
          '      <select data-ed="wormFilter">',
          '        <option value="any" ' + (selRule.wormFilter === 'any' ? 'selected' : '') + '>Todos</option>',
          '        <option value="in_worm" ' + (selRule.wormFilter === 'in_worm' ? 'selected' : '') + '>Dentro del Gusano</option>',
          '        <option value="outside_worm" ' + (selRule.wormFilter === 'outside_worm' ? 'selected' : '') + '>Fuera del Gusano</option>',
          '      </select>',
          '    </label>',
          '  </div>',
          '  <div class="ed-grid-3">',
          '    <label class="ed-field">Relleno<input type="color" data-ed="fillColor" value="' + escHtml(selRule.fillColor || '#38bdf8') + '" /></label>',
          '    <label class="ed-field">Borde/Línea<input type="color" data-ed="strokeColor" value="' + escHtml(selRule.strokeColor || '#ffffff') + '" /></label>',
          '    <label class="ed-field">Texto<input type="color" data-ed="labelColor" value="' + escHtml(selRule.labelColor || '#ffffff') + '" /></label>',
          '  </div>',
          '  <div class="ed-grid-2">',
          '    <label class="ed-field">Opacidad (<span data-ed-val="fillAlpha">' + Number(selRule.fillAlpha).toFixed(2) + '</span>)<input type="range" min="0" max="1" step="0.02" data-ed="fillAlpha" value="' + Number(selRule.fillAlpha) + '" /></label>',
          '    <label class="ed-field">Grosor línea (<span data-ed-val="lineWidth">' + Number(selRule.lineWidth).toFixed(1) + '</span>)<input type="range" min="0.5" max="10" step="0.2" data-ed="lineWidth" value="' + Number(selRule.lineWidth) + '" /></label>',
          '    <label class="ed-field">Radio punto (<span data-ed-val="pointRadius">' + Number(selRule.pointRadius) + '</span>px)<input type="range" min="2" max="16" step="1" data-ed="pointRadius" value="' + Number(selRule.pointRadius) + '" /></label>',
          '    <label class="ed-field">Tamaño letra (<span data-ed-val="labelSize">' + Number(selRule.labelSize) + '</span>px)<input type="range" min="8" max="22" step="1" data-ed="labelSize" value="' + Number(selRule.labelSize) + '" /></label>',
          '  </div>',
          '  <div class="ed-grid-2">',
          '    <label class="ed-field">Letras / Tokens<input type="text" data-ed="label" value="' + escHtml(selRule.label) + '" placeholder="Ej: M, {q},{r}" /></label>',
          '    <div class="ed-check-col">',
          '      <label class="toggle-chip"><input type="checkbox" data-ed="alwaysShowLabel" ' + (selRule.alwaysShowLabel ? 'checked' : '') + ' />Etiqueta siempre visible</label>',
          '      <label class="toggle-chip"><input type="checkbox" data-ed="dashed" ' + (selRule.dashed ? 'checked' : '') + ' />Línea punteada</label>',
          '    </div>',
          '  </div>',
          '  <p class="muted-note">Tokens: <code>{q}</code> <code>{r}</code> <code>{L0}..{L4}</code> <code>{hi}</code> <code>{k}</code> <code>{s}</code> <code>{id}</code>. Guardado automático en localStorage.</p>',
          '</div>'
        ].join('');

      rulesPanelEl.innerHTML = [
        '<div class="panel-actions-bar">',
        '  <button type="button" class="btn btn-sm btn-primary" data-action="add-rule">+ Nueva regla</button>',
        '  <button type="button" class="btn btn-sm" data-action="reset-biomes">Restaurar biomas</button>',
        '  <button type="button" class="btn btn-sm" data-action="export-json">Exportar JSON v3</button>',
        '</div>',
        '<div class="rules-list" data-role="rules-list"></div>',
        editorHtml,
        '<div class="json-box">',
        '  <label class="ed-field">Respaldo JSON v3 (Biomas + Capas + Grillas L0–L4)',
        '    <textarea rows="3" data-role="json-textarea" placeholder="Pega JSON aquí o pulsa Exportar JSON v3...">' + escHtml(state.jsonMessage) + '</textarea>',
        '  </label>',
        '  <button type="button" class="btn btn-sm" data-action="import-json">Aplicar JSON</button>',
        '</div>'
      ].join('');

      renderRulesListOnly();
      updateBiomeBadgeCounts();

      const editorRoot = rulesPanelEl.querySelector('[data-role="rule-editor"]');
      if (editorRoot && selRule) {
        editorRoot.addEventListener('input', function (ev) {
          const el = ev.target;
          const targetKey = el.getAttribute('data-ed-target');
          if (targetKey) {
            const liveRule = session.getBiomeRules().find(function (r) { return r.id === selRule.id; }) || selRule;
            const curTargets = getRuleTargetsSafe(liveRule).slice();
            if (el.checked) {
              if (curTargets.indexOf(targetKey) < 0) curTargets.push(targetKey);
            } else {
              if (curTargets.length <= 1) {
                el.checked = true;
                return;
              }
              const tIdx = curTargets.indexOf(targetKey);
              if (tIdx >= 0) curTargets.splice(tIdx, 1);
            }
            session.updateRule(selRule.id, { targets: curTargets });
            cachedBundle = session.getRenderBundle();
            renderRulesListOnly();
            updateBiomeBadgeCounts();
            persistState();
            viewport.requestRender();
            return;
          }
          const field = el.getAttribute('data-ed');
          if (!field) return;
          let val = el.type === 'checkbox' ? el.checked : el.value;
          if (field === 'fillAlpha' || field === 'lineWidth' || field === 'pointRadius' || field === 'labelSize' || field === 'outlineLevel') {
            val = Number(val);
            const spanVal = editorRoot.querySelector('[data-ed-val="' + field + '"]');
            if (spanVal) spanVal.textContent = field === 'fillAlpha' ? val.toFixed(2) : field === 'lineWidth' ? val.toFixed(1) : String(val);
          } else if (field === 'layer') {
            val = Math.max(1, Math.min(99, parseInt(val, 10) || 20));
          }
          const patch = {};
          patch[field] = val;
          session.updateRule(selRule.id, patch);
          cachedBundle = session.getRenderBundle();
          if (field === 'layer') {
            renderRulesListOnly();
          }
          updateBiomeBadgeCounts();
          if (field === 'name') {
            const titleEl = rulesPanelEl.querySelector('[data-rule-select="' + selRule.id + '"] .rule-title-txt');
            if (titleEl) titleEl.textContent = val;
          }
          if (field === 'fillColor' || field === 'strokeColor') {
            const sw = rulesPanelEl.querySelector('[data-rule-select="' + selRule.id + '"] .rule-swatch');
            if (sw) {
              if (field === 'fillColor') sw.style.background = val;
              else sw.style.borderColor = val;
            }
          }
          persistState();
          viewport.requestRender();
        });
      }
    }

    // -----------------------------------------------------------------------
    // Pestaña 2: Grillas L0-L4 (20 reglas pre-escritas con checkbox maestro por nivel)
    // -----------------------------------------------------------------------

    function syncGridPanelCountsAndCheckboxes() {
      const counts = cachedBundle.evalResult.matchCounts;
      const gRules = session.getMetatileGridRules();
      for (let lv = 0; lv <= 4; lv++) {
        const subset = gRules.filter(function (r) { return (r.outlineLevel | 0) === lv; });
        let enCnt = 0;
        let visCnt = 0;
        for (let i = 0; i < subset.length; i++) {
          if (subset[i].enabled) enCnt++;
          visCnt += counts[subset[i].id] || 0;
        }
        const mChk = gridsPanelEl.querySelector('[data-grid-level-toggle="' + lv + '"]');
        if (mChk) {
          mChk.checked = enCnt === subset.length && subset.length > 0;
          mChk.indeterminate = enCnt > 0 && enCnt < subset.length;
        }
        const lvPill = gridsPanelEl.querySelector('[data-grid-level-count="' + lv + '"]');
        if (lvPill) lvPill.textContent = enCnt + '/4 · ' + visCnt + ' vis';
      }
      for (let i = 0; i < gRules.length; i++) {
        const r = gRules[i];
        const pill = gridsPanelEl.querySelector('[data-grid-count="' + r.id + '"]');
        if (pill) pill.textContent = String(counts[r.id] || 0);
      }
    }

    function renderGridsPanel() {
      const gRules = session.getMetatileGridRules();
      const counts = cachedBundle.evalResult.matchCounts;
      const levelTitles = [
        'Nivel 0 · Metateselas Base (H₀, T₀, P₀, F₀)',
        'Nivel 1 · Contornos H₁, T₁, P₁, F₁',
        'Nivel 2 · Contornos H₂, T₂, P₂, F₂',
        'Nivel 3 · Contornos H₃, T₃, P₃, F₃',
        'Nivel 4 · Contornos H₄, T₄, P₄, F₄'
      ];

      const blocks = [];
      for (let lv = 0; lv <= 4; lv++) {
        const subset = gRules.filter(function (r) { return (r.outlineLevel | 0) === lv; });
        const enCnt = subset.filter(function (r) { return r.enabled; }).length;
        const visCnt = subset.reduce(function (acc, r) { return acc + (counts[r.id] || 0); }, 0);
        const avgWidth = subset.length > 0 ? subset[0].lineWidth : 2.0;

        const rowsHtml = subset.map(function (r) {
          return [
            '<div class="grid-kind-row" data-grid-row="' + escHtml(r.id) + '">',
            '  <label class="grid-kind-check">',
            '    <input type="checkbox" data-grid-rule-toggle="' + escHtml(r.id) + '" ' + (r.enabled ? 'checked' : '') + ' />',
            '    <strong>' + escHtml(r.outlineKind + lv) + '</strong>',
            '  </label>',
            '  <input type="color" class="grid-color-in" data-grid-id="' + escHtml(r.id) + '" data-grid-field="strokeColor" value="' + escHtml(r.strokeColor) + '" title="Color del contorno" />',
            '  <input type="number" class="grid-width-in" min="0.5" max="10" step="0.2" data-grid-id="' + escHtml(r.id) + '" data-grid-field="lineWidth" value="' + Number(r.lineWidth).toFixed(1) + '" title="Grosor en px" />',
            '  <label class="grid-dash-chk" title="Línea punteada"><input type="checkbox" data-grid-id="' + escHtml(r.id) + '" data-grid-field="dashed" ' + (r.dashed ? 'checked' : '') + ' />Pun.</label>',
            '  <input type="text" class="grid-label-in" data-grid-id="' + escHtml(r.id) + '" data-grid-field="label" value="' + escHtml(r.label) + '" placeholder="Letra" title="Etiqueta centrada" />',
            '  <span class="mini-pill" data-grid-count="' + escHtml(r.id) + '">' + (counts[r.id] || 0) + '</span>',
            '</div>'
          ].join('');
        }).join('');

        blocks.push([
          '<div class="grid-level-card">',
          '  <div class="grid-level-head">',
          '    <label class="grid-level-master">',
          '      <input type="checkbox" data-grid-level-toggle="' + lv + '" ' + (enCnt === subset.length ? 'checked' : '') + ' />',
          '      <span>' + escHtml(levelTitles[lv]) + '</span>',
          '    </label>',
          '    <span class="mini-pill" data-grid-level-count="' + lv + '">' + enCnt + '/4 · ' + visCnt + ' vis</span>',
          '  </div>',
          '  <div class="grid-level-slider-row">',
          '    <span>Grosor nivel:</span>',
          '    <input type="range" min="0.5" max="8" step="0.2" data-grid-level-width="' + lv + '" value="' + Number(avgWidth).toFixed(1) + '" />',
          '  </div>',
          rowsHtml,
          '</div>'
        ].join(''));
      }

      gridsPanelEl.innerHTML = [
        '<div class="panel-actions-bar">',
        '  <button type="button" class="btn btn-sm btn-primary" data-action="grids-all">Activar Todas</button>',
        '  <button type="button" class="btn btn-sm" data-action="grids-none">Desactivar Todas</button>',
        '  <button type="button" class="btn btn-sm" data-action="grids-reset">Restaurar Grillas</button>',
        '</div>',
        '<p class="muted-note">Activa todo un nivel con su checkbox maestro (como Nivel 1) o ajusta cada metatesela (H, T, P, F) por separado.</p>',
        blocks.join('')
      ].join('');

      syncGridPanelCountsAndCheckboxes();
    }

    gridsPanelEl.addEventListener('input', function (ev) {
      const el = ev.target;
      const lvWidth = el.getAttribute('data-grid-level-width');
      if (lvWidth != null) {
        const w = Number(el.value);
        session.setGridLevelLineWidth(Number(lvWidth), w);
        const lvInputs = gridsPanelEl.querySelectorAll('[data-grid-field="lineWidth"]');
        session.getMetatileGridRules().forEach(function (gr) {
          if ((gr.outlineLevel | 0) === Number(lvWidth)) {
            for (let i = 0; i < lvInputs.length; i++) {
              if (lvInputs[i].getAttribute('data-grid-id') === gr.id) {
                lvInputs[i].value = w.toFixed(1);
              }
            }
          }
        });
        cachedBundle = session.getRenderBundle();
        persistState();
        viewport.requestRender();
        return;
      }

      const gid = el.getAttribute('data-grid-id');
      const gfield = el.getAttribute('data-grid-field');
      if (!gid || !gfield) return;

      const patch = {};
      if (gfield === 'lineWidth') patch.lineWidth = Math.max(0.5, Number(el.value) || 1);
      else if (gfield === 'dashed') patch.dashed = Boolean(el.checked);
      else if (gfield === 'strokeColor') {
        patch.strokeColor = el.value;
        patch.fillColor = el.value;
        patch.labelColor = el.value;
      } else {
        patch[gfield] = el.value;
      }
      session.updateMetatileGridRule(gid, patch);
      cachedBundle = session.getRenderBundle();
      syncGridPanelCountsAndCheckboxes();
      persistState();
      viewport.requestRender();
    });

    gridsPanelEl.addEventListener('change', function (ev) {
      const el = ev.target;
      const lvTog = el.getAttribute('data-grid-level-toggle');
      if (lvTog != null) {
        const checked = Boolean(el.checked);
        session.setGridLevelEnabled(Number(lvTog), checked);
        cachedBundle = session.getRenderBundle();
        renderGridsPanel();
        persistState();
        viewport.requestRender();
        return;
      }

      const ruleTog = el.getAttribute('data-grid-rule-toggle');
      if (ruleTog) {
        session.updateMetatileGridRule(ruleTog, { enabled: Boolean(el.checked) });
        cachedBundle = session.getRenderBundle();
        syncGridPanelCountsAndCheckboxes();
        persistState();
        viewport.requestRender();
      }
    });

    // -----------------------------------------------------------------------
    // Pestañas 3 y 4: Gusanos e Inspector
    // -----------------------------------------------------------------------

    function renderWormsPanel() {
      const b = cachedBundle;
      const worms = session.getWorms();
      const aw = b.activeWorm;
      const listHtml = worms.map(function (w) {
        const isSel = aw && w.id === aw.id;
        return [
          '<button type="button" class="worm-item ' + (isSel ? 'active' : '') + '" data-worm-select="' + escHtml(w.id) + '">',
          '  <div class="worm-item-title">' + escHtml(w.title) + '</div>',
          '  <div class="worm-item-meta">' + escHtml(w.kindLabel) + ' · fijas: <strong>' + w.sameCount + '</strong> · corredor B: <strong>' + w.wormCountB + '</strong>' +
            (w.hasVariantC ? (' · C: <strong>' + w.wormCountC + '</strong>') : '') + '</div>',
          '</button>'
        ].join('');
      }).join('');

      wormsPanelEl.innerHTML = [
        '<div class="panel-actions-bar">',
        '  <button type="button" class="btn btn-sm" data-action="rescan-worms">Re-escanear locales</button>',
        '  <button type="button" class="btn btn-sm" data-action="center-worm">⌖ Ir al gusano</button>',
        '</div>',
        '<p class="muted-note">Los gusanos de Conway mantienen fijas las teselas laterales mientras intercambian el corredor central. Activa la regla #5 para pintarlos como cordillera/mar.</p>',
        '<div class="worms-switcher">',
        '  <div class="btn-group">',
        '    <button type="button" class="btn btn-sm ' + (b.wormVariant === 'A' ? 'btn-primary' : '') + '" data-worm-var="A">Variante A (0°)</button>',
        '    <button type="button" class="btn btn-sm ' + (b.wormVariant === 'B' ? 'btn-primary' : '') + '" data-worm-var="B">Variante B (' + (aw && !aw.hasVariantC ? '+180°' : '+120°') + ')</button>',
        (aw && aw.hasVariantC ? ('    <button type="button" class="btn btn-sm ' + (b.wormVariant === 'C' ? 'btn-primary' : '') + '" data-worm-var="C">Variante C (+240°)</button>') : ''),
        '  </div>',
        '  <div class="btn-group" style="margin-top:8px">',
        '    <label class="toggle-chip"><input type="checkbox" data-toggle="highlightWorm" ' + (state.highlightWorm ? 'checked' : '') + ' />Resaltar</label>',
        '    <label class="toggle-chip"><input type="checkbox" data-toggle="showWormGhosts" ' + (state.showWormGhosts ? 'checked' : '') + ' />Fantasma A/B</label>',
        '    <label class="toggle-chip"><input type="checkbox" data-toggle="showWormCenter" ' + (state.showWormCenter ? 'checked' : '') + ' />Centro rot.</label>',
        '  </div>',
        '</div>',
        '<div class="worms-list">' + (listHtml || '<p class="muted-note">Expande más teselas para detectar gusanos locales.</p>') + '</div>'
      ].join('');
    }

    function renderInspectorPanel() {
      const ins = state.inspected;
      const insHtml = !ins
        ? '<p class="muted-note">Haz clic sobre cualquier tesela o cometa del mapa para inspeccionar su jerarquía exacta y reglas aplicadas.</p>'
        : [
          '<div class="stat-box">',
          '  <h4>Tesela / Cometa inspeccionada</h4>',
          '  <div class="stat-row"><span>Hat ID / Quiralidad</span><strong>#' + ins.hat.id + ' · ' + (ins.hat.isReflected ? 'Antitesela (refl)' : 'Normal') + '</strong></div>',
          '  <div class="stat-row"><span>Tesela dentro de L0</span><strong>#' + ins.hat.hatIdx + ' de ' + escHtml((ins.hat.kinds && ins.hat.kinds[0]) || ins.hat.baseKind) + '₀</strong></div>',
          '  <div class="stat-row"><span>Jerarquía L0 → L4</span><strong>' + escHtml(ins.hat.kinds.join(' ⊂ ')) + '</strong></div>',
          '  <div class="stat-row"><span>Coord. axial (q, r)</span><strong>(' + ins.displayAxial.q + ', ' + ins.displayAxial.r + ')</strong></div>',
          '  <div class="stat-row"><span>Kite físico [ca, cb, s]</span><strong>[' + ins.worldKite.join(', ') + '] (k' + ins.kiteIdx + ')</strong></div>',
          '  <div class="stat-row"><span>En gusano activo</span><strong>' + (ins.inWorm ? 'Sí ✓' : 'No') + '</strong></div>',
          '</div>'
        ].join('');

      inspectorPanelEl.innerHTML = [
        insHtml,
        '<div class="stat-box">',
        '  <h4>Elección del hexágono (0, 0) sobre T₀</h4>',
        '  <p class="muted-note">La tesela inicial <code>T₀</code> está compuesta por 8 cometas repartidas en exactamente 3 hexágonos:</p>',
        '  <ul class="mini-list">',
        '    <li><strong>[0,0] Núcleo (4 cometas):</strong> k0, k1, k6 y k7 rodean el centro del hexágono en 4 de 6 sectores.</li>',
        '    <li><strong>[4,-2] Ala A (2 cometas):</strong> sectores k2 y k3 sobre la esquina noreste de T₀.</li>',
        '    <li><strong>[2,2] Ala B (2 cometas):</strong> sectores k4 y k5 sobre la esquina noroeste de T₀.</li>',
        '  </ul>',
        '</div>'
      ].join('');
    }

    function switchTab(tabName) {
      state.activeTab = tabName;
      const tabs = container.querySelectorAll('[data-tab]');
      for (let i = 0; i < tabs.length; i++) {
        tabs[i].classList.toggle('active', tabs[i].getAttribute('data-tab') === tabName);
      }
      rulesPanelEl.hidden = tabName !== 'rules';
      gridsPanelEl.hidden = tabName !== 'grids';
      wormsPanelEl.hidden = tabName !== 'worms';
      inspectorPanelEl.hidden = tabName !== 'inspector';

      if (tabName === 'worms' && session.isLocalWormsStale()) {
        session.rescanLocalWorms();
        cachedBundle = session.getRenderBundle();
        renderWormsPanel();
      }
      persistState();
    }

    function refreshBundle(fitCam) {
      cachedBundle = session.getRenderBundle();
      updateTopStatus();
      if (state.activeTab === 'rules') renderRulesPanel();
      else renderRulesListOnly();
      if (state.activeTab === 'grids') renderGridsPanel();
      else syncGridPanelCountsAndCheckboxes();
      renderWormsPanel();
      renderInspectorPanel();
      if (fitCam) viewport.fitWorldRect(cachedBundle.bounds, 0.88);
      else viewport.requestRender();
    }

    function expandFast(addCount) {
      cancelPendingJobs();
      const target = cachedBundle.hats.length + Math.max(1, addCount | 0);
      expandToTargetAsync(target);
    }

    function expandToTargetAsync(targetTotal) {
      cancelPendingJobs();
      const goal = Math.max(cachedBundle.hats.length, targetTotal | 0);
      if (goal <= cachedBundle.hats.length) return;

      if (goal - cachedBundle.hats.length <= 650) {
        session.expandToTarget(goal);
        refreshBundle(false);
        return;
      }

      state.expandingTarget = goal;
      expandProgressEl.hidden = false;
      expandProgressEl.textContent = 'Expandiendo: ' + cachedBundle.hats.length + ' / ' + goal;

      function stepChunk() {
        if (!state.expandingTarget) return;
        const added = session.expandStepChunk(600, goal);
        cachedBundle = session.getRenderBundle();
        expandProgressEl.textContent = 'Expandiendo: ' + cachedBundle.hats.length + ' / ' + goal;
        viewport.requestRender();
        if (added > 0 && cachedBundle.hats.length < goal) {
          expandJobTimer = setTimeout(stepChunk, 0);
        } else {
          state.expandingTarget = 0;
          expandJobTimer = 0;
          expandProgressEl.hidden = true;
          refreshBundle(false);
        }
      }
      stepChunk();
    }

    // Delegación de eventos globales
    container.addEventListener('click', function (evt) {
      const target = evt.target;
      const tabBtn = target.closest ? target.closest('[data-tab]') : null;
      if (tabBtn) {
        switchTab(tabBtn.getAttribute('data-tab'));
        return;
      }

      const expBtn = target.closest ? target.closest('[data-expand-delta]') : null;
      if (expBtn) {
        expandFast(Number(expBtn.getAttribute('data-expand-delta')) || 250);
        return;
      }

      const selRuleBtn = target.closest ? target.closest('[data-rule-select]') : null;
      if (selRuleBtn) {
        state.selectedRuleId = selRuleBtn.getAttribute('data-rule-select');
        renderRulesPanel();
        return;
      }

      const upBtn = target.closest ? target.closest('[data-rule-up]') : null;
      if (upBtn) {
        session.adjustRuleLayer(upBtn.getAttribute('data-rule-up'), +1);
        persistState();
        refreshBundle(false);
        return;
      }

      const downBtn = target.closest ? target.closest('[data-rule-down]') : null;
      if (downBtn) {
        session.adjustRuleLayer(downBtn.getAttribute('data-rule-down'), -1);
        persistState();
        refreshBundle(false);
        return;
      }

      const delBtn = target.closest ? target.closest('[data-rule-del]') : null;
      if (delBtn) {
        const rid = delBtn.getAttribute('data-rule-del');
        session.deleteRule(rid);
        if (state.selectedRuleId === rid) state.selectedRuleId = null;
        persistState();
        refreshBundle(false);
        return;
      }

      const wormSelBtn = target.closest ? target.closest('[data-worm-select]') : null;
      if (wormSelBtn) {
        session.selectWorm(wormSelBtn.getAttribute('data-worm-select'), cachedBundle.wormVariant);
        refreshBundle(false);
        return;
      }

      const wormVarBtn = target.closest ? target.closest('[data-worm-var]') : null;
      if (wormVarBtn) {
        const vKey = wormVarBtn.getAttribute('data-worm-var');
        session.selectWorm(cachedBundle.activeWorm ? cachedBundle.activeWorm.id : null, vKey);
        refreshBundle(false);
        return;
      }

      const actBtn = target.closest ? target.closest('[data-action]') : null;
      if (!actBtn) return;
      const act = actBtn.getAttribute('data-action');

      if (act === 'go-axial') {
        cancelPendingJobs();
        const q = Number(navQEl.value) || 0;
        const r = Number(navREl.value) || 0;
        const navRes = session.expandAroundAxial(q, r, 110);
        refreshBundle(false);
        viewport.fitWorldRect({
          minX: navRes.targetXY.x - 14,
          maxX: navRes.targetXY.x + 14,
          minY: navRes.targetXY.y - 12,
          maxY: navRes.targetXY.y + 12
        }, 0.88);
      } else if (act === 'center-t0') {
        viewport.fitWorldRect(cachedBundle.bounds, 0.88);
      } else if (act === 'toggle-chirality') {
        state.colorMode = state.colorMode === 'chirality' ? 'htpf' : 'chirality';
        persistState();
        updateTopStatus();
        viewport.requestRender();
      } else if (act === 'toggle-clickmode') {
        state.clickMode = state.clickMode === 'expand' ? 'inspect' : 'expand';
        persistState();
        updateTopStatus();
        viewport.requestRender();
      } else if (act === 'new-seed') {
        cancelPendingJobs();
        const nextSeed = (cachedBundle.seed + 137) % 10000;
        session.reset({ seed: nextSeed });
        persistState();
        refreshBundle(true);
      } else if (act === 'add-rule') {
        const created = session.addRule({
          name: 'Regla personalizada #' + (session.getBiomeRules().length + 1),
          target: 'hat',
          L0: 'any', L1: 'any', L2: 'any', L3: 'any', L4: 'any',
          chirality: 'any',
          fillColor: '#38bdf8',
          fillAlpha: 0.45,
          strokeColor: '#e0f2fe',
          lineWidth: 2.0,
          label: ''
        });
        state.selectedRuleId = created.id;
        persistState();
        refreshBundle(false);
      } else if (act === 'reset-biomes') {
        session.resetDefaultBiomeRules();
        state.selectedRuleId = session.getBiomeRules()[0] ? session.getBiomeRules()[0].id : null;
        persistState();
        refreshBundle(false);
      } else if (act === 'grids-all') {
        session.setAllGridsEnabled(true);
        persistState();
        refreshBundle(false);
      } else if (act === 'grids-none') {
        session.setAllGridsEnabled(false);
        persistState();
        refreshBundle(false);
      } else if (act === 'grids-reset') {
        session.resetDefaultMetatileGridRules();
        persistState();
        refreshBundle(false);
      } else if (act === 'export-json') {
        state.jsonMessage = session.exportRulesJson();
        const ta = rulesPanelEl.querySelector('[data-role="json-textarea"]');
        if (ta) ta.value = state.jsonMessage;
      } else if (act === 'import-json') {
        const ta = rulesPanelEl.querySelector('[data-role="json-textarea"]');
        if (ta && ta.value.trim()) {
          try {
            session.importRulesJson(ta.value);
            state.selectedRuleId = session.getBiomeRules()[0] ? session.getBiomeRules()[0].id : null;
            state.jsonMessage = ta.value;
            persistState();
            refreshBundle(false);
          } catch (err) {
            ta.value = 'Error JSON: ' + err.message;
          }
        }
      } else if (act === 'rescan-worms') {
        session.rescanLocalWorms();
        refreshBundle(false);
      } else if (act === 'center-worm') {
        if (cachedBundle.activeWorm) {
          const c = cachedBundle.activeWorm.centerXY;
          viewport.fitWorldRect({ minX: c.x - 14, maxX: c.x + 14, minY: c.y - 12, maxY: c.y + 12 }, 0.88);
        }
      }
    });

    container.addEventListener('change', function (evt) {
      const target = evt.target;
      const togKey = target.getAttribute ? target.getAttribute('data-toggle') : null;
      if (togKey) {
        state[togKey] = Boolean(target.checked);
        persistState();
        viewport.requestRender();
        return;
      }
      const ruleTogId = target.getAttribute ? target.getAttribute('data-rule-toggle') : null;
      if (ruleTogId) {
        session.updateRule(ruleTogId, { enabled: Boolean(target.checked) });
        cachedBundle = session.getRenderBundle();
        updateBiomeBadgeCounts();
        persistState();
        viewport.requestRender();
        return;
      }
      if (target === originSelectEl) {
        session.setOriginHex(originSelectEl.value);
        cachedBundle = session.getRenderBundle();
        if (state.inspected) state.inspected = session.inspectWorldPoint(state.inspected.hat.center);
        renderInspectorPanel();
        persistState();
        viewport.requestRender();
        return;
      }
      if (target === fastTargetSelectEl) {
        expandToTargetAsync(Number(fastTargetSelectEl.value) || 200);
      }
    });

    switchTab(state.activeTab);
    renderGridsPanel();
    refreshBundle(true);

    return {
      session: session,
      viewport: viewport,
      glRenderer: glRenderer,
      selectTab: switchTab,
      setWormVariant: function (vKey) {
        session.selectWorm(cachedBundle.activeWorm ? cachedBundle.activeWorm.id : null, vKey);
        refreshBundle(false);
      },
      setOriginHex: function (id) {
        session.setOriginHex(id);
        originSelectEl.value = id;
        persistState();
        refreshBundle(false);
      },
      setColorMode: function (mode) {
        state.colorMode = mode === 'chirality' ? 'chirality' : 'htpf';
        persistState();
        updateTopStatus();
        viewport.requestRender();
      },
      setClickMode: function (mode) {
        state.clickMode = mode === 'expand' ? 'expand' : 'inspect';
        persistState();
        updateTopStatus();
        viewport.requestRender();
      },
      setGridLevelEnabled: function (level, enabled) {
        session.setGridLevelEnabled(level, enabled);
        persistState();
        refreshBundle(false);
      },
      expandFast: expandFast,
      refresh: function () {
        refreshBundle(false);
      }
    };
  }

  const api = {
    mountMapStudioApp: mountMapStudioApp
  };

  ns.mapStudioView = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
