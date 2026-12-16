class_name CatalogRegistry
extends RefCounted
## Registro unico de objetos logicos comunes del juego (sin logica visual):
## Biomas, Murallas, Edificios, Unidades, Eventos y Lugares PvE.

var raw_catalog: Dictionary = {}
var default_biome_id: String = "meadow_default"
var biomes: Dictionary = {}
var walls: Dictionary = {}
var rule_to_wall_id: Dictionary = {}
var buildings: Dictionary = {}
var units: Dictionary = {}
var events: Dictionary = {}
var pve_locations: Dictionary = {}

func _init(catalog_dict: Dictionary = {}) -> void:
	if not catalog_dict.is_empty():
		load_from_dict(catalog_dict)

static func load_from_json_file(path: String = "res://data/domain_catalog.json") -> CatalogRegistry:
	var reg := CatalogRegistry.new()
	if not FileAccess.file_exists(path):
		push_warning("CatalogRegistry: no se encontro %s" % path)
		return reg
	var text: String = FileAccess.get_file_as_string(path)
	var parsed: Variant = JSON.parse_string(text)
	if typeof(parsed) == TYPE_DICTIONARY:
		reg.load_from_dict(parsed)
	return reg

func load_from_dict(data: Dictionary) -> void:
	raw_catalog = data.duplicate(true)
	default_biome_id = String(data.get("default_biome", "meadow_default"))
	biomes = data.get("biomes", {})
	walls = data.get("walls", {})
	buildings = data.get("buildings", {})
	units = data.get("units", {})
	events = data.get("events", {})
	pve_locations = data.get("pve_locations", {})

	rule_to_wall_id.clear()
	for wall_id in walls.keys():
		var w: Dictionary = walls[wall_id]
		var rid: String = String(w.get("rule_id", ""))
		if not rid.is_empty() and bool(w.get("enabled", true)):
			rule_to_wall_id[rid] = String(wall_id)

func get_biome(biome_id: String) -> Dictionary:
	if biomes.has(biome_id):
		return biomes[biome_id]
	return biomes.get(default_biome_id, {"id": "meadow_default", "name": "Pradera", "is_water": false, "buildable": true})

func get_wall(wall_id: String) -> Dictionary:
	return walls.get(wall_id, {})

func get_wall_id_for_rule(rule_id: String) -> String:
	return String(rule_to_wall_id.get(rule_id, ""))

func get_building(building_id: String) -> Dictionary:
	return buildings.get(building_id, {})

func get_unit(unit_id: String) -> Dictionary:
	return units.get(unit_id, {})

func get_event(event_id: String) -> Dictionary:
	return events.get(event_id, {})

func get_pve_location(loc_id: String) -> Dictionary:
	return pve_locations.get(loc_id, {})
