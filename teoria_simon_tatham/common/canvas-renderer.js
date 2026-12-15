/**
 * @fileoverview Renderizador Canvas 2D HiDPI, cámara interactiva y primitivas de dibujo compartidas.
 */
(function (globalScope) {
  'use strict';

  const ns = (globalScope.TathamHat = globalScope.TathamHat || {});
  const grid = ns.grid;
  const htpf = ns.htpf;
  const palette = ns.palette;

  /**
   * Crea un controlador de lienzo HiDPI con cámara 2D, pan/zoom y capa de dibujo compartida.
   * @param {HTMLCanvasElement} canvas
   * @param {object} [opts]
   */
  function createViewport(canvas, opts) {
    const options = Object.assign({
      interactivePan: true,
      interactiveZoom: true,
      minScale: 3,
      maxScale: 180,
      initialCenter: { x: 0, y: 0 },
      initialScale: 24,
      onRender: null,
      onClickWorld: null,
      onHoverWorld: null,
      onCameraChange: null
    }, opts || {});

    const ctx = canvas.getContext('2d');
    const camera = {
      x: options.initialCenter.x,
      y: options.initialCenter.y,
      scale: options.initialScale
    };
    let cssWidth = Math.max(1, canvas.clientWidth || canvas.width || 640);
    let cssHeight = Math.max(1, canvas.clientHeight || canvas.height || 420);
    let dpr = Math.min(2.5, (globalScope.devicePixelRatio || 1));

    let isDragging = false;
    let dragMoved = false;
    let downX = 0;
    let downY = 0;
    let lastX = 0;
    let lastY = 0;
    let needsRender = true;
    let rafId = 0;

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width || canvas.clientWidth || 640));
      const h = Math.max(1, Math.round(rect.height || canvas.clientHeight || 420));
      const nextDpr = Math.min(2.5, globalScope.devicePixelRatio || 1);
      if (w !== cssWidth || h !== cssHeight || nextDpr !== dpr ||
          canvas.width !== Math.round(w * nextDpr) || canvas.height !== Math.round(h * nextDpr)) {
        cssWidth = w;
        cssHeight = h;
        dpr = nextDpr;
        canvas.width = Math.round(cssWidth * dpr);
        canvas.height = Math.round(cssHeight * dpr);
        requestRender();
      }
    }

    function worldToScreen(pt) {
      return {
        x: (pt.x - camera.x) * camera.scale + cssWidth * 0.5,
        y: cssHeight * 0.5 - (pt.y - camera.y) * camera.scale
      };
    }

    function screenToWorld(pt) {
      return {
        x: camera.x + (pt.x - cssWidth * 0.5) / camera.scale,
        y: camera.y - (pt.y - cssHeight * 0.5) / camera.scale
      };
    }

    function getWorldBounds() {
      const halfW = (cssWidth * 0.5) / camera.scale;
      const halfH = (cssHeight * 0.5) / camera.scale;
      return {
        minX: camera.x - halfW,
        maxX: camera.x + halfW,
        minY: camera.y - halfH,
        maxY: camera.y + halfH
      };
    }

    function fitWorldRect(rect, paddingRatio) {
      const pad = paddingRatio != null ? paddingRatio : 0.86;
      const rw = Math.max(1e-3, rect.maxX - rect.minX);
      const rh = Math.max(1e-3, rect.maxY - rect.minY);
      const scaleX = (cssWidth * pad) / rw;
      const scaleY = (cssHeight * pad) / rh;
      camera.scale = Math.max(options.minScale, Math.min(options.maxScale, Math.min(scaleX, scaleY)));
      camera.x = (rect.minX + rect.maxX) * 0.5;
      camera.y = (rect.minY + rect.maxY) * 0.5;
      requestRender();
      if (options.onCameraChange) options.onCameraChange(getWorldBounds(), camera);
    }

    function computePolyBounds(pts) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let i = 0; i < pts.length; i++) {
        if (pts[i].x < minX) minX = pts[i].x;
        if (pts[i].x > maxX) maxX = pts[i].x;
        if (pts[i].y < minY) minY = pts[i].y;
        if (pts[i].y > maxY) maxY = pts[i].y;
      }
      return { minX, maxX, minY, maxY };
    }

    function clear(bgColor) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = bgColor || palette.GRIDS.background;
      ctx.fillRect(0, 0, cssWidth, cssHeight);
    }

    function tracePoly(pts) {
      if (!pts || pts.length === 0) return;
      const p0 = worldToScreen(pts[0]);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      for (let i = 1; i < pts.length; i++) {
        const pi = worldToScreen(pts[i]);
        ctx.lineTo(pi.x, pi.y);
      }
      ctx.closePath();
    }

    function drawPolygon(pts, style) {
      if (!pts || pts.length < 3) return;
      tracePoly(pts);
      if (style && style.fill) {
        ctx.fillStyle = style.fill;
        ctx.fill();
      }
      if (style && style.stroke) {
        ctx.save();
        if (style.dashed) ctx.setLineDash(style.dashed);
        ctx.strokeStyle = style.stroke;
        ctx.lineWidth = style.lineWidth != null ? style.lineWidth : 1.2;
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.restore();
      }
    }

    function drawHexGrid(bounds) {
      if (camera.scale < 5) return;
      const b = bounds || getWorldBounds();
      const hexes = grid.getVisibleHexagons(b, 420);
      if (hexes.length === 0) return;
      ctx.save();
      ctx.strokeStyle = palette.GRIDS.hexStroke;
      ctx.lineWidth = 1;
      for (let i = 0; i < hexes.length; i++) {
        tracePoly(hexes[i].verticesXY);
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawKiteGrid(bounds) {
      if (camera.scale < 8) return;
      const b = bounds || getWorldBounds();
      const kites = grid.getVisibleKites(b, 260);
      if (kites.length === 0) return;
      ctx.save();
      ctx.strokeStyle = palette.GRIDS.kiteStroke;
      ctx.lineWidth = 0.85;
      for (let i = 0; i < kites.length; i++) {
        tracePoly(kites[i].verticesXY);
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawHat(xfOrPoly, styleOpts) {
      const s = styleOpts || {};
      const poly = Array.isArray(xfOrPoly) ? xfOrPoly : htpf.getHatPolygonXY(xfOrPoly);
      const kind = s.kind || 'H';
      const isReflected = Boolean(s.isReflected);
      const colors = palette.getTileStyle(kind, isReflected, s.colorMode || 'htpf');

      ctx.save();
      if (s.alpha != null) ctx.globalAlpha = s.alpha;
      drawPolygon(poly, {
        fill: s.fill || colors.fill,
        stroke: s.stroke || colors.stroke,
        lineWidth: s.lineWidth != null ? s.lineWidth : Math.max(0.75, Math.min(2.2, camera.scale * 0.055))
      });

      if (s.showKites && !Array.isArray(xfOrPoly)) {
        const kites = htpf.getHatWorldKites(xfOrPoly);
        for (let ki = 0; ki < kites.length; ki++) {
          const k = kites[ki];
          const isSelectedKite = s.selectedKiteIdx === ki;
          drawPolygon(k.verticesXY, {
            fill: isSelectedKite ? 'rgba(56, 189, 248, 0.35)' : null,
            stroke: isSelectedKite ? '#38bdf8' : palette.GRIDS.kiteInternalStroke,
            lineWidth: isSelectedKite ? 2.1 : 1.0,
            dashed: isSelectedKite ? null : [3, 3]
          });
          if (s.showKiteIndices && camera.scale >= 14) {
            let cx = 0, cy = 0;
            for (let vi = 0; vi < k.verticesXY.length; vi++) {
              cx += k.verticesXY[vi].x;
              cy += k.verticesXY[vi].y;
            }
            const sp = worldToScreen({ x: cx / 4, y: cy / 4 });
            ctx.fillStyle = isSelectedKite ? '#ffffff' : 'rgba(15, 23, 42, 0.85)';
            ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(ki), sp.x, sp.y);
          }
        }
      }

      if (s.label && camera.scale >= 10) {
        let cx = 0, cy = 0;
        for (let i = 0; i < poly.length; i++) {
          cx += poly[i].x;
          cy += poly[i].y;
        }
        const sp = worldToScreen({ x: cx / poly.length, y: cy / poly.length });
        ctx.fillStyle = s.labelColor || colors.text;
        ctx.font = '600 ' + Math.max(9, Math.min(13, Math.round(camera.scale * 0.42))) + 'px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(s.label, sp.x, sp.y);
      }
      ctx.restore();
    }

    function drawMetatileOutline(shapeXY, xfOrAffine, level, opts) {
      const o = opts || {};
      const lvStyle = palette.getMetatileLevelStyle(level);
      const aff = !xfOrAffine
        ? htpf.IDENT_AFF
        : Array.isArray(xfOrAffine)
          ? xfOrAffine
          : grid.xfToAffine(xfOrAffine);
      const pts = shapeXY.map(function (p) { return htpf.transPt(aff, p); });
      ctx.save();
      if (o.alpha != null) ctx.globalAlpha = o.alpha;
      if (o.halo) {
        drawPolygon(pts, {
          stroke: 'rgba(11, 13, 18, 0.82)',
          lineWidth: (o.lineWidth || lvStyle.width) + 2.4,
          dashed: o.dashed
        });
      }
      drawPolygon(pts, {
        fill: o.fill || null,
        stroke: o.stroke || lvStyle.stroke,
        lineWidth: o.lineWidth || lvStyle.width,
        dashed: o.dashed
      });
      if (o.label) {
        let cx = 0, cy = 0;
        for (let i = 0; i < pts.length; i++) {
          cx += pts[i].x;
          cy += pts[i].y;
        }
        const sp = worldToScreen({ x: cx / pts.length, y: cy / pts.length });
        ctx.fillStyle = o.stroke || lvStyle.stroke;
        ctx.font = '700 12px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(o.label, sp.x, sp.y);
      }
      ctx.restore();
    }

    function drawViewportBox(rect, label) {
      const pMin = worldToScreen({ x: rect.minX, y: rect.maxY });
      const pMax = worldToScreen({ x: rect.maxX, y: rect.minY });
      const w = pMax.x - pMin.x;
      const h = pMax.y - pMin.y;
      ctx.save();
      ctx.fillStyle = palette.GRIDS.viewportFill;
      ctx.fillRect(pMin.x, pMin.y, w, h);
      ctx.strokeStyle = palette.GRIDS.viewportStroke;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(pMin.x, pMin.y, w, h);
      if (label) {
        ctx.setLineDash([]);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(pMin.x, Math.max(4, pMin.y - 20), 118, 18);
        ctx.fillStyle = palette.GRIDS.viewportStroke;
        ctx.font = '600 11px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, pMin.x + 6, Math.max(13, pMin.y - 11));
      }
      ctx.restore();
    }

    function drawPruningCircle(cx, cy, radius, state) {
      const sp = worldToScreen({ x: cx, y: cy });
      const sr = radius * camera.scale;
      ctx.save();
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sr, 0, Math.PI * 2);
      if (state === 'pruned') {
        ctx.fillStyle = palette.GRIDS.prunedFill;
        ctx.fill();
        ctx.strokeStyle = palette.GRIDS.prunedStroke;
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = 1.6;
      } else {
        ctx.strokeStyle = state === 'active' ? palette.GRIDS.activeStroke : palette.GRIDS.expandedStroke;
        ctx.setLineDash([3, 4]);
        ctx.lineWidth = state === 'active' ? 2.1 : 1.25;
      }
      ctx.stroke();
      ctx.restore();
    }

    function drawSegment(p1, p2, style) {
      const s1 = worldToScreen(p1);
      const s2 = worldToScreen(p2);
      ctx.save();
      if (style && style.dashed) ctx.setLineDash(style.dashed);
      ctx.strokeStyle = (style && style.stroke) || '#ffffff';
      ctx.lineWidth = (style && style.lineWidth) || 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s1.x, s1.y);
      ctx.lineTo(s2.x, s2.y);
      ctx.stroke();
      ctx.restore();
    }

    function drawWorldText(worldPt, text, style) {
      const sp = worldToScreen(worldPt);
      ctx.save();
      ctx.fillStyle = (style && style.color) || '#f8fafc';
      ctx.font = (style && style.font) || '600 12px system-ui, sans-serif';
      ctx.textAlign = (style && style.align) || 'center';
      ctx.textBaseline = (style && style.baseline) || 'middle';
      if (style && style.halo) {
        ctx.strokeStyle = 'rgba(11, 13, 18, 0.9)';
        ctx.lineWidth = 3.5;
        ctx.strokeText(text, sp.x, sp.y);
      }
      ctx.fillText(text, sp.x, sp.y);
      ctx.restore();
    }

    function requestRender() {
      needsRender = true;
      if (!rafId && typeof globalScope.requestAnimationFrame === 'function') {
        rafId = globalScope.requestAnimationFrame(renderNow);
      }
    }

    function renderNow() {
      rafId = 0;
      if (!needsRender) return;
      needsRender = false;
      if (options.onRender) {
        options.onRender(api, ctx, getWorldBounds(), camera);
      }
    }

    function getCanvasPoint(evt) {
      const rect = canvas.getBoundingClientRect();
      return { x: evt.clientX - rect.left, y: evt.clientY - rect.top };
    }

    canvas.addEventListener('pointerdown', function (evt) {
      if (evt.button !== 0) return;
      const pt = getCanvasPoint(evt);
      isDragging = true;
      dragMoved = false;
      downX = pt.x;
      downY = pt.y;
      lastX = pt.x;
      lastY = pt.y;
      if (canvas.setPointerCapture) {
        try { canvas.setPointerCapture(evt.pointerId); } catch (_) {}
      }
    });

    canvas.addEventListener('pointermove', function (evt) {
      const pt = getCanvasPoint(evt);
      if (isDragging && options.interactivePan) {
        const dx = pt.x - lastX;
        const dy = pt.y - lastY;
        if (Math.hypot(pt.x - downX, pt.y - downY) > 4) {
          dragMoved = true;
        }
        if (dragMoved) {
          camera.x -= dx / camera.scale;
          camera.y += dy / camera.scale;
          lastX = pt.x;
          lastY = pt.y;
          requestRender();
          if (options.onCameraChange) options.onCameraChange(getWorldBounds(), camera);
        }
        return;
      }
      if (options.onHoverWorld) {
        options.onHoverWorld(screenToWorld(pt), pt);
      }
    });

    canvas.addEventListener('pointerup', function (evt) {
      if (!isDragging) return;
      const pt = getCanvasPoint(evt);
      const wasClick = !dragMoved;
      isDragging = false;
      if (canvas.releasePointerCapture) {
        try { canvas.releasePointerCapture(evt.pointerId); } catch (_) {}
      }
      if (wasClick && options.onClickWorld) {
        options.onClickWorld(screenToWorld(pt), pt);
      }
    });

    canvas.addEventListener('pointerleave', function () {
      if (options.onHoverWorld && !isDragging) {
        options.onHoverWorld(null, null);
      }
    });

    if (options.interactiveZoom) {
      canvas.addEventListener('wheel', function (evt) {
        evt.preventDefault();
        const pt = getCanvasPoint(evt);
        const before = screenToWorld(pt);
        const factor = evt.deltaY < 0 ? 1.14 : 1 / 1.14;
        camera.scale = Math.max(options.minScale, Math.min(options.maxScale, camera.scale * factor));
        const after = screenToWorld(pt);
        camera.x += before.x - after.x;
        camera.y += before.y - after.y;
        requestRender();
        if (options.onCameraChange) options.onCameraChange(getWorldBounds(), camera);
      }, { passive: false });
    }

    let resizeObserver = null;
    if (typeof globalScope.ResizeObserver === 'function') {
      resizeObserver = new globalScope.ResizeObserver(resize);
      resizeObserver.observe(canvas);
    } else if (typeof globalScope.addEventListener === 'function') {
      globalScope.addEventListener('resize', resize);
    }

    const api = {
      canvas,
      ctx,
      camera,
      resize,
      requestRender,
      renderNow,
      worldToScreen,
      screenToWorld,
      getWorldBounds,
      fitWorldRect,
      computePolyBounds,
      clear,
      drawPolygon,
      drawHexGrid,
      drawKiteGrid,
      drawHat,
      drawMetatileOutline,
      drawViewportBox,
      drawPruningCircle,
      drawSegment,
      drawWorldText,
      getCssSize: function () { return { width: cssWidth, height: cssHeight }; },
      destroy: function () {
        if (resizeObserver) resizeObserver.disconnect();
        if (rafId && typeof globalScope.cancelAnimationFrame === 'function') {
          globalScope.cancelAnimationFrame(rafId);
        }
      }
    };

    resize();
    return api;
  }

  const moduleApi = { createViewport };
  ns.renderer = moduleApi;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = moduleApi;
  }
})(typeof window !== 'undefined' ? window : globalThis);
