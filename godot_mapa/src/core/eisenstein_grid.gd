class_name EisensteinGrid
extends RefCounted
## Red exacta de Eisenstein Z[omega] y grilla [3.4.6.4] sobre aritmetica entera D6 x Z^2 y Float64.

const HR3: float = 0.8660254037844386

const HEX_DIRS: Array = [
	[2, 2], [-2, 4], [-4, 2], [-2, -2], [2, -4], [4, -2]
]

const HEX_CORNERS: Array = [
	[2, 0], [0, 2], [-2, 2], [-2, 0], [0, -2], [2, -2]
]

const HEX_MIDPOINTS: Array = [
	[1, 1], [-1, 2], [-2, 1], [-1, -1], [1, -2], [2, -1]
]

static func ident_xf() -> Dictionary:
	return {"rot": 0, "refl": 0, "tx": 0, "ty": 0}

static func mod_pos(n: int, m: int) -> int:
	return ((n % m) + m) % m

static func eis_add(p: Array, q: Array) -> Array:
	return [int(p[0]) + int(q[0]), int(p[1]) + int(q[1])]

static func eis_sub(p: Array, q: Array) -> Array:
	return [int(p[0]) - int(q[0]), int(p[1]) - int(q[1])]

static func rot60(p: Array) -> Array:
	var a: int = int(p[0])
	var b: int = int(p[1])
	return [-b, a + b]

static func refl_x(p: Array) -> Array:
	var a: int = int(p[0])
	var b: int = int(p[1])
	return [a + b, -b]

static func eis_key(p: Array) -> String:
	return "%d,%d" % [int(p[0]), int(p[1])]

static func eis_to_xy(p: Array) -> Array:
	var a: float = float(p[0])
	var b: float = float(p[1])
	return [a + 0.5 * b, HR3 * b]

static func apply_transform(xf: Dictionary, p: Array) -> Array:
	var q: Array = refl_x(p) if int(xf["refl"]) != 0 else [int(p[0]), int(p[1])]
	var r_cnt: int = int(xf["rot"])
	for _i in range(r_cnt):
		q = rot60(q)
	return [int(q[0]) + int(xf["tx"]), int(q[1]) + int(xf["ty"])]

static func compose_transform(a: Dictionary, b: Dictionary) -> Dictionary:
	var p0: Array = apply_transform(a, [int(b["tx"]), int(b["ty"])])
	if int(a["refl"]) == 0:
		return {
			"rot": (int(a["rot"]) + int(b["rot"])) % 6,
			"refl": int(b["refl"]),
			"tx": int(p0[0]),
			"ty": int(p0[1])
		}
	return {
		"rot": (int(a["rot"]) + (6 - int(b["rot"]))) % 6,
		"refl": 1 - int(b["refl"]),
		"tx": int(p0[0]),
		"ty": int(p0[1])
	}

static func invert_transform(a: Dictionary) -> Dictionary:
	var refl: int = int(a["refl"])
	var rot: int = int(a["rot"])
	var r_inv: int = rot if refl != 0 else (6 - rot) % 6
	var t: Array = apply_transform({"rot": r_inv, "refl": refl, "tx": 0, "ty": 0}, [-int(a["tx"]), -int(a["ty"])])
	return {"rot": r_inv, "refl": refl, "tx": int(t[0]), "ty": int(t[1])}

static func xf_key(xf: Dictionary) -> String:
	return "%d,%d,%d,%d" % [int(xf["rot"]), int(xf["refl"]), int(xf["tx"]), int(xf["ty"])]

static func xf_to_affine(xf: Dictionary) -> Array:
	var p0: Array = eis_to_xy(apply_transform(xf, [0, 0]))
	var px: Array = eis_to_xy(apply_transform(xf, [1, 0]))
	var pw: Array = eis_to_xy(apply_transform(xf, [0, 1]))
	var ux: float = float(px[0]) - float(p0[0])
	var uy: float = float(px[1]) - float(p0[1])
	var vx: float = float(pw[0]) - float(p0[0])
	var vy: float = float(pw[1]) - float(p0[1])
	return [
		ux,
		(vx - 0.5 * ux) / HR3,
		float(p0[0]),
		uy,
		(vy - 0.5 * uy) / HR3,
		float(p0[1])
	]

static func affine_to_exact_xf(T: Array) -> Dictionary:
	var t0: float = float(T[0])
	var t1: float = float(T[1])
	var t2: float = float(T[2])
	var t3: float = float(T[3])
	var t4: float = float(T[4])
	var t5: float = float(T[5])
	var det: float = t0 * t4 - t1 * t3
	var refl: int = 1 if det < 0.0 else 0
	var b: int = roundi(t5 / HR3)
	var a: int = roundi(t2 - 0.5 * float(b))
	if hypot_xy(float(a) + 0.5 * float(b) - t2, HR3 * float(b) - t5) > 1e-2:
		push_error("Traslacion fuera de Z[omega]: %s" % [T])
		return ident_xf()
	for rot in range(6):
		var xf: Dictionary = {"rot": rot, "refl": refl, "tx": a, "ty": b}
		var p1: Array = eis_to_xy(apply_transform(xf, [1, 0]))
		if hypot_xy(float(p1[0]) - (t0 + t2), float(p1[1]) - (t3 + t5)) < 1e-2:
			return xf
	push_error("Rotacion fuera de D6: %s" % [T])
	return ident_xf()

static func hypot_xy(dx: float, dy: float) -> float:
	return sqrt(dx * dx + dy * dy)

static func hex_center(q: int, r: int) -> Array:
	return [4 * q + 2 * r, -2 * q + 2 * r]

static func hex_vertices_eis(ca: int, cb: int) -> Array:
	var out: Array = []
	for v in HEX_CORNERS:
		out.append([ca + int(v[0]), cb + int(v[1])])
	return out

static func kite_vertices_eis(ca: int, cb: int, sector: int) -> Array:
	var s: int = mod_pos(sector, 6)
	var m_prev: Array = HEX_MIDPOINTS[(s + 5) % 6]
	var corner: Array = HEX_CORNERS[s]
	var m_curr: Array = HEX_MIDPOINTS[s]
	return [
		[ca, cb],
		[ca + int(m_prev[0]), cb + int(m_prev[1])],
		[ca + int(corner[0]), cb + int(corner[1])],
		[ca + int(m_curr[0]), cb + int(m_curr[1])]
	]

static func kite_vertices_xy(ca: int, cb: int, sector: int) -> Array:
	var eis: Array = kite_vertices_eis(ca, cb, sector)
	var out: Array = []
	for p in eis:
		out.append(eis_to_xy(p))
	return out

static func kite_neighbor(ca: int, cb: int, sector: int, edge: int) -> Array:
	var s: int = mod_pos(sector, 6)
	if edge == 0:
		return [ca, cb, (s + 5) % 6, 3]
	if edge == 3:
		return [ca, cb, (s + 1) % 6, 0]
	if edge == 1:
		var d1: Array = HEX_DIRS[(s + 5) % 6]
		return [ca + int(d1[0]), cb + int(d1[1]), (s + 2) % 6, 2]
	var d2: Array = HEX_DIRS[s]
	return [ca + int(d2[0]), cb + int(d2[1]), (s + 4) % 6, 1]

static func transform_kite(xf: Dictionary, kite: Array) -> Array:
	var ca: int = int(kite[0])
	var cb: int = int(kite[1])
	var s: int = int(kite[2])
	var c2: Array = apply_transform(xf, [ca, cb])
	var hc: Array = HEX_CORNERS[s]
	var v2: Array = apply_transform(xf, [ca + int(hc[0]), cb + int(hc[1])])
	var dv0: int = int(v2[0]) - int(c2[0])
	var dv1: int = int(v2[1]) - int(c2[1])
	for k in range(6):
		var hk: Array = HEX_CORNERS[k]
		if int(hk[0]) == dv0 and int(hk[1]) == dv1:
			return [int(c2[0]), int(c2[1]), k]
	push_error("Sector de cometa invalido tras transformar")
	return [0, 0, 0]

static func get_visible_hexagons(bounds: Dictionary, max_count: int = 1400) -> Array:
	var pad: float = 3.5
	var min_x: float = float(bounds["minX"]) - pad
	var max_x: float = float(bounds["maxX"]) + pad
	var min_y: float = float(bounds["minY"]) - pad
	var max_y: float = float(bounds["maxY"]) + pad
	var corners: Array = [
		[min_x, min_y], [max_x, min_y], [max_x, max_y], [min_x, max_y]
	]
	var q_min: float = INF
	var q_max: float = -INF
	var r_min: float = INF
	var r_max: float = -INF
	for c in corners:
		var q_plus_r: float = float(c[0]) / 3.0
		var r_minus_q: float = float(c[1]) / (2.0 * HR3)
		var q: float = 0.5 * (q_plus_r - r_minus_q)
		var r: float = 0.5 * (q_plus_r + r_minus_q)
		q_min = minf(q_min, q)
		q_max = maxf(q_max, q)
		r_min = minf(r_min, r)
		r_max = maxf(r_max, r)
	var q0: int = floori(q_min) - 1
	var q1: int = ceili(q_max) + 1
	var r0: int = floori(r_min) - 1
	var r1: int = ceili(r_max) + 1
	if float((q1 - q0 + 1) * (r1 - r0 + 1)) > float(max_count) * 2.5:
		return []
	var out: Array = []
	for q in range(q0, q1 + 1):
		for r in range(r0, r1 + 1):
			var center_eis: Array = hex_center(q, r)
			var center_xy: Array = eis_to_xy(center_eis)
			var cx: float = float(center_xy[0])
			var cy: float = float(center_xy[1])
			if cx < min_x or cx > max_x or cy < min_y or cy > max_y:
				continue
			var verts_eis: Array = hex_vertices_eis(int(center_eis[0]), int(center_eis[1]))
			var verts_xy: Array = []
			for vp in verts_eis:
				verts_xy.append(eis_to_xy(vp))
			out.append({
				"q": q,
				"r": r,
				"ca": int(center_eis[0]),
				"cb": int(center_eis[1]),
				"centerXY": center_xy,
				"verticesXY": verts_xy
			})
			if out.size() >= max_count:
				return out
	return out
