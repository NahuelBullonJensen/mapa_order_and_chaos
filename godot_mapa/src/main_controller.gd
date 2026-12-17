class_name MainController
extends Node2D
## Controlador principal de Mapa del Juego en Godot 4:
## Conecta WorldStreaming + WorldChunkModel + ZoomViewManager + StyleAdapters + HUD.

var session: WorldStreaming.StreamingSession = null
var catalog: CatalogRegistry = null
var view_mgr: ZoomViewManager = null
var current_bundle: Dictionary = {}
var current_chunk_model: Dictionary = {}

var camera: Camera2D = null
var styles_root: Node2D = null
var styles_by_id: Dictionary = {}
var active_tactical_adapter: StyleAdapter = null
var active_landscape_adapter: StyleAdapter = null

var _hud_layer: CanvasLayer = null
var _lbl_status: Label = null
var _edit_q: LineEdit = null
var _edit_r: LineEdit = null
var _edit_zoom: LineEdit = null
var _opt_checkpoints: OptionButton = null
var _opt_landscape_style: OptionButton = null

var _checkpoints: Array = []
var _is_panning: bool = false
var _last_mouse_pos: Vector2 = Vector2.ZERO
var _mouse_world_pos: Array = [0.0, 0.0]

var _is_initialized: bool = false
const CHECKPOINTS_PATH: String = "user://checkpoints.json"

func _ready() -> void:
	if _is_initialized:
		return
	_is_initialized = true
	_init_world_systems()
	_init_scene_nodes()
	_load_checkpoints()
	_build_hud()
	update_world(true)

func _init_world_systems() -> void:
	var rules_text: String = FileAccess.get_file_as_string("res://data/world_rules.json")
	var rules_parsed: Variant = JSON.parse_string(rules_text)
	var rules_dict: Dictionary = rules_parsed if typeof(rules_parsed) == TYPE_DICTIONARY else {}
	session = WorldStreaming.StreamingSession.new(rules_dict, "core4", 16)
	catalog = CatalogRegistry.load_from_json_file("res://data/domain_catalog.json")
	view_mgr = ZoomViewManager.load_from_json_file("res://data/zoom_views_spec.json")
	view_mgr.zoom_scale = 48.0

func _init_scene_nodes() -> void:
	camera = Camera2D.new()
	camera.name = "MapCamera"
	add_child(camera)
	if camera.is_inside_tree():
		camera.make_current()

	styles_root = Node2D.new()
	styles_root.name = "StylesRoot"
	add_child(styles_root)

	var tac := TacticalStyleAdapter.new()
	tac.name = "StyleTacticalClean"
	styles_root.add_child(tac)
	styles_by_id["tactical_clean"] = tac

	var land := Landscape2DSimpleAdapter.new()
	land.name = "StyleLandscape2DSimple"
	styles_root.add_child(land)
	styles_by_id["landscape_2d_simple"] = land

	var land_real_script: GDScript = load("res://src/styles/landscape_2d_realistic/landscape_2d_realistic_adapter.gd")
	var land_real: StyleAdapter = land_real_script.new()
	land_real.name = "StyleLandscape2DRealistic"
	land_real.visible = false
	styles_root.add_child(land_real)
	styles_by_id["landscape_2d_realistic"] = land_real

	active_tactical_adapter = tac
	active_landscape_adapter = land_real
	land.visible = false

func set_landscape_style(style_key: String) -> void:
	if not styles_by_id.has(style_key):
		return
	var next_ad: StyleAdapter = styles_by_id[style_key]
	if next_ad == active_landscape_adapter:
		return
	if active_landscape_adapter != null:
		active_landscape_adapter.visible = false
	active_landscape_adapter = next_ad
	if not current_chunk_model.is_empty():
		active_landscape_adapter.sync_chunk(current_chunk_model, current_bundle, view_mgr, view_mgr.zoom_scale)
	_apply_view_blend()

func _get_viewport_size_safe() -> Vector2:
	var vp: Viewport = get_viewport()
	if vp != null:
		var r: Rect2 = vp.get_visible_rect()
		if r.size.x > 40.0 and r.size.y > 40.0:
			return r.size
	return Vector2(1280.0, 720.0)

func update_world(force_sync: bool = false) -> void:
	var vp_sz: Vector2 = _get_viewport_size_safe()
	view_mgr.clamp_camera(vp_sz.x, vp_sz.y)

	var origin_shifted: bool = view_mgr.update_floating_origin()
	var view_bounds: Dictionary = view_mgr.get_viewport_world_bounds(vp_sz.x, vp_sz.y)
	var stream_res: Dictionary = session.update_for_viewport(view_bounds, false)
	current_bundle = stream_res["bundle"]

	var need_rebuild_model: bool = force_sync or bool(stream_res["updated"]) or current_chunk_model.is_empty()
	if need_rebuild_model:
		current_chunk_model = WorldChunkModel.build_from_bundle(current_bundle, catalog)

	if need_rebuild_model or origin_shifted:
		if active_tactical_adapter != null:
			active_tactical_adapter.sync_chunk(current_chunk_model, current_bundle, view_mgr, view_mgr.zoom_scale)
		if active_landscape_adapter != null:
			active_landscape_adapter.sync_chunk(current_chunk_model, current_bundle, view_mgr, view_mgr.zoom_scale)

	camera.position = view_mgr.world_to_godot(view_mgr.cam_x, view_mgr.cam_y)
	camera.zoom = Vector2(view_mgr.zoom_scale, view_mgr.zoom_scale)

	_apply_view_blend()
	_refresh_hud()

func _apply_view_blend() -> void:
	var blend: Dictionary = view_mgr.get_blend_weights()
	var tac_a: float = float(blend["tactical_alpha"])
	var land_a: float = float(blend["landscape_alpha"])

	if active_tactical_adapter != null:
		active_tactical_adapter.set_zoom_scale(view_mgr.zoom_scale)
		active_tactical_adapter.set_view_alpha(tac_a)
	if active_landscape_adapter != null:
		active_landscape_adapter.set_zoom_scale(view_mgr.zoom_scale)
		active_landscape_adapter.set_view_alpha(land_a)

func jump_to_axial(q: int, r: int, new_scale: float = -1.0) -> void:
	var xy: Array = WorldStreaming.axial_to_world_xy(q, r, session.origin_id)
	view_mgr.cam_x = float(xy[0])
	view_mgr.cam_y = float(xy[1])
	if new_scale > 0.0:
		view_mgr.zoom_scale = new_scale
	update_world(false)

func _set_preset_scale(mode: String) -> void:
	var vp_sz: Vector2 = _get_viewport_size_safe()
	var lim: Dictionary = WorldStreaming.compute_zoom_limits(vp_sz.x, vp_sz.y)
	if mode == "t4_min":
		view_mgr.zoom_scale = float(lim["minScale"])
	elif mode == "tactical":
		view_mgr.zoom_scale = 48.0
	elif mode == "cutoff_98":
		view_mgr.zoom_scale = 98.0
	elif mode == "landscape":
		view_mgr.zoom_scale = 180.0
	elif mode == "village":
		view_mgr.zoom_scale = 2200.0
	update_world(false)

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		var mb: InputEventMouseButton = event
		if mb.button_index == MOUSE_BUTTON_LEFT or mb.button_index == MOUSE_BUTTON_MIDDLE:
			_is_panning = mb.pressed
			_last_mouse_pos = mb.position
		elif mb.pressed and (mb.button_index == MOUSE_BUTTON_WHEEL_UP or mb.button_index == MOUSE_BUTTON_WHEEL_DOWN):
			var vp_sz: Vector2 = _get_viewport_size_safe()
			var before: Array = view_mgr.screen_to_world(mb.position.x, mb.position.y, vp_sz.x, vp_sz.y)
			var factor: float = 1.15 if mb.button_index == MOUSE_BUTTON_WHEEL_UP else (1.0 / 1.15)
			view_mgr.zoom_scale *= factor
			view_mgr.clamp_camera(vp_sz.x, vp_sz.y)
			view_mgr.cam_x = float(before[0]) - (mb.position.x - vp_sz.x * 0.5) / view_mgr.zoom_scale
			view_mgr.cam_y = float(before[1]) - (vp_sz.y * 0.5 - mb.position.y) / view_mgr.zoom_scale
			update_world(false)
	elif event is InputEventMouseMotion:
		var mm: InputEventMouseMotion = event
		var vp_sz2: Vector2 = _get_viewport_size_safe()
		if _is_panning:
			var delta: Vector2 = mm.position - _last_mouse_pos
			_last_mouse_pos = mm.position
			view_mgr.cam_x -= delta.x / view_mgr.zoom_scale
			view_mgr.cam_y += delta.y / view_mgr.zoom_scale
			update_world(false)
		else:
			_mouse_world_pos = view_mgr.screen_to_world(mm.position.x, mm.position.y, vp_sz2.x, vp_sz2.y)
			_refresh_hud()

func _process(delta: float) -> void:
	if DisplayServer.get_name() == "headless":
		return
	var focus_owner: Control = get_viewport().gui_get_focus_owner()
	if focus_owner is LineEdit:
		return
	var move_x: float = 0.0
	var move_y: float = 0.0
	if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT):
		move_x -= 1.0
	if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT):
		move_x += 1.0
	if Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP):
		move_y += 1.0
	if Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN):
		move_y -= 1.0
	if move_x != 0.0 or move_y != 0.0:
		var spd: float = (420.0 * delta) / maxf(1.0, view_mgr.zoom_scale)
		view_mgr.cam_x += move_x * spd
		view_mgr.cam_y += move_y * spd
		update_world(false)

func _build_hud() -> void:
	if DisplayServer.get_name() == "headless":
		return
	_hud_layer = CanvasLayer.new()
	_hud_layer.name = "GameMapHUD"
	add_child(_hud_layer)

	var top_panel := PanelContainer.new()
	top_panel.position = Vector2(10, 10)
	var stylebox := StyleBoxFlat.new()
	stylebox.bg_color = Color(0.04, 0.06, 0.09, 0.88)
	stylebox.border_color = Color(0.22, 0.74, 0.97, 0.35)
	stylebox.set_border_width_all(1)
	stylebox.set_corner_radius_all(8)
	stylebox.content_margin_left = 10
	stylebox.content_margin_right = 10
	stylebox.content_margin_top = 8
	stylebox.content_margin_bottom = 8
	top_panel.add_theme_stylebox_override("panel", stylebox)
	_hud_layer.add_child(top_panel)

	var vbox := VBoxContainer.new()
	vbox.add_theme_constant_override("separation", 6)
	top_panel.add_child(vbox)

	_lbl_status = Label.new()
	_lbl_status.add_theme_font_size_override("font_size", 13)
	_lbl_status.add_theme_color_override("font_color", Color("#bae6fd"))
	vbox.add_child(_lbl_status)

	var row_jump := HBoxContainer.new()
	row_jump.add_theme_constant_override("separation", 6)
	vbox.add_child(row_jump)

	_edit_q = _add_labeled_input(row_jump, "q:", "0", 56)
	_edit_r = _add_labeled_input(row_jump, "r:", "0", 56)
	_edit_zoom = _add_labeled_input(row_jump, "Zoom:", "48", 68)

	var btn_go := Button.new()
	btn_go.text = "Ir"
	btn_go.pressed.connect(_on_jump_pressed)
	row_jump.add_child(btn_go)

	var presets: Array = [
		["T4 Max", "t4_min"],
		["Tactico 48", "tactical"],
		["Corte 98", "cutoff_98"],
		["Paisaje 180", "landscape"],
		["Aldea 1/16", "village"]
	]
	for p in presets:
		var pb := Button.new()
		pb.text = String(p[0])
		var mode_id: String = String(p[1])
		pb.pressed.connect(func() -> void: _set_preset_scale(mode_id))
		row_jump.add_child(pb)

	var row_cp := HBoxContainer.new()
	row_cp.add_theme_constant_override("separation", 6)
	vbox.add_child(row_cp)

	var cp_lbl := Label.new()
	cp_lbl.text = "Checkpoints:"
	row_cp.add_child(cp_lbl)

	_opt_checkpoints = OptionButton.new()
	_opt_checkpoints.custom_minimum_size = Vector2(210, 0)
	_populate_checkpoints_dropdown()
	_opt_checkpoints.item_selected.connect(_on_checkpoint_selected)
	row_cp.add_child(_opt_checkpoints)

	var btn_save_cp := Button.new()
	btn_save_cp.text = "+ Guardar"
	btn_save_cp.pressed.connect(_on_save_checkpoint_pressed)
	row_cp.add_child(btn_save_cp)

	var st_lbl := Label.new()
	st_lbl.text = "Estilo Paisaje:"
	row_cp.add_child(st_lbl)

	_opt_landscape_style = OptionButton.new()
	_opt_landscape_style.add_item("2D Simple Procedural", 0)
	_opt_landscape_style.add_item("2D Realista (PBR Procedural)", 1)
	_opt_landscape_style.add_item("3D Cercano (slot futuro)", 2)
	_opt_landscape_style.set_item_disabled(2, true)
	_opt_landscape_style.select(1)
	_opt_landscape_style.item_selected.connect(func(idx: int) -> void:
		if idx == 0:
			set_landscape_style("landscape_2d_simple")
		elif idx == 1:
			set_landscape_style("landscape_2d_realistic")
	)
	row_cp.add_child(_opt_landscape_style)

func _add_labeled_input(parent: HBoxContainer, caption: String, initial_txt: String, width_px: float) -> LineEdit:
	var lbl := Label.new()
	lbl.text = caption
	parent.add_child(lbl)
	var le := LineEdit.new()
	le.text = initial_txt
	le.custom_minimum_size = Vector2(width_px, 0)
	le.text_submitted.connect(func(_t: String) -> void: _on_jump_pressed())
	parent.add_child(le)
	return le

func _on_jump_pressed() -> void:
	if _edit_q == null or _edit_r == null or _edit_zoom == null:
		return
	jump_to_axial(int(_edit_q.text), int(_edit_r.text), float(_edit_zoom.text))

func _refresh_hud() -> void:
	if _lbl_status == null or current_chunk_model.is_empty():
		return
	var blend: Dictionary = view_mgr.get_blend_weights()
	var band: Dictionary = blend["band"]
	var ax_cam: Dictionary = WorldStreaming.world_xy_to_axial(view_mgr.cam_x, view_mgr.cam_y, session.origin_id)
	var ax_cur: Dictionary = WorldStreaming.world_xy_to_axial(float(_mouse_world_pos[0]), float(_mouse_world_pos[1]), session.origin_id)
	var pct_land: int = roundi(float(blend["landscape_alpha"]) * 100.0)
	_lbl_status.text = "Cam (%d,%d) | Cursor (%d,%d) | Vista: %s | Zoom %.1f px/u (Paisaje %d%%) | Hats:%d Muros:%d Rios:%d" % [
		int(ax_cam["q"]), int(ax_cam["r"]),
		int(ax_cur["q"]), int(ax_cur["r"]),
		String(band.get("name", "")),
		view_mgr.zoom_scale,
		pct_land,
		(current_bundle.get("hats", []) as Array).size(),
		(current_chunk_model.get("wall_segments", []) as Array).size(),
		(current_chunk_model.get("rivers", []) as Array).size()
	]
	if _edit_q != null and not _edit_q.has_focus():
		_edit_q.text = str(ax_cam["q"])
	if _edit_r != null and not _edit_r.has_focus():
		_edit_r.text = str(ax_cam["r"])
	if _edit_zoom != null and not _edit_zoom.has_focus():
		_edit_zoom.text = "%.1f" % view_mgr.zoom_scale

func _default_checkpoints() -> Array:
	return [
		{"name": "Capital Imperial (0,0)", "q": 0, "r": 0, "scale": 140.0},
		{"name": "Vista Maxima T4", "q": 0, "r": 0, "scale": "min"},
		{"name": "Mar Gusano Global 3x (4,-2)", "q": 4, "r": -2, "scale": 135.0},
		{"name": "Umbral Transicion Paisaje (98)", "q": 0, "r": 0, "scale": 98.0},
		{"name": "Aldea 1/16 Kite (2200)", "q": 0, "r": 0, "scale": 2200.0}
	]

func _load_checkpoints() -> void:
	_checkpoints = _default_checkpoints()
	if FileAccess.file_exists(CHECKPOINTS_PATH):
		var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(CHECKPOINTS_PATH))
		if typeof(parsed) == TYPE_DICTIONARY and typeof((parsed as Dictionary).get("checkpoints", null)) == TYPE_ARRAY:
			var arr: Array = (parsed as Dictionary)["checkpoints"]
			if not arr.is_empty():
				_checkpoints = arr

func _save_checkpoints() -> void:
	var f: FileAccess = FileAccess.open(CHECKPOINTS_PATH, FileAccess.WRITE)
	if f != null:
		f.store_string(JSON.stringify({"version": 1, "checkpoints": _checkpoints}, "\t"))
		f.close()

func _populate_checkpoints_dropdown() -> void:
	if _opt_checkpoints == null:
		return
	_opt_checkpoints.clear()
	for i in range(_checkpoints.size()):
		var cp: Dictionary = _checkpoints[i]
		_opt_checkpoints.add_item("%s (%d,%d)" % [String(cp["name"]), int(cp["q"]), int(cp["r"])], i)

func _on_checkpoint_selected(idx: int) -> void:
	if idx < 0 or idx >= _checkpoints.size():
		return
	var cp: Dictionary = _checkpoints[idx]
	var sc_val: Variant = cp.get("scale", 140.0)
	if typeof(sc_val) == TYPE_STRING and String(sc_val) == "min":
		var vp_sz: Vector2 = _get_viewport_size_safe()
		var lim: Dictionary = WorldStreaming.compute_zoom_limits(vp_sz.x, vp_sz.y)
		jump_to_axial(int(cp["q"]), int(cp["r"]), float(lim["minScale"]))
	else:
		jump_to_axial(int(cp["q"]), int(cp["r"]), float(sc_val))

func _on_save_checkpoint_pressed() -> void:
	var ax: Dictionary = WorldStreaming.world_xy_to_axial(view_mgr.cam_x, view_mgr.cam_y, session.origin_id)
	_checkpoints.append({
		"name": "Punto (%d,%d)" % [int(ax["q"]), int(ax["r"])],
		"q": int(ax["q"]),
		"r": int(ax["r"]),
		"scale": snappedf(view_mgr.zoom_scale, 0.1)
	})
	_save_checkpoints()
	_populate_checkpoints_dropdown()
	_opt_checkpoints.select(_checkpoints.size() - 1)
