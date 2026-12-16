# ASD-STE100 Technical Specification: Streaming Game Map Engine and Viewport

**Document ID:** `OAC-GAMEMAP-EN`  
**Scope:** Infinite `T0..T12` streaming, Global 3x Worm Variant A, `T4` inscribed square zoom out, `1/16` kite zoom in, and checkpoints.  
**Standard:** ASD-STE100 Simplified Technical English (<= 20 words per procedure, <= 25 words per description).

---

## 1. Glossary

| Term | Definition |
| :--- | :--- |
| **`T4_INSCRIBED_SQUARE`** | Largest axis-aligned square strictly inside the anchored `T4` metatile locking maximum zoom out. |
| **`computeZoomLimits`** | Calculator setting `minScale` inside `0.96 * T4_INSCRIBED_SQUARE.side` and `maxScale` at `12000`. |
| **`computeGlobalWormAKeys`** | Classifier detecting Global 3x `T-H-T` Variant A corridor tiles using rotated `R240` lookups. |
| **`createStreamingWorldSession`** | Windowed streaming controller loading visible tiles inside a 16-entry spatial LRU cache. |
| **`createFloatingWebGLRenderer`** | GPU `WebGL2` renderer subtracting `Float64` render origin before `Float32` buffer uploads. |
| **`createCheckpointsStore`** | Persistent table storing named axial coordinates, zoom levels, and JSON backups. |

---

## 2. Streaming Window, Zoom Bounds, and Coordinates

1. Initialize `createStreamingWorldSession` with anchored `T0 < H1 < T2 < ... < T12` hierarchy.
2. Clamp zoom between `minScale` inside `T4` and `12000` pixels per world unit.
3. Recompute visible Hats, `1/16` kite micro-cells, and JSON v3 rules when panning outside margin.
4. Load exported JSON v3 rules from `teoria_simon_tatham` and manage persistent coordinate checkpoints.
