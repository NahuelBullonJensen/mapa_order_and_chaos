/**
 * @fileoverview Vistas gráficas interactivas para el Algoritmo 1 (Capítulos 1 y 4).
 */
(function (globalScope) {
  'use strict';

  const ns = (globalScope.TathamHat = globalScope.TathamHat || {});

  /**
   * Capítulo 1: Comparador interactivo de deriva en coma flotante vs red exacta y desperdicio exponencial.
   * @param {HTMLElement} container
   */
  function mountProblemComparator(container) {
    const algo1 = ns.algo1;
    const renderer = ns.renderer;
    const palette = ns.palette;

    container.innerHTML = [
      '<div class="lab-shell">',
      '  <div class="lab-toolbar">',
      '    <div class="btn-group">',
      '      <label class="range-label">Precisión flotante: <strong data-bits-val>11 bits</strong>',
      '        <input type="range" min="8" max="53" value="11" data-bits />',
      '      </label>',
      '      <label class="select-label">Nivel de inflación:',
      '        <select class="select-sm" data-level>',
      '          <option value="1">Nivel 1 (25 Hats)</option>',
      '          <option value="2" selected>Nivel 2 (169 Hats)</option>',
      '          <option value="3">Nivel 3 (1.156 Hats)</option>',
      '        </select>',
      '      </label>',
      '    </div>',
      '    <div class="btn-group">',
      '      <label class="toggle-chip"><input type="checkbox" data-exact-ghost checked /> Superponer red exacta Z[ω]</label>',
      '      <label class="toggle-chip"><input type="checkbox" data-show-hex /> Grilla Hex</label>',
      '      <button type="button" class="btn btn-sm" data-action="toggle-chirality" title="Diferenciar Teselas normales vs Antiteselas reflejadas">Teselas vs Antiteselas</button>',
      '      <button type="button" class="btn btn-sm" data-preset="10">Float16 / Baja (10 bits)</button>',
      '      <button type="button" class="btn btn-sm" data-preset="24">Float32 (24 bits)</button>',
      '      <button type="button" class="btn btn-sm" data-preset="53">Double / Exacto (53 bits)</button>',
      '      <button type="button" class="btn btn-sm" data-action="center-cam" title="Recentrar vista">⌖ Centrar</button>',
      '    </div>',
      '  </div>',
      '  <div class="lab-grid">',
      '    <div class="canvas-stage">',
      '      <canvas class="lab-canvas" aria-label="Simulador de deriva numérica y costo exponencial"></canvas>',
      '      <div class="canvas-hint">Compará los polígonos flotantes (relleno) contra el contorno cian exacto y el área real del viewport</div>',
      '    </div>',
      '    <aside class="lab-sidebar">',
      '      <h3>Diagnóstico del enfoque ingenuo</h3>',
      '      <div class="stat-box" data-metrics></div>',
      '      <div class="waste-meter">',
      '        <div class="waste-labels"><span>Dentro del viewport</span><span data-waste-label></span></div>',
      '        <div class="waste-bar"><div class="waste-used" data-waste-used></div></div>',
      '      </div>',
      '      <p class="muted small">Bajá la precisión para observar grietas y traslapes en las esquinas compartidas. Subí a Nivel 3 para ver cómo más del 85% del cálculo se descarta fuera de la ventana.</p>',
      '    </aside>',
      '  </div>',
      '</div>'
    ].join('');

    const canvas = container.querySelector('canvas');
    const bitsSlider = container.querySelector('[data-bits]');
    const bitsLabel = container.querySelector('[data-bits-val]');
    const levelSelect = container.querySelector('[data-level]');
    const ghostToggle = container.querySelector('[data-exact-ghost]');
    const hexToggle = container.querySelector('[data-show-hex]');
    const metricsBox = container.querySelector('[data-metrics]');
    const wasteLabel = container.querySelector('[data-waste-label]');
    const wasteUsed = container.querySelector('[data-waste-used]');
    const chiralityBtn = container.querySelector('[data-action="toggle-chirality"]');

    let demo = null;
    let showExactGhost = true;
    let showHex = false;
    let colorMode = 'htpf';

    const viewport = renderer.createViewport(canvas, {
      onRender: function () {
        viewport.clear();
        if (!demo) return;
        const b = viewport.getWorldBounds();
        if (showHex) viewport.drawHexGrid(b);

        for (let i = 0; i < demo.hats.length; i++) {
          const h = demo.hats[i];
          const alpha = h.insideViewport ? 0.94 : 0.24;
          viewport.drawHat(h.floatPoly, {
            kind: h.kind,
            isReflected: h.isReflected,
            colorMode: colorMode,
            alpha: alpha,
            lineWidth: h.insideViewport ? 1.4 : 0.8
          });
          if (showExactGhost && h.insideViewport) {
            viewport.drawPolygon(h.exactPoly, {
              stroke: 'rgba(56, 189, 248, 0.52)',
              lineWidth: 1.0,
              dashed: [3, 3]
            });
          }
        }

        // Resaltar grietas entre vértice exacto y vértice flotante
        for (let ci = 0; ci < demo.crackMarkers.length; ci++) {
          const cm = demo.crackMarkers[ci];
          viewport.drawSegment(cm.from, cm.to, {
            stroke: palette.GRIDS.driftCrack,
            lineWidth: 2.2
          });
        }

        viewport.drawViewportBox(demo.viewportRect, 'Viewport objetivo');
      }
    });

    function recompute(fitCam) {
      const prevCenter = demo ? demo.rootCenter : null;
      const bits = parseInt(bitsSlider.value, 10) || 11;
      const level = parseInt(levelSelect.value, 10) || 2;
      bitsLabel.textContent = bits + ' bits';
      demo = algo1.createFloatDriftDemo({
        level: level,
        mantissaBits: bits,
        viewportRadius: 8.5
      });

      const m = demo.metrics;
      metricsBox.innerHTML = [
        '<div><strong>Deriva máx. de vértice:</strong> <code class="' + (m.maxDrift > 0.05 ? 'text-danger' : 'text-ok') + '">' + m.maxDrift.toFixed(4) + ' u</code></div>',
        '<div><strong>Deriva promedio:</strong> <code>' + m.avgDrift.toFixed(4) + ' u</code></div>',
        '<div><strong>Teselas generadas:</strong> <code>' + m.totalGenerated + '</code></div>',
        '<div><strong>Útiles en viewport:</strong> <code>' + m.insideViewport + '</code></div>',
        '<div><strong>Descartadas fuera:</strong> <code class="text-danger">' + m.wastedCount + ' (' + m.wastedPercent.toFixed(1) + '%)</code></div>'
      ].join('');

      const keptPct = m.totalGenerated > 0 ? (m.insideViewport / m.totalGenerated) * 100 : 0;
      wasteLabel.textContent = keptPct.toFixed(1) + '% útil / ' + m.wastedPercent.toFixed(1) + '% desperdicio';
      wasteUsed.style.width = Math.max(2, Math.min(100, keptPct)).toFixed(1) + '%';

      if (fitCam) {
        viewport.fitWorldRect(demo.rootBounds, 0.88);
      } else {
        if (prevCenter) {
          viewport.camera.x += demo.rootCenter.x - prevCenter.x;
          viewport.camera.y += demo.rootCenter.y - prevCenter.y;
        }
        viewport.requestRender();
      }
    }

    bitsSlider.addEventListener('input', function () { recompute(false); });
    levelSelect.addEventListener('change', function () { recompute(false); });
    ghostToggle.addEventListener('change', function () {
      showExactGhost = ghostToggle.checked;
      viewport.requestRender();
    });
    hexToggle.addEventListener('change', function () {
      showHex = hexToggle.checked;
      viewport.requestRender();
    });
    container.addEventListener('click', function (evt) {
      const presetBtn = evt.target.closest('[data-preset]');
      if (presetBtn) {
        bitsSlider.value = presetBtn.getAttribute('data-preset');
        recompute(false);
        return;
      }
      const actBtn = evt.target.closest('[data-action]');
      if (!actBtn) return;
      const action = actBtn.getAttribute('data-action');
      if (action === 'toggle-chirality') {
        colorMode = colorMode === 'chirality' ? 'htpf' : 'chirality';
        if (chiralityBtn) chiralityBtn.classList.toggle('active', colorMode === 'chirality');
        viewport.requestRender();
      } else if (action === 'center-cam' && demo) {
        viewport.fitWorldRect(demo.rootBounds, 0.88);
      }
    });

    recompute(true);
    return { viewport, recompute };
  }

  /**
   * Capítulo 4: Simulador paso a paso del Algoritmo 1 (poda recursiva + árbol SVG en vivo).
   * @param {HTMLElement} container
   */
  function mountAlgorithm1Simulator(container) {
    const algo1 = ns.algo1;
    const renderer = ns.renderer;
    const palette = ns.palette;

    container.innerHTML = [
      '<div class="lab-shell">',
      '  <div class="lab-toolbar">',
      '    <div class="btn-group">',
      '      <button type="button" class="btn btn-primary" data-action="step">Paso</button>',
      '      <button type="button" class="btn" data-action="auto">Auto ▶</button>',
      '      <button type="button" class="btn" data-action="finish">Completar</button>',
      '      <button type="button" class="btn" data-action="reset">Reiniciar</button>',
      '      <button type="button" class="btn" data-action="new-seed">Nueva semilla</button>',
      '    </div>',
      '    <div class="btn-group">',
      '      <label class="select-label">Raíz:',
      '        <select class="select-sm" data-root-level>',
      '          <option value="2" selected>Nivel 2</option>',
      '          <option value="3">Nivel 3</option>',
      '        </select>',
      '      </label>',
      '      <label class="toggle-chip"><input type="checkbox" data-border-mode /> Ventana en borde</label>',
      '      <label class="toggle-chip"><input type="checkbox" data-layer="hex" /> Grilla Hex</label>',
      '      <label class="toggle-chip"><input type="checkbox" data-layer="kites" /> Grilla Cometas</label>',
      '      <button type="button" class="btn btn-sm" data-action="toggle-chirality" title="Diferenciar Teselas normales vs Antiteselas reflejadas">Teselas vs Antiteselas</button>',
      '      <button type="button" class="btn btn-sm" data-action="center-cam" title="Recentrar vista">⌖ Centrar</button>',
      '    </div>',
      '  </div>',
      '  <div class="algo1-split">',
      '    <div class="canvas-stage">',
      '      <canvas class="lab-canvas" aria-label="Simulador espacial del Algoritmo 1"></canvas>',
      '      <div class="canvas-hint" data-hint></div>',
      '    </div>',
      '    <div class="tree-stage">',
      '      <div class="tree-header">',
      '        <strong>Árbol de recursión en vivo</strong>',
      '        <span class="seed-pill" data-seed-pill></span>',
      '      </div>',
      '      <div class="tree-svg-wrap" data-tree-wrap></div>',
      '      <div class="stat-box" data-stats></div>',
      '    </div>',
      '  </div>',
      '</div>'
    ].join('');

    const canvas = container.querySelector('canvas');
    const hintEl = container.querySelector('[data-hint]');
    const seedPill = container.querySelector('[data-seed-pill]');
    const treeWrap = container.querySelector('[data-tree-wrap]');
    const statsBox = container.querySelector('[data-stats]');
    const autoBtn = container.querySelector('[data-action="auto"]');
    const levelSelect = container.querySelector('[data-root-level]');
    const borderToggle = container.querySelector('[data-border-mode]');
    const chiralityBtn = container.querySelector('[data-action="toggle-chirality"]');

    let seed = 202604;
    let session = null;
    let autoTimer = null;
    let showHex = false;
    let showKites = false;
    let colorMode = 'htpf';

    const viewport = renderer.createViewport(canvas, {
      onRender: function () {
        viewport.clear();
        if (!session) return;
        const b = viewport.getWorldBounds();
        if (showHex) viewport.drawHexGrid(b);
        if (showKites) viewport.drawKiteGrid(b);

        const activeId = session.getLastActiveId();
        const metas = [];
        const leaves = [];

        session.nodes.forEach(function (n) {
          if (n.isLeafHat) leaves.push(n);
          else metas.push(n);
        });

        // Ordenar metateselas de mayor nivel a menor para dibujar fondos y bordes claros
        metas.sort(function (a, b2) { return b2.level - a.level; });

        for (let i = 0; i < metas.length; i++) {
          const m = metas[i];
          const isActive = m.id === activeId;
          if (m.state === 'pruned') {
            viewport.drawMetatileOutline(m.shapeXY, null, m.level, {
              fill: palette.GRIDS.prunedFill,
              stroke: palette.GRIDS.prunedStroke,
              dashed: [5, 4],
              lineWidth: isActive ? 2.8 : 1.4,
              alpha: 0.75
            });
            if (isActive) {
              viewport.drawPruningCircle(m.center.x, m.center.y, m.boundRadius, 'pruned');
            }
          } else if (m.state === 'expanded') {
            viewport.drawMetatileOutline(m.shapeXY, null, m.level, {
              halo: true,
              stroke: isActive ? palette.GRIDS.activeStroke : undefined,
              lineWidth: isActive ? 3.2 : undefined
            });
            if (isActive) {
              viewport.drawPruningCircle(m.center.x, m.center.y, m.boundRadius, 'active');
            }
          } else {
            viewport.drawMetatileOutline(m.shapeXY, null, m.level, {
              dashed: [2, 3],
              alpha: 0.42
            });
          }
        }

        // Dibujar hojas The Hat procesadas
        for (let i = 0; i < leaves.length; i++) {
          const lf = leaves[i];
          if (lf.state === 'leaf') {
            viewport.drawHat(lf.poly, {
              kind: lf.kind,
              isReflected: lf.isReflected,
              colorMode: colorMode,
              stroke: lf.id === activeId ? '#ffffff' : undefined,
              lineWidth: lf.id === activeId ? 2.4 : 1.15
            });
          } else if (lf.state === 'pruned') {
            viewport.drawPolygon(lf.poly, {
              fill: 'rgba(248, 113, 113, 0.08)',
              stroke: 'rgba(248, 113, 113, 0.45)',
              dashed: [3, 3],
              lineWidth: 0.9
            });
          }
        }

        viewport.drawViewportBox(session.viewportRect, 'Viewport objetivo');
      }
    });

    function renderTreeSVG() {
      if (!session) return;
      const rootId = session.getRootId();
      const activeId = session.getLastActiveId();
      const rows = [];

      // Recorrido compacto en profundidad para construir árbol legible (ocultando hojas masivas si ya hay >140)
      function collectRows(nodeId, depth) {
        const node = session.nodes.get(nodeId);
        if (!node) return;
        rows.push({ node: node, depth: depth });
        if (rows.length >= 220) return;
        for (let i = 0; i < node.childrenIds.length; i++) {
          collectRows(node.childrenIds[i], depth + 1);
          if (rows.length >= 220) break;
        }
      }
      collectRows(rootId, 0);

      const rowH = 22;
      const width = 340;
      const height = Math.max(180, rows.length * rowH + 18);
      const yById = new Map();
      rows.forEach(function (r, idx) {
        yById.set(r.node.id, 14 + idx * rowH);
      });

      const lines = [];
      const nodesSvg = [];

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const n = r.node;
        const x = 18 + r.depth * 22;
        const y = yById.get(n.id);

        if (n.parentId && yById.has(n.parentId)) {
          const px = 18 + (r.depth - 1) * 22;
          const py = yById.get(n.parentId);
          lines.push('<path d="M ' + px + ' ' + py + ' L ' + px + ' ' + y + ' L ' + x + ' ' + y + '" fill="none" stroke="rgba(148,163,184,0.28)" stroke-width="1.2"/>');
        }

        const isActive = n.id === activeId;
        let fill = '#475569';
        let badge = '';
        if (n.state === 'expanded') fill = '#22c55e';
        else if (n.state === 'pruned') { fill = '#ef4444'; badge = 'PODADO (−' + n.leafCount + ')'; }
        else if (n.state === 'leaf') { fill = '#38bdf8'; badge = 'HOJA'; }
        else badge = 'pendiente';

        if (isActive) fill = '#fbbf24';

        const label = n.isLeafHat
          ? 'Hat [' + n.childIdx + ']'
          : n.kind + ' (Niv.' + n.level + ')';

        nodesSvg.push(
          '<g transform="translate(' + x + ',' + y + ')">' +
          '<circle r="' + (isActive ? 5.5 : 4) + '" fill="' + fill + '" stroke="#0b0d12" stroke-width="1.4"/>' +
          '<text x="10" y="3.5" fill="' + (n.state === 'pruned' ? '#fca5a5' : '#e2e8f0') + '" font-size="11" font-family="ui-monospace, monospace">' + label + '</text>' +
          (badge ? '<text x="' + (width - x - 8) + '" y="3.5" text-anchor="end" fill="' + fill + '" font-size="9.5" font-weight="700" font-family="system-ui, sans-serif">' + badge + '</text>' : '') +
          '</g>'
        );
      }

      treeWrap.innerHTML = '<svg width="100%" height="' + height + '" viewBox="0 0 ' + width + ' ' + height + '">' +
        lines.join('') + nodesSvg.join('') + '</svg>';

      // Desplazar automáticamente hacia el nodo activo
      if (activeId && yById.has(activeId)) {
        const ay = yById.get(activeId);
        if (ay > treeWrap.clientHeight * 0.7) {
          treeWrap.scrollTop = Math.max(0, ay - treeWrap.clientHeight * 0.55);
        }
      }
    }

    function refreshUI() {
      const s = session.getStats();
      const savedPct = s.totalLeavesInRoot > 0 ? (s.prunedLeavesSaved / s.totalLeavesInRoot) * 100 : 0;
      seedPill.textContent = 'Semilla ' + session.seed + ' · Raíz ' + session.rootKind + ' (Niv.' + session.rootLevel + ')';

      statsBox.innerHTML = [
        '<div><strong>Pasos ejecutados:</strong> <code>' + s.steps + '</code>' + (session.isFinished() ? ' <span class="badge-ok">Completo</span>' : '') + '</div>',
        '<div><strong>Metateselas expandidas:</strong> <code>' + s.expandedMetatiles + '</code></div>',
        '<div><strong>Ramas podadas:</strong> <code class="text-danger">' + s.prunedBranches + '</code></div>',
        '<div><strong>Hojas ahorradas por poda:</strong> <code class="text-ok">' + s.prunedLeavesSaved + ' / ' + s.totalLeavesInRoot + ' (' + savedPct.toFixed(1) + '%)</code></div>',
        '<div><strong>Teselas The Hat dibujadas:</strong> <code>' + s.drawnHats + '</code></div>'
      ].join('');

      hintEl.textContent = session.isFinished()
        ? 'Simulación completa • Todas las hojas del viewport fueron dibujadas'
        : 'Presioná Paso o Auto para descender por el árbol con poda espacial';

      renderTreeSVG();
      viewport.requestRender();
    }

    function stopAuto() {
      if (autoTimer) {
        globalScope.clearInterval(autoTimer);
        autoTimer = null;
      }
      autoBtn.textContent = 'Auto ▶';
      autoBtn.classList.remove('active');
    }

    function fitSessionCamera() {
      if (!session) return;
      const r = session.rootDef;
      viewport.fitWorldRect({
        minX: r.center.x - r.boundRadius,
        maxX: r.center.x + r.boundRadius,
        minY: r.center.y - r.boundRadius,
        maxY: r.center.y + r.boundRadius
      }, 0.88);
    }

    function initSession(fitCam) {
      stopAuto();
      const lv = parseInt(levelSelect.value, 10) || 2;
      session = algo1.createRecursiveSession({
        seed: seed,
        rootLevel: lv,
        borderMode: borderToggle.checked
      });
      // Avanzar el primer paso automáticamente para mostrar la raíz activa
      session.step();
      if (fitCam) fitSessionCamera();
      refreshUI();
    }

    container.addEventListener('click', function (evt) {
      const btn = evt.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.getAttribute('data-action');
      if (action === 'step') {
        stopAuto();
        session.step();
        refreshUI();
      } else if (action === 'auto') {
        if (autoTimer) {
          stopAuto();
        } else {
          if (session.isFinished()) {
            session.reset();
            session.step();
          }
          autoBtn.textContent = 'Pausar ⏸';
          autoBtn.classList.add('active');
          autoTimer = globalScope.setInterval(function () {
            if (session.isFinished()) {
              stopAuto();
              refreshUI();
              return;
            }
            const batch = session.rootLevel >= 3 ? 6 : 1;
            session.stepMany(batch);
            refreshUI();
          }, 95);
        }
      } else if (action === 'finish') {
        stopAuto();
        session.runToEnd();
        refreshUI();
      } else if (action === 'reset') {
        stopAuto();
        session.reset();
        session.step();
        refreshUI();
      } else if (action === 'new-seed') {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        initSession(false);
      } else if (action === 'toggle-chirality') {
        colorMode = colorMode === 'chirality' ? 'htpf' : 'chirality';
        if (chiralityBtn) chiralityBtn.classList.toggle('active', colorMode === 'chirality');
        viewport.requestRender();
      } else if (action === 'center-cam') {
        fitSessionCamera();
      }
    });

    container.addEventListener('change', function (evt) {
      if (evt.target === levelSelect || evt.target === borderToggle) {
        initSession(false);
        return;
      }
      const layer = evt.target.getAttribute('data-layer');
      if (layer === 'hex') showHex = evt.target.checked;
      if (layer === 'kites') showKites = evt.target.checked;
      viewport.requestRender();
    });

    initSession(true);
    return {
      viewport,
      getSession: function () { return session; }
    };
  }

  const api = {
    mountProblemComparator,
    mountAlgorithm1Simulator
  };
  ns.algo1View = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
