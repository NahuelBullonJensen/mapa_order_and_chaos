/**
 * @fileoverview Motor de Streaming Infinito para Mapa del Juego:
 *  - Cadena anclada infinita T0 ⊂ H1 ⊂ T2 ⊂ H3 ⊂ T4 ⊂ H5 ⊂ T6 ... ⊂ T12 (Algoritmo 2)
 *  - Solo Gusano Global 3× (T -> H -> T) Simetría Ternaria 120° Variante A (0°)
 *  - Límites de zoom exactos: Zoom Out máximo acotado al cuadrado inscrito dentro de T4,
 *    Zoom In profundo hasta interior de 1/16 de Kite (escala de aldeas/edificios/personas)
 *  - Caché espacial acotada (máx 16 ventanas) con descarga automática fuera de pantalla
 */
(function (globalScope) {
  'use strict';

  const ns = (globalScope.OACGameMap = globalScope.OACGameMap || {});
  const grid = ns.grid || (typeof require === 'function' ? require('./hex-kite-grid.js') : null);
  const htpf = ns.htpf || (typeof require === 'function' ? require('./htpf-infinite.js') : null);
  const rulesMod = ns.rules || (typeof require === 'function' ? require('./rules-evaluator.js') : null);

  const MAX_ZOOM_SCALE = 12000;
  const GLOBAL_R120 = Object.freeze({ rot: 2, refl: 0, tx: 4, ty: -2 });
  const GLOBAL_R240 = Object.freeze(grid.composeTransform(GLOBAL_R120, GLOBAL_R120));

  const ORIGIN_HEX_OPTIONS = Object.freeze([
    {
      id: 'core4',
      q: 0,
      r: 0,
      eis: [0, 0],
      kiteCount: 4,
      label: 'Hexágono Núcleo [0,0] (4 cometas de T₀ — Recomendado)'
    },
    {
      id: 'wingA',
      q: 1,
      r: 0,
      eis: [4, -2],
      kiteCount: 2,
      label: 'Hexágono Ala A [4,-2] (2 cometas de T₀)'
    },
    {
      id: 'wingB',
      q: 0,
      r: 1,
      eis: [2, 2],
      kiteCount: 2,
      label: 'Hexágono Ala B [2,2] (2 cometas de T₀)'
    }
  ]);

  function findOriginOption(originId) {
    for (let i = 0; i < ORIGIN_HEX_OPTIONS.length; i++) {
      if (ORIGIN_HEX_OPTIONS[i].id === originId) return ORIGIN_HEX_OPTIONS[i];
    }
    return ORIGIN_HEX_OPTIONS[0];
  }

  function eisToAxial(ca, cb) {
    return {
      q: Math.round((ca - cb) / 6),
      r: Math.round((ca + 2 * cb) / 6)
    };
  }

  function axialToDisplay(ca, cb, originId) {
    const raw = eisToAxial(ca, cb);
    const orig = findOriginOption(originId);
    return {
      q: raw.q - orig.q,
      r: raw.r - orig.r
    };
  }

  function displayAxialToEis(qDisp, rDisp, originId) {
    const orig = findOriginOption(originId);
    return grid.hexCenter(Math.round(Number(qDisp) || 0) + orig.q, Math.round(Number(rDisp) || 0) + orig.r);
  }

  function axialToWorldXY(qDisp, rDisp, originId) {
    return grid.eisToXY(displayAxialToEis(qDisp, rDisp, originId));
  }

  function worldXYToAxial(x, y, originId) {
    const qPlusR = x / 3;
    const rMinusQ = y / (2 * grid.HR3);
    const qRaw = Math.round(0.5 * (qPlusR - rMinusQ));
    const rRaw = Math.round(0.5 * (qPlusR + rMinusQ));
    const orig = findOriginOption(originId);
    return {
      q: qRaw - orig.q,
      r: rRaw - orig.r
    };
  }

  /**
   * Construye la transformación inversa exacta invAnchor para la cadena alternada
   * T0 ⊂ H1 ⊂ T2 ⊂ H3 ⊂ T4 ⊂ ... ⊂ T_{rootLevel} (siempre nivel par >= 4).
   */
  const rootAnchorCache = new Map();

  function getAnchoredRootInfo(evenLevel) {
    const lv = Math.max(4, Math.min(htpf.MAX_LEVEL, (evenLevel | 0) % 2 === 0 ? (evenLevel | 0) : (evenLevel | 0) + 1));
    if (rootAnchorCache.has(lv)) return rootAnchorCache.get(lv);

    const levelMap = htpf.getDisjointLevel(lv);
    let node = levelMap.T;
    let totalXf = grid.IDENT_XF;

    for (let curLv = lv; curLv >= 1; curLv--) {
      const chIdx = (curLv % 2 === 0) ? 0 : 3;
      const ch = node.children[chIdx];
      totalXf = grid.composeTransform(totalXf, ch.xf);
      node = ch.node;
    }
    totalXf = grid.composeTransform(totalXf, htpf.BASE_HATS.T[0].xf);
    const invAnchor = grid.invertTransform(totalXf);
    const invAff = grid.xfToAffine(invAnchor);
    const rootNode = levelMap.T;
    const shapeXY = rootNode.shapeXY.map(function (p) { return htpf.transPt(invAff, p); });
    const bounds = rulesMod.computePolyBounds(shapeXY);

    const info = {
      level: lv,
      node: rootNode,
      invAnchor: invAnchor,
      shapeXY: shapeXY,
      bounds: bounds,
      center: htpf.transPt(invAff, rootNode.center),
      boundRadius: rootNode.boundRadius
    };
    rootAnchorCache.set(lv, info);
    return info;
  }

  /**
   * Calcula el cuadrado alineado a ejes más grande inscrito dentro de la metatesela T4 anclada.
   */
  const T4_INSCRIBED_SQUARE = (function computeT4InscribedSquare() {
    const t4Info = getAnchoredRootInfo(4);
    const tri = t4Info.shapeXY;

    function squareFits(cx, cy, s) {
      const h = s * 0.5;
      return htpf.pointInPoly({ x: cx - h, y: cy - h }, tri) &&
             htpf.pointInPoly({ x: cx + h, y: cy - h }, tri) &&
             htpf.pointInPoly({ x: cx + h, y: cy + h }, tri) &&
             htpf.pointInPoly({ x: cx - h, y: cy + h }, tri);
    }

    function maxSideAt(cx, cy) {
      if (!htpf.pointInPoly({ x: cx, y: cy }, tri)) return 0;
      let lo = 0;
      let hi = 240;
      for (let it = 0; it < 30; it++) {
        const mid = (lo + hi) * 0.5;
        if (squareFits(cx, cy, mid)) lo = mid;
        else hi = mid;
      }
      return lo;
    }

    let bestS = 0, bestCx = t4Info.center.x, bestCy = t4Info.center.y;
    for (let cx = -35; cx <= 35; cx += 1) {
      for (let cy = -35; cy <= 35; cy += 1) {
        const s = maxSideAt(cx, cy);
        if (s > bestS) {
          bestS = s;
          bestCx = cx;
          bestCy = cy;
        }
      }
    }
    const baseCx = bestCx, baseCy = bestCy;
    for (let dx = -1.2; dx <= 1.2; dx += 0.15) {
      for (let dy = -1.2; dy <= 1.2; dy += 0.15) {
        const s = maxSideAt(baseCx + dx, baseCy + dy);
        if (s > bestS) {
          bestS = s;
          bestCx = baseCx + dx;
          bestCy = baseCy + dy;
        }
      }
    }

    const half = bestS * 0.5;
    return Object.freeze({
      side: Number(bestS.toFixed(6)),
      half: Number(half.toFixed(6)),
      cx: Number(bestCx.toFixed(4)),
      cy: Number(bestCy.toFixed(4)),
      minX: Number((bestCx - half).toFixed(4)),
      maxX: Number((bestCx + half).toFixed(4)),
      minY: Number((bestCy - half).toFixed(4)),
      maxY: Number((bestCy + half).toFixed(4)),
      t4Poly: tri
    });
  })();

  /**
   * Calcula límites de zoom para que en zoom out máximo no se puedan ver los bordes del cuadrado inscrito en T4,
   * y en zoom in máximo quepa 1/16 de cometa ocupando toda la pantalla.
   */
  function computeZoomLimits(cssWidth, cssHeight) {
    const w = Math.max(100, Number(cssWidth) || 1000);
    const h = Math.max(100, Number(cssHeight) || 680);
    const maxVisibleSpan = 0.96 * T4_INSCRIBED_SQUARE.side;
    const minScale = Math.max(w / maxVisibleSpan, h / maxVisibleSpan);
    return {
      minScale: minScale,
      maxScale: MAX_ZOOM_SCALE,
      maxVisibleSpan: maxVisibleSpan
    };
  }

  function boundsInsideRoot(rootInfo, reqBounds) {
    const tri = rootInfo.shapeXY;
    return htpf.pointInPoly({ x: reqBounds.minX, y: reqBounds.minY }, tri) &&
           htpf.pointInPoly({ x: reqBounds.maxX, y: reqBounds.minY }, tri) &&
           htpf.pointInPoly({ x: reqBounds.maxX, y: reqBounds.maxY }, tri) &&
           htpf.pointInPoly({ x: reqBounds.minX, y: reqBounds.maxY }, tri);
  }

  function rotateBoundsR240(b) {
    const aff = grid.xfToAffine(GLOBAL_R240);
    const corners = [
      htpf.transPt(aff, { x: b.minX, y: b.minY }),
      htpf.transPt(aff, { x: b.maxX, y: b.minY }),
      htpf.transPt(aff, { x: b.maxX, y: b.maxY }),
      htpf.transPt(aff, { x: b.minX, y: b.maxY })
    ];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < corners.length; i++) {
      if (corners[i].x < minX) minX = corners[i].x;
      if (corners[i].y < minY) minY = corners[i].y;
      if (corners[i].x > maxX) maxX = corners[i].x;
      if (corners[i].y > maxY) maxY = corners[i].y;
    }
    return { minX: minX - 10, maxX: maxX + 10, minY: minY - 10, maxY: maxY + 10 };
  }

  function selectCoveringRootLevel(reqBounds, rotBounds) {
    for (let lv = 4; lv <= htpf.MAX_LEVEL; lv += 2) {
      const info = getAnchoredRootInfo(lv);
      if (boundsInsideRoot(info, reqBounds) && boundsInsideRoot(info, rotBounds)) {
        return info;
      }
    }
    return getAnchoredRootInfo(htpf.MAX_LEVEL);
  }

  /**
   * Consulta ultrarrápida (solo xfKeys) de los sombreros dentro de `rotBounds` para evaluar el Gusano Global 3× (Variante A).
   */
  function queryHatXfKeysInBounds(rootInfo, rotBounds) {
    const xfSet = new Set();
    const minX = rotBounds.minX;
    const maxX = rotBounds.maxX;
    const minY = rotBounds.minY;
    const maxY = rotBounds.maxY;

    function walk(node, xf) {
      const aff = grid.xfToAffine(xf);
      const c = htpf.transPt(aff, node.center);
      const r = (node.boundRadius || 4) + 3;
      if (c.x + r < minX || c.x - r > maxX || c.y + r < minY || c.y - r > maxY) {
        return;
      }
      if (node.level === 0) {
        for (let hi = 0; hi < node.hats.length; hi++) {
          const totXf = grid.composeTransform(xf, node.hats[hi].xf);
          xfSet.add(grid.xfKey(totXf));
        }
        return;
      }
      for (let ci = 0; ci < node.children.length; ci++) {
        const ch = node.children[ci];
        walk(ch.node, grid.composeTransform(xf, ch.xf));
      }
    }

    walk(rootInfo.node, rootInfo.invAnchor);
    return xfSet;
  }

  /**
   * Consulta completa con poda espacial círculo-rectángulo de sombreros y metateselas L0..L4 dentro de `reqBounds`.
   */
  function queryWorldRegion(rootInfo, reqBounds) {
    const hats = [];
    const seenHats = new Set();
    const kiteToHat = new Map();
    const metatilesByLevel = { 0: [], 1: [], 2: [], 3: [], 4: [] };
    const seenMetaIds = new Set();

    const minX = reqBounds.minX;
    const maxX = reqBounds.maxX;
    const minY = reqBounds.minY;
    const maxY = reqBounds.maxY;

    function walk(node, xf, metaIds0to4, kinds0to4) {
      const aff = grid.xfToAffine(xf);
      const c = htpf.transPt(aff, node.center);
      const r = (node.boundRadius || 4) + 4;
      if (c.x + r < minX || c.x - r > maxX || c.y + r < minY || c.y - r > maxY) {
        return;
      }

      let nextIds = metaIds0to4;
      let nextKinds = kinds0to4;
      if (node.level <= 4) {
        const xfStr = grid.xfKey(xf);
        const metaId = 'L' + node.level + '_' + node.kind + '_' + xfStr;
        if (!seenMetaIds.has(metaId)) {
          seenMetaIds.add(metaId);
          const shapeXY = node.shapeXY.map(function (p) { return htpf.transPt(aff, p); });
          metatilesByLevel[node.level].push({
            id: metaId,
            level: node.level,
            kind: node.kind,
            shapeXY: shapeXY,
            center: c,
            bounds: rulesMod.computePolyBounds(shapeXY)
          });
        }
        nextIds = [metaId].concat(metaIds0to4);
        nextKinds = [node.kind].concat(kinds0to4);
      }

      if (node.level === 0) {
        for (let hi = 0; hi < node.hats.length; hi++) {
          const baseHat = node.hats[hi];
          const totXf = grid.composeTransform(xf, baseHat.xf);
          const xfKey = grid.xfKey(totXf);
          if (seenHats.has(xfKey)) continue;

          const poly = htpf.getHatPolygonXY(totXf);
          const b = rulesMod.computePolyBounds(poly);
          if (b.maxX < minX || b.minX > maxX || b.maxY < minY || b.minY > maxY) {
            continue;
          }
          seenHats.add(xfKey);
          const worldKites = new Array(8);
          for (let k = 0; k < 8; k++) {
            worldKites[k] = grid.transformKite(totXf, htpf.HAT_KITES[k]);
          }
          const hatObj = {
            id: hats.length,
            xf: totXf,
            xfKey: xfKey,
            affine: grid.xfToAffine(totXf),
            poly: poly,
            bounds: b,
            center: rulesMod.polyCenterXY(poly),
            isReflected: totXf.refl === 1,
            baseKind: nextKinds[0],
            hatIdx: hi,
            kinds: nextKinds,
            metaIds: nextIds,
            worldKites: worldKites,
            coreHex: [worldKites[0][0], worldKites[0][1]]
          };
          hatObj.missingCoreHex = rulesMod.findMissingCoreHexSectors(hatObj);
          hats.push(hatObj);
          for (let k = 0; k < 8; k++) {
            const wk = worldKites[k];
            const wKey = wk[0] + ',' + wk[1] + ',' + wk[2];
            if (!kiteToHat.has(wKey)) kiteToHat.set(wKey, hatObj);
          }
        }
        return;
      }

      for (let ci = 0; ci < node.children.length; ci++) {
        const ch = node.children[ci];
        walk(ch.node, grid.composeTransform(xf, ch.xf), nextIds, nextKinds);
      }
    }

    walk(rootInfo.node, rootInfo.invAnchor, [], []);
    return {
      hats: hats,
      kiteToHat: kiteToHat,
      metatilesByLevel: metatilesByLevel
    };
  }

  /**
   * Evalúa qué Hats pertenecen al Gusano Global 3× Variante A (0°) comparando su imagen rotada 240°.
   */
  function computeGlobalWormAKeys(hats, rootInfo, paddedBounds) {
    const rotBounds = rotateBoundsR240(paddedBounds);
    const rotXfKeys = queryHatXfKeysInBounds(rootInfo, rotBounds);
    const wormKeys = new Set();
    for (let i = 0; i < hats.length; i++) {
      const h = hats[i];
      const rotKey = grid.xfKey(grid.composeTransform(GLOBAL_R240, h.xf));
      if (!rotXfKeys.has(rotKey)) {
        wormKeys.add(h.xfKey);
      }
    }
    return wormKeys;
  }

  /**
   * Mapea un punto cartesiano `(x, y)` dentro de una cometa `[v0, v1, v2, v3]` a su celda 1/16 `[u, v]` (0..3).
   */
  function evalQuadBilinear(v, u, p0, p1, p2, p3) {
    const iu = 1 - u;
    const iv = 1 - v;
    return {
      x: iu * iv * p0.x + u * iv * p1.x + u * v * p2.x + iu * v * p3.x,
      y: iu * iv * p0.y + u * iv * p1.y + u * v * p2.y + iu * v * p3.y
    };
  }

  function worldXYToSubKite(x, y, vertsXY) {
    if (!vertsXY || vertsXY.length !== 4) return null;
    const p0 = vertsXY[0], p1 = vertsXY[1], p2 = vertsXY[2], p3 = vertsXY[3];
    let u = 0.5;
    let v = 0.5;
    for (let it = 0; it < 6; it++) {
      const cur = evalQuadBilinear(v, u, p0, p1, p2, p3);
      const rx = x - cur.x;
      const ry = y - cur.y;
      if (rx * rx + ry * ry < 1e-18) break;
      const iv = 1 - v;
      const iu = 1 - u;
      const dux = iv * (p1.x - p0.x) + v * (p2.x - p3.x);
      const duy = iv * (p1.y - p0.y) + v * (p2.y - p3.y);
      const dvx = iu * (p3.x - p0.x) + u * (p2.x - p1.x);
      const dvy = iu * (p3.y - p0.y) + u * (p2.y - p1.y);
      const det = dux * dvy - duy * dvx;
      if (Math.abs(det) < 1e-12) break;
      const du = (rx * dvy - ry * dvx) / det;
      const dv = (dux * ry - duy * rx) / det;
      u = Math.max(-0.25, Math.min(1.25, u + du));
      v = Math.max(-0.25, Math.min(1.25, v + dv));
    }
    const uClamped = Math.max(0, Math.min(0.999999, u));
    const vClamped = Math.max(0, Math.min(0.999999, v));
    return {
      u: Number(uClamped.toFixed(4)),
      v: Number(vClamped.toFixed(4)),
      subU: Math.min(3, Math.floor(uClamped * 4)),
      subV: Math.min(3, Math.floor(vClamped * 4))
    };
  }

  function getSubKiteGridSegments(vertsXY) {
    const p0 = vertsXY[0], p1 = vertsXY[1], p2 = vertsXY[2], p3 = vertsXY[3];
    const segs = [];
    for (let i = 1; i <= 3; i++) {
      const t = i * 0.25;
      segs.push({
        a: evalQuadBilinear(0, t, p0, p1, p2, p3),
        b: evalQuadBilinear(1, t, p0, p1, p2, p3)
      });
      segs.push({
        a: evalQuadBilinear(t, 0, p0, p1, p2, p3),
        b: evalQuadBilinear(t, 1, p0, p1, p2, p3)
      });
    }
    return segs;
  }

  function getSubKiteCellPoly(vertsXY, subU, subV) {
    const p0 = vertsXY[0], p1 = vertsXY[1], p2 = vertsXY[2], p3 = vertsXY[3];
    const u0 = subU * 0.25, u1 = (subU + 1) * 0.25;
    const v0 = subV * 0.25, v1 = (subV + 1) * 0.25;
    return [
      evalQuadBilinear(v0, u0, p0, p1, p2, p3),
      evalQuadBilinear(v0, u1, p0, p1, p2, p3),
      evalQuadBilinear(v1, u1, p0, p1, p2, p3),
      evalQuadBilinear(v1, u0, p0, p1, p2, p3)
    ];
  }

  /**
   * Crea la sesión de streaming infinito con caché acotada (máx 16 ventanas).
   * @param {object} [opts]
   */
  function createStreamingWorldSession(opts) {
    const o = Object.assign({
      originId: 'core4',
      rulesPayload: null,
      maxCacheEntries: 16
    }, opts || {});

    let originId = findOriginOption(o.originId).id;
    const defaultFallback = (typeof globalScope !== 'undefined' && globalScope.OAC_DEFAULT_RULES)
      ? globalScope.OAC_DEFAULT_RULES
      : { biomeRules: [], metatileGridRules: [] };
    let rulesState = rulesMod.normalizeRulesPayload(o.rulesPayload || defaultFallback, defaultFallback);

    let dataVersion = 1;
    let configVersion = 1;
    let currentBundle = null;
    const windowCache = new Map();

    function invalidateCacheAndBumpConfig() {
      windowCache.clear();
      configVersion++;
      dataVersion++;
    }

    function computePaddedBounds(viewBounds) {
      const vw = Math.max(1, viewBounds.maxX - viewBounds.minX);
      const vh = Math.max(1, viewBounds.maxY - viewBounds.minY);
      const pad = Math.min(28, Math.max(14, 0.32 * Math.max(vw, vh)));
      return {
        minX: viewBounds.minX - pad,
        maxX: viewBounds.maxX + pad,
        minY: viewBounds.minY - pad,
        maxY: viewBounds.maxY + pad
      };
    }

    function viewFitsComfortably(viewBounds, loadedBounds) {
      if (!loadedBounds) return false;
      const vw = Math.max(0.5, viewBounds.maxX - viewBounds.minX);
      const vh = Math.max(0.5, viewBounds.maxY - viewBounds.minY);
      const margin = Math.min(8, Math.max(4, 0.12 * Math.min(vw, vh)));
      return viewBounds.minX >= loadedBounds.minX + margin &&
             viewBounds.maxX <= loadedBounds.maxX - margin &&
             viewBounds.minY >= loadedBounds.minY + margin &&
             viewBounds.maxY <= loadedBounds.maxY - margin;
    }

    function makeQuantizedKey(padded) {
      const q = 8;
      return configVersion + '|' + originId + '|' +
        Math.round(padded.minX / q) + ',' + Math.round(padded.maxX / q) + ',' +
        Math.round(padded.minY / q) + ',' + Math.round(padded.maxY / q);
    }

    function toAxialDisp(ca, cb) {
      return axialToDisplay(ca, cb, originId);
    }

    function updateForViewport(viewBounds, forceRefresh) {
      if (!forceRefresh && currentBundle && currentBundle.configVersion === configVersion &&
          viewFitsComfortably(viewBounds, currentBundle.loadedBounds)) {
        return { bundle: currentBundle, updated: false, cacheHit: true };
      }

      const padded = computePaddedBounds(viewBounds);
      const cacheKey = makeQuantizedKey(padded);
      if (!forceRefresh && windowCache.has(cacheKey)) {
        const cached = windowCache.get(cacheKey);
        if (viewFitsComfortably(viewBounds, cached.loadedBounds)) {
          windowCache.delete(cacheKey);
          windowCache.set(cacheKey, cached);
          currentBundle = cached;
          return { bundle: cached, updated: true, cacheHit: true };
        }
      }

      const rotBounds = rotateBoundsR240(padded);
      const rootInfo = selectCoveringRootLevel(padded, rotBounds);
      const qRes = queryWorldRegion(rootInfo, padded);
      const wormXfKeys = computeGlobalWormAKeys(qRes.hats, rootInfo, padded);
      const hexes = grid.getVisibleHexagons(padded, 1400).map(function (hx) {
        const dAx = axialToDisplay(hx.ca, hx.cb, originId);
        return {
          q: dAx.q,
          r: dAx.r,
          ca: hx.ca,
          cb: hx.cb,
          centerXY: hx.centerXY,
          vertsXY: hx.verticesXY
        };
      });

      const allRules = rulesState.metatileGridRules.concat(rulesState.biomeRules);
      const evalResult = rulesMod.evaluateRules({
        hats: qRes.hats,
        kiteToHat: qRes.kiteToHat,
        metatilesByLevel: qRes.metatilesByLevel,
        wormXfKeys: wormXfKeys,
        toAxialDisplay: toAxialDisp
      }, allRules);

      dataVersion++;
      const bundle = {
        dataVersion: dataVersion,
        configVersion: configVersion,
        originId: originId,
        originInfo: findOriginOption(originId),
        rootLevel: rootInfo.level,
        loadedBounds: padded,
        hats: qRes.hats,
        kiteToHat: qRes.kiteToHat,
        metatilesByLevel: qRes.metatilesByLevel,
        hexes: hexes,
        wormXfKeys: wormXfKeys,
        rules: allRules,
        biomeRules: rulesState.biomeRules,
        metatileGridRules: rulesState.metatileGridRules,
        evalResult: evalResult
      };

      windowCache.set(cacheKey, bundle);
      if (windowCache.size > o.maxCacheEntries) {
        const oldestKey = windowCache.keys().next().value;
        windowCache.delete(oldestKey);
      }
      currentBundle = bundle;
      return { bundle: bundle, updated: true, cacheHit: false };
    }

    function inspectWorldPoint(worldPt) {
      if (!currentBundle) return null;
      const hats = currentBundle.hats;
      let hitHat = null;
      for (let i = 0; i < hats.length; i++) {
        const h = hats[i];
        if (worldPt.x < h.bounds.minX || worldPt.x > h.bounds.maxX ||
            worldPt.y < h.bounds.minY || worldPt.y > h.bounds.maxY) {
          continue;
        }
        if (htpf.pointInPoly(worldPt, h.poly)) {
          hitHat = h;
          break;
        }
      }
      if (!hitHat) return null;

      let hitKiteIdx = -1;
      let hitWk = null;
      let hitKiteVerts = null;
      let subKite = null;
      for (let k = 0; k < 8; k++) {
        const wk = hitHat.worldKites[k];
        const verts = grid.kiteVerticesXY(wk[0], wk[1], wk[2]);
        if (htpf.pointInPoly(worldPt, verts)) {
          hitKiteIdx = k;
          hitWk = wk;
          hitKiteVerts = verts;
          subKite = worldXYToSubKite(worldPt.x, worldPt.y, verts);
          break;
        }
      }

      const dispAx = hitWk
        ? axialToDisplay(hitWk[0], hitWk[1], originId)
        : axialToDisplay(hitHat.coreHex[0], hitHat.coreHex[1], originId);

      const ev = currentBundle.evalResult;
      const matchingRuleNames = [];
      const seenRule = new Set();
      function collectMatch(arr, testFn) {
        for (let i = 0; i < arr.length; i++) {
          if (testFn(arr[i]) && !seenRule.has(arr[i].ruleId)) {
            seenRule.add(arr[i].ruleId);
            const found = currentBundle.biomeRules.find(function (r) { return r.id === arr[i].ruleId; });
            if (found) matchingRuleNames.push('C' + (found.layer || 20) + ' · ' + found.name);
          }
        }
      }
      collectMatch(ev.hatDraws, function (d) { return d.xfKey === hitHat.xfKey; });
      if (hitWk) {
        const wkKey = hitWk[0] + ',' + hitWk[1] + ',' + hitWk[2];
        collectMatch(ev.kiteDraws, function (d) { return d.wkKey === wkKey; });
      }
      collectMatch(ev.vertexDraws, function (d) { return d.hatId === hitHat.id; });

      return {
        hat: hitHat,
        kiteIdx: hitKiteIdx,
        wk: hitWk,
        kiteVerts: hitKiteVerts,
        subKite: subKite,
        axial: dispAx,
        inWormA: currentBundle.wormXfKeys.has(hitHat.xfKey),
        matchingRules: matchingRuleNames
      };
    }

    function getStats() {
      const ev = currentBundle ? currentBundle.evalResult : null;
      return {
        rootLevel: currentBundle ? currentBundle.rootLevel : 4,
        hatCount: currentBundle ? currentBundle.hats.length : 0,
        wormHatCount: currentBundle ? currentBundle.wormXfKeys.size : 0,
        cacheSize: windowCache.size,
        drawAreaCount: ev ? ev.areaDraws.length : 0,
        drawVertexCount: ev ? ev.vertexDraws.length : 0
      };
    }

    return {
      updateForViewport: updateForViewport,
      inspectWorldPoint: inspectWorldPoint,
      getBundle: function () { return currentBundle; },
      getStats: getStats,
      getOriginId: function () { return originId; },
      setOriginHex: function (id) {
        const nextId = findOriginOption(id).id;
        if (nextId !== originId) {
          originId = nextId;
          invalidateCacheAndBumpConfig();
        }
        return originId;
      },
      getBiomeRules: function () { return rulesState.biomeRules; },
      getMetatileGridRules: function () { return rulesState.metatileGridRules; },
      loadRulesPayload: function (payloadOrJson) {
        const parsed = typeof payloadOrJson === 'string' ? JSON.parse(payloadOrJson) : payloadOrJson;
        rulesState = rulesMod.normalizeRulesPayload(parsed, defaultFallback);
        invalidateCacheAndBumpConfig();
        return rulesState;
      },
      resetDefaultRules: function () {
        rulesState = rulesMod.normalizeRulesPayload(defaultFallback, defaultFallback);
        invalidateCacheAndBumpConfig();
        return rulesState;
      },
      toggleRuleEnabled: function (ruleId, enabled) {
        const lists = [rulesState.biomeRules, rulesState.metatileGridRules];
        for (let li = 0; li < lists.length; li++) {
          for (let i = 0; i < lists[li].length; i++) {
            if (lists[li][i].id === ruleId) {
              lists[li][i] = Object.assign({}, lists[li][i], { enabled: Boolean(enabled) });
              invalidateCacheAndBumpConfig();
              return lists[li][i];
            }
          }
        }
        return null;
      },
      setGridLevelEnabled: function (level, enabled) {
        const lv = level | 0;
        const val = Boolean(enabled);
        for (let i = 0; i < rulesState.metatileGridRules.length; i++) {
          if ((rulesState.metatileGridRules[i].outlineLevel | 0) === lv) {
            rulesState.metatileGridRules[i] = Object.assign({}, rulesState.metatileGridRules[i], { enabled: val });
          }
        }
        invalidateCacheAndBumpConfig();
      },
      exportRulesJson: function () {
        return JSON.stringify({
          version: 3,
          biomeRules: rulesState.biomeRules,
          metatileGridRules: rulesState.metatileGridRules
        }, null, 2);
      }
    };
  }

  const api = {
    MAX_ZOOM_SCALE: MAX_ZOOM_SCALE,
    GLOBAL_R120: GLOBAL_R120,
    GLOBAL_R240: GLOBAL_R240,
    ORIGIN_HEX_OPTIONS: ORIGIN_HEX_OPTIONS,
    T4_INSCRIBED_SQUARE: T4_INSCRIBED_SQUARE,
    computeZoomLimits: computeZoomLimits,
    getAnchoredRootInfo: getAnchoredRootInfo,
    eisToAxial: eisToAxial,
    axialToDisplay: axialToDisplay,
    displayAxialToEis: displayAxialToEis,
    axialToWorldXY: axialToWorldXY,
    worldXYToAxial: worldXYToAxial,
    worldXYToSubKite: worldXYToSubKite,
    getSubKiteGridSegments: getSubKiteGridSegments,
    getSubKiteCellPoly: getSubKiteCellPoly,
    queryWorldRegion: queryWorldRegion,
    computeGlobalWormAKeys: computeGlobalWormAKeys,
    createStreamingWorldSession: createStreamingWorldSession
  };

  ns.engine = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
