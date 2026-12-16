class_name HTPFInfinite
extends RefCounted
## Jerarquia HTPF infinita (Niveles 0..12) sobre D6 x Z[omega] con Float64 exacto.

const MAX_LEVEL: int = 12
const KINDS: Array = ["H", "T", "P", "F"]

const HAT_HX: Array = [0, -1, 0, 2, 2, 4, 5, 4, 3, 2, 0, 0, -1]
const HAT_HY: Array = [0, -1, -2, -2, -1, -2, -1, 0, 0, 2, 3, 2, 2]

const HAT_KITES: Array = [
	[0, 0, 4],
	[0, 0, 5],
	[4, -2, 1],
	[4, -2, 2],
	[2, 2, 4],
	[2, 2, 3],
	[0, 0, 0],
	[0, 0, 1]
]

const PATCH_RULES: Array = [
	["H"], [0, 0, "P", 2], [1, 0, "H", 2], [2, 0, "P", 2], [3, 0, "H", 2], [4, 4, "P", 2],
	[0, 4, "F", 3], [2, 4, "F", 3], [4, 1, 3, 2, "F", 0], [8, 3, "H", 0], [9, 2, "P", 0], [10, 2, "H", 0],
	[11, 4, "P", 2], [12, 0, "H", 2], [13, 0, "F", 3], [14, 2, "F", 1], [15, 3, "H", 4], [8, 2, "F", 1],
	[17, 3, "H", 0], [18, 2, "P", 0], [19, 2, "H", 2], [20, 4, "F", 3], [20, 0, "P", 2], [22, 0, "H", 2],
	[23, 4, "F", 3], [23, 0, "F", 3], [16, 0, "P", 2], [9, 4, 0, 2, "T", 2], [4, 0, "F", 3]
]

const DISJOINT_INDICES: Dictionary = {
	"H": [0, 9, 16, 27, 26, 6, 1, 8, 10, 15],
	"T": [11],
	"P": [7, 2, 3, 4, 28],
	"F": [21, 20, 22, 23, 24, 25]
}

const IDENT_AFF: Array = [1.0, 0.0, 0.0, 0.0, 1.0, 0.0]

static var _initialized: bool = false
static var _hat_vertices_eis: Array = []
static var _hat_vertices_xy: Array = []
static var _hat_boundary_segments: Array = []
static var _base_outlines: Dictionary = {}
static var _base_hats: Dictionary = {}
static var _disjoint_levels: Array = []

static func ensure_init() -> void:
	if _initialized:
		return
	_initialized = true
	var hr3: float = EisensteinGrid.HR3

	for i in range(HAT_HX.size()):
		var eis: Array = [int(HAT_HX[i]), int(HAT_HY[i])]
		_hat_vertices_eis.append(eis)
		_hat_vertices_xy.append(EisensteinGrid.eis_to_xy(eis))

	_hat_boundary_segments = _build_boundary_segments()

	_base_outlines = {
		"H": [[0.0, 0.0], [8.0, 0.0], [9.0, 2.0 * hr3], [5.0, 10.0 * hr3], [3.0, 10.0 * hr3], [-1.0, 2.0 * hr3]],
		"T": [[0.0, 0.0], [6.0, 0.0], [3.0, 6.0 * hr3]],
		"P": [[0.0, 0.0], [8.0, 0.0], [6.0, 4.0 * hr3], [-2.0, 4.0 * hr3]],
		"F": [[0.0, 0.0], [6.0, 0.0], [7.0, 2.0 * hr3], [6.0, 4.0 * hr3], [-2.0, 4.0 * hr3]]
	}

	var raw_hats: Dictionary = {
		"H": [
			{"aff": match_two(_hat_vertices_xy[5], _hat_vertices_xy[7], _base_outlines["H"][5], _base_outlines["H"][0]), "label": "H"},
			{"aff": match_two(_hat_vertices_xy[9], _hat_vertices_xy[11], _base_outlines["H"][1], _base_outlines["H"][2]), "label": "H"},
			{"aff": match_two(_hat_vertices_xy[5], _hat_vertices_xy[7], _base_outlines["H"][3], _base_outlines["H"][4]), "label": "H"},
			{"aff": aff_mul(aff_trans(5.0, 2.0 * hr3), aff_mul([-0.5, -hr3, 0.0, hr3, -0.5, 0.0], [1.0, 0.0, 0.0, 0.0, -1.0, 0.0])), "label": "H1"}
		],
		"T": [
			{"aff": [1.0, 0.0, 1.0, 0.0, 1.0, 2.0 * hr3], "label": "T"}
		],
		"P": [
			{"aff": [1.0, 0.0, 3.0, 0.0, 1.0, 2.0 * hr3], "label": "P"},
			{"aff": aff_mul(aff_trans(0.0, 4.0 * hr3), aff_mul([0.5, hr3, 0.0, -hr3, 0.5, 0.0], IDENT_AFF)), "label": "P"}
		],
		"F": [
			{"aff": [1.0, 0.0, 3.0, 0.0, 1.0, 2.0 * hr3], "label": "F"},
			{"aff": aff_mul(aff_trans(0.0, 4.0 * hr3), aff_mul([0.5, hr3, 0.0, -hr3, 0.5, 0.0], IDENT_AFF)), "label": "F"}
		]
	}

	for k in KINDS:
		var arr: Array = []
		var src_list: Array = raw_hats[k]
		for idx in range(src_list.size()):
			var entry: Dictionary = src_list[idx]
			var xf: Dictionary = EisensteinGrid.affine_to_exact_xf(entry["aff"])
			arr.append({
				"hatIdx": idx,
				"baseKind": k,
				"label": entry["label"],
				"isReflected": int(xf["refl"]) == 1,
				"xf": xf,
				"affine": EisensteinGrid.xf_to_affine(xf)
			})
		_base_hats[k] = arr

	var lv0: Dictionary = {}
	for k in KINDS:
		var shape_xy: Array = _base_outlines[k]
		var bound: Dictionary = _compute_outline_bound(shape_xy)
		var ctr: Array = bound["center"]
		var hats: Array = _base_hats[k]
		var max_r: float = float(bound["outlineRadius"])
		for h in hats:
			for ve in _hat_vertices_eis:
				var vxy: Array = EisensteinGrid.eis_to_xy(EisensteinGrid.apply_transform(h["xf"], ve))
				var d: float = EisensteinGrid.hypot_xy(float(vxy[0]) - float(ctr[0]), float(vxy[1]) - float(ctr[1]))
				if d > max_r:
					max_r = d
		lv0[k] = {
			"kind": k,
			"level": 0,
			"shapeXY": shape_xy,
			"center": ctr,
			"outlineRadius": float(bound["outlineRadius"]),
			"boundRadius": max_r + 0.05,
			"leafCount": hats.size(),
			"hats": hats,
			"children": []
		}
	_disjoint_levels.append(lv0)

static func get_hat_vertices_eis() -> Array:
	ensure_init()
	return _hat_vertices_eis

static func get_hat_vertices_xy() -> Array:
	ensure_init()
	return _hat_vertices_xy

static func get_hat_boundary_segments() -> Array:
	ensure_init()
	return _hat_boundary_segments

static func get_base_hats() -> Dictionary:
	ensure_init()
	return _base_hats

static func get_disjoint_level(level: int) -> Dictionary:
	ensure_init()
	var lv: int = clampi(level, 0, MAX_LEVEL)
	while _disjoint_levels.size() <= lv:
		var next_idx: int = _disjoint_levels.size()
		_disjoint_levels.append(_build_next_disjoint_level(_disjoint_levels[next_idx - 1], next_idx))
	return _disjoint_levels[lv]

static func _build_boundary_segments() -> Array:
	var seg_counts: Dictionary = {}
	for ki in range(HAT_KITES.size()):
		var hk: Array = HAT_KITES[ki]
		var vs: Array = EisensteinGrid.kite_vertices_eis(int(hk[0]), int(hk[1]), int(hk[2]))
		for e in range(4):
			var a: Array = vs[e]
			var b: Array = vs[(e + 1) % 4]
			var k1: String = "%d,%d->%d,%d" % [int(a[0]), int(a[1]), int(b[0]), int(b[1])]
			var k2: String = "%d,%d->%d,%d" % [int(b[0]), int(b[1]), int(a[0]), int(a[1])]
			seg_counts[k1] = int(seg_counts.get(k1, 0)) + 1
			seg_counts[k2] = int(seg_counts.get(k2, 0)) + 1

	var raw: Array = []
	for ki in range(HAT_KITES.size()):
		var hk: Array = HAT_KITES[ki]
		var vs: Array = EisensteinGrid.kite_vertices_eis(int(hk[0]), int(hk[1]), int(hk[2]))
		for e in range(4):
			var a: Array = vs[e]
			var b: Array = vs[(e + 1) % 4]
			var key: String = "%d,%d->%d,%d" % [int(a[0]), int(a[1]), int(b[0]), int(b[1])]
			if int(seg_counts.get(key, 0)) == 1:
				raw.append({
					"kiteIdx": ki,
					"kiteEdge": e,
					"aEis": a,
					"bEis": b,
					"aXY": EisensteinGrid.eis_to_xy(a),
					"bXY": EisensteinGrid.eis_to_xy(b),
					"isShort": e == 1 or e == 2
				})

	var ordered: Array = [raw[0]]
	var used: Dictionary = {0: true}
	while ordered.size() < raw.size():
		var tail: Array = ordered[ordered.size() - 1]["bEis"]
		for i in range(raw.size()):
			if not used.has(i) and int(raw[i]["aEis"][0]) == int(tail[0]) and int(raw[i]["aEis"][1]) == int(tail[1]):
				ordered.append(raw[i])
				used[i] = true
				break

	for idx in range(ordered.size()):
		ordered[idx]["boundaryIdx"] = idx
	return ordered

static func p_add(p: Array, q: Array) -> Array:
	return [float(p[0]) + float(q[0]), float(p[1]) + float(q[1])]

static func p_sub(p: Array, q: Array) -> Array:
	return [float(p[0]) - float(q[0]), float(p[1]) - float(q[1])]

static func aff_mul(A: Array, B: Array) -> Array:
	return [
		float(A[0]) * float(B[0]) + float(A[1]) * float(B[3]),
		float(A[0]) * float(B[1]) + float(A[1]) * float(B[4]),
		float(A[0]) * float(B[2]) + float(A[1]) * float(B[5]) + float(A[2]),
		float(A[3]) * float(B[0]) + float(A[4]) * float(B[3]),
		float(A[3]) * float(B[1]) + float(A[4]) * float(B[4]),
		float(A[3]) * float(B[2]) + float(A[4]) * float(B[5]) + float(A[5])
	]

static func aff_inv(T: Array) -> Array:
	var t0: float = float(T[0])
	var t1: float = float(T[1])
	var t2: float = float(T[2])
	var t3: float = float(T[3])
	var t4: float = float(T[4])
	var t5: float = float(T[5])
	var d: float = t0 * t4 - t1 * t3
	return [
		t4 / d, -t1 / d, (t1 * t5 - t2 * t4) / d,
		-t3 / d, t0 / d, (t2 * t3 - t0 * t5) / d
	]

static func aff_trans(tx: float, ty: float) -> Array:
	return [1.0, 0.0, tx, 0.0, 1.0, ty]

static func aff_rot(ang: float) -> Array:
	var c: float = cos(ang)
	var s: float = sin(ang)
	return [c, -s, 0.0, s, c, 0.0]

static func aff_rot_about(p: Array, ang: float) -> Array:
	return aff_mul(aff_trans(float(p[0]), float(p[1])), aff_mul(aff_rot(ang), aff_trans(-float(p[0]), -float(p[1]))))

static func trans_pt(M: Array, P: Array) -> Array:
	return [
		float(M[0]) * float(P[0]) + float(M[1]) * float(P[1]) + float(M[2]),
		float(M[3]) * float(P[0]) + float(M[4]) * float(P[1]) + float(M[5])
	]

static func match_seg(p: Array, q: Array) -> Array:
	var px: float = float(p[0])
	var py: float = float(p[1])
	var qx: float = float(q[0])
	var qy: float = float(q[1])
	return [qx - px, py - qy, px, qy - py, qx - px, py]

static func match_two(p1: Array, q1: Array, p2: Array, q2: Array) -> Array:
	return aff_mul(match_seg(p2, q2), aff_inv(match_seg(p1, q1)))

static func intersect_lines(p1: Array, q1: Array, p2: Array, q2: Array) -> Array:
	var p1x: float = float(p1[0])
	var p1y: float = float(p1[1])
	var q1x: float = float(q1[0])
	var q1y: float = float(q1[1])
	var p2x: float = float(p2[0])
	var p2y: float = float(p2[1])
	var q2x: float = float(q2[0])
	var q2y: float = float(q2[1])
	var d: float = (q2y - p2y) * (q1x - p1x) - (q2x - p2x) * (q1y - p1y)
	var u: float = ((q2x - p2x) * (p1y - p2y) - (q2y - p2y) * (p1x - p2x)) / d
	return [p1x + u * (q1x - p1x), p1y + u * (q1y - p1y)]

static func _compute_outline_bound(shape_xy: Array) -> Dictionary:
	var cx: float = 0.0
	var cy: float = 0.0
	for p in shape_xy:
		cx += float(p[0])
		cy += float(p[1])
	cx /= float(shape_xy.size())
	cy /= float(shape_xy.size())
	var max_r: float = 0.0
	for p in shape_xy:
		var r: float = EisensteinGrid.hypot_xy(float(p[0]) - cx, float(p[1]) - cy)
		if r > max_r:
			max_r = r
	return {"center": [cx, cy], "outlineRadius": max_r}

static func _build_next_disjoint_level(prev_map: Dictionary, level: int) -> Dictionary:
	var patch_children: Array = []
	for r in PATCH_RULES:
		if r.size() == 1:
			patch_children.append({"affine": IDENT_AFF, "xf": EisensteinGrid.ident_xf(), "node": prev_map[r[0]]})
		elif r.size() == 4:
			var c0: Dictionary = patch_children[int(r[0])]
			var sh0: Array = c0["node"]["shapeXY"]
			var idx0: int = int(r[1])
			var ppt: Array = trans_pt(c0["affine"], sh0[(idx0 + 1) % sh0.size()])
			var qpt: Array = trans_pt(c0["affine"], sh0[idx0])
			var ns_node: Dictionary = prev_map[r[2]]
			var nsh: Array = ns_node["shapeXY"]
			var nidx: int = int(r[3])
			var aff: Array = match_two(nsh[nidx], nsh[(nidx + 1) % nsh.size()], ppt, qpt)
			var xf: Dictionary = EisensteinGrid.affine_to_exact_xf(aff)
			patch_children.append({"affine": EisensteinGrid.xf_to_affine(xf), "xf": xf, "node": ns_node})
		else:
			var cp: Dictionary = patch_children[int(r[0])]
			var cq: Dictionary = patch_children[int(r[2])]
			var ppt2: Array = trans_pt(cq["affine"], cq["node"]["shapeXY"][int(r[3])])
			var qpt2: Array = trans_pt(cp["affine"], cp["node"]["shapeXY"][int(r[1])])
			var ns_node2: Dictionary = prev_map[r[4]]
			var nsh2: Array = ns_node2["shapeXY"]
			var nidx2: int = int(r[5])
			var aff2: Array = match_two(nsh2[nidx2], nsh2[(nidx2 + 1) % nsh2.size()], ppt2, qpt2)
			var xf2: Dictionary = EisensteinGrid.affine_to_exact_xf(aff2)
			patch_children.append({"affine": EisensteinGrid.xf_to_affine(xf2), "xf": xf2, "node": ns_node2})

	var bps1: Array = _ev_pt(patch_children, 8, 2)
	var bps2: Array = _ev_pt(patch_children, 21, 2)
	var rbps: Array = trans_pt(aff_rot_about(bps1, (-2.0 * PI) / 3.0), bps2)
	var p72: Array = _ev_pt(patch_children, 7, 2)
	var p252: Array = _ev_pt(patch_children, 25, 2)
	var ev62: Array = _ev_pt(patch_children, 6, 2)
	var llc: Array = intersect_lines(bps1, rbps, ev62, p72)
	var w: Array = p_sub(ev62, llc)

	var h_shape: Array = [llc, bps1]
	w = trans_pt(aff_rot(-PI / 3.0), w)
	h_shape.append(p_add(h_shape[1], w))
	h_shape.append(_ev_pt(patch_children, 14, 2))
	w = trans_pt(aff_rot(-PI / 3.0), w)
	h_shape.append(p_sub(h_shape[3], w))
	h_shape.append(ev62)

	var p_shape: Array = [p72, p_add(p72, p_sub(bps1, llc)), bps1, llc]
	var f_shape: Array = [bps2, _ev_pt(patch_children, 24, 2), _ev_pt(patch_children, 25, 0), p252, p_add(p252, p_sub(llc, bps1))]
	var aaa: Array = h_shape[2]
	var bbb: Array = p_add(h_shape[1], p_sub(h_shape[4], h_shape[5]))
	var ccc: Array = trans_pt(aff_rot_about(bbb, -PI / 3.0), aaa)
	var t_shape: Array = [bbb, ccc, aaa]

	var shapes: Dictionary = {"H": h_shape, "T": t_shape, "P": p_shape, "F": f_shape}
	var next_map: Dictionary = {}

	for kind in KINDS:
		var shape_xy: Array = shapes[kind]
		var bound: Dictionary = _compute_outline_bound(shape_xy)
		var b_ctr: Array = bound["center"]
		var children: Array = []
		var d_indices: Array = DISJOINT_INDICES[kind]
		var max_protrusion: float = 0.0
		var total_leaves: int = 0
		for child_idx in range(d_indices.size()):
			var p_idx: int = int(d_indices[child_idx])
			var ch: Dictionary = patch_children[p_idx]
			var c_node: Dictionary = ch["node"]
			total_leaves += int(c_node["leafCount"])
			var cw: Array = trans_pt(ch["affine"], c_node["center"])
			var dist: float = EisensteinGrid.hypot_xy(float(cw[0]) - float(b_ctr[0]), float(cw[1]) - float(b_ctr[1])) + float(c_node["boundRadius"])
			if dist > max_protrusion:
				max_protrusion = dist
			children.append({
				"childIdx": child_idx,
				"patchIdx": p_idx,
				"kind": c_node["kind"],
				"xf": ch["xf"],
				"affine": ch["affine"],
				"node": c_node
			})
		next_map[kind] = {
			"kind": kind,
			"level": level,
			"shapeXY": shape_xy,
			"center": b_ctr,
			"outlineRadius": float(bound["outlineRadius"]),
			"boundRadius": maxf(float(bound["outlineRadius"]), max_protrusion) + 0.05,
			"leafCount": total_leaves,
			"children": children
		}

	return next_map

static func _ev_pt(patch_children: Array, i: int, v: int) -> Array:
	var c: Dictionary = patch_children[i]
	return trans_pt(c["affine"], c["node"]["shapeXY"][v])

static func point_in_poly(p: Array, poly: Array) -> bool:
	var px: float = float(p[0])
	var py: float = float(p[1])
	var inside: bool = false
	var j: int = poly.size() - 1
	for i in range(poly.size()):
		var xi: float = float(poly[i][0])
		var yi: float = float(poly[i][1])
		var xj: float = float(poly[j][0])
		var yj: float = float(poly[j][1])
		if ((yi > py) != (yj > py)) and (px < ((xj - xi) * (py - yi)) / (yj - yi) + xi):
			inside = not inside
		j = i
	return inside

static func get_hat_polygon_xy(xf: Dictionary) -> Array:
	ensure_init()
	var out: Array = []
	for e in _hat_vertices_eis:
		out.append(EisensteinGrid.eis_to_xy(EisensteinGrid.apply_transform(xf, e)))
	return out
