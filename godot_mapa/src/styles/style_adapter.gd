class_name StyleAdapter
extends Node2D
## Clase base para adaptadores graficos intercambiables por banda de zoom.
## Todo estilo traduce `WorldChunkModel` (biomas, murallas, edificios, unidades, eventos, PvE) sin tocar `core/` ni `domain/`.

@export var style_id: String = ""
@export var style_name: String = ""

var _chunk_model: Dictionary = {}
var _bundle: Dictionary = {}
var _view_mgr: ZoomViewManager = null
var _current_zoom: float = 42.0

func sync_chunk(chunk_model: Dictionary, bundle: Dictionary, view_mgr: ZoomViewManager, zoom_scale: float) -> void:
	_chunk_model = chunk_model
	_bundle = bundle
	_view_mgr = view_mgr
	_current_zoom = zoom_scale
	_on_chunk_synced()

func set_zoom_scale(zoom_scale: float) -> void:
	_current_zoom = zoom_scale
	_on_zoom_changed(zoom_scale)

func set_view_alpha(alpha: float) -> void:
	var a: float = clampf(alpha, 0.0, 1.0)
	modulate = Color(1.0, 1.0, 1.0, a)
	visible = a > 0.005

func _on_chunk_synced() -> void:
	queue_redraw()

func _on_zoom_changed(_zoom_scale: float) -> void:
	pass

# Ganchos comunes para objetos de juego (edificios, unidades, eventos, PvE)
func sync_buildings(_buildings: Array) -> void:
	pass

func sync_units(_units: Array) -> void:
	pass

func sync_events(_events: Array) -> void:
	pass

func sync_pve_locations(_locs: Array) -> void:
	pass
