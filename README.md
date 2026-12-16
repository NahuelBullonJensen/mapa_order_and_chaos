# Mapa Order & Chaos — Exploración de Teselados Aperiódicos (*The Hat*)

Repositorio multiproyecto dedicado a la visualización interactiva de alto rendimiento y al estudio algorítmico del teselado aperiódico de la monotesela **The Hat** (*"An aperiodic monotile"*, Smith, Myers, Kaplan y Goodman-Strauss, 2023).

---

## Proyectos del repositorio

### 1. [`visualizador_the_hat/`](visualizador_the_hat/)
Visualizador interactivo de gran escala del teselado **The Hat** (sistema de sustitución de metateselas $H, T, P, F$), equipado con:
- **Renderizado en GPU con WebGL2** + overlay 2D para textos autoajustables.
- **Cálculo asíncrono en Web Worker** con `TypedArrays` planos y motor en **C++ compilado a WebAssembly** (`wasm/hat_engine.wasm`) hasta **Nivel 7 (`2.550.409` teselas)**.
- **Backend en Go** (`server/`) con *streaming* espacial de *vector tiles* binarios (`HVT1`) y caché LRU en navegador hasta **Nivel 8 (`17.480.761` teselas)**.
- Grillas jerárquicas (`0..4`), reglas de selección con capas (`C1..C99`), resaltado de metateselas base ($H_0, T_0, F_0, P_0$), persistencia en `localStorage` y exportar/importar JSON.

Ver documentación completa en [`visualizador_the_hat/README.md`](visualizador_the_hat/README.md) y el historial en [`visualizador_the_hat/CHANGELOG.md`](visualizador_the_hat/CHANGELOG.md).

---

### 2. [`teoria_simon_tatham/`](teoria_simon_tatham/)
Aplicación web interactiva en español dedicada a explicar, visualizar y experimentar paso a paso con los algoritmos de **Simon Tatham** para generar aleatoriamente teselados aperiódicos (*"Two algorithms for randomly generating aperiodic tilings"*), enfocada específicamente en **The Hat**:
- Coordenadas combinatorias jerárquicas (evitando errores de coma flotante).
- Algoritmo 1 (expansión/deflación recursiva) y Algoritmo 2 (*"making it up as you go along"* / navegación por vecinos en $O(\log n)$ con tablas de transición).

Ver detalles en [`teoria_simon_tatham/README.md`](teoria_simon_tatham/README.md).

---

### 3. [`mapa_del_juego/`](mapa_del_juego/)
Runtime de streaming infinito para el mapa del juego **Order & Chaos**:
- Algoritmo 2 infinito con cadena fija $T_0 \subset H_1 \subset T_2 \subset \dots \subset T_{12}$ y únicamente **Gusano Global 3× (`T → H → T`, Variante A `0°`)**.
- Zoom Out acotado al cuadrado inscrito de $T_4$ y Zoom In profundo hasta escala **`1/16` de Kite** (`12,000 px/u` con origen flotante WebGL2).
- Navegación por coordenadas axiales `(q, r)`, tabla persistente de checkpoints y carga directa de reglas JSON v3 exportadas desde `teoria_simon_tatham/mapa_juego.html`.

Ver detalles en [`mapa_del_juego/README.md`](mapa_del_juego/README.md).

---

### 4. [`godot_mapa/`](godot_mapa/)
Motor del mapa en **Godot 4.8** con arquitectura modular por capas (`src/core/`, `src/domain/`, `src/views/`, `src/styles/`):
- Port exacto en `Float64` de **Algoritmo 2 (`T₀⊂…⊂T₁₂`)**, **Gusano Global 3× Variante A = Mar/Agua** y evaluador JSON v3 (`default-map-rules.json`).
- **Transición por zoom en `98 px/u`:** Vista Táctica (`tactical_clean` en `< 98`) hacia Vista Paisaje Procedural (`landscape_2d_simple` en `>= 98` con praderas por defecto, bosques `MultiMesh`, montañas, ríos deterministas y 4 niveles de murallas incluida la **Capital Imperial** en `(0, 0)`).
- Adaptadores de estilo intercambiables y espacios listos para futuros packs `2D realista` y `3D` (`zoom >= 450`).

Ver detalles en [`godot_mapa/README.md`](godot_mapa/README.md).

---

## Estructura de ramas

- `main`: rama base estable del repositorio.
- `dev`: rama de integración general.
- `visualizador-the-hat`: rama de desarrollo continuo del visualizador en [`visualizador_the_hat/`](visualizador_the_hat/).
- `teoria-simon-tatham`: rama de desarrollo de la guía interactiva en [`teoria_simon_tatham/`](teoria_simon_tatham/).
- `mapa-del-juego`: rama de desarrollo del mapa runtime por streaming en [`mapa_del_juego/`](mapa_del_juego/).
