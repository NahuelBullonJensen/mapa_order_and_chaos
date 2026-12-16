# Godot 4 — Mapa del Juego (`godot_mapa/`)

Proyecto Godot **4.8** desacoplado por capas para renderizar el paisaje procedural de **Order & Chaos** a partir del streaming infinito de **The Hat** (`Algoritmo 2`) + **Gusano Global 3× (Variante A)** + **Reglas JSON v3**.

---

## Arquitectura por Carpetas

- **`src/core/`** (sin nodos ni lógica visual):
  - `eisenstein_grid.gd`: aritmética exacta `Z[ω]`, `D6 × Z²` y micro-grilla `1/16` de kite.
  - `htpf_infinite.gd`: jerarquía infinita `T₀ ⊂ H₁ ⊂ T₂ ⊂ … ⊂ T₁₂` y cuadrado inscrito `T₄`.
  - `rules_evaluator.gd`: evaluador JSON v3 por capas (`1..99`, `hatSlot`, multi-objetivo).
  - `world_streaming.gd`: streaming por ventana con caché LRU (`16` bloques) y Gusano Global 3× (Variante A `0°`).
- **`src/domain/`** (entidades lógicas compartidas):
  - `catalog_registry.gd`: catálogo de **biomas**, **murallas**, **edificios**, **unidades**, **eventos** y **lugares PvE** (`data/domain_catalog.json`).
  - `world_chunk_model.gd`: convierte ventanas en `kite_cells` (con **`meadow_default`** para cometas libres, `sea_worm` en el Gusano A, `meadow` `k0`, `forest` `k1`), **montañas**, **ríos procedurales** y **murallas resueltas por capa** en bordes externos.
- **`src/views/`** (`zoom_views_spec.json` + `zoom_view_manager.gd`):
  - Limita Zoom Out al `96%` del cuadrado inscrito de `T₄` y Zoom In hasta `12,000 px/u`.
  - Controla el corte en **`zoom = 98`** con *crossfade* suave (`90..106 px/u`) entre Vista Táctica y Vista Paisaje.
- **`src/styles/`** (adaptadores gráficos intercambiables por vista):
  - `tactical_clean/`: vista táctica esquemática (`zoom < 98`).
  - `landscape_2d_simple/`: paisaje procedural (`zoom >= 98`) con shaders en coordenadas del mundo, árboles `MultiMeshInstance2D`, montañas sombreadas, Mar sobre el Gusano, ríos Chaikin y 4 murallas (`Ciudad Bárbara`, `Ciudad Imperial`, `Reino Bárbaro`, `Capital Imperial` en `T₀ (0,0)`).
  - `landscape_2d_realistic/` y `village_3d/`: espacios documentados para futuros estilos 2D realista y 3D en zoom cercano.

---

## Pruebas Automatizadas (Godot Headless)

```powershell
& "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\GodotEngine.GodotEngine_Microsoft.Winget.Source_8wekyb3d8bbwe\Godot_v4.8-stable_win64_console.exe" --headless --path godot_mapa -s res://tests/test_world_core.gd
```
