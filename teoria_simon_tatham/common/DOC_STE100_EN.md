# Common Module Specification (ASD-STE100)

This document specifies the shared geometry, color palette, pseudo-random generator, and 2D renderer for The Hat tiling. All algorithms in this project use this common module.

## 1. Approved Technical Glossary

Each technical term in this document has one fixed meaning.

| Category | Term | Fixed Meaning |
| :--- | :--- | :--- |
| Technical Noun | `EisensteinPair` | Integer pair `[a, b]` that represents `a + b * omega` |
| Technical Noun | `GridTransform` | Exact integer isometry `{ rot, refl, tx, ty }` in `D6 x Z^2` |
| Technical Noun | `Kite` | Basic quadrilateral unit of the `[3.4.6.4]` grid |
| Technical Noun | `HatTile` | Aperiodic monotile made from eight connected `Kite` units |
| Technical Noun | `Metatile` | Hierarchical cluster of type `H`, `T`, `P`, or `F` |
| Technical Noun | `PRNG` | Deterministic pseudo-random number generator initialized with a seed |
| Technical Noun | `Viewport` | Rectangular camera window on the 2D canvas |
| Technical Verb | `Apply` | Compute the output point of a `GridTransform` |
| Technical Verb | `Compose` | Combine two `GridTransform` values into one transform |
| Technical Verb | `Invert` | Compute the reverse `GridTransform` |
| Technical Verb | `Render` | Draw geometric shapes and grids on a canvas |
| Technical Verb | `Project` | Convert an `EisensteinPair` to Cartesian coordinates `(x, y)` |

## 2. Architecture and Constraints

The common module runs in web browsers without an HTTP server (`file:///`) and in Node.js. It avoids ES module syntax, network `fetch` calls, WebGL shaders, and WebAssembly binaries.

All files attach their public functions to the global namespace `window.TathamHat`. When Node.js loads a file, the file also exports its functions through `module.exports`.

## 3. Pseudo-Random Number Generator (`prng.js`)

The `prng.js` file provides reproducible random numbers through the Mulberry32 algorithm.

* `TathamHat.prng.create(seed)`: Creates a `PRNG` object from an integer or string seed.
* `nextFloat()`: Returns a floating-point number in `[0, 1)`.
* `nextInt(max)`: Returns an integer from `0` to `max - 1`.
* `pickWeighted(items, weightFn)`: Selects one item using weights from `weightFn`.
* `hashString(text)`: Converts a text string to a 32-bit unsigned integer.

## 4. Shared Color Palette (`palette.js`)

The `palette.js` file defines one color system for all chapters and algorithms.

| Element | Rule | Hex Value |
| :--- | :--- | :--- |
| Standard `HatTile` in `H` | Regular orientation | `#9ca3af` |
| Reflected `HatTile` in `H` | Anti-hat orientation | `#2563eb` |
| `HatTile` in `T` | Single triangle cluster | `#f8fafc` |
| `HatTile` in `P` | Parallelogram cluster | `#eab308` |
| `HatTile` in `F` | Pentagon cluster | `#b47842` |
| `Metatile` Grid Level 0 | Base cluster outline | `#94a3b8` |
| `Metatile` Grid Level 1 | First-order outline | `#ff2ec4` |
| `Metatile` Grid Level 2 | Second-order outline | `#00e5ff` |
| `Metatile` Grid Level 3 | Third-order outline | `#22e55c` |
| `Metatile` Grid Level 4 | Fourth-order outline | `#ffe600` |

The palette also stores line styles for the hexagonal grid, the `Kite` grid, pruned regions, and clickable neighbor edges.

## 5. Exact Eisenstein Lattice and Hex-Kite Grid (`hex-kite-grid.js`)

The `hex-kite-grid.js` file prevents floating-point drift during geometric computations. It uses exact integer coordinates on the lattice `Z[omega]`. Here, `omega = 0.5 + i * sqrt(3) / 2`.

### 5.1 Coordinate Rules

1. Represent every grid vertex as an integer `EisensteinPair` `[a, b]`.
2. Rotate a vector 60 degrees counterclockwise with `rot60([a, b]) = [-b, a + b]`.
3. Reflect a vector across the horizontal axis with `reflX([a, b]) = [a + b, -b]`.
4. Project an `EisensteinPair` to Cartesian pixels only at render time: `x = a + 0.5 * b` and `y = (sqrt(3) / 2) * b`.

### 5.2 Exact Group Operations (`D6 x Z^2`)

A `GridTransform` stores four integers: `rot` in `0..5`, `refl` in `0..1`, `tx`, and `ty`.

1. Call `applyTransform(xf, point)` to reflect first when `xf.refl == 1`, rotate `xf.rot` times, and add `[tx, ty]`.
2. Call `composeTransform(a, b)` to compute the transform that applies `b` first and `a` second.
3. Call `invertTransform(a)` to reverse rotation, reflection, and translation without division or rounding.

### 5.3 `[3.4.6.4]` Hexagon and Kite Grid

Hexagon centers lie on integer vectors `C(q, r) = (4*q + 2*r, -2*q + 2*r)`. Each hexagon contains six `Kite` cells indexed by sector `s` from `0` to `5`.

1. Compute the four corners of `Kite` `(ca, cb, s)` from the hexagon center, adjacent edge midpoints, and outer hexagon corner.
2. Index the four edges of a `Kite` from `0` to `3` in counterclockwise order.
3. Edges `0` and `3` step to sectors `(s + 5) % 6` and `(s + 1) % 6` inside the same hexagon.
4. Edges `1` and `2` cross into an adjacent hexagon center along offset vectors `DIRS`.
5. Call `getVisibleHexagons(bounds)` and `getVisibleKites(bounds)` to generate grid lines inside the visible `Viewport`.

## 6. The Hat Monotile and HTPF Substitution (`htpf-system.js`)

A canonical `HatTile` has 13 polygon vertices at integer lattice coordinates and covers eight `Kite` cells.

```text
HAT_HX = [0, -1, 0, 2, 2, 4, 5, 4, 3, 2, 0, 0, -1]
HAT_HY = [0, -1, -2, -2, -1, -2, -1, 0, 0, 2, 3, 2, 2]
```

Eight `Kite` cells form the `HatTile`: `(0,0,4)`, `(0,0,5)`, `(4,-2,1)`, `(4,-2,2)`, `(2,2,4)`, `(2,2,3)`, `(0,0,0)`, and `(0,0,1)`.

### 6.1 Unrecentered Metatile Hierarchy

Base Level-0 outlines (`H`, `T`, `P`, `F`) sit on scale-2x lattice coordinates. When the substitution rules build higher levels, the module keeps all outlines unrecentered.

Because outlines stay unrecentered, every child transform converts cleanly into an exact integer `GridTransform`. The system provides two child representations:

1. **Disjoint Partition**: `H` has 10 children, `T` has 1 child, `P` has 5 children, and `F` has 6 children.
2. **Overlapping Expansion**: `H` has 13 children, `T` has 7 children, `P` has 11 children, and `F` has 11 children.

The disjoint partition avoids duplicate tiles during top-down rendering in Algorithm 1. The overlapping expansion supports neighbor transitions in Algorithm 2.

### 6.2 Safe Bounding Circles

Each metatile node stores a bounding circle `(cx, cy, radius)` plus the maximum protrusion distance of leaf `HatTile` polygons. This conservative bound guarantees that pruning never discards a visible `HatTile`.

## 7. HiDPI Canvas Renderer (`canvas-renderer.js`)

The `canvas-renderer.js` file manages 2D canvas drawing and pointer input.

1. Observe canvas resize events and scale the backing bitmap by `window.devicePixelRatio`.
2. Support pointer drag for pan and mouse wheel for cursor-centered zoom.
3. Expose `worldToScreen(pt)` and `screenToWorld(pt)` coordinate conversions.
4. Expose `drawHexGrid`, `drawKiteGrid`, `drawHat`, `drawMetatileOutline`, `drawViewportBox`, and `drawPruningBound`.
5. Keep all mathematical state outside the renderer so each algorithm module controls its own scene data.
