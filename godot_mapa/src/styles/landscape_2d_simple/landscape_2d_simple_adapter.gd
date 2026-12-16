class_name Landscape2DSimpleAdapter
extends StyleAdapter
## Estilo `landscape_2d_simple` (activo en zoom >= 98 con transicion suave 90..106):
##  - Terreno procedural en coordenadas de mundo (praderas k0 + meadow_default, suelo bosque)
##  - Mar / Agua animado sobre Gusano Global 3x (Variante A) + orillas
##  - Bosques deterministas en MultiMeshInstance2D + Montanas en hex_center + Rios Chaikin
##  - 4 tipos de murallas sobre bordes externos resueltos por capas + micro-grilla 1/16 Kite

var _land_mesh_inst: MeshInstance2D = null
var _sea_mesh_inst: MeshInstance2D = null
var _features_layer: Node2D = null
var _trees_mm_inst: MultiMeshInstance2D = null
var _walls_layer: Node2D = null

var _grass_mat: ShaderMaterial = null
var _water_mat: ShaderMaterial = null
var _tree_proto_mesh: ArrayMesh = null

var _coast_segments: Array = []

func _init() -> void:
	style_id = "landscape_2d_simple"
	style_name = "Paisaje 2D Simple Procedural"

func _ready() -> void:
	_ensure_children()

func _ensure_children() -> void:
	if _land_mesh_inst != null:
		return

	_land_mesh_inst = MeshInstance2D.new()
	_land_mesh_inst.name = "LandTerrainMesh"
	_land_mesh_inst.z_index = 0
	var g_sh: Shader = load("res://shaders/grass_world.gdshader")
	if g_sh != null:
		_grass_mat = ShaderMaterial.new()
		_grass_mat.shader = g_sh
		_land_mesh_inst.material = _grass_mat
	add_child(_land_mesh_inst)

	_sea_mesh_inst = MeshInstance2D.new()
	_sea_mesh_inst.name = "SeaWormMesh"
	_sea_mesh_inst.z_index = 1
	var w_sh: Shader = load("res://shaders/water_world.gdshader")
	if w_sh != null:
		_water_mat = ShaderMaterial.new()
		_water_mat.shader = w_sh
		_sea_mesh_inst.material = _water_mat
	add_child(_sea_mesh_inst)

	_features_layer = _LandscapeDrawLayer.new(Callable(self, "_draw_features"))
	_features_layer.name = "LandscapeFeatures"
	_features_layer.z_index = 2
	add_child(_features_layer)

	_trees_mm_inst = MultiMeshInstance2D.new()
	_trees_mm_inst.name = "ForestTreesMultiMesh"
	_trees_mm_inst.z_index = 3
	_tree_proto_mesh = _build_tree_proto_mesh()
	add_child(_trees_mm_inst)

	_walls_layer = _LandscapeDrawLayer.new(Callable(self, "_draw_walls"))
	_walls_layer.name = "SettlementWalls"
	_walls_layer.z_index = 4
	add_child(_walls_layer)

func _on_zoom_changed(_zoom_scale: float) -> void:
	if _features_layer != null:
		_features_layer.queue_redraw()
	if _walls_layer != null:
		_walls_layer.queue_redraw()

func _on_chunk_synced() -> void:
	_ensure_children()
	if _chunk_model.is_empty() or _view_mgr == null:
		return

	var ro := Vector2(float(_view_mgr.render_origin[0]), float(_view_mgr.render_origin[1]))
	if _grass_mat != null:
		_grass_mat.set_shader_parameter("world_origin", ro)
	if _water_mat != null:
		_water_mat.set_shader_parameter("world_origin", ro)

	_rebuild_terrain_and_trees()
	_features_layer.queue_redraw()
	_walls_layer.queue_redraw()

func _rebuild_terrain_and_trees() -> void:
	var cells: Array = _chunk_model.get("kite_cells", [])
	var cell_by_key: Dictionary = _chunk_model.get("kite_cell_by_key", {})

	var land_verts := PackedVector2Array()
	var land_cols := PackedColorArray()
	var sea_verts := PackedVector2Array()
	var sea_cols := PackedColorArray()
	var tree_transforms: Array = []
	var tree_colors: Array = []
	_coast_segments.clear()

	for cell in cells:
		var bid: String = String(cell.get("biomeId", "meadow_default"))
		var vs: Array = cell["vertsXY"]
		var p0: Vector2 = _view_mgr.world_to_godot(float(vs[0][0]), float(vs[0][1]))
		var p1: Vector2 = _view_mgr.world_to_godot(float(vs[1][0]), float(vs[1][1]))
		var p2: Vector2 = _view_mgr.world_to_godot(float(vs[2][0]), float(vs[2][1]))
		var p3: Vector2 = _view_mgr.world_to_godot(float(vs[3][0]), float(vs[3][1]))

		if bid == "sea_worm":
			var sc := Color(0.14, 0.56, 0.86, 1.0)
			sea_verts.append_array(PackedVector2Array([p0, p1, p2, p0, p2, p3]))
			for _i in range(6):
				sea_cols.append(sc)
			# Orillas costeras contra vecinos terrestres
			var gpts: Array = [p0, p1, p2, p3]
			var ca: int = int(cell["ca"])
			var cb: int = int(cell["cb"])
			var sec: int = int(cell["sector"])
			for e in range(4):
				var nb: Array = EisensteinGrid.kite_neighbor(ca, cb, sec, e)
				var nkey: String = "%d,%d,%d" % [int(nb[0]), int(nb[1]), int(nb[2])]
				if cell_by_key.has(nkey) and String((cell_by_key[nkey] as Dictionary)["biomeId"]) != "sea_worm":
					_coast_segments.append([gpts[e], gpts[(e + 1) % 4]])
		else:
			var lc: Color = Color("#589c46")
			var moist: float = float(cell.get("moisture", 0.5))
			if bid == "meadow":
				lc = Color("#52c459").lerp(Color("#6ed45d"), moist * 0.6)
			elif bid == "forest":
				lc = Color("#24592d")
				_append_deterministic_forest_trees(p0, p1, p2, p3, int(cell["seed"]), tree_transforms, tree_colors)
			else:
				lc = Color("#5b9c48").lerp(Color("#6ca64f"), moist * 0.85)
			land_verts.append_array(PackedVector2Array([p0, p1, p2, p0, p2, p3]))
			for _i in range(6):
				land_cols.append(lc)

	_land_mesh_inst.mesh = _make_2d_array_mesh(land_verts, land_cols)
	_sea_mesh_inst.mesh = _make_2d_array_mesh(sea_verts, sea_cols)

	# MultiMeshInstance2D ordenado por Y para arboles del bosque
	if tree_transforms.is_empty():
		_trees_mm_inst.multimesh = null
	else:
		var order_idx: Array = []
		for i in range(tree_transforms.size()):
			order_idx.append({"idx": i, "y": (tree_transforms[i] as Transform2D).origin.y})
		order_idx.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a["y"]) < float(b["y"]))

		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_2D
		mm.use_colors = true
		mm.mesh = _tree_proto_mesh
		mm.instance_count = order_idx.size()
		for out_i in range(order_idx.size()):
			var orig_i: int = int(order_idx[out_i]["idx"])
			mm.set_instance_transform_2d(out_i, tree_transforms[orig_i])
			mm.set_instance_color(out_i, tree_colors[orig_i])
		_trees_mm_inst.multimesh = mm

func _append_deterministic_forest_trees(p0: Vector2, p1: Vector2, p2: Vector2, p3: Vector2, base_seed: int, out_xforms: Array, out_cols: Array) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = base_seed
	var count: int = 5 + (base_seed % 4)
	for _i in range(count):
		# Muestreo con margen interno dentro del kite para respetar caminos y murallas
		var u: float = rng.randf_range(0.16, 0.84)
		var v: float = rng.randf_range(0.16, 0.84)
		var iu: float = 1.0 - u
		var iv: float = 1.0 - v
		var pos: Vector2 = p0 * (iu * iv) + p1 * (u * iv) + p2 * (u * v) + p3 * (iu * v)
		var sc: float = rng.randf_range(0.76, 1.24)
		var xf := Transform2D(0.0, Vector2(sc, sc), 0.0, pos)
		out_xforms.append(xf)
		var tint := rng.randf_range(0.84, 1.14)
		out_cols.append(Color(0.88 * tint, 1.0 * tint, 0.90 * tint, 1.0))

func _make_2d_array_mesh(verts: PackedVector2Array, cols: PackedColorArray) -> ArrayMesh:
	var m := ArrayMesh.new()
	if verts.is_empty():
		return m
	var arrays: Array = []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = verts
	arrays[Mesh.ARRAY_COLOR] = cols
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	return m

func _build_tree_proto_mesh() -> ArrayMesh:
	var verts := PackedVector2Array()
	var cols := PackedColorArray()
	_push_circle(verts, cols, Vector2(0.04, 0.05), 0.145, 10, Color(0.05, 0.14, 0.06, 0.42))
	_push_quad(verts, cols, Vector2(-0.02, 0.0), Vector2(0.02, 0.09), Color(0.38, 0.23, 0.11, 1.0))
	_push_circle(verts, cols, Vector2(0.0, -0.01), 0.135, 10, Color(0.12, 0.45, 0.18, 1.0))
	_push_circle(verts, cols, Vector2(-0.025, -0.045), 0.09, 9, Color(0.24, 0.64, 0.28, 1.0))
	return _make_2d_array_mesh(verts, cols)

func _push_circle(verts: PackedVector2Array, cols: PackedColorArray, ctr: Vector2, rad: float, segs: int, col: Color) -> void:
	for i in range(segs):
		var a0: float = (float(i) / float(segs)) * TAU
		var a1: float = (float(i + 1) / float(segs)) * TAU
		verts.append(ctr)
		verts.append(ctr + Vector2(cos(a0), sin(a0)) * rad)
		verts.append(ctr + Vector2(cos(a1), sin(a1)) * rad)
		cols.append(col)
		cols.append(col)
		cols.append(col)

func _push_quad(verts: PackedVector2Array, cols: PackedColorArray, pmin: Vector2, pmax: Vector2, col: Color) -> void:
	var a := Vector2(pmin.x, pmin.y)
	var b := Vector2(pmax.x, pmin.y)
	var c := Vector2(pmax.x, pmax.y)
	var d := Vector2(pmin.x, pmax.y)
	verts.append_array(PackedVector2Array([a, b, c, a, c, d]))
	for _i in range(6):
		cols.append(col)

func _draw_features(canvas: Node2D) -> void:
	if _chunk_model.is_empty() or _view_mgr == null:
		return

	# 1. Lineas costeras del Mar del Gusano
	for cs in _coast_segments:
		canvas.draw_line(cs[0], cs[1], Color("#e7d29b"), 0.13, true)
		canvas.draw_line(cs[0], cs[1], Color(0.88, 0.96, 1.0, 0.55), 0.05, true)

	# 2. Rios procedurales deterministas
	for riv in _chunk_model.get("rivers", []):
		var rpts: Array = riv["pts"]
		if rpts.size() < 2:
			continue
		var gpts := PackedVector2Array()
		for p in rpts:
			gpts.append(_view_mgr.world_to_godot(float(p[0]), float(p[1])))
		var rw: float = float(riv.get("width_world", 0.18))
		canvas.draw_polyline(gpts, Color("#bfa574"), rw * 1.45, true)
		canvas.draw_polyline(gpts, Color("#1e90d6"), rw, true)
		canvas.draw_polyline(gpts, Color(0.68, 0.92, 1.0, 0.6), rw * 0.34, true)

	# 3. Montanas sombreadas en centro hexagonal H0 c H1
	for m in _chunk_model.get("mountains", []):
		var m_pt: Array = m["pt"]
		var ctr: Vector2 = _view_mgr.world_to_godot(float(m_pt[0]), float(m_pt[1]))
		var rad: float = float(m.get("radius", 2.4))
		var m_seed: int = int(m.get("seed", 1))
		_draw_procedural_mountain(canvas, ctr, rad * 0.48, m_seed)

	# 4. Micro-grilla 1/16 por cometa en escala de Aldea / Micro (zoom >= 450)
	if _current_zoom >= 450.0:
		var px_inv: float = 1.0 / maxf(1.0, _current_zoom)
		var gcol := Color(0.22, 0.74, 0.97, clampf((_current_zoom - 450.0) / 500.0, 0.12, 0.35))
		for cell in _chunk_model.get("kite_cells", []):
			if String(cell.get("biomeId", "")) == "sea_worm":
				continue
			var vs: Array = cell["vertsXY"]
			var p0: Vector2 = _view_mgr.world_to_godot(float(vs[0][0]), float(vs[0][1]))
			var p1: Vector2 = _view_mgr.world_to_godot(float(vs[1][0]), float(vs[1][1]))
			var p2: Vector2 = _view_mgr.world_to_godot(float(vs[2][0]), float(vs[2][1]))
			var p3: Vector2 = _view_mgr.world_to_godot(float(vs[3][0]), float(vs[3][1]))
			for i in range(1, 4):
				var t: float = float(i) * 0.25
				canvas.draw_line(p0.lerp(p1, t), p3.lerp(p2, t), gcol, 1.0 * px_inv, true)
				canvas.draw_line(p0.lerp(p3, t), p1.lerp(p2, t), gcol, 1.0 * px_inv, true)

func _draw_procedural_mountain(canvas: Node2D, ctr: Vector2, r: float, m_seed: int) -> void:
	# Sombra direccional (luz desde NW -> sombra SE)
	var shadow_poly := PackedVector2Array([
		ctr + Vector2(-r * 0.2, -r * 0.85),
		ctr + Vector2(r * 1.15, r * 0.55),
		ctr + Vector2(r * 0.25, r * 1.05),
		ctr + Vector2(-r * 0.55, r * 0.45)
	])
	canvas.draw_colored_polygon(shadow_poly, Color(0.06, 0.08, 0.10, 0.32))

	# Base rocosa poligonal determinista
	var base_pts := PackedVector2Array()
	var n_sides: int = 7
	for i in range(n_sides):
		var ang: float = (float(i) / float(n_sides)) * TAU + float(m_seed % 10) * 0.08
		var jr: float = r * (0.82 + 0.32 * float(((m_seed + i * 37) % 100)) / 100.0)
		base_pts.append(ctr + Vector2(cos(ang), sin(ang)) * jr)
	canvas.draw_colored_polygon(base_pts, Color("#6b7280"))

	# Vertiente iluminada (NW) y sombra (SE)
	var peak: Vector2 = ctr + Vector2(0.0, -r * 0.35)
	var light_face := PackedVector2Array([peak, base_pts[3], base_pts[4], base_pts[5]])
	canvas.draw_colored_polygon(light_face, Color("#9ca3af"))
	var dark_face := PackedVector2Array([peak, base_pts[0], base_pts[1], base_pts[2]])
	canvas.draw_colored_polygon(dark_face, Color("#4b5563"))

	# Cumbre nevada
	var snow := PackedVector2Array([
		peak,
		peak + Vector2(-r * 0.28, r * 0.26),
		peak + Vector2(-r * 0.05, r * 0.18),
		peak + Vector2(r * 0.24, r * 0.28)
	])
	canvas.draw_colored_polygon(snow, Color("#f1f5f9"))

func _draw_walls(canvas: Node2D) -> void:
	if _chunk_model.is_empty() or _view_mgr == null:
		return

	for ws in _chunk_model.get("wall_segments", []):
		var a: Vector2 = _view_mgr.world_to_godot(float(ws["aXY"][0]), float(ws["aXY"][1]))
		var b: Vector2 = _view_mgr.world_to_godot(float(ws["bXY"][0]), float(ws["bXY"][1]))
		var n_w: Array = ws["normalXY"]
		var n_g := Vector2(float(n_w[0]), -float(n_w[1])).normalized()
		var wid: String = String(ws["wallId"])
		_draw_wall_segment(canvas, wid, a, b, n_g)

	for wc in _chunk_model.get("wall_corners", []):
		var cpt: Vector2 = _view_mgr.world_to_godot(float(wc["pt"][0]), float(wc["pt"][1]))
		var wid_c: String = String(wc["wallId"])
		_draw_wall_corner(canvas, wid_c, cpt)

func _draw_wall_segment(canvas: Node2D, wall_id: String, a: Vector2, b: Vector2, n_out: Vector2) -> void:
	var seg_vec: Vector2 = b - a
	var seg_len: float = seg_vec.length()
	if seg_len < 1e-4:
		return
	var dir: Vector2 = seg_vec / seg_len

	if wall_id == "barbarian_city":
		# Empalizada de madera (troncos + zanja + viga)
		canvas.draw_line(a, b, Color("#4a321d"), 0.15, true)
		canvas.draw_line(a, b, Color("#7c4a21"), 0.08, true)
		var step: float = 0.14
		var count: int = maxi(2, int(seg_len / step))
		for i in range(1, count):
			var p: Vector2 = a.lerp(b, float(i) / float(count))
			canvas.draw_line(p - n_out * 0.04, p + n_out * 0.08, Color("#b46b32"), 0.045, true)
	elif wall_id == "imperial_city":
		# Muralla de piedra basica + almenas
		canvas.draw_line(a + n_out * 0.04, b + n_out * 0.04, Color(0.06, 0.08, 0.12, 0.35), 0.14, true)
		canvas.draw_line(a, b, Color("#64748b"), 0.14, true)
		canvas.draw_line(a - n_out * 0.02, b - n_out * 0.02, Color("#cbd5e1"), 0.07, true)
		var count_i: int = maxi(2, int(seg_len / 0.18))
		for i in range(1, count_i):
			var pi: Vector2 = a.lerp(b, float(i) / float(count_i))
			canvas.draw_circle(pi + n_out * 0.04, 0.028, Color("#e2e8f0"))
	elif wall_id == "barbarian_kingdom":
		# Gran muralla de madera + pasarela + contrafuertes exteriores
		canvas.draw_line(a + n_out * 0.05, b + n_out * 0.05, Color(0.05, 0.04, 0.03, 0.38), 0.21, true)
		canvas.draw_line(a, b, Color("#5c3314"), 0.18, true)
		canvas.draw_line(a, b, Color("#9a5c28"), 0.11, true)
		var count_bk: int = maxi(2, int(seg_len / 0.22))
		for i in range(1, count_bk):
			var pbk: Vector2 = a.lerp(b, float(i) / float(count_bk))
			canvas.draw_line(pbk, pbk + n_out * 0.15, Color("#b46e38"), 0.055, true)
	elif wall_id == "imperial_capital":
		# Mega muralla de piedra doble + contrafuertes + adarve dorado
		canvas.draw_line(a + n_out * 0.07, b + n_out * 0.07, Color(0.04, 0.06, 0.10, 0.45), 0.28, true)
		canvas.draw_line(a, b, Color("#334155"), 0.24, true)
		canvas.draw_line(a, b, Color("#94a3b8"), 0.16, true)
		canvas.draw_line(a, b, Color("#f8fafc"), 0.07, true)
		var count_ic: int = maxi(2, int(seg_len / 0.20))
		for i in range(1, count_ic):
			var pic: Vector2 = a.lerp(b, float(i) / float(count_ic))
			canvas.draw_line(pic, pic + n_out * 0.17, Color("#cbd5e1"), 0.06, true)
			canvas.draw_line(pic - dir * 0.03, pic + dir * 0.03, Color("#eab308"), 0.03, true)

func _draw_wall_corner(canvas: Node2D, wall_id: String, pt: Vector2) -> void:
	if wall_id == "barbarian_city":
		canvas.draw_circle(pt, 0.09, Color("#5c3314"))
		canvas.draw_circle(pt, 0.06, Color("#b46b32"))
	elif wall_id == "imperial_city":
		canvas.draw_circle(pt, 0.12, Color("#475569"))
		canvas.draw_circle(pt, 0.09, Color("#cbd5e1"))
	elif wall_id == "barbarian_kingdom":
		var half: float = 0.14
		var rect := Rect2(pt - Vector2(half, half), Vector2(half * 2.0, half * 2.0))
		canvas.draw_rect(rect, Color("#5c3314"), true)
		canvas.draw_rect(Rect2(pt - Vector2(half * 0.72, half * 0.72), Vector2(half * 1.44, half * 1.44)), Color("#b45309"), true)
	elif wall_id == "imperial_capital":
		canvas.draw_circle(pt, 0.22, Color("#1e293b"))
		canvas.draw_circle(pt, 0.18, Color("#cbd5e1"))
		canvas.draw_circle(pt, 0.10, Color("#eab308"))

class _LandscapeDrawLayer:
	extends Node2D
	var _draw_cb: Callable

	func _init(cb: Callable) -> void:
		_draw_cb = cb

	func _draw() -> void:
		if _draw_cb.is_valid():
			_draw_cb.call(self)
