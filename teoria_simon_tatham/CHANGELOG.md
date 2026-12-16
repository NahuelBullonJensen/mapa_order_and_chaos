# Registro de Cambios (`teoria_simon_tatham/`)

Este documento registra el desarrollo por fases de la aplicación interactiva basada en el artículo de Simon Tatham sobre generación aleatoria de teselados aperiódicos aplicada a **The Hat**.

---

## Fase 3 — Página explicativa interactiva, verificación dual (`http://` + `file:///`) y documentación

### Qué se agregó
1. **Interfaz editorial tipo *Explorable Explanation* ([`index.html`](index.html), [`css/styles.css`](css/styles.css), [`js/page-app.js`](js/page-app.js))**:
   - Maquetación oscura moderna coherente con barra superior de progreso de lectura, índice lateral fijo (*TOC*) con seguimiento de capítulo activo y acciones interactivas en línea dentro del texto.
   - Traducción y adaptación pedagógica en 5 capítulos estrictamente centrados en **The Hat**, conectando directamente los módulos independientes de `common/`, `algoritmo_1_expansion_recursiva/` y `algoritmo_2_coordenadas_combinatorias/`.
   - Carga clásica con `<script defer>` e ícono SVG embebido sin dependencias externas ni pasos de compilación.
2. **Correcciones de acabado detectadas en revisión**:
   - Eliminación de código muerto en `algo2-engine.js` y corrección de rango mostrado en el editor de ranuras de `algo2-view.js`.
   - Ajuste visual de etiquetas de cometas/teselas en el caminante infinito (`algo2-view.js`) para evitar superposición de textos sobre `#0`.
3. **Documentación y verificación en navegador**:
   - Actualización completa de [`README.md`](README.md) y creación de este [`CHANGELOG.md`](CHANGELOG.md).
   - Verificación en Chrome Headless sobre **HTTP local (`127.0.0.1`)** y **`file:///`** con `0` errores de consola/red/runtime, confirmando renderizado HiDPI no vacío en los 5 lienzos e interacción completa de los 5 laboratorios.

---

## Fase 2 — Implementación desde cero de `common/`, `algoritmo_1_expansion_recursiva/`, `algoritmo_2_coordenadas_combinatorias/` y tests

### Qué se agregó
1. **Módulo común (`common/`)**:
   - `prng.js` (`Mulberry32` determinista), `palette.js` (colores unificados para *The Hat*, antitesela reflejada, niveles `HTPF` y grillas).
   - `hex-kite-grid.js`: red entera de Eisenstein `Z[ω]`, grupo `D6 × Z²` sin redondeos y generador de grilla trihexagonal `[3.4.6.4]`.
   - `htpf-system.js`: definición del polígono de 13 lados como unión de 8 cometas, jerarquía `HTPF` sin recentrado (partición disjunta `10/1/5/6` y expansión solapada `13/7/11/11` de Tatham) y frecuencias estacionarias.
   - `canvas-renderer.js` y `anatomy-view.js`: renderizador Canvas 2D HiDPI con pan/zoom y explorador interactivo de anatomía y sustitución (Capítulo 2).
2. **Algoritmo 1 (`algoritmo_1_expansion_recursiva/`)**:
   - `algo1-engine.js` y `algo1-view.js`: simulador de deriva numérica con mantisa cuantizada (`8..53` bits) y desperdicio exponencial (Capítulo 1) + simulador paso a paso con poda espacial conservadora y árbol SVG vivo (Capítulo 4).
3. **Algoritmo 2 (`algoritmo_2_coordenadas_combinatorias/`)**:
   - `algo2-tables.js`: generación algebraica exacta de `kitemap` (orden 1), `metamap` (orden 2) y `parentChoices` ponderadas.
   - `algo2-engine.js` y `algo2-view.js`: inspector/editor de rutas combinatorias con detección de alias solapados (Capítulo 3) + caminante infinito desde 1 tesela con invención perezosa de ancestros y relleno incremental de *viewport* en $O(N)$ (Capítulo 5).
4. **Suite automatizada (`tests/`)**:
   - `test-ste100.js`, `test-common.js`, `test-algo1.js`, `test-algo2.js` y `run-all.js` (4 suites aprobadas en `< 1 s`).

---

## Fase 1 — Especificaciones técnicas bilingües ASD-STE100

### Qué se agregó
- Redacción de `DOC_STE100_EN.md` (inglés técnico simplificado ASD-STE100) y `DOC_STE100_ES.md` (español técnico controlado) en cada carpeta de módulo (`common/`, `algoritmo_1_expansion_recursiva/`, `algoritmo_2_coordenadas_combinatorias/`), con glosario cerrado, voz activa, presente simple/imperativo y control estricto de longitud por oración (`≤ 25` palabras descriptivas, `≤ 20` procedimentales).

### Fase 2 · Extensión `aperiodic-spectre` (Apéndice Sombreros) y `aperiodic-transducers`
- Verificación de `aperiodic-spectre/`: contenido principal sobre Spectre; incorporado su apéndice de **coloración sistemática en 4 colores para The Hat** (`H[3]` azul + fusión `H[3]↔H[2]` + 3-coloración hexagonal).
- Nuevo módulo `algoritmo_3_transductores_y_cuatro_colores/` con especificaciones `DOC_STE100_EN.md` / `DOC_STE100_ES.md`, `transducer-engine.js`, `transducer-view.js` y pruebas en `tests/test-algo3.js`.
- Capítulos interactivos 6 y 7 añadidos a `index.html` y `js/page-app.js` con paneles SVG derechos, preservación de zoom/centrado y botón `Teselas vs Antiteselas`.

### Fase 3 · Corrección interactiva Cap. 6 y expansión profunda de `aperiodic-transducers/` (Cap. 6–10)
- Corregido `transducer-view.js` usando exclusivamente la API real de `common/canvas-renderer.js` (`onRender`, `onClickWorld`, `drawHat`, `fitWorldRect(bounds, 0.88)`).
- Desdoblado el contenido de `aperiodic-transducers/` en 4 capítulos completos (Cap. 7–10) junto al Cap. 6 reparado: muros infinitos anclados (`F₀ ⊂ F₁ ⊂ F₂ ⊂ F₃`) y experimento de sufijos aleatorios; FST real de 29 estados para Penrose P2 con verificador de completitud y espuelas *slide-sideways*; diff exacto `Z[ω]` a 120° de `H` (`1003/153`, `0` cambios en `F`) + poda NFA unidireccional; simetrías `3×`/`2×` sin solapamiento (`0` cometas), aura 10-Hex y buscadores sobre autómatas.
- Añadida prueba de montaje DOM simulado en `tests/test-algo3.js` cubriendo los 5 laboratorios nuevos y guardas estáticas contra `withWorld` / `onClick:`.

### Fase 4 · Extensión `aperiodic-followup` (*Beyond «Beyond the wall»*, Cap. 11–14)
- Nuevo módulo `algoritmo_4_seguimiento_y_h7h8/` con especificaciones `DOC_STE100_EN.md` / `DOC_STE100_ES.md` (10 docs validados), `followup-engine.js` y `followup-view.js`.
- Cap. 11: Reconocedor simbólico por relaciones de equivalencia (Union-Find) y modos del buscador inverso de coordenadas NFA.
- Cap. 12: Reglas exactas de aristas verde/amarilla `H7/H8` para *The Hat* (`H8 = +8×`, `Anti-Hat = −1×`, `H7 = 7 Hats`, hélice, estrella) con animador paso a paso y cancelación de espuelas.
- Cap. 13: Pentagrids singulares de De Bruijn (perturbación `ε ∈ [-0.08, +0.08]`) y teselados singulares exactos de *The Hat* (`T→H→T`, `P→P`, `H`).
- Cap. 14: Teselado periódico Estrellas + Hélices (`Nv.0` y `Nv.1`), teselados límite `6×`/`3×` y comparativa de los 5 sistemas incluyendo `HHTPFFF`.

---

### Fase 5 · Capítulo 15: Resumen comparativo, guía práctica de usos y Arena en Paralelo
- Nuevo módulo `resumen_comparativo/` con `DOC_STE100_EN.md`, `DOC_STE100_ES.md` (`12` docs validados), `comparador-engine.js` y `comparador-view.js`.
- Tabla comparativa maestra de complejidad, pasos, memoria, límites y aplicaciones específicas por algoritmo, más asistente interactivo de 7 casos de uso reales (`USE_CASE_RECIPES`).
- Arena paralela 2×2 con 4 viewports sincronizados paso a paso (`algo1`, `algo2`, `algo3`, `algo4`), curva SVG en vivo `Teselas vs Pasos` y medidor benchmark real (`16 / 32 / 60` Hats).
- Suite 7 (`tests/test-comparador.js`) validando motor comparativo, benchmark y montaje DOM de los 4 lienzos en paralelo.

---

### Fase 6 · Estudio de Mapa de Juego (`mapa_juego.html` + `mapa_juego/`)
- Extensión opcional `opts.initialChain` en `algoritmo_2_coordenadas_combinatorias/algo2-engine.js` permitiendo arrancar exactamente en `T₀ ⊂ H₁ ⊂ T₂ ⊂ H₃ ⊂ T₄` sin romper compatibilidad.
- Nuevo módulo `mapa_juego/` con especificaciones ASD-STE100 (`14` docs validados), `map-studio-engine.js`, `map-studio-view.js` y `map-studio.css`, más la página autocontenida `mapa_juego.html`.
- Selector de hexágono origen `(0, 0)` sobre las 3 alternativas reales de `T₀`, viaje y regeneración por coordenadas axiales `(q, r)`, evaluador declarativo de reglas geométricas (metateselas `L0..L4`, quiralidad, cometas propias y externas `hex_adj_1`/`hex_adj_2`, vértices, rectas, grosores y letras) con exportar/importar JSON.
- Escáner y conmutador de Gusanos de Conway (`Global 3× T→H→T`, `Locales 2× P→P` y `Locales 3× H`) alternando variantes `A/B/C` con cero colisiones de cometas.
- Suite 8 (`tests/test-map-studio.js`) verificando jerarquía `T₀..T₄`, coordenadas axiales, reglas, gusanos `A/B/C` y montaje DOM.

---

### Fase 7 · Estudio de Mapa v2: Persistencia `localStorage`, Pestaña `Grillas L0–L4` y GPU `WebGL2`
- **Rendimiento masivo (`map-studio-engine.js` + `map-webgl-renderer.js`)**: cola de frontera activa `frontierHatIds` + indexado perezoso con poda espacial sobre `H₅` (`54,289` Hats), logrando expandir `2,500+` Hats en `~125 ms`, unido a un renderizador GPU **WebGL2** de 3 pasadas (`drawArraysInstanced` sobre 11 triángulos de Hat y segmentos con grosor arbitrario en píxeles) y *frustum culling* en overlay 2D.
- **Pestaña dedicada `Grillas L0–L4` (`20` reglas pre-escritas)**: separada de `Biomas y Reglas`, con checkbox maestro por nivel (`checked` / `indeterminate`), slider de grosor por nivel y personalización individual por tipo (`H, T, P, F`).
- **Persistencia automática en `localStorage`** (`tatham_hat_map_studio_v2`) + JSON v2 retrocompatible con v1, botones rápidos `+250 / +1.000 / +5.000` Hats, selector de meta (`200..10.000`) y modo *Auto-pan*.

---

### Fase 8 · Estudio de Mapa v3: Capas exclusivas (`1..99`), selector de tesela en `L0`, Pradera/Bosque `k0/k1` y Ciudades/Reinos
- **Capas con resolución de conflictos y conteo neto (`evaluateRules`):** evaluación descendente `(layer DESC, ruleOrder DESC)` reclamando sombreros, cometas, vértices, rectas y contornos; lo pisado por una capa mayor deja de contarse en `matchCounts` y se registra en `coveredCounts` (`−Z` en UI).
- **Selector `hatSlot` (`#0..#3`):** permite restringir qué tesela específica dentro de `H₀` (`0..3`), `P₀/F₀` (`0..1`) o `T₀` (`0`) dispara cada regla.
- **Nuevas reglas y actualización de Pradera/Bosque:** Pradera (`P`) y Bosque (`B`) pasan a las cometas propias `k0` y `k1` de la antitesela `H₀⊂H₁`; se suman **Ciudad Bárbara (`CB`, `T₀⊂H₁`)**, **Ciudad Imperial (`CI`, `H₀⊂T₁`)** y **Reino Bárbaro (`RB`, `H₁⊂T₂`)**, junto a persistencia `tatham_hat_map_studio_v3` y renderizado por capas `areaDraws`.
- **Reglas multi-destino (`targets`) y visibilidad de etiquetas en zoom out:** cualquier regla puede aplicarse simultáneamente a varios elementos destino (`hat`, `hex_center`, `kite`, etc.) mediante casillas sin autobloqueo de reclamaciones ni duplicación de texto cuando coexisten `hat` y `hex_center`, exponiendo desglose por objetivo (`targetMatchCounts`); además se reducen los umbrales de escala para etiquetas (`Hat >= 3.2` con escala progresiva y `alwaysShowLabel`) manteniendo legibles `CB`/`CI`/`RB` al alejar la cámara.
