/**
 * @fileoverview Vista interactiva del Capítulo 15:
 *  - Asistente práctico "¿Qué algoritmo necesito?" (7 casos de uso reales)
 *  - Arena paralela 2x2 con 4 viewports Canvas HiDPI independientes paso a paso
 *  - Curva SVG en vivo (Hats creados vs pasos) y Benchmark Real (16 / 32 / 60 Hats)
 */
(function (globalScope) {
  'use strict';

  const ns = (globalScope.TathamHat = globalScope.TathamHat || {});
  const palette = ns.palette;
  const renderer = ns.renderer;
  const comparador = ns.comparador;

  const FOUR_COLOR_HEX = ['#94a3b8', '#facc15', '#f97316', '#2563eb'];

  const LANES_META = [
    {
      id: 'algo1',
      title: '1. Algoritmo 1 · Poda Recursiva Top-Down',
      subtitle: 'HTPF disjunto · Árbol DFS desde raíz aleatoria',
      color: '#38bdf8',
      hint: 'Rueda: zoom · Arrastrar: pan · Caja cian = ventana meta'
    },
    {
      id: 'algo2',
      title: '2. Algoritmo 2 · Caminante Combinatorio',
      subtitle: 'Bottom-Up · Aristas verdes = clic para guiar',
      color: '#34d399',
      hint: 'Clic en segmento verde: cruzar esa arista manualmente'
    },
    {
      id: 'algo3',
      title: '3. Algoritmo 3 · Transductor FST + 4-Colores',
      subtitle: 'Muro F0⊂F1⊂F2 + pasos O(L) sobre FST P2',
      color: '#ec4899',
      hint: 'Rosa fuerte = 14 aristas del muro anclado F0 · 0 conflictos'
    },
    {
      id: 'algo4',
      title: '4. Algoritmo 4 · Aristas Directas H7/H8',
      subtitle: 'Verde→3 · Amarilla→5 · Reflejado=Anti-Hat (−1×)',
      color: '#a855f7',
      hint: 'Verde = corta (1), Amarilla = larga (√3), Rojo = área −1×'
    }
  ];

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function findProfile(id) {
    const list = comparador.ALGORITHM_PROFILES;
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return list[0];
  }

  function findRecipe(id) {
    const list = comparador.USE_CASE_RECIPES;
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return list[0];
  }

  function buildCurveSvg(history, targetHats) {
    const w = 520;
    const h = 215;
    const padL = 42;
    const padR = 16;
    const padT = 16;
    const padB = 30;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const maxTick = Math.max(1, history.length > 0 ? history[history.length - 1].tick : 1);
    let maxY = Math.max(10, targetHats || 32);
    for (let i = 0; i < history.length; i++) {
      const pt = history[i];
      maxY = Math.max(maxY, pt.algo1, pt.algo2, pt.algo3, pt.algo4);
    }

    function sx(tickVal) {
      return padL + (tickVal / maxTick) * plotW;
    }
    function sy(hatVal) {
      const clamped = Math.max(-4, hatVal);
      return padT + plotH - ((clamped / maxY) * plotH);
    }

    const lines = [
      '<svg class="arena-curve-svg" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="Curva comparativa Teselas vs Pasos">',
      '<rect x="' + padL + '" y="' + padT + '" width="' + plotW + '" height="' + plotH + '" fill="rgba(11,13,18,0.85)" stroke="rgba(148,163,184,0.22)" stroke-width="1"/>'
    ];

    // Línea horizontal de meta targetHats
    const targetY = sy(targetHats);
    lines.push('<line x1="' + padL + '" y1="' + targetY.toFixed(1) + '" x2="' + (padL + plotW) + '" y2="' + targetY.toFixed(1) + '" stroke="rgba(250,204,21,0.45)" stroke-width="1.1" stroke-dasharray="5 4"/>');
    lines.push('<text x="' + (padL + 6) + '" y="' + Math.max(padT + 10, targetY - 4).toFixed(1) + '" fill="#fde68a" font-size="9.5" font-family="ui-monospace, monospace">Meta: ' + targetHats + ' Hats</text>');

    // Eje vertical simple
    lines.push('<text x="' + (padL - 6) + '" y="' + (padT + 8) + '" text-anchor="end" fill="#94a3b8" font-size="9.5" font-family="ui-monospace, monospace">' + maxY + '</text>');
    lines.push('<text x="' + (padL - 6) + '" y="' + (padT + plotH) + '" text-anchor="end" fill="#94a3b8" font-size="9.5" font-family="ui-monospace, monospace">0</text>');
    lines.push('<text x="' + (padL + plotW * 0.5) + '" y="' + (h - 7) + '" text-anchor="middle" fill="#94a3b8" font-size="10" font-family="ui-monospace, monospace">Ticks globales de ejecución (0..' + maxTick + ')</text>');

    const seriesMeta = [
      { key: 'algo1', color: '#38bdf8', name: 'Alg. 1 (Poda)' },
      { key: 'algo2', color: '#34d399', name: 'Alg. 2 (Caminante)' },
      { key: 'algo3', color: '#ec4899', name: 'Alg. 3 (FST+4Col)' },
      { key: 'algo4', color: '#a855f7', name: 'Alg. 4 (H7/H8)' }
    ];

    seriesMeta.forEach(function (ser) {
      if (history.length === 0) return;
      const ptsStr = history.map(function (pt) {
        return sx(pt.tick).toFixed(1) + ',' + sy(pt[ser.key]).toFixed(1);
      }).join(' ');
      lines.push('<polyline points="' + ptsStr + '" fill="none" stroke="' + ser.color + '" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round"/>');
      const last = history[history.length - 1];
      lines.push('<circle cx="' + sx(last.tick).toFixed(1) + '" cy="' + sy(last[ser.key]).toFixed(1) + '" r="3.4" fill="' + ser.color + '"/>');
    });

    lines.push('</svg>');
    return lines.join('');
  }

  /**
   * Monta el Capítulo 15 interactivo sobre `container`.
   * @param {HTMLElement} container
   */
  function mountParallelComparatorLab(container) {
    if (!container) return null;

    let seed = 42;
    let targetHats = 32;
    let colorMode = 'htpf';
    let autoSpeedMs = 200;
    let autoTimer = 0;
    let activeRecipeId = comparador.USE_CASE_RECIPES[1].id;
    let highlightedLane = null;
    let benchData = null;

    const arena = comparador.createParallelArena({ seed: seed, targetHats: targetHats });

    container.innerHTML = [
      '<div class="lab-shell comparador-shell">',
      '  <div class="usecase-assistant" data-role="usecase-assistant">',
      '    <div class="usecase-header">',
      '      <div>',
      '        <strong class="usecase-title">Asistente práctico: ¿Qué algoritmo necesito para mi problema?</strong>',
      '        <p class="muted-note">Elige un objetivo real para ver qué algoritmo usar, con qué sistema de metateselas y qué enfoques evitar.</p>',
      '      </div>',
      '    </div>',
      '    <div class="usecase-grid" data-role="usecase-buttons"></div>',
      '    <div class="usecase-card" data-role="usecase-card"></div>',
      '  </div>',
      '',
      '  <div class="lab-toolbar">',
      '    <div class="btn-group">',
      '      <button type="button" class="btn btn-primary" data-action="toggle-auto">▶ Auto</button>',
      '      <button type="button" class="btn" data-action="step-1">+1 Paso (todos)</button>',
      '      <button type="button" class="btn" data-action="step-5">+5 Pasos (todos)</button>',
      '      <button type="button" class="btn" data-action="run-all">⚡ Completar</button>',
      '      <button type="button" class="btn" data-action="reset">↺ Reiniciar</button>',
      '      <button type="button" class="btn" data-action="new-seed">🎲 Semilla <span data-role="seed-label">#42</span></button>',
      '    </div>',
      '    <div class="btn-group">',
      '      <label class="select-label">Meta',
      '        <select class="select-sm" data-role="target-select">',
      '          <option value="16">16 Hats</option>',
      '          <option value="32" selected>32 Hats</option>',
      '          <option value="60">60 Hats</option>',
      '        </select>',
      '      </label>',
      '      <label class="select-label">Velocidad',
      '        <select class="select-sm" data-role="speed-select">',
      '          <option value="550">Lento (550 ms)</option>',
      '          <option value="200" selected>Normal (200 ms)</option>',
      '          <option value="60">Rápido (60 ms)</option>',
      '        </select>',
      '      </label>',
      '      <button type="button" class="btn" data-action="toggle-chirality">Teselas vs Antiteselas</button>',
      '      <button type="button" class="btn" data-action="fit-all">⌖ Centrar todos</button>',
      '    </div>',
      '  </div>',
      '',
      '  <div class="arena-grid" data-role="arena-grid">',
      LANES_META.map(function (m) {
        return [
          '    <article class="arena-lane-card" data-lane-card="' + m.id + '">',
          '      <header class="arena-lane-head">',
          '        <div>',
          '          <div class="arena-lane-title" style="color:' + m.color + '">' + escHtml(m.title) + '</div>',
          '          <div class="arena-lane-sub">' + escHtml(m.subtitle) + '</div>',
          '        </div>',
          '        <div class="btn-group">',
          '          <span class="mini-pill" data-lane-status="' + m.id + '">Activo</span>',
          '          <button type="button" class="btn btn-sm" data-lane-step="' + m.id + '" title="Avanzar solo este algoritmo">+1</button>',
          '          <button type="button" class="btn btn-sm" data-lane-fit="' + m.id + '" title="Centrar este lienzo">⌖</button>',
          '        </div>',
          '      </header>',
          '      <div class="arena-canvas-wrap">',
          '        <canvas class="arena-canvas" data-lane-canvas="' + m.id + '"></canvas>',
          '        <div class="canvas-hint">' + escHtml(m.hint) + '</div>',
          '      </div>',
          '      <div class="arena-lane-stats" data-lane-stats="' + m.id + '"></div>',
          '      <div class="arena-last-op" data-lane-op="' + m.id + '"></div>',
          '    </article>'
        ].join('');
      }).join(''),
      '  </div>',
      '',
      '  <div class="arena-analytics-grid">',
      '    <div class="analytics-card">',
      '      <div class="analytics-head">',
      '        <h4>Curva en vivo: Teselas creadas vs Ticks globales</h4>',
      '        <div class="analytics-legend">',
      '          <span><i style="background:#38bdf8"></i>Alg. 1</span>',
      '          <span><i style="background:#34d399"></i>Alg. 2</span>',
      '          <span><i style="background:#ec4899"></i>Alg. 3</span>',
      '          <span><i style="background:#a855f7"></i>Alg. 4</span>',
      '        </div>',
      '      </div>',
      '      <div data-role="curve-box"></div>',
      '    </div>',
      '    <div class="analytics-card">',
      '      <div class="analytics-head">',
      '        <h4>Benchmark real comparativo (16 / 32 / 60 Hats)</h4>',
      '        <button type="button" class="btn btn-sm btn-primary" data-action="run-bench">⏱ Ejecutar Benchmark Real</button>',
      '      </div>',
      '      <div class="bench-table-wrap" data-role="bench-box"></div>',
      '    </div>',
      '  </div>',
      '</div>'
    ].join('\n');

    const usecaseButtonsEl = container.querySelector('[data-role="usecase-buttons"]');
    const usecaseCardEl = container.querySelector('[data-role="usecase-card"]');
    const seedLabelEl = container.querySelector('[data-role="seed-label"]');
    const autoBtn = container.querySelector('[data-action="toggle-auto"]');
    const chiralityBtn = container.querySelector('[data-action="toggle-chirality"]');
    const targetSelect = container.querySelector('[data-role="target-select"]');
    const speedSelect = container.querySelector('[data-role="speed-select"]');
    const curveBox = container.querySelector('[data-role="curve-box"]');
    const benchBox = container.querySelector('[data-role="bench-box"]');

    const laneCards = {};
    const laneStatusEls = {};
    const laneStatsEls = {};
    const laneOpEls = {};
    LANES_META.forEach(function (m) {
      laneCards[m.id] = container.querySelector('[data-lane-card="' + m.id + '"]');
      laneStatusEls[m.id] = container.querySelector('[data-lane-status="' + m.id + '"]');
      laneStatsEls[m.id] = container.querySelector('[data-lane-stats="' + m.id + '"]');
      laneOpEls[m.id] = container.querySelector('[data-lane-op="' + m.id + '"]');
    });

    function drawDirectedH7Edges(vp, verts, edges, limit) {
      const lim = Math.min(edges.length, limit);
      for (let i = 0; i < lim; i++) {
        const a = verts[i];
        const b = verts[i + 1];
        const e = edges[i];
        vp.drawSegment(a, b, {
          stroke: e.type === 'G' ? '#34d399' : '#fbbf24',
          lineWidth: 2.0
        });
      }
    }

    function renderLaneCanvas(laneId, vp) {
      const snap = arena.getSnapshot();
      const lane = snap.lanes[laneId];
      vp.clear();
      if (!lane) return;
      const bounds = vp.getWorldBounds();
      const st = lane.state;

      if (laneId === 'algo1') {
        vp.drawKiteGrid(bounds);
        st.nodes.forEach(function (node) {
          if (node.isLeafHat) return;
          if (node.state === 'pruned') {
            vp.drawPolygon(node.shapeXY, {
              fill: 'rgba(248, 113, 113, 0.11)',
              stroke: 'rgba(248, 113, 113, 0.58)',
              lineWidth: 1.15,
              dashed: [4, 3]
            });
          } else if (node.state === 'expanded') {
            vp.drawMetatileOutline(node.shapeXY, null, node.level, { alpha: 0.65 });
          }
        });
        for (let i = 0; i < st.drawnHats.length; i++) {
          const h = st.drawnHats[i];
          vp.drawHat(h.poly, {
            kind: h.kind,
            isReflected: h.isReflected,
            colorMode: colorMode,
            stroke: h.id === st.activeId ? '#fbbf24' : null,
            lineWidth: h.id === st.activeId ? 2.2 : undefined
          });
        }
        vp.drawViewportBox(st.viewportRect, 'Ventana (' + st.drawnHats.length + ')');
      } else if (laneId === 'algo2') {
        vp.drawHexGrid(bounds);
        vp.drawKiteGrid(bounds);
        const hats = st.walker.hats;
        for (let i = 0; i < hats.length; i++) {
          const h = hats[i];
          const isLast = h.id === st.lastHatId;
          vp.drawHat(h.poly, {
            kind: h.baseKind,
            isReflected: h.isReflected,
            colorMode: colorMode,
            label: '#' + h.id,
            stroke: isLast ? '#fbbf24' : null,
            lineWidth: isLast ? 2.4 : undefined
          });
        }
        for (let ei = 0; ei < st.exposedEdges.length; ei++) {
          const e = st.exposedEdges[ei];
          vp.drawSegment(e.aXY, e.bXY, { stroke: '#34d399', lineWidth: 2.2 });
        }
      } else if (laneId === 'algo3') {
        const wall = st.wall;
        // Mostrar fantasmas de la estructura completa del muro F2
        for (let i = 0; i < wall.tiles.length; i++) {
          vp.drawPolygon(wall.tiles[i].poly, {
            fill: 'rgba(148, 163, 184, 0.04)',
            stroke: 'rgba(148, 163, 184, 0.16)',
            lineWidth: 0.7
          });
        }
        for (let i = 0; i < wall.levelOutlines.length; i++) {
          const lo = wall.levelOutlines[i];
          vp.drawMetatileOutline(lo.shapeXY, null, lo.level, { alpha: 0.75 });
        }
        for (let i = 0; i < st.visibleTiles.length; i++) {
          const item = st.visibleTiles[i];
          const t = item.tile;
          const isLast = item.tileIdx === st.lastTileIdx;
          if (colorMode === 'chirality') {
            vp.drawHat(t.poly, {
              kind: t.baseKind,
              isReflected: t.isReflected,
              colorMode: 'chirality',
              stroke: isLast ? '#ffffff' : undefined,
              lineWidth: isLast ? 2.4 : undefined
            });
          } else {
            vp.drawHat(t.poly, {
              kind: t.baseKind,
              isReflected: t.isReflected,
              fill: FOUR_COLOR_HEX[item.colorIdx % 4],
              stroke: isLast ? '#ffffff' : palette.GRIDS.tileBorderDark,
              lineWidth: isLast ? 2.4 : 1.0,
              label: 'C' + (item.colorIdx + 1),
              labelColor: item.colorIdx === 3 ? '#f8fafc' : '#0b0d12'
            });
          }
        }
        for (let bi = 0; bi < wall.outerBoundarySegments.length; bi++) {
          const seg = wall.outerBoundarySegments[bi];
          if (seg.isAnchorWall) {
            vp.drawSegment(seg.aXY, seg.bXY, { stroke: '#ff2ec4', lineWidth: 2.8 });
          }
        }
      } else if (laneId === 'algo4') {
        for (let si = 0; si < st.stages.length; si++) {
          const stage = st.stages[si];
          const inPoly = stage.worldInputVerts.slice(0, -1);
          vp.drawPolygon(inPoly, {
            fill: stage.deltaHats < 0 ? 'rgba(37, 99, 235, 0.24)' : 'rgba(56, 189, 248, 0.14)',
            stroke: 'rgba(148, 163, 184, 0.45)',
            lineWidth: 0.9
          });
          if (stage.completed) {
            const outPoly = stage.worldCleanOutVerts.slice(0, -1);
            const isNeg = stage.deltaHats < 0;
            const outFill = colorMode === 'chirality'
              ? (isNeg ? 'rgba(37, 99, 235, 0.34)' : 'rgba(148, 163, 184, 0.28)')
              : (isNeg ? 'rgba(239, 68, 68, 0.26)' : 'rgba(16, 185, 129, 0.18)');
            vp.drawPolygon(outPoly, { fill: outFill, stroke: null });
            drawDirectedH7Edges(vp, stage.worldCleanOutVerts, stage.exp.cleanOutEdges, stage.exp.cleanOutEdges.length);
          } else if (stage.expandedEdges > 0) {
            const rawLim = stage.exp.cumRawCounts[stage.expandedEdges - 1] || 0;
            drawDirectedH7Edges(vp, stage.worldRawOutVerts, stage.exp.rawOutEdges, rawLim);
          }
          const cx = (stage.worldBounds.minX + stage.worldBounds.maxX) * 0.5;
          vp.drawWorldText(
            { x: cx, y: stage.worldBounds.maxY + 0.65 },
            stage.title,
            { color: stage.deltaHats < 0 ? '#fca5a5' : '#e2e8f0', font: '600 10.5px ui-monospace, monospace', halo: true }
          );
        }
      }
    }

    const viewportsById = {};
    const viewportsList = [];
    LANES_META.forEach(function (m) {
      const canvas = container.querySelector('[data-lane-canvas="' + m.id + '"]');
      const vp = renderer.createViewport(canvas, {
        minScale: 2,
        maxScale: 160,
        onRender: function () {
          renderLaneCanvas(m.id, vp);
        },
        onClickWorld: m.id === 'algo2'
          ? function (worldPt) {
              if (arena.stepAlgo2AtPoint(worldPt)) {
                syncUI(false);
              }
            }
          : null
      });
      viewportsById[m.id] = vp;
      viewportsList.push(vp);
    });

    function fitLane(laneId) {
      const snap = arena.getSnapshot();
      const lane = snap.lanes[laneId];
      if (lane && viewportsById[laneId]) {
        viewportsById[laneId].fitWorldRect(lane.bounds, 0.86);
      }
    }

    function fitAll() {
      LANES_META.forEach(function (m) {
        fitLane(m.id);
      });
    }

    function stopAuto() {
      if (autoTimer) {
        clearInterval(autoTimer);
        autoTimer = 0;
      }
      if (autoBtn) {
        autoBtn.textContent = '▶ Auto';
        autoBtn.classList.remove('active');
      }
    }

    function renderUseCaseSection() {
      const recipe = findRecipe(activeRecipeId);
      const p1 = findProfile(recipe.primaryAlgoId);
      const p2 = findProfile(recipe.secondaryAlgoId);

      usecaseButtonsEl.innerHTML = comparador.USE_CASE_RECIPES.map(function (r) {
        const cls = r.id === activeRecipeId ? 'usecase-pill active' : 'usecase-pill';
        return '<button type="button" class="' + cls + '" data-recipe-id="' + escHtml(r.id) + '">' + escHtml(r.label) + '</button>';
      }).join('');

      usecaseCardEl.innerHTML = [
        '<div class="usecase-card-top">',
        '  <div>',
        '    <div class="usecase-kicker">Objetivo</div>',
        '    <p class="usecase-goal">' + escHtml(recipe.goal) + '</p>',
        '  </div>',
        '  <button type="button" class="btn btn-primary btn-sm" data-action="apply-recipe">Probar en la Arena (' + recipe.targetPreset + ' Hats)</button>',
        '</div>',
        '<div class="usecase-meta-grid">',
        '  <div><span class="mini-pill" style="border-color:' + p1.color + ';color:' + p1.color + '">Principal: ' + escHtml(p1.shortName) + '</span></div>',
        '  <div><span class="mini-pill">Apoyo: ' + escHtml(p2.shortName) + '</span></div>',
        '  <div><span class="mini-pill">Sistema: ' + escHtml(recipe.system) + '</span></div>',
        '</div>',
        '<p class="usecase-why"><strong>Por qué funciona:</strong> ' + escHtml(recipe.why) + '</p>',
        '<p class="usecase-avoid"><strong>Qué evitar:</strong> ' + escHtml(recipe.avoid) + '</p>'
      ].join('');
    }

    function renderBenchTable() {
      if (!benchData) {
        benchBox.innerHTML = '<p class="muted-note">Pulsa "Ejecutar Benchmark Real" para medir los 4 algoritmos.</p>';
        return;
      }
      const rowsHtml = benchData.rows.map(function (row) {
        const cols = ['algo1', 'algo2', 'algo3', 'algo4'].map(function (id) {
          const l = row.lanes[id];
          return '<td><strong>' + l.steps + '</strong> p · ' + l.hats + 'H <span class="bench-sub">(' + l.stepsPerHat + ' p/H · ' + l.elapsedMs.toFixed(2) + ' ms)</span></td>';
        }).join('');
        return '<tr><td><strong>' + row.targetHats + ' Hats</strong></td>' + cols + '</tr>';
      }).join('');

      benchBox.innerHTML = [
        '<table class="suffix-table">',
        '  <thead><tr><th>Meta</th><th>Alg. 1 (Poda)</th><th>Alg. 2 (Cam.)</th><th>Alg. 3 (FST+4C)</th><th>Alg. 4 (H7/H8)</th></tr></thead>',
        '  <tbody>' + rowsHtml + '</tbody>',
        '</table>',
        '<p class="muted-note">Medición directa sobre semilla <code>#' + benchData.seed + '</code> ejecutada en este navegador.</p>'
      ].join('');
    }

    function syncUI(shouldFitCameras) {
      const snap = arena.getSnapshot();
      if (snap.allDone) stopAuto();

      seedLabelEl.textContent = '#' + snap.seed;
      chiralityBtn.classList.toggle('active', colorMode === 'chirality');

      LANES_META.forEach(function (m) {
        const lane = snap.lanes[m.id];
        const card = laneCards[m.id];
        card.classList.toggle('highlighted', highlightedLane === m.id);
        laneStatusEls[m.id].textContent = lane.done ? 'Completado ✓' : 'Activo';
        laneStatusEls[m.id].classList.toggle('status-done', lane.done);

        laneStatsEls[m.id].innerHTML = [
          '<span>Pasos: <strong>' + lane.steps + '</strong></span>',
          '<span>Hats: <strong>' + lane.hats + '</strong></span>',
          '<span>P/Hat: <strong>' + lane.stepsPerHat + '</strong></span>',
          '<span>' + escHtml(lane.extraLabel) + ': <strong>' + lane.extraValue + '</strong></span>',
          '<span><strong>' + lane.elapsedMs.toFixed(1) + ' ms</strong></span>'
        ].join('');

        laneOpEls[m.id].textContent = lane.lastOp;
      });

      curveBox.innerHTML = buildCurveSvg(snap.history, snap.targetHats);

      if (shouldFitCameras) {
        fitAll();
      } else {
        viewportsList.forEach(function (vp) {
          vp.requestRender();
        });
      }
    }

    function startAuto() {
      stopAuto();
      const snap = arena.getSnapshot();
      if (snap.allDone) return;
      autoBtn.textContent = '⏸ Pausa';
      autoBtn.classList.add('active');
      autoTimer = setInterval(function () {
        const moved = arena.stepAll();
        syncUI(false);
        if (!moved || arena.getSnapshot().allDone) {
          stopAuto();
        }
      }, autoSpeedMs);
    }

    function runBenchmark() {
      benchData = comparador.runComparativeBenchmark(seed, [16, 32, 60]);
      renderBenchTable();
      return benchData;
    }

    function selectUseCase(recipeId) {
      activeRecipeId = findRecipe(recipeId).id;
      highlightedLane = findRecipe(activeRecipeId).highlightLane;
      renderUseCaseSection();
      syncUI(false);
    }

    function setTarget(nextTarget) {
      stopAuto();
      targetHats = Math.max(8, Math.min(80, nextTarget | 0));
      if (targetSelect) targetSelect.value = String(targetHats);
      arena.reset({ seed: seed, targetHats: targetHats });
      syncUI(true);
    }

    function setColorMode(mode) {
      colorMode = mode === 'chirality' ? 'chirality' : 'htpf';
      syncUI(false);
    }

    container.addEventListener('click', function (evt) {
      const recipeBtn = evt.target.closest ? evt.target.closest('[data-recipe-id]') : null;
      if (recipeBtn) {
        selectUseCase(recipeBtn.getAttribute('data-recipe-id'));
        return;
      }

      const laneStepBtn = evt.target.closest ? evt.target.closest('[data-lane-step]') : null;
      if (laneStepBtn) {
        stopAuto();
        if (arena.stepLane(laneStepBtn.getAttribute('data-lane-step'))) {
          syncUI(false);
        }
        return;
      }

      const laneFitBtn = evt.target.closest ? evt.target.closest('[data-lane-fit]') : null;
      if (laneFitBtn) {
        fitLane(laneFitBtn.getAttribute('data-lane-fit'));
        return;
      }

      const actBtn = evt.target.closest ? evt.target.closest('[data-action]') : null;
      if (!actBtn) return;
      const action = actBtn.getAttribute('data-action');

      if (action === 'toggle-auto') {
        if (autoTimer) stopAuto();
        else startAuto();
      } else if (action === 'step-1') {
        stopAuto();
        arena.stepAll();
        syncUI(false);
      } else if (action === 'step-5') {
        stopAuto();
        arena.stepManyAll(5);
        syncUI(false);
      } else if (action === 'run-all') {
        stopAuto();
        arena.runAllToTarget();
        syncUI(false);
      } else if (action === 'reset') {
        stopAuto();
        arena.reset({ seed: seed, targetHats: targetHats });
        syncUI(true);
      } else if (action === 'new-seed') {
        stopAuto();
        seed = (seed + 137) % 10000;
        arena.reset({ seed: seed, targetHats: targetHats });
        syncUI(true);
      } else if (action === 'toggle-chirality') {
        setColorMode(colorMode === 'chirality' ? 'htpf' : 'chirality');
      } else if (action === 'fit-all') {
        fitAll();
      } else if (action === 'run-bench') {
        runBenchmark();
      } else if (action === 'apply-recipe') {
        stopAuto();
        const recipe = findRecipe(activeRecipeId);
        highlightedLane = recipe.highlightLane;
        targetHats = recipe.targetPreset;
        if (targetSelect) targetSelect.value = String(targetHats);
        arena.reset({ seed: seed, targetHats: targetHats });
        fitAll();
        arena.stepManyAll(12);
        syncUI(false);
      }
    });

    targetSelect.addEventListener('change', function (ev) {
      setTarget(Number(ev.target.value));
    });

    speedSelect.addEventListener('change', function (ev) {
      autoSpeedMs = Math.max(40, Number(ev.target.value) || 200);
      if (autoTimer) startAuto();
    });

    renderUseCaseSection();
    runBenchmark();
    syncUI(true);

    return {
      arena: arena,
      viewports: viewportsList,
      stepAll: function () {
        stopAuto();
        const ok = arena.stepAll();
        syncUI(false);
        return ok;
      },
      stepMany: function (n) {
        stopAuto();
        const c = arena.stepManyAll(n);
        syncUI(false);
        return c;
      },
      runToTarget: function () {
        stopAuto();
        const s = arena.runAllToTarget();
        syncUI(false);
        return s;
      },
      reset: function (newOpts) {
        stopAuto();
        if (newOpts && newOpts.seed != null) seed = newOpts.seed | 0;
        if (newOpts && newOpts.targetHats != null) {
          targetHats = Math.max(8, Math.min(80, newOpts.targetHats | 0));
          if (targetSelect) targetSelect.value = String(targetHats);
        }
        const s = arena.reset({ seed: seed, targetHats: targetHats });
        syncUI(true);
        return s;
      },
      selectUseCase: selectUseCase,
      runBenchmark: runBenchmark,
      setTarget: setTarget,
      setColorMode: setColorMode,
      fitAll: fitAll
    };
  }

  const api = {
    mountParallelComparatorLab: mountParallelComparatorLab
  };

  ns.comparadorView = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
