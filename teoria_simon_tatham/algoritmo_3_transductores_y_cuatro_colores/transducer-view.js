/**
 * @fileoverview Vistas interactivas para los Capítulos 6 al 10:
 *  - Cap. 6: Coloración sistemática en 4 colores (Apéndice Spectre)
 *  - Cap. 7: Muros infinitos en The Hat (F0 ⊂ F1 ⊂ F2 ⊂ F3) y sufijos aleatorios
 *  - Cap. 8: Banco de transductores FST, algoritmo infinitario (s,r), espuelas y completitud
 *  - Cap. 9: Ambigüedad exacta HTPF (rotación 120° de H) y poda NFA unidireccional
 *  - Cap. 10: Simetrías exactas 3× / 2×, aura 10-Hex y buscadores sobre autómatas
 */
(function (globalScope) {
  'use strict';

  const ns = (globalScope.TathamHat = globalScope.TathamHat || {});
  const palette = ns.palette;
  const renderer = ns.renderer;
  const algo2 = ns.algo2;
  const algo3 = ns.algo3;

  const FOUR_COLORS = [
    { fill: '#f59e0b', stroke: '#78350f', name: 'Color A (Hex 0)', hex: '#f59e0b' },
    { fill: '#10b981', stroke: '#064e3b', name: 'Color B (Hex 1)', hex: '#10b981' },
    { fill: '#ec4899', stroke: '#831843', name: 'Color C (Hex 2)', hex: '#ec4899' },
    { fill: '#2563eb', stroke: '#93c5fd', name: 'Color D (Especial H[3])', hex: '#2563eb' }
  ];

  const HEX_AURA_COLORS = {
    A: { fill: '#f59e0b', stroke: '#78350f' },
    E: { fill: '#ec4899', stroke: '#831843' },
    A2: { fill: '#334155', stroke: '#94a3b8' },
    E2: { fill: '#334155', stroke: '#94a3b8' },
    D0: { fill: '#fbbf24', stroke: '#ffffff' },
    D2: { fill: '#f472b6', stroke: '#ffffff' },
    K2: { fill: '#0ea5e9', stroke: '#e0f2fe' },
    M0: { fill: '#10b981', stroke: '#d1fae5' },
    M: { fill: '#2563eb', stroke: '#93c5fd' }
  };

  function polyCenter(poly) {
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < poly.length; i++) {
      sx += poly[i].x;
      sy += poly[i].y;
    }
    return { x: sx / poly.length, y: sy / poly.length };
  }

  function pointInPolyXY(pt, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x;
      const yi = poly[i].y;
      const xj = poly[j].x;
      const yj = poly[j].y;
      const intersect = ((yi > pt.y) !== (yj > pt.y)) &&
        (pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function findTileAtPoint(tiles, pt) {
    if (!tiles || !pt) return -1;
    for (let i = 0; i < tiles.length; i++) {
      if (pointInPolyXY(pt, tiles[i].poly)) return i;
    }
    return -1;
  }

  function computeTilesRect(tiles) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < tiles.length; i++) {
      const poly = tiles[i].poly;
      for (let k = 0; k < poly.length; k++) {
        if (poly[k].x < minX) minX = poly[k].x;
        if (poly[k].y < minY) minY = poly[k].y;
        if (poly[k].x > maxX) maxX = poly[k].x;
        if (poly[k].y > maxY) maxY = poly[k].y;
      }
    }
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
  }

  function drawWorldDot(viewport, pt, radiusPx, fill, stroke) {
    const sp = viewport.worldToScreen(pt);
    const ctx = viewport.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, radiusPx, 0, Math.PI * 2);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.restore();
  }

  function escHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  // =========================================================================
  // Capítulo 6: Coloración sistemática en 4 colores (Apéndice aperiodic-spectre)
  // =========================================================================

  function mountFourColorLab(container) {
    if (!container || !algo2 || !algo3 || !renderer) return null;

    container.innerHTML = [
      '<div class="lab-shell">',
      '  <div class="lab-toolbar">',
      '    <div class="btn-group">',
      '      <label class="select-label">Parche raíz:',
      '        <select class="select-sm" data-role="root-spec">',
      '          <option value="H:2" selected>Metatesela H (nv. 2 · 169 Hats)</option>',
      '          <option value="T:2">Metatesela T (nv. 2)</option>',
      '          <option value="P:2">Metatesela P (nv. 2)</option>',
      '          <option value="F:2">Metatesela F (nv. 2)</option>',
      '          <option value="H:3">Metatesela H (nv. 3 · 1.156 Hats)</option>',
      '        </select>',
      '      </label>',
      '    </div>',
      '    <div class="btn-group">',
      '      <button type="button" class="btn btn-sm active" data-mode="fourcolor">4 Colores (Tatham)</button>',
      '      <button type="button" class="btn btn-sm" data-mode="chirality">Teselas vs Antiteselas</button>',
      '      <button type="button" class="btn btn-sm" data-mode="htpf">Metateselas HTPF</button>',
      '      <label class="toggle-chip"><input type="checkbox" data-layer="fused" checked /> Pares H[3]↔H[2]</label>',
      '      <label class="toggle-chip"><input type="checkbox" data-layer="quotient" /> Grafo Hexagonal</label>',
      '      <label class="toggle-chip"><input type="checkbox" data-layer="overlap" /> Par de solape kitemap</label>',
      '      <button type="button" class="btn btn-sm" data-role="center-cam">⌖ Centrar</button>',
      '    </div>',
      '  </div>',
      '  <div class="lab-grid">',
      '    <div class="canvas-stage">',
      '      <canvas class="lab-canvas" aria-label="Coloración sistemática en 4 colores de The Hat"></canvas>',
      '      <div class="canvas-hint" data-role="hint">Clic en cualquier sombrero para inspeccionar su color y verificar 0 conflictos con vecinos</div>',
      '    </div>',
      '    <aside class="lab-sidebar">',
      '      <h3>Mapa de 4 Colores</h3>',
      '      <div class="stat-box" data-role="summary-box"></div>',
      '      <div class="stat-box" data-role="tile-box"></div>',
      '      <div class="stat-box" data-role="perm-box"></div>',
      '    </aside>',
      '  </div>',
      '</div>'
    ].join('');

    const canvas = container.querySelector('canvas');
    const rootSel = container.querySelector('[data-role="root-spec"]');
    const modeBtns = Array.from(container.querySelectorAll('[data-mode]'));
    const chkFused = container.querySelector('[data-layer="fused"]');
    const chkQuotient = container.querySelector('[data-layer="quotient"]');
    const chkOverlap = container.querySelector('[data-layer="overlap"]');
    const summaryBox = container.querySelector('[data-role="summary-box"]');
    const tileBox = container.querySelector('[data-role="tile-box"]');
    const permBox = container.querySelector('[data-role="perm-box"]');

    const state = {
      rootKind: 'H',
      rootLevel: 2,
      colorMode: 'fourcolor',
      showFused: true,
      showQuotient: false,
      showOverlap: false,
      selectedId: -1,
      hoveredId: -1,
      patch: null,
      fc: null,
      initializedCam: false
    };

    const viewport = renderer.createViewport(canvas, {
      onRender: function () {
        viewport.clear();
        if (!state.patch || !state.fc) return;
        const tiles = state.patch.tiles;
        const fc = state.fc;
        const hasSel = state.selectedId >= 0;
        const selNbrSet = hasSel ? new Set(fc.adj[state.selectedId]) : null;
        const op = fc.kitemapOverlapPair;

        for (let i = 0; i < tiles.length; i++) {
          const t = tiles[i];
          const isSel = i === state.selectedId;
          const isNbr = selNbrSet ? selNbrSet.has(i) : false;
          const isOverlapTile = state.showOverlap && op && (i === op.u || i === op.v);
          let fill = null;
          let stroke = null;
          let lineWidth = isSel ? 2.8 : isOverlapTile ? 2.6 : (i === state.hoveredId ? 2.0 : 1.0);
          let alpha = 0.94;
          let mode = 'htpf';

          if (state.colorMode === 'fourcolor') {
            const cObj = FOUR_COLORS[fc.colors[i] >= 0 ? fc.colors[i] : 0];
            fill = cObj.fill;
            stroke = isSel ? '#ffffff' : isNbr ? '#f8fafc' : isOverlapTile ? '#fef08a' : cObj.stroke;
          } else {
            mode = state.colorMode === 'chirality' ? 'chirality' : 'htpf';
            if (isSel) stroke = '#ffffff';
            else if (isOverlapTile) stroke = '#fef08a';
          }

          if (hasSel && !isSel && !isNbr) alpha = 0.48;

          viewport.drawHat(t.xf, {
            kind: t.baseKind || 'H',
            isReflected: t.isReflected,
            colorMode: mode,
            fill: fill,
            stroke: stroke,
            lineWidth: lineWidth,
            alpha: alpha
          });
        }

        if (state.showQuotient && fc.quotientEdges) {
          for (let e = 0; e < fc.quotientEdges.length; e++) {
            viewport.drawSegment(fc.quotientEdges[e][0], fc.quotientEdges[e][1], {
              stroke: 'rgba(226, 232, 240, 0.55)',
              lineWidth: 1.25
            });
          }
        }

        if (state.showFused && state.colorMode === 'fourcolor') {
          for (let p = 0; p < fc.fusedPairs.length; p++) {
            const u = fc.fusedPairs[p][0];
            const v = fc.fusedPairs[p][1];
            const cu = polyCenter(tiles[u].poly);
            const cv = polyCenter(tiles[v].poly);
            viewport.drawSegment(cu, cv, {
              stroke: '#fef08a',
              lineWidth: 2.0,
              dashed: [4, 3]
            });
            drawWorldDot(viewport, cu, 3.2, '#fef08a', '#0b0d12');
            drawWorldDot(viewport, cv, 2.5, '#fde047', '#0b0d12');
          }
        }

        if (state.showOverlap && op) {
          const cU = polyCenter(tiles[op.u].poly);
          const cV = polyCenter(tiles[op.v].poly);
          viewport.drawSegment(cU, cV, { stroke: '#ffffff', lineWidth: 2.6 });
          drawWorldDot(viewport, cU, 4.5, FOUR_COLORS[op.cU].fill, '#ffffff');
          drawWorldDot(viewport, cV, 4.5, FOUR_COLORS[op.cV].fill, '#ffffff');
        }
      },
      onClickWorld: function (worldPt) {
        if (!state.patch) return;
        const hit = findTileAtPoint(state.patch.tiles, worldPt);
        state.selectedId = hit === state.selectedId ? -1 : hit;
        updateSidebar();
        viewport.requestRender();
      },
      onHoverWorld: function (worldPt) {
        if (!state.patch) return;
        const hit = findTileAtPoint(state.patch.tiles, worldPt);
        if (hit !== state.hoveredId) {
          state.hoveredId = hit;
          canvas.style.cursor = hit >= 0 ? 'pointer' : 'grab';
          viewport.requestRender();
        }
      }
    });

    function updateSidebar() {
      const tiles = state.patch.tiles;
      const fc = state.fc;
      const counts = [0, 0, 0, 0];
      for (let i = 0; i < fc.colors.length; i++) {
        if (fc.colors[i] >= 0) counts[fc.colors[i]]++;
      }

      summaryBox.innerHTML = [
        '<h4>Estadísticas del parche (' + state.rootKind + '<sub>' + state.rootLevel + '</sub>)</h4>',
        '<div class="stat-row"><span>Sombreros totales</span><strong>' + tiles.length + '</strong></div>',
        '<div class="stat-row"><span>Antiteselas azules (H[3])</span><strong>' + fc.specialCount + ' (' + ((100 * fc.specialCount) / tiles.length).toFixed(1) + '%)</strong></div>',
        '<div class="stat-row"><span>Colores Hex {A, B, C}</span><strong>' + counts[0] + ' / ' + counts[1] + ' / ' + counts[2] + '</strong></div>',
        '<div class="stat-row"><span>Conflictos entre vecinos</span><strong style="color:#34d399">' + fc.conflicts + '</strong></div>'
      ].join('');

      if (state.selectedId >= 0) {
        const sel = tiles[state.selectedId];
        const cIdx = fc.colors[state.selectedId];
        const nbrList = fc.adj[state.selectedId];
        const nbrBadges = nbrList.map(function (nIdx) {
          const nc = FOUR_COLORS[fc.colors[nIdx]];
          return '<span class="mini-pill" style="border-color:' + nc.hex + ';color:' + nc.hex + '">' + nc.name.split(' ')[1] + '</span>';
        }).join(' ');
        tileBox.innerHTML = [
          '<h4>Sombrero seleccionado #' + sel.id + '</h4>',
          '<p>Tipo: <strong>' + (sel.isReflected ? 'Antitesela reflejada H[3]' : 'Tesela normal (' + sel.baseKind + ')') + '</strong></p>',
          '<p>Color asignado: <strong style="color:' + FOUR_COLORS[cIdx].hex + '">' + FOUR_COLORS[cIdx].name + '</strong></p>',
          '<p>Vecinos (' + nbrList.length + '): ' + (nbrBadges || '—') + '</p>'
        ].join('');
      } else {
        tileBox.innerHTML = [
          '<h4>Inspección local</h4>',
          '<p>Haz clic en cualquier tesela para comprobar que su color difiere del de todos sus vecinos.</p>',
          '<p>Las líneas discontinuas amarillas conectan cada antitesela <code>H[3]</code> con su socia <code>H[2]</code>.</p>'
        ].join('');
      }

      if (fc.kitemapOverlapPair) {
        const op = fc.kitemapOverlapPair;
        const cA = FOUR_COLORS[op.cU].name.split(' ')[1];
        const cB = FOUR_COLORS[op.cV].name.split(' ')[1];
        const cRem = [0, 1, 2].filter(function (c) { return c !== op.cU && c !== op.cV; })[0];
        const cC = FOUR_COLORS[cRem].name.split(' ')[1];
        permBox.innerHTML = [
          '<h4>Permutación entre kitemaps</h4>',
          '<p>Par adyacente no azul <strong>#' + op.u + ' (' + cA + ')</strong> ↔ <strong>#' + op.v + ' (' + cB + ')</strong> en el solape: ',
          'fija dos colores al instante y determina el tercero (<strong>' + cC + '</strong>) por eliminación.</p>'
        ].join('');
      } else {
        permBox.innerHTML = '';
      }
    }

    function rebuild(fitCam) {
      state.patch = algo2.createCoordinatePatch({ rootKind: state.rootKind, rootLevel: state.rootLevel });
      state.fc = algo3.computeHatFourColouring(state.patch.tiles);
      state.selectedId = -1;
      state.hoveredId = -1;
      if (fitCam || !state.initializedCam) {
        viewport.fitWorldRect(computeTilesRect(state.patch.tiles), 0.88);
        state.initializedCam = true;
      } else {
        viewport.requestRender();
      }
      updateSidebar();
    }

    rootSel.addEventListener('change', function () {
      const parts = rootSel.value.split(':');
      state.rootKind = parts[0];
      state.rootLevel = Number(parts[1]);
      rebuild(false); // Preserva zoom y centrado
    });

    modeBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.colorMode = btn.getAttribute('data-mode');
        modeBtns.forEach(function (b) { b.classList.toggle('active', b === btn); });
        viewport.requestRender();
      });
    });

    chkFused.addEventListener('change', function () {
      state.showFused = chkFused.checked;
      viewport.requestRender();
    });
    chkQuotient.addEventListener('change', function () {
      state.showQuotient = chkQuotient.checked;
      viewport.requestRender();
    });
    chkOverlap.addEventListener('change', function () {
      state.showOverlap = chkOverlap.checked;
      viewport.requestRender();
    });

    container.querySelector('[data-role="center-cam"]').addEventListener('click', function () {
      viewport.fitWorldRect(computeTilesRect(state.patch.tiles), 0.88);
    });

    rebuild(true);
    return {
      highlightOverlapPair: function () {
        state.colorMode = 'fourcolor';
        state.showOverlap = true;
        chkOverlap.checked = true;
        modeBtns.forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-mode') === 'fourcolor'); });
        viewport.requestRender();
      },
      toggleChirality: function () {
        state.colorMode = 'chirality';
        modeBtns.forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-mode') === 'chirality'); });
        viewport.requestRender();
      },
      viewport: viewport
    };
  }

  // =========================================================================
  // Capítulo 7: Muros infinitos y experimento de sufijos aleatorios
  // =========================================================================

  const SHELL_PALETTE = [
    { fill: '#38bdf8', stroke: '#e0f2fe', label: 'F₀ anclado (n=0)' },
    { fill: '#818cf8', stroke: '#1e1b4b', label: 'Capa F₁ (n=1)' },
    { fill: '#10b981', stroke: '#064e3b', label: 'Capa F₂ (n=2)' },
    { fill: '#64748b', stroke: '#0f172a', label: 'Capa F₃ (n=3)' }
  ];

  function mountInfiniteWallLab(container) {
    if (!container || !algo3 || !renderer) return null;

    container.innerHTML = [
      '<div class="lab-shell">',
      '  <div class="lab-toolbar">',
      '    <div class="btn-group">',
      '      <label class="select-label">Ancla en F:',
      '        <select class="select-sm" data-role="wall-child">',
      '          <option value="4" selected>Hijo #4 de F (F₀ fijo en frontera)</option>',
      '          <option value="0">Hijo #0 de F (esquina autosimilar)</option>',
      '        </select>',
      '      </label>',
      '      <button type="button" class="btn btn-sm" data-depth="0">n=0 (2)</button>',
      '      <button type="button" class="btn btn-sm" data-depth="1">n=1 (16)</button>',
      '      <button type="button" class="btn btn-sm" data-depth="2">n=2 (112)</button>',
      '      <button type="button" class="btn btn-sm active" data-depth="3">n=3 (770)</button>',
      '    </div>',
      '    <div class="btn-group">',
      '      <label class="toggle-chip"><input type="checkbox" data-layer="outlines" checked /> Contornos altura h=1..3</label>',
      '      <label class="toggle-chip"><input type="checkbox" data-layer="wall" checked /> Muro infinito exterior</label>',
      '      <button type="button" class="btn btn-sm" data-action="chirality">Teselas vs Antiteselas</button>',
      '      <button type="button" class="btn btn-sm" data-role="center-cam">⌖ Centrar</button>',
      '    </div>',
      '  </div>',
      '  <div class="lab-grid">',
      '    <div class="canvas-stage">',
      '      <canvas class="lab-canvas" aria-label="Construcción iterada de muro infinito en The Hat"></canvas>',
      '      <div class="canvas-hint" data-role="hint">Superposición anidada F₀ ⊂ F₁ ⊂ F₂ ⊂ F₃ manteniendo fijo el mismo borde exterior</div>',
      '    </div>',
      '    <aside class="lab-sidebar">',
      '      <h3>Muro y Sufijos Aleatorios</h3>',
      '      <div class="stat-box" data-role="wall-stats"></div>',
      '      <div class="stat-box" data-role="suffix-box"></div>',
      '    </aside>',
      '  </div>',
      '</div>'
    ].join('');

    const canvas = container.querySelector('canvas');
    const childSel = container.querySelector('[data-role="wall-child"]');
    const depthBtns = Array.from(container.querySelectorAll('[data-depth]'));
    const chkOutlines = container.querySelector('[data-layer="outlines"]');
    const chkWall = container.querySelector('[data-layer="wall"]');
    const chirBtn = container.querySelector('[data-action="chirality"]');
    const statsBox = container.querySelector('[data-role="wall-stats"]');
    const suffixBox = container.querySelector('[data-role="suffix-box"]');

    const state = {
      childIdx: 4,
      depth: 3,
      showOutlines: true,
      showWall: true,
      chiralityMode: false,
      suffixKind: 'p2',
      suffixSeed: 101,
      wallData: null,
      initializedCam: false
    };

    const viewport = renderer.createViewport(canvas, {
      onRender: function () {
        viewport.clear();
        const wd = state.wallData;
        if (!wd) return;

        for (let i = 0; i < wd.tiles.length; i++) {
          const t = wd.tiles[i];
          if (state.chiralityMode) {
            viewport.drawHat(t.xf, {
              kind: t.baseKind || 'F',
              isReflected: t.isReflected,
              colorMode: 'chirality',
              alpha: 0.94
            });
          } else {
            const sh = SHELL_PALETTE[Math.min(3, t.birthLevel)];
            viewport.drawHat(t.xf, {
              kind: t.baseKind || 'F',
              isReflected: t.isReflected,
              fill: sh.fill,
              stroke: sh.stroke,
              lineWidth: t.isAnchorF0 ? 1.8 : 0.95,
              alpha: t.isAnchorF0 ? 0.98 : 0.86
            });
          }
        }

        if (state.showOutlines) {
          for (let l = 0; l < wd.levelOutlines.length; l++) {
            const o = wd.levelOutlines[l];
            viewport.drawPolygon(o.shapeXY, {
              stroke: o.level === 0 ? '#ffffff' : palette.getMetatileLevelStyle(o.level).stroke,
              lineWidth: 1.5 + o.level * 1.1,
              dashed: o.level === 0 ? null : [6, 4]
            });
          }
        }

        if (state.showWall) {
          for (let s = 0; s < wd.outerBoundarySegments.length; s++) {
            const seg = wd.outerBoundarySegments[s];
            if (seg.isAnchorWall) {
              viewport.drawSegment(seg.aXY, seg.bXY, { stroke: '#ef4444', lineWidth: 4.2 });
            } else {
              viewport.drawSegment(seg.aXY, seg.bXY, { stroke: '#f59e0b', lineWidth: 1.8 });
            }
          }
        }
      }
    });

    function renderSuffixPanel() {
      const exp = algo3.simulateRandomSuffixExperiment(state.suffixKind, 6, state.suffixSeed);
      let rowsHtml = '';
      for (let i = 0; i < exp.rows.length; i++) {
        const r = exp.rows[i];
        rowsHtml += '<tr><td><code>' + escHtml(r.input) + '</code></td><td><code>' + escHtml(r.output) + '</code></td><td>' + escHtml(r.tag) + '</td></tr>';
      }
      suffixBox.innerHTML = [
        '<h4>Experimento de sufijos aleatorios</h4>',
        '<div class="btn-group" style="margin-bottom:8px;">',
        '  <button type="button" class="btn btn-sm ' + (state.suffixKind === 'p2' ? 'active' : '') + '" data-suf="p2">P2: (AB)^k (único)</button>',
        '  <button type="button" class="btn btn-sm ' + (state.suffixKind === 'htpf' ? 'active' : '') + '" data-suf="htpf">HTPF: (F,5)^k (ambiguo)</button>',
        '  <button type="button" class="btn btn-sm" data-suf-reroll>Nuevas 6 corridas</button>',
        '</div>',
        '<div class="suffix-table-wrap"><table class="suffix-table"><thead><tr><th>Entrada + sufijo</th><th>Salida</th><th>Resultado</th></tr></thead><tbody>',
        rowsHtml,
        '</tbody></table></div>'
      ].join('');

      suffixBox.querySelectorAll('[data-suf]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.suffixKind = b.getAttribute('data-suf');
          renderSuffixPanel();
        });
      });
      suffixBox.querySelector('[data-suf-reroll]').addEventListener('click', function () {
        state.suffixSeed += 17;
        renderSuffixPanel();
      });
    }

    function updateWallStats() {
      const wd = state.wallData;
      statsBox.innerHTML = [
        '<h4>Parche anidado (n = ' + wd.maxLevel + ')</h4>',
        '<div class="stat-row"><span>Sombreros acumulados</span><strong>' + wd.tiles.length + '</strong></div>',
        '<div class="stat-row"><span>Hitos F₀..Fₙ</span><strong>' + wd.levelCounts.join(' → ') + '</strong></div>',
        '<div class="stat-row"><span>Aristas rojas fijas de F₀</span><strong>' + wd.exposedAnchorEdges + ' / 14</strong></div>',
        '<p class="muted-note">En rojo: segmentos exteriores que siguen expuestos en todas las expansiones n=0..' + wd.maxLevel + ': ninguna llamada recursiva finita los cruza si la semilla fija es constante.</p>'
      ].join('');
    }

    function rebuild(fitCam) {
      state.wallData = algo3.buildInfiniteWallExpansion(state.childIdx, state.depth);
      if (fitCam || !state.initializedCam) {
        viewport.fitWorldRect(state.wallData.bounds, 0.88);
        state.initializedCam = true;
      } else {
        viewport.requestRender();
      }
      updateWallStats();
    }

    childSel.addEventListener('change', function () {
      state.childIdx = Number(childSel.value);
      rebuild(false);
    });

    depthBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.depth = Number(btn.getAttribute('data-depth'));
        depthBtns.forEach(function (b) { b.classList.toggle('active', b === btn); });
        rebuild(false); // Preserva zoom y centrado
      });
    });

    chkOutlines.addEventListener('change', function () {
      state.showOutlines = chkOutlines.checked;
      viewport.requestRender();
    });
    chkWall.addEventListener('change', function () {
      state.showWall = chkWall.checked;
      viewport.requestRender();
    });
    chirBtn.addEventListener('click', function () {
      state.chiralityMode = !state.chiralityMode;
      chirBtn.classList.toggle('active', state.chiralityMode);
      viewport.requestRender();
    });
    container.querySelector('[data-role="center-cam"]').addEventListener('click', function () {
      viewport.fitWorldRect(state.wallData.bounds, 0.88);
    });

    rebuild(true);
    renderSuffixPanel();
    return {
      setDepth: function (d) {
        state.depth = d;
        depthBtns.forEach(function (b) { b.classList.toggle('active', Number(b.getAttribute('data-depth')) === d); });
        rebuild(false);
      },
      showHtpfSuffixes: function () {
        state.suffixKind = 'htpf';
        renderSuffixPanel();
      },
      viewport: viewport
    };
  }

  // =========================================================================
  // Capítulo 8: Banco de Transductores Deterministas, Penrose P2 y Espuelas
  // =========================================================================

  function renderFstSvgDiagram(fst, trace, stepIdx) {
    const states = fst.states;
    const maxRender = Math.min(states.length, 32);
    // BFS para ordenar estados por capas horizontales
    const depth = new Int32Array(states.length);
    depth.fill(-1);
    depth[fst.startId] = 0;
    const bfsQ = [fst.startId];
    while (bfsQ.length > 0) {
      const u = bfsQ.shift();
      const edges = states[u].edges;
      Object.keys(edges).forEach(function (k) {
        const v = edges[k].to;
        if (depth[v] === -1) {
          depth[v] = depth[u] + 1;
          bfsQ.push(v);
        }
      });
    }

    const cols = new Map();
    for (let i = 0; i < maxRender; i++) {
      const d = depth[i] >= 0 ? depth[i] : 0;
      if (!cols.has(d)) cols.set(d, []);
      cols.get(d).push(i);
    }

    const colKeys = Array.from(cols.keys()).sort(function (a, b) { return a - b; });
    const nodePos = {};
    let maxRows = 1;
    colKeys.forEach(function (c) {
      if (cols.get(c).length > maxRows) maxRows = cols.get(c).length;
    });

    const colW = 140;
    const rowH = 52;
    const svgW = Math.max(540, colKeys.length * colW + 80);
    const svgH = Math.max(220, maxRows * rowH + 60);

    colKeys.forEach(function (c, ci) {
      const list = cols.get(c);
      const totalH = list.length * rowH;
      const startY = (svgH - totalH) * 0.5 + rowH * 0.5;
      list.forEach(function (id, ri) {
        nodePos[id] = { x: 56 + ci * colW, y: startY + ri * rowH };
      });
    });

    let activeFrom = -1;
    let activeTo = fst.startId;
    let activeSym = null;
    if (trace && stepIdx >= 0 && stepIdx < trace.length) {
      activeFrom = trace[stepIdx].from;
      activeTo = trace[stepIdx].to;
      activeSym = trace[stepIdx].input;
    }

    const parts = [
      '<svg class="fst-svg" viewBox="0 0 ' + svgW + ' ' + svgH + '" role="img" aria-label="Grafo de estados del transductor determinista">',
      '<defs><marker id="fst-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b"/></marker>',
      '<marker id="fst-arr-hi" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8"/></marker></defs>'
    ];

    // Aristas primero
    for (let u = 0; u < maxRender; u++) {
      const p1 = nodePos[u];
      const edges = states[u].edges;
      // Agrupar múltiples símbolos hacia el mismo destino para que P2 (29 estados) sea legible
      const byDest = new Map();
      Object.keys(edges).forEach(function (sym) {
        const e = edges[sym];
        if (e.to >= maxRender) return;
        const lbl = sym + (e.emit ? '/' + e.emit.replace(/,$/, '') : '');
        if (!byDest.has(e.to)) byDest.set(e.to, []);
        byDest.get(e.to).push({ sym: sym, emit: e.emit, lbl: lbl });
      });

      byDest.forEach(function (items, v) {
        const p2 = nodePos[v];
        const isHi = u === activeFrom && v === activeTo && items.some(function (it) { return it.sym === activeSym; });
        const stroke = isHi ? '#38bdf8' : 'rgba(148,163,184,0.34)';
        const sw = isHi ? 2.4 : 1.1;
        const marker = isHi ? 'url(#fst-arr-hi)' : 'url(#fst-arr)';

        if (u === v) {
          parts.push('<path d="M ' + (p1.x - 8) + ' ' + (p1.y - 16) + ' C ' + (p1.x - 16) + ' ' + (p1.y - 36) + ', ' + (p1.x + 16) + ' ' + (p1.y - 36) + ', ' + (p1.x + 8) + ' ' + (p1.y - 16) + '" fill="none" stroke="' + stroke + '" stroke-width="' + sw + '" marker-end="' + marker + '"/>');
          const txt = items.slice(0, 2).map(function (it) { return it.lbl; }).join(' ');
          parts.push('<text x="' + p1.x + '" y="' + (p1.y - 31) + '" text-anchor="middle" fill="' + (isHi ? '#fef08a' : '#94a3b8') + '" font-size="9" font-family="ui-monospace, monospace">' + escHtml(txt) + '</text>');
        } else {
          const dx = p2.x - p1.x;
          const dy = p2.y - p1.y;
          const len = Math.max(1, Math.hypot(dx, dy));
          const ux = dx / len;
          const uy = dy / len;
          const x1 = p1.x + ux * 17;
          const y1 = p1.y + uy * 17;
          const x2 = p2.x - ux * 17;
          const y2 = p2.y - uy * 17;
          const cx = (x1 + x2) * 0.5 - uy * 14;
          const cy = (y1 + y2) * 0.5 + ux * 14;
          parts.push('<path d="M ' + x1.toFixed(1) + ' ' + y1.toFixed(1) + ' Q ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + x2.toFixed(1) + ' ' + y2.toFixed(1) + '" fill="none" stroke="' + stroke + '" stroke-width="' + sw + '" marker-end="' + marker + '"/>');
          if (isHi || states.length <= 16) {
            const label = items[0].lbl + (items.length > 1 ? ' (+' + (items.length - 1) + ')' : '');
            parts.push('<text x="' + cx.toFixed(1) + '" y="' + (cy - 3).toFixed(1) + '" text-anchor="middle" fill="' + (isHi ? '#fef08a' : '#cbd5e1') + '" font-size="9" font-family="ui-monospace, monospace">' + escHtml(label) + '</text>');
          }
        }
      });
    }

    // Nodos encima
    for (let u = 0; u < maxRender; u++) {
      const p = nodePos[u];
      const st = states[u];
      const isCur = u === activeTo;
      const fill = isCur ? '#0284c7' : st.accepting ? '#064e3b' : '#1e293b';
      const stroke = isCur ? '#38bdf8' : st.accepting ? '#34d399' : '#64748b';
      parts.push('<circle cx="' + p.x + '" cy="' + p.y + '" r="15" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + (isCur ? 2.5 : 1.5) + '"/>');
      if (st.accepting) {
        parts.push('<circle cx="' + p.x + '" cy="' + p.y + '" r="18" fill="none" stroke="#34d399" stroke-width="1"/>');
      }
      parts.push('<text x="' + p.x + '" y="' + (p.y + 3) + '" text-anchor="middle" fill="#f8fafc" font-size="10" font-weight="700" font-family="ui-monospace, monospace">q' + u + '</text>');
    }

    parts.push('</svg>');
    return parts.join('');
  }

  function mountTransducerWorkbench(container) {
    if (!container || !algo3) return null;

    container.innerHTML = [
      '<div class="lab-shell">',
      '  <div class="lab-toolbar">',
      '    <div class="btn-group">',
      '      <label class="select-label">Sistema FST:',
      '        <select class="select-sm" data-role="fst-preset">',
      '          <option value="penrose_p2" selected>Penrose P2 Real (29 estados DFA)</option>',
      '          <option value="article_demo">Fragmento del artículo (salida pendiente)</option>',
      '          <option value="spur_broken">Espuela sin arreglo (Incompleta ✗)</option>',
      '          <option value="spur_fixed">Espuela + slide-sideways (Completa ✓)</option>',
      '          <option value="htpf_ambiguous">Divergencia HTPF (F,5)^∞</option>',
      '        </select>',
      '      </label>',
      '    </div>',
      '    <div class="btn-group">',
      '      <button type="button" class="btn btn-sm" data-step="reset">↺ Reset</button>',
      '      <button type="button" class="btn btn-sm" data-step="prev">◀ Anterior</button>',
      '      <button type="button" class="btn btn-sm btn-primary" data-step="next">Paso ▶</button>',
      '      <button type="button" class="btn btn-sm" data-step="all">▶ Todo</button>',
      '    </div>',
      '  </div>',
      '  <div class="fst-controls-row">',
      '    <label class="select-label">Prefijo <code>s</code>: <input type="text" class="fst-input" data-role="in-prefix" value="A1 B"></label>',
      '    <label class="select-label">Período <code>r</code>: <input type="text" class="fst-input" data-role="in-period" value="A B"></label>',
      '    <div class="btn-group" data-role="quick-chips"></div>',
      '    <div data-role="comp-badge"></div>',
      '  </div>',
      '  <div class="lab-grid">',
      '    <div class="fst-svg-stage" data-role="svg-stage"></div>',
      '    <aside class="lab-sidebar">',
      '      <h3>Depuración paso a paso</h3>',
      '      <div class="stat-box" data-role="step-box"></div>',
      '      <div class="stat-box" data-role="table-box"></div>',
      '    </aside>',
      '  </div>',
      '</div>'
    ].join('');

    const presetSel = container.querySelector('[data-role="fst-preset"]');
    const prefixEl = container.querySelector('[data-role="in-prefix"]');
    const periodEl = container.querySelector('[data-role="in-period"]');
    const quickChipsEl = container.querySelector('[data-role="quick-chips"]');
    const compBadgeEl = container.querySelector('[data-role="comp-badge"]');
    const svgStageEl = container.querySelector('[data-role="svg-stage"]');
    const stepBoxEl = container.querySelector('[data-role="step-box"]');
    const tableBoxEl = container.querySelector('[data-role="table-box"]');

    const state = {
      spec: null,
      fst: null,
      runRes: null,
      trace: [],
      stepCursor: -1
    };

    function evaluateCurrent(jumpToEnd) {
      const pSyms = prefixEl.value.trim() ? prefixEl.value.trim().split(/\s+/) : [];
      const rSyms = periodEl.value.trim() ? periodEl.value.trim().split(/\s+/) : [];
      if (rSyms.length > 0) {
        state.runRes = algo3.runTransducerInfinitary(state.fst, pSyms, rSyms);
        state.trace = state.runRes.trace || [];
      } else {
        state.runRes = algo3.runTransducerFinite(state.fst, pSyms);
        state.trace = state.runRes.trace || [];
      }
      state.stepCursor = jumpToEnd ? state.trace.length - 1 : Math.min(state.stepCursor, state.trace.length - 1);
      renderView();
    }

    function renderView() {
      // Badge de completitud
      const comp = state.spec.completeness;
      if (comp) {
        if (comp.complete) {
          compBadgeEl.innerHTML = '<span class="fst-completeness-pass">✓ Completa (' + comp.checkedPairs + ' pares verificados, 0 faltantes)</span>';
        } else {
          const miss = comp.missing && comp.missing[0] ? comp.missing[0] : null;
          compBadgeEl.innerHTML = '<span class="fst-completeness-fail">✗ ' + (state.fst.diverged ? 'Divergente (sin cota)' : 'Incompleta') +
            (miss ? ': falla q' + miss.qFst + ' con "' + escHtml(miss.sym) + '"' : '') + '</span>';
        }
      } else {
        compBadgeEl.innerHTML = '<span class="mini-pill">Estados DFA: ' + state.fst.states.length + '</span>';
      }

      svgStageEl.innerHTML = renderFstSvgDiagram(state.fst, state.trace, state.stepCursor);

      // Caja de paso actual + cinta emitida hasta el cursor
      const activeIdx = state.stepCursor;
      const traceSlice = activeIdx >= 0 ? state.trace.slice(0, activeIdx + 1) : [];
      const emittedSoFar = traceSlice.map(function (t) { return t.emit; }).join('') || 'ε';
      const curStateId = activeIdx >= 0 ? state.trace[activeIdx].to : state.fst.startId;
      const curPairs = state.fst.states[curStateId].pairs.map(function (p) {
        return '(' + p[0] + ', "' + p[1] + '")';
      }).join(', ');

      let summaryLine = '';
      if (state.runRes && state.runRes.ok && state.runRes.outPeriod != null) {
        summaryLine = '<p><strong>Resultado infinitario:</strong> prefijo <code>' + escHtml(state.runRes.outPrefix || 'ε') +
          '</code> · período <code>(' + escHtml(state.runRes.outPeriod) + ')^∞</code> (ciclo de longitud ' + state.runRes.cycleLength + ').</p>';
      } else if (state.runRes && state.runRes.ok) {
        summaryLine = '<p><strong>Salida total O(N):</strong> <code>' + escHtml(state.runRes.output || 'ε') + '</code> · ' +
          (state.runRes.accepted ? '✓ Aceptado' : 'En tránsito') + '</p>';
      } else if (state.runRes && !state.runRes.ok) {
        summaryLine = '<p style="color:#fda4af"><strong>Bloqueo / rechazo:</strong> ' +
          escHtml(state.runRes.reason || ('Sin transición para "' + state.runRes.failedSym + '" en q' + state.runRes.finalState)) + '</p>';
      }

      stepBoxEl.innerHTML = [
        '<h4>Estado activo q' + curStateId + ' (paso ' + (activeIdx + 1) + ' / ' + state.trace.length + ')</h4>',
        summaryLine,
        '<div class="stat-row"><span>Emitido hasta el paso</span><code>' + escHtml(emittedSoFar) + '</code></div>',
        '<p class="muted-note">Cola NFA pendiente: <code>{' + escHtml(curPairs) + '}</code></p>'
      ].join('');

      // Tabla compacta de estados alrededor del estado activo
      const rows = [];
      const limit = Math.min(state.fst.states.length, 14);
      for (let i = 0; i < limit; i++) {
        const st = state.fst.states[i];
        const edgeDesc = Object.keys(st.edges).slice(0, 4).map(function (sym) {
          const e = st.edges[sym];
          return escHtml(sym) + '→q' + e.to + (e.emit ? '/<b>' + escHtml(e.emit) + '</b>' : '');
        }).join(' · ');
        const cls = i === curStateId ? ' class="row-active"' : '';
        rows.push('<tr' + cls + '><td><code>q' + st.id + '</code>' + (st.accepting ? '✓' : '') + '</td><td>' + (edgeDesc || '—') + '</td></tr>');
      }
      tableBoxEl.innerHTML = [
        '<h4>Tabla de transiciones (' + state.fst.states.length + ' estados' + (state.fst.diverged ? '+' : '') + ')</h4>',
        '<div class="suffix-table-wrap"><table class="suffix-table"><thead><tr><th>Est.</th><th>Transiciones</th></tr></thead><tbody>',
        rows.join(''),
        '</tbody></table></div>'
      ].join('');
    }

    function loadPreset(key, runNow) {
      const spec = algo3.getPresetFstSpec(key);
      state.spec = spec;
      state.fst = spec.prebuiltFst || algo3.buildDeterministicTransducer(spec);
      prefixEl.value = (spec.defaultPrefix || []).join(' ');
      periodEl.value = (spec.defaultPeriod || []).join(' ');
      state.stepCursor = runNow ? 999 : 0;

      const chips = spec.quickTests || [];
      quickChipsEl.innerHTML = chips.map(function (c, idx) {
        return '<button type="button" class="btn btn-sm" data-quick="' + idx + '">' + escHtml(c.label) + '</button>';
      }).join('');
      quickChipsEl.querySelectorAll('[data-quick]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          const q = chips[Number(btn.getAttribute('data-quick'))];
          prefixEl.value = q.prefix;
          periodEl.value = q.period;
          evaluateCurrent(true);
        });
      });

      evaluateCurrent(true);
    }

    presetSel.addEventListener('change', function () {
      loadPreset(presetSel.value, true);
    });
    prefixEl.addEventListener('change', function () { evaluateCurrent(true); });
    periodEl.addEventListener('change', function () { evaluateCurrent(true); });

    container.querySelector('[data-step="reset"]').addEventListener('click', function () {
      state.stepCursor = -1;
      renderView();
    });
    container.querySelector('[data-step="prev"]').addEventListener('click', function () {
      state.stepCursor = Math.max(-1, state.stepCursor - 1);
      renderView();
    });
    container.querySelector('[data-step="next"]').addEventListener('click', function () {
      if (state.stepCursor < state.trace.length - 1) state.stepCursor++;
      renderView();
    });
    container.querySelector('[data-step="all"]').addEventListener('click', function () {
      evaluateCurrent(true);
    });

    loadPreset('penrose_p2', true);
    return {
      selectPreset: function (key) {
        presetSel.value = key;
        loadPreset(key, true);
      }
    };
  }

  // =========================================================================
  // Capítulo 9: Ambigüedad exacta HTPF (rotación 120° de H) + Poda NFA
  // =========================================================================

  function mountHtpfAmbiguityLab(container) {
    if (!container || !algo3 || !renderer) return null;

    container.innerHTML = [
      '<div class="lab-shell">',
      '  <div class="lab-toolbar">',
      '    <div class="btn-group">',
      '      <label class="select-label">Escala H:',
      '        <select class="select-sm" data-role="amb-level">',
      '          <option value="1">H₁ (25 Hats · 14 iguales / 11 diff)</option>',
      '          <option value="2" selected>H₂ (169 Hats · 128 iguales / 41 diff)</option>',
      '          <option value="3">H₃ (1.156 Hats · 1.003 iguales / 153 diff)</option>',
      '        </select>',
      '      </label>',
      '      <button type="button" class="btn btn-sm active" data-amb="A">Variante A (H,7) · 0°</button>',
      '      <button type="button" class="btn btn-sm" data-amb="B">Variante B (H,8) · 120°</button>',
      '      <button type="button" class="btn btn-sm" data-amb="diff">Superponer diferencia</button>',
      '    </div>',
      '    <div class="btn-group">',
      '      <label class="toggle-chip"><input type="checkbox" data-layer="fcol" checked /> Resaltar F invariantes</label>',
      '      <label class="toggle-chip"><input type="checkbox" data-layer="arrows" /> Sub-metateselas H₁</label>',
      '      <button type="button" class="btn btn-sm" data-action="chirality">Teselas vs Antiteselas</button>',
      '      <button type="button" class="btn btn-sm" data-role="center-cam">⌖ Centrar</button>',
      '    </div>',
      '  </div>',
      '  <div class="lab-grid">',
      '    <div class="canvas-stage">',
      '      <canvas class="lab-canvas" aria-label="Ambigüedad HTPF y rotación 120° de la metatesela H"></canvas>',
      '      <div class="canvas-hint">Compara la supertesela H original con su rotación de 120°: los azules (F) jamás cambian</div>',
      '    </div>',
      '    <aside class="lab-sidebar">',
      '      <h3>Sendero Autosimilar H/T/P</h3>',
      '      <div class="stat-box" data-role="diff-stats"></div>',
      '      <div class="stat-box" data-role="nfa-box"></div>',
      '    </aside>',
      '  </div>',
      '</div>'
    ].join('');

    const canvas = container.querySelector('canvas');
    const levelSel = container.querySelector('[data-role="amb-level"]');
    const modeBtns = Array.from(container.querySelectorAll('[data-amb]'));
    const chkF = container.querySelector('[data-layer="fcol"]');
    const chkArrows = container.querySelector('[data-layer="arrows"]');
    const chirBtn = container.querySelector('[data-action="chirality"]');
    const statsBox = container.querySelector('[data-role="diff-stats"]');
    const nfaBox = container.querySelector('[data-role="nfa-box"]');

    const state = {
      level: 2,
      mode: 'A',
      highlightF: true,
      showArrows: false,
      chiralityMode: false,
      nfaSide: 'F5',
      diff: null,
      initializedCam: false
    };

    const viewport = renderer.createViewport(canvas, {
      onRender: function () {
        viewport.clear();
        const d = state.diff;
        if (!d) return;

        function drawList(hats, isB, dimSame) {
          for (let i = 0; i < hats.length; i++) {
            const h = hats[i];
            if (dimSame && h.isSame && !isB) {
              viewport.drawHat(h.xf, {
                kind: h.baseKind,
                isReflected: h.isReflected,
                fill: (state.highlightF && h.isInvariantF) ? '#1e3a5f' : '#1e293b',
                stroke: '#475569',
                alpha: 0.45
              });
              continue;
            }
            if (dimSame && isB && h.isSame) continue;

            if (state.chiralityMode) {
              viewport.drawHat(h.xf, {
                kind: h.baseKind,
                isReflected: h.isReflected,
                colorMode: 'chirality',
                stroke: h.isVariablePath ? '#fef08a' : undefined,
                lineWidth: h.isVariablePath ? 2.0 : 0.9
              });
            } else {
              let fill = '#334155';
              let stroke = '#64748b';
              if (state.highlightF && h.isInvariantF) {
                fill = '#0284c7';
                stroke = '#bae6fd';
              } else if (h.isVariablePath) {
                fill = isB ? 'rgba(236, 72, 153, 0.78)' : 'rgba(245, 158, 11, 0.78)';
                stroke = '#ffffff';
              }
              viewport.drawHat(h.xf, {
                kind: h.baseKind,
                isReflected: h.isReflected,
                fill: fill,
                stroke: stroke,
                lineWidth: h.isVariablePath ? 1.8 : 0.85,
                alpha: dimSame && isB ? 0.72 : 0.94
              });
            }
          }
        }

        if (state.mode === 'A') {
          drawList(d.hatsA, false, false);
        } else if (state.mode === 'B') {
          drawList(d.hatsB, true, false);
        } else {
          drawList(d.hatsA, false, true);
          drawList(d.hatsB, true, true);
        }

        viewport.drawPolygon(d.outlineXY, { stroke: '#e2e8f0', lineWidth: 1.8, dashed: [5, 4] });

        if (state.showArrows && state.level === 1 && d.metaArrows) {
          for (let i = 0; i < d.metaArrows.length; i++) {
            const ma = d.metaArrows[i];
            viewport.drawPolygon(ma.outline, {
              stroke: ma.kind === 'F' ? '#38bdf8' : '#fbbf24',
              lineWidth: 1.3
            });
            const ang = state.mode === 'B' ? ma.angleB : ma.angleA;
            const tip = { x: ma.center.x + Math.cos(ang) * 1.4, y: ma.center.y + Math.sin(ang) * 1.4 };
            viewport.drawSegment(ma.center, tip, { stroke: '#ffffff', lineWidth: 2.0 });
          }
        }
      }
    });

    function renderNfaPanel() {
      const res = algo3.runNfaPruningAcrossWall(state.nfaSide);
      nfaBox.innerHTML = [
        '<h4>Poda de NFA sin transductor</h4>',
        '<div class="btn-group" style="margin-bottom:8px;">',
        '  <button type="button" class="btn btn-sm ' + (state.nfaSide === 'F5' ? 'active' : '') + '" data-nfa="F5">Desde (F,5)^∞</button>',
        '  <button type="button" class="btn btn-sm ' + (state.nfaSide === 'H7' ? 'active' : '') + '" data-nfa="H7">Desde (H,7)^∞</button>',
        '  <button type="button" class="btn btn-sm ' + (state.nfaSide === 'H8' ? 'active' : '') + '" data-nfa="H8">Desde (H,8)^∞</button>',
        '</div>',
        '<p><strong>Entrada fija:</strong> <code>' + escHtml(res.startSide) + '</code></p>',
        res.unique
          ? '<p style="color:#34d399"><strong>✓ Salida única:</strong> <code>' + escHtml(res.output) + '</code></p>'
          : '<p style="color:#fda4af"><strong>✗ 2 salidas válidas:</strong><br/><code>' + escHtml(res.branches[0]) + '</code><br/><code>' + escHtml(res.branches[1]) + '</code></p>',
        '<p class="muted-note">' + escHtml(res.explanation) + '</p>'
      ].join('');

      nfaBox.querySelectorAll('[data-nfa]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.nfaSide = b.getAttribute('data-nfa');
          renderNfaPanel();
        });
      });
    }

    function updateDiffStats() {
      const d = state.diff;
      const pct = ((100 * d.diffCount) / d.total).toFixed(1);
      statsBox.innerHTML = [
        '<h4>Cotejo exacto Z[ω] (H<sub>' + d.level + '</sub>)</h4>',
        '<div class="stat-row"><span>Sombreros totales</span><strong>' + d.total + '</strong></div>',
        '<div class="stat-row"><span>Idénticos (posición y reflejo)</span><strong style="color:#38bdf8">' + d.sameCount + '</strong></div>',
        '<div class="stat-row"><span>Que rotan / cambian</span><strong style="color:#fbbf24">' + d.diffCount + ' (' + pct + '%)</strong></div>',
        '<div class="stat-row"><span>Sombreros F diferentes</span><strong style="color:#34d399">' + d.diffFCount + ' / ' + d.sameFCount + '</strong></div>'
      ].join('');
    }

    function rebuild(fitCam) {
      state.diff = algo3.computeExactH120Diff(state.level);
      if (fitCam || !state.initializedCam) {
        viewport.fitWorldRect(state.diff.bounds, 0.88);
        state.initializedCam = true;
      } else {
        viewport.requestRender();
      }
      updateDiffStats();
    }

    levelSel.addEventListener('change', function () {
      state.level = Number(levelSel.value);
      rebuild(false);
    });
    modeBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.mode = btn.getAttribute('data-amb');
        modeBtns.forEach(function (b) { b.classList.toggle('active', b === btn); });
        viewport.requestRender();
      });
    });
    chkF.addEventListener('change', function () {
      state.highlightF = chkF.checked;
      viewport.requestRender();
    });
    chkArrows.addEventListener('change', function () {
      state.showArrows = chkArrows.checked;
      if (state.showArrows && state.level !== 1) {
        state.level = 1;
        levelSel.value = '1';
        rebuild(false);
      } else {
        viewport.requestRender();
      }
    });
    chirBtn.addEventListener('click', function () {
      state.chiralityMode = !state.chiralityMode;
      chirBtn.classList.toggle('active', state.chiralityMode);
      viewport.requestRender();
    });
    container.querySelector('[data-role="center-cam"]').addEventListener('click', function () {
      viewport.fitWorldRect(state.diff.bounds, 0.88);
    });

    rebuild(true);
    renderNfaPanel();
    return {
      setLevel: function (lv) {
        state.level = lv;
        levelSel.value = String(lv);
        rebuild(false);
      },
      setVariant: function (v) {
        state.mode = v;
        modeBtns.forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-amb') === v); });
        viewport.requestRender();
      },
      viewport: viewport
    };
  }

  // =========================================================================
  // Capítulo 10: Simetrías 3×/2× sin solapamiento, Aura 10-Hex y Autómatas
  // =========================================================================

  function mountSymmetryAndAutomataLab(container) {
    if (!container || !algo3 || !renderer) return null;

    container.innerHTML = [
      '<div class="lab-shell">',
      '  <div class="lab-toolbar">',
      '    <div class="btn-group">',
      '      <button type="button" class="btn btn-sm active" data-sym="threefoldA">Simetría 3× A (E,6)(G,2)</button>',
      '      <button type="button" class="btn btn-sm" data-sym="threefoldB">Simetría 3× B (G,2)(E,6)</button>',
      '      <button type="button" class="btn btn-sm" data-sym="twofold">Simetría 2× (G,4)^∞</button>',
      '      <button type="button" class="btn btn-sm" data-sym="auraA2">Aura 10-Hex (A,2)</button>',
      '      <button type="button" class="btn btn-sm" data-sym="auraE2">Aura 10-Hex (E,2)</button>',
      '    </div>',
      '    <div class="btn-group">',
      '      <label class="select-label">Escala:',
      '        <select class="select-sm" data-role="sym-level">',
      '          <option value="1">Nivel 1</option>',
      '          <option value="2" selected>Nivel 2</option>',
      '        </select>',
      '      </label>',
      '      <label class="toggle-chip"><input type="checkbox" data-layer="axes" checked /> Ejes y fronteras</label>',
      '      <button type="button" class="btn btn-sm" data-role="four-col">4 Colores</button>',
      '      <button type="button" class="btn btn-sm" data-action="chirality">Teselas vs Antiteselas</button>',
      '      <button type="button" class="btn btn-sm" data-role="center-cam">⌖ Centrar</button>',
      '    </div>',
      '  </div>',
      '  <div class="lab-grid">',
      '    <div class="canvas-stage">',
      '      <canvas class="lab-canvas" aria-label="Teselados simétricos y aura 10-Hex de The Hat"></canvas>',
      '      <div class="canvas-hint">Simetrías exactas sobre núcleos F con 0 solapamiento, o aura de etiquetas 10-Hex</div>',
      '    </div>',
      '    <aside class="lab-sidebar">',
      '      <h3>Simetrías y Autómatas</h3>',
      '      <div class="stat-box" data-role="sym-stats"></div>',
      '      <div class="stat-box" data-role="cycles-box"></div>',
      '      <div class="stat-box" data-role="inverse-box"></div>',
      '    </aside>',
      '  </div>',
      '</div>'
    ].join('');

    const canvas = container.querySelector('canvas');
    const symBtns = Array.from(container.querySelectorAll('[data-sym]'));
    const levelSel = container.querySelector('[data-role="sym-level"]');
    const chkAxes = container.querySelector('[data-layer="axes"]');
    const fourColBtn = container.querySelector('[data-role="four-col"]');
    const chirBtn = container.querySelector('[data-action="chirality"]');
    const statsBox = container.querySelector('[data-role="sym-stats"]');
    const cyclesBox = container.querySelector('[data-role="cycles-box"]');
    const inverseBox = container.querySelector('[data-role="inverse-box"]');

    const state = {
      mode: 'threefoldA',
      level: 2,
      showAxes: true,
      colorMode: 'default', // 'default' | 'fourcolor' | 'chirality'
      patch: null,
      fc: null,
      inverseStep: 2,
      aperiodicSeed: 1,
      initializedCam: false
    };

    const SECTOR_COLORS = [
      { fill: '#0284c7', stroke: '#bae6fd' },
      { fill: '#d97706', stroke: '#fef3c7' },
      { fill: '#059669', stroke: '#d1fae5' }
    ];

    const viewport = renderer.createViewport(canvas, {
      onRender: function () {
        viewport.clear();
        const p = state.patch;
        if (!p) return;

        for (let i = 0; i < p.tiles.length; i++) {
          const t = p.tiles[i];
          if (state.colorMode === 'chirality') {
            viewport.drawHat(t.xf, { kind: t.baseKind || 'F', isReflected: t.isReflected, colorMode: 'chirality' });
          } else if (state.colorMode === 'fourcolor' && state.fc) {
            const cObj = FOUR_COLORS[state.fc.colors[i] >= 0 ? state.fc.colors[i] : 0];
            viewport.drawHat(t.xf, { fill: cObj.fill, stroke: cObj.stroke, lineWidth: 0.9 });
          } else if (state.mode === 'auraA2' || state.mode === 'auraE2') {
            const st = HEX_AURA_COLORS[t.hexTag] || HEX_AURA_COLORS.A2;
            viewport.drawHat(t.xf, { fill: st.fill, stroke: st.stroke, lineWidth: t.inAura ? 1.5 : 0.85 });
          } else {
            const sc = SECTOR_COLORS[t.symmetrySector % 3];
            viewport.drawHat(t.xf, { fill: sc.fill, stroke: sc.stroke, lineWidth: 0.9, alpha: 0.92 });
          }
        }

        if (state.showAxes && p.sectorOutlines) {
          for (let s = 0; s < p.sectorOutlines.length; s++) {
            viewport.drawPolygon(p.sectorOutlines[s], { stroke: '#fef08a', lineWidth: 1.8, dashed: [6, 4] });
          }
          if (p.pivot) drawWorldDot(viewport, p.pivot, 5, '#ffffff', '#0b0d12');
        }
      }
    });

    function renderAutomataTools() {
      const cycData = algo3.findInfiniteWallCycles();
      const topCycles = cycData.cycles.slice(0, 4);
      const mc = cycData.multiCycleNode;
      let aperiodicSample = '';
      if (mc && mc.cycles.length >= 2) {
        const c0 = mc.cycles[0].inPeriod.join('');
        const c1 = mc.cycles[1].inPeriod.join('');
        aperiodicSample = (state.aperiodicSeed % 2 === 0)
          ? c0 + ' · ' + c1 + ' · ' + c0 + ' · ' + c0 + ' · ' + c1 + '…'
          : c1 + ' · ' + c0 + ' · ' + c1 + ' · ' + c1 + ' · ' + c0 + '…';
      }

      cyclesBox.innerHTML = [
        '<h4>Buscador automático de muros infinitos</h4>',
        '<p class="muted-note">Sin estados de aceptación quedan ' + cycData.nonAcceptingNodes + ' nodos; los ciclos encontrados forman ' + cycData.cycles.length + ' muros periódicos:</p>',
        '<ul class="mini-list">' + topCycles.map(function (c) {
          return '<li>Período ' + c.periodLength + ': <code>(' + c.inPeriod.join('') + ')^∞</code> → <code>(' + c.outPeriod.join('') + ')^∞</code>' +
            (c.isSymmetricMirror ? ' <em>(espejo)</em>' : '') + '</li>';
        }).join('') + '</ul>',
        mc ? '<div style="margin-top:6px;"><button type="button" class="btn btn-sm" data-aper>Intercalar ciclos en ' + escHtml(mc.node) + '</button><div class="muted-note" style="margin-top:4px;">Muro aperiódico: <code>' + escHtml(aperiodicSample) + '</code></div></div>' : ''
      ].join('');

      const aperBtn = cyclesBox.querySelector('[data-aper]');
      if (aperBtn) {
        aperBtn.addEventListener('click', function () {
          state.aperiodicSeed++;
          renderAutomataTools();
        });
      }

      const inv = algo3.refineCoordinateDfa(state.inverseStep);
      inverseBox.innerHTML = [
        '<h4>Buscador inverso (parche → coordenada)</h4>',
        '<div class="btn-group" style="margin-bottom:6px;">',
        '  <button type="button" class="btn btn-sm" data-inv="prev">◀ Paso</button>',
        '  <button type="button" class="btn btn-sm" data-inv="next">Avanzar paso ▶</button>',
        '</div>',
        '<p>Pasos observados (' + inv.stepCount + '/4): <code>' + escHtml(inv.activeInputs.join(' → ') || 'ε') + '</code></p>',
        '<p>Vecino deducido: <code>' + escHtml(inv.emittedNeighbor) + '</code> · Estados candidatos: <strong>' + inv.candidatePathsInDfa + '</strong> ' +
          (inv.accepted ? '<span style="color:#34d399">(¡Coordenada fijada!)</span>' : '') + '</p>'
      ].join('');

      inverseBox.querySelector('[data-inv="prev"]').addEventListener('click', function () {
        state.inverseStep = Math.max(0, state.inverseStep - 1);
        renderAutomataTools();
      });
      inverseBox.querySelector('[data-inv="next"]').addEventListener('click', function () {
        state.inverseStep = Math.min(4, state.inverseStep + 1);
        renderAutomataTools();
      });
    }

    function rebuild(fitCam) {
      if (state.mode === 'auraA2' || state.mode === 'auraE2') {
        state.patch = algo3.generate10HexAuraPatch(state.mode === 'auraE2' ? 'E2' : 'A2');
      } else {
        state.patch = algo3.generateSymmetricHatPatch(state.mode, state.level);
      }
      state.fc = algo3.computeHatFourColouring(state.patch.tiles);

      if (fitCam || !state.initializedCam) {
        viewport.fitWorldRect(state.patch.bounds, 0.88);
        state.initializedCam = true;
      } else {
        viewport.requestRender();
      }

      const p = state.patch;
      if (p.regionsLabel) {
        statsBox.innerHTML = [
          '<h4>Aura del sistema 10-Hex</h4>',
          '<p>' + escHtml(p.regionsLabel) + '</p>',
          '<p class="muted-note">Los sombreros resaltados alrededor del sendero variable mantienen la misma forma geométrica pero cambian de etiqueta hexadecimal para romper la ambigüedad en la frontera.</p>'
        ].join('');
      } else {
        statsBox.innerHTML = [
          '<h4>Parche simétrico ' + p.fold + '× (niv. ' + p.level + ')</h4>',
          '<div class="stat-row"><span>Sombreros sin solape</span><strong>' + p.tiles.length + '</strong></div>',
          '<div class="stat-row"><span>Cometas solapadas</span><strong style="color:#34d399">' + p.kiteOverlaps + '</strong></div>',
          '<p class="muted-note">Cada copia rotada de F encaja exactamente en la grilla [3.4.6.4] alrededor del pivote blanco.</p>'
        ].join('');
      }
    }

    symBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.mode = btn.getAttribute('data-sym');
        symBtns.forEach(function (b) { b.classList.toggle('active', b === btn); });
        rebuild(false);
      });
    });

    levelSel.addEventListener('change', function () {
      state.level = Number(levelSel.value);
      rebuild(false);
    });
    chkAxes.addEventListener('change', function () {
      state.showAxes = chkAxes.checked;
      viewport.requestRender();
    });
    fourColBtn.addEventListener('click', function () {
      state.colorMode = state.colorMode === 'fourcolor' ? 'default' : 'fourcolor';
      fourColBtn.classList.toggle('active', state.colorMode === 'fourcolor');
      chirBtn.classList.remove('active');
      viewport.requestRender();
    });
    chirBtn.addEventListener('click', function () {
      state.colorMode = state.colorMode === 'chirality' ? 'default' : 'chirality';
      chirBtn.classList.toggle('active', state.colorMode === 'chirality');
      fourColBtn.classList.remove('active');
      viewport.requestRender();
    });
    container.querySelector('[data-role="center-cam"]').addEventListener('click', function () {
      viewport.fitWorldRect(state.patch.bounds, 0.88);
    });

    rebuild(true);
    renderAutomataTools();
    return {
      setMode: function (m) {
        state.mode = m;
        symBtns.forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-sym') === m); });
        rebuild(false);
      },
      viewport: viewport
    };
  }

  ns.algo3View = {
    mountFourColorLab: mountFourColorLab,
    mountInfiniteWallLab: mountInfiniteWallLab,
    mountTransducerWorkbench: mountTransducerWorkbench,
    mountHtpfAmbiguityLab: mountHtpfAmbiguityLab,
    mountSymmetryAndAutomataLab: mountSymmetryAndAutomataLab
  };
})(typeof window !== 'undefined' ? window : globalThis);
