# ASD-STE100 Technical Specification: Game Map Studio v3, Rule Layers, Slot Selection, Grids L0-L4, and WebGL2

**Document ID:** `TATHAM-HAT-MAPSTUDIO-EN`  
**Scope:** Active-frontier `algo2`, `H5` pruning, layer conflicts, `hatSlot`, multi-target rules, zoom labels, `Grids L0-L4`, and `WebGL2`.  
**Standard:** ASD-STE100 Simplified Technical English (<= 20 words per procedure, <= 25 words per description).

---

## 1. Glossary

| Term | Definition |
| :--- | :--- |
| **`T0_TO_T4_CHAIN`** | Fixed five-level ancestor prefix anchoring `T0` inside `H1`, `T2`, `H3`, and `T4`. |
| **`ORIGIN_HEX_OPTIONS`** | Three real hexagons touched by the seed `T0` tile selectable as axial `[0, 0]`. |
| **`createAnchoredH5Hierarchy`** | Lazily pruned disjoint `H5` tree assigning `L0..L4` parent tags and outlines across `54,289` Hats. |
| **`createDefaultMetatileGridRules`** | Twenty pre-written grid rules (`L0..L4` by `H, T, P, F`) editable individually or per level. |
| **`createMapWebGLRenderer`** | Instanced `WebGL2` renderer drawing Hats, rule polygons, and scaled pixel-width segments in three GPU passes. |
| **`scanPatchWorms`** | Detector finding exact threefold `T-H-T` and local twofold `P-P` or threefold `H` Conway worms. |

---

## 2. Fast Frontier Expansion and Pruned H5 Tagging

1. Start `createInfiniteWalker` with `T0_TO_T4_CHAIN` and track exposed frontier tiles inside `frontierHatIds`.
2. Expand batches of thousands of tiles along the active frontier without rescanning enclosed interior Hats.
3. Call `ensureBoundsCovered` on `createAnchoredH5Hierarchy` to prune branches outside the new bounding box.
4. Select `core4`, `wingA`, or `wingB` as axial `[0, 0]` and jump to any `(q, r)`.

---

## 3. Separated Biome Rules, Grids L0-L4, and Persistence

The interface separates domain biome rules from the twenty default metatile grid outlines across five levels.

1. Edit biome rules matching `L0..L4`, `hatSlot`, chirality, `k0`/`k1`, `hex_adj_1`, vertices, edges, and labels.
2. Assign rule layer numbers (`1..99`) so higher layers override lower rules and adjust net hit counts.
3. Open the `Grids L0-L4` tab to toggle entire levels with one master checkbox per level.
4. Save changes automatically in `localStorage` (`tatham_hat_map_studio_v3`) and export/import JSON v3 backups.
5. Select multiple targets per rule and enable `alwaysShowLabel` to keep map labels readable while zooming out.

---

## 4. Instanced WebGL2 GPU Pipeline and Conway Worms

1. Upload base Hat affine transforms and instanced line segments into GPU buffers on `dataVersion` changes.
2. Cull 2D labels, point vertices, dashed outlines, and axial coordinates against `worldBounds` on every frame.
3. Switch Conway worm variants between `A`, `B`, and `C` cleanly without moving the camera.
