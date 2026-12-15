/**
 * @fileoverview Red exacta de Eisenstein Z[omega] y grilla hexagonal/cometas [3.4.6.4].
 */
(function (globalScope) {
  'use strict';

  const HR3 = Math.sqrt(3) / 2;

  /** Vectores de salto entre centros hexagonales vecinos en Z[omega]. */
  const HEX_DIRS = [
    [2, 2], [-2, 4], [-4, 2], [-2, -2], [2, -4], [4, -2]
  ];

  /** Desplazamientos desde el centro del hexágono a sus 6 vértices (radio 2). */
  const HEX_CORNERS = [
    [2, 0], [0, 2], [-2, 2], [-2, 0], [0, -2], [2, -2]
  ];

  /** Desplazamientos desde el centro del hexágono a los 6 puntos medios de arista. */
  const HEX_MIDPOINTS = [
    [1, 1], [-1, 2], [-2, 1], [-1, -1], [1, -2], [2, -1]
  ];

  const IDENT_XF = Object.freeze({ rot: 0, refl: 0, tx: 0, ty: 0 });

  function modPos(n, m) {
    return ((n % m) + m) % m;
  }

  function eisAdd(p, q) {
    return [p[0] + q[0], p[1] + q[1]];
  }

  function eisSub(p, q) {
    return [p[0] - q[0], p[1] - q[1]];
  }

  function rot60(p) {
    return [-p[1], p[0] + p[1]];
  }

  function reflX(p) {
    return [p[0] + p[1], -p[1]];
  }

  function eisKey(p) {
    return p[0] + ',' + p[1];
  }

  /**
   * Proyecta un par entero Z[omega] a coordenadas cartesianas (solo para dibujar).
   * @param {number[]} p
   */
  function eisToXY(p) {
    return { x: p[0] + 0.5 * p[1], y: HR3 * p[1] };
  }

  /**
   * Aplica una isometría exacta de D6 x Z^2 a un punto entero p = [a, b].
   * @param {{rot:number, refl:number, tx:number, ty:number}} xf
   * @param {number[]} p
   */
  function applyTransform(xf, p) {
    let q = xf.refl ? reflX(p) : [p[0], p[1]];
    for (let i = 0; i < xf.rot; i++) {
      q = rot60(q);
    }
    return [q[0] + xf.tx, q[1] + xf.ty];
  }

  /**
   * Compone dos transformaciones exactas (primero b, luego a).
   */
  function composeTransform(a, b) {
    const p0 = applyTransform(a, [b.tx, b.ty]);
    if (!a.refl) {
      return {
        rot: (a.rot + b.rot) % 6,
        refl: b.refl,
        tx: p0[0],
        ty: p0[1]
      };
    }
    return {
      rot: (a.rot + (6 - b.rot)) % 6,
      refl: 1 - b.refl,
      tx: p0[0],
      ty: p0[1]
    };
  }

  /**
   * Invierte exactamente una transformación de D6 x Z^2 sin divisiones ni redondeos.
   */
  function invertTransform(a) {
    const rInv = a.refl ? a.rot : (6 - a.rot) % 6;
    const t = applyTransform({ rot: rInv, refl: a.refl, tx: 0, ty: 0 }, [-a.tx, -a.ty]);
    return { rot: rInv, refl: a.refl, tx: t[0], ty: t[1] };
  }

  function xfKey(xf) {
    return xf.rot + ',' + xf.refl + ',' + xf.tx + ',' + xf.ty;
  }

  /**
   * Convierte una isometría entera exacta a matriz afín 2x3 [m0..m5] para Canvas 2D.
   */
  function xfToAffine(xf) {
    const p0 = eisToXY(applyTransform(xf, [0, 0]));
    const px = eisToXY(applyTransform(xf, [1, 0]));
    // Vector imagen de (0, 1) en Z[omega] tiene longitud 1 en ángulo +60 deg -> (0.5, HR3)
    const pw = eisToXY(applyTransform(xf, [0, 1]));
    const ux = px.x - p0.x;
    const uy = px.y - p0.y;
    const vx = pw.x - p0.x;
    const vy = pw.y - p0.y;
    // En cartesianas: [1, 0] -> (ux, uy), [0.5, HR3] -> (vx, vy) => col2 = (vx - 0.5*ux) / HR3
    return [
      ux,
      (vx - 0.5 * ux) / HR3,
      p0.x,
      uy,
      (vy - 0.5 * uy) / HR3,
      p0.y
    ];
  }

  /**
   * Convierte una matriz afín flotante [m0..m5] que preserva la red en GridTransform exacto.
   */
  function affineToExactXf(T) {
    const det = T[0] * T[4] - T[1] * T[3];
    const refl = det < 0 ? 1 : 0;
    const b = Math.round(T[5] / HR3);
    const a = Math.round(T[2] - 0.5 * b);
    if (Math.hypot(a + 0.5 * b - T[2], HR3 * b - T[5]) > 1e-3) {
      throw new Error('Traslación fuera de la red Z[omega]: ' + JSON.stringify(T));
    }
    for (let rot = 0; rot < 6; rot++) {
      const xf = { rot, refl, tx: a, ty: b };
      const p1 = eisToXY(applyTransform(xf, [1, 0]));
      if (Math.hypot(p1.x - (T[0] + T[2]), p1.y - (T[3] + T[5])) < 1e-3) {
        return xf;
      }
    }
    throw new Error('Rotación fuera de D6: ' + JSON.stringify(T));
  }

  /**
   * Centro entero de un hexágono en coordenadas axiales (q, r).
   */
  function hexCenter(q, r) {
    return [4 * q + 2 * r, -2 * q + 2 * r];
  }

  /**
   * Devuelve las 6 esquinas de un hexágono centrado en [ca, cb].
   */
  function hexVerticesEis(ca, cb) {
    return HEX_CORNERS.map(function (v) {
      return [ca + v[0], cb + v[1]];
    });
  }

  /**
   * Devuelve los 4 vértices CCW de una cometa (ca, cb, sector 0..5) en Z[omega].
   */
  function kiteVerticesEis(ca, cb, sector) {
    const s = modPos(sector, 6);
    const mPrev = HEX_MIDPOINTS[(s + 5) % 6];
    const corner = HEX_CORNERS[s];
    const mCurr = HEX_MIDPOINTS[s];
    return [
      [ca, cb],
      [ca + mPrev[0], cb + mPrev[1]],
      [ca + corner[0], cb + corner[1]],
      [ca + mCurr[0], cb + mCurr[1]]
    ];
  }

  function kiteVerticesXY(ca, cb, sector) {
    return kiteVerticesEis(ca, cb, sector).map(eisToXY);
  }

  /**
   * Transición exacta desde una cometa (ca, cb, sector) cruzando la arista e (0..3).
   * Retorna [nextCa, nextCb, nextSector, backEdge].
   */
  function kiteNeighbor(ca, cb, sector, edge) {
    const s = modPos(sector, 6);
    if (edge === 0) return [ca, cb, (s + 5) % 6, 3];
    if (edge === 3) return [ca, cb, (s + 1) % 6, 0];
    if (edge === 1) {
      const d = HEX_DIRS[(s + 5) % 6];
      return [ca + d[0], cb + d[1], (s + 2) % 6, 2];
    }
    const d = HEX_DIRS[s];
    return [ca + d[0], cb + d[1], (s + 4) % 6, 1];
  }

  /**
   * Transforma una celda cometa [ca, cb, sector] mediante una isometría exacta xf.
   */
  function transformKite(xf, kite) {
    const ca = kite[0];
    const cb = kite[1];
    const s = kite[2];
    const c2 = applyTransform(xf, [ca, cb]);
    const v2 = applyTransform(xf, [ca + HEX_CORNERS[s][0], cb + HEX_CORNERS[s][1]]);
    const dv0 = v2[0] - c2[0];
    const dv1 = v2[1] - c2[1];
    for (let k = 0; k < 6; k++) {
      if (HEX_CORNERS[k][0] === dv0 && HEX_CORNERS[k][1] === dv1) {
        return [c2[0], c2[1], k];
      }
    }
    throw new Error('Sector de cometa inválido tras transformar');
  }

  /**
   * Calcula todos los hexágonos de la grilla [3.4.6.4] que intersectan el rectángulo mundial.
   * @param {{minX:number, maxX:number, minY:number, maxY:number}} bounds
   * @param {number} [maxCount=700]
   */
  function getVisibleHexagons(bounds, maxCount) {
    const limit = maxCount || 700;
    const pad = 3.5;
    const minX = bounds.minX - pad;
    const maxX = bounds.maxX + pad;
    const minY = bounds.minY - pad;
    const maxY = bounds.maxY + pad;
    // Convertir las 4 esquinas cartesianas a coordenadas continuas (q, r):
    // x = 4q + 3r, y = sqrt(3)*(-q + r) => q = (x - sqrt(3)*y)/7? Wait:
    // ca = 4q + 2r, cb = -2q + 2r -> x = ca + 0.5*cb = 3q + 3r, y = HR3*cb = HR3*(-2q + 2r)
    // => q + r = x / 3, r - q = y / (2 * HR3) = y / sqrt(3)
    const corners = [
      [minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]
    ];
    let qMin = Infinity, qMax = -Infinity, rMin = Infinity, rMax = -Infinity;
    for (let i = 0; i < corners.length; i++) {
      const cx = corners[i][0];
      const cy = corners[i][1];
      const qPlusR = cx / 3;
      const rMinusQ = cy / (2 * HR3);
      const q = 0.5 * (qPlusR - rMinusQ);
      const r = 0.5 * (qPlusR + rMinusQ);
      if (q < qMin) qMin = q;
      if (q > qMax) qMax = q;
      if (r < rMin) rMin = r;
      if (r > rMax) rMax = r;
    }
    const q0 = Math.floor(qMin) - 1;
    const q1 = Math.ceil(qMax) + 1;
    const r0 = Math.floor(rMin) - 1;
    const r1 = Math.ceil(rMax) + 1;
    if ((q1 - q0 + 1) * (r1 - r0 + 1) > limit * 2.5) {
      return [];
    }
    const out = [];
    for (let q = q0; q <= q1; q++) {
      for (let r = r0; r <= r1; r++) {
        const centerEis = hexCenter(q, r);
        const centerXY = eisToXY(centerEis);
        if (centerXY.x < minX || centerXY.x > maxX || centerXY.y < minY || centerXY.y > maxY) {
          continue;
        }
        out.push({
          q,
          r,
          ca: centerEis[0],
          cb: centerEis[1],
          centerXY,
          verticesXY: hexVerticesEis(centerEis[0], centerEis[1]).map(eisToXY)
        });
        if (out.length >= limit) return out;
      }
    }
    return out;
  }

  /**
   * Devuelve todas las cometas visibles dentro de un rectángulo mundial.
   */
  function getVisibleKites(bounds, maxHexCount) {
    const hexes = getVisibleHexagons(bounds, maxHexCount || 450);
    const kites = [];
    for (let i = 0; i < hexes.length; i++) {
      const h = hexes[i];
      for (let s = 0; s < 6; s++) {
        kites.push({
          ca: h.ca,
          cb: h.cb,
          sector: s,
          verticesXY: kiteVerticesXY(h.ca, h.cb, s)
        });
      }
    }
    return kites;
  }

  const api = {
    HR3,
    HEX_DIRS,
    HEX_CORNERS,
    HEX_MIDPOINTS,
    IDENT_XF,
    eisAdd,
    eisSub,
    rot60,
    reflX,
    eisKey,
    eisToXY,
    applyTransform,
    composeTransform,
    invertTransform,
    xfKey,
    xfToAffine,
    affineToExactXf,
    hexCenter,
    hexVerticesEis,
    kiteVerticesEis,
    kiteVerticesXY,
    kiteNeighbor,
    transformKite,
    getVisibleHexagons,
    getVisibleKites
  };

  const ns = (globalScope.TathamHat = globalScope.TathamHat || {});
  ns.grid = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
