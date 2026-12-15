const assert = require('assert');
const algo2 = require('../algoritmo_2_coordenadas_combinatorias/algo2-engine.js');
const algo3 = require('../algoritmo_3_transductores_y_cuatro_colores/transducer-engine.js');

function run() {
  // 1. Coloración sistemática en 4 colores (Apéndice aperiodic-spectre)
  const patchH2 = algo2.createCoordinatePatch({ rootKind: 'H', rootLevel: 2 });
  const fc = algo3.computeHatFourColouring(patchH2.tiles);
  assert.strictEqual(fc.conflicts, 0, 'La 4-coloración de H2 debe tener 0 conflictos');
  assert.strictEqual(fc.specialCount, 22, 'H2 debe tener 22 antiteselas especiales');
  assert.strictEqual(fc.fusedPairs.length, 22, 'Cada antitesela debe emparejarse con H[2]');
  for (let i = 0; i < patchH2.tiles.length; i++) {
    if (patchH2.tiles[i].isReflected) {
      assert.strictEqual(fc.colors[i], 3, 'Toda antitesela debe recibir el color 3');
    } else {
      assert(fc.colors[i] >= 0 && fc.colors[i] <= 2, 'Las teselas normales usan {0,1,2}');
    }
  }

  // 2. Construcción de FST determinista (ejemplo del artículo: prefijo común 'x' y 'yy')
  const demoFst = algo3.buildDeterministicTransducer(algo3.getPresetFstSpec('article_demo'));
  assert.strictEqual(demoFst.diverged, false);
  const resAB = algo3.runTransducerFinite(demoFst, ['a', 'b']);
  assert.strictEqual(resAB.ok, true);
  assert.strictEqual(resAB.output, 'x', 'Con "ab" debe emitir el prefijo común "x"');
  const resAC = algo3.runTransducerFinite(demoFst, ['a', 'c']);
  assert.strictEqual(resAC.ok, true);
  assert.strictEqual(resAC.output, 'yy', 'Con "ac" debe emitir "yy"');
  assert.strictEqual(resAC.accepted, true);

  // 3. Algoritmo infinitario (s, r) para muro infinito A1 B (AB)^∞ -> B2 A (BA)^∞
  const wallFst = algo3.buildDeterministicTransducer(algo3.getPresetFstSpec('wall_ab'));
  const infRes = algo3.runTransducerInfinitary(wallFst, ['A1', 'B'], ['A', 'B']);
  assert.strictEqual(infRes.ok, true);
  assert.strictEqual(infRes.outPrefix, 'B2A');
  assert.strictEqual(infRes.outPeriod, 'BA');
  assert.strictEqual(infRes.cycleLength, 2);

  // 4. Ambigüedad HTPF y parches simétricos
  const ambA = algo3.generateAmbiguityDemoPatch('A');
  const ambB = algo3.generateAmbiguityDemoPatch('B');
  assert.strictEqual(ambA.tiles.length, 311);
  assert.strictEqual(ambB.tiles.length, 311);
  const sym3 = algo3.generateSymmetricHatPatch('threefoldA');
  const sym2 = algo3.generateSymmetricHatPatch('twofold');
  assert.strictEqual(sym3.tiles.length, 75);
  assert.strictEqual(sym2.tiles.length, 50);

  return {
    fourColorConflicts: fc.conflicts,
    specialAntitiles: fc.specialCount,
    demoFstStates: demoFst.states.length,
    wallInfOutput: infRes.outPrefix + '+(' + infRes.outPeriod + ')^inf',
    ambTiles: ambA.tiles.length,
    sym3Tiles: sym3.tiles.length,
    sym2Tiles: sym2.tiles.length
  };
}

module.exports = { run: run };
