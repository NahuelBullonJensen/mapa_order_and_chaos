# ASD-STE100 Technical Specification: Algorithm Comparison, Use-Case Recipes, and Parallel Arena

**Document ID:** `TATHAM-HAT-COMPARADOR-EN`  
**Scope:** Comparative algorithm profiles (`algo1..4`), task selection recipes, synchronized parallel execution (`createParallelArena`), real benchmarks, and `mountParallelComparatorLab`.  
**Standard:** ASD-STE100 Simplified Technical English (<= 20 words per procedure, <= 25 words per description).

---

## 1. Glossary

| Term | Definition |
| :--- | :--- |
| **`ALGORITHM_PROFILES`** | Structured metadata comparing complexity, memory, precomputation cost, recommended system, limits, and best uses across all five approaches. |
| **`USE_CASE_RECIPES`** | Seven concrete application tasks mapped to the optimal primary algorithm, backup algorithm, metatile system, and arena preset. |
| **`createParallelArena`** | Synchronized multi-engine runner stepping `algo1`, `algo2`, `algo3`, and `algo4` in lockstep toward a shared target Hat count. |
| **`runComparativeBenchmark`** | Automated multi-target execution measuring real steps, steps per Hat, extra work metrics, and elapsed milliseconds. |
| **`mountParallelComparatorLab`** | Interactive Chapter 15 interface hosting the use-case selector, 2x2 live viewports, SVG step-tile curves, and benchmark table. |

---

## 2. Algorithm Selection and Trade-Offs

Each algorithm solves a different geometric or combinatorial problem for `The Hat` tiling.  
No single method wins on every engineering constraint simultaneously.

1. Choose `algo1` when rendering a finite poster or static SVG texture inside a fixed viewport.
2. Choose `algo2` when streaming an unbounded interactive map or game world with continuous pan.
3. Choose `algo3` 4-coloring when a puzzle game or planar graph requires zero adjacent same-color Hats.
4. Choose `algo3` deterministic FST (`10-Hex` or `HHTPFFF`) when crossing infinite walls in bounded memory.
5. Choose `algo4` Union-Find and NFA finder when recovering combinatorial coordinates from an unlabeled patch.
6. Choose `algo4` direct `H7/H8` edges when studying exact `ℂ²` outlines, anti-Hats, or star-propeller families.

---

## 3. Parallel Arena (`createParallelArena`) and Benchmark (`runComparativeBenchmark`)

The parallel arena runs four independent engines side by side against the same target tile count.

1. Step `algo1` top-down from a pruned random root until drawn visible Hats reach `targetHats`.
2. Step `algo2` bottom-up across exposed boundary edges by invoking `kitemap`, `metamap`, and lazy parent invention.
3. Step `algo3` across the four-colored anchored wall expansion `F2` while running valid transitions on the complete P2 FST.
4. Step `algo4` edge by edge along green and yellow `H7/H8` outlines while cancelling spurs and anti-Hat area.
5. Record per-tick tile counts so `mountParallelComparatorLab` plots real-time `Hats vs Steps` SVG polylines.
6. Run `runComparativeBenchmark` across `16`, `32`, and `60` Hats to inspect scaling behavior empirically.

---

## 4. UI Safety and Viewport Preservation (`mountParallelComparatorLab`)

1. Construct all four lane viewports strictly through `renderer.createViewport` with `onRender` and `onClickWorld`.
2. Preserve each viewport camera center and scale across `+1 Paso`, `Auto`, and `Teselas vs Antiteselas` updates.
3. Permit manual edge clicks directly on the `algo2` canvas to steer the combinatorial walker interactively.
