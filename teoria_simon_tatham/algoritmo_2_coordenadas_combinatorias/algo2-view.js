/**
 * @fileoverview Vistas gráficas interactivas para Coordenadas Combinatorias (Cap. 3) y Algoritmo 2 (Cap. 5).
 */
(function (globalScope) {
  'use strict';

  const ns = (globalScope.TathamHat = globalScope.TathamHat || {});

  /**
   * Capítulo 3: Inspector y editor en vivo de Coordenadas Combinatorias.
   * @param {HTMLElement} container
   */
  function mountCoordinateInspector(container) {
    const algo2 = ns.algo2;
    const renderer = ns.renderer;
    const htpf = ns.htpf;
    const palette = ns.palette;

    container.innerHTML = [
      '<div class="lab-shell">',
      '  <div class="lab-toolbar">',
      '    <div class="btn-group">',
      '      <label class="select-label">Parche raíz:',
      '        <select class="select-sm" data-root-kind>',
      '          <option value="H" selected>H</option>',
      '          <option value="P">P</option>',
      '          <option value="F">F</option>',
      '        </select>',
      '      </label>',
      '      <label class="select-label">Profundidad:',
      '        <select class="select-sm" data-root-level>',
      '          <option value="2" selected>Nivel 2 (169 Hats en H₂)</option>',
      '          <option value="3">Nivel 3 (1.156 Hats en H₃)</option>',
      '        </select>',
      '      </label>',
      '    </div>',
      '    <div class="btn-group">',
      '      <label class="toggle-chip"><input type="checkbox" data-layer="meta" checked /> Mostrar todos los ancestros</label>',
      '      <label class="toggle-chip"><input type="checkbox" data-layer="kites" /> Grilla Cometas</label>',
      '      <label class="toggle-chip"><input type="checkbox" data-layer="hex" /> Grilla Hex</label>',
      '      <button type="button" class="btn btn-sm" data-action="toggle-chirality" title="Diferenciar Teselas normales vs Antiteselas reflejadas">Teselas vs Antiteselas</button>',
      '      <button type="button" class="btn btn-sm" data-action="center-cam" title="Recentrar vista">⌖ Centrar</button>',
      '    </div>',
      '  </div>',
      '  <div class="lab-grid">',
      '    <div class="canvas-stage">',
      '      <canvas class="lab-canvas" aria-label="Inspector de coordenadas combinatorias"></canvas>',
      '      <div class="canvas-hint">Hacé clic en cualquier tesela The Hat para ver y editar su coordenada combinatoria</div>',
      '    </div>',
      '    <aside class="lab-sidebar">',
      '      <h3>Coordenada Combinatoria</h3>',
      '      <div class="coord-editor" data-coord-editor></div>',
      '      <div class="stat-box" data-ancestors-box></div>',
      '      <div class="stat-box" data-alias-box></div>',
      '    </aside>',
      '  </div>',
      '</div>'
    ].join('');

    const canvas = container.querySelector('canvas');
    const editorEl = container.querySelector('[data-coord-editor]');
    const ancBox = container.querySelector('[data-ancestors-box]');
    const aliasBox = container.querySelector('[data-alias-box]');
    const kindSel = container.querySelector('[data-root-kind]');
    const levelSel = container.querySelector('[data-root-level]');
    const chiralityBtn = container.querySelector('[data-action="toggle-chirality"]');

    let patch = null;
    let selectedTile = null;
    let hoveredTile = null;
    let showAncestors = true;
    let showKites = false;
    let showHex = false;
    let colorMode = 'htpf';
    let adjustedNotice = '';

    const viewport = renderer.createViewport(canvas, {
      onRender: function () {
        viewport.clear();
        if (!patch) return;
        const b = viewport.getWorldBounds();
        if (showHex) viewport.drawHexGrid(b);
        if (showKites) viewport.drawKiteGrid(b);

        for (let i = 0; i < patch.tiles.length; i++) {
          const t = patch.tiles[i];
          const isSelected = selectedTile && selectedTile.id === t.id;
          const isHovered = hoveredTile && hoveredTile.id === t.id;
          viewport.drawHat(t.xf, {
            kind: t.baseKind,
            isReflected: t.isReflected,
            colorMode: colorMode,
            alpha: selectedTile ? (isSelected ? 1 : 0.68) : 0.92,
            stroke: isSelected ? '#ffffff' : isHovered ? '#38bdf8' : undefined,
            lineWidth: isSelected ? 3.0 : isHovered ? 2.1 : 1.0,
            showKites: isSelected,
            showKiteIndices: isSelected
          });
        }

        // Resaltar polígonos ancestros anidados de la tesela seleccionada
        if (selectedTile && showAncestors) {
          for (let ai = 0; ai < selectedTile.ancestors.length; ai++) {
            const anc = selectedTile.ancestors[ai];
            const st = palette.getMetatileLevelStyle(anc.level);
            viewport.drawPolygon(anc.shapeXY, {
              stroke: st.stroke,
              lineWidth: 2.2 + anc.level * 0.7,
              fill: anc.level === 0 ? 'rgba(56, 189, 248, 0.14)' : null
            });
          }
          // Re-dibujar la tesela seleccionada encima con halo brillante
          viewport.drawHat(selectedTile.xf, {
            kind: selectedTile.baseKind,
            isReflected: selectedTile.isReflected,
            colorMode: colorMode,
            stroke: '#ffffff',
            lineWidth: 3.0,
            showKites: true,
            showKiteIndices: true,
            label: selectedTile.label
          });
        }
      },
      onHoverWorld: function (worldPt) {
        if (!patch) return;
        let hit = null;
        if (worldPt) {
          for (let i = 0; i < patch.tiles.length; i++) {
            if (htpf.pointInPoly(worldPt, patch.tiles[i].poly)) {
              hit = patch.tiles[i];
              break;
            }
          }
        }
        if ((hit ? hit.id : -1) !== (hoveredTile ? hoveredTile.id : -1)) {
          hoveredTile = hit;
          viewport.requestRender();
        }
      },
      onClickWorld: function (worldPt) {
        if (!patch || !worldPt) return;
        for (let i = 0; i < patch.tiles.length; i++) {
          if (htpf.pointInPoly(worldPt, patch.tiles[i].poly)) {
            selectedTile = patch.tiles[i];
            adjustedNotice = '';
            renderInspector();
            viewport.requestRender();
            break;
          }
        }
      }
    });

    function renderInspector() {
      if (!selectedTile) return;
      const t = selectedTile;

      // Editor interactivo por cada nivel de la coordenada combinatoria
      const slotsHtml = [];
      for (let i = 0; i < t.indices.length; i++) {
        const isHatSlot = i === t.indices.length - 1;
        const ancParent = t.ancestors[i];
        const nextAnc = !isHatSlot ? t.ancestors[i + 1] : null;
        const maxVal = isHatSlot ? t.hatSiblingCount - 1 : nextAnc.siblingCount - 1;
        const lvNum = isHatSlot ? 'Hat' : 'Niv.' + nextAnc.level;
        const curKind = isHatSlot ? t.label : nextAnc.kind;
        const color = isHatSlot ? '#38bdf8' : palette.getMetatileLevelStyle(nextAnc.level).stroke;

        slotsHtml.push(
          '<div class="coord-slot" style="border-left: 3px solid ' + color + '">' +
          '  <div class="slot-meta"><span>' + lvNum + '</span><strong>' + curKind + '</strong></div>' +
          '  <div class="slot-ctrl">' +
          '    <button type="button" class="btn-mini" data-slot-delta="-1" data-slot-pos="' + i + '">−</button>' +
          '    <code>' + t.indices[i] + '/' + maxVal + '</code>' +
          '    <button type="button" class="btn-mini" data-slot-delta="1" data-slot-pos="' + i + '">+</button>' +
          '  </div>' +
          '</div>'
        );
      }

      editorEl.innerHTML = [
        '<div class="coord-string"><code>[' + t.rootKind + t.rootLevel + ' → ' + t.indices.join(' → ') + ']</code></div>',
        adjustedNotice ? '<div class="notice-pill">' + adjustedNotice + '</div>' : '',
        '<div class="coord-slots">' + slotsHtml.join('') + '</div>'
      ].join('');

      // Árbol visual de ancestros
      ancBox.innerHTML = [
        '<div><strong>Ruta jerárquica exacta (cero coma flotante):</strong></div>',
        '<div class="anc-chain">' + t.ancestors.map(function (a) {
          const st = palette.getMetatileLevelStyle(a.level);
          return '<div class="anc-item"><span class="dot" style="background:' + st.stroke + '"></span>' +
            '<code>' + a.kind + '<sub>' + a.level + '</sub></code> (hijo #' + a.slotIdx + ' de ' + a.siblingCount + ')</div>';
        }).join('') +
        '<div class="anc-item"><span class="dot" style="background:#ffffff"></span><code>The Hat #' + t.hatIdx + '</code> (' +
        (t.isReflected ? 'antitesela reflejada' : 'orientación normal') + ')</div></div>'
      ].join('');

      // No-unicidad en bordes solapados
      if (t.aliases.length > 0) {
        aliasBox.innerHTML = [
          '<div><strong>No-unicidad detectada (borde solapado):</strong></div>',
          '<p class="muted small">En el sistema solapado de Tatham (<code>13/7/11/11</code>), esta misma tesela física pertenece a <code>' + t.aliases.length + '</code> padres de Nivel 1:</p>',
          '<div class="small-list">' + t.aliases.map(function (al) {
            return '<div><code>' + al.text + '</code></div>';
          }).join('') + '</div>'
        ].join('');
      } else {
        aliasBox.innerHTML = '<div><strong>Tesela interior de Nivel 1:</strong></div><p class="muted small">Su padre de Nivel 0 aparece en una única metatesela de Nivel 1 dentro del parche (hacé clic en teselas cercanas al borde de una metatesela rosa para ver alias solapados).</p>';
      }
    }

    function buildPatch(fitCam) {
      patch = algo2.createCoordinatePatch({
        rootKind: kindSel.value,
        rootLevel: parseInt(levelSel.value, 10) || 2
      });
      selectedTile = patch.tiles[Math.floor(patch.tiles.length * 0.35)] || patch.tiles[0];
      adjustedNotice = '';
      renderInspector();
      if (fitCam) viewport.fitWorldRect(patch.rootBounds, 0.88);
      else viewport.requestRender();
    }

    container.addEventListener('click', function (evt) {
      const actBtn = evt.target.closest('[data-action]');
      if (actBtn) {
        const action = actBtn.getAttribute('data-action');
        if (action === 'toggle-chirality') {
          colorMode = colorMode === 'chirality' ? 'htpf' : 'chirality';
          if (chiralityBtn) chiralityBtn.classList.toggle('active', colorMode === 'chirality');
          viewport.requestRender();
        } else if (action === 'center-cam' && patch) {
          viewport.fitWorldRect(patch.rootBounds, 0.88);
        }
        return;
      }
      const btn = evt.target.closest('[data-slot-delta]');
      if (!btn || !selectedTile) return;
      const pos = parseInt(btn.getAttribute('data-slot-pos'), 10);
      const delta = parseInt(btn.getAttribute('data-slot-delta'), 10);
      const nextIndices = selectedTile.indices.slice();
      nextIndices[pos] += delta;
      const res = patch.resolveEditedIndices(nextIndices);
      selectedTile = res.tile;
      adjustedNotice = res.wasAdjusted ? 'Sub-índice ajustado automáticamente al rango válido del nuevo padre.' : '';
      renderInspector();
      viewport.requestRender();
    });

    container.addEventListener('change', function (evt) {
      if (evt.target === kindSel || evt.target === levelSel) {
        buildPatch(false);
        return;
      }
      const layer = evt.target.getAttribute('data-layer');
      if (layer === 'meta') showAncestors = evt.target.checked;
      if (layer === 'kites') showKites = evt.target.checked;
      if (layer === 'hex') showHex = evt.target.checked;
      viewport.requestRender();
    });

    buildPatch(true);
    return {
      viewport,
      getPatch: function () { return patch; },
      selectTileIndex: function (idx) {
        if (patch && patch.tiles[idx]) {
          selectedTile = patch.tiles[idx];
          renderInspector();
          viewport.requestRender();
        }
      }
    };
  }

  /**
   * Capítulo 5: Explorador "Caminante Infinito" del Algoritmo 2.
   * @param {HTMLElement} container
   */
  function mountInfiniteWalker(container) {
    const algo2 = ns.algo2;
    const renderer = ns.renderer;
    const htpf = ns.htpf;
    const palette = ns.palette;

    container.innerHTML = [
      '<div class="lab-shell">',
      '  <div class="lab-toolbar">',
      '    <div class="btn-group">',
      '      <button type="button" class="btn btn-primary" data-action="step-random">Paso aleatorio (+1 Hat)</button>',
      '      <button type="button" class="btn" data-action="ring">Expandir anillo vecino</button>',
      '      <button type="button" class="btn" data-action="reset">Reiniciar a 1 tesela</button>',
      '      <button type="button" class="btn" data-action="new-seed">Nueva semilla</button>',
      '    </div>',
      '    <div class="btn-group">',
      '      <label class="toggle-chip highlight-chip"><input type="checkbox" data-pan-fill /> Pan continuo infinito</label>',
      '      <label class="toggle-chip"><input type="checkbox" data-layer="kites" checked /> Cometas</label>',
      '      <label class="toggle-chip"><input type="checkbox" data-layer="hex" /> Grilla Hex</label>',
      '      <button type="button" class="btn btn-sm" data-action="toggle-chirality" title="Diferenciar Teselas normales vs Antiteselas reflejadas">Teselas vs Antiteselas</button>',
      '      <button type="button" class="btn btn-sm" data-action="center-cam" title="Recentrar vista">⌖ Centrar</button>',
      '    </div>',
      '  </div>',
      '  <div class="lab-grid">',
      '    <div class="canvas-stage">',
      '      <canvas class="lab-canvas" aria-label="Caminante infinito del Algoritmo 2"></canvas>',
      '      <div class="canvas-hint" data-hint></div>',
      '    </div>',
      '    <aside class="lab-sidebar">',
      '      <h3>Traza Combinatoria en Vivo</h3>',
      '      <div class="stat-box" data-walker-stats></div>',
      '      <div class="trace-box" data-trace-box></div>',
      '    </aside>',
      '  </div>',
      '</div>'
    ].join('');

    const canvas = container.querySelector('canvas');
    const hintEl = container.querySelector('[data-hint]');
    const statsBox = container.querySelector('[data-walker-stats]');
    const traceBox = container.querySelector('[data-trace-box]');
    const panFillToggle = container.querySelector('[data-pan-fill]');
    const chiralityBtn = container.querySelector('[data-action="toggle-chirality"]');

    let seed = 88081;
    let walker = null;
    let exposedEdges = [];
    let hoveredEdge = null;
    let showKites = true;
    let showHex = false;
    let colorMode = 'htpf';
    let continuousPanFill = false;

    function refreshWalkerState() {
      exposedEdges = walker.getExposedBoundaryEdges();
      const s = walker.getStats();
      statsBox.innerHTML = [
        '<div><strong>Teselas descubiertas:</strong> <code>' + s.hatCount + '</code> (<code>' + s.kiteCount + '</code> cometas)</div>',
        '<div><strong>Altura de raíz inventada:</strong> <code>' + s.sharedRootHeight + ' niveles</code></div>',
        '<div><strong>Cadena raíz superior:</strong> <code class="mono-wrap">' + s.sharedRootChain + '</code></div>'
      ].join('');

      const tr = walker.getLastTrace();
      if (!tr) {
        traceBox.innerHTML = [
          '<div class="trace-empty">',
          '  <strong>Inicio desde 1 sola tesela The Hat</strong>',
          '  <p class="muted small">Hacé clic sobre cualquier arista azul brillante (o presioná <em>Paso aleatorio</em>) para cruzar por <code>kitemap</code> / <code>metamap</code> e inventar padres solo cuando haga falta.</p>',
          '</div>'
        ].join('');
      } else {
        const inventedHtml = tr.inventedParents.length > 0
          ? '<div class="invented-alert"><strong>¡Padre superior inventado al vuelo!</strong>' +
            tr.inventedParents.map(function (inv) {
              return '<div>Nivel <code>' + inv.newTopLevel + '</code>: <code>' + inv.childKind + '</code> es hijo #' +
                inv.slotIdx + ' de <code>' + inv.parentKind + '</code> (peso ' + inv.weightPct + '%)</div>';
            }).join('') + '</div>'
          : '<div class="ok-note">Resuelto dentro de la jerarquía existente (no hizo falta inventar raíz nueva).</div>';

        const rewriteHtml = tr.metamapRewrites.length > 0
          ? '<div><strong>Reescrituras <code>metamap</code> (' + tr.metamapRewrites.length + '):</strong><div class="small-list">' +
            tr.metamapRewrites.slice(0, 5).map(function (rw) {
              return '<div>Niv.' + rw.level + ' (' + rw.parentKind + '): <code>' + rw.from + ' → ' + rw.to + '</code></div>';
            }).join('') + (tr.metamapRewrites.length > 5 ? '<div>…</div>' : '') + '</div></div>'
          : '<div><strong>Paso directo en <code>kitemap</code></strong> (sin reescrituras <code>metamap</code>).</div>';

        traceBox.innerHTML = [
          '<div><strong>Paso #' + tr.stepNumber + ':</strong> Hat <code>#' + tr.fromHatId + '</code> (k' + tr.kiteIdx + '·e' + tr.kiteEdge + ') → Hat <code>#' + tr.toHatId + '</code></div>',
          inventedHtml,
          '<div class="coord-diff">',
          '  <div><span class="muted">Antes:</span> <code class="mono-wrap">' + tr.coordBefore + '</code></div>',
          '  <div><span class="muted">Después:</span> <code class="mono-wrap">' + tr.coordAfter + '</code></div>',
          '</div>',
          rewriteHtml
        ].join('');
      }

      hintEl.textContent = continuousPanFill
        ? 'Modo Pan Infinito activo: arrastrá o alejá el mapa para generar teselas bajo demanda'
        : 'Hacé clic en cualquier borde azul celeste para caminar hacia ese vecino (' + exposedEdges.length + ' bordes libres)';
    }

    const viewport = renderer.createViewport(canvas, {
      minScale: 5,
      maxScale: 90,
      onCameraChange: function (bounds) {
        if (continuousPanFill && walker) {
          const added = walker.fillViewport(bounds, 45);
          if (added > 0) {
            refreshWalkerState();
            viewport.requestRender();
          }
        }
      },
      onRender: function () {
        viewport.clear();
        if (!walker) return;
        const b = viewport.getWorldBounds();
        if (showHex) viewport.drawHexGrid(b);
        if (showKites && !continuousPanFill) viewport.drawKiteGrid(b);

        const lastTrace = walker.getLastTrace();
        const latestHatId = lastTrace ? lastTrace.toHatId : 0;

        for (let i = 0; i < walker.hats.length; i++) {
          const h = walker.hats[i];
          const isLatest = h.id === latestHatId;
          viewport.drawHat(h.xf, {
            kind: h.baseKind,
            isReflected: h.isReflected,
            colorMode: colorMode,
            showKites: showKites && walker.hats.length <= 160,
            showKiteIndices: walker.hats.length <= 3,
            stroke: isLatest ? '#ffffff' : undefined,
            lineWidth: isLatest ? 2.6 : 1.15,
            label: walker.hats.length <= 60 ? '#' + h.id : null
          });
        }

        // Dibujar aristas frontera clicables (ocultas si hay muchísimas teselas en pan masivo para mantener nitidez)
        if (walker.hats.length <= 160 || !continuousPanFill) {
          for (let ei = 0; ei < exposedEdges.length; ei++) {
            const e = exposedEdges[ei];
            const isHov = hoveredEdge && hoveredEdge.hatId === e.hatId && hoveredEdge.boundaryIdx === e.boundaryIdx;
            viewport.drawSegment(e.aXY, e.bXY, {
              stroke: isHov ? '#facc15' : palette.GRIDS.ghostStroke,
              lineWidth: isHov ? 5.2 : 3.0
            });
          }
        }
      },
      onHoverWorld: function (worldPt) {
        if (!worldPt || exposedEdges.length === 0) {
          if (hoveredEdge) {
            hoveredEdge = null;
            viewport.requestRender();
          }
          return;
        }
        const hit = findClosestEdge(worldPt);
        const changed = (hit ? hit.hatId + ':' + hit.boundaryIdx : '') !==
          (hoveredEdge ? hoveredEdge.hatId + ':' + hoveredEdge.boundaryIdx : '');
        if (changed) {
          hoveredEdge = hit;
          canvas.style.cursor = hit ? 'pointer' : 'grab';
          viewport.requestRender();
        }
      },
      onClickWorld: function (worldPt) {
        if (!worldPt || exposedEdges.length === 0) return;
        const hit = findClosestEdge(worldPt);
        if (!hit) return;
        walker.stepAcrossBoundary(hit.hatId, hit.boundaryIdx);
        hoveredEdge = null;
        refreshWalkerState();
        viewport.requestRender();
      }
    });

    function distToSegment(p, a, b) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      if (len2 <= 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
      return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
    }

    function findClosestEdge(worldPt) {
      const threshold = Math.max(0.28, 14 / viewport.camera.scale);
      let best = null;
      let bestDist = threshold;
      for (let i = 0; i < exposedEdges.length; i++) {
        const e = exposedEdges[i];
        const d = distToSegment(worldPt, e.aXY, e.bXY);
        if (d < bestDist) {
          bestDist = d;
          best = e;
        }
      }
      return best;
    }

    function resetWalker(fitCam) {
      walker = algo2.createInfiniteWalker({ seed: seed, initialKind: 'H' });
      hoveredEdge = null;
      if (fitCam) {
        viewport.fitWorldRect({ minX: -7, maxX: 9, minY: -7, maxY: 7 }, 0.85);
      }
      if (continuousPanFill) {
        walker.fillViewport(viewport.getWorldBounds(), 60);
      }
      refreshWalkerState();
      viewport.requestRender();
    }

    container.addEventListener('click', function (evt) {
      const btn = evt.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.getAttribute('data-action');
      if (action === 'step-random') {
        if (exposedEdges.length > 0) {
          const e = exposedEdges[(walker.hats.length * 7 + walker.sharedRoot.length * 3) % exposedEdges.length];
          walker.stepAcrossBoundary(e.hatId, e.boundaryIdx);
          refreshWalkerState();
          viewport.requestRender();
        }
      } else if (action === 'ring') {
        const snapshot = exposedEdges.slice();
        for (let i = 0; i < snapshot.length; i++) {
          const e = snapshot[i];
          walker.stepAcrossBoundary(e.hatId, e.boundaryIdx);
        }
        refreshWalkerState();
        viewport.requestRender();
      } else if (action === 'reset') {
        resetWalker(false);
      } else if (action === 'new-seed') {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        resetWalker(false);
      } else if (action === 'toggle-chirality') {
        colorMode = colorMode === 'chirality' ? 'htpf' : 'chirality';
        if (chiralityBtn) chiralityBtn.classList.toggle('active', colorMode === 'chirality');
        viewport.requestRender();
      } else if (action === 'center-cam') {
        viewport.fitWorldRect({ minX: -7, maxX: 9, minY: -7, maxY: 7 }, 0.85);
      }
    });

    container.addEventListener('change', function (evt) {
      if (evt.target === panFillToggle) {
        continuousPanFill = panFillToggle.checked;
        if (continuousPanFill) {
          walker.fillViewport(viewport.getWorldBounds(), 80);
        }
        refreshWalkerState();
        viewport.requestRender();
        return;
      }
      const layer = evt.target.getAttribute('data-layer');
      if (layer === 'kites') showKites = evt.target.checked;
      if (layer === 'hex') showHex = evt.target.checked;
      viewport.requestRender();
    });

    resetWalker(true);
    return {
      viewport,
      getWalker: function () { return walker; },
      stepBoundary: function (hatId, bIdx) {
        const r = walker.stepAcrossBoundary(hatId, bIdx);
        refreshWalkerState();
        viewport.requestRender();
        return r;
      }
    };
  }

  const api = {
    mountCoordinateInspector,
    mountInfiniteWalker
  };
  ns.algo2View = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
