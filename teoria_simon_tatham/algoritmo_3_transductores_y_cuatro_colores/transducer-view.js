/**
 * @fileoverview Vistas interactivas para el Capítulo 6 (Coloración en 4 Colores)
 * y Capítulo 7 (Transductores finitos, muro infinito y ambigüedad HTPF).
 */
(function (globalScope) {
  'use strict';

  const ns = (globalScope.TathamHat = globalScope.TathamHat || {});
  const palette = ns.palette;
  const renderer = ns.renderer;
  const algo2 = ns.algo2;
  const algo3 = ns.algo3;

  const FOUR_COLORS = [
    { fill: '#f59e0b', stroke: '#78350f', name: 'Color A (Hex 0)' },
    { fill: '#10b981', stroke: '#064e3b', name: 'Color B (Hex 1)' },
    { fill: '#ec4899', stroke: '#831843', name: 'Color C (Hex 2)' },
    { fill: '#2563eb', stroke: '#93c5fd', name: 'Color D (Especial H[3])' }
  ];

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

  /**
   * Capítulo 6: Laboratorio interactivo de coloración sistemática en 4 colores.
   */
  function mountFourColorLab(rootEl) {
    if (!rootEl || !algo2 || !algo3) return null;

    rootEl.innerHTML = '' +
      '<div class="lab-toolbar">' +
      '  <div class="lab-group">' +
      '    <label class="lab-label">Semilla:</label>' +
      '    <select class="lab-select" data-role="root-kind">' +
      '      <option value="H" selected>Metatesela H (nv.2)</option>' +
      '      <option value="T">Metatesela T (nv.2)</option>' +
      '      <option value="P">Metatesela P (nv.2)</option>' +
      '      <option value="F">Metatesela F (nv.2)</option>' +
      '    </select>' +
      '  </div>' +
      '  <div class="lab-group">' +
      '    <button type="button" class="btn btn-primary" data-mode="fourcolor">4 Colores (Tatham)</button>' +
      '    <button type="button" class="btn" data-mode="chirality">Teselas vs Antiteselas</button>' +
      '    <button type="button" class="btn" data-mode="htpf">Metateselas HTPF</button>' +
      '    <button type="button" class="btn btn-active" data-role="toggle-fused">Pares H[3]↔H[2]</button>' +
      '    <button type="button" class="btn" data-role="reset-cam">⌖ Centrar</button>' +
      '  </div>' +
      '</div>' +
      '<div class="lab-stage">' +
      '  <canvas class="tiling-canvas" width="900" height="520"></canvas>' +
      '  <div class="lab-overlay-badge" data-role="badge"></div>' +
      '</div>' +
      '<div class="lab-status" data-role="status"></div>';

    const canvas = rootEl.querySelector('canvas');
    const badge = rootEl.querySelector('[data-role="badge"]');
    const status = rootEl.querySelector('[data-role="status"]');
    const rootSel = rootEl.querySelector('[data-role="root-kind"]');
    const fusedBtn = rootEl.querySelector('[data-role="toggle-fused"]');
    const modeBtns = Array.from(rootEl.querySelectorAll('[data-mode]'));

    const state = {
      rootKind: 'H',
      colorMode: 'fourcolor',
      showFused: true,
      selectedId: -1,
      patch: null,
      fc: null,
      initializedCam: false
    };

    const vp = renderer.createViewport(canvas, {
      onClick: function (worldPt) {
        if (!state.patch) return;
        let hit = -1;
        for (let i = 0; i < state.patch.tiles.length; i++) {
          if (pointInPolyXY(worldPt, state.patch.tiles[i].poly)) {
            hit = i;
            break;
          }
        }
        state.selectedId = hit;
        draw();
      }
    });

    function rebuild(fitCamera) {
      state.patch = algo2.createCoordinatePatch({ rootKind: state.rootKind, rootLevel: 2 });
      state.fc = algo3.computeHatFourColouring(state.patch.tiles);
      state.selectedId = -1;
      if (fitCamera || !state.initializedCam) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (let i = 0; i < state.patch.tiles.length; i++) {
          const poly = state.patch.tiles[i].poly;
          for (let k = 0; k < poly.length; k++) {
            if (poly[k].x < minX) minX = poly[k].x;
            if (poly[k].y < minY) minY = poly[k].y;
            if (poly[k].x > maxX) maxX = poly[k].x;
            if (poly[k].y > maxY) maxY = poly[k].y;
          }
        }
        vp.fitWorldRect({ minX: minX, minY: minY, maxX: maxX, maxY: maxY }, 28);
        state.initializedCam = true;
      }
      draw();
    }

    function draw() {
      const ctx = vp.ctx;
      const tiles = state.patch.tiles;
      const fc = state.fc;
      vp.clear();
      vp.withWorld(function () {
        for (let i = 0; i < tiles.length; i++) {
          const t = tiles[i];
          let fill = '#64748b';
          let stroke = '#0f172a';
          if (state.colorMode === 'fourcolor') {
            const cIdx = fc.colors[i];
            const cObj = FOUR_COLORS[cIdx >= 0 ? cIdx : 0];
            fill = cObj.fill;
            stroke = cObj.stroke;
          } else if (state.colorMode === 'chirality') {
            const st = palette.getTileStyle(t.baseKind || 'H', t.isReflected, 'chirality');
            fill = st.fill;
            stroke = st.stroke;
          } else {
            const st = palette.getTileStyle(t.baseKind || 'H', t.isReflected, 'htpf');
            fill = st.fill;
            stroke = st.stroke;
          }

          ctx.beginPath();
          ctx.moveTo(t.poly[0].x, t.poly[0].y);
          for (let k = 1; k < t.poly.length; k++) ctx.lineTo(t.poly[k].x, t.poly[k].y);
          ctx.closePath();
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.lineWidth = (i === state.selectedId) ? 0.24 : 0.08;
          ctx.strokeStyle = (i === state.selectedId) ? '#ffffff' : stroke;
          ctx.stroke();
        }

        if (state.showFused && state.colorMode === 'fourcolor') {
          ctx.save();
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 0.22;
          ctx.setLineDash([0.35, 0.25]);
          for (let p = 0; p < fc.fusedPairs.length; p++) {
            const u = fc.fusedPairs[p][0];
            const v = fc.fusedPairs[p][1];
            const cu = polyCenter(tiles[u].poly);
            const cv = polyCenter(tiles[v].poly);
            ctx.beginPath();
            ctx.moveTo(cu.x, cu.y);
            ctx.lineTo(cv.x, cv.y);
            ctx.stroke();

            ctx.fillStyle = '#fef08a';
            ctx.beginPath();
            ctx.arc(cu.x, cu.y, 0.28, 0, Math.PI * 2);
            ctx.arc(cv.x, cv.y, 0.22, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      });

      badge.textContent = tiles.length + ' sombreros · ' + fc.specialCount +
        ' antiteselas (azul) · ' + fc.conflicts + ' conflictos';

      if (state.selectedId >= 0) {
        const sel = tiles[state.selectedId];
        const cIdx = fc.colors[state.selectedId];
        const nbrColors = fc.adj[state.selectedId].map(function (nIdx) {
          return FOUR_COLORS[fc.colors[nIdx]].name.split(' ')[1];
        }).join(', ');
        status.innerHTML = '<strong>Sombrero #' + sel.id + '</strong> (' + (sel.isReflected ? 'Antitesela H[3]' : 'Tesela normal ' + sel.baseKind) +
          ') · <strong>' + FOUR_COLORS[cIdx].name + '</strong> · Vecinos (' + fc.adj[state.selectedId].length + '): [' + nbrColors + ']';
      } else {
        status.textContent = 'Haz clic en cualquier sombrero para verificar sus colores vecinos. ' +
          'Las líneas amarillas muestran cada antitesela H[3] fusionada con su vecina H[2].';
      }
    }

    modeBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.colorMode = btn.getAttribute('data-mode');
        modeBtns.forEach(function (b) {
          b.classList.toggle('btn-primary', b === btn);
        });
        draw(); // Preserva zoom y centrado
      });
    });

    fusedBtn.addEventListener('click', function () {
      state.showFused = !state.showFused;
      fusedBtn.classList.toggle('btn-active', state.showFused);
      draw(); // Preserva zoom y centrado
    });

    rootSel.addEventListener('change', function () {
      state.rootKind = rootSel.value;
      rebuild(false); // Preserva zoom y centrado
    });

    rootEl.querySelector('[data-role="reset-cam"]').addEventListener('click', function () {
      rebuild(true);
    });

    rebuild(true);
    return { redraw: draw };
  }

  /**
   * Capítulo 7: Laboratorio de transductores deterministas, paso infinitario (s, r)
   * y explorador geométrico de ambigüedad HTPF / simetrías del sombrero.
   */
  function mountTransducerLab(rootEl) {
    if (!rootEl || !algo3) return null;

    rootEl.innerHTML = '' +
      '<div class="transducer-split">' +
      '  <div class="fst-panel">' +
      '    <div class="lab-toolbar">' +
      '      <div class="lab-group">' +
      '        <label class="lab-label">Máquina FST:</label>' +
      '        <select class="lab-select" data-role="fst-preset">' +
      '          <option value="wall_ab" selected>Muro infinito (s, r): A1 B (AB)^∞</option>' +
      '          <option value="article_demo">Fragmento del artículo (salida pendiente)</option>' +
      '          <option value="htpf_ambiguous">Ambigüedad HTPF: (F,5)^∞</option>' +
      '        </select>' +
      '      </div>' +
      '      <div class="lab-group">' +
      '        <button type="button" class="btn btn-primary" data-role="run-fst">Ejecutar (s, r)</button>' +
      '      </div>' +
      '    </div>' +
      '    <div class="fst-inputs">' +
      '      <label>Prefijo <code>s</code>: <input type="text" class="fst-input" data-role="in-prefix" value="A1 B"></label>' +
      '      <label>Período <code>r</code>: <input type="text" class="fst-input" data-role="in-period" value="A B"></label>' +
      '    </div>' +
      '    <div class="fst-result" data-role="fst-result"></div>' +
      '    <div class="fst-table-wrap" data-role="fst-table"></div>' +
      '  </div>' +
      '  <div class="geom-panel">' +
      '    <div class="lab-toolbar">' +
      '      <div class="lab-group">' +
      '        <button type="button" class="btn btn-primary" data-geom="ambA">Ambigüedad (H, 7)</button>' +
      '        <button type="button" class="btn" data-geom="ambB">Ambigüedad (H, 8)</button>' +
      '        <button type="button" class="btn" data-geom="threefoldA">Simetría 3× A</button>' +
      '        <button type="button" class="btn" data-geom="threefoldB">Simetría 3× B</button>' +
      '        <button type="button" class="btn" data-geom="twofold">Simetría 2× (G,4)</button>' +
      '        <button type="button" class="btn" data-role="toggle-chirality">Teselas vs Antiteselas</button>' +
      '        <button type="button" class="btn" data-role="reset-cam">⌖ Centrar</button>' +
      '      </div>' +
      '    </div>' +
      '    <div class="lab-stage">' +
      '      <canvas class="tiling-canvas" width="900" height="460"></canvas>' +
      '      <div class="lab-overlay-badge" data-role="geom-badge"></div>' +
      '    </div>' +
      '    <div class="lab-status" data-role="geom-status"></div>' +
      '  </div>' +
      '</div>';

    const presetSel = rootEl.querySelector('[data-role="fst-preset"]');
    const inPrefixEl = rootEl.querySelector('[data-role="in-prefix"]');
    const inPeriodEl = rootEl.querySelector('[data-role="in-period"]');
    const runBtn = rootEl.querySelector('[data-role="run-fst"]');
    const resultEl = rootEl.querySelector('[data-role="fst-result"]');
    const tableEl = rootEl.querySelector('[data-role="fst-table"]');

    function runCurrentFst() {
      const spec = algo3.getPresetFstSpec(presetSel.value);
      const fst = algo3.buildDeterministicTransducer(spec);
      const pSyms = inPrefixEl.value.trim() ? inPrefixEl.value.trim().split(/\s+/) : [];
      const rSyms = inPeriodEl.value.trim() ? inPeriodEl.value.trim().split(/\s+/) : [];

      if (rSyms.length > 0) {
        const res = algo3.runTransducerInfinitary(fst, pSyms, rSyms);
        if (res.ok) {
          resultEl.innerHTML = '<strong>Salida infinitaria:</strong> prefijo <code>' +
            (res.outPrefix || 'ε') + '</code> · período <code>(' + (res.outPeriod || 'ε') + ')^∞</code>' +
            ' (ciclo detectado de longitud ' + res.cycleLength + ' en ' + fst.states.length + ' estados DFA)';
        } else {
          resultEl.innerHTML = '<strong>Nota:</strong> ' + res.reason + ' (Estados DFA: ' + fst.states.length + ')';
        }
      } else {
        const res = algo3.runTransducerFinite(fst, pSyms);
        resultEl.innerHTML = '<strong>Salida finita O(N):</strong> <code>' + (res.output || 'ε') +
          '</code> · Estado final: <code>q' + res.finalState + '</code> (' +
          (res.accepted ? 'Aceptado' : 'Pendiente / en tránsito') + ')';
      }

      let rows = '<table class="fst-table"><thead><tr><th>Estado DFA</th><th>Pares (NFA, pendiente)</th><th>Transiciones (entrada → destino / emite)</th></tr></thead><tbody>';
      for (let i = 0; i < fst.states.length; i++) {
        const st = fst.states[i];
        const pairsTxt = st.pairs.map(function (p) {
          return '(' + p[0] + ', "' + p[1] + '")';
        }).join(', ');
        const edgeTxt = Object.keys(st.edges).map(function (sym) {
          const e = st.edges[sym];
          return '<code>' + sym + '</code>→q' + e.to + ' <span class="emit">"' + (e.emit || 'ε') + '"</span>';
        }).join(' · ');
        rows += '<tr><td><code>q' + st.id + '</code>' + (st.accepting ? ' ✓' : '') +
          '</td><td><code>{' + pairsTxt + '}</code></td><td>' + (edgeTxt || '—') + '</td></tr>';
      }
      rows += '</tbody></table>';
      tableEl.innerHTML = rows;
    }

    presetSel.addEventListener('change', function () {
      const spec = algo3.getPresetFstSpec(presetSel.value);
      inPrefixEl.value = (spec.defaultPrefix || []).join(' ');
      inPeriodEl.value = (spec.defaultPeriod || []).join(' ');
      runCurrentFst();
    });
    runBtn.addEventListener('click', runCurrentFst);

    // Parte B: Geometría de ambigüedad HTPF y simetrías
    const canvas = rootEl.querySelector('canvas');
    const geomBadge = rootEl.querySelector('[data-role="geom-badge"]');
    const geomStatus = rootEl.querySelector('[data-role="geom-status"]');
    const geomBtns = Array.from(rootEl.querySelectorAll('[data-geom]'));
    const chirBtn = rootEl.querySelector('[data-role="toggle-chirality"]');

    const gState = {
      mode: 'ambA',
      chiralityMode: false,
      patch: null,
      initializedCam: false
    };

    const vp = renderer.createViewport(canvas, {});

    function rebuildGeom(fitCamera) {
      if (gState.mode === 'ambA') {
        gState.patch = algo3.generateAmbiguityDemoPatch('A');
      } else if (gState.mode === 'ambB') {
        gState.patch = algo3.generateAmbiguityDemoPatch('B');
      } else {
        gState.patch = algo3.generateSymmetricHatPatch(gState.mode);
      }

      if (fitCamera || !gState.initializedCam) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (let i = 0; i < gState.patch.tiles.length; i++) {
          const poly = gState.patch.tiles[i].poly;
          for (let k = 0; k < poly.length; k++) {
            if (poly[k].x < minX) minX = poly[k].x;
            if (poly[k].y < minY) minY = poly[k].y;
            if (poly[k].x > maxX) maxX = poly[k].x;
            if (poly[k].y > maxY) maxY = poly[k].y;
          }
        }
        vp.fitWorldRect({ minX: minX, minY: minY, maxX: maxX, maxY: maxY }, 28);
        gState.initializedCam = true;
      }
      drawGeom();
    }

    function drawGeom() {
      const ctx = vp.ctx;
      const tiles = gState.patch.tiles;
      let varCount = 0;
      let reflCount = 0;
      vp.clear();
      vp.withWorld(function () {
        for (let i = 0; i < tiles.length; i++) {
          const t = tiles[i];
          if (t.isReflected) reflCount++;
          if (t.isVariablePath) varCount++;

          let fill = '#64748b';
          let stroke = '#0f172a';
          if (gState.chiralityMode) {
            const st = palette.getTileStyle(t.baseKind || 'H', t.isReflected, 'chirality');
            fill = st.fill;
            stroke = st.stroke;
          } else if (gState.mode === 'ambA' || gState.mode === 'ambB') {
            if (t.isInvariantF) {
              fill = '#38bdf8';
              stroke = '#0c4a6e';
            } else if (t.isVariablePath) {
              fill = gState.mode === 'ambA' ? '#f59e0b' : '#ec4899';
              stroke = '#ffffff';
            } else {
              fill = '#334155';
              stroke = '#94a3b8';
            }
          } else {
            const st = palette.getTileStyle(t.baseKind || 'H', t.isReflected, 'htpf');
            fill = st.fill;
            stroke = st.stroke;
          }

          ctx.beginPath();
          ctx.moveTo(t.poly[0].x, t.poly[0].y);
          for (let k = 1; k < t.poly.length; k++) ctx.lineTo(t.poly[k].x, t.poly[k].y);
          ctx.closePath();
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.lineWidth = t.isVariablePath ? 0.16 : 0.08;
          ctx.strokeStyle = stroke;
          ctx.stroke();
        }
      });

      geomBadge.textContent = tiles.length + ' sombreros · ' + reflCount + ' antiteselas';
      if (gState.mode === 'ambA' || gState.mode === 'ambB') {
        geomStatus.innerHTML = '<strong>Variante ' + (gState.mode === 'ambA' ? 'A: (H, 7)^∞' : 'B: (H, 8)^∞') +
          '</strong> · Metateselas F en azul (100% invariantes) vs ' + varCount +
          ' sombreros H/T/P que rotan 120° en el sendero ambiguo.';
      } else {
        geomStatus.innerHTML = '<strong>Simetría ' + gState.mode + '</strong> · Generada alrededor de núcleos de metateselas F ' +
          '(equivalente a las semillas periódicas del sistema 10-hex).';
      }
    }

    geomBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        gState.mode = btn.getAttribute('data-geom');
        geomBtns.forEach(function (b) {
          b.classList.toggle('btn-primary', b === btn);
        });
        rebuildGeom(false); // Preserva zoom y centrado
      });
    });

    chirBtn.addEventListener('click', function () {
      gState.chiralityMode = !gState.chiralityMode;
      chirBtn.classList.toggle('btn-active', gState.chiralityMode);
      drawGeom(); // Preserva zoom y centrado
    });

    rootEl.querySelector('[data-role="reset-cam"]').addEventListener('click', function () {
      rebuildGeom(true);
    });

    runCurrentFst();
    rebuildGeom(true);
    return { redraw: drawGeom };
  }

  ns.algo3View = {
    mountFourColorLab: mountFourColorLab,
    mountTransducerLab: mountTransducerLab
  };
})(typeof window !== 'undefined' ? window : globalThis);
