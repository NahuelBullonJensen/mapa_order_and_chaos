/**
 * @fileoverview Motor comparativo del Capítulo 15:
 *  - Perfiles técnicos de los 5 enfoques algorítmicos sobre The Hat (ALGORITHM_PROFILES)
 *  - Guía práctica de casos de uso reales (USE_CASE_RECIPES)
 *  - Arena paralela sincronizada ejecutando en vivo algo1, algo2, algo3 y algo4 (createParallelArena)
 *  - Medidor automático de escalamiento multi-meta (runComparativeBenchmark)
 */
(function (globalScope) {
  'use strict';

  let prngMod = globalScope.TathamHat && globalScope.TathamHat.prng;
  let grid = globalScope.TathamHat && globalScope.TathamHat.grid;
  let htpf = globalScope.TathamHat && globalScope.TathamHat.htpf;
  let algo1 = globalScope.TathamHat && globalScope.TathamHat.algo1;
  let algo2 = globalScope.TathamHat && globalScope.TathamHat.algo2;
  let algo3 = globalScope.TathamHat && globalScope.TathamHat.algo3;
  let algo4 = globalScope.TathamHat && globalScope.TathamHat.algo4;

  if (typeof require === 'function') {
    if (!prngMod) prngMod = require('../common/prng.js');
    if (!grid) grid = require('../common/hex-kite-grid.js');
    if (!htpf) htpf = require('../common/htpf-system.js');
    if (!algo1) algo1 = require('../algoritmo_1_expansion_recursiva/algo1-engine.js');
    if (!algo2) algo2 = require('../algoritmo_2_coordenadas_combinatorias/algo2-engine.js');
    if (!algo3) algo3 = require('../algoritmo_3_transductores_y_cuatro_colores/transducer-engine.js');
    if (!algo4) algo4 = require('../algoritmo_4_seguimiento_y_h7h8/followup-engine.js');
  }

  function nowMs() {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  }

  function polyCenter(pts) {
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < pts.length; i++) {
      sx += pts[i].x;
      sy += pts[i].y;
    }
    return pts.length > 0 ? { x: sx / pts.length, y: sy / pts.length } : { x: 0, y: 0 };
  }

  function computePointsBounds(pts) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    if (!Number.isFinite(minX)) {
      return { minX: -10, minY: -8, maxX: 10, maxY: 8 };
    }
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
  }

  function mergeBounds(a, b) {
    if (!a) return b;
    if (!b) return a;
    return {
      minX: Math.min(a.minX, b.minX),
      minY: Math.min(a.minY, b.minY),
      maxX: Math.max(a.maxX, b.maxX),
      maxY: Math.max(a.maxY, b.maxY)
    };
  }

  // =========================================================================
  // 1. Perfiles Comparativos de los Algoritmos (ALGORITHM_PROFILES)
  // =========================================================================

  const ALGORITHM_PROFILES = [
    {
      id: 'algo1',
      shortName: 'Algoritmo 1 · Poda Recursiva Top-Down',
      chapters: 'Cap. 1, 2 y 4',
      color: '#38bdf8',
      stepUnit: '1 nodo del árbol DFS (metatesela o hoja Hat)',
      stepComplexity: 'O(N + h·√N) nodos para recorte rectangular',
      memoryProfile: 'O(h) pila jerárquica + tabla Z[ω]',
      precomputeCost: 'Casi nulo (< 1 ms)',
      recommendedSystem: 'HTPF disjunto (10 / 1 / 5 / 6) sobre Z[ω]',
      strengths: [
        'Simple de programar: menos de 120 líneas sobre aritmética entera D6 × Z².',
        'Cero errores de redondeo a cualquier profundidad gracias a Eisenstein Z[ω].',
        'Ahorra >85 % de las hojas mediante poda geométrica círculo-rectángulo.'
      ],
      limits: [
        'Requiere elegir de antemano el nivel raíz h; no puede crecer más allá de esa supertesela sin reiniciar.',
        'Cerca del borde raíz necesita aumentar niveles o filtrar cuidadosamente la ventana.',
        'No soporta pan infinito continuo sin recalcular otro parche raíz.'
      ],
      bestUses: [
        'Exportar pósters SVG/PNG, grabados láser o texturas de tamaño fijo.',
        'Generar tableros de nivel único con semilla reproducible y coordenadas exactas.',
        'Alimentar un corpus de parches locales para entrenar autómatas.'
      ],
      avoidWhen: 'Necesitas mapas infinitos con desplazamiento continuo o cruces locales sin árbol global.'
    },
    {
      id: 'algo2',
      shortName: 'Algoritmo 2 · Caminante Combinatorio Infinito',
      chapters: 'Cap. 3 y 5',
      color: '#34d399',
      stepUnit: '1 cruce de arista combinatoria (kitemap / metamap)',
      stepComplexity: 'O(1) amortizado por tesela (~2,5 reescrituras media)',
      memoryProfile: 'O(V) solo teselas generadas + cadena raíz O(log R)',
      precomputeCost: 'Tablas locales (kitemap 4-uplas + metamap orden 2, ~10 ms)',
      recommendedSystem: 'HTPF solapado (13 / 7 / 11 / 11) + metamap',
      strengths: [
        'Verdaderamente infinito: arranca en 1 sombrero e inventa ancestros hacia arriba perezosamente.',
        'Permite pan, zoom y exploración direccional en tiempo real sin tamaño máximo.',
        'Garantiza invariante topológico sin colisiones sobre la grilla de 8 cometas.'
      ],
      limits: [
        'En HTPF solapado, una misma tesela física puede tener múltiples alias en bordes.',
        'No es un autómata de estados finitos estricto: la coordenada combinatoria crece como O(log R).',
        'Construir kitemap/metamap exige precisión exacta en niveles 0..2.'
      ],
      bestUses: [
        'Videojuegos de exploración procedimental y mapas interactivos infinitos.',
        'Puzles dinámicos tipo Loopy que expanden zonas bajo demanda del jugador.',
        'Exploración interactiva por clic desde una semilla local sin caja previa.'
      ],
      avoidWhen: 'Exiges coordenadas únicas canónicas (usa transductores) o un muro analítico compacto en DFA.'
    },
    {
      id: 'algo3_color',
      shortName: 'Algoritmo 3A · Coloración 4-Colores + Cociente',
      chapters: 'Cap. 6',
      color: '#f59e0b',
      stepUnit: '1 tesela fijada (H[3] azul + fusión H[2] + DSATUR 3-col)',
      stepComplexity: 'O(N log N) sobre el grafo planar de adyacencia',
      memoryProfile: 'O(N) listas de adyacencia + mapa cociente hexagonal',
      precomputeCost: 'Construcción de adyacencia en Z[ω]',
      recommendedSystem: 'HTPF disjunto o solapado sobre mapa de vértices exactos',
      strengths: [
        'Garantiza 4 colores sin conflictos al reducir sombreros a un grafo cociente de grado 6.',
        'Trata las antiteselas H[3] como cuarto color separado antes de fusionarlas con H[2].',
        'Permite identificar pares de solape para equilibrar variantes visuales.'
      ],
      limits: [
        'Trabaja sobre la vecindad reunida (no es puramente local 1-paso sin observar el entorno inmediato).',
        'No genera geometría por sí mismo: decora un parche producido por Alg. 1, 2 o 3B.'
      ],
      bestUses: [
        'Juegos de mesa, rompecabezas de grafos y mapas políticos aperiódicos en 4 colores.',
        'Visualización didáctica de quiralidad (teselas normales vs antiteselas).'
      ],
      avoidWhen: 'No tienes todavía la geometría o solo buscas coordenadas algebraicas.'
    },
    {
      id: 'algo3_fst',
      shortName: 'Algoritmo 3B · Transductores FST (10-Hex / HHTPFFF)',
      chapters: 'Cap. 7 al 10',
      color: '#ec4899',
      stepUnit: '1 símbolo jerárquico procesado en el FST determinista',
      stepComplexity: 'O(L) lineal en la longitud L = O(log R) de la coordenada',
      memoryProfile: 'O(1) puntero de estado finito durante streaming',
      precomputeCost: 'Alto: determinización NFA → FST + verificación cartesiana (~100 ms)',
      recommendedSystem: '10-Hex (Ping-Klee) o HHTPFFF (Tatham) para determinismo completo',
      strengths: [
        'Realiza pasos de vecino en un autómata finito determinista O(L) con estado O(1).',
        'Detecta y resuelve espuelas con slide-sideways en sistemas sin ambigüedad.',
        'Sirve para probar simetrías globales 3×/2× y extraer muros aperiódicos exactos.'
      ],
      limits: [
        'No converge (diverge o es incompleto) en sistemas ambiguos como HTPF disjunto o H7/H8.',
        'Requiere precomputar estados de pares de frontera y validar completitud cartesiana.',
        'La heurística de distancia corta falla en sistemas con espuelas largas.'
      ],
      bestUses: [
        'Cruzar muros infinitos en streaming estricto sin construir parches en memoria.',
        'Clasificar muros periódicos/aperiódicos y demostrar existencia de teselados simétricos.',
        'Generación en línea determinista sin alias en 10-Hex o HHTPFFF.'
      ],
      avoidWhen: 'Necesitas prototipar en 10 minutos sobre sombreros sin entrenar máquinas de estados.'
    },
    {
      id: 'algo4',
      shortName: 'Algoritmo 4 · Equivalencias Union-Find, Buscador NFA y H7/H8',
      chapters: 'Cap. 11 al 14',
      color: '#a855f7',
      stepUnit: '1 fusión Union-Find / 1 arista dirigida verde o amarilla H7/H8',
      stepComplexity: 'O(α(n)) por fusión simbólica · O(3^k..5^k) en aristas H7/H8',
      memoryProfile: 'O(E) tabla de equivalencias o pila de aristas cancelables',
      precomputeCost: 'Medio: muestreo de corpus finito + prueba de completitud',
      recommendedSystem: 'Corpus simbólico (equivalencias/DFA) + H7/H8 directo en ℂ²',
      strengths: [
        'Construye reconocedores sin geometría explícita incluso si padres solo tocan un vértice.',
        'Resuelve el problema inverso (NFA/DFA): deduce coordenadas desde un parche sin etiquetas.',
        'Revela geometría profunda en ℂ²: H8 (+8), verdadero Anti-Hat (−1), H7 (+7), estrellas y hélices.'
      ],
      limits: [
        'H7/H8 presenta ambigüedad máxima y no admite transductor determinista directo.',
        'Las expansiones de aristas pueden autosegmentarse temporalmente antes de cancelar espuelas.',
        'El muestreo por corpus requiere ampliar prefijos hasta aprobar la completitud cartesiana.'
      ],
      bestUses: [
        'Ingeniería inversa de teselados: averiguar dónde estás dentro de un parche sin metadatos.',
        'Investigación matemática: anti-sombreros de área negativa, gusanos de Conway y límites periódicos.',
        'Sistemas difíciles con contactos puntuales o espuelas donde falla el reconocedor de aristas.'
      ],
      avoidWhen: 'Solo quieres dibujar sombreros en un videojuego estándar (Alg. 1 o Alg. 2 son mucho más directos).'
    }
  ];

  // =========================================================================
  // 2. Recetas Prácticas "¿Para qué puedo usar cada algoritmo?"
  // =========================================================================

  const USE_CASE_RECIPES = [
    {
      id: 'poster_static',
      label: 'Póster SVG / Textura fija',
      goal: 'Generar una lámina o textura finita de alta resolución sin grietas numéricas.',
      primaryAlgoId: 'algo1',
      secondaryAlgoId: 'algo3_color',
      system: 'HTPF disjunto (10/1/5/6) sobre Z[ω]',
      why: 'Conoces el rectángulo final de salida de antemano. El Algoritmo 1 poda >85% del árbol y trabaja sobre enteros exactos sin almacenar adyacencias ni transductores.',
      avoid: 'No uses Alg. 3B ni Alg. 4: entrenar FST o árboles NFA no aporta ventajas si el lienzo ya tiene tamaño acotado.',
      targetPreset: 32,
      highlightLane: 'algo1'
    },
    {
      id: 'infinite_world',
      label: 'Juego / Mapa con pan infinito',
      goal: 'Moverte sin fin por el plano generando teselas nuevas alrededor de la cámara en tiempo real.',
      primaryAlgoId: 'algo2',
      secondaryAlgoId: 'algo3_fst',
      system: 'HTPF solapado + kitemap/metamap (o 10-Hex)',
      why: 'El Algoritmo 2 arranca con 1 solo sombrero e inventa ancestros hacia arriba solo cuando la cámara cruza un borde jerárquico, en O(1) amortizado por tesela.',
      avoid: 'Evita el Algoritmo 1 porque te obligaría a fijar una supertesela máxima y regenerar desde cero al salir de sus límites.',
      targetPreset: 32,
      highlightLane: 'algo2'
    },
    {
      id: 'puzzle_4color',
      label: 'Puzle / Mapa de 4 colores',
      goal: 'Colorear un tablero de sombreros asegurando cero vecinos con el mismo color.',
      primaryAlgoId: 'algo3_color',
      secondaryAlgoId: 'algo2',
      system: 'Parche de Alg. 1/2 + cociente H[3]↔H[2]',
      why: 'Apartando las antiteselas H[3] como 4.º color y fusionándolas con su vecina H[2], el grafo cociente tiene grado 6 y se colorea en 3 colores sin backtracking costoso.',
      avoid: 'No intentes colorear aleatoriamente tesela por tesela sin aislar H[3]: quedarías atascado en bloqueos locales.',
      targetPreset: 32,
      highlightLane: 'algo3'
    },
    {
      id: 'wall_streaming',
      label: 'Cruzar muros infinitos O(k)',
      goal: 'Calcular el vecino exacto al otro lado de una frontera infinita usando memoria O(1) de estado.',
      primaryAlgoId: 'algo3_fst',
      secondaryAlgoId: 'algo4',
      system: '10-Hex (Ping-Klee) o HHTPFFF (Tatham)',
      why: 'Una vez determinizado el transductor (completitud verificada), cada dígito jerárquico transforma el sufijo en el vecino exacto en una sola pasada lineal.',
      avoid: 'No uses HTPF disjunto ni H7/H8 para FST deterministas porque divergen sobre cadenas ambiguas como (F,5)^∞.',
      targetPreset: 32,
      highlightLane: 'algo3'
    },
    {
      id: 'reverse_coords',
      label: 'Identificar parche sin etiquetas',
      goal: 'Dada una foto o recorte de sombreros sin jerarquía, hallar sus coordenadas válidas y extenderlo.',
      primaryAlgoId: 'algo4',
      secondaryAlgoId: 'algo3_fst',
      system: 'Reconocedor Union-Find + Buscador inverso NFA/DFA',
      why: 'El buscador inverso camina en DFS por el parche e intersecta la NFA de candidatos con el reconocedor, devolviendo DFA completo, muestreo aleatorio o extensión periódica.',
      avoid: 'Alg. 1 y Alg. 2 solo van de coordenadas → geometría; sin Alg. 4 no pueden deducir la jerarquía desde un parche mudo.',
      targetPreset: 16,
      highlightLane: 'algo4'
    },
    {
      id: 'symmetries_singulars',
      label: 'Simetrías y gusanos singulares',
      goal: 'Encontrar patrones con simetría casi perfecta (3×, 2×, 6×) y senderos reversibles.',
      primaryAlgoId: 'algo3_fst',
      secondaryAlgoId: 'algo4',
      system: '10-Hex (simetrías) + Z[ω]/pentagrids (gusanos)',
      why: 'Restringiendo el reconocedor 10-Hex o midiendo diferencias tras rotar T, P o H sobre Z[ω] emergen gusanos de Conway y teselados aperiódicos simétricos.',
      avoid: 'Los métodos aleatorios simples (Alg. 1/2 con semilla común) tienen probabilidad cero de acertar un muro singular exacto.',
      targetPreset: 32,
      highlightLane: 'algo3'
    },
    {
      id: 'theory_h7h8',
      label: 'Aristas H7/H8 y Anti-Sombrero',
      goal: 'Estudiar la sustitución directa sin metateselas, áreas negativas (-1×) y estrellas/hélices.',
      primaryAlgoId: 'algo4',
      secondaryAlgoId: 'algo3_fst',
      system: 'H7 / H8 directo con aristas verdes y amarillas',
      why: 'Las reglas de 3 trazos verdes y 5 amarillos explican geométricamente por qué la antitesela cancela área (−1×) al pegarse formando H7 y familias periódicas.',
      avoid: 'No uses H7/H8 para generar mapas cotidianos en tiempo real por su alta densidad de espuelas temporales y falta de FST determinista.',
      targetPreset: 16,
      highlightLane: 'algo4'
    }
  ];

  // =========================================================================
  // 3. Carriles de la Arena Paralela (createParallelArena)
  // =========================================================================

  function pickValidP2Sequence(p2, rng, length) {
    const seq = [];
    const initPick = p2.initSyms[rng.nextInt(p2.initSyms.length)];
    seq.push(initPick);
    let curTile = initPick.replace(/[0-9]+$/, '');
    for (let i = 1; i < length; i++) {
      const choices = p2.validNextFn(curTile);
      const next = choices[rng.nextInt(choices.length)];
      seq.push(next);
      curTile = next;
    }
    return seq;
  }

  function buildH7H8StageQueue(targetHats) {
    const pattern = ['hat', 'reflected_hat', 'double_hat', 'propeller', 'hat', 'double_hat'];
    const labels = {
      hat: 'Hat → H8 (+8)',
      reflected_hat: 'Refl → AntiHat (−1)',
      double_hat: 'H[3]+H[2] → H7 (+7)',
      propeller: 'Hélice → +9 Hats'
    };
    const deltas = {
      hat: 8,
      reflected_hat: -1,
      double_hat: 7,
      propeller: 9
    };

    const stages = [];
    let projectedNet = 0;
    let idx = 0;
    // Incluir al menos las 3 etapas clave (H8, Anti-Hat, H7) o hasta superar targetHats
    while (stages.length < 3 || projectedNet < targetHats) {
      const kind = pattern[idx % pattern.length];
      const exp = algo4.expandHatOutlineStepByStep(kind);
      const allLocalPts = exp.inputVerts.concat(exp.rawOutVerts);
      const localBounds = computePointsBounds(allLocalPts);
      const centerY = (localBounds.minY + localBounds.maxY) * 0.5;
      stages.push({
        stageIndex: stages.length,
        kind: kind,
        title: labels[kind] || kind,
        deltaHats: deltas[kind] != null ? deltas[kind] : Math.round(exp.outputInHats),
        exp: exp,
        localBounds: localBounds,
        offsetX: 0,
        offsetY: -centerY,
        expandedEdges: 0,
        completed: false
      });
      projectedNet += deltas[kind] || 0;
      idx++;
      if (stages.length > 24) break;
    }

    // Empaquetar horizontalmente usando bbox de rawOutVerts (+ inputVerts) con separación +3.2
    let cursorX = 0;
    let totalBounds = null;
    for (let s = 0; s < stages.length; s++) {
      const st = stages[s];
      const rawBounds = computePointsBounds(st.exp.rawOutVerts);
      const unionB = mergeBounds(st.localBounds, rawBounds);
      st.offsetX = cursorX - unionB.minX;
      cursorX += (unionB.maxX - unionB.minX) + 3.2;

      const shiftPt = function (p) {
        return { x: p.x + st.offsetX, y: p.y + st.offsetY };
      };
      st.worldInputVerts = st.exp.inputVerts.map(shiftPt);
      st.worldRawOutVerts = st.exp.rawOutVerts.map(shiftPt);
      st.worldCleanOutVerts = st.exp.cleanOutVerts.map(shiftPt);
      st.worldBounds = {
        minX: unionB.minX + st.offsetX,
        maxX: unionB.maxX + st.offsetX,
        minY: unionB.minY + st.offsetY,
        maxY: unionB.maxY + st.offsetY
      };
      totalBounds = mergeBounds(totalBounds, st.worldBounds);
    }

    const paddedBounds = {
      minX: totalBounds.minX - 1.5,
      maxX: totalBounds.maxX + 1.5,
      minY: totalBounds.minY - 2.0,
      maxY: totalBounds.maxY + 2.0
    };

    return { stages: stages, bounds: paddedBounds };
  }

  /**
   * Crea la Arena Paralela del Capítulo 15 ejecutando algo1, algo2, algo3 y algo4 en sincronía.
   * @param {object} [opts]
   */
  function createParallelArena(opts) {
    let curSeed = opts && opts.seed != null ? (opts.seed | 0) : 42;
    let curTarget = opts && opts.targetHats != null ? Math.max(8, Math.min(80, opts.targetHats | 0)) : 32;

    let tick = 0;
    let history = [];
    let lane1 = null;
    let lane2 = null;
    let lane3 = null;
    let lane4 = null;

    function initState() {
      tick = 0;
      const rootLevel = curTarget > 40 ? 3 : 2;
      const vpHalfW = curTarget <= 20 ? 8.2 : curTarget <= 40 ? 11.5 : 16.0;
      const vpHalfH = curTarget <= 20 ? 6.2 : curTarget <= 40 ? 8.6 : 12.0;

      // --- Carril 1: Algoritmo 1 (Top-Down poda recursiva) ---
      const s1 = algo1.createRecursiveSession({
        seed: curSeed,
        rootLevel: rootLevel,
        rootKind: 'H',
        viewportHalfW: vpHalfW,
        viewportHalfH: vpHalfH,
        borderMode: false
      });
      const vr1 = s1.viewportRect;
      lane1 = {
        session: s1,
        steps: 0,
        done: false,
        elapsedMs: 0,
        lastOp: 'Listo: raíz ' + rootLevel + ' (' + s1.rootDef.leafCount + ' hojas potenciales).',
        bounds: {
          minX: vr1.minX - 6,
          maxX: vr1.maxX + 6,
          minY: vr1.minY - 6,
          maxY: vr1.maxY + 6
        }
      };

      // --- Carril 2: Algoritmo 2 (Bottom-Up caminante combinatorio) ---
      const walker = algo2.createInfiniteWalker({ seed: curSeed, initialKind: 'H' });
      const radius2 = curTarget <= 20 ? 11 : curTarget <= 40 ? 14 : 18.5;
      lane2 = {
        walker: walker,
        steps: 0,
        done: walker.hats.length >= curTarget,
        elapsedMs: 0,
        kitemapHits: 0,
        metamapRewrites: 0,
        parentsInvented: 0,
        lastHatId: 0,
        lastOp: 'Listo: 1 Hat inicial en origen sin ancestros calculados.',
        bounds: { minX: -radius2, maxX: radius2, minY: -radius2 * 0.82, maxY: radius2 * 0.82 }
      };

      // --- Carril 3: Algoritmo 3 (Transductor FST P2 + 4-colores en muro anclado F2) ---
      const wall = algo3.buildInfiniteWallExpansion(4, 2);
      const coloring = algo3.computeHatFourColouring(wall.tiles);
      const p2 = algo3.buildPenroseP2System();
      const f0Tiles = wall.tiles.filter(function (t) { return t.birthLevel === 0; });
      const anchorCenter = f0Tiles.length > 0
        ? polyCenter(f0Tiles[0].poly)
        : { x: 0, y: 0 };

      const rng3 = prngMod.create(curSeed + 101);
      const indexed3 = wall.tiles.map(function (t, idx) {
        const c = polyCenter(t.poly);
        const dist = Math.hypot(c.x - anchorCenter.x, c.y - anchorCenter.y);
        return {
          idx: idx,
          birthLevel: t.birthLevel,
          dist: dist,
          tie: rng3.nextFloat() * 0.35
        };
      });
      indexed3.sort(function (a, b) {
        if (a.birthLevel !== b.birthLevel) return a.birthLevel - b.birthLevel;
        return (a.dist + a.tie) - (b.dist + b.tie);
      });

      lane3 = {
        wall: wall,
        coloring: coloring,
        p2: p2,
        rng: prngMod.create(curSeed + 203),
        orderedIndices: indexed3.map(function (x) { return x.idx; }),
        revealedCount: 0,
        visibleTiles: [],
        steps: 0,
        done: false,
        elapsedMs: 0,
        fstTransitions: 0,
        wallCrossings: 0,
        lastBirthLevel: -1,
        lastTileIdx: -1,
        lastColor: -1,
        lastFstOut: '',
        lastOp: 'Listo: muro F0⊂F1⊂F2 (' + wall.tiles.length + ' Hats, ' + coloring.conflicts + ' conflictos).',
        bounds: {
          minX: wall.bounds.minX - 1.5,
          maxX: wall.bounds.maxX + 1.5,
          minY: wall.bounds.minY - 1.5,
          maxY: wall.bounds.maxY + 1.5
        }
      };

      // --- Carril 4: Algoritmo 4 (Aristas directas H7/H8 + Anti-Hat) ---
      const q4 = buildH7H8StageQueue(curTarget);
      lane4 = {
        stages: q4.stages,
        activeStageIdx: 0,
        activeEdgeIdx: 0,
        steps: 0,
        done: false,
        elapsedMs: 0,
        netHats: 0,
        rawEdgesBuilt: 0,
        spursCancelled: 0,
        lastOp: 'Listo: cola ' + q4.stages.length + ' etapas H7/H8 desde H8 (+8) y Anti-Hat (−1).',
        bounds: q4.bounds
      };

      recordTick();
    }

    function recordTick() {
      const s1 = lane1.session.getStats();
      history.push({
        tick: tick,
        algo1: s1.drawnHats,
        algo2: lane2.walker.hats.length,
        algo3: lane3.revealedCount,
        algo4: lane4.netHats
      });
    }

    function stepAlgo1() {
      if (lane1.done) return false;
      const t0 = nowMs();
      const s1 = lane1.session;
      const statsBefore = s1.getStats();
      const node = s1.step();
      lane1.elapsedMs += nowMs() - t0;

      if (!node) {
        lane1.done = true;
        return false;
      }

      lane1.steps++;
      const st = s1.getStats();
      if (node.isLeafHat) {
        lane1.lastOp = node.state === 'leaf'
          ? 'Paso ' + lane1.steps + ': dibuja Hat visible (' + node.kind + ').'
          : 'Paso ' + lane1.steps + ': descarta hoja ' + node.kind + ' fuera de ventana.';
      } else if (node.state === 'pruned') {
        const saved = st.prunedLeavesSaved - statsBefore.prunedLeavesSaved;
        lane1.lastOp = 'Paso ' + lane1.steps + ': poda rama ' + node.kind + node.level + ' (ahorra ' + saved + ' hojas).';
      } else {
        lane1.lastOp = 'Paso ' + lane1.steps + ': expande metatesela ' + node.kind + node.level + ' → ' + node.childrenIds.length + ' hijos.';
      }

      if (s1.isFinished() || st.drawnHats >= curTarget) {
        lane1.done = true;
      }
      return true;
    }

    function stepAlgo2(manualEdge) {
      if (!manualEdge && lane2.done) return false;
      const t0 = nowMs();
      let chosen = manualEdge || null;
      if (!chosen) {
        const exposed = lane2.walker.getExposedBoundaryEdges();
        if (exposed.length === 0) {
          lane2.done = true;
          lane2.elapsedMs += nowMs() - t0;
          return false;
        }
        let bestDist = Infinity;
        for (let i = 0; i < exposed.length; i++) {
          const e = exposed[i];
          const d = Math.hypot(e.midXY.x, e.midXY.y);
          if (d < bestDist) {
            bestDist = d;
            chosen = e;
          }
        }
      }

      const stepRes = lane2.walker.stepAcrossBoundary(chosen.hatId, chosen.boundaryIdx);
      lane2.elapsedMs += nowMs() - t0;
      lane2.steps++;
      lane2.lastHatId = stepRes.hat.id;

      const tr = stepRes.trace;
      const hitsInTrace = tr.kitemapAttempts.filter(function (a) { return a.status === 'HIT'; }).length;
      lane2.kitemapHits += hitsInTrace > 0 ? hitsInTrace : 1;
      lane2.metamapRewrites += tr.metamapRewrites.length;
      lane2.parentsInvented += tr.inventedParents.length;

      lane2.lastOp = 'Cruce #' + lane2.steps + ': Hat #' + stepRes.hat.id +
        ' (' + tr.metamapRewrites.length + ' metamap, +' + tr.inventedParents.length + ' padres → raiz alt. ' + tr.sharedRootHeight + ').';

      if (!manualEdge && lane2.walker.hats.length >= curTarget) {
        lane2.done = true;
      }
      return true;
    }

    function stepAlgo3() {
      if (lane3.done) return false;
      const maxReveal = Math.min(curTarget, lane3.orderedIndices.length);
      if (lane3.revealedCount >= maxReveal) {
        lane3.done = true;
        return false;
      }

      const t0 = nowMs();
      const tileIdx = lane3.orderedIndices[lane3.revealedCount];
      const tile = lane3.wall.tiles[tileIdx];
      const seqLen = tile.birthLevel + 2;
      const seq = pickValidP2Sequence(lane3.p2, lane3.rng, seqLen);
      const fstRun = algo3.runTransducerFinite(lane3.p2.fst, seq);
      lane3.elapsedMs += nowMs() - t0;

      if (!fstRun.ok) {
        throw new Error('Fallo inesperado en FST P2 de Carril 3: ' + (fstRun.failedSym || 'error'));
      }

      lane3.steps++;
      lane3.revealedCount++;
      lane3.visibleTiles.push({
        tileIdx: tileIdx,
        tile: tile,
        colorIdx: lane3.coloring.colors[tileIdx]
      });
      lane3.fstTransitions += fstRun.trace.length;
      if (lane3.lastBirthLevel !== tile.birthLevel || tile.isAnchorF0) {
        lane3.wallCrossings++;
      }
      lane3.lastBirthLevel = tile.birthLevel;
      lane3.lastTileIdx = tileIdx;
      lane3.lastColor = lane3.coloring.colors[tileIdx];
      lane3.lastFstOut = fstRun.output.replace(/,$/, '');

      lane3.lastOp = 'FST(' + seq.join(' ') + ') → ' + lane3.lastFstOut +
        ' | Color #' + (lane3.lastColor + 1) + ' (F' + tile.birthLevel + ').';

      if (lane3.revealedCount >= maxReveal) {
        lane3.done = true;
      }
      return true;
    }

    function stepAlgo4() {
      if (lane4.done || lane4.activeStageIdx >= lane4.stages.length) {
        lane4.done = true;
        return false;
      }

      const t0 = nowMs();
      const stage = lane4.stages[lane4.activeStageIdx];
      const edgeIdx = lane4.activeEdgeIdx;
      const rawAdd = stage.exp.stepExpansions[edgeIdx].length;
      const inEdge = stage.exp.inputEdges[edgeIdx];

      lane4.steps++;
      lane4.rawEdgesBuilt += rawAdd;
      lane4.activeEdgeIdx++;
      stage.expandedEdges = lane4.activeEdgeIdx;

      if (lane4.activeEdgeIdx >= stage.exp.inputEdges.length) {
        stage.completed = true;
        lane4.netHats += stage.deltaHats;
        lane4.spursCancelled += stage.exp.spurPairsRemoved;
        lane4.lastOp = 'Cierra ' + stage.title + ' (neto=' + lane4.netHats +
          ', -' + stage.exp.spurPairsRemoved + ' espuelas).';
        lane4.activeStageIdx++;
        lane4.activeEdgeIdx = 0;

        if (lane4.activeStageIdx >= lane4.stages.length ||
            (lane4.activeStageIdx >= 3 && lane4.netHats >= curTarget)) {
          lane4.done = true;
        }
      } else {
        const edgeDesc = inEdge.type === 'G' ? 'Verde→3' : 'Amarilla→5';
        lane4.lastOp = stage.title + ': arista ' + lane4.activeEdgeIdx + '/' +
          stage.exp.inputEdges.length + ' (' + edgeDesc + ').';
      }

      lane4.elapsedMs += nowMs() - t0;
      return true;
    }

    function isAllDone() {
      return lane1.done && lane2.done && lane3.done && lane4.done;
    }

    function stepAll() {
      if (isAllDone()) return false;
      const a = stepAlgo1();
      const b = stepAlgo2();
      const c = stepAlgo3();
      const d = stepAlgo4();
      if (a || b || c || d) {
        tick++;
        recordTick();
        return true;
      }
      return false;
    }

    function stepManyAll(n) {
      const lim = Math.max(1, n | 0);
      let advanced = 0;
      for (let i = 0; i < lim && !isAllDone(); i++) {
        if (stepAll()) advanced++;
      }
      return advanced;
    }

    function stepLane(laneId) {
      let ok = false;
      if (laneId === 'algo1') ok = stepAlgo1();
      else if (laneId === 'algo2') ok = stepAlgo2();
      else if (laneId === 'algo3') ok = stepAlgo3();
      else if (laneId === 'algo4') ok = stepAlgo4();
      if (ok) {
        tick++;
        recordTick();
      }
      return ok;
    }

    function stepAlgo2AtPoint(worldPt) {
      if (!worldPt) return false;
      const exposed = lane2.walker.getExposedBoundaryEdges();
      let best = null;
      let bestD = 0.95;
      for (let i = 0; i < exposed.length; i++) {
        const d = Math.hypot(exposed[i].midXY.x - worldPt.x, exposed[i].midXY.y - worldPt.y);
        if (d < bestD) {
          bestD = d;
          best = exposed[i];
        }
      }
      if (!best) return false;
      const ok = stepAlgo2(best);
      if (ok) {
        tick++;
        recordTick();
      }
      return ok;
    }

    function runAllToTarget() {
      const safetyLimit = 800;
      let guard = 0;
      while (!isAllDone() && guard < safetyLimit) {
        if (!stepAll()) break;
        guard++;
      }
      return getSnapshot();
    }

    function reset(newOpts) {
      if (newOpts && newOpts.seed != null) curSeed = newOpts.seed | 0;
      if (newOpts && newOpts.targetHats != null) {
        curTarget = Math.max(8, Math.min(80, newOpts.targetHats | 0));
      }
      history = [];
      initState();
      return getSnapshot();
    }

    function formatRatio(steps, hats) {
      if (hats <= 0) return '-';
      return (steps / hats).toFixed(2);
    }

    function getSnapshot() {
      const s1 = lane1.session.getStats();
      const exposed2 = lane2.walker.getExposedBoundaryEdges();
      return {
        seed: curSeed,
        targetHats: curTarget,
        tick: tick,
        allDone: isAllDone(),
        history: history.slice(),
        lanes: {
          algo1: {
            id: 'algo1',
            name: 'Algoritmo 1 · Poda Recursiva',
            done: lane1.done,
            steps: lane1.steps,
            hats: s1.drawnHats,
            stepsPerHat: formatRatio(lane1.steps, s1.drawnHats),
            extraLabel: 'Hojas podadas',
            extraValue: s1.prunedLeavesSaved,
            elapsedMs: lane1.elapsedMs,
            lastOp: lane1.lastOp,
            bounds: lane1.bounds,
            state: {
              session: lane1.session,
              viewportRect: lane1.session.viewportRect,
              nodes: lane1.session.nodes,
              drawnHats: lane1.session.getDrawnHats(),
              activeId: lane1.session.getLastActiveId(),
              stats: s1
            }
          },
          algo2: {
            id: 'algo2',
            name: 'Algoritmo 2 · Caminante Infinito',
            done: lane2.done,
            steps: lane2.steps,
            hats: lane2.walker.hats.length,
            stepsPerHat: formatRatio(lane2.steps, lane2.walker.hats.length),
            extraLabel: 'Reesc. metamap',
            extraValue: lane2.metamapRewrites,
            elapsedMs: lane2.elapsedMs,
            lastOp: lane2.lastOp,
            bounds: lane2.bounds,
            state: {
              walker: lane2.walker,
              exposedEdges: exposed2,
              lastHatId: lane2.lastHatId,
              kitemapHits: lane2.kitemapHits,
              metamapRewrites: lane2.metamapRewrites,
              parentsInvented: lane2.parentsInvented
            }
          },
          algo3: {
            id: 'algo3',
            name: 'Algoritmo 3 · FST + 4-Colores',
            done: lane3.done,
            steps: lane3.steps,
            hats: lane3.revealedCount,
            stepsPerHat: formatRatio(lane3.steps, lane3.revealedCount),
            extraLabel: 'Transic. FST',
            extraValue: lane3.fstTransitions,
            elapsedMs: lane3.elapsedMs,
            lastOp: lane3.lastOp,
            bounds: lane3.bounds,
            state: {
              wall: lane3.wall,
              coloring: lane3.coloring,
              orderedIndices: lane3.orderedIndices,
              revealedCount: lane3.revealedCount,
              visibleTiles: lane3.visibleTiles,
              quotientEdges: lane3.coloring.quotientEdges,
              lastTileIdx: lane3.lastTileIdx,
              lastColor: lane3.lastColor,
              conflicts: lane3.coloring.conflicts,
              fstTransitions: lane3.fstTransitions,
              wallCrossings: lane3.wallCrossings,
              lastFstOut: lane3.lastFstOut
            }
          },
          algo4: {
            id: 'algo4',
            name: 'Algoritmo 4 · Aristas H7/H8',
            done: lane4.done,
            steps: lane4.steps,
            hats: lane4.netHats,
            stepsPerHat: formatRatio(lane4.steps, lane4.netHats),
            extraLabel: 'Espuelas cancel.',
            extraValue: lane4.spursCancelled,
            elapsedMs: lane4.elapsedMs,
            lastOp: lane4.lastOp,
            bounds: lane4.bounds,
            state: {
              stages: lane4.stages,
              activeStageIdx: lane4.activeStageIdx,
              activeEdgeIdx: lane4.activeEdgeIdx,
              netHats: lane4.netHats,
              rawEdgesBuilt: lane4.rawEdgesBuilt,
              spursCancelled: lane4.spursCancelled
            }
          }
        }
      };
    }

    initState();

    return {
      stepAll: stepAll,
      stepManyAll: stepManyAll,
      stepLane: stepLane,
      stepAlgo2AtPoint: stepAlgo2AtPoint,
      runAllToTarget: runAllToTarget,
      reset: reset,
      getSnapshot: getSnapshot
    };
  }

  // =========================================================================
  // 4. Benchmark Comparativo Real Multi-Meta (runComparativeBenchmark)
  // =========================================================================

  function runComparativeBenchmark(seed, targets) {
    const s = seed != null ? (seed | 0) : 42;
    const list = Array.isArray(targets) && targets.length > 0 ? targets : [16, 32, 60];
    const rows = [];

    for (let i = 0; i < list.length; i++) {
      const targetHats = list[i];
      const arena = createParallelArena({ seed: s, targetHats: targetHats });
      const snap = arena.runAllToTarget();
      const lanesOut = {};
      ['algo1', 'algo2', 'algo3', 'algo4'].forEach(function (k) {
        const l = snap.lanes[k];
        lanesOut[k] = {
          steps: l.steps,
          hats: l.hats,
          stepsPerHat: l.stepsPerHat,
          extraLabel: l.extraLabel,
          extraValue: l.extraValue,
          elapsedMs: Number(l.elapsedMs.toFixed(2))
        };
      });
      rows.push({
        targetHats: targetHats,
        lanes: lanesOut
      });
    }

    return {
      seed: s,
      targets: list.slice(),
      rows: rows
    };
  }

  const api = {
    ALGORITHM_PROFILES: ALGORITHM_PROFILES,
    USE_CASE_RECIPES: USE_CASE_RECIPES,
    createParallelArena: createParallelArena,
    runComparativeBenchmark: runComparativeBenchmark
  };

  const ns = (globalScope.TathamHat = globalScope.TathamHat || {});
  ns.comparador = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
