class_name Landscape2DRealisticAdapter
extends StyleAdapter
## Estilo `landscape_2d_realistic` (activo en zoom >= 98 con transicion suave 90..106):
##  - Terreno PBR 2D procedural con normales analiticas y luz solar direccional NW
##  - Mar con batimetria, causticas, especular solar y orillas multi-banda (arena, somero, espuma)
##  - Bosques multi-capa en MultiMeshInstance2D (20/parcela en forest, 32/parcela en dense_forest)
##  - Montanas esculpidas (3/4 arista, degrade 1/3 parcela, estratos rocosos y nieve)
##  - Canteras escalonadas (k7), arroyos k0-k1, aldeas barbaras con halo de fogata y 4 murallas con AO

var _land_mesh_inst: MeshInstance2D = null
var _sea_mesh_inst: MeshInstance2D = null
var _features_layer: Node2D = null
var _trees_mm_inst: MultiMeshInstance2D = null
var _walls_layer: Node2D = null

var _terrain_mat: ShaderMaterial = null
var _water_mat: ShaderMaterial = null
var _tree_proto_mesh: ArrayMesh = null

var _coast_segments: Array = []

func _init() -> void:
	style_id = "landscape_2d_realistic"
	style_name = "Paisaje 2D Realista"

func _ready() -> void:
	_ensure_children()

func _ensure_children() -> void:
	if _land_mesh_inst != null:
		return

	_land_mesh_inst = MeshInstance2D.new()
	_land_mesh_inst.name = "RealisticTerrainMesh"
	_land_mesh_inst.z_index = 0
	var t_sh: Shader = load("res://shaders/realistic_terrain.gdshader")
	if t_sh != null:
		_terrain_mat = ShaderMaterial.new()
		_terrain_mat.shader = t_sh
		_land_mesh_inst.material = _terrain_mat
	add_child(_land_mesh_inst)

	_sea_mesh_inst = MeshInstance2D.new()
	_sea_mesh_inst.name = "RealisticSeaMesh"
	_sea_mesh_inst.z_index = 1
	var w_sh: Shader = load("res://shaders/realistic_water.gdshader")
	if w_sh != null:
		_water_mat = ShaderMaterial.new()
		_water_mat.shader = w_sh
		_sea_mesh_inst.material = _water_mat
	add_child(_sea_mesh_inst)

	_features_layer = _RealisticDrawLayer.new(Callable(self, "_draw_features"))
	_features_layer.name = "RealisticFeatures"
	_features_layer.z_index = 2
	add_child(_features_layer)

	_trees_mm_inst = MultiMeshInstance2D.new()
	_trees_mm_inst.name = "RealisticTreesMultiMesh"
	_trees_mm_inst.z_index = 3
	_tree_proto_mesh = _build_realistic_tree_proto_mesh()
	add_child(_trees_mm_inst)

	_walls_layer = _RealisticDrawLayer.new(Callable(self, "_draw_walls"))
	_walls_layer.name = "RealisticWalls"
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
	if _terrain_mat != null:
		_terrain_mat.set_shader_parameter("world_origin", ro)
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
			var sc := Color(0.18, 0.58, 0.84, 1.0)
			sea_verts.append_array(PackedVector2Array([p0, p1, p2, p0, p2, p3]))
			for _i in range(6):
				sea_cols.append(sc)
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
			var lc: Color = Color("#4d8a3f")
			var moist: float = float(cell.get("moisture", 0.5))
			if bid == "meadow":
				lc = Color("#5bb850").lerp(Color("#77cc56"), moist * 0.65)
			elif bid == "forest":
				lc = Color("#244f28").lerp(Color("#2d5e31"), moist * 0.5)
				_append_deterministic_forest_trees(p0, p1, p2, p3, int(cell["seed"]), 20, tree_transforms, tree_colors)
			elif bid == "dense_forest":
				lc = Color("#16361b").lerp(Color("#1f4524"), moist * 0.45)
				_append_deterministic_forest_trees(p0, p1, p2, p3, int(cell["seed"]), 32, tree_transforms, tree_colors)
			elif bid == "quarry":
				lc = Color("#6b6661").lerp(Color("#8c857e"), moist * 0.6)
			else:
				lc = Color("#508a42").lerp(Color("#67994c"), moist * 0.85)
			land_verts.append_array(PackedVector2Array([p0, p1, p2, p0, p2, p3]))
			for _i in range(6):
				land_cols.append(lc)

	_land_mesh_inst.mesh = _make_2d_array_mesh(land_verts, land_cols)
	_sea_mesh_inst.mesh = _make_2d_array_mesh(sea_verts, sea_cols)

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

func _append_deterministic_forest_trees(p0: Vector2, p1: Vector2, p2: Vector2, p3: Vector2, base_seed: int, density_per_parcela: int, out_xforms: Array, out_cols: Array) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = base_seed
	for pu in range(4):
		for pv in range(4):
			var u0: float = float(pu) * 0.25 + (0.04 if pu == 0 else 0.008)
			var u1: float = float(pu + 1) * 0.25 - (0.04 if pu == 3 else 0.008)
			var v0: float = float(pv) * 0.25 + (0.04 if pv == 0 else 0.008)
			var v1: float = float(pv + 1) * 0.25 - (0.04 if pv == 3 else 0.008)
			var trees_in_parcela: int = maxi(1, density_per_parcela - 2 + ((base_seed + pu * 7 + pv * 13) % 5))
			for _i in range(trees_in_parcela):
				var u: float = rng.randf_range(u0, u1)
				var v: float = rng.randf_range(v0, v1)
				var iu: float = 1.0 - u
				var iv: float = 1.0 - v
				var pos: Vector2 = p0 * (iu * iv) + p1 * (u * iv) + p2 * (u * v) + p3 * (iu * v)
				var sc: float = rng.randf_range(0.78, 1.22)
				var rot: float = rng.randf_range(-0.25, 0.25)
				out_xforms.append(Transform2D(rot, Vector2(sc, sc), 0.0, pos))
				var tint := rng.randf_range(0.80, 1.16)
				var warm := rng.randf_range(0.92, 1.08)
				out_cols.append(Color(0.84 * tint * warm, 0.98 * tint, 0.85 * tint, 1.0))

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

func _build_realistic_tree_proto_mesh() -> ArrayMesh:
	var verts := PackedVector2Array()
	var cols := PackedColorArray()
	# Sombra suave proyectada hacia SE + tronco + 3 capas de follaje con luz NW
	_push_circle(verts, cols, Vector2(0.014, 0.016), 0.040, 10, Color(0.02, 0.06, 0.03, 0.34))
	_push_circle(verts, cols, Vector2(0.008, 0.009), 0.034, 10, Color(0.03, 0.09, 0.04, 0.26))
	_push_quad(verts, cols, Vector2(-0.005, 0.0), Vector2(0.005, 0.025), Color(0.32, 0.19, 0.09, 1.0))
	_push_circle(verts, cols, Vector2(0.002, 0.001), 0.035, 10, Color(0.08, 0.28, 0.11, 1.0))
	_push_circle(verts, cols, Vector2(-0.002, -0.004), 0.030, 10, Color(0.14, 0.44, 0.18, 1.0))
	_push_circle(verts, cols, Vector2(-0.009, -0.013), 0.019, 8, Color(0.28, 0.65, 0.29, 1.0))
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

	# 1. Orillas costeras realistas (arena seca -> arena humeda -> somero turquesa -> espuma)
	for cs in _coast_segments:
		var a: Vector2 = cs[0]
		var b: Vector2 = cs[1]
		canvas.draw_line(a, b, Color(0.84, 0.74, 0.52, 0.65), 0.22, true)
		canvas.draw_line(a, b, Color("#e3cf9c"), 0.14, true)
		canvas.draw_line(a, b, Color(0.24, 0.68, 0.80, 0.45), 0.08, true)
		canvas.draw_line(a, b, Color(0.92, 0.98, 1.0, 0.70), 0.03, true)

	# 2. Rios procedurales con riberas humedas y brillo de corriente
	for riv in _chunk_model.get("rivers", []):
		var rpts: Array = riv["pts"]
		if rpts.size() < 2:
			continue
		var gpts := PackedVector2Array()
		for p in rpts:
			gpts.append(_view_mgr.world_to_godot(float(p[0]), float(p[1])))
		var rw: float = float(riv.get("width_world", 0.18))
		canvas.draw_polyline(gpts, Color(0.28, 0.32, 0.20, 0.45), rw * 1.85, true)
		canvas.draw_polyline(gpts, Color("#b89e6d"), rw * 1.40, true)
		canvas.draw_polyline(gpts, Color("#136ea8"), rw, true)
		canvas.draw_polyline(gpts, Color(0.45, 0.82, 0.96, 0.65), rw * 0.48, true)
		canvas.draw_polyline(gpts, Color(0.88, 0.97, 1.0, 0.55), rw * 0.16, true)

	# 2b. Arroyos divisorios k0-k1 (1/6 de parcela por lado)
	for st in _chunk_model.get("streams", []):
		var ga: Vector2 = _view_mgr.world_to_godot(float(st["aXY"][0]), float(st["aXY"][1]))
		var gb: Vector2 = _view_mgr.world_to_godot(float(st["bXY"][0]), float(st["bXY"][1]))
		var sw: float = float(st.get("width_world", 0.08333))
		canvas.draw_line(ga, gb, Color(0.32, 0.38, 0.22, 0.40), sw * 1.7, true)
		canvas.draw_line(ga, gb, Color("#bda678"), sw * 1.25, true)
		canvas.draw_line(ga, gb, Color("#1f7fc2"), sw, true)
		canvas.draw_line(ga, gb, Color(0.76, 0.94, 1.0, 0.65), sw * 0.30, true)

	# 2c. Canteras escalonadas (k7)
	for cell_q in _chunk_model.get("kite_cells", []):
		if String(cell_q.get("biomeId", "")) != "quarry":
			continue
		var q_ctr: Vector2 = _view_mgr.world_to_godot(float(cell_q["centerXY"][0]), float(cell_q["centerXY"][1]))
		var q_seed: int = int(cell_q.get("seed", 1))
		# Foso escalonado con sombra NW
		canvas.draw_circle(q_ctr + Vector2(0.02, 0.02), 0.24, Color(0.18, 0.16, 0.15, 0.42))
		canvas.draw_circle(q_ctr, 0.20, Color("#57534e"))
		canvas.draw_circle(q_ctr + Vector2(0.015, 0.015), 0.13, Color("#44403c"))
		for ri in range(5):
			var ang_q: float = float(ri) * 1.256 + float(q_seed % 10) * 0.25
			var off_q := Vector2(cos(ang_q), sin(ang_q)) * (0.14 + float((q_seed + ri * 17) % 10) * 0.012)
			canvas.draw_circle(q_ctr + off_q + Vector2(0.012, 0.014), 0.052, Color(0.12, 0.11, 0.10, 0.35))
			canvas.draw_circle(q_ctr + off_q, 0.048, Color("#78716c"))
			canvas.draw_circle(q_ctr + off_q - Vector2(0.01, 0.01), 0.030, Color("#d6d3d1"))

	# 3. Montanas esculpidas (3/4 arista, degrade 1/3 parcela)
	for m in _chunk_model.get("mountains", []):
		var m_pt: Array = m["pt"]
		var ctr: Vector2 = _view_mgr.world_to_godot(float(m_pt[0]), float(m_pt[1]))
		var ridge_len: float = float(m.get("ridge_length", 1.29904))
		var falloff_w: float = float(m.get("falloff_width", 0.08333))
		var suppressed: Array = m.get("suppressed_sectors", [])
		_draw_realistic_mountain(canvas, ctr, ridge_len, falloff_w, suppressed)

	# 3b. Aldeas barbaras abiertas con halo de fogata
	for pve in _chunk_model.get("pve_locations", []):
		if String(pve.get("id", "")) == "barbarian_camp_open":
			var c_pt: Array = pve["pt"]
			var camp_ctr: Vector2 = _view_mgr.world_to_godot(float(c_pt[0]), float(c_pt[1]))
			_draw_realistic_barbarian_camp(canvas, camp_ctr, int(pve.get("seed", 1)))

	# 4. Micro-grilla 1/16 (Parcelas) en escala de Aldea / Micro (zoom >= 450)
	if _current_zoom >= 450.0:
		var px_inv: float = 1.0 / maxf(1.0, _current_zoom)
		var gcol := Color(0.85, 0.94, 1.0, clampf((_current_zoom - 450.0) / 600.0, 0.08, 0.24))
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

func _draw_realistic_mountain(canvas: Node2D, ctr: Vector2, ridge_len: float, falloff_w: float, suppressed_sectors: Array) -> void:
	var dirs: Array = []
	for mp in EisensteinGrid.HEX_MIDPOINTS:
		var xy: Array = EisensteinGrid.eis_to_xy(mp)
		dirs.append(Vector2(float(xy[0]), -float(xy[1])).normalized())

	# Sombra proyectada hacia SE + falda de degrade suave (4 bandas)
	var shadow_off := Vector2(0.045, 0.055)
	var bands: Array = [
		{"w": falloff_w * 1.15, "len": ridge_len, "col": Color(0.14, 0.17, 0.19, 0.18)},
		{"w": falloff_w * 0.85, "len": ridge_len * 0.96, "col": Color(0.26, 0.29, 0.33, 0.40)},
		{"w": falloff_w * 0.52, "len": ridge_len * 0.90, "col": Color(0.39, 0.42, 0.46, 0.72)},
		{"w": falloff_w * 0.26, "len": ridge_len * 0.84, "col": Color(0.54, 0.57, 0.61, 0.95)}
	]
	for band in bands:
		var bw: float = float(band["w"])
		var bl: float = float(band["len"])
		var bcol: Color = band["col"]
		for i in range(6):
			if suppressed_sectors.has(i):
				continue
			var d: Vector2 = dirs[i]
			var perp := Vector2(-d.y, d.x)
			var tip: Vector2 = ctr + d * bl
			if bw > falloff_w:
				tip += shadow_off
			var poly := PackedVector2Array([
				ctr - perp * bw,
				tip - perp * (bw * 0.12),
				tip,
				tip + perp * (bw * 0.12),
				ctr + perp * bw
			])
			canvas.draw_colored_polygon(poly, bcol)

	# Laderas NW (iluminada) y SE (sombra profunda) + arista nevada
	var light_dir := Vector2(-0.707, -0.707)
	for i in range(6):
		if suppressed_sectors.has(i):
			continue
		var d: Vector2 = dirs[i]
		var perp := Vector2(-d.y, d.x)
		var tip: Vector2 = ctr + d * (ridge_len * 0.82)
		var side_light: bool = (perp.dot(light_dir) > 0.0)
		var lit_col := Color("#b8c0c8") if side_light else Color("#3b424c")
		var dark_col := Color("#3b424c") if side_light else Color("#b8c0c8")
		canvas.draw_colored_polygon(PackedVector2Array([ctr, tip, ctr + perp * (falloff_w * 0.26)]), lit_col)
		canvas.draw_colored_polygon(PackedVector2Array([ctr, ctr - perp * (falloff_w * 0.26), tip]), dark_col)
		canvas.draw_line(ctr, ctr + d * (ridge_len * 0.60), Color("#f1f5f9"), 0.014, true)

	# Cumbre nevada central con sombra suave
	var peak_r: float = falloff_w * 1.55
	var snow_pts := PackedVector2Array()
	for i in range(6):
		var d_s: Vector2 = dirs[i]
		var r_s: float = peak_r * 0.35 if suppressed_sectors.has(i) else peak_r * (0.98 if i % 2 == 0 else 0.72)
		snow_pts.append(ctr + d_s * r_s)
	canvas.draw_colored_polygon(snow_pts, Color("#f8fafc"))

func _draw_realistic_barbarian_camp(canvas: Node2D, ctr: Vector2, c_seed: int) -> void:
	# Halo calido de luz de fogata sobre el suelo
	canvas.draw_circle(ctr, 0.16, Color(0.98, 0.56, 0.16, 0.12))
	canvas.draw_circle(ctr, 0.09, Color(0.98, 0.64, 0.20, 0.22))
	canvas.draw_circle(ctr, 0.038, Color(0.16, 0.12, 0.10, 0.90))
	canvas.draw_circle(ctr, 0.023, Color("#fb923c"))
	canvas.draw_circle(ctr, 0.012, Color("#fef08a"))

	var tent_count: int = 5
	for i in range(tent_count):
		var ang: float = (float(i) / float(tent_count)) * TAU + float(c_seed % 10) * 0.2
		var dist: float = 0.098 + float((c_seed + i * 19) % 10) * 0.004
		var t_pos: Vector2 = ctr + Vector2(cos(ang), sin(ang)) * dist
		var dir_out := Vector2(cos(ang), sin(ang))
		var perp := Vector2(-dir_out.y, dir_out.x)
		# Sombra al suelo
		var sh_tri := PackedVector2Array([
			t_pos + Vector2(0.01, 0.012) + dir_out * 0.034,
			t_pos + Vector2(0.01, 0.012) - dir_out * 0.022 + perp * 0.028,
			t_pos + Vector2(0.01, 0.012) - dir_out * 0.022 - perp * 0.028
		])
		canvas.draw_colored_polygon(sh_tri, Color(0.05, 0.06, 0.05, 0.35))
		var tri := PackedVector2Array([
			t_pos + dir_out * 0.034,
			t_pos - dir_out * 0.022 + perp * 0.028,
			t_pos - dir_out * 0.022 - perp * 0.028
		])
		canvas.draw_colored_polygon(tri, Color("#8c5222"))
		canvas.draw_line(t_pos - dir_out * 0.012, t_pos + dir_out * 0.030, Color("#fde68a"), 0.009, true)

func _draw_walls(canvas: Node2D) -> void:
	if _chunk_model.is_empty() or _view_mgr == null:
		return
	for ws in _chunk_model.get("wall_segments", []):
		var a: Vector2 = _view_mgr.world_to_godot(float(ws["aXY"][0]), float(ws["aXY"][1]))
		var b: Vector2 = _view_mgr.world_to_godot(float(ws["bXY"][0]), float(ws["bXY"][1]))
		var n_w: Array = ws["normalXY"]
		var n_g := Vector2(float(n_w[0]), -float(n_w[1])).normalized()
		_draw_wall_segment(canvas, String(ws["wallId"]), a, b, n_g)
	for wc in _chunk_model.get("wall_corners", []):
		var cpt: Vector2 = _view_mgr.world_to_godot(float(wc["pt"][0]), float(wc["pt"][1]))
		_draw_wall_corner(canvas, String(wc["wallId"]), cpt)

func _draw_wall_segment(canvas: Node2D, wall_id: String, a: Vector2, b: Vector2, n_out: Vector2) -> void:
	var seg_vec: Vector2 = b - a
	var seg_len: float = seg_vec.length()
	if seg_len < 1e-4:
		return
	var dir: Vector2 = seg_vec / seg_len
	var shadow_vec := Vector2(0.035, 0.045)

	if wall_id == "barbarian_city":
		canvas.draw_line(a + shadow_vec, b + shadow_vec, Color(0.04, 0.03, 0.02, 0.36), 0.16, true)
		canvas.draw_line(a, b, Color("#422a16"), 0.15, true)
		canvas.draw_line(a, b, Color("#7c4a21"), 0.08, true)
		var count: int = maxi(2, int(seg_len / 0.12))
		for i in range(1, count):
			var p: Vector2 = a.lerp(b, float(i) / float(count))
			canvas.draw_line(p - n_out * 0.04, p + n_out * 0.08, Color("#b87339"), 0.045, true)
	elif wall_id == "imperial_city":
		canvas.draw_line(a + shadow_vec, b + shadow_vec, Color(0.05, 0.07, 0.10, 0.40), 0.17, true)
		canvas.draw_line(a, b, Color("#475569"), 0.15, true)
		canvas.draw_line(a - n_out * 0.015, b - n_out * 0.015, Color("#cbd5e1"), 0.08, true)
		var count_i: int = maxi(2, int(seg_len / 0.16))
		for i in range(1, count_i):
			var pi: Vector2 = a.lerp(b, float(i) / float(count_i))
			canvas.draw_circle(pi + n_out * 0.04, 0.026, Color("#f1f5f9"))
	elif wall_id == "barbarian_kingdom":
		canvas.draw_line(a + shadow_vec * 1.2, b + shadow_vec * 1.2, Color(0.04, 0.03, 0.02, 0.42), 0.22, true)
		canvas.draw_line(a, b, Color("#4a280e"), 0.19, true)
		canvas.draw_line(a, b, Color("#9a5c28"), 0.11, true)
		var count_bk: int = maxi(2, int(seg_len / 0.20))
		for i in range(1, count_bk):
			var pbk: Vector2 = a.lerp(b, float(i) / float(count_bk))
			canvas.draw_line(pbk, pbk + n_out * 0.15, Color("#c27b42"), 0.055, true)
	elif wall_id == "imperial_capital":
		canvas.draw_line(a + shadow_vec * 1.5, b + shadow_vec * 1.5, Color(0.03, 0.05, 0.09, 0.48), 0.30, true)
		canvas.draw_line(a, b, Color("#1e293b"), 0.25, true)
		canvas.draw_line(a, b, Color("#94a3b8"), 0.17, true)
		canvas.draw_line(a, b, Color("#f8fafc"), 0.08, true)
		var count_ic: int = maxi(2, int(seg_len / 0.18))
		for i in range(1, count_ic):
			var pic: Vector2 = a.lerp(b, float(i) / float(count_ic))
			canvas.draw_line(pic, pic + n_out * 0.18, Color("#e2e8f0"), 0.06, true)
			canvas.draw_line(pic - dir * 0.03, pic + dir * 0.03, Color("#eab308"), 0.03, true)

func _draw_wall_corner(canvas: Node2D, wall_id: String, pt: Vector2) -> void:
	var sh := Vector2(0.03, 0.04)
	if wall_id == "barbarian_city":
		canvas.draw_circle(pt + sh, 0.095, Color(0.04, 0.03, 0.02, 0.38))
		canvas.draw_circle(pt, 0.09, Color("#5c3314"))
		canvas.draw_circle(pt, 0.06, Color("#c27b42"))
	elif wall_id == "imperial_city":
		canvas.draw_circle(pt + sh, 0.125, Color(0.05, 0.07, 0.10, 0.40))
		canvas.draw_circle(pt, 0.12, Color("#475569"))
		canvas.draw_circle(pt, 0.085, Color("#e2e8f0"))
	elif wall_id == "barbarian_kingdom":
		var half: float = 0.14
		canvas.draw_rect(Rect2(pt + sh - Vector2(half, half), Vector2(half * 2.0, half * 2.0)), Color(0.04, 0.03, 0.02, 0.40), true)
		canvas.draw_rect(Rect2(pt - Vector2(half, half), Vector2(half * 2.0, half * 2.0)), Color("#4a280e"), true)
		canvas.draw_rect(Rect2(pt - Vector2(half * 0.72, half * 0.72), Vector2(half * 1.44, half * 1.44)), Color("#b45309"), true)
	elif wall_id == "imperial_capital":
		canvas.draw_circle(pt + sh * 1.3, 0.23, Color(0.03, 0.05, 0.09, 0.46))
		canvas.draw_circle(pt, 0.22, Color("#1e293b"))
		canvas.draw_circle(pt, 0.18, Color("#cbd5e1"))
		canvas.draw_circle(pt, 0.10, Color("#eab308"))

class _RealisticDrawLayer:
	extends Node2D
	var _draw_cb: Callable

	func _init(cb: Callable) -> void:
		_draw_cb = cb

	func _draw() -> void:
		if _draw_cb.is_valid():
			_draw_cb.call(self)
