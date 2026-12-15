# Registro de Cambios (Documentación por Iteración)

Este archivo documenta cada paso y funcionalidad agregada en la evolución del visualizador de **The Hat**.

---

## Escalón 4 — Servidor en Go con streaming de Vector Tiles y caché LRU en WebGL2 (Nivel 8)

### Objetivo
Escalar a mapas masivos (**Nivel 8 = `17.480.761` teselas**, superando los 10 millones de teselas) sin materializar el mapa completo en RAM ni en VRAM del navegador, sirviendo dinámicamente únicamente los bloques visibles de la cámara desde un backend en Go.

### Qué se agregó
1. **Backend en Go con librería estándar sin dependencias externas ([`server/main.go`](server/main.go), [`server/engine.go`](server/engine.go), [`server/rules.go`](server/rules.go), [`server/tile.go`](server/tile.go))**:
   - Motor jerárquico DAG de sustitución H-T-P-F hasta **Nivel 8 (`17.480.761` teselas; `6.677.056` de Niv. 0, `974.170` de Niv. 1, `142.129` de Niv. 2, `20.737` de Niv. 3, `3.025` de Niv. 4)** inicializado en **~8 ms** sin aplanar los millones de teselas en memoria.
   - **Poda espacial jerárquica por círculos acotantes** sobre una grilla quadtree `z/x/y` (`BaseTileWorld = 16384`, `z = 0..10`) con formato binario compacto alineado a 4 bytes (**`HVT1`**):
     - En *zoom* alejado (`z <= 7` en niveles `5..8`), emite polígonos *proxy* multinivel (`stopLevel = 0..4`), macro-grillas y capas de reglas recortadas al *viewport*, manteniendo cada *vector tile* entre **44 KB y 628 KB** y generándolo en **0,5–1,8 ms**.
     - En *zoom* profundo (`z >= 8`), desciende hasta hojas individuales (*The Hat*), grillas `0..4`, etiquetas `H₀..P₀` y polígonos/textos de reglas.
   - **Evaluación exacta de reglas en $O(1)$ respecto al nivel (`server/rules.go`)**: precomputa las 4 plantillas canónicas de Nivel 4 (`H₄, T₄, P₄, F₄`) por conjunto de reglas (`RulesHash` SHA-256) para obtener conteos globales bit-exactos en Niveles `5..8` (`T₃`: `1.009 sel.` / `94.846` teselas; `H₁ en T₃`: `3.027 sel.` / `75.675` teselas en Nivel 8) y extracción espacial instantánea por bloque.
   - Caché LRU en servidor para *vector tiles* (`TileLRU`, 512 entradas / 96 MB) y *rulesets* (`RulesCache`, 64 entradas), además de inyección de bandera `window.__HAT_GO_SERVER__` al servir `index.html` para evitar peticiones 404 en servidores estáticos.
2. **Cliente WebGL2 Streaming con caché LRU ([index.html](index.html))**:
   - Nuevo módulo `VectorTileClient` con cola concurrente (`maxConcurrent = 6`), cancelación por `AbortController` de peticiones fuera de cámara, fallback padre-hijo sin parpadeo al hacer *zoom* y **caché LRU de GPU/CPU de 128 tiles** con liberación explícita de VBOs/VAOs WebGL2 al evictar (`deleteTileGpu`).
   - Quinto *shader* WebGL2 `proxyPolyProg` + renderizado por bloques (`renderStreamedTiles`) con `gl.scissor` exacto por tile y deduplicación por `metaId` en `#textOverlay` para textos que cruzan bordes.
   - Selector **Fuente de datos** (`Local (WASM)` vs `Servidor Go`) en el panel izquierdo, auto-promoción automática al expandir de Nivel 7 a Nivel 8 con el servidor Go activo, compatibilidad con `?mode=server` y preservación intacta del modo offline/estático hasta Nivel 7.
3. **Verificación (`server/engine_test.go` + Chrome Headless end-to-end)**:
   - `go test -v ./...`: todos los tests unitarios y de API HTTP (`/api/info`, `/api/rules`, `/api/tile`, `/favicon.ico`) aprobados en `1.500 s` (conteos exactos de teselas y grillas `0..8`, reglas `Lv4..Lv8`, tiles `HVT1` `z = 1..9` todos `< 630 KB` en `< 2 ms`).
   - Suite Chrome Headless (`WebGL2 + Go Tiles`): Nivel 8 completo (`17.480.761` teselas) cargado en `1720 ms` totales tras transición Lv4→Lv8, reglas exactas (`3.027 sel.` / `1.009 sel.` en `6.98 ms`), *zoom* profundo hasta hojas individuales (`z = 9`, `0` recálculos de UI/reglas en pan/zoom, `149` tiles cargados, `128/128` en caché con `21` evicciones LRU limpias), textos visibles en Nivel 4 (`549` px) y Nivel 8 (`698` px), modo estático sin servidor verificado con `0` errores WebGL ni de consola.

---

## Escalón 3 — Motor geométrico y evaluador de reglas en WebAssembly (Nivel 7)

### Objetivo
Escalar la generación y evaluación de reglas hasta **Nivel 7 (`2.550.409` teselas)** dentro del navegador usando **WebAssembly** ejecutado en el Web Worker, reduciendo tiempos de cálculo y presión sobre el *Garbage Collector* mediante memoria lineal contigua.

### Qué se agregó
1. **Motor C++ freestanding compilado a WebAssembly ([`wasm/hat_engine.cpp`](wasm/hat_engine.cpp) → `wasm/hat_engine.wasm`)**:
   - Binario WASM compacto de **39.598 bytes** sin dependencias de libc ni WASI, compilable de forma reproducible con Zig C++ (`wasm/build.ps1` / `wasm/build.sh`).
   - Asignador de arena lineal en memoria WASM separado en zona persistente del nivel activo y zona *scratch* temporal (`release_scratch()`), más *introsort* iterativo $O(N \log N)$ para el ordenamiento radial y por `maxTileIndex`.
   - Portación completa del sistema de sustitución H-T-P-F hasta **Nivel 7 (`2.550.409` teselas)**, triangulación exacta por *ear clipping* de *The Hat* y evaluador jerárquico de reglas con triangulación directa en memoria lineal.
2. **Integración transparente en el Web Worker + mejoras de VRAM/LOD**:
   - Carga vía `WebAssembly.instantiateStreaming` dentro de `#hatWorkerSource` con cola FIFO y lectura segura de `wasm.memory.buffer` tras cada crecimiento de memoria; respaldo automático al motor JS del Escalón 2 si se abre directo por `file:///`.
   - Evicción LRU en `WebGLRenderer` para niveles pesados (`level >= 6`) para evitar duplicar buffers de Nivel 6 y 7 en VRAM/RAM, junto con LOD sub-píxel automático para grillas densas (`0..2`) al alejar la cámara y `camera.minScale = 0.015`.
   - Verificado en Node.js (niveles 0..7 exactos: Nivel 6 en `121.7 ms`, Nivel 7 en `1194.0 ms`, reglas Nivel 7 en `22.57 ms`) y en Chrome Headless (`WebGL2 + WASM`, Nivel 5 en `49.1 ms`, Nivel 6 en `389.7 ms`, Nivel 7 = `2.550.409` teselas en `4101.5 ms` con `283` ticks de UI sin bloqueo, `553.6 MB` WASM pico, reglas Nivel 7 `441 sel.` / `147 sel.`, `0` errores consola/WebGL).

---

## Escalón 2 — Web Worker + TypedArrays planos (Cálculo asíncrono hasta Nivel 6)

### Objetivo
Evitar bloqueos de la interfaz al expandir a generaciones altas (**Nivel 5** y **Nivel 6**) y reducir drásticamente la presión de memoria y *Garbage Collector* reemplazando objetos por **TypedArrays planos** transferidos en *zero-copy*.

### Qué se agregó
1. **Web Worker autocontenido (`#hatWorkerSource` + `HatWorkerClient`)**:
   - Generación del teselado y evaluación de reglas trasladadas a un **Blob Web Worker** integrado en [index.html](index.html) (compatible tanto por HTTP como abriendo el HTML directo).
   - Pasada de conteo memoizada sobre el DAG de `MetaTile` para asignar de una sola vez `TypedArrays` de tamaño exacto (`Float32Array`, `Int32Array`, `Uint8Array`, `Float64Array`), eliminando la creación de miles de objetos JS y arrays temporales durante la recursión.
   - Transferencia *zero-copy* mediante `Transferable` hacia el hilo principal de `tileInstances`, `tileMetaPrefix`, `boundsPrefix`, `gridLevels[0..4]`, `baseMetaOverlay`, y los buffers ya triangulados de reglas (`polyVerts`, `edgeSegs`, `textMeta`).
   - Liberación de los buffers de CPU (`levelData.gpu = null`) una vez subidos a los VBOs de WebGL2.
2. **Evaluación asíncrona de reglas con *coalescing* y soporte hasta Nivel 6 (`372.100` teselas)**:
   - `MAX_LEVEL = 6` (`372.100` teselas; `142.129` metateselas de Niv. 0, `20.737` de Niv. 1, `3.025` de Niv. 2, `442` de Niv. 3, `64` de Niv. 4) y `camera.minScale = 0.04` para encuadrar el nivel completo.
   - Indicador no bloqueante `#loadingPill` durante la generación de niveles pesados y manejo de clics consecutivos (`pendingLevel`) sin bloquear la UI.
   - Evaluador de reglas en el Worker sin `Set`s por regla (tablas planas `Int32Array`/`Uint8Array` + triangulación directa en Worker) con estrategia *latest-wins* para no encolar trabajo obsoleto al arrastrar el slider.
   - Verificado en Chrome Headless (`WebGL2 + Worker`, `75` ticks de hilo principal sin bloqueo durante la generación de Nivel 6 en `1248.4 ms`, `51.26 MB` transferidos, `3.1 ms` de evaluación de reglas en Nivel 4 y `80.6 ms` en Nivel 6, `0` recálculos en zoom y `0` errores de consola/WebGL).

---

## Escalón 1 — Optimización de UI/Eventos y Renderizado en WebGL2

### Objetivo
Eliminar los cuellos de botella de CPU/DOM en cada interacción de *pan*/*zoom* y migrar el dibujado de polígonos y líneas a la GPU mediante **WebGL2**, manteniendo un overlay 2D exclusivo para los textos.

### Qué se agregó
1. **Renderizado en GPU con WebGL2 (`WebGLRenderer`) + Overlay 2D de textos (`#textOverlay`)**:
   - Triangulación exacta por *ear clipping* (`Geometry.triangulateSimplePolygon`) del contorno cóncavo de 13 vértices de *The Hat* (`11` triángulos, `33` índices).
   - Buffers instanciados en `Float32Array` cacheados una sola vez por nivel (`tileInstances` con matrices afines 2×3 y `gridLevels[0..4]` ordenados por `maxTileIndex`), permitiendo dibujar hasta **54.289 teselas** en una sola llamada `drawElementsInstanced` + bordes suavizados por cápsula SDF en `drawArraysInstanced`.
   - Grillas jerárquicas (`0..4`) con halo y progresión de grosor `+15%`, resaltado de referencias y rellenos/contornos de reglas de selección en orden estricto de capa renderizados íntegramente en GPU mediante matriz uniforme de cámara.
   - `<canvas id="textOverlay">` superpuesto con `pointer-events: none` dedicado exclusivamente a textos visibles (`ORDEN`, `CAOS`, etiquetas `H₀..P₀`), con caché de `measureText` y cuantización de fuente.
   - Respaldo automático a `CanvasRenderer` 2D si WebGL2 no está disponible.
2. **Desacople de eventos UI y prefijos $O(1)$ / $O(\log M)$**:
   - El zoom por rueda (`wheel`), botones `Zoom +/-` y `Encuadrar` actualizan únicamente `syncZoomUI()` sin invocar `syncUI()`, evitando recalcular conteos, re-evaluar reglas o reconstruir el DOM de reglas.
   - Memoización de `RuleEngine.evaluateAll` por `(level, visibleCount, rulesRevision)` y caché de reconstrucción del DOM en `renderRulesList()`.
   - Conteos de metateselas base (`tileMetaPrefix`) y *bounding boxes* visibles (`boundsPrefix`) en $O(1)$, y conteo de grillas completas (`countCompleteBefore`) por búsqueda binaria en $O(\log M)$.
   - Verificado en Chrome Headless (`WebGL2` activo, `0` errores WebGL/consola, `0` recálculos de reglas ni `syncUI` durante 20 eventos `wheel` en Nivel 5, `0.2 ms` promedio / `0.3 ms` máximo de envío JS por frame en Nivel 5).

---

## Iteración 7 — Conteo preciso y renderizado efectivo por prioridad de capas

### Objetivo
Hacer que el conteo de selecciones de cada regla tenga en cuenta la jerarquía de capas: si una selección queda debajo de otra regla activa de capa superior, deja de contarse en la regla inferior y solo cuenta en la regla de la capa superior.

### Qué se agregó
1. **Evaluación global con prioridad de capas (`RuleEngine.evaluateAll`)**:
   - En una sola pasada sobre las teselas visibles ($O(N)$ con 5 lookups de ancestros por tesela), cada tesela base es asignada a la regla activa de mayor capa que la cubre.
   - Una metatesela seleccionada por una regla $R$ solo cuenta como **efectiva** en $R$ si conserva al menos una tesela ganada por $R$ (es decir, no quedó 100% cubierta por reglas activas de capas superiores).
   - Resuelve de forma exacta todos los casos:
     - **Mismo nivel superpuesto** (ej. `H₁` todos en Capa 1 + `H₁ en T₃` en Capa 2): las 3 instancias en `T₃` cuentan solo en Capa 2 y se descuentan de Capa 1 (`147 → 144` en Nivel 4).
     - **Ancestro arriba de descendiente** (ej. `H₁` en Capa 1 + `T₃` en Capa 2): los `H₁` contenidos en `T₃` se descuentan de Capa 1.
     - **Descendiente arriba de ancestro** (ej. `T₃` en Capa 1 + `H₁ en T₃` en Capa 2): `T₃` sigue contando en Capa 1 mientras conserve teselas no cubiertas (`94` de `169`), y se descuenta automáticamente si capas superiores llegan a cubrir el 100% de sus teselas.
     - **Reglas desactivadas**: no compiten ni ocultan selecciones de capas inferiores; se muestran como `inactiva`.
2. **Renderizado y rendimiento sincronizados (`recomputeRuleEvaluation`)**:
   - Caché del resultado de evaluación en `state.ruleEvaluation` (se recalcula solo cuando cambian las reglas, el nivel o la cantidad de teselas, no durante *pan*/*zoom*).
   - `CanvasRenderer` dibuja únicamente las `effectiveMetas` de cada regla, evitando que una regla inferior cubierta al 100% mezcle tintes o textos fantasma debajo de la regla de capa superior.
   - Tooltip informativo en el chip de conteo de cada regla indicando cuántas metateselas efectivas hay, cuántas fueron cubiertas por capas superiores y el total bruto.

---

## Iteración 6 — Persistencia automática de reglas (`localStorage` + respaldo JSON)

### Objetivo
Hacer que todas las reglas de selección creadas (incluidos sus colores, opacidades, textos, capas y estado) persistan automáticamente entre recargas y reinicios de la página, sumando además respaldo portable en JSON.

### Qué se agregó
1. **Módulo de persistencia `RuleStorage` (`localStorage`)**:
   - Guardado automático bajo la clave versionada `the_hat_selection_rules_v1` ante cada modificación de reglas (crear, editar, activar/desactivar, cambiar capa `▲`/`▼`, eliminar, cargar ejemplo, importar o limpiar).
   - Validación y sanitización defensiva (`sanitizeRule`, `sanitizeList`) al cargar desde `localStorage` o JSON, asegurando integridad de tipos, rangos de niveles, colores hexadecimales, capas y unicidad de IDs.
   - Manejo seguro de excepciones (`try/catch`) si el navegador restringe el acceso a `localStorage`.
2. **Restauración inteligente al iniciar**:
   - Recuperación automática de las reglas y sincronización de `nextRuleId`, `nextRuleOrder` y la siguiente capa sugerida en el formulario.
   - Si existen reglas activas guardadas que requieren una generación mayor a Nivel 2 (hasta Nivel 4), la aplicación inicia automáticamente en el nivel mínimo necesario para que el usuario vea sus reglas aplicadas de inmediato tras recargar.
3. **Barra de estado y portabilidad en la pestaña Reglas**:
   - Indicador visual de estado (**Guardado automático**, **Guardado**, **Restauradas (N)** o aviso si `localStorage` no está disponible).
   - Botones rápidos **Exportar** (descarga `the-hat-reglas.json`), **Importar** (carga y persiste un `.json`) y **Limpiar** (con confirmación).

---

## Iteración 5 — Sistema de capas (orden de superposición) para reglas de selección

### Objetivo
Permitir asignar una **capa** (`layer`) a cada regla de selección para controlar explícitamente qué regla queda arriba (se dibuja última) cuando dos o más reglas se superponen en el teselado.

### Qué se agregó
1. **Propiedad `layer` y orden determinístico en `RuleEngine`**:
   - Cada regla almacena `layer` (`1..99`, mayor número = más arriba) y un desempate interno `zOrder` para reglas que compartan el mismo número de capa.
   - Nuevas funciones `RuleEngine.sortForRendering()` (menor a mayor capa para el pintado en Canvas) y `RuleEngine.sortForUI()` (mayor a menor capa para la lista visual).
2. **Renderizado estricto por capa en `CanvasRenderer`**:
   - Reordenamiento del pipeline de dibujo para pintar cada regla de forma completa (**relleno → contorno → texto**) en orden ascendente de capa (`layer` menor a mayor), por encima de las teselas y las grillas base, preservando el contorno del nivel de la regla cuando su grilla está activa.
   - De este modo, una regla de capa superior prevalece de forma completa (tanto su color como su texto) sobre cualquier regla de capa inferior que se superponga.
3. **Controles de capas en la interfaz**:
   - Campo numérico **Capa** (`1..99`) en el formulario de creación/edición, con sugerencia automática de la siguiente capa libre al añadir nuevas reglas.
   - Lista de reglas ordenada visualmente con el criterio estándar de capas (**arriba en la lista = se dibuja última / encima**), con badge de capa (`C1`, `C2`...) y botones rápidos **`▲` / `▼`** para subir o bajar la capa de cualquier regla con un clic.
   - Ejemplo rápido actualizado para demostrar la superposición en vivo: **`T₃` (Capa 1, `"CAOS"`) + `H₁` dentro de `T₃` (Capa 2, `"ORDEN"`)**.

---

## Iteración 4 — Reglas de selección jerárquica, color superpuesto y texto autoajustable

### Objetivo
Permitir definir reglas de selección jerárquica sobre metateselas (por ejemplo, seleccionar todos los `H₁` que estén dentro de un `T₃`), aplicarles un color personalizado por encima y escribir un texto en **MAYÚSCULA IMPRENTA** del color elegido que adapte automáticamente su tamaño para entrar centrado en un solo renglón dentro de cada metatesela.

### Qué se agregó
1. **Cadena de ancestros y geometría de texto en `HatEngine` y `Geometry`**:
   - Registro de `ancestorKinds` en cada instancia de metatesela (`niveles 0..4`) para evaluar pertenencia a cualquier ancestro superior en $O(1)$.
   - Precomputación en `Geometry.computeConvexTextGeometry()` del centroide de área `(cx, cy)` y de las restricciones de semiplano `( |nx|, |ny|, dist )` de cada arista de las metateselas convexas `H, T, P, F`.
2. **Motor de Reglas de Selección (`RuleEngine`)**:
   - Evaluación de reglas con objetivo (`targetKind`: `H | T | P | F | ANY`, `targetLevel`: `0..4`) y condición opcional de ancestro contenedor (`parentLevel > targetLevel`, `parentKind`: `H | T | P | F | ANY`).
   - Cálculo del tamaño máximo de fuente en unidades de mundo (`computeMaxWorldFontSize`) mediante restricciones exactas de semiplano, garantizando que el texto en un solo renglón quede centrado y estrictamente contenido dentro de `H, T, P, F` en cualquier orientación (verificado en 384 casos de prueba).
   - Cálculo del nivel mínimo de generación requerido por cada regla (`getMinGenerationForRule`).
3. **Renderizado en `CanvasRenderer`**:
   - Dibujado de capas de color superpuestas por regla (`fillColor` + `fillOpacity` configurable entre `0%` y `100%`) por encima de las teselas base y por debajo de las grillas de metateselas.
   - Dibujado de textos en **MAYÚSCULA IMPRENTA** (`textColor` libre) en coordenadas de pantalla con contorno oscuro sutil para legibilidad, centrados ópticamente y en un único renglón autoajustado al polígono.
4. **Interfaz de gestión de reglas en el panel derecho**:
   - Organización del panel derecho en dos pestañas: **Reglas** y **Referencias**.
   - Constructor completo para crear, editar, activar/desactivar y eliminar reglas, con filtrado automático de niveles contenedores válidos (`> targetLevel`), conversión automática a mayúsculas en vivo, contador de coincidencias, acceso rápido `Ir a Niv. X` cuando la generación actual es insuficiente y botón de prueba rápida `Probar ejemplo: H₁ dentro de T₃`.

---

## Iteración 3 — Grillas jerárquicas superpuestas de metateselas (Niveles 1 a 4)

### Objetivo
Agregar capas superpuestas activables/desactivables con las líneas rectas de las grillas que forman las metateselas de niveles superiores (`T₁..F₁`, `T₂..F₂`, `T₃..F₃`, `T₄..F₄`), diferenciadas por color y con un aumento progresivo de grosor del **+15% por nivel**.

### Qué se agregó
1. **Extracción jerárquica completa en `HatEngine`**:
   - Etiquetado de cada nodo `MetaTile` con su nivel jerárquico (`metaLevel: 0..5`) y familia (`metaKind: 'H'|'T'|'P'|'F'`).
   - Registro en `getLevelData()` de todas las instancias de metateselas organizadas por nivel (`metasByLevel[0..4]`), con sus vértices transformados, *bounding boxes* y rangos de visibilidad (`minTileIndex`, `maxTileIndex`) sincronizados con el crecimiento incremental de teselas.
   - Ampliación de `MAX_LEVEL` a **Nivel 5 (`54.289` teselas)** y ajuste de `camera.minScale` (`0.25`) para poder visualizar la grilla completa de 10 metateselas de Nivel 4 (`3×H₄, 1×T₄, 3×P₄, 3×F₄`).
2. **Renderizado de grillas superpuestas con progresión +15% en `CanvasRenderer`**:
   - Colores por nivel de grilla:
     - **Nivel 1 (`T₁, H₁, P₁, F₁`)**: **Magenta** (`#ff2ec4`) — grosor `1.15×`.
     - **Nivel 2 (`T₂, H₂, P₂, F₂`)**: **Cian** (`#00e5ff`) — grosor `1.32×` (`1.15²`).
     - **Nivel 3 (`T₃, H₃, P₃, F₃`)**: **Verde** (`#22e55c`) — grosor `1.52×` (`1.15³`).
     - **Nivel 4 (`T₄, H₄, P₄, F₄`)**: **Amarillo** (`#ffe600`) — grosor `1.75×` (`1.15⁴`).
   - Dibujado en orden ascendente de nivel (`0 → 1 → 2 → 3 → 4`) con halo oscuro sutil detrás de cada línea para garantizar legibilidad sobre cualquier color de tesela.
3. **Controles interactivos de grillas en el panel izquierdo**:
   - Checkboxes independientes para activar/desactivar cada nivel (`Nivel 0` a `Nivel 4`), mostrando muestra de color, grosor relativo y contador en vivo de metateselas completas visibles en ese nivel.
   - Botones rápidos **Todas** y **Ninguna** para alternar todas las grillas de una sola vez.
   - Vista inicial en **Nivel 2 completo (`169` teselas)** para apreciar de inmediato las grillas superpuestas de Nivel 0, Nivel 1 (magenta) y Nivel 2 (cian).

---

## Iteración 2 — Referencias visuales y colores de metateselas base (`H₀`, `T₀`, `F₀`, `P₀`)

### Objetivo
Incorporar un esquema de color diferenciado para cada tipo de metatesela base (`H₀`, `T₀`, `F₀`, `P₀`), distinguir la antitesela (tesela reflejada) dentro de `H₀`, y ofrecer referencias visuales interactivas tanto en un panel de leyenda como directamente sobre el teselado.

### Qué se agregó
1. **Paleta de colores por metatesela base (`PALETTE`)**:
   - **`T₀`** (1 tesela): blanco (`#ffffff`).
   - **`H₀`** (4 teselas): antitesela reflejada en azul (`#2563eb`) y las otras 3 teselas en gris (`#9ca3af`).
   - **`F₀`** (2 teselas): marrón (`#8b5a2b`).
   - **`P₀`** (2 teselas): dorado (`#e0a922`).
   - Selector de modo de visualización para alternar entre **Colores H₀ T₀ F₀ P₀** y **Blanco clásico** (Iteración 1).
2. **Panel de Referencias interactivo (`H₀`, `T₀`, `F₀`, `P₀`)**:
   - Tarjetas de referencia con **miniaturas geométricas reales** renderizadas en Canvas HiDPI directamente desde las metateselas base del motor (`getBaseMetaPreviews`), mostrando tanto las teselas coloreadas como el polígono del contorno base.
   - Muestras de color (*swatches*), descripción de la composición y **contador en vivo** de teselas visibles por cada familia.
   - Interactividad por *hover* y clic (y tecla `Esc` para limpiar) que resalta únicamente la familia seleccionada y atenúa el resto del teselado.
3. **Referencias sobre el lienzo (contornos y etiquetas de nivel 0)**:
   - Extensión de `HatEngine.getLevelData()` para aplanar y registrar las instancias geométricas de las metateselas base (`H₀`, `T₀`, `F₀`, `P₀`) junto con su rango de visibilidad (`minTileIndex`, `maxTileIndex`).
   - Toggles independientes en el panel izquierdo para mostrar/ocultar:
     - **Contornos de metateselas (`H₀ T₀ F₀ P₀`)** con doble trazo (halo oscuro + color de referencia) para garantizar contraste incluso sobre teselas blancas (`T₀`).
     - **Etiquetas `H₀`, `T₀`, `F₀`, `P₀`** centradas en cada metatesela completa visible (se ocultan automáticamente en zooms muy lejanos para mantener la vista limpia).
4. **Ajustes de vista inicial y cámara**:
   - Vista inicial en Nivel 1 completo (`25` teselas: `3×H₀`, `1×T₀`, `3×F₀`, `3×P₀`) para apreciar los 4 tipos de metateselas desde el primer momento.
   - Encuadre automático (`fitBounds`) actualizado para centrar el parche en el espacio libre entre ambos paneles en pantallas anchas.

---

## Iteración 1 — Base interactiva y crecimiento incremental

### Objetivo
Crear la primera versión funcional en un único archivo HTML con interfaz oscura y limpia, visualización exacta del teselado aperiódico de *The Hat* en **color blanco con bordes negros**, y controles para ir aumentando la cantidad de teselas.

### Qué se agregó
1. **Aplicación autocontenida ([index.html](index.html))**:
   - Interfaz oscura minimalista (`#0b0d12`) con panel lateral translúcido y barra inferior de ayuda/zoom.
   - Canvas HTML5 2D a pantalla completa con soporte para pantallas de alta densidad (`devicePixelRatio`).
2. **Motor geométrico y de sustitución H-T-P-F**:
   - Implementación en JavaScript puro de las transformaciones afines 2D y del contorno de 13 vértices de *The Hat* (`HAT_OUTLINE`), siguiendo el sistema de metateselas `H, T, P, F` de Smith et al. (2023) y la referencia `isohedral/hatviz` de Craig S. Kaplan.
   - Generación con caché por nivel de sustitución:
     - Nivel 0: 4 teselas
     - Nivel 1: 25 teselas
     - Nivel 2: 169 teselas
     - Nivel 3: 1.156 teselas
     - Nivel 4: 7.921 teselas
   - Ordenamiento radial desde el centro del parche para que el teselado crezca de forma continua hacia afuera al aumentar la cantidad de teselas.
3. **Controles de cantidad de teselas**:
   - Deslizador (*slider*) de cantidad exacta de teselas.
   - Botones de incremento/decremento rápido (`-10`, `-1`, `+1`, `+10`) con expansión automática al siguiente nivel de sustitución cuando se supera el límite del nivel actual.
   - Botones dedicados para expandir o reducir una generación completa de sustitución (`Reducir nivel` / `Expandir nivel`).
4. **Renderizado y navegación**:
   - Teselas con relleno blanco (`#ffffff`) y bordes negros (`#000000`) con grosor de trazo adaptativo al nivel de zoom y *frustum culling* por *bounding box*.
   - Navegación con *pan* (arrastrar), *zoom* centrado en cursor (rueda o botones), botón **Encuadrar** (tecla `F`) y opción de **Auto-encuadrar al crecer**.
5. **Verificación matemática**:
   - Validación independiente en Python de los niveles 0 a 4 verificando conteo exacto de teselas ($4, 25, 169, 1156, 7921$), cantidad de teselas reflejadas ($1, 3, 22, 147, 1009$), áreas idénticas por tesela ($2\sqrt{3}$ con error máximo $< 2 \times 10^{-12}$ en nivel 4) y ausencia de superposiciones.
6. **Documentación y repositorio**:
   - Creación de [README.md](README.md), [CHANGELOG.md](CHANGELOG.md) y [.gitignore](.gitignore).
   - Inicialización del repositorio Git y publicación en GitHub.
