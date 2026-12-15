# ASD-STE100 Technical Specification: Infinite Walls, Finite-State Transducers, HTPF Ambiguity, and Hat Four-Colouring

**Document ID:** `TATHAM-HAT-ALGO3-EN`  
**Scope:** Hat 4-colouring (`aperiodic-spectre` appendix) and infinite walls, transducers, HTPF ambiguity, and 10-hex disambiguation (`aperiodic-transducers`).  
**Standard:** ASD-STE100 Simplified Technical English (<= 20 words per procedure, <= 25 words per description).

---

## 1. Glossary

| Term | Definition |
| :--- | :--- |
| **Adjacency recogniser** | A finite-state automaton that reads interleaved coordinate pairs and accepts valid adjacent tile pairs. |
| **Deterministic transducer** | A finite-state machine that emits unique output symbols as soon as all candidate paths agree. |
| **Pending output** | Output symbols buffered inside a determinised transducer state before a common prefix is emitted. |
| **Completeness check** | Cartesian-product search verifying that every valid input sequence has a legal transducer transition. |
| **Zero-thickness spur** | A backtracking perimeter segment pair resolved by sliding sideways to adjacent forced edges. |
| **Infinite wall** | A supertile boundary where recursive coordinate transitions enter an endless loop. |
| **Eventually periodic string** | An infinite coordinate sequence `(s, r)` with a finite prefix `s` and repeating cycle `r`. |
| **Local plausibility** | Property where every finite prefix of an infinite transition matches a valid finite supertile patch. |
| **Special tile** | A reflected Hat antitile (child index `3` of an `H` metatile) used for 4-colouring. |

---

## 2. Systematic Four-Colouring of the Hat Tiling

General planar four-colour theorems guarantee existence, not a fast local construction during coordinate walks.

1. Assign colour `3` (blue) to every reflected Hat antitile (`H` child index `3`).
2. Fuse each antitile with its neighbouring Hat at `H` child index `2`.
3. Treat fused pairs and remaining Hats as a regular hexagonal quotient tiling.
4. Colour that hexagonal quotient graph with three remaining colours (`0`, `1`, `2`).
5. Match any adjacent non-blue Hat pair in overlapping kitemaps to lock the permutation.

No two fused antitile pairs ever touch each other, so local three-colouring never stalls.

---

## 3. Infinite Walls and Bounded Lookahead

Constant parent coordinate choices anchor an edge on the boundary forever, causing recursive transitions to overflow the stack.

1. Anchor child `F[4]` repeatedly across levels `0..3` so `F₀` exposes `14` fixed boundary kite edges.
2. Interpret each level outline `Fₙ` as a wall of height `n` for recursion.
3. Extend periodic prefixes like `(AB)^k` with random valid suffixes to test output prefix stability.

In Penrose P2, every random suffix produces outputs starting with `(BA)^k`, showing bounded lookahead.

---

## 4. Deterministic Transducers, Spurs, and Infinitary Step

### 4.1 Building and Verifying a Deterministic Transducer

1. Construct an adjacency recogniser reading interleaved pairs `(xᵢ, yᵢ)` until both hit one internal edge.
2. Reinterpret each `(x, y)` transition as a nondeterministic transducer reading `x` and writing `y`.
3. Determinise via subset states `{(nfa_state, pending_output)}` and emit the longest common output prefix.
4. Apply geometric sideways edge sliding when zero-thickness spurs block direct supertile matches.
5. Search the Cartesian product `(fst_state, valid_coord_state)` to confirm zero missing transitions.

### 4.2 Infinitary Transition for `(s, r)` Coordinates

1. Feed finite prefix `s` into the deterministic transducer and record emitted symbols.
2. Repeat cycle `r` while tracking `(dfa_state, index_in_r)` pairs until one repeats.
3. Extract the output accumulated between both visits as the output period.

---

## 5. HTPF Ambiguity and the 10-Hex Disambiguation

Non-overlapping HTPF removes redundant aliases, yet its transducer construction diverges because lookahead grows without bound.

| Boundary Input | Branch A Output | Branch B Output |
| :--- | :--- | :--- |
| `(hat, 11), (F, 0), (F, 5)^∞` | `(hat, 4), (H, 0), (H, 7)^∞` | `(hat, 0), (H, 2), (H, 8)^∞` |

Exact `Z[ω]` comparison of `H₃` against its 120-degree rotation preserves `1003` hats and all `F` hats.  
Unidirectional NFA pruning crosses deterministically from `(H, 7)^∞` or `(H, 8)^∞` back to `(F, 5)^∞`.

1. Replace HTPF with Ping and Klee's 10 hexagonal metatiles (`A..M`, excluding `I`, `F`, `H`).
2. Expand nine hexes to one Hat and expand `M` to two Hats including the antitile.
3. Distinguish `(A, 2)^∞` and `(E, 2)^∞` via the boundary-crossing hex-label aura.
4. Generate symmetric Hat tilings using gapless `F`-core rotations corresponding to `(E,6)(G,2)` and `(G,4)^∞`.

Deleting accepting states from an adjacency recogniser reveals periodic walls and uncountably many aperiodic walls.
