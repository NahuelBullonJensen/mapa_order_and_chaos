# Especificación Técnica ASD-STE100: Reconocedores por Equivalencia, H7/H8, Teselados Singulares y HHTPFFF

**ID del Documento:** `TATHAM-HAT-ALGO4-ES`  
**Alcance:** Reconocedores por equivalencia, buscador de coordenadas, mapeo `H7/H8`, singulares, estrellas/hélices y `HHTPFFF` (`aperiodic-followup`).  
**Estándar:** Español Técnico Simplificado ASD-STE100 (<= 20 palabras por paso procedimental, <= 25 por descripción).

---

## 1. Glosario

| Término | Definición |
| :--- | :--- |
| **Reconocedor por equivalencia** | Autómata finito construido fusionando estados de un corpus finito mediante reglas de congruencia simbólica. |
| **Buscador de coordenadas** | Recorrido NFA sobre un árbol generador de un parche para deducir todas las coordenadas compatibles. |
| **Mapeo H7/H8 de aristas** | Reglas que expanden aristas dirigidas verdes cortas y amarillas largas del sombrero en tres o cinco trazos. |
| **Anti-sombrero** | Contorno horario con área negativa obtenido al expandir una antitesela reflejada mediante las reglas `H7/H8`. |
| **Teselado singular** | Teselado sobre un pentagrid degenerado o simetría rota donde un sendero cambia de orientación. |
| **Pentagrid** | Cinco familias de rectas paralelas separadas por setenta y dos grados para construir teselados Penrose P3. |
| **Gusano de Conway** | Sendero conexo de teselas capaz de invertir su estado manteniendo fijas las teselas vecinas. |
| **Hélice y estrella** | Polígonos simétricos invariantes o crecientes en nueve sombreros bajo la expansión directa `H7/H8`. |
| **HHTPFFF** | Sistema Hat no ambiguo de siete metateselas obtenido al dividir `H` en dos y `F` en tres. |

---

## 2. Reconocedor por Equivalencia y Buscador de Coordenadas

Los estados por arista compartida fallan cuando dos superteselas se tocan únicamente en un vértice común.

1. Recolecta pares finitos de cadenas adyacentes usando el algoritmo recursivo de coordenadas.
2. Construye caminos lineales disjuntos desde `START` hasta `ACCEPT` para cada ejemplo del corpus.
3. Fusiona estados destino cuando dos estados ya equivalentes leen el mismo par de símbolos.
4. Fusiona estados origen cuando transiciones con el mismo par alcanzan estados ya equivalentes.
5. Itera ampliando el corpus hasta superar la prueba de completitud sobre el producto cartesiano.

### 2.1 Modos de Salida del Buscador de Coordenadas

1. Recorre el árbol generador del parche componiendo la NFA candidata con el reconocedor de adyacencia.
2. Devuelve el DFA completo, extensiones aleatorias consistentes o la secuencia eventualmente periódica más simple.

---

## 3. Sustitución Directa H7/H8 y Anti-Sombrero

1. Etiqueta el perímetro del sombrero alternando direcciones entre aristas verdes cortas y amarillas largas.
2. Expande cada arista verde en tres trazos y cada arista amarilla en cinco trazos.
3. Observa el sombrero normal expandirse antihorario formando `H8` con razón de área `+8`.
4. Observa la antitesela invertir su sentido horario y cancelar un sombrero con razón `-1`.
5. Fusiona la antitesela con un sombrero normal vecino para obtener el contorno de `H7`.

Cancelar espuelas en retroceso reduce `54` trazos brutos a `42` en `H8` y `14` en el anti-sombrero.

---

## 4. Teselados Singulares, Estrellas y Hélices

En los pentagrids de De Bruijn, cruces triples generan hexágonos que se resuelven en tiras invertidas bajo perturbación.  
Cuando cinco rectas cruzan el origen, el decágono central se resuelve produciendo el famoso patrón rueda.

1. Rota `T` (`120°`), `P` (`180°`) o `H` (`120°`) sobre `Z[ω]` para aislar gusanos singulares en sombreros.
2. Expande hélices de `12` aristas y estrellas de `24` aristas mediante las plantillas exactas `H7/H8`.
3. Compara `HTPF`, `10-Hex`, `H7/H8` y `HHTPFFF` equilibrando ambigüedad frente a constructibilidad del transductor.

Dividir `F` en `F0/F1/F2` dentro de `HHTPFFF` deshace la ambigüedad de `(F, 5)^∞` en el muro.
