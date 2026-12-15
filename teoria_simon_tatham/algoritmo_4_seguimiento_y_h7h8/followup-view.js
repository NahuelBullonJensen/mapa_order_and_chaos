/**
 * @fileoverview Vistas interactivas para los Capítulos 11 al 14 (aperiodic-followup / Beyond "Beyond the wall"):
 *  - Cap. 11: Reconocedor por relaciones de equivalencia (Union-Find) y modos del buscador inverso
 *  - Cap. 12: Expansión directa H7/H8 arista por arista y anti-sombrero de área negativa
 *  - Cap. 13: Pentagrids singulares de De Bruijn (ε) y teselados singulares de The Hat (T->H->T, P->P, H)
 *  - Cap. 14: Periódico Estrellas + Hélices, teselados límite y comparativa de los 5 sistemas Hat (HHTPFFF)
 */
(function (globalScope) {
  'use strict';

  const ns = (globalScope.TathamHat = globalScope.TathamHat || {});
  const palette = ns.palette;
  const renderer = ns.renderer;
  const algo4 = ns.algo4;

  function escHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function polyCenter(pts) {
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < pts.length; i++) {
      sx += pts[i].x;
      sy += pts[i].y;
    }
    return { x: sx / pts.length, y: sy / pts.length };
  }

  function computeRectFromPointLists(lists) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let l = 0; l < lists.length; l++) {
      const pts = lists[l];
      for (let i = 0; i < pts.length; i++) {
        if (pts[i].x < minX) minX = pts[i].x;
        if (pts[i].y < minY) minY = pts[i].y;
        if (pts[i].x > maxX) maxX = pts[i].x;
        if (pts[i].y > maxY) maxY = pts[i].y;
      }
    }
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
  }

  // =========================================================================
  // Capítulo 11: Relaciones de equivalencia (Union-Find) y Buscador de Coordenadas
  // =========================================================================

  function renderEquivalenceSvg(eqData, mergeStep) {
    const q = eqData.buildQuotientAtStep(mergeStep);
    const states = q.states.slice().sort(function (a, b) {
      if (a.rep === 0) return -1;
      if (b.rep === 0) return 1;
      if (a.rep === 1) return 1;
      if (b.rep === 1) return -1;
      return a.rep - b.rep;
    });

    const cols = states.length;
    const svgW = Math.max(580, cols * 112 + 40);
    const svgH = 230;
    const pos = {};
    const stepX = (svgW - 100) / Math.max(1, cols - 1);

    states.forEach(function (st, idx) {
      const altY = (idx === 0 || idx === cols - 1) ? 115 : (idx % 2 === 1 ? 82 : 148);
      pos[st.rep] = { x: 50 + idx * stepX, y: altY };
    });

    const activePair = mergeStep > 0 && mergeStep <= eqData.mergeLog.length
      ? eqData.mergeLog[mergeStep - 1]
      : null;

    const out = [
      '<svg class="fst-svg" viewBox="0 0 ' + svgW + ' ' + svgH + '" role="img" aria-label="Fusión por clases de equivalencia">',
      '<defs><marker id="eq-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#94a3b8"/></marker>',
      '<marker id="eq-back" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#ff2ec4"/></marker></defs>'
    ];

    for (let i = 0; i < q.transitions.length; i++) {
      const tr = q.transitions[i];
      const p1 = pos[tr.from];
      const p2 = pos[tr.to];
      if (!p1 || !p2) continue;
      const isBack = p2.x <= p1.x;
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const ux = dx / dist;
      const uy = dy / dist;
      const x1 = p1.x + ux * 20;
      const y1 = p1.y + uy * 20;
      const x2 = p2.x - ux * 20;
      const y2 = p2.y - uy * 20;
      const bulge = isBack ? -44 : 18;
      const cx = (x1 + x2) * 0.5 - uy * bulge;
      const cy = (y1 + y2) * 0.5 + ux * bulge;
      const stroke = isBack ? '#ff2ec4' : '#64748b';
      const marker = isBack ? 'url(#eq-back)' : 'url(#eq-arr)';
      out.push('<path d="M ' + x1.toFixed(1) + ' ' + y1.toFixed(1) + ' Q ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + x2.toFixed(1) + ' ' + y2.toFixed(1) + '" fill="none" stroke="' + stroke + '" stroke-width="' + (isBack ? 2.2 : 1.5) + '" marker-end="' + marker + '"/>');
      out.push('<text x="' + cx.toFixed(1) + '" y="' + (cy - 4).toFixed(1) + '" text-anchor="middle" fill="' + (isBack ? '#f9a8d4' : '#fde68a') + '" font-size="11" font-weight="700" font-family="ui-monospace, monospace">' + escHtml(tr.sym) + '</text>');
    }

    states.forEach(function (st) {
      const p = pos[st.rep];
      const fill = st.kind === 'start' ? '#1e3a5f' : st.kind === 'accept' ? '#064e3b' : '#1e293b';
      const stroke = st.kind === 'accept' ? '#34d399' : st.kind === 'start' ? '#38bdf8' : '#94a3b8';
      const r = st.label.length > 4 ? 22 : 18;
      out.push('<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + r + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="1.8"/>');
      out.push('<text x="' + p.x.toFixed(1) + '" y="' + (p.y + 4).toFixed(1) + '" text-anchor="middle" fill="#f8fafc" font-size="' + (st.label.length > 5 ? 9.5 : 10.5) + '" font-weight="700" font-family="ui-monospace, monospace">' + escHtml(st.label) + '</text>');
    });

    if (activePair) {
      out.push('<text x="' + (svgW * 0.5) + '" y="22" text-anchor="middle" fill="#bae6fd" font-size="11" font-family="ui-monospace, monospace">' + escHtml(activePair.reason) + '</text>');
    } else if (mergeStep === 0) {
      out.push('<text x="' + (svgW * 0.5) + '" y="22" text-anchor="middle" fill="#94a3b8" font-size="11" font-family="ui-monospace, monospace">NFA inicial disjunto desde el corpus {"abc", "abdbc"}</text>');
    } else {
      out.push('<text x="' + (svgW * 0.5) + '" y="22" text-anchor="middle" fill="#6ee7b7" font-size="11" font-family="ui-monospace, monospace">Cociente completado: ahora acepta "abdbdbc", "abdbdbdbc", ...</text>');
    }

    out.push('</svg>');
    return out.join('');
  }

  function mountEquivalenceLab(container) {
    if (!container || !algo4) return null;

    container.innerHTML = [
      '<div class="lab-shell">',
      '  <div class="lab-toolbar">',
      '    <div class="btn-group">',
      '      <button type="button" class="btn btn-sm" data-eq="reset">↺ Inicio (NFA)</button>',
      '      <button type="button" class="btn btn-sm" data-eq="prev">◀ Paso</button>',
      '      <button type="button" class="btn btn-sm btn-primary" data-eq="next">Paso ▶</button>',
      '      <button type="button" class="btn btn-sm" data-eq="all">▶ Fusionar todo</button>',
      '    </div>',
      '    <div class="btn-group">',
      '      <button type="button" class="btn btn-sm" data-test="abc">Probar "abc"</button>',
      '      <button type="button" class="btn btn-sm" data-test="abdbdbc">Probar "abdbdbc"</button>',
      '      <button type="button" class="btn btn-sm" data-test="abdbdbdbc">Probar "abdbdbdbc"</button>',
      '      <button type="button" class="btn btn-sm" data-test="abd">Probar "abd"</button>',
      '    </div>',
      '  </div>',
      '  <div class="fst-controls-row">',
      '    <div data-role="eq-status"></div>',
      '  </div>',
      '  <div class="lab-grid">',
      '    <div class="fst-svg-stage" data-role="eq-svg"></div>',
      '    <aside class="lab-sidebar">',
      '      <h3>Buscador Inverso (3 Modos)</h3>',
      '      <div class="stat-box" data-role="eq-log"></div>',
      '      <div class="stat-box" data-role="cf-modes"></div>',
      '    </aside>',
      '  </div>',
      '</div>'
    ].join('');

    const svgEl = container.querySelector('[data-role="eq-svg"]');
    const statusEl = container.querySelector('[data-role="eq-status"]');
    const logEl = container.querySelector('[data-role="eq-log"]');
    const cfEl = container.querySelector('[data-role="cf-modes"]');

    const eqData = algo4.buildEquivalenceAutomaton(['abc', 'abdbc']);
    const state = {
      step: eqData.mergeLog.length,
      testedStr: 'abdbdbc',
      finderSeed: 777
    };

    function render() {
      svgEl.innerHTML = renderEquivalenceSvg(eqData, state.step);
      const q = eqData.buildQuotientAtStep(state.step);
      const accepted = eqData.testString(state.testedStr);
      statusEl.innerHTML = [
        '<span class="mini-pill">Fusión ' + state.step + ' / ' + eqData.mergeLog.length + ' · Clases: ' + q.states.length + '</span> ',
        '<span class="' + (accepted ? 'fst-completeness-pass' : 'fst-completeness-fail') + '">',
        'Cadena "' + escHtml(state.testedStr) + '": ' + (accepted ? '✓ Aceptada por generalización' : '✗ Rechazada'),
        '</span>'
      ].join('');

      let logItems = eqData.mergeLog.map(function (m, idx) {
        const active = idx < state.step;
        return '<li style="opacity:' + (active ? '1' : '0.45') + '"><strong>#' + (idx + 1) + '</strong> (' +
          (m.rule === 'forward' ? '→ adelante' : '← atrás') + '): ' + escHtml(m.reason) + '</li>';
      }).join('');
      logEl.innerHTML = '<h4>Reglas de congruencia Union-Find</h4><ul class="mini-list">' + logItems + '</ul>';
    }

    function renderFinderModes() {
      const cf = algo4.runCoordinateFinderModes(state.finderSeed);
      cfEl.innerHTML = [
        '<h4>3 salidas para un parche P2 ("' + escHtml(cf.prefixFixed) + '")</h4>',
        '<p><strong>1) DFA completo:</strong> ' + cf.dfaStatesCount + ' estados reconocen infinitas extensiones.</p>',
        '<p><strong>2) 5 extensiones aleatorias:</strong></p>',
        '<ul class="mini-list">' + cf.randomExtensions.map(function (r) {
          return '<li><code>' + escHtml(r.coords) + '</code> → <code>' + escHtml(r.neighbor) + '</code></li>';
        }).join('') + '</ul>',
        '<p style="margin-top:6px;"><strong>3) Periódica más simple:</strong> <code>' + escHtml(cf.simplestPeriodic.input) + '</code> (' + escHtml(cf.simplestPeriodic.score) + ')</p>',
        '<button type="button" class="btn btn-sm" data-cf-reroll>Sortear otras 5 extensiones</button>'
      ].join('');
      cfEl.querySelector('[data-cf-reroll]').addEventListener('click', function () {
        state.finderSeed += 31;
        renderFinderModes();
      });
    }

    container.querySelector('[data-eq="reset"]').addEventListener('click', function () { state.step = 0; render(); });
    container.querySelector('[data-eq="prev"]').addEventListener('click', function () { state.step = Math.max(0, state.step - 1); render(); });
    container.querySelector('[data-eq="next"]').addEventListener('click', function () { state.step = Math.min(eqData.mergeLog.length, state.step + 1); render(); });
    container.querySelector('[data-eq="all"]').addEventListener('click', function () { state.step = eqData.mergeLog.length; render(); });

    container.querySelectorAll('[data-test]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.testedStr = btn.getAttribute('data-test');
        render();
      });
    });

    render();
    renderFinderModes();
    return {
      setStep: function (s) {
        state.step = Math.max(0, Math.min(eqData.mergeLog.length, s));
        render();
      }
    };
  }

  // =========================================================================
  // Capítulo 12: Mapeo H7/H8 arista a arista y el Anti-Sombrero (-1x)
  // =========================================================================

  function mountH7H8Lab(container) {
    if (!container || !algo4 || !renderer) return null;

    container.innerHTML = [
      '<div class="lab-shell">',
      '  <div class="lab-toolbar">',
      '    <div class="btn-group">',
      '      <button type="button" class="btn btn-sm active" data-h7="hat">Sombrero → H8 (+8×)</button>',
      '      <button type="button" class="btn btn-sm" data-h7="reflected_hat">Antitesela → Anti-Hat (−1×)</button>',
      '      <button type="button" class="btn btn-sm" data-h7="double_hat">Doble Hat → H7 (7 Hats)</button>',
      '      <button type="button" class="btn btn-sm" data-h7="propeller">Hélice → 9 Hats + Hélice</button>',
      '      <button type="button" class="btn btn-sm" data-h7="reflected_propeller">Hélice Refl. → Hélice</button>',
      '      <button type="button" class="btn btn-sm" data-h7="star">Estrella → Estrella (+1×)</button>',
      '    </div>',
      '    <div class="btn-group">',
      '      <button type="button" class="btn btn-sm" data-anim="prev">◀</button>',
      '      <button type="button" class="btn btn-sm btn-primary" data-anim="next">Arista ▶</button>',
      '      <button type="button" class="btn btn-sm" data-anim="all">▶ Todo</button>',
      '      <label class="toggle-chip"><input type="checkbox" data-layer="clean" checked /> Cancelar espuelas</label>',
      '      <label class="toggle-chip"><input type="checkbox" data-layer="arrows" checked /> Flechas orientación</label>',
      '      <button type="button" class="btn btn-sm" data-role="center-cam">⌖ Centrar</button>',
      '    </div>',
      '  </div>',
      '  <div class="lab-grid">',
      '    <div class="canvas-stage">',
      '      <canvas class="lab-canvas" aria-label="Expansión directa de aristas H7/H8 para The Hat"></canvas>',
      '      <div class="canvas-hint">Izquierda: contorno de entrada (verde=corta, amarillo=larga). Derecha: contorno expandido arista por arista.</div>',
      '    </div>',
      '    <aside class="lab-sidebar">',
      '      <h3>Contabilidad H7/H8 de Aristas</h3>',
      '      <div class="stat-box" data-role="h7-stats"></div>',
      '      <div class="stat-box" data-role="h7-range"></div>',
      '    </aside>',
      '  </div>',
      '</div>'
    ].join('');

    const canvas = container.querySelector('canvas');
    const shapeBtns = Array.from(container.querySelectorAll('[data-h7]'));
    const chkClean = container.querySelector('[data-layer="clean"]');
    const chkArrows = container.querySelector('[data-layer="arrows"]');
    const statsBox = container.querySelector('[data-role="h7-stats"]');
    const rangeBox = container.querySelector('[data-role="h7-range"]');

    const state = {
      shapeKind: 'hat',
      edgeLimit: 14,
      useClean: true,
      showArrows: true,
      exp: null,
      initializedCam: false
    };

    function getSideBySideData() {
      const e = state.exp;
      const inB = computeRectFromPointLists([e.inputVerts]);
      const outVerts = e.useCleanVerts || (state.useClean && e.edgeLimit >= e.inputEdges.length ? e.cleanOutVerts : e.rawOutVerts);
      const outB = computeRectFromPointLists([e.rawOutVerts]);
      const inCx = (inB.minX + inB.maxX) * 0.5;
      const inCy = (inB.minY + inB.maxY) * 0.5;
      const outCx = (outB.minX + outB.maxX) * 0.5;
      const outCy = (outB.minY + outB.maxY) * 0.5;
      const inW = Math.max(4, inB.maxX - inB.minX);
      const outW = Math.max(4, outB.maxX - outB.minX);
      const shiftLeft = { x: -(outW * 0.35 + inW * 0.65) - 2, y: -inCy };
      const shiftRight = { x: (inW * 0.35 + 2) - outB.minX, y: -outCy };
      const shiftedIn = e.inputVerts.map(function (p) { return { x: p.x + shiftLeft.x, y: p.y + shiftLeft.y }; });
      const shiftedRaw = e.rawOutVerts.map(function (p) { return { x: p.x + shiftRight.x, y: p.y + shiftRight.y }; });
      const shiftedClean = e.cleanOutVerts.map(function (p) { return { x: p.x + shiftRight.x, y: p.y + shiftRight.y }; });
      return {
        shiftedIn: shiftedIn,
        shiftedRaw: shiftedRaw,
        shiftedClean: shiftedClean,
        fullRect: computeRectFromPointLists([shiftedIn, shiftedRaw, shiftedClean])
      };
    }

    function drawDirectedSegments(verts, edges, limit, showArrows) {
      const maxE = Math.min(edges.length, limit);
      for (let i = 0; i < maxE; i++) {
        const a = verts[i];
        const b = verts[i + 1];
        const e = edges[i];
        const color = e.type === 'G' ? '#34d399' : '#fbbf24';
        viewport.drawSegment(a, b, { stroke: color, lineWidth: 2.3 });
        if (showArrows) {
          const mx = (a.x + b.x) * 0.5;
          const my = (a.y + b.y) * 0.5;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len = Math.max(1e-6, Math.hypot(dx, dy));
          const ux = (dx / len) * (e.dir || 1);
          const uy = (dy / len) * (e.dir || 1);
          const nx = -uy;
          const ny = ux;
          const tip = { x: mx + ux * 0.28, y: my + uy * 0.28 };
          const w1 = { x: mx - ux * 0.16 + nx * 0.22, y: my - uy * 0.16 + ny * 0.22 };
          const w2 = { x: mx - ux * 0.16 - nx * 0.22, y: my - uy * 0.16 - ny * 0.22 };
          viewport.drawSegment(tip, w1, { stroke: color, lineWidth: 1.5 });
          viewport.drawSegment(tip, w2, { stroke: color, lineWidth: 1.5 });
        }
      }
    }

    const viewport = renderer.createViewport(canvas, {
      onRender: function () {
        viewport.clear();
        if (!state.exp) return;
        const e = state.exp;
        const sb = getSideBySideData();
        const fullDone = state.edgeLimit >= e.inputEdges.length;

        // Polígono de entrada a la izquierda
        viewport.drawPolygon(sb.shiftedIn.slice(0, -1), {
          fill: e.shapeKind === 'reflected_hat' ? 'rgba(37, 99, 235, 0.22)' : 'rgba(56, 189, 248, 0.16)',
          stroke: 'rgba(148,163,184,0.4)',
          lineWidth: 1.0
        });
        drawDirectedSegments(sb.shiftedIn, e.inputEdges, e.inputEdges.length, state.showArrows);
        if (state.edgeLimit > 0 && state.edgeLimit <= e.inputEdges.length) {
          const curIdx = state.edgeLimit - 1;
          viewport.drawSegment(sb.shiftedIn[curIdx], sb.shiftedIn[curIdx + 1], { stroke: '#ffffff', lineWidth: 4.0 });
        }

        // Polígono expandido a la derecha
        if (fullDone) {
          const polyVerts = (state.useClean ? sb.shiftedClean : sb.shiftedRaw).slice(0, -1);
          viewport.drawPolygon(polyVerts, {
            fill: e.outputArea < 0 ? 'rgba(239, 68, 68, 0.24)' : 'rgba(16, 185, 129, 0.14)',
            stroke: null
          });
        }

        if (state.useClean && fullDone) {
          drawDirectedSegments(sb.shiftedClean, e.cleanOutEdges, e.cleanOutEdges.length, state.showArrows);
        } else {
          const rawLimit = state.edgeLimit <= 0 ? 0 : e.cumRawCounts[Math.min(state.edgeLimit, e.inputEdges.length) - 1];
          drawDirectedSegments(sb.shiftedRaw, e.rawOutEdges, rawLimit, state.showArrows);
        }

        // Etiquetas de mundo encima de cada polígono
        const inB = computeRectFromPointLists([sb.shiftedIn]);
        const outB = computeRectFromPointLists([sb.shiftedRaw]);
        viewport.drawWorldText('Entrada (' + e.inputEdges.length + ' aristas)', { x: (inB.minX + inB.maxX) * 0.5, y: inB.maxY + 0.8 }, { color: '#bae6fd', font: '600 12px system-ui, sans-serif' });
        viewport.drawWorldText(
          e.outputArea < 0 ? 'Anti-Sombrero (horario −1×)' : ('Expansión (' + e.outputInHats.toFixed(2).replace('.00', '') + ' Hats)'),
          { x: (outB.minX + outB.maxX) * 0.5, y: outB.maxY + 0.8 },
          { color: e.outputArea < 0 ? '#fca5a5' : '#6ee7b7', font: '600 12px system-ui, sans-serif' }
        );
      }
    });

    function updateSidebar() {
      const e = state.exp;
      const isNeg = e.outputArea < 0;
      statsBox.innerHTML = [
        '<h4>Resultado geométrico</h4>',
        '<div class="stat-row"><span>Aristas de entrada</span><strong>' + e.inputEdges.length + ' (' + state.edgeLimit + ' activas)</strong></div>',
        '<div class="stat-row"><span>Aristas expandidas (brutas / limpias)</span><strong>' + e.rawOutEdges.length + ' / ' + e.cleanOutEdges.length + '</strong></div>',
        '<div class="stat-row"><span>Pares de espuela cancelados</span><strong>' + e.spurPairsRemoved + '</strong></div>',
        '<div class="stat-row"><span>Razón de área</span><strong class="' + (isNeg ? 'neg-badge' : '') + '">' + (e.areaRatio >= 0 ? '+' : '') + e.areaRatio.toFixed(2).replace('.00', '') + '×</strong></div>',
        '<div class="stat-row"><span>Equivalente en Hats</span><strong class="' + (isNeg ? 'neg-badge' : '') + '">' + (e.outputInHats >= 0 ? '+' : '') + e.outputInHats.toFixed(2).replace('.00', '') + ' Hats</strong></div>',
        '<p class="muted-note">' + (isNeg
          ? 'El contorno reflejado da la vuelta en sentido horario: cancela exactamente 1 sombrero cuando se une a un sombrero normal.'
          : 'Error de cierre geométrico: ' + e.closeErr.toExponential(1) + ' (encaje exacto).') + '</p>'
      ].join('');

      rangeBox.innerHTML = [
        '<h4>Recorrido arista a arista (0..' + e.inputEdges.length + ')</h4>',
        '<input type="range" class="pentagrid-slider" min="0" max="' + e.inputEdges.length + '" value="' + state.edgeLimit + '" data-role="edge-slider" />'
      ].join('');
      rangeBox.querySelector('[data-role="edge-slider"]').addEventListener('input', function (ev) {
        state.edgeLimit = Number(ev.target.value);
        updateSidebar();
        viewport.requestRender();
      });
    }

    function loadShape(kind, fitCam) {
      state.shapeKind = kind;
      state.exp = algo4.expandHatOutlineStepByStep(kind);
      state.edgeLimit = state.exp.inputEdges.length;
      if (fitCam || !state.initializedCam) {
        viewport.fitWorldRect(getSideBySideData().fullRect, 0.86);
        state.initializedCam = true;
      } else {
        viewport.requestRender();
      }
      updateSidebar();
    }

    shapeBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const k = btn.getAttribute('data-h7');
        shapeBtns.forEach(function (b) { b.classList.toggle('active', b === btn); });
        loadShape(k, false); // Preserva zoom y centrado
      });
    });

    container.querySelector('[data-anim="prev"]').addEventListener('click', function () {
      state.edgeLimit = Math.max(0, state.edgeLimit - 1);
      updateSidebar();
      viewport.requestRender();
    });
    container.querySelector('[data-anim="next"]').addEventListener('click', function () {
      state.edgeLimit = Math.min(state.exp.inputEdges.length, state.edgeLimit + 1);
      updateSidebar();
      viewport.requestRender();
    });
    container.querySelector('[data-anim="all"]').addEventListener('click', function () {
      state.edgeLimit = state.exp.inputEdges.length;
      updateSidebar();
      viewport.requestRender();
    });
    chkClean.addEventListener('change', function () {
      state.useClean = chkClean.checked;
      viewport.requestRender();
    });
    chkArrows.addEventListener('change', function () {
      state.showArrows = chkArrows.checked;
      viewport.requestRender();
    });
    container.querySelector('[data-role="center-cam"]').addEventListener('click', function () {
      viewport.fitWorldRect(getSideBySideData().fullRect, 0.86);
    });

    loadShape('hat', true);
    return {
      setShape: function (k) {
        shapeBtns.forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-h7') === k); });
        loadShape(k, false);
      },
      viewport: viewport
    };
  }

  // =========================================================================
  // Capítulo 13: Pentagrids singulares (P3) y Teselados Singulares de The Hat
  // =========================================================================

  function mountSingularTilingsLab(container) {
    if (!container || !algo4 || !renderer) return null;

    container.innerHTML = [
      '<div class="lab-shell">',
      '  <div class="lab-toolbar">',
      '    <div class="btn-group">',
      '      <button type="button" class="btn btn-sm active" data-tab="pentagrid">A · Pentagrid de De Bruijn (P3)</button>',
      '      <button type="button" class="btn btn-sm" data-tab="hats">B · Singulares exactos en The Hat</button>',
      '    </div>',
      '    <div class="btn-group" data-role="subcontrols"></div>',
      '    <div class="btn-group">',
      '      <button type="button" class="btn btn-sm" data-action="chirality">Teselas vs Antiteselas</button>',
      '      <button type="button" class="btn btn-sm" data-role="center-cam">⌖ Centrar</button>',
      '    </div>',
      '  </div>',
      '  <div class="lab-grid">',
      '    <div class="canvas-stage">',
      '      <canvas class="lab-canvas" aria-label="Pentagrids singulares y teselados singulares de The Hat"></canvas>',
      '      <div class="canvas-hint" data-role="hint">Explora la transición singular en ε = 0 (hexágonos/decágono) o gusanos de Conway en The Hat</div>',
      '    </div>',
      '    <aside class="lab-sidebar">',
      '      <h3>Singularidad y Gusanos</h3>',
      '      <div class="stat-box" data-role="sing-ctrl"></div>',
      '      <div class="stat-box" data-role="sing-stats"></div>',
      '    </aside>',
      '  </div>',
      '</div>'
    ].join('');

    const canvas = container.querySelector('canvas');
    const tabBtns = Array.from(container.querySelectorAll('[data-tab]'));
    const subControls = container.querySelector('[data-role="subcontrols"]');
    const chirBtn = container.querySelector('[data-action="chirality"]');
    const ctrlBox = container.querySelector('[data-role="sing-ctrl"]');
    const statsBox = container.querySelector('[data-role="sing-stats"]');

    const state = {
      tab: 'pentagrid', // 'pentagrid' | 'hats'
      pgPreset: 'cartwheel',
      epsilon: 0,
      showGridLines: false,
      hatKind: 'twofold_PP',
      hatLevel: 3,
      hatView: 'diff', // 'A' | 'B' | 'diff'
      chiralityMode: false,
      data: null,
      initializedTab: null
    };

    const viewport = renderer.createViewport(canvas, {
      onRender: function () {
        viewport.clear();
        if (!state.data) return;

        if (state.tab === 'pentagrid') {
          const pg = state.data;
          for (let i = 0; i < pg.faces.length; i++) {
            const f = pg.faces[i];
            let fill = '#0284c7';
            let stroke = '#0f172a';
            if (f.isSingular) {
              fill = '#ef4444';
              stroke = '#fef08a';
            } else if (f.kind === 'thin') {
              fill = '#f59e0b';
            }
            viewport.drawPolygon(f.verts, {
              fill: fill,
              stroke: stroke,
              lineWidth: f.isSingular ? 2.4 : 0.9
            });
          }
          if (state.showGridLines) {
            for (let i = 0; i < pg.gridLines.length; i++) {
              const ln = pg.gridLines[i];
              viewport.drawSegment(ln.a, ln.b, { stroke: 'rgba(226, 232, 240, 0.25)', lineWidth: 1.0 });
            }
          }
        } else {
          const hs = state.data;
          const dimDiff = state.hatView === 'diff';
          const list = state.hatView === 'B' ? hs.hatsB : hs.hatsA;
          for (let i = 0; i < list.length; i++) {
            const h = list[i];
            if (state.chiralityMode) {
              viewport.drawHat(h.xf, {
                kind: h.baseKind,
                isReflected: h.isReflected,
                colorMode: 'chirality',
                alpha: (dimDiff && h.isSame) ? 0.42 : 0.96,
                stroke: h.isVariablePath ? '#fef08a' : undefined
              });
            } else {
              let fill = h.isSame ? '#1e293b' : (state.hatView === 'B' ? '#ec4899' : '#f59e0b');
              if (h.baseKind === 'P' && !h.isVariablePath) fill = '#334155';
              viewport.drawHat(h.xf, {
                kind: h.baseKind,
                isReflected: h.isReflected,
                fill: fill,
                stroke: h.isVariablePath ? '#ffffff' : '#64748b',
                alpha: (dimDiff && h.isSame) ? 0.45 : 0.95,
                lineWidth: h.isVariablePath ? 1.8 : 0.85
              });
            }
          }
          if (dimDiff) {
            for (let i = 0; i < hs.hatsB.length; i++) {
              const hb = hs.hatsB[i];
              if (hb.isSame) continue;
              viewport.drawPolygon(hb.poly, {
                fill: 'rgba(236, 72, 153, 0.32)',
                stroke: '#f472b6',
                lineWidth: 1.5,
                dashed: [4, 3]
              });
            }
          }
          viewport.drawPolygon(hs.outlineXY, { stroke: '#38bdf8', lineWidth: 1.8, dashed: [5, 4] });
        }
      }
    });

    function rebuildControlsAndData(fitCam) {
      if (state.tab === 'pentagrid') {
        state.data = algo4.computePentagridTiling(state.pgPreset, state.epsilon);
        chirBtn.style.display = 'none';
        subControls.innerHTML = [
          '<button type="button" class="btn btn-sm ' + (state.pgPreset === 'threeway' ? 'active' : '') + '" data-pg="threeway">Cruce 3-vías (hexágonos)</button>',
          '<button type="button" class="btn btn-sm ' + (state.pgPreset === 'cartwheel' ? 'active' : '') + '" data-pg="cartwheel">Rueda 5-vías (decágono)</button>',
          '<label class="toggle-chip"><input type="checkbox" data-pglines ' + (state.showGridLines ? 'checked' : '') + ' /> Mostrar rejilla 5×72°</label>'
        ].join('');

        subControls.querySelectorAll('[data-pg]').forEach(function (b) {
          b.addEventListener('click', function () {
            state.pgPreset = b.getAttribute('data-pg');
            rebuildControlsAndData(false);
          });
        });
        subControls.querySelector('[data-pglines]').addEventListener('change', function (e) {
          state.showGridLines = e.target.checked;
          viewport.requestRender();
        });

        ctrlBox.innerHTML = [
          '<h4>Perturbación singular ε = ' + state.epsilon.toFixed(3) + '</h4>',
          '<input type="range" class="pentagrid-slider" min="-0.08" max="0.08" step="0.01" value="' + state.epsilon + '" data-eps-slider />',
          '<div class="btn-group" style="margin-top:6px;">',
          '  <button type="button" class="btn btn-sm" data-eps="-0.04">ε = −0.04</button>',
          '  <button type="button" class="btn btn-sm" data-eps="0">ε = 0 (Singular)</button>',
          '  <button type="button" class="btn btn-sm" data-eps="0.04">ε = +0.04</button>',
          '</div>'
        ].join('');

        ctrlBox.querySelector('[data-eps-slider]').addEventListener('input', function (e) {
          state.epsilon = Number(e.target.value);
          state.data = algo4.computePentagridTiling(state.pgPreset, state.epsilon);
          updateStats();
          ctrlBox.querySelector('h4').textContent = 'Perturbación singular ε = ' + state.epsilon.toFixed(3);
          viewport.requestRender();
        });
        ctrlBox.querySelectorAll('[data-eps]').forEach(function (b) {
          b.addEventListener('click', function () {
            state.epsilon = Number(b.getAttribute('data-eps'));
            rebuildControlsAndData(false);
          });
        });
      } else {
        state.data = algo4.computeSingularHatTiling(state.hatKind, state.hatLevel);
        chirBtn.style.display = '';
        subControls.innerHTML = [
          '<button type="button" class="btn btn-sm ' + (state.hatKind === 'threefold_THT' ? 'active' : '') + '" data-hk="threefold_THT">3× (T→H→T, 120°)</button>',
          '<button type="button" class="btn btn-sm ' + (state.hatKind === 'twofold_PP' ? 'active' : '') + '" data-hk="twofold_PP">2× (P→P, 180°)</button>',
          '<button type="button" class="btn btn-sm ' + (state.hatKind === 'sixfold_H' ? 'active' : '') + '" data-hk="sixfold_H">6× (H, 120°)</button>',
          '<button type="button" class="btn btn-sm ' + (state.hatLevel === 2 ? 'active' : '') + '" data-hl="2">Nv.2</button>',
          '<button type="button" class="btn btn-sm ' + (state.hatLevel === 3 ? 'active' : '') + '" data-hl="3">Nv.3</button>'
        ].join('');

        subControls.querySelectorAll('[data-hk]').forEach(function (b) {
          b.addEventListener('click', function () {
            state.hatKind = b.getAttribute('data-hk');
            rebuildControlsAndData(false);
          });
        });
        subControls.querySelectorAll('[data-hl]').forEach(function (b) {
          b.addEventListener('click', function () {
            state.hatLevel = Number(b.getAttribute('data-hl'));
            rebuildControlsAndData(false);
          });
        });

        ctrlBox.innerHTML = [
          '<h4>Vista de rotación singular (' + state.data.rotDeg + '°)</h4>',
          '<div class="btn-group">',
          '  <button type="button" class="btn btn-sm ' + (state.hatView === 'A' ? 'active' : '') + '" data-hv="A">Original (0°)</button>',
          '  <button type="button" class="btn btn-sm ' + (state.hatView === 'B' ? 'active' : '') + '" data-hv="B">Rotado (' + state.data.rotDeg + '°)</button>',
          '  <button type="button" class="btn btn-sm ' + (state.hatView === 'diff' ? 'active' : '') + '" data-hv="diff">Superponer gusano</button>',
          '</div>'
        ].join('');
        ctrlBox.querySelectorAll('[data-hv]').forEach(function (b) {
          b.addEventListener('click', function () {
            state.hatView = b.getAttribute('data-hv');
            rebuildControlsAndData(false);
          });
        });
      }

      if (fitCam || state.initializedTab !== state.tab) {
        viewport.fitWorldRect(state.data.bounds, 0.88);
        state.initializedTab = state.tab;
      } else {
        viewport.requestRender();
      }
      updateStats();
    }

    function updateStats() {
      if (state.tab === 'pentagrid') {
        const pg = state.data;
        statsBox.innerHTML = [
          '<h4>Celdas duales generadas</h4>',
          '<div class="stat-row"><span>Rombos gruesos (72°)</span><strong>' + pg.thickCount + '</strong></div>',
          '<div class="stat-row"><span>Rombos finos (36°)</span><strong>' + pg.thinCount + '</strong></div>',
          '<div class="stat-row"><span>Polígonos singulares (hex/dec)</span><strong class="' + (pg.singularCount > 0 ? 'neg-badge' : '') + '">' + pg.singularCount + '</strong></div>',
          '<p class="muted-note">' + (pg.singularCount > 0
            ? 'En rojo: huecos singulares donde 3 o 5 rectas cruzan un mismo punto. Desliza ε para resolverlos en dos direcciones opuestas.'
            : 'Perturbación regular: todos los polígonos son rombos P3 auténticos; compara ε < 0 frente a ε > 0 para ver el gusano invertirse.') + '</p>'
        ].join('');
      } else {
        const hs = state.data;
        statsBox.innerHTML = [
          '<h4>Cotejo singular exacto Z[ω]</h4>',
          '<div class="stat-row"><span>Sombreros en parches</span><strong>' + hs.total + '</strong></div>',
          '<div class="stat-row"><span>Idénticos al rotar</span><strong style="color:#38bdf8">' + hs.sameCount + '</strong></div>',
          '<div class="stat-row"><span>Sendero singular (cambian)</span><strong style="color:#fbbf24">' + hs.diffCount + '</strong></div>',
          '<p class="muted-note">' + escHtml(hs.description) + '</p>'
        ].join('');
      }
    }

    tabBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.tab = btn.getAttribute('data-tab');
        tabBtns.forEach(function (b) { b.classList.toggle('active', b === btn); });
        rebuildControlsAndData(true); // Nuevo espacio de coordenadas al cambiar de pestaña
      });
    });

    chirBtn.addEventListener('click', function () {
      state.chiralityMode = !state.chiralityMode;
      chirBtn.classList.toggle('active', state.chiralityMode);
      viewport.requestRender();
    });

    container.querySelector('[data-role="center-cam"]').addEventListener('click', function () {
      viewport.fitWorldRect(state.data.bounds, 0.88);
    });

    rebuildControlsAndData(true);
    return {
      setPentagridCartwheel: function (eps) {
        state.tab = 'pentagrid';
        state.pgPreset = 'cartwheel';
        state.epsilon = eps != null ? eps : 0;
        tabBtns.forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-tab') === 'pentagrid'); });
        rebuildControlsAndData(true);
      },
      setHatSingular: function (kind) {
        state.tab = 'hats';
        state.hatKind = kind;
        state.hatView = 'diff';
        tabBtns.forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-tab') === 'hats'); });
        rebuildControlsAndData(true);
      },
      viewport: viewport
    };
  }

  // =========================================================================
  // Capítulo 14: Estrellas + Hélices Periódicas, Límites y Sistemas HHTPFFF
  // =========================================================================

  function mountStarsPropellersLab(container) {
    if (!container || !algo4 || !renderer) return null;

    container.innerHTML = [
      '<div class="lab-shell">',
      '  <div class="lab-toolbar">',
      '    <div class="btn-group">',
      '      <button type="button" class="btn btn-sm active" data-sp="periodic0">Periódico Nv.0 (Estrellas + Hélices)</button>',
      '      <button type="button" class="btn btn-sm" data-sp="periodic1">Periódico Nv.1 (Expansión H7/H8)</button>',
      '      <button type="button" class="btn btn-sm" data-sp="limit_star">Límite: Estrella única (6×)</button>',
      '      <button type="button" class="btn btn-sm" data-sp="limit_propeller">Límite: Hélice única (3×)</button>',
      '    </div>',
      '    <div class="btn-group">',
      '      <button type="button" class="btn btn-sm" data-action="chirality">Teselas vs Antiteselas</button>',
      '      <button type="button" class="btn btn-sm" data-role="center-cam">⌖ Centrar</button>',
      '    </div>',
      '  </div>',
      '  <div class="lab-grid">',
      '    <div class="canvas-stage">',
      '      <canvas class="lab-canvas" aria-label="Teselados periódicos y límites con estrellas y hélices"></canvas>',
      '      <div class="canvas-hint">Estrellas invariantes (+1×) y hélices (+9 sombreros por nivel) en la familia Houston–Mostert</div>',
      '    </div>',
      '    <aside class="lab-sidebar">',
      '      <h3>Defectos y Sistemas Hat</h3>',
      '      <div class="stat-box" data-role="sp-stats"></div>',
      '      <div class="stat-box" data-role="sys-box"></div>',
      '    </aside>',
      '  </div>',
      '</div>'
    ].join('');

    const canvas = container.querySelector('canvas');
    const modeBtns = Array.from(container.querySelectorAll('[data-sp]'));
    const chirBtn = container.querySelector('[data-action="chirality"]');
    const statsBox = container.querySelector('[data-role="sp-stats"]');
    const sysBox = container.querySelector('[data-role="sys-box"]');

    const state = {
      mode: 'periodic0',
      chiralityMode: false,
      selectedSysId: 'hhtpfff',
      spData: null,
      initializedMode: null
    };

    const POLY_COLORS = {
      star: { fill: '#f43f5e', stroke: '#fecdd3' },
      propeller: { fill: '#8b5cf6', stroke: '#ddd6fe' },
      propeller_exp: { fill: 'rgba(16, 185, 129, 0.25)', stroke: '#34d399' }
    };

    const viewport = renderer.createViewport(canvas, {
      onRender: function () {
        viewport.clear();
        const sp = state.spData;
        if (!sp) return;

        if (sp.hats && sp.hats.length > 0) {
          for (let i = 0; i < sp.hats.length; i++) {
            const h = sp.hats[i];
            if (state.chiralityMode) {
              viewport.drawHat(h.poly, {
                kind: h.baseKind || 'F',
                isReflected: h.isReflected,
                colorMode: 'chirality'
              });
            } else {
              const hues = ['#0284c7', '#d97706', '#059669'];
              viewport.drawHat(h.poly, {
                fill: hues[(h.sector || 0) % 3],
                stroke: '#e2e8f0',
                lineWidth: 0.9,
                alpha: 0.9
              });
            }
          }
        }

        for (let i = 0; i < sp.polygons.length; i++) {
          const p = sp.polygons[i];
          const c = POLY_COLORS[p.kind] || POLY_COLORS.propeller;
          viewport.drawPolygon(p.verts, {
            fill: c.fill,
            stroke: c.stroke,
            lineWidth: p.kind === 'star' ? 1.8 : 1.5
          });
        }
      }
    });

    function renderSystemSelector() {
      const comps = algo4.HAT_SYSTEMS_COMPARISON;
      const cur = comps.find(function (c) { return c.id === state.selectedSysId; }) || comps[0];
      sysBox.innerHTML = [
        '<h4>Los 5 sistemas de sustitución</h4>',
        '<div class="btn-group" style="margin-bottom:8px;">' + comps.map(function (c) {
          return '<button type="button" class="btn btn-sm ' + (c.id === cur.id ? 'active' : '') + '" data-sys="' + c.id + '">' +
            escHtml(c.id.toUpperCase()) + '</button>';
        }).join('') + '</div>',
        '<div class="system-card">',
        '  <div class="stat-row"><span>Sistema</span><strong>' + escHtml(cur.name) + '</strong></div>',
        '  <div class="stat-row"><span>Piezas</span><strong>' + escHtml(cur.tilesCount) + '</strong></div>',
        '  <div class="stat-row"><span>¿Admite transductor?</span><strong>' + escHtml(cur.transducer) + '</strong></div>',
        '  <p class="muted-note"><strong>Mejor uso:</strong> ' + escHtml(cur.bestFor) + '.</p>',
        '  <p class="muted-note"><strong>Veredicto:</strong> ' + escHtml(cur.verdict) + '.</p>',
        '</div>'
      ].join('');

      sysBox.querySelectorAll('[data-sys]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.selectedSysId = b.getAttribute('data-sys');
          renderSystemSelector();
        });
      });
    }

    function loadMode(m, fitCam) {
      state.mode = m;
      state.spData = algo4.generateStarPropellerPeriodic(m);
      if (fitCam || state.initializedMode === null) {
        viewport.fitWorldRect(state.spData.bounds, 0.88);
        state.initializedMode = m;
      } else {
        viewport.requestRender();
      }

      statsBox.innerHTML = [
        '<h4>Geometría Estrellas + Hélices</h4>',
        '<div class="stat-row"><span>Polígonos defecto</span><strong>' + state.spData.polygons.length + '</strong></div>',
        '<div class="stat-row"><span>Sombreros circundantes</span><strong>' + state.spData.hats.length + '</strong></div>',
        '<p class="muted-note">' + escHtml(state.spData.summary) + '</p>'
      ].join('');
    }

    modeBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const m = btn.getAttribute('data-sp');
        modeBtns.forEach(function (b) { b.classList.toggle('active', b === btn); });
        loadMode(m, false); // Preserva zoom y centrado
      });
    });

    chirBtn.addEventListener('click', function () {
      state.chiralityMode = !state.chiralityMode;
      chirBtn.classList.toggle('active', state.chiralityMode);
      viewport.requestRender();
    });

    container.querySelector('[data-role="center-cam"]').addEventListener('click', function () {
      viewport.fitWorldRect(state.spData.bounds, 0.88);
    });

    loadMode('periodic0', true);
    renderSystemSelector();
    return {
      setMode: function (m) {
        modeBtns.forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-sp') === m); });
        loadMode(m, false);
      },
      selectSystem: function (sysId) {
        state.selectedSysId = sysId;
        renderSystemSelector();
      },
      viewport: viewport
    };
  }

  ns.algo4View = {
    mountEquivalenceLab: mountEquivalenceLab,
    mountH7H8Lab: mountH7H8Lab,
    mountSingularTilingsLab: mountSingularTilingsLab,
    mountStarsPropellersLab: mountStarsPropellersLab
  };
})(typeof window !== 'undefined' ? window : globalThis);
