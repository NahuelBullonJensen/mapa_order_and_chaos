class_name RulesEvaluator
extends RefCounted
## Evaluador declarativo de reglas JSON v3 con multi-objetivo, hatSlot y resolucion de conflictos por capas.

const TARGET_PRIORITY: Array = [
	"hat", "metatile_outline", "hex_center", "kite", "kite_vertex", "kite_edge"
]
const VALID_TARGETS: Array = [
	"hat", "kite", "hex_center", "kite_vertex", "kite_edge", "metatile_outline"
]

static func get_rule_targets(rule: Dictionary) -> Array:
	var raw: Array = []
	var t_arr: Variant = rule.get("targets", null)
	if typeof(t_arr) == TYPE_ARRAY and (t_arr as Array).size() > 0:
		raw = t_arr
	else:
		raw = [String(rule.get("target", "hat"))]
	var seen: Dictionary = {}
	var out: Array = []
	for t in raw:
		var ts: String = String(t)
		if ts in VALID_TARGETS and not seen.has(ts):
			seen[ts] = true
			out.append(ts)
	return out if out.size() > 0 else ["hat"]

static func normalize_rule_layer(r: Dictionary) -> int:
	if r.has("layer") and r["layer"] != null:
		return clampi(int(r["layer"]), 1, 99)
	return 20

static func normalize_rule_defaults(item: Dictionary, is_grid: bool, default_lv: int) -> Dictionary:
	var copy: Dictionary = item.duplicate(true)
	if not copy.has("layer") or copy["layer"] == null:
		copy["layer"] = (default_lv + 1) if is_grid else 20
	else:
		copy["layer"] = clampi(int(copy["layer"]), 1, 99)
	if not copy.has("hatSlot") or copy["hatSlot"] == null:
		copy["hatSlot"] = "any"
	copy["targets"] = get_rule_targets(copy)
	copy["target"] = copy["targets"][0]
	copy["alwaysShowLabel"] = bool(copy.get("alwaysShowLabel", false))
	copy["isGridRule"] = bool(is_grid or copy.get("isGridRule", false))
	return copy

static func normalize_rules_payload(parsed: Variant, fallback_payload: Dictionary = {}) -> Dictionary:
	var fb_grids: Array = fallback_payload.get("metatileGridRules", [])
	if typeof(parsed) == TYPE_DICTIONARY and (parsed as Dictionary).has("biomeRules"):
		var pd: Dictionary = parsed
		var biomes: Array = []
		for r in pd.get("biomeRules", []):
			biomes.append(normalize_rule_defaults(r, false, 0))
		var grids_src: Array = pd.get("metatileGridRules", [])
		if grids_src.is_empty():
			grids_src = fb_grids
		var grids: Array = []
		for g in grids_src:
			grids.append(normalize_rule_defaults(g, true, int(g.get("outlineLevel", 0))))
		return {"biomeRules": biomes, "metatileGridRules": grids}
	if typeof(parsed) == TYPE_ARRAY:
		var next_biomes: Array = []
		var grid_by_id: Dictionary = {}
		for gr in fb_grids:
			var gid: String = String(gr.get("id", ""))
			grid_by_id[gid] = normalize_rule_defaults(gr, true, int(gr.get("outlineLevel", 0)))
		for item in (parsed as Array):
			if typeof(item) != TYPE_DICTIONARY:
				continue
			var idict: Dictionary = item
			var iid: String = String(idict.get("id", ""))
			if bool(idict.get("isGridRule", false)) and grid_by_id.has(iid):
				grid_by_id[iid] = normalize_rule_defaults(idict, true, int(idict.get("outlineLevel", 0)))
			else:
				next_biomes.append(normalize_rule_defaults(idict, false, 0))
		return {"biomeRules": next_biomes, "metatileGridRules": grid_by_id.values()}
	return {"biomeRules": [], "metatileGridRules": []}

static func poly_center_xy(pts: Array) -> Array:
	if pts.is_empty():
		return [0.0, 0.0]
	var sx: float = 0.0
	var sy: float = 0.0
	for p in pts:
		sx += float(p[0])
		sy += float(p[1])
	var inv: float = 1.0 / float(pts.size())
	return [sx * inv, sy * inv]

static func compute_poly_bounds(pts: Array) -> Dictionary:
	var min_x: float = INF
	var min_y: float = INF
	var max_x: float = -INF
	var max_y: float = -INF
	for p in pts:
		var px: float = float(p[0])
		var py: float = float(p[1])
		min_x = minf(min_x, px)
		min_y = minf(min_y, py)
		max_x = maxf(max_x, px)
		max_y = maxf(max_y, py)
	return {"minX": min_x, "minY": min_y, "maxX": max_x, "maxY": max_y}

static func point_to_seg_dist(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
	var dx: float = bx - ax
	var dy: float = by - ay
	var len2: float = dx * dx + dy * dy
	if len2 < 1e-9:
		return EisensteinGrid.hypot_xy(px - ax, py - ay)
	var t: float = clampf(((px - ax) * dx + (py - ay) * dy) / len2, 0.0, 1.0)
	return EisensteinGrid.hypot_xy(px - (ax + t * dx), py - (ay + t * dy))

static func find_missing_core_hex_sectors(hat: Dictionary) -> Dictionary:
	var wk_list: Array = hat["worldKites"]
	var k0: Array = wk_list[0]
	var ca: int = int(k0[0])
	var cb: int = int(k0[1])
	var occ: Dictionary = {
		int(k0[2]): true,
		int(wk_list[1][2]): true,
		int(wk_list[6][2]): true,
		int(wk_list[7][2]): true
	}
	var first_missing: int = -1
	for s in range(6):
		if not occ.has(s) and occ.has((s + 5) % 6):
			first_missing = s
			break
	if first_missing < 0:
		return {"ca": ca, "cb": cb, "adj1": null, "adj2": null}
	var s_a: int = first_missing
	var s_b: int = (first_missing + 1) % 6
	var is_refl: bool = bool(hat["isReflected"])
	var o1: int = s_b if is_refl else s_a
	var o2: int = s_a if is_refl else s_b
	return {
		"ca": ca,
		"cb": cb,
		"adj1": [ca, cb, o1],
		"adj2": [ca, cb, o2]
	}

static func find_boundary_external_kites(hat: Dictionary) -> Array:
	var wk_list: Array = hat["worldKites"]
	var own_set: Dictionary = {}
	for k in range(8):
		var wk: Array = wk_list[k]
		own_set["%d,%d,%d" % [int(wk[0]), int(wk[1]), int(wk[2])]] = true
	var externals: Array = []
	var seen: Dictionary = {}
	var segs: Array = HTPFInfinite.get_hat_boundary_segments()
	for seg in segs:
		var wk: Array = wk_list[int(seg["kiteIdx"])]
		var vs: Array = EisensteinGrid.kite_vertices_eis(int(wk[0]), int(wk[1]), int(wk[2]))
		var a: Array = EisensteinGrid.apply_transform(hat["xf"], seg["aEis"])
		var b: Array = EisensteinGrid.apply_transform(hat["xf"], seg["bEis"])
		var we: int = -1
		for e in range(4):
			var qa: Array = vs[e]
			var qb: Array = vs[(e + 1) % 4]
			if (int(a[0]) == int(qa[0]) and int(a[1]) == int(qa[1]) and int(b[0]) == int(qb[0]) and int(b[1]) == int(qb[1])) or \
			   (int(a[0]) == int(qb[0]) and int(a[1]) == int(qb[1]) and int(b[0]) == int(qa[0]) and int(b[1]) == int(qa[1])):
				we = e
				break
		if we < 0:
			continue
		var nb: Array = EisensteinGrid.kite_neighbor(int(wk[0]), int(wk[1]), int(wk[2]), we)
		var n_key: String = "%d,%d,%d" % [int(nb[0]), int(nb[1]), int(nb[2])]
		if not own_set.has(n_key) and not seen.has(n_key):
			seen[n_key] = true
			externals.append([int(nb[0]), int(nb[1]), int(nb[2])])
	return externals

static func format_rule_label(tmpl: String, ctx: Dictionary) -> String:
	if tmpl.is_empty():
		return ""
	var kinds: Array = ctx.get("kinds", [])
	var out: String = tmpl
	out = out.replace("{q}", str(ctx["q"]) if ctx.has("q") and ctx["q"] != null else "")
	out = out.replace("{r}", str(ctx["r"]) if ctx.has("r") and ctx["r"] != null else "")
	out = out.replace("{L0}", String(kinds[0]) if kinds.size() > 0 else "")
	out = out.replace("{L1}", String(kinds[1]) if kinds.size() > 1 else "")
	out = out.replace("{L2}", String(kinds[2]) if kinds.size() > 2 else "")
	out = out.replace("{L3}", String(kinds[3]) if kinds.size() > 3 else "")
	out = out.replace("{L4}", String(kinds[4]) if kinds.size() > 4 else "")
	out = out.replace("{hi}", str(ctx["hatIdx"]) if ctx.has("hatIdx") and ctx["hatIdx"] != null else "")
	out = out.replace("{k}", str(ctx["kiteIdx"]) if ctx.has("kiteIdx") and ctx["kiteIdx"] != null else "")
	out = out.replace("{s}", str(ctx["sector"]) if ctx.has("sector") and ctx["sector"] != null else "")
	out = out.replace("{id}", str(ctx["hatId"]) if ctx.has("hatId") and ctx["hatId"] != null else "")
	return out

static func hat_matches_conditions(hat: Dictionary, rule: Dictionary, worm_xf_keys: Dictionary) -> bool:
	var kinds: Array = hat.get("kinds", [])
	for lv in range(5):
		var key: String = "L%d" % lv
		var rv: String = String(rule.get(key, "any"))
		if not rv.is_empty() and rv != "any":
			if lv >= kinds.size() or String(kinds[lv]) != rv:
				return false
	var slot_val: Variant = rule.get("hatSlot", "any")
	if slot_val != null and String(slot_val) != "any":
		if int(hat["hatIdx"]) != int(slot_val):
			return false
	var chir: String = String(rule.get("chirality", "any"))
	if chir == "normal" and bool(hat["isReflected"]):
		return false
	if chir == "antitile" and not bool(hat["isReflected"]):
		return false
	var wf: String = String(rule.get("wormFilter", "any"))
	if wf == "in_worm" and not worm_xf_keys.has(hat["xfKey"]):
		return false
	if wf == "outside_worm" and worm_xf_keys.has(hat["xfKey"]):
		return false
	return true

static func kite_matches_role(kite_idx: int, rule: Dictionary) -> bool:
	var kr: String = String(rule.get("kiteRole", "any"))
	if kr.is_empty() or kr == "any":
		return true
	if kr == "core4":
		return kite_idx == 0 or kite_idx == 1 or kite_idx == 6 or kite_idx == 7
	if kr == "wingA":
		return kite_idx == 2 or kite_idx == 3
	if kr == "wingB":
		return kite_idx == 4 or kite_idx == 5
	if kr.begins_with("k"):
		return kite_idx == int(kr.substr(1))
	return true

static func edge_matches_outline_border(a_xy: Array, b_xy: Array, outline_list: Array) -> bool:
	if outline_list.is_empty():
		return false
	var mx: float = (float(a_xy[0]) + float(b_xy[0])) * 0.5
	var my: float = (float(a_xy[1]) + float(b_xy[1])) * 0.5
	for ol in outline_list:
		var ob: Dictionary = ol["bounds"]
		if mx < float(ob["minX"]) - 0.1 or mx > float(ob["maxX"]) + 0.1 or \
		   my < float(ob["minY"]) - 0.1 or my > float(ob["maxY"]) + 0.1:
			continue
		var pts: Array = ol["shapeXY"]
		for p in range(pts.size()):
			var p1: Array = pts[p]
			var p2: Array = pts[(p + 1) % pts.size()]
			if point_to_seg_dist(mx, my, float(p1[0]), float(p1[1]), float(p2[0]), float(p2[1])) < 0.06 and \
			   point_to_seg_dist(float(a_xy[0]), float(a_xy[1]), float(p1[0]), float(p1[1]), float(p2[0]), float(p2[1])) < 0.06 and \
			   point_to_seg_dist(float(b_xy[0]), float(b_xy[1]), float(p1[0]), float(p1[1]), float(p2[0]), float(p2[1])) < 0.06:
				return true
	return false

static func _sort_desc(a: Dictionary, b: Dictionary) -> bool:
	if int(a["layer"]) != int(b["layer"]):
		return int(a["layer"]) > int(b["layer"])
	return int(a["ruleOrder"]) > int(b["ruleOrder"])

static func _sort_bottom_up(a: Dictionary, b: Dictionary) -> bool:
	if int(a["layer"]) != int(b["layer"]):
		return int(a["layer"]) < int(b["layer"])
	return int(a["ruleOrder"]) < int(b["ruleOrder"])

static func evaluate_rules(world_state: Dictionary, rules: Array, axial_disp_fn: Callable = Callable()) -> Dictionary:
	var hats: Array = world_state["hats"]
	var kite_to_hat: Dictionary = world_state["kiteToHat"]
	var worm_xf_keys: Dictionary = world_state.get("wormXfKeys", {})
	var metas_by_level: Dictionary = world_state.get("metatilesByLevel", {0: [], 1: [], 2: [], 3: [], 4: []})

	var hat_draws: Array = []
	var kite_draws: Array = []
	var outline_draws: Array = []
	var edge_draws: Array = []
	var vertex_draws: Array = []

	var match_counts: Dictionary = {}
	var raw_match_counts: Dictionary = {}
	var covered_counts: Dictionary = {}
	var target_match_counts: Dictionary = {}
	var target_raw_counts: Dictionary = {}
	var target_covered_counts: Dictionary = {}

	var visible_meta_ids_by_lv: Dictionary = {0: {}, 1: {}, 2: {}, 3: {}, 4: {}}
	for h in hats:
		var m_ids: Array = h.get("metaIds", [])
		for lv in range(mini(5, m_ids.size())):
			var mid: String = String(m_ids[lv])
			if not mid.is_empty():
				visible_meta_ids_by_lv[lv][mid] = true

	var indexed: Array = []
	for ri in range(rules.size()):
		var rule: Dictionary = rules[ri]
		var rid: String = String(rule["id"])
		match_counts[rid] = 0
		raw_match_counts[rid] = 0
		covered_counts[rid] = 0
		target_match_counts[rid] = {}
		target_raw_counts[rid] = {}
		target_covered_counts[rid] = {}
		if bool(rule.get("enabled", false)):
			indexed.append({"rule": rule, "layer": normalize_rule_layer(rule), "ruleOrder": ri})

	indexed.sort_custom(_sort_desc)

	var claimed_hats: Dictionary = {}
	var claimed_kites: Dictionary = {}
	var claimed_vertices: Dictionary = {}
	var claimed_edges: Dictionary = {}
	var claimed_outlines: Dictionary = {}

	for entry in indexed:
		var rule: Dictionary = entry["rule"]
		var rid: String = String(rule["id"])
		var r_layer: int = int(entry["layer"])
		var r_order: int = int(entry["ruleOrder"])
		var rule_targets: Array = get_rule_targets(rule)
		var always_show: bool = bool(rule.get("alwaysShowLabel", false))
		var has_hat_target: bool = rule_targets.has("hat")
		var has_hex_center_target: bool = rule_targets.has("hex_center")
		var suppress_hat_label: bool = has_hat_target and has_hex_center_target

		for tgt in rule_targets:
			target_match_counts[rid][tgt] = 0
			target_raw_counts[rid][tgt] = 0
			target_covered_counts[rid][tgt] = 0

		if rule_targets.has("metatile_outline"):
			var lv: int = clampi(int(rule.get("outlineLevel", 1)), 0, 4)
			var metas: Array = metas_by_level.get(lv, [])
			var vis_set: Dictionary = visible_meta_ids_by_lv[lv]
			var ok_kind_filter: String = String(rule.get("outlineKind", "any"))
			for m in metas:
				var mid: String = String(m["id"])
				if not vis_set.has(mid):
					continue
				if not ok_kind_filter.is_empty() and ok_kind_filter != "any" and String(m["kind"]) != ok_kind_filter:
					continue
				target_raw_counts[rid]["metatile_outline"] += 1
				var owner: Variant = claimed_outlines.get(mid, null)
				if owner != null and String(owner) != rid:
					target_covered_counts[rid]["metatile_outline"] += 1
					continue
				claimed_outlines[mid] = rid
				target_match_counts[rid]["metatile_outline"] += 1
				outline_draws.append({
					"ruleId": rid, "layer": r_layer, "ruleOrder": r_order,
					"level": lv, "kind": m["kind"], "pts": m["shapeXY"],
					"bounds": m["bounds"], "center": m["center"],
					"fillColor": rule.get("fillColor", "#38bdf8"),
					"fillAlpha": float(rule.get("fillAlpha", 0.0)),
					"strokeColor": rule.get("strokeColor", "#38bdf8"),
					"lineWidth": float(rule.get("lineWidth", 1.5)),
					"dashed": bool(rule.get("dashed", false)),
					"label": format_rule_label(String(rule.get("label", "")), {"kinds": [m["kind"]]}),
					"labelColor": rule.get("labelColor", "#ffffff"),
					"labelSize": float(rule.get("labelSize", 12)),
					"alwaysShowLabel": always_show
				})

		var needs_hat_loop: bool = false
		for t in rule_targets:
			if t != "metatile_outline":
				needs_hat_loop = true
				break

		if needs_hat_loop:
			var rule_seen_edges: Dictionary = {}
			var rule_seen_verts: Dictionary = {}
			var rule_seen_kites: Dictionary = {}

			for hat in hats:
				if not hat_matches_conditions(hat, rule, worm_xf_keys):
					continue
				for tgt in rule_targets:
					if tgt == "metatile_outline":
						continue
					if tgt == "hat":
						target_raw_counts[rid]["hat"] += 1
						var h_owner: Variant = claimed_hats.get(hat["xfKey"], null)
						var is_cov: bool = h_owner != null and String(h_owner) != rid
						if not is_cov:
							var all_taken: bool = true
							for k in range(8):
								var wk: Array = hat["worldKites"][k]
								var wk_key: String = "%d,%d,%d" % [int(wk[0]), int(wk[1]), int(wk[2])]
								var kw: Variant = claimed_kites.get(wk_key, null)
								if kw == null or String(kw) == rid:
									all_taken = false
									break
							if all_taken:
								is_cov = true
						if is_cov:
							target_covered_counts[rid]["hat"] += 1
							continue
						claimed_hats[hat["xfKey"]] = rid
						for k in range(8):
							var wk2: Array = hat["worldKites"][k]
							var wk_key2: String = "%d,%d,%d" % [int(wk2[0]), int(wk2[1]), int(wk2[2])]
							if not claimed_kites.has(wk_key2):
								claimed_kites[wk_key2] = rid
						target_match_counts[rid]["hat"] += 1
						var ch_eis: Array = hat["coreHex"]
						var ax: Dictionary = _eval_axial(ch_eis[0], ch_eis[1], axial_disp_fn)
						hat_draws.append({
							"kindDraw": "hat", "ruleId": rid, "layer": r_layer, "ruleOrder": r_order,
							"hatId": hat["id"], "xfKey": hat["xfKey"], "poly": hat["poly"],
							"bounds": hat["bounds"], "center": hat["center"],
							"fillColor": rule.get("fillColor", "#eab308"),
							"fillAlpha": float(rule.get("fillAlpha", 0.5)),
							"strokeColor": rule.get("strokeColor", "#ffffff"),
							"lineWidth": float(rule.get("lineWidth", 1.8)),
							"dashed": bool(rule.get("dashed", false)),
							"label": "" if suppress_hat_label else format_rule_label(String(rule.get("label", "")), {
								"q": ax["q"], "r": ax["r"], "kinds": hat["kinds"], "hatIdx": hat["hatIdx"], "hatId": hat["id"]
							}),
							"labelColor": rule.get("labelColor", "#ffffff"),
							"labelSize": float(rule.get("labelSize", 12)),
							"alwaysShowLabel": always_show
						})
					elif tgt == "hex_center":
						var ca: int = int(hat["coreHex"][0])
						var cb: int = int(hat["coreHex"][1])
						var pk: String = "%d,%d" % [ca, cb]
						if rule_seen_verts.has(pk):
							continue
						rule_seen_verts[pk] = true
						target_raw_counts[rid]["hex_center"] += 1
						var vo: Variant = claimed_vertices.get(pk, null)
						if vo != null and String(vo) != rid:
							target_covered_counts[rid]["hex_center"] += 1
							continue
						claimed_vertices[pk] = rid
						target_match_counts[rid]["hex_center"] += 1
						var ax_hc: Dictionary = _eval_axial(ca, cb, axial_disp_fn)
						vertex_draws.append({
							"ruleId": rid, "layer": r_layer, "ruleOrder": r_order, "hatId": hat["id"],
							"pt": EisensteinGrid.eis_to_xy([ca, cb]), "eis": [ca, cb],
							"fillColor": rule.get("fillColor", "#ef4444"),
							"fillAlpha": float(rule.get("fillAlpha", 0.95)),
							"strokeColor": rule.get("strokeColor", "#ffffff"),
							"lineWidth": float(rule.get("lineWidth", 2.0)),
							"radius": float(rule.get("pointRadius", 7.0)),
							"label": format_rule_label(String(rule.get("label", "")), {
								"q": ax_hc["q"], "r": ax_hc["r"], "kinds": hat["kinds"], "hatIdx": hat["hatIdx"], "hatId": hat["id"]
							}),
							"labelColor": rule.get("labelColor", "#ffffff"),
							"labelSize": float(rule.get("labelSize", 10)),
							"alwaysShowLabel": always_show
						})
					elif tgt == "kite":
						var nt: String = String(rule.get("neighborTarget", "self"))
						var target_kites: Array = []
						if nt == "hex_adj_1" or nt == "hex_adj_2":
							var missing: Dictionary = hat.get("missingCoreHex", find_missing_core_hex_sectors(hat))
							var mwk: Variant = missing["adj1"] if nt == "hex_adj_1" else missing["adj2"]
							if mwk != null:
								var mwk_arr: Array = mwk
								var mw_key: String = "%d,%d,%d" % [int(mwk_arr[0]), int(mwk_arr[1]), int(mwk_arr[2])]
								if kite_to_hat.has(mw_key):
									target_kites.append({"wk": mwk_arr, "wkKey": mw_key, "ownerHat": kite_to_hat[mw_key], "kiteIdx": -1})
						elif nt == "boundary_neighbors":
							var ext_list: Array = find_boundary_external_kites(hat)
							for ewk in ext_list:
								var ek_key: String = "%d,%d,%d" % [int(ewk[0]), int(ewk[1]), int(ewk[2])]
								if kite_to_hat.has(ek_key):
									target_kites.append({"wk": ewk, "wkKey": ek_key, "ownerHat": kite_to_hat[ek_key], "kiteIdx": -1})
						else:
							for k in range(8):
								if not kite_matches_role(k, rule):
									continue
								var wk_self: Array = hat["worldKites"][k]
								target_kites.append({
									"wk": wk_self,
									"wkKey": "%d,%d,%d" % [int(wk_self[0]), int(wk_self[1]), int(wk_self[2])],
									"ownerHat": hat,
									"kiteIdx": k
								})
						for item in target_kites:
							var wk_key: String = item["wkKey"]
							if rule_seen_kites.has(wk_key):
								continue
							rule_seen_kites[wk_key] = true
							target_raw_counts[rid]["kite"] += 1
							var ko: Variant = claimed_kites.get(wk_key, null)
							if ko != null and String(ko) != rid:
								target_covered_counts[rid]["kite"] += 1
								continue
							claimed_kites[wk_key] = rid
							target_match_counts[rid]["kite"] += 1
							var wk_arr: Array = item["wk"]
							var verts: Array = EisensteinGrid.kite_vertices_xy(int(wk_arr[0]), int(wk_arr[1]), int(wk_arr[2]))
							var ax_k: Dictionary = _eval_axial(int(wk_arr[0]), int(wk_arr[1]), axial_disp_fn)
							var owner_hat: Dictionary = item["ownerHat"]
							kite_draws.append({
								"kindDraw": "kite", "ruleId": rid, "layer": r_layer, "ruleOrder": r_order,
								"wkKey": wk_key, "wk": wk_arr, "ownerHatId": owner_hat["id"],
								"poly": verts, "bounds": compute_poly_bounds(verts), "center": poly_center_xy(verts),
								"fillColor": rule.get("fillColor", "#4ade80"),
								"fillAlpha": float(rule.get("fillAlpha", 0.6)),
								"strokeColor": rule.get("strokeColor", "#166534"),
								"lineWidth": float(rule.get("lineWidth", 1.5)),
								"dashed": bool(rule.get("dashed", false)),
								"label": format_rule_label(String(rule.get("label", "")), {
									"q": ax_k["q"], "r": ax_k["r"], "kinds": hat["kinds"],
									"hatIdx": hat["hatIdx"],
									"kiteIdx": item["kiteIdx"] if int(item["kiteIdx"]) >= 0 else null,
									"sector": int(wk_arr[2]), "hatId": owner_hat["id"]
								}),
								"labelColor": rule.get("labelColor", "#ffffff"),
								"labelSize": float(rule.get("labelSize", 11)),
								"alwaysShowLabel": always_show
							})
					elif tgt == "kite_vertex":
						var vt: String = String(rule.get("vertexType", "any"))
						for k in range(8):
							if not kite_matches_role(k, rule):
								continue
							var wk_v: Array = hat["worldKites"][k]
							var eis_pts: Array = EisensteinGrid.kite_vertices_eis(int(wk_v[0]), int(wk_v[1]), int(wk_v[2]))
							for vi in range(4):
								var kind_v: String = "hex_center" if vi == 0 else ("hex_corner" if vi == 2 else "hex_midpoint")
								if vt != "any" and vt != kind_v:
									continue
								var p_eis: Array = eis_pts[vi]
								var pk_v: String = "%d,%d" % [int(p_eis[0]), int(p_eis[1])]
								if rule_seen_verts.has(pk_v):
									continue
								rule_seen_verts[pk_v] = true
								target_raw_counts[rid]["kite_vertex"] += 1
								var vo2: Variant = claimed_vertices.get(pk_v, null)
								if vo2 != null and String(vo2) != rid:
									target_covered_counts[rid]["kite_vertex"] += 1
									continue
								claimed_vertices[pk_v] = rid
								target_match_counts[rid]["kite_vertex"] += 1
								var ax_v: Dictionary = _eval_axial(int(wk_v[0]), int(wk_v[1]), axial_disp_fn)
								vertex_draws.append({
									"ruleId": rid, "layer": r_layer, "ruleOrder": r_order, "hatId": hat["id"],
									"pt": EisensteinGrid.eis_to_xy(p_eis), "eis": p_eis,
									"fillColor": rule.get("fillColor", "#ffffff"),
									"fillAlpha": float(rule.get("fillAlpha", 0.9)),
									"strokeColor": rule.get("strokeColor", "#ffffff"),
									"lineWidth": float(rule.get("lineWidth", 1.5)),
									"radius": float(rule.get("pointRadius", 5.0)),
									"label": format_rule_label(String(rule.get("label", "")), {
										"q": ax_v["q"], "r": ax_v["r"], "kinds": hat["kinds"],
										"hatIdx": hat["hatIdx"], "kiteIdx": k, "sector": int(wk_v[2]), "hatId": hat["id"]
									}),
									"labelColor": rule.get("labelColor", "#ffffff"),
									"labelSize": float(rule.get("labelSize", 10)),
									"alwaysShowLabel": always_show
								})
					elif tgt == "kite_edge":
						var et: String = String(rule.get("edgeType", "any"))
						var check_l1: Array = metas_by_level.get(1, []) if et == "metatile_border_L1" else []
						var check_l2: Array = metas_by_level.get(2, []) if et == "metatile_border_L2" else []
						for k in range(8):
							if not kite_matches_role(k, rule):
								continue
							var wk_e: Array = hat["worldKites"][k]
							var eis_pts_e: Array = EisensteinGrid.kite_vertices_eis(int(wk_e[0]), int(wk_e[1]), int(wk_e[2]))
							for e in range(4):
								var a_eis: Array = eis_pts_e[e]
								var b_eis: Array = eis_pts_e[(e + 1) % 4]
								var k_a: String = "%d,%d" % [int(a_eis[0]), int(a_eis[1])]
								var k_b: String = "%d,%d" % [int(b_eis[0]), int(b_eis[1])]
								var ek: String = (k_a + "|" + k_b) if k_a < k_b else (k_b + "|" + k_a)
								if rule_seen_edges.has(ek):
									continue
								var is_short: bool = e == 1 or e == 2
								var is_radial: bool = e == 0 or e == 3
								var nb_e: Array = EisensteinGrid.kite_neighbor(int(wk_e[0]), int(wk_e[1]), int(wk_e[2]), e)
								var nb_key: String = "%d,%d,%d" % [int(nb_e[0]), int(nb_e[1]), int(nb_e[2])]
								var nb_owner: Variant = kite_to_hat.get(nb_key, null)
								var is_boundary: bool = nb_owner == null or String(nb_owner["xfKey"]) != String(hat["xfKey"])
								if et == "short_edge" and not is_short:
									continue
								if et == "long_edge" and is_short:
									continue
								if et == "hex_radial" and not is_radial:
									continue
								if et == "hat_boundary" and not is_boundary:
									continue
								if et == "hat_internal" and is_boundary:
									continue
								var a_xy: Array = EisensteinGrid.eis_to_xy(a_eis)
								var b_xy: Array = EisensteinGrid.eis_to_xy(b_eis)
								if et == "metatile_border_L1" and not edge_matches_outline_border(a_xy, b_xy, check_l1):
									continue
								if et == "metatile_border_L2" and not edge_matches_outline_border(a_xy, b_xy, check_l2):
									continue
								rule_seen_edges[ek] = true
								target_raw_counts[rid]["kite_edge"] += 1
								var eo: Variant = claimed_edges.get(ek, null)
								if eo != null and String(eo) != rid:
									target_covered_counts[rid]["kite_edge"] += 1
									continue
								claimed_edges[ek] = rid
								target_match_counts[rid]["kite_edge"] += 1
								var ax_e: Dictionary = _eval_axial(int(wk_e[0]), int(wk_e[1]), axial_disp_fn)
								edge_draws.append({
									"ruleId": rid, "layer": r_layer, "ruleOrder": r_order,
									"aXY": a_xy, "bXY": b_xy, "edgeKey": ek,
									"strokeColor": rule.get("strokeColor", "#fb923c"),
									"lineWidth": float(rule.get("lineWidth", 2.0)),
									"dashed": bool(rule.get("dashed", false)),
									"label": format_rule_label(String(rule.get("label", "")), {
										"q": ax_e["q"], "r": ax_e["r"], "kinds": hat["kinds"],
										"hatIdx": hat["hatIdx"], "kiteIdx": k, "sector": int(wk_e[2]), "hatId": hat["id"]
									}),
									"labelColor": rule.get("labelColor", "#ffffff"),
									"labelSize": float(rule.get("labelSize", 10)),
									"alwaysShowLabel": always_show
								})

		var primary_tgt: String = String(rule_targets[0])
		for pt_cand in TARGET_PRIORITY:
			if rule_targets.has(pt_cand):
				primary_tgt = String(pt_cand)
				break
		match_counts[rid] = int(target_match_counts[rid].get(primary_tgt, 0))
		raw_match_counts[rid] = int(target_raw_counts[rid].get(primary_tgt, 0))
		covered_counts[rid] = int(target_covered_counts[rid].get(primary_tgt, 0))

	hat_draws.sort_custom(_sort_bottom_up)
	kite_draws.sort_custom(_sort_bottom_up)
	outline_draws.sort_custom(_sort_bottom_up)
	edge_draws.sort_custom(_sort_bottom_up)
	vertex_draws.sort_custom(_sort_bottom_up)
	var area_draws: Array = hat_draws.duplicate()
	area_draws.append_array(kite_draws)
	area_draws.sort_custom(_sort_bottom_up)

	return {
		"hatDraws": hat_draws,
		"kiteDraws": kite_draws,
		"areaDraws": area_draws,
		"outlineDraws": outline_draws,
		"edgeDraws": edge_draws,
		"vertexDraws": vertex_draws,
		"matchCounts": match_counts,
		"rawMatchCounts": raw_match_counts,
		"coveredCounts": covered_counts,
		"targetMatchCounts": target_match_counts,
		"targetRawCounts": target_raw_counts,
		"targetCoveredCounts": target_covered_counts
	}

static func _eval_axial(ca: int, cb: int, axial_disp_fn: Callable) -> Dictionary:
	if axial_disp_fn.is_valid():
		return axial_disp_fn.call(ca, cb)
	return {
		"q": roundi(float(ca - cb) / 6.0),
		"r": roundi(float(ca + 2 * cb) / 6.0)
	}
