# Especificación del Módulo Común (ASD-STE100 Español Controlado)

Este documento especifica la geometría compartida, la paleta de colores, el generador pseudoaleatorio y el renderizador 2D para el teselado *The Hat*. Todos los algoritmos de este proyecto usan este módulo común.

## 1. Glosario Técnico Aprobado

Cada término técnico en este documento tiene un único significado fijo.

| Categoría | Término | Significado Fijo |
| :--- | :--- | :--- |
| Sustantivo Técnico | `EisensteinPair` | Par entero `[a, b]` que representa `a + b * omega` |
| Sustantivo Técnico | `GridTransform` | Isometría entera exacta `{ rot, refl, tx, ty }` en `D6 x Z^2` |
| Sustantivo Técnico | `Kite` | Cuadrilátero cometa básico de la grilla `[3.4.6.4]` |
| Sustantivo Técnico | `HatTile` | Monotesela aperiódica formada por ocho celdas `Kite` conectadas |
| Sustantivo Técnico | `Metatile` | Clúster jerárquico de tipo `H`, `T`, `P` o `F` |
| Sustantivo Técnico | `PRNG` | Generador pseudoaleatorio determinista inicializado con una semilla |
| Sustantivo Técnico | `Viewport` | Ventana rectangular de cámara sobre el lienzo 2D |
| Verbo Técnico | `Aplicar` | Calcular el punto resultante de una `GridTransform` |
| Verbo Técnico | `Componer` | Combinar dos valores `GridTransform` en una transformación |
| Verbo Técnico | `Invertir` | Calcular la `GridTransform` inversa |
| Verbo Técnico | `Dibujar` | Trazar formas geométricas y grillas sobre un lienzo |
| Verbo Técnico | `Proyectar` | Convertir un `EisensteinPair` a coordenadas cartesianas `(x, y)` |

## 2. Arquitectura y Restricciones

El módulo común funciona en navegadores web sin servidor HTTP (`file:///`) y en Node.js. Evita sintaxis de módulos ES, llamadas `fetch` de red, *shaders* WebGL y binarios WebAssembly.

Todos los archivos registran sus funciones públicas en el espacio global `window.TathamHat`. Cuando Node.js carga un archivo, el archivo también exporta sus funciones mediante `module.exports`.

## 3. Generador Pseudoaleatorio (`prng.js`)

El archivo `prng.js` provee números aleatorios reproducibles mediante el algoritmo Mulberry32.

* `TathamHat.prng.create(seed)`: Crea un objeto `PRNG` desde una semilla entera o de texto.
* `nextFloat()`: Devuelve un número flotante en el rango `[0, 1)`.
* `nextInt(max)`: Devuelve un entero desde `0` hasta `max - 1`.
* `pickWeighted(items, weightFn)`: Elige un elemento según los pesos devueltos por `weightFn`.
* `hashString(text)`: Convierte una cadena de texto en un entero sin signo de 32 bits.

## 4. Paleta de Colores Compartida (`palette.js`)

El archivo `palette.js` define un sistema único de colores para todos los capítulos y algoritmos.

| Elemento | Regla | Valor Hexadecimal |
| :--- | :--- | :--- |
| `HatTile` estándar en `H` | Orientación normal | `#9ca3af` |
| `HatTile` reflejada en `H` | Orientación antitesela | `#2563eb` |
| `HatTile` en `T` | Clúster triángulo único | `#f8fafc` |
| `HatTile` en `P` | Clúster paralelogramo | `#eab308` |
| `HatTile` en `F` | Clúster pentágono | `#b47842` |
| Grilla `Metatile` Nivel 0 | Contorno de clúster base | `#94a3b8` |
| Grilla `Metatile` Nivel 1 | Contorno de primer orden | `#ff2ec4` |
| Grilla `Metatile` Nivel 2 | Contorno de segundo orden | `#00e5ff` |
| Grilla `Metatile` Nivel 3 | Contorno de tercer orden | `#22e55c` |
| Grilla `Metatile` Nivel 4 | Contorno de cuarto orden | `#ffe600` |

La paleta almacena también estilos de línea para la grilla hexagonal, la grilla de cometas `Kite`, las regiones podadas y las aristas vecinas clicables.

## 5. Red de Eisenstein Exacta y Grilla Hex-Cometa (`hex-kite-grid.js`)

El archivo `hex-kite-grid.js` evita la deriva numérica de coma flotante durante cálculos geométricos. Usa coordenadas enteras exactas sobre la red `Z[omega]`. Aquí, `omega = 0.5 + i * sqrt(3) / 2`.

### 5.1 Reglas de Coordenadas

1. Representar cada vértice de la grilla como un `EisensteinPair` entero `[a, b]`.
2. Rotar un vector 60 grados en sentido antihorario con `rot60([a, b]) = [-b, a + b]`.
3. Reflejar un vector sobre el eje horizontal con `reflX([a, b]) = [a + b, -b]`.
4. Proyectar un `EisensteinPair` a píxeles cartesianos solo al dibujar: `x = a + 0.5 * b` e `y = (sqrt(3) / 2) * b`.

### 5.2 Operaciones Exactas de Grupo (`D6 x Z^2`)

Una `GridTransform` guarda cuatro enteros: `rot` en `0..5`, `refl` en `0..1`, `tx` y `ty`.

1. Llamar a `applyTransform(xf, point)` para reflejar primero cuando `xf.refl == 1`, rotar `xf.rot` veces y sumar `[tx, ty]`.
2. Llamar a `composeTransform(a, b)` para calcular la transformación que aplica primero `b` y luego `a`.
3. Llamar a `invertTransform(a)` para invertir rotación, reflexión y traslación sin divisiones ni redondeos.

### 5.3 Grilla Hexagonal y de Cometas `[3.4.6.4]`

Los centros hexagonales están sobre vectores enteros `C(q, r) = (4*q + 2*r, -2*q + 2*r)`. Cada hexágono contiene seis celdas `Kite` indexadas por sector `s` de `0` a `5`.

1. Calcular las cuatro esquinas de `Kite` `(ca, cb, s)` desde el centro del hexágono, los puntos medios y la esquina exterior.
2. Numerar las cuatro aristas de una `Kite` de `0` a `3` en sentido antihorario.
3. Las aristas `0` y `3` pasan a los sectores `(s + 5) % 6` y `(s + 1) % 6` dentro del mismo hexágono.
4. Las aristas `1` y `2` cruzan hacia un centro hexagonal vecino mediante los vectores de desplazamiento `DIRS`.
5. Llamar a `getVisibleHexagons(bounds)` y `getVisibleKites(bounds)` para generar líneas de grilla dentro del `Viewport` visible.

## 6. La Monotesela *The Hat* y Sustitución HTPF (`htpf-system.js`)

Una `HatTile` canónica tiene 13 vértices poligonales sobre coordenadas enteras de la red y cubre ocho celdas `Kite`.

```text
HAT_HX = [0, -1, 0, 2, 2, 4, 5, 4, 3, 2, 0, 0, -1]
HAT_HY = [0, -1, -2, -2, -1, -2, -1, 0, 0, 2, 3, 2, 2]
```

Ocho celdas `Kite` forman la `HatTile`: `(0,0,4)`, `(0,0,5)`, `(4,-2,1)`, `(4,-2,2)`, `(2,2,4)`, `(2,2,3)`, `(0,0,0)` y `(0,0,1)`.

### 6.1 Jerarquía de Metateselas sin Recentrado

Los contornos base de Nivel 0 (`H`, `T`, `P`, `F`) usan escala entera `2x` sobre la red. Cuando las reglas construyen niveles superiores, el módulo conserva los contornos sin recentrar.

Porque los contornos permanecen sin recentrar, cada transformación hija se convierte exactamente en una `GridTransform` entera. El sistema provee dos representaciones de hijos:

1. **Partición Disjunta**: `H` tiene 10 hijos, `T` tiene 1 hijo, `P` tiene 5 hijos y `F` tiene 6 hijos.
2. **Expansión Solapada**: `H` tiene 13 hijos, `T` tiene 7 hijos, `P` tiene 11 hijos y `F` tiene 11 hijos.

La partición disjunta evita duplicar teselas durante el renderizado descendente en el Algoritmo 1. La expansión solapada permite las transiciones entre vecinos en el Algoritmo 2.

### 6.2 Círculos Acotantes Seguros

Cada nodo `Metatile` guarda un círculo acotante `(cx, cy, radius)` más la protrusión máxima de las hojas `HatTile`. Esta cota conservadora garantiza que la poda nunca descarte una `HatTile` visible.

## 7. Renderizador Canvas HiDPI (`canvas-renderer.js`)

El archivo `canvas-renderer.js` gestiona el dibujado en lienzo 2D y la entrada del puntero.

1. Observar eventos de cambio de tamaño y escalar el mapa de bits por `window.devicePixelRatio`.
2. Soportar arrastre de puntero para mover la cámara y rueda del ratón para hacer *zoom* centrado.
3. Exponer las conversiones de coordenadas `worldToScreen(pt)` y `screenToWorld(pt)`.
4. Exponer `drawHexGrid`, `drawKiteGrid`, `drawHat`, `drawMetatileOutline`, `drawViewportBox` y `drawPruningBound`.
5. Mantener todo el estado matemático fuera del renderizador para que cada módulo de algoritmo controle sus propios datos.
