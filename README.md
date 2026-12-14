# The Hat — Visualizador Interactivo de Teselado Aperiódico

Aplicación web interactiva autocontenida en **un solo archivo HTML** ([index.html](index.html)) desarrollada con **HTML5 Canvas 2D** y **JavaScript puro**, diseñada para explorar el teselado aperiódico de la monotesela **The Hat** (*"An aperiodic monotile"*, Smith, Myers, Kaplan y Goodman-Strauss, 2023).

El proyecto se construye de manera iterativa, documentando cada cambio en este documento y en [CHANGELOG.md](CHANGELOG.md).

---

## Cómo usarlo

No requiere servidor ni dependencias externas:

1. Abrir [index.html](index.html) directamente en cualquier navegador moderno.
2. Usar los controles del panel lateral para aumentar o disminuir la cantidad de teselas o expandir generaciones completas de sustitución.
3. Explorar libremente el plano:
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

Desde el panel izquierdo se puede alternar entre el modo **Colores H₀ T₀ F₀ P₀** y el modo **Blanco clásico** (Iteración 1), así como activar o desactivar los **contornos** y las **etiquetas** de las metateselas base sobre el lienzo. Desde el panel derecho de **Referencias** se muestran miniaturas geométricas reales de cada metatesela con su conteo de teselas en vivo y resaltado interactivo por *hover* o clic.

---

## Arquitectura interna (`index.html`)

Aunque toda la aplicación reside en un único archivo HTML sin dependencias externas, el código JavaScript está organizado en cinco módulos lógicos preparados para escalar en futuras iteraciones:

1. **`Geometry`**:
   - Primitivas vectoriales 2D, coordenadas hexagonales (`hexPt`) y álgebra de matrices afines $2 \times 3$ (`mul`, `inv`, `trot`, `ttrans`, `rotAbout`, `matchTwo`, `intersect`).
   - Definición del contorno canónico de 13 vértices de *The Hat* (`HAT_OUTLINE`).
2. **`HatEngine`**:
   - Implementación del sistema jerárquico de sustitución de cuatro metateselas **H, T, P, F**.
   - Construcción del parche de 29 metateselas (`constructPatch`) y extracción de las nuevas superteselas (`constructMetatiles`) para generar niveles de sustitución bajo demanda con caché:
     - **Nivel 0**: 4 teselas (clúster base `H`)
     - **Nivel 1**: 25 teselas
     - **Nivel 2**: 169 teselas
     - **Nivel 3**: 1.156 teselas
     - **Nivel 4**: 7.921 teselas
   - Aplanamiento de vértices en coordenadas de mundo (`Float64Array`), cálculo de *bounding boxes* por tesela y ordenamiento radial desde el centro para permitir aumentar la cantidad de teselas de forma continua y orgánica sin huecos.
   - Cada tesela conserva metadatos (`id`, `label`, `isReflected`, `matrix`, `centroid`) pensados para futuras iteraciones (coloreado por tipo, inspección, capas de superteselas, animaciones, etc.).
3. **`ViewportCamera`**:
   - Conversión bidireccional entre coordenadas de mundo y pantalla (con eje $Y$ matemático hacia arriba).
   - *Pan*, *zoom* centrado en el puntero y cálculo de encuadre automático (`fitBounds`) respetando el margen del panel lateral.
4. **`CanvasRenderer`**:
   - Renderizado en HTML5 Canvas 2D con soporte HiDPI (`devicePixelRatio`).
   - *Frustum culling* por *bounding box* para mantener fluidez incluso con miles de teselas.
   - Estilo base de la Iteración 1: relleno blanco (`#ffffff`) con bordes negros (`#000000`) de grosor adaptativo al zoom sobre fondo oscuro (`#0b0d12`).
5. **Controlador de Estado e Interfaz**:
   - Panel flotante oscuro y minimalista con slider y botones de incremento (`-10`, `-1`, `+1`, `+10`), expansión/reducción de niveles de sustitución (con auto-expansión al superar el máximo del nivel actual), controles de zoom, encuadre y opción de auto-encuadre al crecer.

---

## Registro de iteraciones

El detalle paso a paso de cada iteración se mantiene en [CHANGELOG.md](CHANGELOG.md).

- **Iteración 1**: Base interactiva en un solo HTML con interfaz oscura, motor de sustitución H-T-P-F exacto (hasta 7.921 teselas), crecimiento incremental desde el centro, teselas blancas con bordes negros, pan y zoom.
- **Iteración 2**: Paleta de colores por metatesela base (`T₀` blanco, `H₀` antitesela azul + 3 grises, `F₀` marrón, `P₀` dorado), panel interactivo de referencias con miniaturas geométricas reales y conteos en vivo, resaltado por familia, y contornos/etiquetas de metateselas `H₀, T₀, F₀, P₀` sobre el teselado.

---

## Créditos y referencias

- **Artículo matemático**: David Smith, Joseph Samuel Myers, Craig S. Kaplan y Chaim Goodman-Strauss (2023), *"An aperiodic monotile"*.
- **Referencia geométrica y reglas de sustitución**: Adaptado de [`isohedral/hatviz`](https://github.com/isohedral/hatviz) de Craig S. Kaplan (Licencia BSD 3-Clause).
