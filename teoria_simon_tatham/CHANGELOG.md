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
