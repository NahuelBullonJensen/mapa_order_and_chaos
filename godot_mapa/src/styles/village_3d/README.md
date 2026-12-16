# Estilo Futuro: `village_3d` (SubViewport 3D para Zoom Cercano)

Espacio preparado para montar una vista **3D en zoom cercano** (`V3_village` >= `450 px/u` y `V4_micro` hasta `12,000 px/u`) manteniendo intactas las reglas de `core/`, el dominio de `domain/` y las vistas macro/táctica en 2D.

## Cómo integrarlo sin modificar reglas ni dominio

1. Crear `village_3d_adapter.gd` heredando de [`StyleAdapter`](../style_adapter.gd) con `style_id = "village_3d"`.
2. Instanciar un `SubViewport` con `Camera3D` sincronizada desde `ZoomViewManager` (`cam_x`, `cam_y`, `zoom_scale`) y plano mapeado a `(x - ox, 0.0, -(y - oy))`.
3. Traducir `chunk_model["kite_cells"]`, `wall_segments`, `buildings`, `units` y `pve_locations` a `MultiMeshInstance3D` / escenas `.tscn` 3D de edificios, murallas y personajes con iluminación y sombras 3D.
4. Registrar el adaptador en `MainController` para activar el modo 3D automáticamente al cruzar `V3_village` o seleccionarlo desde el selector de estilos.
