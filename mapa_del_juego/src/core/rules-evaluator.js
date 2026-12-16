/**
 * @fileoverview Evaluador declarativo de reglas JSON v3 para Mapa del Juego:
 *  - Soporta multi-objetivo (`targets`), capas con resolución de conflictos (`1..99`) y `hatSlot`
 *  - Soporta filtro de Gusano (`in_worm` / `outside_worm`), metateselas `L0..L4`, quiralidad, cometas, vértices, rectas y contornos
 */
(function (globalScope) {
  'use strict';

  const ns = (globalScope.OACGameMap = globalScope.OACGameMap || {});
  const grid = ns.grid || (typeof require === 'function' ? require('./hex-kite-grid.js') : null);
  const htpf = ns.htpf || (typeof require === 'function' ? require('./htpf-infinite.js') : null);

  const TARGET_PRIORITY = Object.freeze([
    'hat', 'metatile_outline', 'hex_center', 'kite', 'kite_vertex', 'kite_edge'
  ]);
  const VALID_TARGETS = Object.freeze([
    'hat', 'kite', 'hex_center', 'kite_vertex', 'kite_edge', 'metatile_outline'
  ]);

  function getRuleTargets(rule) {
    if (!rule) return ['hat'];
    const raw = Array.isArray(rule.targets) && rule.targets.length > 0
      ? rule.targets
      : [rule.target || 'hat'];
    const seen = new Set();
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      const t = raw[i];
      if (VALID_TARGETS.indexOf(t) >= 0 && !seen.has(t)) {
        seen.add(t);
        out.push(t);
      }
    }
    return out.length > 0 ? out : ['hat'];
  }

  function normalizeRuleLayer(r) {
    return r && r.layer != null ? Math.max(1, Math.min(99, r.layer | 0)) : 20;
  }

  function normalizeRuleDefaults(item, isGrid, defaultLv) {
    const copy = Object.assign({}, item);
    if (copy.layer == null) {
      copy.layer = isGrid ? ((defaultLv | 0) + 1) : 20;
    } else {
      copy.layer = Math.max(1, Math.min(99, copy.layer | 0));
    }
    if (copy.hatSlot == null) copy.hatSlot = 'any';
    copy.targets = getRuleTargets(copy);
    copy.target = copy.targets[0];
    copy.alwaysShowLabel = Boolean(copy.alwaysShowLabel);
    copy.isGridRule = Boolean(isGrid || copy.isGridRule);
    return copy;
  }

  function normalizeRulesPayload(parsed, fallbackPayload) {
    const fb = fallbackPayload || { biomeRules: [], metatileGridRules: [] };
    if (parsed && !Array.isArray(parsed) && Array.isArray(parsed.biomeRules)) {
      const biomes = parsed.biomeRules.map(function (r) {
        return normalizeRuleDefaults(r, false, 0);
      });
      const gridsSrc = (Array.isArray(parsed.metatileGridRules) && parsed.metatileGridRules.length > 0)
        ? parsed.metatileGridRules
        : (fb.metatileGridRules || []);
      const grids = gridsSrc.map(function (r) {
        return normalizeRuleDefaults(r, true, r.outlineLevel);
      });
      return { biomeRules: biomes, metatileGridRules: grids };
    }
    if (Array.isArray(parsed)) {
      const nextBiomes = [];
      const gridById = new Map();
      (fb.metatileGridRules || []).forEach(function (gr) {
        gridById.set(gr.id, normalizeRuleDefaults(gr, true, gr.outlineLevel));
      });
      for (let i = 0; i < parsed.length; i++) {
        const item = parsed[i];
        if (item && item.isGridRule && gridById.has(item.id)) {
          gridById.set(item.id, normalizeRuleDefaults(item, true, item.outlineLevel));
        } else {
          nextBiomes.push(normalizeRuleDefaults(item, false, 0));
        }
      }
      return {
        biomeRules: nextBiomes,
        metatileGridRules: Array.from(gridById.values())
      };
    }
    throw new Error('Formato JSON inválido para reglas (se esperaba JSON v3 con biomeRules/metatileGridRules).');
  }

  function polyCenterXY(pts) {
    let sx = 0, sy = 0;
    for (let i = 0; i < pts.length; i++) {
      sx += pts[i].x;
      sy += pts[i].y;
    }
    return pts.length > 0 ? { x: sx / pts.length, y: sy / pts.length } : { x: 0, y: 0 };
  }

  function computePolyBounds(pts) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      if (pts[i].x < minX) minX = pts[i].x;
      if (pts[i].y < minY) minY = pts[i].y;
      if (pts[i].x > maxX) maxX = pts[i].x;
      if (pts[i].y > maxY) maxY = pts[i].y;
    }
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
  }

  function pointToSegDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    if (len2 < 1e-9) return Math.hypot(px - ax, py - ay);
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  function findMissingCoreHexSectors(hat) {
    const k0 = hat.worldKites[0];
    const k1 = hat.worldKites[1];
    const k6 = hat.worldKites[6];
    const k7 = hat.worldKites[7];
    const ca = k0[0];
    const cb = k0[1];
    const occ = new Set([k0[2], k1[2], k6[2], k7[2]]);
    let firstMissing = -1;
    for (let s = 0; s < 6; s++) {
      if (!occ.has(s) && occ.has((s + 5) % 6)) {
        firstMissing = s;
        break;
      }
    }
    if (firstMissing < 0) return { ca: ca, cb: cb, adj1: null, adj2: null };
    const sA = firstMissing;
    const sB = (firstMissing + 1) % 6;
    const ordered = hat.isReflected ? [sB, sA] : [sA, sB];
    return {
      ca: ca,
      cb: cb,
      adj1: [ca, cb, ordered[0]],
      adj2: [ca, cb, ordered[1]]
    };
  }

  function findBoundaryExternalKites(hat) {
    const ownSet = new Set();
    for (let k = 0; k < 8; k++) {
      const wk = hat.worldKites[k];
      ownSet.add(wk[0] + ',' + wk[1] + ',' + wk[2]);
    }
    const externals = [];
    const seen = new Set();
    for (let si = 0; si < htpf.HAT_BOUNDARY_SEGMENTS.length; si++) {
      const seg = htpf.HAT_BOUNDARY_SEGMENTS[si];
      const wk = hat.worldKites[seg.kiteIdx];
      const vs = grid.kiteVerticesEis(wk[0], wk[1], wk[2]);
      const a = grid.applyTransform(hat.xf, seg.aEis);
      const b = grid.applyTransform(hat.xf, seg.bEis);
      let we = -1;
      for (let e = 0; e < 4; e++) {
        const qa = vs[e];
        const qb = vs[(e + 1) % 4];
        if ((a[0] === qa[0] && a[1] === qa[1] && b[0] === qb[0] && b[1] === qb[1]) ||
            (a[0] === qb[0] && a[1] === qb[1] && b[0] === qa[0] && b[1] === qa[1])) {
          we = e;
          break;
        }
      }
      if (we < 0) continue;
      const nb = grid.kiteNeighbor(wk[0], wk[1], wk[2], we);
      const nKey = nb[0] + ',' + nb[1] + ',' + nb[2];
      if (!ownSet.has(nKey) && !seen.has(nKey)) {
        seen.add(nKey);
        externals.push([nb[0], nb[1], nb[2]]);
      }
    }
    return externals;
  }

  function formatRuleLabel(template, ctx) {
    if (!template) return '';
    return String(template)
      .replace(/\{q\}/g, ctx.q != null ? String(ctx.q) : '')
      .replace(/\{r\}/g, ctx.r != null ? String(ctx.r) : '')
      .replace(/\{L0\}/g, (ctx.kinds && ctx.kinds[0]) || '')
      .replace(/\{L1\}/g, (ctx.kinds && ctx.kinds[1]) || '')
      .replace(/\{L2\}/g, (ctx.kinds && ctx.kinds[2]) || '')
      .replace(/\{L3\}/g, (ctx.kinds && ctx.kinds[3]) || '')
      .replace(/\{L4\}/g, (ctx.kinds && ctx.kinds[4]) || '')
      .replace(/\{hi\}/g, ctx.hatIdx != null ? String(ctx.hatIdx) : '')
      .replace(/\{k\}/g, ctx.kiteIdx != null ? String(ctx.kiteIdx) : '')
      .replace(/\{s\}/g, ctx.sector != null ? String(ctx.sector) : '')
      .replace(/\{id\}/g, ctx.hatId != null ? String(ctx.hatId) : '');
  }

  function hatMatchesConditions(hat, rule, wormXfKeys) {
    const kinds = hat.kinds || [];
    if (rule.L0 && rule.L0 !== 'any' && kinds[0] !== rule.L0) return false;
    if (rule.L1 && rule.L1 !== 'any' && kinds[1] !== rule.L1) return false;
    if (rule.L2 && rule.L2 !== 'any' && kinds[2] !== rule.L2) return false;
    if (rule.L3 && rule.L3 !== 'any' && kinds[3] !== rule.L3) return false;
    if (rule.L4 && rule.L4 !== 'any' && kinds[4] !== rule.L4) return false;

    if (rule.hatSlot != null && rule.hatSlot !== 'any' && hat.hatIdx !== Number(rule.hatSlot)) return false;

    if (rule.chirality === 'normal' && hat.isReflected) return false;
    if (rule.chirality === 'antitile' && !hat.isReflected) return false;

    if (rule.wormFilter === 'in_worm' && (!wormXfKeys || !wormXfKeys.has(hat.xfKey))) return false;
    if (rule.wormFilter === 'outside_worm' && wormXfKeys && wormXfKeys.has(hat.xfKey)) return false;

    return true;
  }

  function kiteMatchesRole(kiteIdx, rule) {
    const kr = rule.kiteRole || 'any';
    if (kr === 'any') return true;
    if (kr === 'core4') return kiteIdx === 0 || kiteIdx === 1 || kiteIdx === 6 || kiteIdx === 7;
    if (kr === 'wingA') return kiteIdx === 2 || kiteIdx === 3;
    if (kr === 'wingB') return kiteIdx === 4 || kiteIdx === 5;
    if (kr.charAt(0) === 'k') return kiteIdx === Number(kr.slice(1));
    return true;
  }

  function edgeMatchesOutlineBorder(aXY, bXY, outlineList) {
    if (!outlineList || outlineList.length === 0) return false;
    const mx = (aXY.x + bXY.x) * 0.5;
    const my = (aXY.y + bXY.y) * 0.5;
    for (let i = 0; i < outlineList.length; i++) {
      const ol = outlineList[i];
      if (mx < ol.bounds.minX - 0.1 || mx > ol.bounds.maxX + 0.1 ||
          my < ol.bounds.minY - 0.1 || my > ol.bounds.maxY + 0.1) {
        continue;
      }
      const pts = ol.shapeXY;
      for (let p = 0; p < pts.length; p++) {
        const p1 = pts[p];
        const p2 = pts[(p + 1) % pts.length];
        if (pointToSegDist(mx, my, p1.x, p1.y, p2.x, p2.y) < 0.06 &&
            pointToSegDist(aXY.x, aXY.y, p1.x, p1.y, p2.x, p2.y) < 0.06 &&
            pointToSegDist(bXY.x, bXY.y, p1.x, p1.y, p2.x, p2.y) < 0.06) {
          return true;
        }
      }
    }
    return false;
  }

  function sortDrawsBottomUp(a, b) {
    if (a.layer !== b.layer) return a.layer - b.layer;
    return a.ruleOrder - b.ruleOrder;
  }

  /**
   * Evalúa las reglas JSON v3 sobre el parche de ventana transmitido.
   * @param {object} worldState
   * @param {Array} rules
   */
  function evaluateRules(worldState, rules) {
    const hats = worldState.hats;
    const kiteToHat = worldState.kiteToHat;
    const toAxialDisplay = worldState.toAxialDisplay || function (ca, cb) {
      return {
        q: Math.round((ca - cb) / 6),
        r: Math.round((ca + 2 * cb) / 6)
      };
    };
    const wormXfKeys = worldState.wormXfKeys || null;
    const metasByLevel = worldState.metatilesByLevel || { 0: [], 1: [], 2: [], 3: [], 4: [] };

    const hatDraws = [];
    const kiteDraws = [];
    const outlineDraws = [];
    const edgeDraws = [];
    const vertexDraws = [];
    const matchCounts = {};
    const rawMatchCounts = {};
    const coveredCounts = {};
    const targetMatchCounts = {};
    const targetRawCounts = {};
    const targetCoveredCounts = {};

    const visibleMetaIdsByLv = {
      0: new Set(), 1: new Set(), 2: new Set(), 3: new Set(), 4: new Set()
    };
    for (let i = 0; i < hats.length; i++) {
      const mIds = hats[i].metaIds || [];
      for (let lv = 0; lv < mIds.length && lv <= 4; lv++) {
        if (mIds[lv]) visibleMetaIdsByLv[lv].add(mIds[lv]);
      }
    }

    const indexed = [];
    for (let ri = 0; ri < rules.length; ri++) {
      const rule = rules[ri];
      matchCounts[rule.id] = 0;
      rawMatchCounts[rule.id] = 0;
      coveredCounts[rule.id] = 0;
      targetMatchCounts[rule.id] = {};
      targetRawCounts[rule.id] = {};
      targetCoveredCounts[rule.id] = {};
      if (rule.enabled) {
        indexed.push({ rule: rule, layer: normalizeRuleLayer(rule), ruleOrder: ri });
      }
    }

    indexed.sort(function (a, b) {
      if (b.layer !== a.layer) return b.layer - a.layer;
      return b.ruleOrder - a.ruleOrder;
    });

    const claimedHats = new Map();
    const claimedKites = new Map();
    const claimedVertices = new Map();
    const claimedEdges = new Map();
    const claimedOutlines = new Map();

    function recordRaw(ruleId, tgt) {
      targetRawCounts[ruleId][tgt] = (targetRawCounts[ruleId][tgt] || 0) + 1;
    }
    function recordCovered(ruleId, tgt) {
      targetCoveredCounts[ruleId][tgt] = (targetCoveredCounts[ruleId][tgt] || 0) + 1;
    }
    function recordNet(ruleId, tgt) {
      targetMatchCounts[ruleId][tgt] = (targetMatchCounts[ruleId][tgt] || 0) + 1;
    }

    for (let ii = 0; ii < indexed.length; ii++) {
      const entry = indexed[ii];
      const rule = entry.rule;
      const rLayer = entry.layer;
      const rOrder = entry.ruleOrder;
      const ruleTargets = getRuleTargets(rule);
      const alwaysShow = Boolean(rule.alwaysShowLabel);
      const hasHatTarget = ruleTargets.indexOf('hat') >= 0;
      const hasHexCenterTarget = ruleTargets.indexOf('hex_center') >= 0;
      const suppressHatLabel = hasHatTarget && hasHexCenterTarget;

      for (let ti = 0; ti < ruleTargets.length; ti++) {
        const tgt = ruleTargets[ti];
        targetMatchCounts[rule.id][tgt] = 0;
        targetRawCounts[rule.id][tgt] = 0;
        targetCoveredCounts[rule.id][tgt] = 0;
      }

      if (ruleTargets.indexOf('metatile_outline') >= 0) {
        const lv = Math.max(0, Math.min(4, rule.outlineLevel | 0));
        const metas = metasByLevel[lv] || [];
        const visSet = visibleMetaIdsByLv[lv];
        for (let mi = 0; mi < metas.length; mi++) {
          const m = metas[mi];
          if (!visSet.has(m.id)) continue;
          const okKind = !rule.outlineKind || rule.outlineKind === 'any' || m.kind === rule.outlineKind;
          if (!okKind) continue;

          recordRaw(rule.id, 'metatile_outline');
          const owner = claimedOutlines.get(m.id);
          if (owner && owner !== rule.id) {
            recordCovered(rule.id, 'metatile_outline');
            continue;
          }
          claimedOutlines.set(m.id, rule.id);
          recordNet(rule.id, 'metatile_outline');
          outlineDraws.push({
            ruleId: rule.id,
            layer: rLayer,
            ruleOrder: rOrder,
            level: lv,
            kind: m.kind,
            pts: m.shapeXY,
            bounds: m.bounds,
            center: m.center,
            fillColor: rule.fillColor,
            fillAlpha: rule.fillAlpha,
            strokeColor: rule.strokeColor,
            lineWidth: rule.lineWidth,
            dashed: rule.dashed ? [6, 4] : null,
            label: formatRuleLabel(rule.label, { kinds: [m.kind] }),
            labelColor: rule.labelColor,
            labelSize: rule.labelSize,
            alwaysShowLabel: alwaysShow
          });
        }
      }

      const needsHatLoop = ruleTargets.some(function (t) { return t !== 'metatile_outline'; });
      if (needsHatLoop) {
        const ruleSeenEdges = ruleTargets.indexOf('kite_edge') >= 0 ? new Set() : null;
        const ruleSeenVerts = (hasHexCenterTarget || ruleTargets.indexOf('kite_vertex') >= 0) ? new Set() : null;
        const ruleSeenKites = ruleTargets.indexOf('kite') >= 0 ? new Set() : null;

        for (let hi = 0; hi < hats.length; hi++) {
          const hat = hats[hi];
          if (!hatMatchesConditions(hat, rule, wormXfKeys)) continue;

          for (let ti = 0; ti < ruleTargets.length; ti++) {
            const tgt = ruleTargets[ti];
            if (tgt === 'metatile_outline') continue;

            if (tgt === 'hat') {
              recordRaw(rule.id, 'hat');
              const hatOwner = claimedHats.get(hat.xfKey);
              let covered = Boolean(hatOwner && hatOwner !== rule.id);
              if (!covered) {
                let allKitesTaken = true;
                for (let k = 0; k < 8; k++) {
                  const wk = hat.worldKites[k];
                  const kw = claimedKites.get(wk[0] + ',' + wk[1] + ',' + wk[2]);
                  if (!kw || kw === rule.id) {
                    allKitesTaken = false;
                    break;
                  }
                }
                if (allKitesTaken) covered = true;
              }
              if (covered) {
                recordCovered(rule.id, 'hat');
                continue;
              }

              claimedHats.set(hat.xfKey, rule.id);
              for (let k = 0; k < 8; k++) {
                const wk = hat.worldKites[k];
                const wkKey = wk[0] + ',' + wk[1] + ',' + wk[2];
                if (!claimedKites.has(wkKey)) claimedKites.set(wkKey, rule.id);
              }
              recordNet(rule.id, 'hat');
              const ax = toAxialDisplay(hat.coreHex[0], hat.coreHex[1]);
              hatDraws.push({
                kindDraw: 'hat',
                ruleId: rule.id,
                layer: rLayer,
                ruleOrder: rOrder,
                hatId: hat.id,
                xfKey: hat.xfKey,
                poly: hat.poly,
                bounds: hat.bounds,
                center: hat.center,
                fillColor: rule.fillColor,
                fillAlpha: rule.fillAlpha,
                strokeColor: rule.strokeColor,
                lineWidth: rule.lineWidth,
                dashed: rule.dashed ? [6, 4] : null,
                label: suppressHatLabel ? '' : formatRuleLabel(rule.label, {
                  q: ax.q, r: ax.r, kinds: hat.kinds, hatIdx: hat.hatIdx, hatId: hat.id
                }),
                labelColor: rule.labelColor,
                labelSize: rule.labelSize,
                alwaysShowLabel: alwaysShow
              });
            } else if (tgt === 'hex_center') {
              const ca = hat.coreHex[0];
              const cb = hat.coreHex[1];
              const pk = ca + ',' + cb;
              if (ruleSeenVerts.has(pk)) continue;
              ruleSeenVerts.add(pk);

              recordRaw(rule.id, 'hex_center');
              const vo = claimedVertices.get(pk);
              if (vo && vo !== rule.id) {
                recordCovered(rule.id, 'hex_center');
                continue;
              }
              claimedVertices.set(pk, rule.id);
              recordNet(rule.id, 'hex_center');
              const ax = toAxialDisplay(ca, cb);
              vertexDraws.push({
                ruleId: rule.id,
                layer: rLayer,
                ruleOrder: rOrder,
                hatId: hat.id,
                pt: grid.eisToXY([ca, cb]),
                fillColor: rule.fillColor,
                fillAlpha: rule.fillAlpha,
                strokeColor: rule.strokeColor,
                lineWidth: rule.lineWidth,
                radius: rule.pointRadius || 7,
                label: formatRuleLabel(rule.label, {
                  q: ax.q, r: ax.r, kinds: hat.kinds, hatIdx: hat.hatIdx, hatId: hat.id
                }),
                labelColor: rule.labelColor,
                labelSize: rule.labelSize,
                alwaysShowLabel: alwaysShow
              });
            } else if (tgt === 'kite') {
              const nt = rule.neighborTarget || 'self';
              let targetKites = [];
              if (nt === 'hex_adj_1' || nt === 'hex_adj_2') {
                const missing = hat.missingCoreHex || findMissingCoreHexSectors(hat);
                const wk = nt === 'hex_adj_1' ? missing.adj1 : missing.adj2;
                if (wk) {
                  const wkKey = wk[0] + ',' + wk[1] + ',' + wk[2];
                  const owner = kiteToHat.get(wkKey);
                  if (owner) targetKites.push({ wk: wk, wkKey: wkKey, ownerHat: owner, kiteIdx: -1 });
                }
              } else if (nt === 'boundary_neighbors') {
                const extList = hat.boundaryExternals || findBoundaryExternalKites(hat);
                for (let ei = 0; ei < extList.length; ei++) {
                  const wk = extList[ei];
                  const wkKey = wk[0] + ',' + wk[1] + ',' + wk[2];
                  const owner = kiteToHat.get(wkKey);
                  if (owner) targetKites.push({ wk: wk, wkKey: wkKey, ownerHat: owner, kiteIdx: -1 });
                }
              } else {
                for (let k = 0; k < 8; k++) {
                  if (!kiteMatchesRole(k, rule)) continue;
                  const wk = hat.worldKites[k];
                  targetKites.push({
                    wk: wk,
                    wkKey: wk[0] + ',' + wk[1] + ',' + wk[2],
                    ownerHat: hat,
                    kiteIdx: k
                  });
                }
              }

              for (let ti2 = 0; ti2 < targetKites.length; ti2++) {
                const item = targetKites[ti2];
                if (ruleSeenKites.has(item.wkKey)) continue;
                ruleSeenKites.add(item.wkKey);

                recordRaw(rule.id, 'kite');
                const ko = claimedKites.get(item.wkKey);
                if (ko && ko !== rule.id) {
                  recordCovered(rule.id, 'kite');
                  continue;
                }
                claimedKites.set(item.wkKey, rule.id);
                recordNet(rule.id, 'kite');
                const verts = grid.kiteVerticesXY(item.wk[0], item.wk[1], item.wk[2]);
                const ax = toAxialDisplay(item.wk[0], item.wk[1]);
                kiteDraws.push({
                  kindDraw: 'kite',
                  ruleId: rule.id,
                  layer: rLayer,
                  ruleOrder: rOrder,
                  wkKey: item.wkKey,
                  wk: item.wk,
                  ownerHatId: item.ownerHat.id,
                  poly: verts,
                  bounds: computePolyBounds(verts),
                  center: polyCenterXY(verts),
                  fillColor: rule.fillColor,
                  fillAlpha: rule.fillAlpha,
                  strokeColor: rule.strokeColor,
                  lineWidth: rule.lineWidth,
                  dashed: rule.dashed ? [5, 3] : null,
                  label: formatRuleLabel(rule.label, {
                    q: ax.q,
                    r: ax.r,
                    kinds: hat.kinds,
                    hatIdx: hat.hatIdx,
                    kiteIdx: item.kiteIdx >= 0 ? item.kiteIdx : undefined,
                    sector: item.wk[2],
                    hatId: item.ownerHat.id
                  }),
                  labelColor: rule.labelColor,
                  labelSize: rule.labelSize,
                  alwaysShowLabel: alwaysShow
                });
              }
            } else if (tgt === 'kite_vertex') {
              const vt = rule.vertexType || 'any';
              for (let k = 0; k < 8; k++) {
                if (!kiteMatchesRole(k, rule)) continue;
                const wk = hat.worldKites[k];
                const eisPts = grid.kiteVerticesEis(wk[0], wk[1], wk[2]);
                for (let vi = 0; vi < 4; vi++) {
                  const kindV = vi === 0 ? 'hex_center' : (vi === 2 ? 'hex_corner' : 'hex_midpoint');
                  if (vt !== 'any' && vt !== kindV) continue;
                  const pEis = eisPts[vi];
                  const pk = pEis[0] + ',' + pEis[1];
                  if (ruleSeenVerts.has(pk)) continue;
                  ruleSeenVerts.add(pk);

                  recordRaw(rule.id, 'kite_vertex');
                  const vo = claimedVertices.get(pk);
                  if (vo && vo !== rule.id) {
                    recordCovered(rule.id, 'kite_vertex');
                    continue;
                  }
                  claimedVertices.set(pk, rule.id);
                  recordNet(rule.id, 'kite_vertex');
                  const ax = toAxialDisplay(wk[0], wk[1]);
                  vertexDraws.push({
                    ruleId: rule.id,
                    layer: rLayer,
                    ruleOrder: rOrder,
                    hatId: hat.id,
                    pt: grid.eisToXY(pEis),
                    fillColor: rule.fillColor,
                    fillAlpha: rule.fillAlpha,
                    strokeColor: rule.strokeColor,
                    lineWidth: rule.lineWidth,
                    radius: rule.pointRadius || 5,
                    label: formatRuleLabel(rule.label, {
                      q: ax.q, r: ax.r, kinds: hat.kinds, hatIdx: hat.hatIdx, kiteIdx: k, sector: wk[2], hatId: hat.id
                    }),
                    labelColor: rule.labelColor,
                    labelSize: rule.labelSize,
                    alwaysShowLabel: alwaysShow
                  });
                }
              }
            } else if (tgt === 'kite_edge') {
              const et = rule.edgeType || 'any';
              const checkL1 = et === 'metatile_border_L1' ? metasByLevel[1] : null;
              const checkL2 = et === 'metatile_border_L2' ? metasByLevel[2] : null;

              for (let k = 0; k < 8; k++) {
                if (!kiteMatchesRole(k, rule)) continue;
                const wk = hat.worldKites[k];
                const eisPts = grid.kiteVerticesEis(wk[0], wk[1], wk[2]);
                for (let e = 0; e < 4; e++) {
                  const aEis = eisPts[e];
                  const bEis = eisPts[(e + 1) % 4];
                  const kA = aEis[0] + ',' + aEis[1];
                  const kB = bEis[0] + ',' + bEis[1];
                  const ek = kA < kB ? (kA + '|' + kB) : (kB + '|' + kA);
                  if (ruleSeenEdges.has(ek)) continue;

                  const isShort = e === 1 || e === 2;
                  const isRadial = e === 0 || e === 3;
                  const nb = grid.kiteNeighbor(wk[0], wk[1], wk[2], e);
                  const nbOwner = kiteToHat.get(nb[0] + ',' + nb[1] + ',' + nb[2]);
                  const isBoundary = !nbOwner || nbOwner.xfKey !== hat.xfKey;

                  if (et === 'short_edge' && !isShort) continue;
                  if (et === 'long_edge' && isShort) continue;
                  if (et === 'hex_radial' && !isRadial) continue;
                  if (et === 'hat_boundary' && !isBoundary) continue;
                  if (et === 'hat_internal' && isBoundary) continue;

                  const aXY = grid.eisToXY(aEis);
                  const bXY = grid.eisToXY(bEis);
                  if (checkL1 && !edgeMatchesOutlineBorder(aXY, bXY, checkL1)) continue;
                  if (checkL2 && !edgeMatchesOutlineBorder(aXY, bXY, checkL2)) continue;

                  ruleSeenEdges.add(ek);
                  recordRaw(rule.id, 'kite_edge');
                  const eo = claimedEdges.get(ek);
                  if (eo && eo !== rule.id) {
                    recordCovered(rule.id, 'kite_edge');
                    continue;
                  }
                  claimedEdges.set(ek, rule.id);
                  recordNet(rule.id, 'kite_edge');
                  const ax = toAxialDisplay(wk[0], wk[1]);
                  edgeDraws.push({
                    ruleId: rule.id,
                    layer: rLayer,
                    ruleOrder: rOrder,
                    aXY: aXY,
                    bXY: bXY,
                    strokeColor: rule.strokeColor,
                    lineWidth: rule.lineWidth,
                    dashed: rule.dashed ? [5, 3] : null,
                    label: formatRuleLabel(rule.label, {
                      q: ax.q, r: ax.r, kinds: hat.kinds, hatIdx: hat.hatIdx, kiteIdx: k, sector: wk[2], hatId: hat.id
                    }),
                    labelColor: rule.labelColor,
                    labelSize: rule.labelSize,
                    alwaysShowLabel: alwaysShow
                  });
                }
              }
            }
          }
        }
      }

      let primaryTgt = ruleTargets[0];
      for (let pi = 0; pi < TARGET_PRIORITY.length; pi++) {
        if (ruleTargets.indexOf(TARGET_PRIORITY[pi]) >= 0) {
          primaryTgt = TARGET_PRIORITY[pi];
          break;
        }
      }
      matchCounts[rule.id] = targetMatchCounts[rule.id][primaryTgt] || 0;
      rawMatchCounts[rule.id] = targetRawCounts[rule.id][primaryTgt] || 0;
      coveredCounts[rule.id] = targetCoveredCounts[rule.id][primaryTgt] || 0;
    }

    hatDraws.sort(sortDrawsBottomUp);
    kiteDraws.sort(sortDrawsBottomUp);
    outlineDraws.sort(sortDrawsBottomUp);
    edgeDraws.sort(sortDrawsBottomUp);
    vertexDraws.sort(sortDrawsBottomUp);
    const areaDraws = hatDraws.concat(kiteDraws).sort(sortDrawsBottomUp);

    return {
      hatDraws: hatDraws,
      kiteDraws: kiteDraws,
      areaDraws: areaDraws,
      outlineDraws: outlineDraws,
      edgeDraws: edgeDraws,
      vertexDraws: vertexDraws,
      matchCounts: matchCounts,
      rawMatchCounts: rawMatchCounts,
      coveredCounts: coveredCounts,
      targetMatchCounts: targetMatchCounts,
      targetRawCounts: targetRawCounts,
      targetCoveredCounts: targetCoveredCounts
    };
  }

  const api = {
    TARGET_PRIORITY: TARGET_PRIORITY,
    VALID_TARGETS: VALID_TARGETS,
    getRuleTargets: getRuleTargets,
    normalizeRuleDefaults: normalizeRuleDefaults,
    normalizeRulesPayload: normalizeRulesPayload,
    findMissingCoreHexSectors: findMissingCoreHexSectors,
    polyCenterXY: polyCenterXY,
    computePolyBounds: computePolyBounds,
    evaluateRules: evaluateRules
  };

  ns.rules = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
