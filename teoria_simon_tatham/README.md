# Teoría de Simon Tatham — Teselados Aperiódicos (*The Hat*)

Aplicación web interactiva en HTML autocontenido y español dedicada a traducir, adaptar pedagógicamente y experimentar en vivo el artículo de Simon Tatham [**«Two algorithms for randomly generating aperiodic tilings»**](https://www.chiark.greenend.org.uk/~sgtatham/quasiblog/aperiodic-tilings/), enfocada **estrictamente en la monotesela aperiódica *The Hat***.

El proyecto fue implementado **desde cero de forma modular e independiente**, separando el núcleo matemático/visual compartido (`common/`) y una carpeta dedicada para cada algoritmo del artículo, junto con su especificación previa en **ASD-STE100** (inglés técnico simplificado y español técnico controlado).

---

## Cómo usarlo (`file:///` o servidor HTTP estático)

La aplicación no utiliza pasos de compilación, empaquetadores ni peticiones `fetch()`/`type="module"`, por lo que funciona exactamente igual de dos formas:

1. **Directamente desde archivo (`file:///`)**:
   Abrí [`index.html`](index.html) haciendo doble clic en el explorador de archivos o desde el navegador.
2. **Con servidor HTTP estático local**:
   ```bash
   python -m http.server 8080
   ```
   Luego abrí `http://localhost:8080/teoria_simon_tatham/index.html`.

---

## Capítulos interactivos en `index.html`

| Capítulo | Tema pedagógico | Laboratorio en vivo |
| :--- | :--- | :--- |
| **1** | **El problema de generar teselados infinitos en computadora** (isomorfismo local, deriva en coma flotante y explosión exponencial sin poda) | Deslizador de precisión de mantisa (`8..53 bits`) y nivel de inflación (`1..3`) midiendo brechas de vértices y `%` de trabajo descartado |
| **2** | **Anatomía de *The Hat* y su sistema de sustitución** (`13` lados = `8` cometas sobre `Z[ω]`, antitesela reflejada y metateselas `H, T, P, F`) | Explorador dual: anatomía interna de las 8 cometas + tablero interactivo de deflación/expansión por clic (disjunto `10/1/5/6` y solapado `13/7/11/11`) |
| **3** | **Coordenadas Combinatorias (adiós flotantes)** | Clic en cualquier *Hat* para resaltar sus ancestros anidados, editar cada índice jerárquico en vivo y detectar alias en bordes solapados |
| **4** | **Algoritmo 1 (Expansión recursiva desde raíz aleatoria con poda)** | Simulador paso a paso (*Paso*, *Auto*, *Completar*, *Reiniciar*, *Nueva semilla*) con lienzo espacial y árbol de recursión SVG sincronizado |
| **5** | **Algoritmo 2 («Inventándolo sobre la marcha» / *Making it up as you go along*)** | Caminante infinito desde **1 sola tesela *The Hat***: clic en aristas libres para cruzar mediante `kitemap`/`metamap`, ver invención perezosa de padres y activar *Pan continuo infinito* |
| **6** | **Coloración sistemática en 4 colores para *The Hat*** (apéndice de *aperiodic-spectre*) | Parche `H₂/T₂/P₂/F₂/H₃` en 4 colores (`H[3]` azul + cociente hexagonal `H[3]↔H[2]`), inspección por clic y par de permutación en solape |
| **7** | **Muros infinitos** (*Beyond the wall* parte I) | Expansiones ancladas `F₀ ⊂ F₁ ⊂ F₂ ⊂ F₃` con `14` aristas fijas y experimento comparativo de sufijos aleatorios P2 vs HTPF |
| **8** | **Transductores deterministas, paso `(s, r)` y espuelas** | Banco FST interactivo con grafo SVG paso a paso: Penrose P2 completo (`29` estados), espuela con *slide-sideways* y prueba de completitud |
| **9** | **Ambigüedad exacta HTPF en *The Hat*** | Cotejo exacto `Z[ω]` tras rotar `H` 120° (`H₁/H₂/H₃`, `0` sombreros `F` alterados) + probador unidireccional de poda NFA |
| **10** | **Sistema 10-Hex (Ping y Klee), simetrías y autómatas** | Simetrías exactas `3×` y `2×` sin solapamiento (`0` cometas repetidas), aura 10-Hex y buscadores de ciclos e inverso DFA |
| **11** | **Reconocedores por equivalencia y buscador inverso NFA** (*aperiodic-followup*) | Fusión simbólica Union-Find paso a paso sobre `{"abc", "abdbc"}` + los 3 modos de salida del buscador de coordenadas |
| **12** | **Sustitución directa `H7/H8` y el Anti-Sombrero** | Expansión animada arista a arista verde/amarilla (`H8 = +8×`, `Anti-Hat = −1×`, `H7 = 7 Hats`, hélice, estrella) con cancelación de espuelas |
| **13** | **Pentagrids de De Bruijn y singulares exactos en *The Hat*** | Deslizador singular `ε ∈ [-0.08, +0.08]` en pentagrid P3 + gusanos exactos `T→H→T`, `P→P` y `H` en `Z[ω]` |
| **14** | **Estrellas, hélices periódicas y comparativa (`HHTPFFF`)** | Familia periódica Houston–Mostert (`Nv.0` y `Nv.1`), teselados límite `6×`/`3×` y selector de los 5 sistemas Hat incluyendo `HHTPFFF` |

---

## Arquitectura modular

```text
teoria_simon_tatham/
├── index.html                                    # Artículo interactivo completo en español
├── css/
│   └── styles.css                                # Estética editorial oscura tipo Explorable Explanation
├── js/
│   └── page-app.js                               # Conector editorial (TOC, progreso y acciones en línea)
├── common/                                       # Núcleo compartido (grillas, colores, Z[ω], Canvas HiDPI)
│   ├── DOC_STE100_EN.md / DOC_STE100_ES.md       # Especificación ASD-STE100 (EN y ES)
│   ├── prng.js                                   # Generador Mulberry32 determinista
│   ├── palette.js                                # Paleta unificada de teselas HTPF, antitesela y grillas
│   ├── hex-kite-grid.js                          # Aritmética exacta Z[ω] / D6 x Z² y grilla [3.4.6.4]
│   ├── htpf-system.js                            # 8 cometas, 13 lados y sustitución HTPF sin recentrado
│   ├── canvas-renderer.js                        # Cámara 2D HiDPI (pan, zoom, dibujo compartido)
│   └── anatomy-view.js                           # Vista interactiva del Capítulo 2
├── algoritmo_1_expansion_recursiva/              # Algoritmo 1 de Tatham desde cero
│   ├── DOC_STE100_EN.md / DOC_STE100_ES.md       # Especificación ASD-STE100 (EN y ES)
│   ├── algo1-engine.js                           # Simulador de deriva flotante y stepper con poda segura
│   └── algo1-view.js                             # Vistas interactivas de Capítulos 1 y 4
├── algoritmo_2_coordenadas_combinatorias/        # Algoritmo 2 de Tatham desde cero
│   ├── DOC_STE100_EN.md / DOC_STE100_ES.md       # Especificación ASD-STE100 (EN y ES)
│   ├── algo2-tables.js                           # Tablas kitemap, metamap y parentChoices ponderadas
│   ├── algo2-engine.js                           # Inspector de coordenadas y caminante infinito perezoso
│   └── algo2-view.js                             # Vistas interactivas de Capítulos 3 y 5
├── algoritmo_3_transductores_y_cuatro_colores/   # Extensión Hat 4-Colores + aperiodic-transducers
│   ├── DOC_STE100_EN.md / DOC_STE100_ES.md       # Especificación ASD-STE100 (EN y ES)
│   ├── transducer-engine.js                      # 4-colores, muros, FST P2 (29 est.), diff H 120°, simetrías
│   └── transducer-view.js                        # Vistas interactivas de Capítulos 6 al 10
├── algoritmo_4_seguimiento_y_h7h8/               # Extensión aperiodic-followup (Beyond "Beyond the wall")
│   ├── DOC_STE100_EN.md / DOC_STE100_ES.md       # Especificación ASD-STE100 (EN y ES)
│   ├── followup-engine.js                        # Equivalencias Union-Find, H7/H8, pentagrids y estrellas/hélices
│   └── followup-view.js                          # Vistas interactivas de Capítulos 11 al 14
└── tests/                                        # Suite automatizada en Node.js (cero dependencias)
    ├── test-ste100.js                            # Validador de reglas ASD-STE100 en los 10 documentos
    ├── test-common.js                            # Axiomas Z[ω], 24 transiciones cometa y conteos HTPF
    ├── test-algo1.js                             # Deriva flotante y completitud exacta de poda
    ├── test-algo2.js                             # Consistencia de kitemap/metamap en 600+ teselas y 12 semillas
    ├── test-algo3.js                             # 4-colores, P2 FST, espuelas, diff H 120°, simetrías y montaje DOM
    ├── test-algo4.js                             # Equivalencias, áreas H7/H8, pentagrids, singulares y montaje DOM
    └── run-all.js                                # Ejecutor integral
```

---

## Pruebas automatizadas

Requiere únicamente **Node.js** (sin dependencias externas):

```bash
node teoria_simon_tatham/tests/run-all.js
```

Verifica automáticamente:
1. Cumplimiento de formato **ASD-STE100** (glosario y límites de longitud por oración) en los 10 documentos `DOC_STE100_*.md`.
2. Axiomas algebraicos de `D6 × Z²`, las 24 transiciones entre cometas y los conteos exactos `HTPF` (disjunto `25, 4, 14, 16 → H₂=169` y solapado `13, 7, 11, 11`).
3. Completitud exacta de la poda del **Algoritmo 1** (`0` falsos negativos frente a la expansión completa sin poda).
4. Invariante topológico sin colisiones del **Algoritmo 2** mediante *flood-fill* BFS de 600 teselas y caminatas aleatorias sobre 12 semillas en los 4 tipos iniciales (`H, T, P, F`).
5. Coloración en 4 colores sin conflictos, muros `F₀..F₃`, FST Penrose P2 de 29 estados completo, espuelas *slide-sideways*, diff exacto `120°` de `H`, simetrías `0`-solape y montaje DOM de los Capítulos 6 al 10.
6. Fusión simbólica Union-Find (`4` clases), mapeos exactos `H7/H8` (`+8×`, `-1×`, `7 Hats`, `9 Hats + Hélice`, `+1×`), pentagrids singulares `ε = 0`, gusanos `T/P` en `Z[ω]` y montaje DOM de los Capítulos 11 al 14.
