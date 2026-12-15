# ASD-STE100 Technical Specification: Equivalence Recognisers, Hat H7/H8 Direct Substitution, Singular Tilings, and HHTPFFF

**Document ID:** `TATHAM-HAT-ALGO4-EN`  
**Scope:** Equivalence-relation state machines, coordinate finder, Hat H7/H8 edge mapping, singular tilings, stars/propellers, and HHTPFFF (`aperiodic-followup`).  
**Standard:** ASD-STE100 Simplified Technical English (<= 20 words per procedure, <= 25 words per description).

---

## 1. Glossary

| Term | Definition |
| :--- | :--- |
| **Equivalence-relation recogniser** | A finite-state automaton built by merging states of a finite sample corpus using congruence rules. |
| **Coordinate finder** | An NFA traversal along a patch spanning tree that extracts all consistent combinatorial coordinates. |
| **H7/H8 edge mapping** | Rules expanding short green and long yellow directed Hat edges directly into three or five edges. |
| **Anti-hat** | Clipped clockwise outline produced when H7/H8 edge expansion is applied to a reflected Hat tile. |
| **Singular tiling** | A tiling along a degenerate pentagrid or near-symmetric boundary where a path of tiles flips state. |
| **Pentagrid** | Five families of equally spaced parallel lines offset by seventy-two degrees used to build P3 tilings. |
| **Conway worm** | A connected path of tiles that switches between two orientations while leaving surrounding tiles unchanged. |
| **Propeller and star** | Symmetrical non-Hat polygonal hole shapes invariant or scaling by nine Hats under H7/H8 expansion. |
| **HHTPFFF** | Unambiguous seven-metatile Hat substitution obtained by splitting H into two types and F into three. |

---

## 2. Equivalence-Relation Recognisers and Coordinate Finder

Pairwise edge states fail when two supertiles touch only at one shared vertex without sharing any edge.

1. Collect adjacent finite coordinate pairs from the recursive transition algorithm.
2. Build disjoint linear NFA paths from `START` to `ACCEPT` for every corpus string.
3. Merge destination states when already equivalent states read the same symbol pair.
4. Merge source states when transitions on the same symbol pair reach equivalent states.
5. Repeat with longer corpus prefixes until the Cartesian-product completeness check passes.

### 2.1 Coordinate Finder Output Modes

1. Walk a depth-first spanning tree of an unannotated patch while intersecting NFA states with the recogniser.
2. Export the resulting deterministic automaton, random matching continuations, or the shortest eventually periodic string.

---

## 3. Direct H7/H8 Substitution and the True Anti-Hat

1. Mark alternating edge orientations around each Hat perimeter with green short and yellow long types.
2. Expand every green edge into three directed edges and every yellow edge into five.
3. Observe a normal Hat expand counterclockwise to an eight-Hat cluster (`H8`, area ratio `+8`).
4. Observe a reflected Hat reverse winding and cancel one Hat (`area ratio -1`).
5. Fuse one reflected Hat with one adjacent normal Hat so the union expands to `H7`.

Cancelling backtracking spurs simplifies `54` raw edges to `42` clean `H8` edges and `14` anti-Hat edges.

---

## 4. Singular Tilings, Stars, and Propellers

In de Bruijn's pentagrids, three-way line crossings yield hexagons that resolve into flipped strips under small perturbations.  
For five lines meeting at the origin, the resulting central decagon resolves into the famous cartwheel pattern.

1. Rotate `T` (`120°`), `P` (`180°`), or `H` (`120°`) metatiles in `Z[ω]` to reveal singular Hat paths.
2. Expand exact `12`-edge propellers and `24`-edge stars using the `H7/H8` edge templates.
3. Compare HTPF, `10-Hex`, `H7/H8`, and `HHTPFFF` to trade ambiguity against transducer existence.

Splitting `F` into `F0/F1/F2` inside `HHTPFFF` resolves `(F, 5)^∞` into two unambiguous supertiles.
