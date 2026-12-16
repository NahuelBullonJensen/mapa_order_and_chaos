'use strict';

const suites = [
  ['ASD-STE100 Specs', require('./test-ste100.js')],
  ['Common Grids & HTPF', require('./test-common.js')],
  ['Algoritmo 1 (Poda y Deriva)', require('./test-algo1.js')],
  ['Algoritmo 2 (Combinatorio e Infinito)', require('./test-algo2.js')],
  ['Algoritmo 3 (Transductores y 4-Colores)', require('./test-algo3.js')],
  ['Algoritmo 4 (Seguimiento, H7/H8 y Singulares)', require('./test-algo4.js')],
  ['Comparador y Arena Paralela (Cap. 15)', require('./test-comparador.js')],
  ['Estudio de Mapa de Juego (mapa_juego.html)', require('./test-map-studio.js')]
];

let failed = 0;
const t0 = Date.now();

for (const [name, mod] of suites) {
  const s0 = Date.now();
  try {
    const summary = mod.run();
    console.log('[PASS] ' + name + ' (' + (Date.now() - s0) + ' ms):', JSON.stringify(summary));
  } catch (err) {
    failed++;
    console.error('[FAIL] ' + name + ':', err && err.stack ? err.stack : err);
  }
}

console.log('------------------------------------------------------------');
console.log('Suites totales:', suites.length, '| Fallidas:', failed, '| Tiempo:', (Date.now() - t0) + ' ms');
if (failed > 0) process.exit(1);
