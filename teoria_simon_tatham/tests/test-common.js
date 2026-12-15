'use strict';

const assert = require('assert');
const prng = require('../common/prng.js');
const palette = require('../common/palette.js');
const grid = require('../common/hex-kite-grid.js');
const htpf = require('../common/htpf-system.js');

function run() {
  // 1. PRNG determinismo
  const r1 = prng.create(12345);
  const r2 = prng.create(12345);
  for (let i = 0; i < 20; i++) {
    assert.strictEqual(r1.nextFloat(), r2.nextFloat());
  }

  // 2. Paleta compartida
  const anti = palette.getTileStyle('H', true, 'htpf');
  const norm = palette.getTileStyle('H', false, 'htpf');
  assert.notStrictEqual(anti.fill, norm.fill);

  // 3. Axiomas exactos del grupo D6 x Z^2
  for (let r1 = 0; r1 < 6; r1++) {
    for (let f1 = 0; f1 < 2; f1++) {
      for (let r2 = 0; r2 < 6; r2++) {
        for (let f2 = 0; f2 < 2; f2++) {
          const x1 = { rot: r1, refl: f1, tx: 4, ty: -3 };
          const x2 = { rot: r2, refl: f2, tx: -1, ty: 5 };
          const comp = grid.composeTransform(x1, x2);
          const inv1 = grid.invertTransform(x1);
          const idCheck = grid.composeTransform(x1, inv1);
          assert.deepStrictEqual(idCheck, grid.IDENT_XF);
          for (const pt of [[0, 0], [1, 0], [0, 1], [-2, 3]]) {
            const u = grid.applyTransform(x1, grid.applyTransform(x2, pt));
            const v = grid.applyTransform(comp, pt);
            assert.deepStrictEqual(u, v);
          }
        }
      }
    }
  }

  // 4. Transiciones exactas en las 24 aristas de cometa de un hexágono
  for (let s = 0; s < 6; s++) {
    const kv = grid.kiteVerticesEis(0, 0, s);
    for (let e = 0; e < 4; e++) {
      const nb = grid.kiteNeighbor(0, 0, s, e);
      const nkv = grid.kiteVerticesEis(nb[0], nb[1], nb[2]);
      const p1 = kv[e], p2 = kv[(e + 1) % 4];
      const q1 = nkv[(nb[3] + 1) % 4], q2 = nkv[nb[3]];
      assert.deepStrictEqual(p1, q1);
      assert.deepStrictEqual(p2, q2);
    }
  }

  // 5. Polígono de 13 vértices y cadena cerrada de 14 segmentos externos de cometa
  assert.strictEqual(htpf.HAT_VERTICES_EIS.length, 13);
  assert.strictEqual(htpf.HAT_KITES.length, 8);
  assert.strictEqual(htpf.HAT_BOUNDARY_SEGMENTS.length, 14);
  for (let i = 0; i < 14; i++) {
    const cur = htpf.HAT_BOUNDARY_SEGMENTS[i];
    const nxt = htpf.HAT_BOUNDARY_SEGMENTS[(i + 1) % 14];
    assert.deepStrictEqual(cur.bEis, nxt.aEis, 'Frontera del Hat debe formar ciclo cerrado');
  }

  // 6. Conteos exactos disjuntos HTPF
  const lv0 = htpf.getDisjointLevel(0);
  const lv1 = htpf.getDisjointLevel(1);
  const lv2 = htpf.getDisjointLevel(2);
  assert.strictEqual(lv0.H.leafCount, 4);
  assert.strictEqual(lv0.T.leafCount, 1);
  assert.strictEqual(lv0.P.leafCount, 2);
  assert.strictEqual(lv0.F.leafCount, 2);
  assert.strictEqual(lv1.H.leafCount, 25);
  assert.strictEqual(lv1.T.leafCount, 4);
  assert.strictEqual(lv1.P.leafCount, 14);
  assert.strictEqual(lv1.F.leafCount, 16);
  assert.strictEqual(lv2.H.leafCount, 169);

  // 7. Reglas solapadas canónicas de Tatham (13, 7, 11, 11) y núcleo disjunto (10, 1, 5, 6)
  const ov = htpf.getOverlappingRules();
  assert.strictEqual(ov.order1.H.length, 13);
  assert.strictEqual(ov.order1.T.length, 7);
  assert.strictEqual(ov.order1.P.length, 11);
  assert.strictEqual(ov.order1.F.length, 11);
  assert.strictEqual(ov.order1.H.filter(function (x) { return x.isCore; }).length, 10);
  assert.strictEqual(ov.order1.T.filter(function (x) { return x.isCore; }).length, 1);
  assert.strictEqual(ov.order1.P.filter(function (x) { return x.isCore; }).length, 5);
  assert.strictEqual(ov.order1.F.filter(function (x) { return x.isCore; }).length, 6);

  return { lv2HCount: lv2.H.leafCount, kiteBoundarySegs: 14 };
}

if (require.main === module) {
  console.log('COMMON OK:', run());
}

module.exports = { run };
