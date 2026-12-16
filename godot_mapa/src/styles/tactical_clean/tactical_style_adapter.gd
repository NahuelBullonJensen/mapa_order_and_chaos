class_name TacticalStyleAdapter
extends StyleAdapter
## Estilo `tactical_clean` para zoom < 98 (y transicion 90..106):
## Dibuja sombreros base HTPF, rellenos por capas JSON v3, Gusano Global 3x A y etiquetas adaptativas.

var show_hex_grid: bool = true
var highlight_worm: bool = true
var show_labels: bool = true

const BASE_FILLS: Dictionary = {
	"H": Color("#9ca3af"),
	"T": Color("#f8fafc"),
	"P": Color("#eab308"),
	"F": Color("#b47842")
}
const ANTI_FILLS: Dictionary = {
	"H": Color("#2563eb"),
	"T": Color("#3b82f6"),
	"P": Color("#2563eb"),
	"F": Color("#2563eb")
}

func _init() -> void:
	style_id = "tactical_clean"
	style_name = "Mapa Tactico Limpio (2D Esquemático)"

func _on_zoom_changed(_zoom_scale: float) -> void:
	queue_redraw()

func _poly_to_packed(pts: Array) -> PackedVector2Array:
	var out := PackedVector2Array()
	out.resize(pts.size())
	for i in range(pts.size()):
		var p: Array = pts[i]
		out[i] = _view_mgr.world_to_godot(float(p[0]), float(p[1]))
	return out

func _draw() -> void:
	if _bundle.is_empty() or _view_mgr == null:
		return
	var hats: Array = _bundle.get("hats", [])
	var z: float = maxf(1.0, _current_zoom)
	var px_inv: float = 1.0 / z

	# 1. Sombreros base HTPF + contorno oscuro
	for h in hats:
		var kinds: Array = h.get("kinds", ["H"])
		var k0: String = String(kinds[0]) if kinds.size() > 0 else "H"
		var is_refl: bool = bool(h.get("isReflected", false))
		var base_col: Color = ANTI_FILLS.get(k0, Color("#2563eb")) if is_refl else BASE_FILLS.get(k0, Color("#9ca3af"))
		base_col.a = 0.72
		var pv: PackedVector2Array = _poly_to_packed(h["poly"])
		draw_colored_polygon(pv, base_col)
		var closed := PackedVector2Array(pv)
		closed.append(pv[0])
		draw_polyline(closed, Color(0.04, 0.05, 0.08, 0.8), 1.1 * px_inv, true)

	# 2. Grilla hexagonal sutil
	if show_hex_grid:
		for hx in _bundle.get("hexes", []):
			var is_orig: bool = int(hx["q"]) == 0 and int(hx["r"]) == 0
			var hp: PackedVector2Array = _poly_to_packed(hx["vertsXY"])
			hp.append(hp[0])
			var hcol: Color = Color(0.98, 0.80, 0.08, 0.88) if is_orig else Color(0.22, 0.74, 0.97, 0.24)
			draw_polyline(hp, hcol, (2.2 if is_orig else 0.9) * px_inv, true)

	var ev: Dictionary = _bundle.get("evalResult", {})

	# 3. Rellenos de reglas ordenados ascendentemente por capa (areaDraws)
	for d in ev.get("areaDraws", []):
		var poly_v: PackedVector2Array = _poly_to_packed(d["poly"])
		var alpha_f: float = float(d.get("fillAlpha", 0.0))
		if alpha_f > 0.01:
			var fc := Color.from_string(String(d.get("fillColor", "#eab308")), Color("#eab308"))
			fc.a = alpha_f
			draw_colored_polygon(poly_v, fc)
		var lw: float = float(d.get("lineWidth", 1.5))
		if lw > 0.0:
			var sc := Color.from_string(String(d.get("strokeColor", "#ffffff")), Color.WHITE)
			var cl := PackedVector2Array(poly_v)
			cl.append(poly_v[0])
			draw_polyline(cl, sc, lw * px_inv, true)

	# 4. Contornos de metateselas L0-L4
	for od in ev.get("outlineDraws", []):
		var op: PackedVector2Array = _poly_to_packed(od["pts"])
		var o_alpha: float = float(od.get("fillAlpha", 0.0))
		if o_alpha > 0.01:
			var ofc := Color.from_string(String(od.get("fillColor", "#ff2ec4")), Color("#ff2ec4"))
			ofc.a = o_alpha
			draw_colored_polygon(op, ofc)
		var osc := Color.from_string(String(od.get("strokeColor", "#ff2ec4")), Color("#ff2ec4"))
		var ocl := PackedVector2Array(op)
		ocl.append(op[0])
		draw_polyline(ocl, osc, float(od.get("lineWidth", 2.0)) * px_inv, true)

	# 5. Corredor del Gusano Global 3x (Variante A)
	if highlight_worm:
		var worm_set: Dictionary = _bundle.get("wormXfKeys", {})
		for h in hats:
			if worm_set.has(h["xfKey"]):
				var wp: PackedVector2Array = _poly_to_packed(h["poly"])
				wp.append(wp[0])
				draw_polyline(wp, Color("#38bdf8"), 2.1 * px_inv, true)

	# 6. Etiquetas de texto con escala en pixeles de pantalla
	if show_labels:
		var font: Font = ThemeDB.fallback_font
		for d in ev.get("areaDraws", []):
			var lbl: String = String(d.get("label", ""))
			if lbl.is_empty():
				continue
			var min_sc: float = 7.0 if String(d.get("kindDraw", "hat")) == "kite" else 3.2
			var always_lbl: bool = bool(d.get("alwaysShowLabel", false))
			if not always_lbl and z < min_sc:
				continue
			var base_sz: float = float(d.get("labelSize", 11.0))
			var eff_sz: int = roundi(clampf(base_sz * (0.55 + 0.45 * (z / 8.0)) if (not always_lbl and z < 8.0) else base_sz, 8.0, 20.0))
			var ctr: Array = d["center"]
			var g_pt: Vector2 = _view_mgr.world_to_godot(float(ctr[0]), float(ctr[1]))
			var lcol := Color.from_string(String(d.get("labelColor", "#ffffff")), Color.WHITE)
			_draw_screen_label(font, g_pt, lbl, eff_sz, lcol, px_inv)

		# 7. Vertices / Centros Hexagonales ('M')
		for vd in ev.get("vertexDraws", []):
			var vpt: Array = vd["pt"]
			var g_v: Vector2 = _view_mgr.world_to_godot(float(vpt[0]), float(vpt[1]))
			var zoom_f: float = 1.0 if (bool(vd.get("alwaysShowLabel", false)) or z >= 4.0) else clampf(0.55 + 0.45 * (z / 4.0), 0.55, 1.0)
			var r_world: float = maxf(3.5, float(vd.get("radius", 7.0)) * zoom_f) * px_inv
			var vfc := Color.from_string(String(vd.get("fillColor", "#ef4444")), Color.RED)
			vfc.a = float(vd.get("fillAlpha", 0.95))
			var vsc := Color.from_string(String(vd.get("strokeColor", "#ffffff")), Color.WHITE)
			draw_circle(g_v, r_world, vfc)
			draw_arc(g_v, r_world, 0.0, TAU, 18, vsc, float(vd.get("lineWidth", 1.8)) * px_inv, true)
			var vlbl: String = String(vd.get("label", ""))
			if not vlbl.is_empty():
				var vf_sz: int = roundi(maxf(7.0, float(vd.get("labelSize", 10.0)) * zoom_f))
				var vlcol := Color.from_string(String(vd.get("labelColor", "#ffffff")), Color.WHITE)
				_draw_screen_label(font, g_v, vlbl, vf_sz, vlcol, px_inv)

		draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

func _draw_screen_label(font: Font, pos_godot: Vector2, text: String, font_px: int, color: Color, px_inv: float) -> void:
	draw_set_transform(pos_godot, 0.0, Vector2(px_inv, px_inv))
	var sz: Vector2 = font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_px)
	var draw_pos := Vector2(-sz.x * 0.5, sz.y * 0.32)
	draw_string(font, draw_pos + Vector2(1.0, 1.0), text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_px, Color(0.03, 0.04, 0.06, 0.9))
	draw_string(font, draw_pos, text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_px, color)
