'use strict';

const assert = require('assert');
const tablesMod = require('../algoritmo_2_coordenadas_combinatorias/algo2-tables.js');
const algo2 = require('../algoritmo_2_coordenadas_combinatorias/algo2-engine.js');

function run() {
  const tables = tablesMod.getTables();

  // 1. Verificar tablas kitemap y metamap
  for (const k of ['H', 'T', 'P', 'F']) {
    assert(Object.keys(tables.kitemap[k]).length > 0, 'Falta kitemap para ' + k);
    assert(Object.keys(tables.metamap[k]).length > 0, 'Falta metamap para ' + k);
    assert(tables.parentChoices[k].length >= 1, 'Faltan padres válidos para ' + k);
  }

  // 2. Inspector y editor de coordenadas combinatorias (Capítulo 3)
  const patch = algo2.createCoordinatePatch({ rootKind: 'H', rootLevel: 2 });
  assert.strictEqual(patch.tiles.length, 169);
  const tilesWithAliases = patch.tiles.filter(function (t) { return t.aliases.length > 1; });
  assert(tilesWithAliases.length > 0, 'Debe detectar alias solapados en bordes de Nivel 1');

  const edited = patch.resolveEditedIndices([9, 0, 99]);
  assert(edited.wasAdjusted, 'Debe ajustar índice fuera de rango cuando cambia la metatesela hija');
  assert(edited.tile && edited.tile.ancestors.length === 3);

  // 3. BFS flood-fill de 600 Hats desde 1 sola tesela (verifica consistencia en lazos cerrados)
  const walker = algo2.createInfiniteWalker({ seed: 202605, initialKind: 'H' });
  assert.strictEqual(walker.hats.length, 1);
  assert.strictEqual(walker.occupiedWorldKites.size, 8);
  assert.strictEqual(walker.sharedRoot.length, 1);

  let bfsCursor = 0;
  while (walker.hats.length < 600 && bfsCursor < walker.hats.length) {
    const hat = walker.hats[bfsCursor++];
    const exposed = walker.getExposedEdgesForHat(hat);
    for (const e of exposed) {
      if (walker.hats.length >= 600) break;
      if (!walker.occupiedWorldKites.has(e.nbKey)) {
        walker.stepAcrossBoundary(e.hatId, e.boundaryIdx);
      }
    }
  }
  assert.strictEqual(walker.hats.length, 600);
  assert.strictEqual(walker.occupiedWorldKites.size, 600 * 8);
  assert(walker.sharedRoot.length >= 4, 'Debe haber inventado niveles superiores de raíz perezosamente');

  // 4. Estrés multi-semilla sobre todas las raíces iniciales (H, T, P, F)
  let totalMultiSeedSteps = 0;
  for (let s = 1; s <= 12; s++) {
    const initKind = ['H', 'T', 'P', 'F'][s % 4];
    const w = algo2.createInfiniteWalker({ seed: s * 31337, initialKind: initKind });
    for (let step = 0; step < 120; step++) {
      const exposed = w.getExposedBoundaryEdges();
      assert(exposed.length > 0);
      const pick = exposed[(step * 17 + s) % exposed.length];
      w.stepAcrossBoundary(pick.hatId, pick.boundaryIdx);
      totalMultiSeedSteps++;
    }
    assert.strictEqual(w.occupiedWorldKites.size, w.hats.length * 8);
  }

  // 5. Relleno incremental para pan continuo
  const panWalker = algo2.createInfiniteWalker({ seed: 555, initialKind: 'H' });
  const added = panWalker.fillViewport({ minX: -12, maxX: 16, minY: -10, maxY: 12 }, 90);
  assert(added >= 20, 'fillViewport debe poblar el rectángulo visible');

  return {
    patchTilesH2: patch.tiles.length,
    borderAliasTiles: tilesWithAliases.length,
    bfsHats: walker.hats.length,
    inventedRootHeight: walker.sharedRoot.length,
    multiSeedSteps: totalMultiSeedSteps,
    panAddedHats: added
  };
}

if (require.main === module) {
  console.log('ALGO2 OK:', run());
}

module.exports = { run };
