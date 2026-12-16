# Mapa del Juego — Streaming Infinito *The Hat* (`mapa_del_juego/`)

Motor runtime ligero y optimizado para explorar e inspeccionar el mapa infinito del juego **Order & Chaos**, separado del editor teórico en [`../teoria_simon_tatham/`](../teoria_simon_tatham/).

---

## Decisiones matemáticas y arquitectura

1. **Algoritmo 2 infinito con cadena fija:** arranca y asciende dinámicamente a lo largo de $T_0 \subset H_1 \subset T_2 \subset H_3 \subset T_4 \subset \dots \subset T_{12}$ (`htpf-infinite.js`), garantizando 100% de coincidencia con `algo2-engine.js` sin almacenar todo el mapa en memoria.
2. **Solo Gusano Global 3× (`T → H → T`) Variante A (`0°`):** detecta exactamente qué sombreros están en el corredor de simetría ternaria de 120° comparando localmente contra la ventana rotada $R_{240}$ en una región acotada.
3. **Zoom Out acotado a $T_4$ y Zoom In 1/16 de Kite:**
   - **Zoom Out máximo:** calculado desde el cuadrado eje-alineado inscrito más grande dentro de la metatesela $T_4$ ($\approx 130.58 \times 130.58$ unidades). El ancho y alto visible máximo se fija al `96%` del lado para que nunca puedas ver los bordes del cuadrado al alejar la cámara.
   - **Zoom In máximo (`12,000 px/u`):** subdivisión bilineal `4×4` (`1/16`) por cada cometa para trabajar a escala de aldeas, edificios y personajes.
4. **Render WebGL2 con Origen Flotante:** resta la posición de la cámara en `Float64` antes de cargar VBOs `Float32`, evitando vibración visual aunque viajes decenas de miles de unidades axiales y hagas zoom máximo.
5. **Flujo con `teoria_simon_tatham` y futuro Godot:**
   - Edita y prueba reglas en `teoria_simon_tatham/mapa_juego.html` → exporta JSON v3.
   - Impórtalo en `mapa_del_juego/index.html` → pestaña **Reglas JSON v3** (o sustituye [`rules/default-map-rules.json`](rules/default-map-rules.json)).
   - Usa **Exportar paquete Godot / JSON** para trasladar especificaciones geométricas, reglas activas y checkpoints cuando inicies el proyecto Godot.

---

## Pruebas automatizadas

```bash
node mapa_del_juego/tests/test-game-map.js
```
