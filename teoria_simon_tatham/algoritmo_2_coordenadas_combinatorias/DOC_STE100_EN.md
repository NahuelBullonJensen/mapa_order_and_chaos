# Algorithm 2 Specification (ASD-STE100)

This document specifies Algorithm 2 from Simon Tatham for The Hat tiling. Algorithm 2 identifies every tile by combinatorial coordinates and creates missing upper ancestors on demand.

## 1. Approved Technical Glossary

Each technical term in this document has one fixed meaning.

| Category | Term | Fixed Meaning |
| :--- | :--- | :--- |
| Technical Noun | `CombCoord` | Discrete index sequence `{ kiteIdx, hatIdx, slots, kinds }` |
| Technical Noun | `Kitemap` | Lookup table mapping edge steps inside a level-1 `Metatile` |
| Technical Noun | `Metamap` | Rewrite table mapping equivalent slots inside a level-2 `Metatile` |
| Technical Noun | `SharedRoot` | Global chain of upper `Metatile` ancestors invented on demand |
| Technical Noun | `AliasCoord` | Alternative valid `CombCoord` for one physical border tile |
| Technical Noun | `StepTrace` | Structured log recording every lookup and invented parent |
| Technical Verb | `Rewrite` | Replace two adjacent indices in `CombCoord` using `Metamap` |
| Technical Verb | `Invent` | Append a consistent random parent to `SharedRoot` |
| Technical Verb | `Extend` | Copy levels from `SharedRoot` onto a shorter `CombCoord` |
| Technical Verb | `Step` | Move from one `Kite` across an edge to its neighbor |

## 2. Overlapping Child Rules (`algo2-tables.js`)

Unlike Algorithm 1, Algorithm 2 expands every `Metatile` into an overlapping cluster of child tiles.

1. Extract interior overlapping children from level-1 inside level-3 and level-2 inside level-4.
2. Sort children canonically in the local frame of each parent `Metatile`.
3. Verify identical child type sequences across substitution levels:
   * `H` (13 children): `FFPFHHFTPHPFF`
   * `T` (7 children): `PFFHPPF`
   * `P` (11 children): `PFFFHPHFFFP`
   * `F` (11 children): `FFFFHPHFFFP`

## 3. Lookup Tables (`Kitemap` and `Metamap`)

The `algo2-tables.js` file builds two immutable tables once at startup using exact integer `Z[omega]` arithmetic.

### 3.1 `Kitemap` Construction

1. Place every level-0 child and its `HatTile` children inside each order-1 `Metatile` (`H`, `T`, `P`, `F`).
2. Assign each world `Kite` cell to its first enclosing `(m0Idx, hatIdx, kiteIdx)`.
3. For each `(m0Idx, hatIdx, kiteIdx)` and edge `0..3`, compute the adjacent world `Kite`.
4. If the adjacent `Kite` lies inside the same order-1 `Metatile`, store `{ m0Idx, hatIdx, kiteIdx, deltaXf }`.
5. If the adjacent `Kite` lies outside the order-1 `Metatile`, store `null`.

Here, `deltaXf` shifts the drawing frame only. The neighbor search never reads `(x, y)` coordinates.

### 3.2 `Metamap` Construction

Because order-1 children overlap, one physical order-0 `Metatile` can sit inside multiple order-1 parents inside an order-2 `Metatile`.

1. Expand each order-2 `Metatile` (`H`, `T`, `P`, `F`) by two levels into pairs `(i1, i0)`.
2. Group all `(i1, i0)` pairs that share the same `(kind, GridTransform)` key.
3. For each `(i1, i0)` key, store the list of all equivalent sibling pairs `[altI1, altI0]`.

### 3.3 Parent Weights

Build `parentChoices[childKind]` from valid parent-child slots weighted by stationary `HTPF` eigenvector frequencies.

## 4. Combinatorial Coordinate Inspector (`createCoordinatePatch`)

Chapter 3 uses `createCoordinatePatch` to explore hierarchical paths `[level_k, ..., level_0, hat]` before introducing infinite traversal.

1. Assign each `HatTile` in a multi-level patch its canonical ancestor chain and polygon stack.
2. Compute equivalent `AliasCoord` paths on border tiles where overlapping expansions meet.
3. Allow direct mutation of any index in the coordinate array.
4. Clamp lower-level indices when a parent edit changes the child `Metatile` type.

## 5. Infinite Walker Algorithm (`createInfiniteWalker`)

The walker starts with one single `HatTile` at the origin and an initial `SharedRoot` of length 1.

### 5.1 Extending Coordinates Lazily (`Extend` and `Invent`)

1. Receive a target query depth `level`.
2. While `SharedRoot.length <= level`, read the current top type `topKind`.
3. Pick one random parent `{ parentKind, slotIdx }` from `parentChoices[topKind]` using the seeded `PRNG`.
4. Set `parentSlot = slotIdx` on the current top entry and push `{ kind: parentKind }` onto `SharedRoot`.
5. Record an `Invent` event in `StepTrace`.
6. Copy missing upper `slots` and `kinds` from `SharedRoot` onto `CombCoord`.

### 5.2 Stepping Across an Edge (`Step`)

1. Start an iterative-deepening loop with `maxLevel` from `1` to `24`.
2. Call `Extend` to ensure `CombCoord` reaches `maxLevel`.
3. Query `Kitemap` at `[cur.kinds[1]][cur.slots[0], cur.hatIdx, cur.kiteIdx][edge]`.
4. If `Kitemap` returns a hit, update `slots[0]`, `kinds[0]`, `hatIdx`, and `kiteIdx`, then return the neighbor.
5. Otherwise, iterate level `lv` from `2` to `maxLevel` and query `Metamap` at `(cur.slots[lv-1], cur.slots[lv-2])`.
6. For each equivalent pair `[nHigh, nLow]`, `Rewrite` `CombCoord`, record the rewrite in `StepTrace`, and recurse.
7. Skip coordinate prefixes already present in the cycle-prevention `visited` set.

### 5.3 Infinite Viewport Filling

When the user pans the canvas, `fillViewport` runs a breadth-first search across exposed `HatTile` boundary edges inside the visible rectangle.

## 6. Interactive View Component (`algo2-view.js`)

The `algo2-view.js` module builds two interactive views from `common/canvas-renderer.js` and `algo2-engine.js`.

1. Call `mountCoordinateInspector(container)` for Chapter 3 to highlight ancestor chains and edit path indices live.
2. Call `mountInfiniteWalker(container)` for Chapter 5 to click neighbor edges, trigger `Invent` events, and pan continuously across the infinite plane.
