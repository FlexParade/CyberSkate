extends Node3D

const ArenaScript = preload("res://scripts/night_market_arena.gd")
const SkaterScript = preload("res://scripts/skater_controller.gd")
const HudScript = preload("res://scripts/hud.gd")

var arena: Node3D
var skater: CharacterBody3D
var hud: CanvasLayer

func _ready() -> void:
	_setup_environment()
	arena = Node3D.new()
	arena.name = "NightMarketArena"
	arena.set_script(ArenaScript)
	add_child(arena)

	skater = CharacterBody3D.new()
	skater.name = "Skater"
	skater.set_script(SkaterScript)
	skater.position = Vector3(0.0, 0.2, 18.0)
	add_child(skater)
	skater.call("set_arena", arena)

	hud = CanvasLayer.new()
	hud.name = "HUD"
	hud.set_script(HudScript)
	add_child(hud)
	hud.call("bind_skater", skater)

func _setup_environment() -> void:
	var world_env := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_SKY
	var sky := Sky.new()
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.06, 0.04, 0.16)
	sky_mat.sky_horizon_color = Color(0.22, 0.11, 0.36)
	sky_mat.ground_bottom_color = Color(0.04, 0.03, 0.09)
	sky_mat.ground_horizon_color = Color(0.16, 0.08, 0.26)
	sky_mat.sun_angle_max = 18.0
	sky.sky_material = sky_mat
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.45, 0.42, 0.62)
	env.ambient_light_energy = 0.85
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.fog_enabled = true
	env.fog_light_color = Color(0.14, 0.08, 0.26)
	env.fog_density = 0.0038
	world_env.environment = env
	add_child(world_env)

	# Crisp cel-shading key sun light (high angle, bright warm-white)
	var key_light := DirectionalLight3D.new()
	key_light.name = "KeyLight"
	key_light.light_color = Color(1.0, 0.96, 0.92)
	key_light.light_energy = 1.45
	key_light.rotation_degrees = Vector3(-48.0, 32.0, 0.0)
	key_light.shadow_enabled = false # We use crisp hard-edged grounded drop shadow + fast WebGL2
	add_child(key_light)

	# Cool neon rim/fill directional light from opposite side
	var fill_light := DirectionalLight3D.new()
	fill_light.name = "RimFillLight"
	fill_light.light_color = Color(0.35, 0.78, 1.0)
	fill_light.light_energy = 0.55
	fill_light.rotation_degrees = Vector3(-25.0, -148.0, 0.0)
	fill_light.shadow_enabled = false
	add_child(fill_light)
