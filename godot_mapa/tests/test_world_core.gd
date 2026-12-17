extends SceneTree
## Suite automatizada headless para `godot_mapa/`:
## Verifica core (T0..T12, T4 square, Gusano A), dominio (biomas + fallback pradera + rios + 4 murallas),
## vistas/transicion en zoom = 98, adaptadores y escena Main.tscn.

func _assert(cond: bool, msg: String) -> void:
	if not cond:
		push_error("ASSERT FAILED: " + msg)
		quit(1)

func _initialize() -> void:
	# 1. Cuadrado inscrito en T4 y limites de zoom exactos
	var sq: Dictionary = WorldStreaming.get_t4_inscribed_square()
	_assert(absf(float(sq["side"]) - 130.578266) < 0.05, "Cuadrado T4 debe rondar 130.58 u (actual=%.4f)" % float(sq["side"]))
	var lim: Dictionary = WorldStreaming.compute_zoom_limits(1200.0, 720.0)
	_assert(1200.0 / float(lim["minScale"]) < float(sq["side"]), "Zoom out maximo no debe superar cuadrado T4")
	_assert(float(lim["maxScale"]) == 12000.0, "Zoom in maximo debe ser 12000")

	# 2. HTPF infinito hasta Nivel 12
	var lv12: Dictionary = HTPFInfinite.get_disjoint_level(12)
	_assert(int(lv12["T"]["leafCount"]) > 5000000000, "T12 debe superar 5 mil millones de Hats")

	# 3. Streaming en [-22, 22] + Gusano Global 3x Variante A
	var rules_text: String = FileAccess.get_file_as_string("res://data/world_rules.json")
	var rules_dict: Dictionary = JSON.parse_string(rules_text)
	var session := WorldStreaming.StreamingSession.new(rules_dict, "core4", 16)
	var res0: Dictionary = session.update_for_viewport({"minX": -22.0, "maxX": 22.0, "minY": -22.0, "maxY": 22.0}, true)
	var b0: Dictionary = res0["bundle"]
	var worm_count: int = (b0["wormXfKeys"] as Dictionary).size()
	_assert(worm_count == 77, "Gusano Global 3x Variante A en [-22,22] debe coincidir con JS=77 (actual=%d)" % worm_count)
	_assert(int(b0["rootLevel"]) == 4 or int(b0["rootLevel"]) == 6, "Raiz en [-22,22] debe cubrir completamente dentro de T4/T6 (actual=%d)" % int(b0["rootLevel"]))

	# 4. Dominio comun: biomas, meadow_default fallback, montanas, rios y 4 tipos de muralla sin duplicados
	var catalog := CatalogRegistry.load_from_json_file("res://data/domain_catalog.json")
	_assert(catalog.get_wall_id_for_rule("r_t0_chain") == "imperial_capital", "r_t0_chain debe mapear a Capital Imperial")
	_assert(catalog.get_wall_id_for_rule("r_barbarian_city") == "barbarian_city", "r_barbarian_city mapea a Ciudad Barbara")
	_assert(catalog.get_wall_id_for_rule("r_imperial_city") == "imperial_city", "r_imperial_city mapea a Ciudad Imperial")
	_assert(catalog.get_wall_id_for_rule("r_barbarian_kingdom") == "barbarian_kingdom", "r_barbarian_kingdom mapea a Reino Barbaro")

	var chunk: Dictionary = WorldChunkModel.build_from_bundle(b0, catalog)
	var biome_counts: Dictionary = {}
	for c in chunk["kite_cells"]:
		var bid: String = String(c["biomeId"])
		biome_counts[bid] = int(biome_counts.get(bid, 0)) + 1
	_assert(int(biome_counts.get("sea_worm", 0)) > 100, "Debe clasificar Mar en el Gusano A")
	_assert(int(biome_counts.get("meadow", 0)) >= 10, "Debe clasificar Pradera k0")
	_assert(int(biome_counts.get("forest", 0)) >= 10, "Debe clasificar Bosque k1")
	_assert(int(biome_counts.get("quarry", 0)) >= 10, "Debe clasificar Cantera k7 en H0 c H1")
	_assert(int(biome_counts.get("dense_forest", 0)) >= 50, "Debe clasificar Bosque denso en resto de kites H0 c H1")
	_assert(int(biome_counts.get("meadow_default", 0)) > 200, "Kites libres deben quedar como meadow_default")
	_assert((chunk["mountains"] as Array).size() >= 10, "Debe extraer centros de montana")
	_assert((chunk["rivers"] as Array).size() >= 5, "Debe generar rios procedurales deterministas")
	_assert((chunk["streams"] as Array).size() >= 10, "Debe generar arroyos divisorios k0-k1")
	_assert((chunk["pve_locations"] as Array).size() >= 10, "Debe ubicar aldeas barbaras abiertas en vertices internos")

	var wall_counts: Dictionary = {}
	var seen_edges: Dictionary = {}
	for ws in chunk["wall_segments"]:
		var ek: String = String(ws["edgeKey"])
		_assert(not seen_edges.has(ek), "Arista de muralla duplicada: " + ek)
		seen_edges[ek] = true
		var wid: String = String(ws["wallId"])
		wall_counts[wid] = int(wall_counts.get(wid, 0)) + 1
	_assert(int(wall_counts.get("imperial_capital", 0)) >= 10, "Capital Imperial T0(0,0) debe emitir su mega muralla")
	_assert(int(wall_counts.get("barbarian_city", 0)) > 20, "Ciudad Barbara debe emitir empalizadas")
	_assert(int(wall_counts.get("imperial_city", 0)) > 10, "Ciudad Imperial debe emitir murallas de piedra")
	_assert(int(wall_counts.get("barbarian_kingdom", 0)) > 20, "Reino Barbaro debe emitir gran muralla de madera")

	# 5. Gestor de vistas y corte en zoom = 98
	var vm := ZoomViewManager.load_from_json_file("res://data/zoom_views_spec.json")
	var w80: Dictionary = vm.get_blend_weights(80.0)
	_assert(float(w80["tactical_alpha"]) == 1.0 and float(w80["landscape_alpha"]) == 0.0, "zoom 80 debe ser 100% tactico")
	var w98: Dictionary = vm.get_blend_weights(98.0)
	_assert(absf(float(w98["tactical_alpha"]) - 0.5) < 0.01 and absf(float(w98["landscape_alpha"]) - 0.5) < 0.01, "zoom 98 debe cruzar a 50/50")
	_assert(bool(w98["is_landscape_dominant"]) == true, "zoom >= 98 activa dominancia de paisaje")
	var w120: Dictionary = vm.get_blend_weights(120.0)
	_assert(float(w120["tactical_alpha"]) == 0.0 and float(w120["landscape_alpha"]) == 1.0, "zoom 120 debe ser 100% paisaje")
	_assert(String((w120["band"] as Dictionary)["id"]) == "V2_landscape", "zoom 120 corresponde a banda V2_landscape")
	vm.zoom_scale = 0.5
	vm.clamp_camera(1200.0, 720.0)
	_assert(absf(vm.zoom_scale - float(lim["minScale"])) < 0.01, "clamp debe frenar zoom out en T4 minScale")
	vm.zoom_scale = 99999.0
	vm.clamp_camera(1200.0, 720.0)
	_assert(vm.zoom_scale == 12000.0, "clamp debe frenar zoom in en 12000")

	# 6. Instanciar Main.tscn completo y probar salto remoto + transicion 48 -> 98 -> 2200
	var packed: PackedScene = load("res://scenes/Main.tscn")
	_assert(packed != null, "Main.tscn debe cargar limpiamente")
	var main_node: MainController = packed.instantiate()
	get_root().add_child(main_node)
	main_node._ready()
	_assert(main_node.active_tactical_adapter != null and main_node.active_landscape_adapter != null, "Adaptadores cargados")
	_assert(main_node.active_tactical_adapter.visible == true and main_node.active_landscape_adapter.visible == false, "Zoom inicial 48 solo muestra vista tactica")

	main_node.view_mgr.zoom_scale = 180.0
	main_node.update_world(false)
	_assert(main_node.active_tactical_adapter.visible == false and main_node.active_landscape_adapter.visible == true, "Zoom 180 muestra paisaje procedural")
	_assert(main_node.active_landscape_adapter.style_id == "landscape_2d_realistic", "Paisaje 2D Realista debe estar activo por defecto")
	main_node.set_landscape_style("landscape_2d_simple")
	_assert(main_node.active_landscape_adapter.style_id == "landscape_2d_simple" and main_node.active_landscape_adapter.visible == true, "Cambio en vivo a 2D Simple")
	main_node.set_landscape_style("landscape_2d_realistic")

	main_node.jump_to_axial(120, -85, 2200.0)
	_assert(int(main_node.current_bundle["rootLevel"]) >= 6 and (main_node.current_bundle["hats"] as Array).size() > 0, "Salto remoto en Godot debe hacer streaming")
	var remote_lv: int = int(main_node.current_bundle["rootLevel"])
	get_root().remove_child(main_node)
	main_node.free()

	print("GODOT_MAPA_OK:", JSON.stringify({
		"t4SquareSide": snappedf(float(sq["side"]), 0.001),
		"wormA_origin": worm_count,
		"biomes": biome_counts,
		"walls": wall_counts,
		"rivers": (chunk["rivers"] as Array).size(),
		"mountains": (chunk["mountains"] as Array).size(),
		"remoteRootLv": remote_lv
	}))
	quit(0)
