# Especificación del Algoritmo 2 (ASD-STE100 Español Controlado)

Este documento especifica el Algoritmo 2 de Simon Tatham para el teselado *The Hat*. El Algoritmo 2 identifica cada tesela por coordenadas combinatorias e inventa ancestros superiores bajo demanda.

## 1. Glosario Técnico Aprobado

Cada término técnico en este documento tiene un único significado fijo.

| Categoría | Término | Significado Fijo |
| :--- | :--- | :--- |
| Sustantivo Técnico | `CombCoord` | Secuencia discreta `{ kiteIdx, hatIdx, slots, kinds }` |
| Sustantivo Técnico | `Kitemap` | Tabla de búsqueda para pasos entre aristas dentro de una `Metatile` de orden 1 |
| Sustantivo Técnico | `Metamap` | Tabla de reescritura para ranuras equivalentes dentro de una `Metatile` de orden 2 |
| Sustantivo Técnico | `SharedRoot` | Cadena global de ancestros `Metatile` inventados bajo demanda |
| Sustantivo Técnico | `AliasCoord` | `CombCoord` alternativa válida para una tesela física de borde |
| Sustantivo Técnico | `StepTrace` | Registro estructurado de cada consulta y padre inventado |
| Verbo Técnico | `Reescribir` | Reemplazar dos índices adyacentes en `CombCoord` mediante `Metamap` |
| Verbo Técnico | `Inventar` | Agregar un padre aleatorio consistente en la cima de `SharedRoot` |
| Verbo Técnico | `Extender` | Copiar niveles desde `SharedRoot` hacia una `CombCoord` más corta |
| Verbo Técnico | `Avanzar` | Cruzar una arista desde una `Kite` hacia su vecina |

## 2. Reglas de Hijos Solapados (`algo2-tables.js`)

A diferencia del Algoritmo 1, el Algoritmo 2 expande cada `Metatile` en un clúster solapado de teselas hijas.

1. Extraer los hijos solapados interiores de nivel 1 dentro de nivel 3 y de nivel 2 dentro de nivel 4.
2. Ordenar los hijos de modo canónico en el marco local de cada `Metatile` padre.
3. Verificar secuencias idénticas de tipos hijos entre niveles de sustitución:
   * `H` (13 hijos): `FFPFHHFTPHPFF`
   * `T` (7 hijos): `PFFHPPF`
   * `P` (11 hijos): `PFFFHPHFFFP`
   * `F` (11 hijos): `FFFFHPHFFFP`

## 3. Tablas de Búsqueda (`Kitemap` y `Metamap`)

El archivo `algo2-tables.js` construye dos tablas inmutables una sola vez al iniciar mediante aritmética entera exacta en `Z[omega]`.

### 3.1 Construcción de `Kitemap`

1. Ubicar cada hijo de nivel 0 y sus `HatTile` dentro de cada `Metatile` de orden 1 (`H`, `T`, `P`, `F`).
2. Asignar cada celda `Kite` mundial a su primera tupla contenedora `(m0Idx, hatIdx, kiteIdx)`.
3. Para cada `(m0Idx, hatIdx, kiteIdx)` y arista `0..3`, calcular la `Kite` mundial adyacente.
4. Si la `Kite` adyacente pertenece a la misma `Metatile` de orden 1, guardar `{ m0Idx, hatIdx, kiteIdx, deltaXf }`.
5. Si la `Kite` adyacente sale de la `Metatile` de orden 1, guardar `null`.

Aquí, `deltaXf` solo desplaza el dibujo en pantalla. La búsqueda de vecinos nunca lee coordenadas `(x, y)`.

### 3.2 Construcción de `Metamap`

Porque los hijos de orden 1 se solapan, una `Metatile` física de orden 0 puede habitar múltiples padres dentro de orden 2.

1. Expandir cada `Metatile` de orden 2 (`H`, `T`, `P`, `F`) dos niveles en pares `(i1, i0)`.
2. Agrupar todos los pares `(i1, i0)` que comparten la misma clave `(kind, GridTransform)`.
3. Para cada clave `(i1, i0)`, guardar la lista de todos los pares hermanos equivalentes `[altI1, altI0]`.

### 3.3 Pesos de Padres

Construir `parentChoices[childKind]` desde las ranuras padre válidas ponderadas por frecuencias estacionarias `HTPF`.

## 4. Inspector de Coordenadas Combinatorias (`createCoordinatePatch`)

El Capítulo 3 usa `createCoordinatePatch` para explorar rutas jerárquicas `[nivel_k, ..., nivel_0, hat]` antes del recorrido infinito.

1. Asignar a cada `HatTile` de un parche multinivel su cadena de ancestros canónica y pila de polígonos.
2. Calcular rutas `AliasCoord` equivalentes en teselas de borde donde se cruzan expansiones solapadas.
3. Permitir la edición directa de cualquier índice del arreglo de coordenadas.
4. Ajustar índices inferiores cuando una edición superior cambia el tipo de `Metatile` hija.

## 5. Algoritmo del Caminante Infinito (`createInfiniteWalker`)

El caminante inicia con una sola `HatTile` en el origen y una `SharedRoot` inicial de longitud 1.

### 5.1 Extensión Perezosa de Coordenadas (`Extender` e `Inventar`)

1. Recibir una profundidad objetivo `level`.
2. Mientras `SharedRoot.length <= level`, leer el tipo superior actual `topKind`.
3. Elegir un padre aleatorio `{ parentKind, slotIdx }` desde `parentChoices[topKind]` usando el `PRNG` con semilla.
4. Asignar `parentSlot = slotIdx` en el tope actual y agregar `{ kind: parentKind }` a `SharedRoot`.
5. Registrar un evento `Inventar` dentro de `StepTrace`.
6. Copiar los `slots` y `kinds` faltantes desde `SharedRoot` hacia `CombCoord`.

### 5.2 Paso entre Aristas Vecinas (`Avanzar`)

1. Iniciar un bucle de profundización iterativa con `maxLevel` desde `1` hasta `24`.
2. Llamar a `Extender` para asegurar que `CombCoord` alcance `maxLevel`.
3. Consultar `Kitemap` en `[cur.kinds[1]][cur.slots[0], cur.hatIdx, cur.kiteIdx][edge]`.
4. Si `Kitemap` devuelve acierto, actualizar `slots[0]`, `kinds[0]`, `hatIdx` y `kiteIdx`, y devolver la vecina.
5. Si devuelve `null`, recorrer `lv` desde `2` hasta `maxLevel` y consultar `Metamap` en `(cur.slots[lv-1], cur.slots[lv-2])`.
6. Por cada par equivalente `[nHigh, nLow]`, `Reescribir` `CombCoord`, registrar en `StepTrace` y aplicar recursión.
7. Saltar prefijos ya visitados mediante el conjunto `visited` para evitar ciclos.

### 5.3 Relleno Infinito de Pantalla

Cuando el usuario arrastra el lienzo, `fillViewport` ejecuta búsqueda en anchura sobre aristas libres dentro del rectángulo visible.

## 6. Componente Gráfico Interactivo (`algo2-view.js`)

El módulo `algo2-view.js` construye dos vistas interactivas con `common/canvas-renderer.js` y `algo2-engine.js`.

1. Llamar a `mountCoordinateInspector(container)` en el Capítulo 3 para resaltar cadenas de ancestros y editar rutas en vivo.
2. Llamar a `mountInfiniteWalker(container)` en el Capítulo 5 para clicar aristas vecinas, disparar `Inventar` y navegar sin fin.
