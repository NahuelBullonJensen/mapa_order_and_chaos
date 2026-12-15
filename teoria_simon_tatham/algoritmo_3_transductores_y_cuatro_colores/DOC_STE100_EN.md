# ASD-STE100 Technical Specification: Finite-State Transducers, HTPF Ambiguity, and Hat Four-Colouring

**Document ID:** `TATHAM-HAT-ALGO3-EN`  
**Scope:** Systematic Hat 4-colouring (`aperiodic-spectre` appendix) and finite-state transducers (`aperiodic-transducers`).  
**Standard:** ASD-STE100 Simplified Technical English (<= 20 words per procedure, <= 25 words per description).

---

## 1. Glossary

| Term | Definition |
| :--- | :--- |
| **Adjacency recogniser** | A finite-state automaton that reads interleaved coordinate pairs and accepts valid adjacent tile pairs. |
| **Deterministic transducer** | A finite-state machine that emits unique output symbols as soon as all candidate paths agree. |
| **Pending output** | Output symbols buffered inside a determinised transducer state before a common prefix is emitted. |
| **Infinite wall** | A supertile boundary where recursive coordinate transitions enter an endless loop. |
| **Eventually periodic string** | An infinite coordinate sequence `(s, r)` with a finite prefix `s` and repeating cycle `r`. |
| **Local plausibility** | Property where every finite prefix of an infinite transition matches a valid finite supertile patch. |
| **Special tile** | A reflected Hat antitile (child index `3` of an `H` metatile) used for 4-colouring. |

---

## 2. Systematic Four-Colouring of the Hat Tiling

Every planar map can be coloured with four colours, but general theorems do not give a fast local rule.

1. Assign colour `3` (blue) to every reflected Hat antitile (`H` child index `3`).
2. Fuse each antitile with its neighbouring Hat at `H` child index `2`.
3. Treat the fused pairs and remaining Hats as a topological regular hexagonal tiling.
4. Colour that hexagonal quotient graph with three remaining colours (`0`, `1`, `2`).
5. Track the 3-colour permutation across overlapping kitemaps by matching any adjacent non-blue Hat pair.

No two fused antitile pairs ever touch each other, so the three-colouring always succeeds uniquely up to permutation.

---

## 3. Infinite Walls and Finite-State Transducers

When a coordinate string repeats a boundary child forever, the recursive transition algorithm loops without terminating.

### 3.1 Building a Deterministic Transducer

1. Construct an adjacency recogniser that reads interleaved coordinate pairs `(x_i, y_i)`.
2. Reinterpret each transition `(x, y)` as a non-deterministic transducer reading `x` and writing `y`.
3. Build deterministic states as sets of `(nfa_state, pending_output)` pairs.
4. Extract the longest common prefix of all `pending_output` strings in each destination set.
5. Emit that common prefix on the DFA edge and store only the remaining suffixes.

If the lookahead is bounded, this subset construction terminates with a finite deterministic transducer.

### 3.2 Infinitary Transition for Eventually Periodic Coordinates

1. Represent an infinite coordinate sequence as `(prefix s, period r)`.
2. Feed `s` into the deterministic transducer and record emitted output symbols.
3. Repeat `r` while tracking `(transducer_state, index_in_r)` pairs.
4. Stop when a `(transducer_state, index_in_r)` pair repeats.
5. Emit the cycle output between both occurrences as the output period.

---

## 4. HTPF Ambiguity and the 10-Hex Disambiguation

The non-overlapping HTPF system removes redundant coordinates, but its transducer construction diverges due to unbounded lookahead.

| Input Boundary | Variant A Output | Variant B Output |
| :--- | :--- | :--- |
| `(hat, 11), (F, 0), (F, 5)^∞` | `(hat, 4), (H, 0), (H, 7)^∞` | `(hat, 0), (H, 2), (H, 8)^∞` |

Both outputs agree on all `F` metatiles and most hats, differing only along a self-similar `H/T/P` path.  
This difference arises because the `H` metatile expansion is nearly symmetric under a 120-degree anticlockwise rotation.

### 4.1 The 10-Hex Hat System (Ping and Klee)

1. Replace the four HTPF metatiles with ten hexagonal metatiles (`A..M`, excluding `I`, `F`, `H`).
2. Expand nine hex types to one Hat each, and expand `M` to two Hats including the antitile.
3. Handle zero-thickness boundary spurs automatically in the adjacency recogniser.
4. Determinise the recogniser to obtain a complete deterministic transducer.

In the 10-hex system, `(A, 2)^∞` and `(E, 2)^∞` represent the same `(F, 5)^∞` geometry with distinct boundary-hat colours.  
Thus, a transducer guarantees a unique **locally plausible** coordinate neighbour, not necessarily a unique geometric tile extension.

---

## 5. Symmetric Hat Tilings

| Symmetry | HTPF Core | 10-Hex Periodic Coordinate |
| :--- | :--- | :--- |
| **3-fold (Orientation A)** | Three `F` metatiles meeting at tips | Alternating `(E, 6)(G, 2)` |
| **3-fold (Orientation B)** | Three `F` metatiles rotated after expansion | Alternating `(G, 2)(E, 6)` |
| **2-fold** | Two `F` metatiles back-to-back | Constant `(G, 4)^∞` |
