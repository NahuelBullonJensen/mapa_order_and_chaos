'use strict';

const assert = require('assert');
const algo1 = require('../algoritmo_1_expansion_recursiva/algo1-engine.js');

function run() {
  // 1. Simulador de deriva en coma flotante vs exactitud a 53 bits
  const lowPrec = algo1.createFloatDriftDemo({ level: 2, mantissaBits: 10 });
  const highPrec = algo1.createFloatDriftDemo({ level: 2, mantissaBits: 53 });
  assert(lowPrec.metrics.maxDrift > 0.08, 'Baja precisión debe generar grietas visibles');
  assert(highPrec.metrics.maxDrift < 1e-10, 'Precisión de 53 bits debe mantener deriva despreciable');

  const lv3Waste = algo1.createFloatDriftDemo({ level: 3, mantissaBits: 53, viewportRadius: 8.5 });
  assert.strictEqual(lv3Waste.metrics.totalGenerated, 1156);
  assert(lv3Waste.metrics.wastedPercent > 80, 'Sin poda en Nivel 3 la mayoría de teselas se descartan');

  // 2. Completitud de poda del Algoritmo 1: 0 falsos negativos respecto a expansión completa
  const configs = [
    { seed: 101, rootLevel: 2, borderMode: false },
    { seed: 202, rootLevel: 2, borderMode: true },
    { seed: 303, rootLevel: 3, borderMode: false },
    { seed: 404, rootLevel: 3, borderMode: true }
  ];

  let totalVerifiedHats = 0;
  let totalSaved = 0;

  for (const cfg of configs) {
    const s = algo1.createRecursiveSession(cfg);
    s.runToEnd();
    assert(s.isFinished(), 'La sesión debe finalizar tras runToEnd');
    const drawn = s.getDrawnHats();
    const drawnSet = new Set(drawn.map(function (h) {
      return h.xf.rot + ',' + h.xf.refl + ',' + h.xf.tx + ',' + h.xf.ty;
    }));
    const truth = s.collectAllExactIntersectingHatsUnpruned();
    assert.strictEqual(
      drawnSet.size,
      truth.length,
      'Poda y fuerza bruta deben coincidir exactamente para seed=' + cfg.seed
    );
    for (const tr of truth) {
      assert(drawnSet.has(tr.xfKey), 'Falta tesela visible tras poda en seed=' + cfg.seed);
    }
    const st = s.getStats();
    assert(st.prunedLeavesSaved > 0, 'La poda debe ahorrar trabajo');
    totalVerifiedHats += drawnSet.size;
    totalSaved += st.prunedLeavesSaved;
  }

  return { verifiedVisibleHats: totalVerifiedHats, totalLeavesSavedByPruning: totalSaved };
}

if (require.main === module) {
  console.log('ALGO1 OK:', run());
}

module.exports = { run };
