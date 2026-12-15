/**
 * @fileoverview Explorador gráfico de anatomía de The Hat (13 lados / 8 cometas) y sustitución HTPF.
 */
(function (globalScope) {
  'use strict';

  const ns = (globalScope.TathamHat = globalScope.TathamHat || {});

  /**
   * Monta el laboratorio interactivo del Capítulo 2 sobre los módulos de common/.
   * @param {HTMLElement} container
   */
  function mountAnatomyExplorer(container) {
    const grid = ns.grid;
    const htpf = ns.htpf;
    const palette = ns.palette;
    const renderer = ns.renderer;

    container.innerHTML = [
      '<div class="lab-shell">',
      '  <div class="lab-toolbar">',
      '    <div class="btn-group" role="tablist">',
      '      <button type="button" class="btn btn-tab active" data-mode="anatomy">1. Polígono y 8 Cometas</button>',
      '      <button type="button" class="btn btn-tab" data-mode="substitution">2. Sustitución H, T, P, F</button>',
      '    </div>',
      '    <div class="btn-group">',
      '      <label class="toggle-chip"><input type="checkbox" data-layer="hex" checked /> Grilla Hex</label>',
      '      <label class="toggle-chip"><input type="checkbox" data-layer="kites" checked /> Grilla Cometas</label>',
      '      <label class="toggle-chip"><input type="checkbox" data-layer="meta" checked /> Grillas HTPF</label>',
      '      <button type="button" class="btn btn-sm" data-action="toggle-chirality" title="Diferenciar Teselas normales vs Antiteselas reflejadas">Teselas vs Antiteselas</button>',
      '      <select class="select-sm" data-color-mode>',
      '        <option value="htpf">Colores HTPF</option>',
      '        <option value="chirality">Quiralidad (Normal / Reflejada)</option>',
      '        <option value="classic">Monocromo clásico</option>',
      '      </select>',
      '      <button type="button" class="btn btn-sm" data-action="center-cam" title="Recentrar vista">⌖ Centrar</button>',
      '    </div>',
      '  </div>',
      '  <div class="lab-grid">',
      '    <div class="canvas-stage">',
      '      <canvas class="lab-canvas" aria-label="Explorador de anatomía y sustitución HTPF"></canvas>',
      '      <div class="canvas-hint" data-hint></div>',
      '    </div>',
      '    <aside class="lab-sidebar">',
      '      <div class="sidebar-section" data-panel="anatomy"></div>',
      '      <div class="sidebar-section hidden" data-panel="substitution"></div>',
      '    </aside>',
      '  </div>',
      '</div>'
    ].join('');

    const canvas = container.querySelector('canvas');
    const hintEl = container.querySelector('[data-hint]');
    const anatomyPanel = container.querySelector('[data-panel="anatomy"]');
    const substPanel = container.querySelector('[data-panel="substitution"]');
    const chiralityBtn = container.querySelector('[data-action="toggle-chirality"]');
    const colorModeSelect = container.querySelector('[data-color-mode]');

    const state = {
      mode: 'anatomy',
      showHex: true,
      showKites: true,
      showMeta: true,
      colorMode: 'htpf',
      // Estado de anatomía
      reflectedHat: false,
      selectedKiteIdx: 0,
      showEdgeLengths: true,
      // Estado de sustitución interactiva
      rootKind: 'H',
      rootLevel: 2,
      overlapMode: false,
      expandedNodes: new Set(['root']),
      selectedNodeKey: null,
      hoveredNodeKey: null,
      renderedMetas: [],
      renderedOverlapKids: []
    };

    function getAnatomyHatXf() {
      return state.reflectedHat
        ? { rot: 0, refl: 1, tx: 2, ty: 0 }
        : grid.IDENT_XF;
    }

    function fitAnatomyCamera() {
      const poly = htpf.getHatPolygonXY(getAnatomyHatXf());
      const b = viewport.computePolyBounds(poly);
      viewport.fitWorldRect({
        minX: b.minX - 1.2,
        maxX: b.maxX + 1.2,
        minY: b.minY - 1.2,
        maxY: b.maxY + 1.2
      }, 0.88);
    }

    function fitSubstitutionCamera() {
      const rootNode = htpf.getDisjointLevel(state.rootLevel)[state.rootKind];
      const b = viewport.computePolyBounds(rootNode.shapeXY);
      const pad = Math.max(2, (b.maxX - b.minX) * 0.12);
      viewport.fitWorldRect({
        minX: b.minX - pad,
        maxX: b.maxX + pad,
        minY: b.minY - pad,
        maxY: b.maxY + pad
      }, 0.88);
    }

    function collectLeavesUnder(node, xf, outHats) {
      if (node.level === 0) {
        for (let i = 0; i < node.hats.length; i++) {
          const h = node.hats[i];
          const totalXf = grid.composeTransform(xf, h.xf);
          outHats.push({
            xf: totalXf,
            kind: node.kind,
            isReflected: totalXf.refl === 1,
            label: h.label
          });
        }
        return;
      }
      for (let i = 0; i < node.children.length; i++) {
        const ch = node.children[i];
        collectLeavesUnder(ch.node, grid.composeTransform(xf, ch.xf), outHats);
      }
    }

    function drawMetatileFill(shapeXY, xf, kind, alpha) {
      const aff = grid.xfToAffine(xf);
      const pts = shapeXY.map(function (p) { return htpf.transPt(aff, p); });
      const info = palette.getKindInfo(kind);
      viewport.drawPolygon(pts, {
        fill: info.badgeBg,
        stroke: info.accent,
        lineWidth: 1.6
      });
      if (alpha && alpha < 1) {
        // Borde adicional sutil para profundidad
      }
    }

    function renderAnatomyScene() {
      viewport.clear();
      const bounds = viewport.getWorldBounds();
      if (state.showHex) viewport.drawHexGrid(bounds);
      if (state.showKites) viewport.drawKiteGrid(bounds);

      const xf = getAnatomyHatXf();
      viewport.drawHat(xf, {
        kind: 'H',
        isReflected: state.reflectedHat,
        colorMode: state.colorMode,
        showKites: true,
        showKiteIndices: true,
        selectedKiteIdx: state.selectedKiteIdx,
        lineWidth: 2.6
      });

      if (state.showEdgeLengths) {
        const segs = htpf.HAT_BOUNDARY_SEGMENTS;
        for (let i = 0; i < segs.length; i++) {
          const seg = segs[i];
          const a = grid.eisToXY(grid.applyTransform(xf, seg.aEis));
          const b = grid.eisToXY(grid.applyTransform(xf, seg.bEis));
          const mx = (a.x + b.x) * 0.5;
          const my = (a.y + b.y) * 0.5;
          const isShort = seg.isShort;
          viewport.drawSegment(a, b, {
            stroke: isShort ? '#facc15' : '#38bdf8',
            lineWidth: isShort ? 3.2 : 2.2
          });
          viewport.drawWorldText({ x: mx, y: my }, isShort ? '1' : '√3', {
            color: isShort ? '#fef08a' : '#bae6fd',
            font: '700 10px ui-monospace, monospace',
            halo: true
          });
        }
      }
    }

    function renderSubstitutionScene() {
      viewport.clear();
      const bounds = viewport.getWorldBounds();
      if (state.showHex) viewport.drawHexGrid(bounds);
      if (state.showKites) viewport.drawKiteGrid(bounds);

      state.renderedMetas = [];
      state.renderedOverlapKids = [];
      const rootNode = htpf.getDisjointLevel(state.rootLevel)[state.rootKind];

      if (state.overlapMode) {
        const overlapSys = htpf.getOverlappingRules();
        const lv1Node = htpf.getDisjointLevel(1)[state.rootKind];
        const children = overlapSys.order1[state.rootKind];
        const lv0Map = htpf.getDisjointLevel(0);

        // Dibujar todas las metateselas hijas solapadas y sus Hats
        for (let i = 0; i < children.length; i++) {
          const ch = children[i];
          const childNode = lv0Map[ch.kind];
          const childAff = grid.xfToAffine(ch.xf);
          const childPoly = childNode.shapeXY.map(function (p) { return htpf.transPt(childAff, p); });
          state.renderedOverlapKids.push({ idx: i, child: ch, poly: childPoly });

          const hats = childNode.hats;
          for (let hi = 0; hi < hats.length; hi++) {
            const totalXf = grid.composeTransform(ch.xf, hats[hi].xf);
            viewport.drawHat(totalXf, {
              kind: ch.kind,
              isReflected: totalXf.refl === 1,
              colorMode: state.colorMode,
              alpha: ch.isCore ? 0.94 : 0.42,
              lineWidth: ch.isCore ? 1.5 : 1.0
            });
          }
          if (state.showMeta) {
            viewport.drawMetatileOutline(childNode.shapeXY, ch.xf, 0, {
              halo: true,
              dashed: ch.isCore ? null : [5, 4],
              stroke: ch.isCore ? palette.getKindInfo(ch.kind).accent : '#fb7185',
              lineWidth: ch.isCore ? 2.0 : 1.8,
              label: ch.isCore ? ch.kind + '[' + i + ']' : ch.kind + '[' + i + '] solap.'
            });
          }
        }
        // Contorno del padre de nivel 1
        viewport.drawMetatileOutline(lv1Node.shapeXY, grid.IDENT_XF, 1, {
          halo: true,
          lineWidth: 3.2,
          label: state.rootKind + '₁'
        });
        return;
      }

      // Modo partición disjunta con expansión/colapso por clic
      const visibleLeaves = [];
      const outlineQueue = [];

      function traverse(node, xf, key) {
        const aff = grid.xfToAffine(xf);
        const worldPoly = node.shapeXY.map(function (p) { return htpf.transPt(aff, p); });
        const isExpanded = node.level > 0 && state.expandedNodes.has(key);

        if (state.showMeta || !isExpanded) {
          outlineQueue.push({
            key: key,
            node: node,
            xf: xf,
            poly: worldPoly,
            isExpanded: isExpanded
          });
        }
        state.renderedMetas.push({
          key: key,
          node: node,
          xf: xf,
          poly: worldPoly,
          isExpanded: isExpanded
        });

        if (isExpanded) {
          for (let i = 0; i < node.children.length; i++) {
            const ch = node.children[i];
            traverse(ch.node, grid.composeTransform(xf, ch.xf), key + '.' + i);
          }
        } else {
          collectLeavesUnder(node, xf, visibleLeaves);
        }
      }

      traverse(rootNode, grid.IDENT_XF, 'root');

      for (let i = 0; i < visibleLeaves.length; i++) {
        const leaf = visibleLeaves[i];
        viewport.drawHat(leaf.xf, {
          kind: leaf.kind,
          isReflected: leaf.isReflected,
          colorMode: state.colorMode
        });
      }

      // Dibujar contornos en orden ascendente de nivel
      outlineQueue.sort(function (a, b) { return a.node.level - b.node.level; });
      for (let i = 0; i < outlineQueue.length; i++) {
        const item = outlineQueue[i];
        const isHovered = state.hoveredNodeKey === item.key;
        if (!item.isExpanded) {
          drawMetatileFill(item.node.shapeXY, item.xf, item.node.kind, 0.25);
        }
        viewport.drawMetatileOutline(item.node.shapeXY, item.xf, item.node.level, {
          halo: true,
          stroke: isHovered ? '#ffffff' : undefined,
          lineWidth: isHovered ? 3.2 : undefined,
          label: !item.isExpanded || item.node.level >= 1 ? item.node.kind + '₀₁₂₃₄'[item.node.level] : null
        });
      }
    }

    function updateSidebars() {
      const kIdx = state.selectedKiteIdx;
      const kEis = htpf.HAT_KITES[kIdx];
      const kv = grid.kiteVerticesEis(kEis[0], kEis[1], kEis[2]);
      const edgesInfo = [0, 1, 2, 3].map(function (e) {
        const nb = grid.kiteNeighbor(kEis[0], kEis[1], kEis[2], e);
        const insideIdx = htpf.HAT_KITES.findIndex(function (x) {
          return x[0] === nb[0] && x[1] === nb[1] && x[2] === nb[2];
        });
        return {
          e: e,
          len: e === 0 || e === 3 ? '√3 (larga)' : '1 (corta)',
          status: insideIdx >= 0 ? 'Interna → cometa #' + insideIdx : 'Externa (vecina del Hat)'
        };
      });

      anatomyPanel.innerHTML = [
        '<h3>Anatomía exacta de The Hat</h3>',
        '<p class="muted">Cada polígono <strong>The Hat</strong> (13 lados) está formado por exactamente <strong>8 cometas</strong> de la grilla <code>[3.4.6.4]</code> sobre los enteros de Eisenstein <code>Z[ω]</code>.</p>',
        '<div class="control-row">',
        '  <button type="button" class="btn btn-sm" data-action="toggle-refl">' + (state.reflectedHat ? 'Ver Hat estándar' : 'Ver Antitesela reflejada (H₁)') + '</button>',
        '  <button type="button" class="btn btn-sm" data-action="toggle-lengths">' + (state.showEdgeLengths ? 'Ocultar longitudes' : 'Ver longitudes 1 / √3') + '</button>',
        '</div>',
        '<div class="stat-box">',
        '  <div><strong>Cometa seleccionada:</strong> <code>#' + kIdx + '</code> → hexágono <code>(' + kEis[0] + ', ' + kEis[1] + ')</code>, sector <code>' + kEis[2] + '</code></div>',
        '  <div class="small-list">' + edgesInfo.map(function (ed) {
          return '<div>Arista <code>' + ed.e + '</code> [' + ed.len + ']: ' + ed.status + '</div>';
        }).join('') + '</div>',
        '</div>',
        '<p class="muted small">Hacé clic sobre cualquier cometa dentro del polígono para inspeccionar sus 4 aristas.</p>'
      ].join('');

      const lv0Count = htpf.getDisjointLevel(state.rootLevel)[state.rootKind].leafCount;
      const overlapChildCounts = { H: 13, T: 7, P: 11, F: 11 };

      substPanel.innerHTML = [
        '<h3>Sistema jerárquico H, T, P, F</h3>',
        '<div class="control-row">',
        '  <label>Raíz:',
        '    <select class="select-sm" data-root-kind>',
               htpf.KINDS.map(function (k) {
                 return '<option value="' + k + '"' + (state.rootKind === k ? ' selected' : '') + '>' + k + '</option>';
               }).join(''),
        '    </select>',
        '  </label>',
        '  <label>Nivel máx:',
        '    <select class="select-sm" data-root-level>',
               [1, 2, 3].map(function (lv) {
                 return '<option value="' + lv + '"' + (state.rootLevel === lv ? ' selected' : '') + '>Nivel ' + lv + '</option>';
               }).join(''),
        '    </select>',
        '  </label>',
        '</div>',
        '<div class="control-row">',
        '  <button type="button" class="btn btn-sm' + (!state.overlapMode ? ' active' : '') + '" data-subst-mode="disjoint">Disjunto (10/1/5/6)</button>',
        '  <button type="button" class="btn btn-sm' + (state.overlapMode ? ' active' : '') + '" data-subst-mode="overlap">Solapado Tatham (13/7/11/11)</button>',
        '</div>',
        state.overlapMode
          ? '<div class="stat-box"><div><strong>Expansión solapada de ' + state.rootKind + '₁:</strong> contiene <code>' + overlapChildCounts[state.rootKind] + '</code> hijos de Nivel 0 (contorno sólido = núcleo disjunto; punteado = bordes compartidos para <code>kitemap</code>).</div></div>'
          : '<div class="control-row">' +
              '<button type="button" class="btn btn-sm" data-action="expand-all">Expandir todo</button>' +
              '<button type="button" class="btn btn-sm" data-action="collapse-all">Colapsar todo</button>' +
            '</div>' +
            '<div class="stat-box"><div><strong>Teselas en ' + state.rootKind + '<sub>' + state.rootLevel + '</sub>:</strong> <code>' + lv0Count + '</code> Hats.</div><div>Hacé clic sobre cualquier metatesela en el lienzo para expandirla al siguiente nivel (o clic derecho / Shift+clic para colapsar).</div></div>',
        '<div class="legend-mini">',
        '  <span class="chip"><i style="background:#9ca3af"></i>H (3)</span>',
        '  <span class="chip"><i style="background:#2563eb"></i>H reflej. (1)</span>',
        '  <span class="chip"><i style="background:#f8fafc"></i>T (1)</span>',
        '  <span class="chip"><i style="background:#eab308"></i>P (2)</span>',
        '  <span class="chip"><i style="background:#b47842"></i>F (2)</span>',
        '</div>'
      ].join('');

      hintEl.textContent = state.mode === 'anatomy'
        ? 'Clic en una cometa del Hat para inspeccionarla • Arrastrá para mover / Rueda para zoom'
        : state.overlapMode
          ? 'Vista solapada de Nivel 1 → 0 (base de las tablas kitemap)'
          : 'Clic en cualquier metatesela para expandir/colapsar su nivel';
    }

    function hitTestSubstitution(worldPt) {
      // Buscar la metatesela más profunda no expandida (o la de nivel más bajo que contiene el punto)
      const candidates = state.renderedMetas.filter(function (m) {
        return htpf.pointInPoly(worldPt, m.poly);
      });
      if (candidates.length === 0) return null;
      candidates.sort(function (a, b) { return a.node.level - b.node.level; });
      return candidates[0];
    }

    const viewport = renderer.createViewport(canvas, {
      onRender: function () {
        if (state.mode === 'anatomy') renderAnatomyScene();
        else renderSubstitutionScene();
      },
      onHoverWorld: function (worldPt) {
        if (state.mode !== 'substitution' || state.overlapMode) return;
        const hit = worldPt ? hitTestSubstitution(worldPt) : null;
        const nextKey = hit ? hit.key : null;
        if (nextKey !== state.hoveredNodeKey) {
          state.hoveredNodeKey = nextKey;
          viewport.requestRender();
        }
      },
      onClickWorld: function (worldPt) {
        if (state.mode === 'anatomy') {
          const xf = getAnatomyHatXf();
          const kites = htpf.getHatWorldKites(xf);
          for (let i = 0; i < kites.length; i++) {
            if (htpf.pointInPoly(worldPt, kites[i].verticesXY)) {
              state.selectedKiteIdx = i;
              updateSidebars();
              viewport.requestRender();
              break;
            }
          }
          return;
        }
        if (state.overlapMode) return;
        const hit = hitTestSubstitution(worldPt);
        if (!hit) return;
        if (hit.node.level > 0 && !state.expandedNodes.has(hit.key)) {
          state.expandedNodes.add(hit.key);
        } else {
          // Colapsar el padre directo si ya está en Nivel 0 o ya estaba expandida
          const lastDot = hit.key.lastIndexOf('.');
          if (lastDot > 0) {
            const parentKey = hit.key.slice(0, lastDot);
            // Eliminar padre y descendientes
            Array.from(state.expandedNodes).forEach(function (k) {
              if (k === parentKey || k.indexOf(parentKey + '.') === 0) {
                state.expandedNodes.delete(k);
              }
            });
          } else {
            state.expandedNodes.delete(hit.key);
          }
        }
        updateSidebars();
        viewport.requestRender();
      }
    });

    container.addEventListener('click', function (evt) {
      const tab = evt.target.closest('[data-mode]');
      if (tab) {
        state.mode = tab.getAttribute('data-mode');
        container.querySelectorAll('[data-mode]').forEach(function (b) {
          b.classList.toggle('active', b === tab);
        });
        anatomyPanel.classList.toggle('hidden', state.mode !== 'anatomy');
        substPanel.classList.toggle('hidden', state.mode !== 'substitution');
        updateSidebars();
        if (state.mode === 'anatomy') fitAnatomyCamera();
        else fitSubstitutionCamera();
        return;
      }

      const substBtn = evt.target.closest('[data-subst-mode]');
      if (substBtn) {
        state.overlapMode = substBtn.getAttribute('data-subst-mode') === 'overlap';
        updateSidebars();
        viewport.requestRender();
        return;
      }

      const actBtn = evt.target.closest('[data-action]');
      if (!actBtn) return;
      const action = actBtn.getAttribute('data-action');
      if (action === 'toggle-refl') {
        state.reflectedHat = !state.reflectedHat;
      } else if (action === 'toggle-lengths') {
        state.showEdgeLengths = !state.showEdgeLengths;
      } else if (action === 'toggle-chirality') {
        state.colorMode = state.colorMode === 'chirality' ? 'htpf' : 'chirality';
        if (colorModeSelect) colorModeSelect.value = state.colorMode;
        if (chiralityBtn) chiralityBtn.classList.toggle('active', state.colorMode === 'chirality');
      } else if (action === 'center-cam') {
        if (state.mode === 'anatomy') fitAnatomyCamera();
        else fitSubstitutionCamera();
      } else if (action === 'expand-all') {
        state.expandedNodes.clear();
        const rootNode = htpf.getDisjointLevel(state.rootLevel)[state.rootKind];
        function addAll(node, key) {
          if (node.level <= 0) return;
          state.expandedNodes.add(key);
          for (let i = 0; i < node.children.length; i++) {
            addAll(node.children[i].node, key + '.' + i);
          }
        }
        addAll(rootNode, 'root');
      } else if (action === 'collapse-all') {
        state.expandedNodes.clear();
      }
      updateSidebars();
      viewport.requestRender();
    });

    container.addEventListener('change', function (evt) {
      const layer = evt.target.getAttribute('data-layer');
      if (layer === 'hex') state.showHex = evt.target.checked;
      if (layer === 'kites') state.showKites = evt.target.checked;
      if (layer === 'meta') state.showMeta = evt.target.checked;
      if (evt.target.hasAttribute('data-color-mode')) {
        state.colorMode = evt.target.value;
        if (chiralityBtn) chiralityBtn.classList.toggle('active', state.colorMode === 'chirality');
      }
      if (evt.target.hasAttribute('data-root-kind')) {
        state.rootKind = evt.target.value;
        state.expandedNodes = new Set(['root']);
      }
      if (evt.target.hasAttribute('data-root-level')) {
        state.rootLevel = parseInt(evt.target.value, 10) || 2;
        state.expandedNodes = new Set(['root']);
      }
      updateSidebars();
      viewport.requestRender();
    });

    updateSidebars();
    fitAnatomyCamera();

    return {
      viewport,
      setMode: function (mode) {
        const btn = container.querySelector('[data-mode="' + mode + '"]');
        if (btn) btn.click();
      },
      setReflected: function (val) {
        state.reflectedHat = Boolean(val);
        updateSidebars();
        viewport.requestRender();
      }
    };
  }

  const api = { mountAnatomyExplorer };
  ns.anatomyView = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
