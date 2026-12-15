# Especificación Técnica ASD-STE100: Muros Infinitos, Transductores Finitos, Ambigüedad HTPF y Coloración en 4 Colores

**ID del Documento:** `TATHAM-HAT-ALGO3-ES`  
**Alcance:** Coloración Hat en 4 colores (apéndice `aperiodic-spectre`) y muros, transductores, ambigüedad HTPF y sistema 10-hex (`aperiodic-transducers`).  
**Estándar:** Español Técnico Simplificado ASD-STE100 (<= 20 palabras por paso procedimental, <= 25 por descripción).

---

## 1. Glosario

| Término | Definición |
| :--- | :--- |
| **Reconocedor de adyacencia** | Autómata finito que lee pares intercalados de coordenadas y acepta pares vecinos válidos. |
| **Transductor determinista** | Máquina finita que emite símbolos de salida únicos apenas todas las rutas candidatas coinciden. |
| **Salida pendiente** | Símbolos acumulados en un estado determinista antes de emitir un prefijo común. |
| **Prueba de completitud** | Búsqueda sobre el producto cartesiano que verifica que toda coordenada válida posea transición legal. |
| **Espuela de grosor cero** | Segmento en retroceso resuelto mediante deslizamiento lateral hacia aristas vecinas forzadas por geometría. |
| **Muro infinito** | Frontera de supertesela donde la transición recursiva entra en un ciclo sin fin. |
| **Cadena eventualmente periódica** | Secuencia infinita `(s, r)` con prefijo finito `s` y ciclo repetitivo `r`. |
| **Plausibilidad local** | Propiedad donde cada prefijo finito de una transición infinita coincide con un parche finito válido. |
| **Tesela especial** | Antitesela reflejada del sombrero (índice `3` de una metatesela `H`) usada para 4-colorear. |

---

## 2. Coloración Sistemática en 4 Colores del Sombrero

Los teoremas planos garantizan existencia, pero no ofrecen una regla local rápida durante caminatas combinatorias.

1. Asigna el color `3` (azul) a cada antitesela reflejada (`H` de índice `3`).
2. Fusiona cada antitesela con su sombrero vecino de índice `2` dentro de `H`.
3. Trata los pares fusionados y sombreros restantes como un cociente hexagonal regular.
4. Colorea ese grafo cociente hexagonal con los tres colores restantes (`0`, `1`, `2`).
5. Empareja cualquier par adyacente no azul en kitemaps solapados para fijar la permutación.

Ningún par fusionado toca a otro, así que la coloración local nunca queda bloqueada.

---

## 3. Muros Infinitos y Anticipación Acotada

Elegir siempre el mismo padre ancla un borde en el exterior y provoca desbordamiento de pila recursivo.

1. Ancla el hijo `F[4]` en niveles `0..3` conservando `14` aristas fijas en `F₀`.
2. Interpreta cada contorno `Fₙ` como un muro de altura `n` para la recursión.
3. Extiende prefijos periódicos como `(AB)^k` con sufijos aleatorios para probar la estabilidad del inicio.

En Penrose P2 todo sufijo produce salidas iniciadas por `(BA)^k`, demostrando retraso acotado.

---

## 4. Transductores Deterministas, Espuelas y Paso Infinitario

### 4.1 Construcción y Verificación de un Transductor

1. Construye un reconocedor de adyacencia leyendo pares `(xᵢ, yᵢ)` hasta encontrar una arista interna.
2. Reinterpreta cada `(x, y)` como transductor no determinista que lee `x` y escribe `y`.
3. Determiniza usando pares `{(estado_nfa, pendiente)}` y emite el prefijo común más largo.
4. Aplica deslizamiento lateral geométrico cuando las espuelas bloquean emparejamientos directos entre superteselas.
5. Recorre el producto cartesiano `(estado_fst, estado_validador)` para confirmar cero transiciones faltantes.

### 4.2 Algoritmo Infinitario para Coordenadas `(s, r)`

1. Alimenta el prefijo finito `s` al transductor y registra los símbolos emitidos.
2. Repite el período `r` anotando cada par `(estado_dfa, índice_en_r)` hasta detectar una repetición.
3. Toma la salida acumulada entre ambas visitas como período de salida infinito.

---

## 5. Ambigüedad HTPF y Desambiguación de 10 Hexágonos

HTPF sin solapamientos elimina alias, pero su determinización diverge por anticipación no acotada.

| Frontera de Entrada | Salida Rama A | Salida Rama B |
| :--- | :--- | :--- |
| `(hat, 11), (F, 0), (F, 5)^∞` | `(hat, 4), (H, 0), (H, 7)^∞` | `(hat, 0), (H, 2), (H, 8)^∞` |

Comparar `H₃` en `Z[ω]` tras rotar 120 grados conserva `1003` sombreros y todos los `F`.  
La poda unidireccional de NFA cruza unívocamente desde `(H, 7)^∞` o `(H, 8)^∞` hacia `(F, 5)^∞`.

1. Reemplaza HTPF por los 10 hexágonos de Ping y Klee (`A..M`, sin `I`, `F`, `H`).
2. Expande nueve hexágonos a un sombrero y `M` a dos incluyendo la antitesela.
3. Distingue `(A, 2)^∞` y `(E, 2)^∞` mediante el aura de etiquetas sobre la frontera.
4. Genera simetrías sin solapamiento rotando núcleos `F` equivalentes a `(E,6)(G,2)` y `(G,4)^∞`.

Borrar estados aceptadores del reconocedor descubre muros periódicos y muros aperiódicos no numerables.
