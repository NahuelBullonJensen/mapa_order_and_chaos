class_name WorldStreaming
extends RefCounted
## Motor de Streaming Infinito para Godot 4:
## - Cadena fija T0 < H1 < T2 < H3 < T4 < ... < T12 (Algoritmo 2)
## - Solo Gusano Global 3x (T -> H -> T) Variante A (0 grados)
## - Limites de zoom exactos: cuadrado inscrito en T4 (Zoom Out) hasta 12000 (Zoom In 1/16 Kite)

const MAX_ZOOM_SCALE: float = 12000.0
const GLOBAL_R120: Dictionary = {"rot": 2, "refl": 0, "tx": 4, "ty": -2}

const ORIGIN_HEX_OPTIONS: Array = [
	{"id": "core4", "q": 0, "r": 0, "eis": [0, 0], "label": "Hexagono Nucleo [0,0] (4 cometas)"},
	{"id": "wingA", "q": 1, "r": 0, "eis": [4, -2], "label": "Hexagono Ala A [4,-2] (2 cometas)"},
	{"id": "wingB", "q": 0, "r": 1, "eis": [2, 2], "label": "Hexagono Ala B [2,2] (2 cometas)"}
]

static var _root_anchor_cache: Dictionary = {}
static var _t4_square_cache: Dictionary = {}

static func global_r240() -> Dictionary:
	return EisensteinGrid.compose_transform(GLOBAL_R120, GLOBAL_R120)

static func find_origin_option(origin_id: String) -> Dictionary:
	for opt in ORIGIN_HEX_OPTIONS:
		if String(opt["id"]) == origin_id:
			return opt
	return ORIGIN_HEX_OPTIONS[0]

static func eis_to_axial(ca: int, cb: int) -> Dictionary:
	return {
		"q": roundi(float(ca - cb) / 6.0),
		"r": roundi(float(ca + 2 * cb) / 6.0)
	}

static func axial_to_display(ca: int, cb: int, origin_id: String) -> Dictionary:
	var raw: Dictionary = eis_to_axial(ca, cb)
	var orig: Dictionary = find_origin_option(origin_id)
	return {"q": int(raw["q"]) - int(orig["q"]), "r": int(raw["r"]) - int(orig["r"])}

static func display_axial_to_eis(q_disp: int, r_disp: int, origin_id: String) -> Array:
	var orig: Dictionary = find_origin_option(origin_id)
	return EisensteinGrid.hex_center(q_disp + int(orig["q"]), r_disp + int(orig["r"]))

static func axial_to_world_xy(q_disp: int, r_disp: int, origin_id: String) -> Array:
	return EisensteinGrid.eis_to_xy(display_axial_to_eis(q_disp, r_disp, origin_id))

static func world_xy_to_axial(x: float, y: float, origin_id: String) -> Dictionary:
	var q_plus_r: float = x / 3.0
	var r_minus_q: float = y / (2.0 * EisensteinGrid.HR3)
	var q_raw: int = roundi(0.5 * (q_plus_r - r_minus_q))
	var r_raw: int = roundi(0.5 * (q_plus_r + r_minus_q))
	var orig: Dictionary = find_origin_option(origin_id)
	return {"q": q_raw - int(orig["q"]), "r": r_raw - int(orig["r"])}

static func get_anchored_root_info(even_level: int) -> Dictionary:
	var raw_lv: int = even_level if even_level % 2 == 0 else even_level + 1
	var lv: int = clampi(raw_lv, 4, HTPFInfinite.MAX_LEVEL)
	if _root_anchor_cache.has(lv):
		return _root_anchor_cache[lv]

	var level_map: Dictionary = HTPFInfinite.get_disjoint_level(lv)
	var node: Dictionary = level_map["T"]
	var total_xf: Dictionary = EisensteinGrid.ident_xf()
	for cur_lv in range(lv, 0, -1):
		var ch_idx: int = 0 if cur_lv % 2 == 0 else 3
		var ch: Dictionary = node["children"][ch_idx]
		total_xf = EisensteinGrid.compose_transform(total_xf, ch["xf"])
		node = ch["node"]

	var base_hats: Dictionary = HTPFInfinite.get_base_hats()
	total_xf = EisensteinGrid.compose_transform(total_xf, base_hats["T"][0]["xf"])
	var inv_anchor: Dictionary = EisensteinGrid.invert_transform(total_xf)
	var inv_aff: Array = EisensteinGrid.xf_to_affine(inv_anchor)
	var root_node: Dictionary = level_map["T"]
	var shape_xy: Array = []
	for p in root_node["shapeXY"]:
		shape_xy.append(HTPFInfinite.trans_pt(inv_aff, p))
	var bounds: Dictionary = RulesEvaluator.compute_poly_bounds(shape_xy)

	var info: Dictionary = {
		"level": lv,
		"node": root_node,
		"invAnchor": inv_anchor,
		"shapeXY": shape_xy,
		"bounds": bounds,
		"center": HTPFInfinite.trans_pt(inv_aff, root_node["center"]),
		"boundRadius": float(root_node["boundRadius"])
	}
	_root_anchor_cache[lv] = info
	return info

static func get_t4_inscribed_square() -> Dictionary:
	if not _t4_square_cache.is_empty():
		return _t4_square_cache
	var t4_info: Dictionary = get_anchored_root_info(4)
	var tri: Array = t4_info["shapeXY"]
	var best_s: float = 0.0
	var best_cx: float = float(t4_info["center"][0])
	var best_cy: float = float(t4_info["center"][1])

	for cx_i in range(-35, 36):
		var s: float = 0.0
		for cy_i in range(-35, 36):
			s = _max_side_at(float(cx_i), float(cy_i), tri)
			if s > best_s:
				best_s = s
				best_cx = float(cx_i)
				best_cy = float(cy_i)

	var base_cx: float = best_cx
	var base_cy: float = best_cy
	for dx_i in range(-8, 9):
		for dy_i in range(-8, 9):
			var cx_f: float = base_cx + float(dx_i) * 0.15
			var cy_f: float = base_cy + float(dy_i) * 0.15
			var s2: float = _max_side_at(cx_f, cy_f, tri)
			if s2 > best_s:
				best_s = s2
				best_cx = cx_f
				best_cy = cy_f

	var half: float = best_s * 0.5
	_t4_square_cache = {
		"side": best_s,
		"half": half,
		"cx": best_cx,
		"cy": best_cy,
		"minX": best_cx - half,
		"maxX": best_cx + half,
		"minY": best_cy - half,
		"maxY": best_cy + half,
		"t4Poly": tri
	}
	return _t4_square_cache

static func _square_fits(cx: float, cy: float, s: float, tri: Array) -> bool:
	var h: float = s * 0.5
	return HTPFInfinite.point_in_poly([cx - h, cy - h], tri) and \
		   HTPFInfinite.point_in_poly([cx + h, cy - h], tri) and \
		   HTPFInfinite.point_in_poly([cx + h, cy + h], tri) and \
		   HTPFInfinite.point_in_poly([cx - h, cy + h], tri)

static func _max_side_at(cx: float, cy: float, tri: Array) -> float:
	if not HTPFInfinite.point_in_poly([cx, cy], tri):
		return 0.0
	var lo: float = 0.0
	var hi: float = 240.0
	for _it in range(30):
		var mid: float = (lo + hi) * 0.5
		if _square_fits(cx, cy, mid, tri):
			lo = mid
		else:
			hi = mid
	return lo

static func compute_zoom_limits(css_width: float, css_height: float) -> Dictionary:
	var w: float = maxf(100.0, css_width)
	var h: float = maxf(100.0, css_height)
	var sq: Dictionary = get_t4_inscribed_square()
	var max_visible_span: float = 0.96 * float(sq["side"])
	var min_scale: float = maxf(w / max_visible_span, h / max_visible_span)
	return {
		"minScale": min_scale,
		"maxScale": MAX_ZOOM_SCALE,
		"maxVisibleSpan": max_visible_span
	}

static func _bounds_inside_root(root_info: Dictionary, b: Dictionary) -> bool:
	var tri: Array = root_info["shapeXY"]
	return HTPFInfinite.point_in_poly([b["minX"], b["minY"]], tri) and \
		   HTPFInfinite.point_in_poly([b["maxX"], b["minY"]], tri) and \
		   HTPFInfinite.point_in_poly([b["maxX"], b["maxY"]], tri) and \
		   HTPFInfinite.point_in_poly([b["minX"], b["maxY"]], tri)

static func _rotate_bounds_r240(b: Dictionary) -> Dictionary:
	var aff: Array = EisensteinGrid.xf_to_affine(global_r240())
	var corners: Array = [
		HTPFInfinite.trans_pt(aff, [b["minX"], b["minY"]]),
		HTPFInfinite.trans_pt(aff, [b["maxX"], b["minY"]]),
		HTPFInfinite.trans_pt(aff, [b["maxX"], b["maxY"]]),
		HTPFInfinite.trans_pt(aff, [b["minX"], b["maxY"]])
	]
	var min_x: float = INF
	var min_y: float = INF
	var max_x: float = -INF
	var max_y: float = -INF
	for c in corners:
		min_x = minf(min_x, float(c[0]))
		min_y = minf(min_y, float(c[1]))
		max_x = maxf(max_x, float(c[0]))
		max_y = maxf(max_y, float(c[1]))
	return {"minX": min_x - 10.0, "maxX": max_x + 10.0, "minY": min_y - 10.0, "maxY": max_y + 10.0}

static func select_covering_root_level(req_bounds: Dictionary, rot_bounds: Dictionary) -> Dictionary:
	for lv in range(4, HTPFInfinite.MAX_LEVEL + 1, 2):
		var info: Dictionary = get_anchored_root_info(lv)
		if _bounds_inside_root(info, req_bounds) and _bounds_inside_root(info, rot_bounds):
			return info
	return get_anchored_root_info(HTPFInfinite.MAX_LEVEL)

static func query_hat_xf_keys_in_bounds(root_info: Dictionary, rot_bounds: Dictionary) -> Dictionary:
	var xf_set: Dictionary = {}
	_walk_xf_keys(
		root_info["node"],
		root_info["invAnchor"],
		float(rot_bounds["minX"]),
		float(rot_bounds["maxX"]),
		float(rot_bounds["minY"]),
		float(rot_bounds["maxY"]),
		xf_set
	)
	return xf_set

static func _walk_xf_keys(node: Dictionary, xf: Dictionary, min_x: float, max_x: float, min_y: float, max_y: float, xf_set: Dictionary) -> void:
	var aff: Array = EisensteinGrid.xf_to_affine(xf)
	var c: Array = HTPFInfinite.trans_pt(aff, node["center"])
	var r: float = float(node["boundRadius"]) + 3.0
	if float(c[0]) + r < min_x or float(c[0]) - r > max_x or float(c[1]) + r < min_y or float(c[1]) - r > max_y:
		return
	if int(node["level"]) == 0:
		for h in node["hats"]:
			var tot_xf: Dictionary = EisensteinGrid.compose_transform(xf, h["xf"])
			xf_set[EisensteinGrid.xf_key(tot_xf)] = true
		return
	for ch in node["children"]:
		_walk_xf_keys(ch["node"], EisensteinGrid.compose_transform(xf, ch["xf"]), min_x, max_x, min_y, max_y, xf_set)

static func query_world_region(root_info: Dictionary, req_bounds: Dictionary) -> Dictionary:
	var acc: Dictionary = {
		"hats": [],
		"seenHats": {},
		"kiteToHat": {},
		"metatilesByLevel": {0: [], 1: [], 2: [], 3: [], 4: []},
		"seenMetaIds": {},
		"minX": float(req_bounds["minX"]),
		"maxX": float(req_bounds["maxX"]),
		"minY": float(req_bounds["minY"]),
		"maxY": float(req_bounds["maxY"])
	}
	_walk_region(root_info["node"], root_info["invAnchor"], [], [], acc)
	return {
		"hats": acc["hats"],
		"kiteToHat": acc["kiteToHat"],
		"metatilesByLevel": acc["metatilesByLevel"]
	}

static func _walk_region(node: Dictionary, xf: Dictionary, meta_ids_0_to_4: Array, kinds_0_to_4: Array, acc: Dictionary) -> void:
	var aff: Array = EisensteinGrid.xf_to_affine(xf)
	var c: Array = HTPFInfinite.trans_pt(aff, node["center"])
	var r: float = float(node["boundRadius"]) + 4.0
	if float(c[0]) + r < float(acc["minX"]) or float(c[0]) - r > float(acc["maxX"]) or \
	   float(c[1]) + r < float(acc["minY"]) or float(c[1]) - r > float(acc["maxY"]):
		return

	var next_ids: Array = meta_ids_0_to_4
	var next_kinds: Array = kinds_0_to_4
	var n_lv: int = int(node["level"])
	if n_lv <= 4:
		var xf_str: String = EisensteinGrid.xf_key(xf)
		var meta_id: String = "L%d_%s_%s" % [n_lv, String(node["kind"]), xf_str]
		if not acc["seenMetaIds"].has(meta_id):
			acc["seenMetaIds"][meta_id] = true
			var shape_xy: Array = []
			for p in node["shapeXY"]:
				shape_xy.append(HTPFInfinite.trans_pt(aff, p))
			acc["metatilesByLevel"][n_lv].append({
				"id": meta_id,
				"level": n_lv,
				"kind": node["kind"],
				"shapeXY": shape_xy,
				"center": c,
				"bounds": RulesEvaluator.compute_poly_bounds(shape_xy)
			})
		next_ids = [meta_id]
		next_ids.append_array(meta_ids_0_to_4)
		next_kinds = [node["kind"]]
		next_kinds.append_array(kinds_0_to_4)

	if n_lv == 0:
		var hats_src: Array = node["hats"]
		for hi in range(hats_src.size()):
			var tot_xf: Dictionary = EisensteinGrid.compose_transform(xf, hats_src[hi]["xf"])
			var xf_k: String = EisensteinGrid.xf_key(tot_xf)
			if acc["seenHats"].has(xf_k):
				continue
			var poly: Array = HTPFInfinite.get_hat_polygon_xy(tot_xf)
			var b: Dictionary = RulesEvaluator.compute_poly_bounds(poly)
			if float(b["maxX"]) < float(acc["minX"]) or float(b["minX"]) > float(acc["maxX"]) or \
			   float(b["maxY"]) < float(acc["minY"]) or float(b["minY"]) > float(acc["maxY"]):
				continue
			acc["seenHats"][xf_k] = true
			var world_kites: Array = []
			for k in range(8):
				world_kites.append(EisensteinGrid.transform_kite(tot_xf, HTPFInfinite.HAT_KITES[k]))
			var hat_obj: Dictionary = {
				"id": (acc["hats"] as Array).size(),
				"xf": tot_xf,
				"xfKey": xf_k,
				"affine": EisensteinGrid.xf_to_affine(tot_xf),
				"poly": poly,
				"bounds": b,
				"center": RulesEvaluator.poly_center_xy(poly),
				"isReflected": int(tot_xf["refl"]) == 1,
				"baseKind": next_kinds[0],
				"hatIdx": hi,
				"kinds": next_kinds,
				"metaIds": next_ids,
				"worldKites": world_kites,
				"coreHex": [int(world_kites[0][0]), int(world_kites[0][1])]
			}
			hat_obj["missingCoreHex"] = RulesEvaluator.find_missing_core_hex_sectors(hat_obj)
			acc["hats"].append(hat_obj)
			for k in range(8):
				var wk: Array = world_kites[k]
				var w_key: String = "%d,%d,%d" % [int(wk[0]), int(wk[1]), int(wk[2])]
				if not acc["kiteToHat"].has(w_key):
					acc["kiteToHat"][w_key] = hat_obj
		return

	for ch in node["children"]:
		_walk_region(ch["node"], EisensteinGrid.compose_transform(xf, ch["xf"]), next_ids, next_kinds, acc)

static func compute_global_worm_a_keys(hats: Array, root_info: Dictionary, padded_bounds: Dictionary) -> Dictionary:
	var rot_bounds: Dictionary = _rotate_bounds_r240(padded_bounds)
	var rot_xf_keys: Dictionary = query_hat_xf_keys_in_bounds(root_info, rot_bounds)
	var r240: Dictionary = global_r240()
	var worm_keys: Dictionary = {}
	for h in hats:
		var rot_k: String = EisensteinGrid.xf_key(EisensteinGrid.compose_transform(r240, h["xf"]))
		if not rot_xf_keys.has(rot_k):
			worm_keys[h["xfKey"]] = true
	return worm_keys

static func eval_quad_bilinear(v: float, u: float, p0: Array, p1: Array, p2: Array, p3: Array) -> Array:
	var iu: float = 1.0 - u
	var iv: float = 1.0 - v
	return [
		iu * iv * float(p0[0]) + u * iv * float(p1[0]) + u * v * float(p2[0]) + iu * v * float(p3[0]),
		iu * iv * float(p0[1]) + u * iv * float(p1[1]) + u * v * float(p2[1]) + iu * v * float(p3[1])
	]

static func world_xy_to_sub_kite(x: float, y: float, verts_xy: Array) -> Dictionary:
	if verts_xy.size() != 4:
		return {}
	var p0: Array = verts_xy[0]
	var p1: Array = verts_xy[1]
	var p2: Array = verts_xy[2]
	var p3: Array = verts_xy[3]
	var u: float = 0.5
	var v: float = 0.5
	for _it in range(6):
		var cur: Array = eval_quad_bilinear(v, u, p0, p1, p2, p3)
		var rx: float = x - float(cur[0])
		var ry: float = y - float(cur[1])
		if rx * rx + ry * ry < 1e-18:
			break
		var iv: float = 1.0 - v
		var iu: float = 1.0 - u
		var dux: float = iv * (float(p1[0]) - float(p0[0])) + v * (float(p2[0]) - float(p3[0]))
		var duy: float = iv * (float(p1[1]) - float(p0[1])) + v * (float(p2[1]) - float(p3[1]))
		var dvx: float = iu * (float(p3[0]) - float(p0[0])) + u * (float(p2[0]) - float(p1[0]))
		var dvy: float = iu * (float(p3[1]) - float(p0[1])) + u * (float(p2[1]) - float(p1[1]))
		var det: float = dux * dvy - duy * dvx
		if absf(det) < 1e-12:
			break
		u = clampf(u + (rx * dvy - ry * dvx) / det, -0.25, 1.25)
		v = clampf(v + (dux * ry - duy * rx) / det, -0.25, 1.25)
	var uc: float = clampf(u, 0.0, 0.999999)
	var vc: float = clampf(v, 0.0, 0.999999)
	return {
		"u": uc,
		"v": vc,
		"subU": clampi(floori(uc * 4.0), 0, 3),
		"subV": clampi(floori(vc * 4.0), 0, 3)
	}

class StreamingSession:
	extends RefCounted

	var origin_id: String = "core4"
	var max_cache_entries: int = 16
	var rules_state: Dictionary = {"biomeRules": [], "metatileGridRules": []}
	var default_rules_payload: Dictionary = {}
	var data_version: int = 1
	var config_version: int = 1
	var current_bundle: Dictionary = {}
	var window_cache: Dictionary = {}
	var cache_order: Array = []

	func _init(rules_payload: Dictionary = {}, p_origin_id: String = "core4", p_max_cache: int = 16) -> void:
		origin_id = WorldStreaming.find_origin_option(p_origin_id)["id"]
		max_cache_entries = p_max_cache
		default_rules_payload = rules_payload
		rules_state = RulesEvaluator.normalize_rules_payload(rules_payload, rules_payload)

	func invalidate_cache() -> void:
		window_cache.clear()
		cache_order.clear()
		config_version += 1
		data_version += 1

	func set_origin_hex(next_id: String) -> void:
		var resolved: String = String(WorldStreaming.find_origin_option(next_id)["id"])
		if resolved != origin_id:
			origin_id = resolved
			invalidate_cache()

	func load_rules_payload(payload: Variant) -> void:
		rules_state = RulesEvaluator.normalize_rules_payload(payload, default_rules_payload)
		invalidate_cache()

	func set_grid_level_enabled(level: int, enabled: bool) -> void:
		var grids: Array = rules_state.get("metatileGridRules", [])
		for i in range(grids.size()):
			if int(grids[i].get("outlineLevel", 0)) == level:
				grids[i]["enabled"] = enabled
		invalidate_cache()

	func toggle_rule_enabled(rule_id: String, enabled: bool) -> void:
		for key in ["biomeRules", "metatileGridRules"]:
			var arr: Array = rules_state.get(key, [])
			for r in arr:
				if String(r.get("id", "")) == rule_id:
					r["enabled"] = enabled
					invalidate_cache()
					return

	func compute_padded_bounds(view_bounds: Dictionary) -> Dictionary:
		var vw: float = maxf(1.0, float(view_bounds["maxX"]) - float(view_bounds["minX"]))
		var vh: float = maxf(1.0, float(view_bounds["maxY"]) - float(view_bounds["minY"]))
		var pad: float = clampf(0.32 * maxf(vw, vh), 14.0, 28.0)
		return {
			"minX": float(view_bounds["minX"]) - pad,
			"maxX": float(view_bounds["maxX"]) + pad,
			"minY": float(view_bounds["minY"]) - pad,
			"maxY": float(view_bounds["maxY"]) + pad
		}

	func view_fits_comfortably(view_bounds: Dictionary, loaded_bounds: Dictionary) -> bool:
		if loaded_bounds.is_empty():
			return false
		var vw: float = maxf(0.5, float(view_bounds["maxX"]) - float(view_bounds["minX"]))
		var vh: float = maxf(0.5, float(view_bounds["maxY"]) - float(view_bounds["minY"]))
		var margin: float = clampf(0.12 * minf(vw, vh), 4.0, 8.0)
		return float(view_bounds["minX"]) >= float(loaded_bounds["minX"]) + margin and \
			   float(view_bounds["maxX"]) <= float(loaded_bounds["maxX"]) - margin and \
			   float(view_bounds["minY"]) >= float(loaded_bounds["minY"]) + margin and \
			   float(view_bounds["maxY"]) <= float(loaded_bounds["maxY"]) - margin

	func _make_quantized_key(padded: Dictionary) -> String:
		var q: float = 8.0
		return "%d|%s|%d,%d,%d,%d" % [
			config_version,
			origin_id,
			roundi(float(padded["minX"]) / q),
			roundi(float(padded["maxX"]) / q),
			roundi(float(padded["minY"]) / q),
			roundi(float(padded["maxY"]) / q)
		]

	func _to_axial_disp(ca: int, cb: int) -> Dictionary:
		return WorldStreaming.axial_to_display(ca, cb, origin_id)

	func update_for_viewport(view_bounds: Dictionary, force_refresh: bool = false) -> Dictionary:
		if not force_refresh and not current_bundle.is_empty() and int(current_bundle["configVersion"]) == config_version:
			if view_fits_comfortably(view_bounds, current_bundle["loadedBounds"]):
				return {"bundle": current_bundle, "updated": false, "cacheHit": true}

		var padded: Dictionary = compute_padded_bounds(view_bounds)
		var ckey: String = _make_quantized_key(padded)
		if not force_refresh and window_cache.has(ckey):
			var cached: Dictionary = window_cache[ckey]
			if view_fits_comfortably(view_bounds, cached["loadedBounds"]):
				cache_order.erase(ckey)
				cache_order.append(ckey)
				current_bundle = cached
				return {"bundle": cached, "updated": true, "cacheHit": true}

		var rot_bounds: Dictionary = WorldStreaming._rotate_bounds_r240(padded)
		var root_info: Dictionary = WorldStreaming.select_covering_root_level(padded, rot_bounds)
		var q_res: Dictionary = WorldStreaming.query_world_region(root_info, padded)
		var worm_keys: Dictionary = WorldStreaming.compute_global_worm_a_keys(q_res["hats"], root_info, padded)

		var raw_hexes: Array = EisensteinGrid.get_visible_hexagons(padded, 1400)
		var hexes: Array = []
		for hx in raw_hexes:
			var d_ax: Dictionary = WorldStreaming.axial_to_display(int(hx["ca"]), int(hx["cb"]), origin_id)
			hexes.append({
				"q": d_ax["q"],
				"r": d_ax["r"],
				"ca": hx["ca"],
				"cb": hx["cb"],
				"centerXY": hx["centerXY"],
				"vertsXY": hx["verticesXY"]
			})

		var all_rules: Array = (rules_state["metatileGridRules"] as Array).duplicate()
		all_rules.append_array(rules_state["biomeRules"])

		var eval_res: Dictionary = RulesEvaluator.evaluate_rules({
			"hats": q_res["hats"],
			"kiteToHat": q_res["kiteToHat"],
			"metatilesByLevel": q_res["metatilesByLevel"],
			"wormXfKeys": worm_keys
		}, all_rules, _to_axial_disp)

		data_version += 1
		var bundle: Dictionary = {
			"dataVersion": data_version,
			"configVersion": config_version,
			"originId": origin_id,
			"rootLevel": int(root_info["level"]),
			"loadedBounds": padded,
			"hats": q_res["hats"],
			"kiteToHat": q_res["kiteToHat"],
			"metatilesByLevel": q_res["metatilesByLevel"],
			"hexes": hexes,
			"wormXfKeys": worm_keys,
			"rules": all_rules,
			"biomeRules": rules_state["biomeRules"],
			"metatileGridRules": rules_state["metatileGridRules"],
			"evalResult": eval_res
		}

		window_cache[ckey] = bundle
		cache_order.append(ckey)
		while cache_order.size() > max_cache_entries:
			var oldest: String = String(cache_order.pop_front())
			window_cache.erase(oldest)

		current_bundle = bundle
		return {"bundle": bundle, "updated": true, "cacheHit": false}
