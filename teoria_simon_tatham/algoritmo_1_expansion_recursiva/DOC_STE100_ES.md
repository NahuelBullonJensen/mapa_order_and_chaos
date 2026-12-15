# Especificación del Algoritmo 1 (ASD-STE100 Español Controlado)

Este documento especifica el Algoritmo 1 de Simon Tatham para el teselado *The Hat*. El Algoritmo 1 expande una `Metatile` raíz aleatoria de arriba hacia abajo y poda las ramas externas al `Viewport`.

## 1. Glosario Técnico Aprobado

Cada término técnico en este documento tiene un único significado fijo.

| Categoría | Término | Significado Fijo |
| :--- | :--- | :--- |
| Sustantivo Técnico | `RootMetatile` | `Metatile` superior (`H`, `T`, `P` o `F`) en `rootLevel` |
| Sustantivo Técnico | `ChildBranch` | Subárbol generado desde un hijo de una `Metatile` |
| Sustantivo Técnico | `SafeMargin` | Radio adicional para cubrir la protrusión de hojas `HatTile` |
| Sustantivo Técnico | `PruneBox` | Círculo o caja acotante evaluada contra el `Viewport` objetivo |
| Sustantivo Técnico | `FloatDrift` | Brecha de posición causada por redondeo en coma flotante |
| Sustantivo Técnico | `Stepper` | Máquina de estados que avanza la recursión un nodo por paso |
| Verbo Técnico | `Expandir` | Reemplazar un nodo `Metatile` por sus hijos disjuntos |
| Verbo Técnico | `Podar` | Descartar una `ChildBranch` cuando su `PruneBox` queda fuera del `Viewport` |
| Verbo Técnico | `Cuantizar` | Truncar un número flotante a precisión de `mantissaBits` |
| Verbo Técnico | `Emitir` | Agregar una hoja `HatTile` visible a la lista de salida |

## 2. Propósito y Limitaciones

El Algoritmo 1 genera un parche aleatorio finito dentro de una `RootMetatile` sin visitar ramas fuera de pantalla.

1. Elegir `rootLevel`, `seed` y rectángulo `Viewport`.
2. Seleccionar una `RootMetatile` usando pesos estacionarios o elección del usuario.
3. Colocar el `Viewport` dentro de la región interior de `RootMetatile`.
4. Descender por la jerarquía disjunta `HTPF` y `Podar` las ramas externas.

Este método presenta dos límites para *The Hat*. Primero, exige fijar `rootLevel` antes de iniciar la generación. Segundo, la distorsión en bordes de `Metatile` dificulta elegir una ventana aleatoria uniforme.

## 3. Demostración de Deriva Flotante (`createFloatDriftDemo`)

El motor provee una simulación geométrica ingenua para mostrar por qué falla la inflación en coma flotante.

1. Fijar `mantissaBits` entre `10` y `53`.
2. Desactivar la poda al medir el costo bruto de inflación.
3. En cada paso de sustitución, componer matrices afines en aritmética de coma flotante.
4. `Cuantizar` cada componente de la matriz a precisión `mantissaBits` tras cada multiplicación.
5. Medir la brecha máxima entre esquinas compartidas de polígonos `HatTile` adyacentes.
6. Contar el total de polígonos `HatTile` generados frente a los visibles dentro del `Viewport`.

## 4. Sesión Recursiva con Poda (`createRecursiveSession`)

El `Stepper` ejecuta el Algoritmo 1 como una secuencia de eventos discretos para su inspección en vivo.

### 4.1 Estados de Nodo

Cada nodo del árbol de recursión posee un único estado:

* `pending`: Espera en la pila o cola activa.
* `active`: Evalúa su intersección actual contra el `Viewport` objetivo.
* `expanded`: Intersecta el `Viewport` y programa sus nodos hijos.
* `pruned`: Falla la prueba contra el `Viewport` y detiene el descenso.
* `leaf`: Alcanza una `HatTile` base y evalúa la intersección final.

### 4.2 Reglas de Ejecución Paso a Paso

1. Extraer el siguiente nodo de la pila de recorrido.
2. Calcular su `PruneBox` mundial usando centro, radio del contorno y `SafeMargin`.
3. Evaluar si `PruneBox` superpone al rectángulo `Viewport`.
4. Si la prueba falla, marcar el nodo como `pruned`.
5. Sumar todas las hojas descendientes de un nodo `pruned` a `prunedLeavesSaved`.
6. Si la prueba acierta y el nodo es `Metatile`, marcarlo como `expanded`.
7. Apilar todos los hijos disjuntos de la `Metatile` expandida.
8. Si la prueba acierta y el nodo es `HatTile`, marcarlo como `leaf` y `Emitir` la tesela.

## 5. Garantía de Completitud

El valor `SafeMargin` iguala la distancia máxima desde el contorno de una `Metatile` hasta cualquier hoja `HatTile` saliente. Por ello, si una `HatTile` intersecta el `Viewport`, su `PruneBox` padre siempre intersecta el `Viewport`.

Ejecutar `createRecursiveSession` con poda produce exactamente el mismo conjunto visible de `HatTile` que una expansión completa sin poda.

## 6. Componente Gráfico Interactivo (`algo1-view.js`)

El módulo `algo1-view.js` construye dos interfaces reutilizables usando `common/canvas-renderer.js` y `algo1-engine.js`.

1. Llamar a `mountProblemComparator(container)` para mostrar grietas flotantes y desperdicio exponencial en el Capítulo 1.
2. Llamar a `mountAlgorithm1Simulator(container)` para mostrar el lienzo sincronizado y el árbol SVG vivo en el Capítulo 4.
3. Proveer botones Paso, Auto, Reiniciar, Nueva semilla y selector de nivel raíz en el simulador.
