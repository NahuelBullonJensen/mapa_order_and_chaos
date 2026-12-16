# Especificación Técnica ASD-STE100: Comparación de Algoritmos, Casos de Uso y Arena en Paralelo

**ID del Documento:** `TATHAM-HAT-COMPARADOR-ES`  
**Alcance:** Perfiles comparativos (`algo1..4`), recetas de casos de uso, arena sincronizada (`createParallelArena`), benchmark real y `mountParallelComparatorLab`.  
**Estándar:** Español Técnico Simplificado ASD-STE100 (<= 20 palabras por paso procedimental, <= 25 por descripción).

---

## 1. Glosario

| Término | Definición |
| :--- | :--- |
| **`ALGORITHM_PROFILES`** | Metadatos comparativos de complejidad, memoria, precomputación, sistema recomendado, límites y usos ideales de los cinco enfoques. |
| **`USE_CASE_RECIPES`** | Siete tareas concretas de aplicación mapeadas al algoritmo principal óptimo, algoritmo auxiliar, sistema y meta inicial. |
| **`createParallelArena`** | Ejecutor multiparadigma sincronizado que avanza `algo1`, `algo2`, `algo3` y `algo4` en paralelo hacia una meta común. |
| **`runComparativeBenchmark`** | Medidor automático multimeta que cuantifica pasos reales, pasos por sombrero, métricas extra y milisegundos de cómputo. |
| **`mountParallelComparatorLab`** | Interfaz interactiva del Capítulo 15 con asistente de uso, 4 lienzos 2x2, curvas SVG y tabla benchmark. |

---

## 2. Selección de Algoritmos y Compromisos de Diseño

Cada algoritmo resuelve un problema geométrico o combinatorio distinto dentro de la teoría de `The Hat`.  
Ningún método único domina todas las restricciones prácticas de memoria, velocidad e infinidad simultáneamente.

1. Usa `algo1` al exportar un póster SVG o una textura estática dentro de una ventana finita fija.
2. Usa `algo2` al construir un mundo o mapa interactivo infinito con desplazamiento continuo y memoria lineal.
3. Usa `algo3` de 4 colores cuando necesites colorear mapas o puzles sin conflictos entre sombreros vecinos.
4. Usa `algo3` con transductor determinista (`10-Hex` o `HHTPFFF`) para cruzar muros infinitos en memoria acotada.
5. Usa `algo4` con equivalencias Union-Find y buscador NFA para deducir coordenadas desde un parche sin etiquetas.
6. Usa `algo4` con aristas directas `H7/H8` para analizar contornos en `ℂ²`, anti-sombreros o hélices periódicas.

---

## 3. Arena en Paralelo (`createParallelArena`) y Benchmark (`runComparativeBenchmark`)

La arena paralela ejecuta los cuatro motores reales lado a lado compitiendo por una misma cantidad de sombreros.

1. Avanza `algo1` de arriba hacia abajo podando la raíz aleatoria hasta dibujar `targetHats` sombreros visibles.
2. Avanza `algo2` de abajo hacia arriba cruzando aristas libres mediante `kitemap`, `metamap` y padres perezosos.
3. Avanza `algo3` sobre el muro anclado `F2` en 4 colores ejecutando transiciones válidas del transductor P2.
4. Avanza `algo4` arista por arista sobre plantillas `H7/H8` cancelando espuelas y restando áreas negativas del anti-sombrero.
5. Registra el historial paso a paso para trazar curvas SVG en vivo de `Hats vs Pasos`.
6. Ejecuta `runComparativeBenchmark` sobre metas de `16`, `32` y `60` sombreros para comparar el escalamiento empírico.

---

## 4. Seguridad Visual y Preservación de Cámara (`mountParallelComparatorLab`)

1. Crea los cuatro lienzos mediante `renderer.createViewport` usando exclusivamente las opciones `onRender` y `onClickWorld`.
2. Preserva el zoom y centrado de cada cámara durante `+1 Paso`, `Auto` y `Teselas vs Antiteselas`.
3. Permite hacer clic sobre el lienzo de `algo2` para guiar manualmente al caminante por aristas libres.
