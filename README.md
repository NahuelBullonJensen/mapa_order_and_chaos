# The Hat — Visualizador Interactivo de Teselado Aperiódico

Aplicación web interactiva basada en [index.html](index.html) desarrollada con **WebGL2** (+ capa 2D superpuesta para textos), **Web Worker con TypedArrays**, motor **WebAssembly (C++ vía Zig)** en cliente y un backend opcional en **Go** para *streaming* espacial de **Vector Tiles** binarios, diseñada para explorar el teselado aperiódico de la monotesela **The Hat** (*"An aperiodic monotile"*, Smith, Myers, Kaplan y Goodman-Strauss, 2023).

El proyecto se construye de manera incremental a lo largo de iteraciones y 4 escalones de arquitectura documentados en este documento y en [CHANGELOG.md](CHANGELOG.md).

---

## Cómo usarlo

La aplicación funciona tanto con un servidor Go para mapas masivos (**hasta Nivel 8 · 17.480.761 teselas**) como en modo 100% local en el navegador (**hasta Nivel 7 · 2.550.409 teselas**).

### Opción 1 (Recomendada): Con servidor Go de Vector Tiles (Niveles 0–8, 17,48M+ teselas)

Requiere **Go 1.22+** (usa únicamente la librería estándar, sin descargas ni dependencias externas):

```bash
cd server
go run .
```

También podés especificar dirección o compilar el binario:

```bash
go run ./server -addr :8080 -root .
# o compilar:
cd server && go build -o hat-server . && ./hat-server -addr :8080
```

Luego abrí `http://localhost:8080/` en el navegador. El panel izquierdo habilitará el selector **Fuente de datos** (`Local (WASM)` / `Servidor Go`):
- Podés alternar manualmente entre cálculo local (**WebGL2 + WASM**) y *streaming* por bloques (**WebGL2 + Go Tiles**) en cualquier nivel, o entrar directo en streaming con `http://localhost:8080/?mode=server`.
- Si expandís desde el **Nivel 7** al **Nivel 8**, la aplicación cambia automáticamente al modo **Servidor Go**.

#### Endpoints HTTP del servidor Go

| Endpoint | Método | Descripción |
| :--- | :--- | :--- |
| `/api/info` | `GET` | Metadatos de niveles `0..8` (conteos exactos, *bounds*, grilla quadtree). |
| `/api/rules` | `POST` | Registra y evalúa el conjunto de reglas activo mediante plantillas canónicas de Nivel 4. |
| `/api/tile` | `GET` | Devuelve el *vector tile* binario compacto (`HVT1`) para `level`, `z`, `x`, `y`, `rulesHash` y `ratio`. |

### Opción 2: Servidor estático o HTML directo (Solo cliente, Niveles 0–7)

Para ejecutar en modo local con el motor **WebAssembly (`wasm/hat_engine.wasm`)** sin backend Go:

```bash
python -m http.server 8080
```

Luego abrí `http://localhost:8080/index.html` (`Motor: WebGL2 + WASM`). Si abrís `index.html` directamente por `file:///`, usa automáticamente el respaldo en JavaScript dentro del Web Worker (`WebGL2 + Worker (JS)`).

### Recompilar el módulo WebAssembly o ejecutar pruebas Go (opcional)

- **WASM** (`wasm/hat_engine.wasm`, 39.598 bytes ya incluido): recompilable con **Zig 0.13+** mediante `./wasm/build.ps1` (Windows) o `./wasm/build.sh` (Linux/macOS).
- **Tests Go**: ejecutar `go test -v ./...` dentro de `server/`.

### Controles básicos

1. Usar los controles del panel lateral para aumentar o disminuir la cantidad de teselas o expandir generaciones completas de sustitución.
2. Explorar libremente el plano:
   - **Arrastrar con el mouse / puntero**: desplazar la cámara (*pan*).
   - **Rueda del mouse**: hacer *zoom* centrado en la posición del cursor.
   - **Atajos de teclado**:
     - `+` / `=` / `→`: agregar 1 tesela.
     - `-` / `←`: quitar 1 tesela.
     - `F`: encuadrar el teselado visible en pantalla.
     - `Esc`: limpiar la metatesela resaltada en el panel de referencias.

---

## Esquema de colores y metateselas base ($H_0, T_0, F_0, P_0$)

El teselado se descompone en cuatro clústeres o metateselas de nivel base:

| Metatesela | Composición | Color asignado |
| :--- | :--- | :--- |
| **`T₀`** | 1 tesela (triángulo base) | Blanco (`#ffffff`) |
| **`H₀`** | 4 teselas (1 antitesela reflejada + 3 teselas sin reflejar) | Antitesela azul (`#2563eb`) y 3 grises (`#9ca3af`) |
| **`F₀`** | 2 teselas (pentágono base) | Marrón (`#8b5a2b`) |
| **`P₀`** | 2 teselas (paralelogramo base) | Dorado (`#e0a922`) |

Desde el panel izquierdo se puede alternar entre el modo **Colores H₀ T₀ F₀ P₀** y el modo **Blanco clásico** (Iteración 1), activar o desactivar las **etiquetas** de las metateselas base y controlar individualmente las **grillas superpuestas** de cada nivel de metateselas. Desde el panel derecho de **Referencias** se muestran miniaturas geométricas reales de cada metatesela base con su conteo de teselas en vivo y resaltado interactivo por *hover* o clic.

---

## Grillas superpuestas de metateselas (Niveles 0 a 4)

Cada nivel jerárquico de metateselas puede activarse o desactivarse de manera independiente desde el panel izquierdo (con atajos **Todas** / **Ninguna**). El grosor de línea crece **+15% por nivel** (`factor = 1.15^nivel`) y se dibuja en orden ascendente para mantener la jerarquía visual clara:

| Grilla | Metateselas | Color | Grosor relativo |
| :--- | :--- | :--- | :--- |
| **Nivel 0** | `H₀, T₀, P₀, F₀` | Por tipo base | `1.00×` |
| **Nivel 1** | `H₁, T₁, P₁, F₁` | Magenta (`#ff2ec4`) | `1.15×` |
| **Nivel 2** | `H₂, T₂, P₂, F₂` | Cian (`#00e5ff`) | `1.32×` (`1.15²`) |
| **Nivel 3** | `H₃, T₃, P₃, F₃` | Verde (`#22e55c`) | `1.52×` (`1.15³`) |
| **Nivel 4** | `H₄, T₄, P₄, F₄` | Amarillo (`#ffe600`) | `1.75×` (`1.15⁴`) |

Para poder explorar las grillas completas y el teselado a gran escala, la aplicación soporta generaciones hasta **Nivel 7 (`2.550.409` teselas)** de forma local en **WebAssembly** y hasta **Nivel 8 (`17.480.761` teselas)** mediante *streaming* de *vector tiles* desde el servidor en **Go**.

---

## Reglas de selección jerárquica, color superior y texto autoajustable

Desde la pestaña **Reglas** del panel derecho se pueden crear, editar, activar/desactivar y eliminar múltiples reglas de selección simultáneas:

- **Condición jerárquica**: elegir cualquier metatesela objetivo (`H, T, P, F` o `Cualquiera` en niveles `0` a `4`) y opcionalmente restringirla a las que estén **dentro de** un ancestro de nivel superior (por ejemplo: todos los **`H₁` dentro de `T₃`**).
- **Color superpuesto**: selector de color libre + control de opacidad (`0%` a `100%`) dibujado sobre las metateselas coincidentes.
- **Texto centrado en MAYÚSCULA IMPRENTA**: campo de texto convertido automáticamente a mayúscula imprenta y selector de color propio. Su tamaño se calcula geométricamente contra las aristas del polígono convexo (`H, T, P, F`) desde su centroide de área para ocupar **un solo renglón centrado** sin salirse nunca de los bordes de la metatesela.
- **Capas de superposición (`Capa 1..99`) y conteo preciso por capa**: cada regla tiene un número de capa asignable desde el formulario o ajustable al instante con los botones **`▲` / `▼`** de la lista. **Mayor número de capa = arriba (se dibuja última)**, pintando cada regla completa (color + contorno + texto) en orden estricto de capa ascendente. El conteo de cada regla evalúa la jerarquía tesela por tesela: si una metatesela queda cubierta por una regla activa de capa superior (sea del mismo nivel, un ancestro contenedor o descendientes que la cubren al 100%), **deja de contar en la regla inferior** y solo cuenta en la capa superior (con detalle de cubiertas/brutas en el tooltip del contador).
- **Persistencia automática y respaldo JSON**: todas las reglas (incluidas sus capas, colores, opacidad, textos y estado activo/inactivo) se guardan automáticamente en `localStorage` (`the_hat_selection_rules_v1`) y se restauran al recargar la página. Además se incluyen botones rápidos para **Exportar** e **Importar** archivos `.json` y **Limpiar** todas las reglas.
- **Ayuda inteligente de nivel**: cada regla muestra en vivo cuántas metateselas selecciona y, si la generación actual aún es menor a la necesaria para ver coincidencias, ofrece un acceso rápido (`Niv. X`) para expandir directamente a ese nivel.

---

## Arquitectura interna (`index.html`)

Aunque toda la aplicación reside en un único archivo HTML sin dependencias externas, el código JavaScript está organizado en cinco módulos lógicos preparados para escalar en futuras iteraciones:

1. **`Geometry`**:
   - Primitivas vectoriales 2D, coordenadas hexagonales (`hexPt`) y álgebra de matrices afines $2 \times 3$ (`mul`, `inv`, `trot`, `ttrans`, `rotAbout`, `matchTwo`, `intersect`).
   - Definición del contorno canónico de 13 vértices de *The Hat* (`HAT_OUTLINE`).
2. **`HatWorker` + Motor WebAssembly ([`wasm/hat_engine.cpp`](wasm/hat_engine.cpp))**:
   - Implementación del sistema jerárquico de sustitución de cuatro metateselas **H, T, P, F** ejecutado en **WebAssembly** dentro de un **Blob Web Worker** en segundo plano (con respaldo JS automático):
     - **Nivel 0**: 4 teselas (clúster base `H₀`)
     - **Nivel 1**: 25 teselas (`10` metateselas de Niv. 0, `1` de Niv. 1)
     - **Nivel 2**: 169 teselas (`64` de Niv. 0, `10` de Niv. 1, `1` de Niv. 2)
     - **Nivel 3**: 1.156 teselas (`442` de Niv. 0, `64` de Niv. 1, `10` de Niv. 2, `1` de Niv. 3)
     - **Nivel 4**: 7.921 teselas (`3.025` de Niv. 0, `442` de Niv. 1, `64` de Niv. 2, `10` de Niv. 3, `1` de Niv. 4)
     - **Nivel 5**: 54.289 teselas (`20.737` de Niv. 0, `3.025` de Niv. 1, `442` de Niv. 2, `64` de Niv. 3, `10` de Niv. 4)
     - **Nivel 6**: 372.100 teselas (`142.129` de Niv. 0, `20.737` de Niv. 1, `3.025` de Niv. 2, `442` de Niv. 3, `64` de Niv. 4)
     - **Nivel 7**: 2.550.409 teselas (`974.170` de Niv. 0, `142.129` de Niv. 1, `20.737` de Niv. 2, `3.025` de Niv. 3, `442` de Niv. 4)
     - **Nivel 8 (Servidor Go)**: 17.480.761 teselas (`6.677.056` de Niv. 0, `974.170` de Niv. 1, `142.129` de Niv. 2, `20.737` de Niv. 3, `3.025` de Niv. 4)
   - En cliente: memoria lineal contigua WASM con *introsort* iterativo y transferencia *zero-copy*. En servidor Go ([`server/`](server/)): poda espacial jerárquica por círculos sobre el DAG de metateselas y evaluación en tiempo constante por plantillas Nivel 4.
3. **`VectorTileClient` (Streaming + LRU)**:
   - Solicitudes concurrentes sobre grilla quadtree `z/x/y`, decodificación binaria *zero-copy* de paquetes `HVT1`, fallback multiresolución padre-hijo sin parpadeo y caché LRU de 128 tiles con liberación explícita de VRAM en GPU.
4. **`ViewportCamera`**:
   - Conversión bidireccional entre coordenadas de mundo y pantalla (con eje $Y$ matemático hacia arriba).
   - *Pan*, *zoom* centrado en el puntero y cálculo de encuadre automático (`fitBounds`) respetando el margen del panel lateral.
5. **`WebGLRenderer` + `#textOverlay` (con respaldo `CanvasRenderer`)**:
   - Renderizado en GPU mediante **WebGL2** con soporte HiDPI (`devicePixelRatio`), incluyendo modo local instanciado y modo streaming recortado por tile (`gl.scissor`) con shader LOD *proxy* multinivel (`proxyPolyProg`) + deduplicación de textos en `<canvas id="textOverlay">`.
6. **Controlador de Estado e Interfaz**:
   - Panel flotante oscuro y minimalista con slider, expansión incremental, selector **Fuente de datos** (`Local WASM` / `Servidor Go`), controles de zoom, encuadre y auto-encuadre al crecer.

---

## Registro de iteraciones

El detalle paso a paso de cada iteración se mantiene en [CHANGELOG.md](CHANGELOG.md).

- **Iteración 1**: Base interactiva en un solo HTML con interfaz oscura, motor de sustitución H-T-P-F exacto (hasta 7.921 teselas), crecimiento incremental desde el centro, teselas blancas con bordes negros, pan y zoom.
- **Iteración 2**: Paleta de colores por metatesela base (`T₀` blanco, `H₀` antitesela azul + 3 grises, `F₀` marrón, `P₀` dorado), panel interactivo de referencias con miniaturas geométricas reales y conteos en vivo, resaltado por familia, y contornos/etiquetas de metateselas `H₀, T₀, F₀, P₀` sobre el teselado.
- **Iteración 3**: Grillas superpuestas activables/desactivables por nivel de metatesela (`T₁..F₁` magenta, `T₂..F₂` cian, `T₃..F₃` verde, `T₄..F₄` amarillo) con progresión de grosor +15% por nivel (`1.15^n`) y soporte hasta Generación 5 (`54.289` teselas).
- **Iteración 4**: Sistema de reglas de selección jerárquica (por ej. `H₁` dentro de `T₃`), capas de color personalizadas con opacidad regulable, texto en mayúscula imprenta con color propio y autoajuste geométrico exacto en un solo renglón centrado dentro de cada metatesela, y panel derecho con pestañas **Reglas / Referencias**.
- **Iteración 5**: Sistema de capas (`1..99`) para las reglas de selección con orden estricto de pintado por capa (color + contorno + texto de menor a mayor capa), botones rápidos `▲` / `▼`, indicador visual de capa (`C1`, `C2`...) y ordenamiento de la lista de arriba hacia abajo (arriba = se dibuja última).
- **Iteración 6**: Persistencia automática de reglas en `localStorage` con validación/sanitización defensiva al recargar la página, auto-ajuste de generación inicial para mostrar las reglas restauradas, indicador de estado de guardado y respaldo portable mediante **Exportar / Importar JSON** y **Limpiar**.
- **Iteración 7**: Conteo y renderizado efectivos con prioridad de capas (`RuleEngine.evaluateAll`): resolución exacta tesela por tesela para descontar automáticamente de las reglas inferiores cualquier metatesela cubierta por una regla activa de capa superior, evitando conteos duplicados y textos/colores superpuestos.
- **Escalón 1**: Migración del renderizado geométrico a **WebGL2** instanciado (`WebGLRenderer`) + `<canvas id="textOverlay">` exclusivo para textos, triangulación exacta de *The Hat*, buffers prefijo $O(1)/O(\log M)$, memoización de `RuleEngine.evaluateAll` y desacople total de `syncUI()` durante el zoom.
- **Escalón 2**: Generación de teselado y evaluación de reglas en **Blob Web Worker** usando **TypedArrays planos** sin objetos por tesela, transferencia *zero-copy* (`Transferable`), liberación de copias CPU tras subir a VRAM y soporte fluido hasta **Nivel 6 (`372.100` teselas)**.
- **Escalón 3**: Motor geométrico, triangulación y evaluador de reglas portados a **C++ compilado a WebAssembly** ([`wasm/hat_engine.cpp`](wasm/hat_engine.cpp) → `wasm/hat_engine.wasm`) dentro del Web Worker, evicción LRU en VRAM/RAM y soporte hasta **Nivel 7 (`2.550.409` teselas)**.
- **Escalón 4**: Backend en **Go** ([`server/`](server/)) con índice espacial jerárquico sobre el DAG y streaming HTTP de *vector tiles* binarios (`HVT1`) por cámara + caché LRU en cliente **WebGL2**, escalando hasta **Nivel 8 (`17.480.761` teselas)** sin cargar el mapa completo en RAM.

---

## Créditos y referencias

- **Artículo matemático**: David Smith, Joseph Samuel Myers, Craig S. Kaplan y Chaim Goodman-Strauss (2023), *"An aperiodic monotile"*.
- **Referencia geométrica y reglas de sustitución**: Adaptado de [`isohedral/hatviz`](https://github.com/isohedral/hatviz) de Craig S. Kaplan (Licencia BSD 3-Clause).
