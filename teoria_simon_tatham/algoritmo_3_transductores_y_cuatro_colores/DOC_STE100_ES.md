# Especificación Técnica ASD-STE100: Transductores Finitos, Ambigüedad HTPF y Coloración en 4 Colores

**ID del Documento:** `TATHAM-HAT-ALGO3-ES`  
**Alcance:** Coloración sistemática del sombrero en 4 colores (apéndice de `aperiodic-spectre`) y transductores finitos (`aperiodic-transducers`).  
**Estándar:** Español Técnico Simplificado ASD-STE100 (<= 20 palabras por paso procedimental, <= 25 por descripción).

---

## 1. Glosario

| Término | Definición |
| :--- | :--- |
| **Reconocedor de adyacencia** | Autómata finito que lee pares intercalados de coordenadas y acepta pares vecinos válidos. |
| **Transductor determinista** | Máquina finita que emite símbolos de salida únicos apenas todas las rutas candidatas coinciden. |
| **Salida pendiente** | Símbolos acumulados en un estado determinista antes de emitir un prefijo común. |
| **Muro infinito** | Frontera de supertesela donde la transición recursiva entra en un ciclo sin fin. |
| **Cadena eventualmente periódica** | Secuencia infinita `(s, r)` con prefijo finito `s` y ciclo repetitivo `r`. |
| **Plausibilidad local** | Propiedad donde cada prefijo finito de una transición infinita coincide con un parche finito válido. |
| **Tesela especial** | Antitesela reflejada del sombrero (índice `3` de una metatesela `H`) usada para 4-colorear. |

---

## 2. Coloración Sistemática en 4 Colores del Sombrero

Todo mapa plano admite cuatro colores, pero los teoremas generales no ofrecen una regla local rápida.

1. Asigna el color `3` (azul) a cada antitesela reflejada (índice `3` de `H`).
2. Fusiona cada antitesela con su sombrero vecino de índice `2` dentro de `H`.
3. Trata los pares fusionados y sombreros restantes como un teselado hexagonal regular topológico.
4. Colorea ese grafo cociente hexagonal con los tres colores restantes (`0`, `1`, `2`).
5. Actualiza la permutación de 3 colores entre kitemaps usando cualquier par adyacente no azul.

Ningún par fusionado toca a otro, por lo que la 3-coloración siempre resulta única salvo permutación.

---

## 3. Muros Infinitos y Transductores Finitos

Cuando una coordenada repite un hijo de frontera indefinidamente, la recursión nunca termina.

### 3.1 Construcción de un Transductor Determinista

1. Construye un reconocedor de adyacencia que lea pares intercalados `(x_i, y_i)`.
2. Reinterpreta cada transición `(x, y)` como transductor no determinista que lee `x` y escribe `y`.
3. Forma estados deterministas con conjuntos de pares `(estado_nfa, salida_pendiente)`.
4. Extrae el prefijo común más largo entre todas las cadenas `salida_pendiente` del destino.
5. Emite ese prefijo en la arista del DFA y conserva solo los sufijos restantes.

Si la anticipación necesaria está acotada, la construcción termina con un transductor finito determinista.

### 3.2 Algoritmo Infinitario para Coordenadas Eventualmente Periódicas

1. Representa la secuencia infinita mediante el par `(prefijo s, período r)`.
2. Alimenta `s` al transductor determinista y guarda los símbolos emitidos.
3. Repite `r` registrando cada par `(estado_transductor, índice_en_r)`.
4. Detente apenas se repita un par `(estado_transductor, índice_en_r)`.
5. Emite la salida acumulada entre ambas visitas como el período de salida.

---

## 4. Ambigüedad HTPF y Desambiguación de 10 Hexágonos

El sistema HTPF sin solapamientos elimina coordenadas redundantes, pero su transductor diverge por anticipación ilimitada.

| Frontera de Entrada | Salida Variante A | Salida Variante B |
| :--- | :--- | :--- |
| `(hat, 11), (F, 0), (F, 5)^∞` | `(hat, 4), (H, 0), (H, 7)^∞` | `(hat, 0), (H, 2), (H, 8)^∞` |

Ambas salidas coinciden en todas las metateselas `F` y difieren solo en un sendero autosimilar `H/T/P`.  
Esa diferencia surge porque la expansión de `H` es casi simétrica bajo rotación antihoraria de 120 grados.

### 4.1 Sistema de 10 Hexágonos (Ping y Klee)

1. Reemplaza las cuatro metateselas HTPF por diez metateselas hexagonales (`A..M`, sin `I`, `F`, `H`).
2. Expande nueve hexágonos a un sombrero y expande `M` a dos sombreros incluyendo la antitesela.
3. Resuelve automáticamente las espuelas de grosor cero en el reconocedor de adyacencia.
4. Determiniza el reconocedor para obtener un transductor determinista completo.

En este sistema, `(A, 2)^∞` y `(E, 2)^∞` describen la geometría `(F, 5)^∞` con distinto color de frontera.  
Un transductor garantiza un vecino **localmente plausible** único, no necesariamente una extensión geométrica única.

---

## 5. Teselados Simétricos del Sombrero

| Simetría | Núcleo HTPF | Coordenada Periódica 10-Hex |
| :--- | :--- | :--- |
| **Ternaria (Orientación A)** | Tres metateselas `F` unidas por la punta | Alternancia `(E, 6)(G, 2)` |
| **Ternaria (Orientación B)** | Tres metateselas `F` rotadas tras expandir | Alternancia `(G, 2)(E, 6)` |
| **Binaria** | Dos metateselas `F` espalda con espalda | Constante `(G, 4)^∞` |
