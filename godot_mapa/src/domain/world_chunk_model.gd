class_name WorldChunkModel
extends RefCounted
## Convierte un bundle geometrico de `WorldStreaming` en objetos de dominio puros:
##  - `kite_cells`: todas las cometas clasificadas en sea_worm (Mar), forest, meadow o meadow_default
##  - `mountains`: centros hexagonales de montana
##  - `rivers`: cauces procedurales deterministas desde montanas hacia el Mar
##  - `wall_segments` y `wall_corners`: perimetros externos de asentamientos resueltos por capa
##  - `buildings`, `units`, `events`, `pve_locations`: contenedores comunes preparados

static func hash_eis(a: int, b: int, c: int) -> int:
	var h: int = (a * 73856093) ^ (b * 19349663) ^ (c * 83492791)
	h = ((h >> 16) ^ h) * 0x45d9f3b
	h = ((h >> 16) ^ h) & 0x7fffffff
	return h

static func hash_float01(a: int, b: int, c: int) -> float:
	return float(hash_eis(a, b, c) % 100000) / 100000.0

static func build_from_bundle(bundle: Dictionary, catalog: CatalogRegistry) -> Dictionary:
	var ev: Dictionary = bundle.get("evalResult", {})
	var hats: Array = bundle.get("hats", [])
	var kite_to_hat: Dictionary = bundle.get("kiteToHat", {})
	var worm_xf_keys: Dictionary = bundle.get("wormXfKeys", {})

	# 1. Mapear bioma explicito por cometa (k0/k1) y asentamiento ganador por Hat
	var kite_biome_override: Dictionary = {}
	for kd in ev.get("kiteDraws", []):
		var rid_k: String = String(kd.get("ruleId", ""))
		var wk_key: String = String(kd.get("wkKey", ""))
		if rid_k == "r_meadow_adj1":
			kite_biome_override[wk_key] = "meadow"
		elif rid_k == "r_forest_adj2":
			kite_biome_override[wk_key] = "forest"

	var hat_settlement: Dictionary = {}
	for hd in ev.get("hatDraws", []):
		var rid_h: String = String(hd.get("ruleId", ""))
		var wall_id: String = catalog.get_wall_id_for_rule(rid_h)
		if not wall_id.is_empty():
			var h_key: String = String(hd.get("xfKey", ""))
			var w_def: Dictionary = catalog.get_wall(wall_id)
			var lay: int = int(hd.get("layer", w_def.get("priority_layer", 20)))
			var prev: Variant = hat_settlement.get(h_key, null)
			if prev == null or lay > int((prev as Dictionary)["layer"]):
				hat_settlement[h_key] = {
					"wall_id": wall_id,
					"wall_def": w_def,
					"layer": lay,
					"rule_id": rid_h
				}

	# 2. Clasificar todas las cometas de la ventana (fallback = meadow_default)
	var kite_cells: Array = []
	var kite_cell_by_key: Dictionary = {}
	var sea_points: Array = []
	var default_biome: String = catalog.default_biome_id

	for h in hats:
		var is_sea: bool = worm_xf_keys.has(h["xfKey"])
		var sett: Dictionary = hat_settlement.get(h["xfKey"], {})
		var sett_id: String = String(sett.get("wall_id", ""))
		for k in range(8):
			var wk: Array = h["worldKites"][k]
			var ca: int = int(wk[0])
			var cb: int = int(wk[1])
			var sec: int = int(wk[2])
			var wk_key: String = "%d,%d,%d" % [ca, cb, sec]
			var verts_xy: Array = EisensteinGrid.kite_vertices_xy(ca, cb, sec)
			var ctr_xy: Array = RulesEvaluator.poly_center_xy(verts_xy)

			var biome_id: String = default_biome
			if is_sea:
				biome_id = "sea_worm"
				sea_points.append(ctr_xy)
			elif kite_biome_override.has(wk_key):
				biome_id = String(kite_biome_override[wk_key])

			var seed_val: int = hash_eis(ca, cb, sec)
			var cell: Dictionary = {
				"wkKey": wk_key,
				"wk": wk,
				"ca": ca,
				"cb": cb,
				"sector": sec,
				"ownerHatXf": h["xfKey"],
				"settlementId": sett_id,
				"biomeId": biome_id,
				"vertsXY": verts_xy,
				"centerXY": ctr_xy,
				"seed": seed_val,
				"moisture": hash_float01(ca + 17, cb - 23, sec)
			}
			kite_cells.append(cell)
			kite_cell_by_key[wk_key] = cell

	# 3. Extraer montanas desde `vertexDraws` de r_mountain_center
	var mountains: Array = []
	var mountain_vertex_keys: Dictionary = {}
	for vd in ev.get("vertexDraws", []):
		if String(vd.get("ruleId", "")) == "r_mountain_center":
			var pt: Array = vd["pt"]
			var eis: Array = vd.get("eis", [0, 0])
			var m_seed: int = hash_eis(int(eis[0]), int(eis[1]), 99)
			mountains.append({
				"pt": pt,
				"eis": eis,
				"seed": m_seed,
				"radius": 2.35 + hash_float01(int(eis[0]), int(eis[1]), 5) * 0.45,
				"elevation": 0.75 + hash_float01(int(eis[0]), int(eis[1]), 11) * 0.25
			})
			mountain_vertex_keys["%d,%d" % [int(eis[0]), int(eis[1])]] = true

	# 4. Extraer segmentos de muralla en el perimetro externo resueltos por capa (sin duplicados)
	var winning_edges: Dictionary = {}
	var boundary_segs: Array = HTPFInfinite.get_hat_boundary_segments()
	for h in hats:
		var h_xf_key: String = String(h["xfKey"])
		if not hat_settlement.has(h_xf_key):
			continue
		var s_info: Dictionary = hat_settlement[h_xf_key]
		var s_wall_id: String = String(s_info["wall_id"])
		var s_layer: int = int(s_info["layer"])
		var wk_list: Array = h["worldKites"]
		var h_xf: Dictionary = h["xf"]

		for seg in boundary_segs:
			var wk_b: Array = wk_list[int(seg["kiteIdx"])]
			var vs: Array = EisensteinGrid.kite_vertices_eis(int(wk_b[0]), int(wk_b[1]), int(wk_b[2]))
			var a_eis: Array = EisensteinGrid.apply_transform(h_xf, seg["aEis"])
			var b_eis: Array = EisensteinGrid.apply_transform(h_xf, seg["bEis"])
			var we: int = -1
			for e in range(4):
				var qa: Array = vs[e]
				var qb: Array = vs[(e + 1) % 4]
				if (int(a_eis[0]) == int(qa[0]) and int(a_eis[1]) == int(qa[1]) and int(b_eis[0]) == int(qb[0]) and int(b_eis[1]) == int(qb[1])) or \
				   (int(a_eis[0]) == int(qb[0]) and int(a_eis[1]) == int(qb[1]) and int(b_eis[0]) == int(qa[0]) and int(b_eis[1]) == int(qa[1])):
					we = e
					break
			if we < 0:
				continue
			var nb: Array = EisensteinGrid.kite_neighbor(int(wk_b[0]), int(wk_b[1]), int(wk_b[2]), we)
			var nb_key: String = "%d,%d,%d" % [int(nb[0]), int(nb[1]), int(nb[2])]
			if kite_to_hat.has(nb_key):
				var nb_hat: Dictionary = kite_to_hat[nb_key]
				var nb_sett: Variant = hat_settlement.get(String(nb_hat["xfKey"]), null)
				if nb_sett != null and String((nb_sett as Dictionary)["wall_id"]) == s_wall_id:
					continue

			var ka: String = "%d,%d" % [int(a_eis[0]), int(a_eis[1])]
			var kb: String = "%d,%d" % [int(b_eis[0]), int(b_eis[1])]
			var ek: String = (ka + "|" + kb) if ka < kb else (kb + "|" + ka)
			var existing: Variant = winning_edges.get(ek, null)
			if existing != null and int((existing as Dictionary)["layer"]) >= s_layer:
				continue

			var a_xy: Array = EisensteinGrid.eis_to_xy(a_eis)
			var b_xy: Array = EisensteinGrid.eis_to_xy(b_eis)
			var dx: float = float(b_xy[0]) - float(a_xy[0])
			var dy: float = float(b_xy[1]) - float(a_xy[1])
			var dlen: float = maxf(1e-6, EisensteinGrid.hypot_xy(dx, dy))
			var mid_x: float = (float(a_xy[0]) + float(b_xy[0])) * 0.5
			var mid_y: float = (float(a_xy[1]) + float(b_xy[1])) * 0.5
			var owner_ctr: Array = RulesEvaluator.poly_center_xy(EisensteinGrid.kite_vertices_xy(int(wk_b[0]), int(wk_b[1]), int(wk_b[2])))
			var nx: float = -dy / dlen
			var ny: float = dx / dlen
			if nx * (mid_x - float(owner_ctr[0])) + ny * (mid_y - float(owner_ctr[1])) < 0.0:
				nx = -nx
				ny = -ny

			winning_edges[ek] = {
				"edgeKey": ek,
				"wallId": s_wall_id,
				"wallDef": s_info["wall_def"],
				"layer": s_layer,
				"aKey": ka,
				"bKey": kb,
				"aXY": a_xy,
				"bXY": b_xy,
				"normalXY": [nx, ny],
				"length": dlen
			}

	var wall_segments: Array = winning_edges.values()
	var corners_map: Dictionary = {}
	for ws in wall_segments:
		var wlay: int = int(ws["layer"])
		for idx_pair in [[ws["aKey"], ws["aXY"]], [ws["bKey"], ws["bXY"]]]:
			var vk: String = String(idx_pair[0])
			var vpt: Array = idx_pair[1]
			var prev_c: Variant = corners_map.get(vk, null)
			if prev_c == null or wlay > int((prev_c as Dictionary)["layer"]):
				corners_map[vk] = {
					"vertexKey": vk,
					"pt": vpt,
					"wallId": ws["wallId"],
					"wallDef": ws["wallDef"],
					"layer": wlay
				}
	var wall_corners: Array = corners_map.values()

	# 5. Generar rios procedurales deterministas desde montanas hacia el mar o cuencas
	var rivers: Array = _generate_procedural_rivers(mountains, sea_points, bundle.get("loadedBounds", {}))

	return {
		"dataVersion": int(bundle.get("dataVersion", 1)),
		"loadedBounds": bundle.get("loadedBounds", {}),
		"kite_cells": kite_cells,
		"kite_cell_by_key": kite_cell_by_key,
		"mountains": mountains,
		"rivers": rivers,
		"wall_segments": wall_segments,
		"wall_corners": wall_corners,
		"buildings": [],
		"units": [],
		"events": [],
		"pve_locations": []
	}

static func _generate_procedural_rivers(mountains: Array, sea_points: Array, loaded_bounds: Dictionary) -> Array:
	var rivers: Array = []
	for m in mountains:
		var eis: Array = m["eis"]
		var m_seed: int = int(m["seed"])
		if m_seed % 3 == 0:
			continue
		var start_xy: Array = m["pt"]
		var sx: float = float(start_xy[0])
		var sy: float = float(start_xy[1])

		# Direccion base hacia el punto de Mar mas cercano, o rumbo determinista por hash
		var dir_x: float = cos(float(m_seed % 360) * PI / 180.0)
		var dir_y: float = sin(float(m_seed % 360) * PI / 180.0)
		var best_sea_d2: float = INF
		for sp in sea_points:
			var dx_s: float = float(sp[0]) - sx
			var dy_s: float = float(sp[1]) - sy
			var d2: float = dx_s * dx_s + dy_s * dy_s
			if d2 < best_sea_d2 and d2 > 4.0:
				best_sea_d2 = d2
				var dl: float = sqrt(d2)
				dir_x = dx_s / dl
				dir_y = dy_s / dl

		# Iniciar fuera del pico central para que brote desde la falda
		var raw_pts: Array = [[sx + dir_x * 1.4, sy + dir_y * 1.4]]
		var cur_x: float = float(raw_pts[0][0])
		var cur_y: float = float(raw_pts[0][1])
		var perp_x: float = -dir_y
		var perp_y: float = dir_x
		var max_steps: int = 10 + (m_seed % 6)
		var step_len: float = 1.65

		for step in range(max_steps):
			var phase: float = float(m_seed % 100) * 0.0628 + float(step) * 0.85
			var wiggle: float = sin(phase) * 0.65
			cur_x += (dir_x + perp_x * wiggle * 0.45) * step_len
			cur_y += (dir_y + perp_y * wiggle * 0.45) * step_len
			raw_pts.append([cur_x, cur_y])
			if not loaded_bounds.is_empty():
				if cur_x < float(loaded_bounds["minX"]) or cur_x > float(loaded_bounds["maxX"]) or \
				   cur_y < float(loaded_bounds["minY"]) or cur_y > float(loaded_bounds["maxY"]):
					break
			var near_sea: bool = false
			for sp2 in sea_points:
				var dx2: float = float(sp2[0]) - cur_x
				var dy2: float = float(sp2[1]) - cur_y
				if dx2 * dx2 + dy2 * dy2 < 2.2:
					raw_pts.append([float(sp2[0]), float(sp2[1])])
					near_sea = true
					break
			if near_sea:
				break

		if raw_pts.size() >= 3:
			var smooth_pts: Array = _chaikin_smooth(raw_pts, 2)
			rivers.append({
				"sourceEis": eis,
				"pts": smooth_pts,
				"width_world": 0.17 + hash_float01(int(eis[0]), int(eis[1]), 31) * 0.07,
				"seed": m_seed
			})
	return rivers

static func _chaikin_smooth(pts: Array, iterations: int) -> Array:
	var cur: Array = pts.duplicate()
	for _it in range(iterations):
		if cur.size() < 3:
			break
		var next: Array = [cur[0]]
		for i in range(cur.size() - 1):
			var a: Array = cur[i]
			var b: Array = cur[i + 1]
			next.append([0.75 * float(a[0]) + 0.25 * float(b[0]), 0.75 * float(a[1]) + 0.25 * float(b[1])])
			next.append([0.25 * float(a[0]) + 0.75 * float(b[0]), 0.25 * float(a[1]) + 0.75 * float(b[1])])
		next.append(cur[cur.size() - 1])
		cur = next
	return cur
