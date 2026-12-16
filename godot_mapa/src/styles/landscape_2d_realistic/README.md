# Estilo Futuro: `landscape_2d_realistic`

Espacio preparado para implementar un paquete gráfico **2D realista** para las vistas `V2_landscape`, `V3_village` y `V4_micro` (por encima de `zoom >= 98`).

## Cómo integrarlo sin modificar reglas ni dominio

1. Crear `landscape_2d_realistic_adapter.gd` heredando de [`StyleAdapter`](../style_adapter.gd) con `style_id = "landscape_2d_realistic"`.
2. Reemplazar los shaders/mallas simples por `TileMapLayer` o `Polygon2D`/`MultiMeshInstance2D` con texturas PBR 2D (`diffuse` + `normal_texture`) + luces `DirectionalLight2D` y `PointLight2D`.
3. Consumir exactamente los mismos datos de entrada (`chunk_model["kite_cells"]`, `mountains`, `rivers`, `wall_segments`, `wall_corners`, `buildings`, `units`, `events`, `pve_locations`) sin tocar `src/core/` ni `src/domain/`.
4. Registrarlo en el diccionario `_styles_by_id` de `MainController` para seleccionarlo en vivo desde el HUD o en `zoom_views_spec.json`.
