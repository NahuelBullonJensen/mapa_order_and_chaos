/**
 * @fileoverview Renderizador GPU WebGL2 con origen flotante (Floating Origin Float64 -> Float32)
 * para zoom profundo hasta 12,000x a grandes distancias axiales sin vibración de precisión.
 */
(function (globalScope) {
  'use strict';

  const ns = (globalScope.OACGameMap = globalScope.OACGameMap || {});
  const htpf = ns.htpf || (typeof require === 'function' ? require('../core/htpf-infinite.js') : null);
  const grid = ns.grid || (typeof require === 'function' ? require('../core/hex-kite-grid.js') : null);

  const HAT_TRI_INDICES = Object.freeze([
    0, 1, 2, 0, 2, 3, 12, 0, 3, 12, 3, 4, 12, 4, 5, 5, 6, 7, 5, 7, 8, 12, 5, 8, 8, 9, 10, 8, 10, 11, 8, 11, 12
  ]);

  const KIND_INFO = Object.freeze({
    H: { fill: '#9ca3af', antiFill: '#2563eb' },
    T: { fill: '#f8fafc', antiFill: '#3b82f6' },
    P: { fill: '#eab308', antiFill: '#2563eb' },
    F: { fill: '#b47842', antiFill: '#2563eb' }
  });

  function getTileStyle(kind, isReflected, colorMode) {
    const mode = colorMode || 'htpf';
    if (mode === 'classic') {
      return {
        fill: isReflected ? '#38bdf8' : '#dbeafe',
        stroke: '#0f172a'
      };
    }
    if (mode === 'chirality') {
      return {
        fill: isReflected ? '#2563eb' : '#94a3b8',
        stroke: isReflected ? '#93c5fd' : '#0f172a'
      };
    }
    const info = KIND_INFO[kind] || KIND_INFO.H;
    return {
      fill: isReflected ? info.antiFill : info.fill,
      stroke: 'rgba(11, 13, 18, 0.78)'
    };
  }

  function parseCssColor(css, alphaOverride) {
    const str = String(css || '#38bdf8').trim();
    if (str[0] === '#') {
      const hex = str.slice(1);
      if (hex.length === 3) {
        return [
          parseInt(hex[0] + hex[0], 16) / 255,
          parseInt(hex[1] + hex[1], 16) / 255,
          parseInt(hex[2] + hex[2], 16) / 255,
          alphaOverride != null ? alphaOverride : 1
        ];
      }
      if (hex.length >= 6) {
        return [
          parseInt(hex.slice(0, 2), 16) / 255,
          parseInt(hex.slice(2, 4), 16) / 255,
          parseInt(hex.slice(4, 6), 16) / 255,
          alphaOverride != null ? alphaOverride : 1
        ];
      }
    }
    const m = str.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (m) {
      const a = alphaOverride != null ? alphaOverride : (m[4] != null ? Number(m[4]) : 1);
      return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255, a];
    }
    return [0.22, 0.74, 0.97, alphaOverride != null ? alphaOverride : 1];
  }

  function pushPolyTriFanOrClip(outArr, pts, ox, oy, r, g, b, a) {
    if (!pts || pts.length < 3) return;
    if (pts.length === 4) {
      const idxs = [0, 1, 2, 0, 2, 3];
      for (let i = 0; i < idxs.length; i++) {
        const p = pts[idxs[i]];
        outArr.push(p.x - ox, p.y - oy, r, g, b, a);
      }
      return;
    }
    if (pts.length === 13) {
      for (let i = 0; i < HAT_TRI_INDICES.length; i++) {
        const p = pts[HAT_TRI_INDICES[i]];
        outArr.push(p.x - ox, p.y - oy, r, g, b, a);
      }
      return;
    }
    function cross2(ax, ay, bx, by, cx, cy) {
      return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    }
    function inTri(px, py, ax, ay, bx, by, cx, cy) {
      return cross2(ax, ay, bx, by, px, py) >= 0 &&
             cross2(bx, by, cx, cy, px, py) >= 0 &&
             cross2(cx, cy, ax, ay, px, py) >= 0;
    }
    let area2 = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % pts.length];
      area2 += p.x * q.y - q.x * p.y;
    }
    const rem = pts.map(function (_, i) { return i; });
    if (area2 < 0) rem.reverse();
    let guard = 0;
    while (rem.length > 3 && guard < 200) {
      guard++;
      let clipped = false;
      for (let i = 0; i < rem.length; i++) {
        const i0 = rem[(i + rem.length - 1) % rem.length];
        const i1 = rem[i];
        const i2 = rem[(i + 1) % rem.length];
        const A = pts[i0], B = pts[i1], C = pts[i2];
        if (cross2(A.x, A.y, B.x, B.y, C.x, C.y) <= 1e-8) continue;
        let hasInside = false;
        for (let j = 0; j < rem.length; j++) {
          const k = rem[j];
          if (k === i0 || k === i1 || k === i2) continue;
          if (inTri(pts[k].x, pts[k].y, A.x, A.y, B.x, B.y, C.x, C.y)) {
            hasInside = true;
            break;
          }
        }
        if (!hasInside) {
          outArr.push(
            A.x - ox, A.y - oy, r, g, b, a,
            B.x - ox, B.y - oy, r, g, b, a,
            C.x - ox, C.y - oy, r, g, b, a
          );
          rem.splice(i, 1);
          clipped = true;
          break;
        }
      }
      if (!clipped) break;
    }
    if (rem.length === 3) {
      const A = pts[rem[0]], B = pts[rem[1]], C = pts[rem[2]];
      outArr.push(
        A.x - ox, A.y - oy, r, g, b, a,
        B.x - ox, B.y - oy, r, g, b, a,
        C.x - ox, C.y - oy, r, g, b, a
      );
    }
  }

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const info = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error('WebGL2 shader error: ' + info);
    }
    return sh;
  }

  function linkProgram(gl, vsSrc, fsSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error('WebGL2 program error: ' + info);
    }
    return {
      prog: prog,
      uCam: gl.getUniformLocation(prog, 'u_cam'),
      uScale: gl.getUniformLocation(prog, 'u_scale'),
      uHalfView: gl.getUniformLocation(prog, 'u_halfView')
    };
  }

  /**
   * Crea un renderizador GPU WebGL2 con origen flotante sobre `glCanvas`.
   * @param {HTMLCanvasElement} glCanvas
   */
  function createFloatingWebGLRenderer(glCanvas) {
    if (!glCanvas || typeof glCanvas.getContext !== 'function') {
      return { supported: false };
    }

    let gl = null;
    try {
      gl = glCanvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: false });
    } catch (_) {
      gl = null;
    }
    if (!gl) {
      return { supported: false };
    }

    const hatProg = linkProgram(
      gl,
      `#version 300 es
       layout(location=0) in vec2 a_local;
       layout(location=1) in vec4 a_affA;
       layout(location=2) in vec4 a_affB;
       layout(location=3) in vec4 a_color;
       uniform vec2 u_cam;
       uniform float u_scale;
       uniform vec2 u_halfView;
       out vec4 v_color;
       void main() {
         vec2 worldRel = vec2(
           a_affA.x * a_local.x + a_affA.y * a_local.y + a_affA.z,
           a_affA.w * a_local.x + a_affB.x * a_local.y + a_affB.y
         );
         vec2 ndc = ((worldRel - u_cam) * u_scale) / u_halfView;
         gl_Position = vec4(ndc, 0.0, 1.0);
         v_color = a_color;
       }`,
      `#version 300 es
       precision mediump float;
       in vec4 v_color;
       out vec4 outColor;
       void main() { outColor = v_color; }`
    );

    const polyProg = linkProgram(
      gl,
      `#version 300 es
       layout(location=0) in vec2 a_world;
       layout(location=1) in vec4 a_color;
       uniform vec2 u_cam;
       uniform float u_scale;
       uniform vec2 u_halfView;
       out vec4 v_color;
       void main() {
         vec2 ndc = ((a_world - u_cam) * u_scale) / u_halfView;
         gl_Position = vec4(ndc, 0.0, 1.0);
         v_color = a_color;
       }`,
      `#version 300 es
       precision mediump float;
       in vec4 v_color;
       out vec4 outColor;
       void main() { outColor = v_color; }`
    );

    const segProg = linkProgram(
      gl,
      `#version 300 es
       layout(location=0) in vec2 a_quad;
       layout(location=1) in vec4 a_pts;
       layout(location=2) in float a_width;
       layout(location=3) in vec4 a_color;
       uniform vec2 u_cam;
       uniform float u_scale;
       uniform vec2 u_halfView;
       out vec4 v_color;
       void main() {
         vec2 p1 = (a_pts.xy - u_cam) * u_scale;
         vec2 p2 = (a_pts.zw - u_cam) * u_scale;
         vec2 d = p2 - p1;
         float len = max(length(d), 1e-4);
         vec2 u = d / len;
         vec2 perp = vec2(-u.y, u.x);
         float pad = 0.35 * a_width;
         vec2 p = (p1 - u * pad) + (d + u * (2.0 * pad)) * a_quad.x + perp * (a_quad.y * a_width);
         gl_Position = vec4(p / u_halfView, 0.0, 1.0);
         v_color = a_color;
       }`,
      `#version 300 es
       precision mediump float;
       in vec4 v_color;
       out vec4 outColor;
       void main() { outColor = v_color; }`
    );

    const hatLocalVerts = new Float32Array(HAT_TRI_INDICES.length * 2);
    const canonPts = htpf ? htpf.HAT_VERTICES_XY : [];
    for (let i = 0; i < HAT_TRI_INDICES.length; i++) {
      const pt = canonPts[HAT_TRI_INDICES[i]];
      hatLocalVerts[i * 2] = pt.x;
      hatLocalVerts[i * 2 + 1] = pt.y;
    }

    const hatLocalVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, hatLocalVbo);
    gl.bufferData(gl.ARRAY_BUFFER, hatLocalVerts, gl.STATIC_DRAW);

    const hatInstVbo = gl.createBuffer();
    const hatVao = gl.createVertexArray();
    gl.bindVertexArray(hatVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, hatLocalVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, hatInstVbo);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 48, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 48, 16);
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 48, 32);
    gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);

    const polyVbo = gl.createBuffer();
    const polyVao = gl.createVertexArray();
    gl.bindVertexArray(polyVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, polyVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 8);
    gl.bindVertexArray(null);

    const quadVerts = new Float32Array([
      0, -0.5, 1, -0.5, 1, 0.5,
      0, -0.5, 1, 0.5, 0, 0.5
    ]);
    const quadVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);

    const segInstVbo = gl.createBuffer();
    const segVao = gl.createVertexArray();
    gl.bindVertexArray(segVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, segInstVbo);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 36, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 36, 16);
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 36, 20);
    gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);

    let hatCount = 0;
    let polyVertCount = 0;
    let segCount = 0;
    let lastCacheKey = '';
    let renderOrigin = { x: 0, y: 0 };

    function pushSeg(outArr, x1, y1, x2, y2, ox, oy, widthPx, rgba) {
      outArr.push(x1 - ox, y1 - oy, x2 - ox, y2 - oy, widthPx, rgba[0], rgba[1], rgba[2], rgba[3]);
    }

    function pushPolyOutline(outArr, pts, ox, oy, widthPx, rgba) {
      if (!pts || pts.length < 2) return;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        pushSeg(outArr, a.x, a.y, b.x, b.y, ox, oy, widthPx, rgba);
      }
    }

    function syncGeometry(bundle, opts, camera) {
      const o = opts || {};
      const cam = camera || { x: 0, y: 0, scale: 32 };
      const maxDelta = Math.max(2.0, Math.min(120.0, 6000 / Math.max(1, cam.scale)));
      const dist = Math.hypot(cam.x - renderOrigin.x, cam.y - renderOrigin.y);
      const originChanged = dist > maxDelta;
      if (originChanged) {
        renderOrigin = { x: cam.x, y: cam.y };
      }

      const key = bundle.dataVersion + '|' + o.colorMode + '|' + o.showHexes + '|' + o.showKites + '|' + o.highlightWorm + '|' + renderOrigin.x.toFixed(3) + ',' + renderOrigin.y.toFixed(3);
      if (key === lastCacheKey) return;
      lastCacheKey = key;

      const ox = renderOrigin.x;
      const oy = renderOrigin.y;
      const hats = bundle.hats;
      const hatData = new Float32Array(hats.length * 12);
      const hatAlpha = o.colorMode === 'chirality' ? 0.90 : 0.72;
      const segs = [];
      const hatStrokeRgba = [0.04, 0.05, 0.08, 0.78];

      for (let i = 0; i < hats.length; i++) {
        const h = hats[i];
        const aff = h.affine;
        const st = getTileStyle(h.kinds[0] || h.baseKind, h.isReflected, o.colorMode);
        const rgba = parseCssColor(st.fill, hatAlpha);
        const base = i * 12;
        hatData[base + 0] = aff[0];
        hatData[base + 1] = aff[1];
        hatData[base + 2] = aff[2] - ox;
        hatData[base + 3] = aff[3];
        hatData[base + 4] = aff[4];
        hatData[base + 5] = aff[5] - oy;
        hatData[base + 6] = 0;
        hatData[base + 7] = 0;
        hatData[base + 8] = rgba[0];
        hatData[base + 9] = rgba[1];
        hatData[base + 10] = rgba[2];
        hatData[base + 11] = rgba[3];

        pushPolyOutline(segs, h.poly, ox, oy, 1.05, hatStrokeRgba);
      }

      if (o.showKites && hats.length > 0 && grid) {
        const kiteSeen = new Set();
        const kiteRgba = [0.08, 0.11, 0.18, 0.36];
        for (let i = 0; i < hats.length; i++) {
          const h = hats[i];
          for (let k = 0; k < 8; k++) {
            const wk = h.worldKites[k];
            const eisPts = grid.kiteVerticesEis(wk[0], wk[1], wk[2]);
            for (let e = 0; e < 4; e++) {
              const pA = eisPts[e];
              const pB = eisPts[(e + 1) % 4];
              const sA = pA[0] + ',' + pA[1];
              const sB = pB[0] + ',' + pB[1];
              const ek = sA < sB ? (sA + '|' + sB) : (sB + '|' + sA);
              if (kiteSeen.has(ek)) continue;
              kiteSeen.add(ek);
              const aXY = grid.eisToXY(pA);
              const bXY = grid.eisToXY(pB);
              pushSeg(segs, aXY.x, aXY.y, bXY.x, bXY.y, ox, oy, 0.7, kiteRgba);
            }
          }
        }
      }

      if (o.showHexes) {
        const hexEdgeSeen = new Set();
        const hexNormalRgba = [0.22, 0.74, 0.97, 0.25];
        const hexOrigRgba = [0.98, 0.80, 0.08, 0.90];
        for (let i = 0; i < bundle.hexes.length; i++) {
          const hx = bundle.hexes[i];
          const isOrig = hx.q === 0 && hx.r === 0;
          const pts = hx.vertsXY;
          if (isOrig) {
            pushPolyOutline(segs, pts, ox, oy, 2.2, hexOrigRgba);
            continue;
          }
          for (let e = 0; e < 6; e++) {
            const pA = pts[e];
            const pB = pts[(e + 1) % 6];
            const sA = Math.round(pA.x * 100) + ',' + Math.round(pA.y * 100);
            const sB = Math.round(pB.x * 100) + ',' + Math.round(pB.y * 100);
            const ek = sA < sB ? (sA + '|' + sB) : (sB + '|' + sA);
            if (hexEdgeSeen.has(ek)) continue;
            hexEdgeSeen.add(ek);
            pushSeg(segs, pA.x, pA.y, pB.x, pB.y, ox, oy, 0.9, hexNormalRgba);
          }
        }
      }

      const ev = bundle.evalResult;
      const polyVerts = [];
      const areaList = ev.areaDraws || ev.hatDraws.concat(ev.kiteDraws);
      for (let i = 0; i < areaList.length; i++) {
        const d = areaList[i];
        if (d.fillAlpha > 0.01) {
          const fc = parseCssColor(d.fillColor, d.fillAlpha);
          pushPolyTriFanOrClip(polyVerts, d.poly, ox, oy, fc[0], fc[1], fc[2], fc[3]);
        }
        if (!d.dashed && d.lineWidth > 0) {
          pushPolyOutline(segs, d.poly, ox, oy, d.lineWidth, parseCssColor(d.strokeColor, 1));
        }
      }

      for (let i = 0; i < ev.outlineDraws.length; i++) {
        const d = ev.outlineDraws[i];
        if (d.fillAlpha > 0.01) {
          const fc = parseCssColor(d.fillColor, d.fillAlpha);
          pushPolyTriFanOrClip(polyVerts, d.pts, ox, oy, fc[0], fc[1], fc[2], fc[3]);
        }
        if (!d.dashed && d.lineWidth > 0) {
          pushPolyOutline(segs, d.pts, ox, oy, d.lineWidth, parseCssColor(d.strokeColor, 1));
        }
      }

      for (let i = 0; i < ev.edgeDraws.length; i++) {
        const d = ev.edgeDraws[i];
        if (!d.dashed && d.lineWidth > 0) {
          const sc = parseCssColor(d.strokeColor, 1);
          pushSeg(segs, d.aXY.x, d.aXY.y, d.bXY.x, d.bXY.y, ox, oy, d.lineWidth, sc);
        }
      }

      if (o.highlightWorm && bundle.wormXfKeys && bundle.wormXfKeys.size > 0) {
        const wRgba = [0.22, 0.74, 0.97, 0.95];
        for (let i = 0; i < hats.length; i++) {
          if (bundle.wormXfKeys.has(hats[i].xfKey)) {
            pushPolyOutline(segs, hats[i].poly, ox, oy, 2.0, wRgba);
          }
        }
      }

      gl.bindBuffer(gl.ARRAY_BUFFER, hatInstVbo);
      gl.bufferData(gl.ARRAY_BUFFER, hatData, gl.DYNAMIC_DRAW);
      hatCount = hats.length;

      const polyArr = new Float32Array(polyVerts);
      gl.bindBuffer(gl.ARRAY_BUFFER, polyVbo);
      gl.bufferData(gl.ARRAY_BUFFER, polyArr, gl.DYNAMIC_DRAW);
      polyVertCount = polyVerts.length / 6;

      const segArr = new Float32Array(segs);
      gl.bindBuffer(gl.ARRAY_BUFFER, segInstVbo);
      gl.bufferData(gl.ARRAY_BUFFER, segArr, gl.DYNAMIC_DRAW);
      segCount = segs.length / 9;
    }

    function setCommonUniforms(info, camera, halfW, halfH) {
      gl.useProgram(info.prog);
      gl.uniform2f(info.uCam, camera.x - renderOrigin.x, camera.y - renderOrigin.y);
      gl.uniform1f(info.uScale, camera.scale);
      gl.uniform2f(info.uHalfView, halfW, halfH);
    }

    function render(camera, cssWidth, cssHeight, dpr) {
      const pxW = Math.max(1, Math.round(cssWidth * dpr));
      const pxH = Math.max(1, Math.round(cssHeight * dpr));
      if (glCanvas.width !== pxW || glCanvas.height !== pxH) {
        glCanvas.width = pxW;
        glCanvas.height = pxH;
      }
      gl.viewport(0, 0, pxW, pxH);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      gl.clearColor(0.043, 0.051, 0.071, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      const halfW = Math.max(1, cssWidth * 0.5);
      const halfH = Math.max(1, cssHeight * 0.5);

      if (hatCount > 0) {
        setCommonUniforms(hatProg, camera, halfW, halfH);
        gl.bindVertexArray(hatVao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, HAT_TRI_INDICES.length, hatCount);
      }

      if (polyVertCount > 0) {
        setCommonUniforms(polyProg, camera, halfW, halfH);
        gl.bindVertexArray(polyVao);
        gl.drawArrays(gl.TRIANGLES, 0, polyVertCount);
      }

      if (segCount > 0) {
        setCommonUniforms(segProg, camera, halfW, halfH);
        gl.bindVertexArray(segVao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, segCount);
      }

      gl.bindVertexArray(null);
    }

    function destroy() {
      [hatLocalVbo, hatInstVbo, polyVbo, quadVbo, segInstVbo].forEach(function (b) {
        if (b) gl.deleteBuffer(b);
      });
      [hatVao, polyVao, segVao].forEach(function (v) {
        if (v) gl.deleteVertexArray(v);
      });
      [hatProg.prog, polyProg.prog, segProg.prog].forEach(function (p) {
        if (p) gl.deleteProgram(p);
      });
    }

    return {
      supported: true,
      syncGeometry: syncGeometry,
      render: render,
      destroy: destroy,
      getRenderOrigin: function () { return { x: renderOrigin.x, y: renderOrigin.y }; },
      getStats: function () {
        return { hatCount: hatCount, polyVertCount: polyVertCount, segCount: segCount };
      }
    };
  }

  const api = {
    HAT_TRI_INDICES: HAT_TRI_INDICES,
    getTileStyle: getTileStyle,
    createFloatingWebGLRenderer: createFloatingWebGLRenderer
  };

  ns.webgl = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
