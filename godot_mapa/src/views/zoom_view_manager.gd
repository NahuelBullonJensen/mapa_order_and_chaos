class_name ZoomViewManager
extends RefCounted
## Gestor de vistas por zoom, limites exactos (cuadrado inscrito T4 .. 12000 px/u),
## origen flotante en Float64 y transicion suave en zoom = 98 (Mapa Tactico <-> Paisaje).

var spec: Dictionary = {}
var landscape_threshold: float = 98.0
var transition_min: float = 90.0
var transition_max: float = 106.0
var views: Array = []
var styles: Dictionary = {}
var style_override_by_view: Dictionary = {}

var cam_x: float = 0.0
var cam_y: float = 0.0
var zoom_scale: float = 42.0
var render_origin: Array = [0.0, 0.0]

func _init(spec_dict: Dictionary = {}) -> void:
	if not spec_dict.is_empty():
		load_from_dict(spec_dict)

static func load_from_json_file(path: String = "res://data/zoom_views_spec.json") -> ZoomViewManager:
	var mgr := ZoomViewManager.new()
	if not FileAccess.file_exists(path):
		return mgr
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
	if typeof(parsed) == TYPE_DICTIONARY:
		mgr.load_from_dict(parsed)
	return mgr

func load_from_dict(data: Dictionary) -> void:
	spec = data.duplicate(true)
	landscape_threshold = float(data.get("landscape_threshold", 98.0))
	var tb: Array = data.get("transition_band", [90.0, 106.0])
	if tb.size() >= 2:
		transition_min = float(tb[0])
		transition_max = float(tb[1])
	views = data.get("views", [])
	styles.clear()
	for s in data.get("styles", []):
		styles[String(s["id"])] = s
	style_override_by_view.clear()
	for v in views:
		style_override_by_view[String(v["id"])] = String(v.get("default_style", "tactical_clean"))

func smoothstep_band(edge0: float, edge1: float, x: float) -> float:
	if edge1 <= edge0:
		return 1.0 if x >= edge1 else 0.0
	var t: float = clampf((x - edge0) / (edge1 - edge0), 0.0, 1.0)
	return t * t * (3.0 - 2.0 * t)

func get_blend_weights(scale_val: float = -1.0) -> Dictionary:
	var s: float = zoom_scale if scale_val < 0.0 else scale_val
	var t_land: float = smoothstep_band(transition_min, transition_max, s)
	return {
		"tactical_alpha": 1.0 - t_land,
		"landscape_alpha": t_land,
		"is_landscape_dominant": s >= landscape_threshold,
		"band": get_active_view_band(s)
	}

func get_active_view_band(scale_val: float = -1.0) -> Dictionary:
	var s: float = zoom_scale if scale_val < 0.0 else scale_val
	if views.is_empty():
		return {"id": "V1_tactical" if s < landscape_threshold else "V2_landscape", "name": "Vista"}
	for v in views:
		var max_z: float = float(v.get("max_zoom", 12000.0))
		var min_v: Variant = v.get("min_zoom", 0.0)
		var min_z: float = 0.0 if typeof(min_v) == TYPE_STRING else float(min_v)
		if s >= min_z and s < max_z:
			return v
	return views[views.size() - 1]

func set_view_style(view_id: String, style_id: String) -> void:
	if styles.has(style_id):
		style_override_by_view[view_id] = style_id

func get_view_style(view_id: String) -> String:
	return String(style_override_by_view.get(view_id, "landscape_2d_simple"))

func clamp_camera(vp_w: float, vp_h: float) -> void:
	var lim: Dictionary = WorldStreaming.compute_zoom_limits(vp_w, vp_h)
	zoom_scale = clampf(zoom_scale, float(lim["minScale"]), float(lim["maxScale"]))
	var max_range: float = 300000.0
	cam_x = clampf(cam_x, -max_range, max_range)
	cam_y = clampf(cam_y, -max_range, max_range)

func get_viewport_world_bounds(vp_w: float, vp_h: float) -> Dictionary:
	var hw: float = (maxf(100.0, vp_w) * 0.5) / maxf(0.1, zoom_scale)
	var hh: float = (maxf(100.0, vp_h) * 0.5) / maxf(0.1, zoom_scale)
	return {
		"minX": cam_x - hw,
		"maxX": cam_x + hw,
		"minY": cam_y - hh,
		"maxY": cam_y + hh
	}

func update_floating_origin() -> bool:
	var max_delta: float = clampf(6000.0 / maxf(1.0, zoom_scale), 2.0, 120.0)
	var dx: float = cam_x - float(render_origin[0])
	var dy: float = cam_y - float(render_origin[1])
	if sqrt(dx * dx + dy * dy) > max_delta:
		render_origin = [cam_x, cam_y]
		return true
	return false

func world_to_godot(wx: float, wy: float) -> Vector2:
	return Vector2(float(wx - float(render_origin[0])), float(-(wy - float(render_origin[1]))))

func screen_to_world(sx: float, sy: float, vp_w: float, vp_h: float) -> Array:
	return [
		cam_x + (sx - vp_w * 0.5) / zoom_scale,
		cam_y + (vp_h * 0.5 - sy) / zoom_scale
	]
