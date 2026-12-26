extends Node3D

const ArenaScript = preload("res://scripts/night_market_arena.gd")
const SkaterScript = preload("res://scripts/skater_controller.gd")
const HudScript = preload("res://scripts/hud.gd")

const AUDIO_MANAGER_PATH := "res://scripts/audio_manager.gd"
const CHARACTERS_DIR := "res://assets/models/characters"
const CORE_RIDER_IDS := ["chrom", "blaze", "talia", "volt"]

const ALPHA_TRACKS := [
	{
		"id": "alpha_01_all_i_need_is_one_night",
		"title": "All I Need Is One Night",
		"paths": [
			"res://assets/audio/music/alpha_01_all_i_need_is_one_night.ogg",
			"res://assets/audio/alpha_01_all_i_need_is_one_night.ogg",
			"res://assets/audio/music/alpha_01.ogg",
			"res://assets/audio/alpha_01.ogg",
		],
	},
	{
		"id": "alpha_02_untitled",
		"title": "Untitled Track",
		"paths": [
			"res://assets/audio/music/alpha_02_untitled.ogg",
			"res://assets/audio/alpha_02_untitled.ogg",
			"res://assets/audio/music/alpha_02.ogg",
			"res://assets/audio/alpha_02.ogg",
		],
	},
	{
		"id": "alpha_03_iceman",
		"title": "Iceman",
		"paths": [
			"res://assets/audio/music/alpha_03_iceman.ogg",
			"res://assets/audio/alpha_03_iceman.ogg",
			"res://assets/audio/music/alpha_03.ogg",
			"res://assets/audio/alpha_03.ogg",
		],
	},
	{
		"id": "alpha_04_spankin",
		"title": "Spankin",
		"paths": [
			"res://assets/audio/music/alpha_04_spankin.ogg",
			"res://assets/audio/alpha_04_spankin.ogg",
			"res://assets/audio/music/alpha_04.ogg",
			"res://assets/audio/alpha_04.ogg",
		],
	},
]

signal radio_track_changed(index: int, title: String)

var arena: Node3D
var skater: CharacterBody3D
var hud: CanvasLayer
var audio_manager: Node

var discovered_character_glbs: Array[Dictionary] = []
var _fallback_music_player: AudioStreamPlayer
var _fallback_tracks: Array[Dictionary] = []
var _fallback_track_idx: int = -1
var _radio_muted: bool = false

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

	_discover_character_glbs()
	_setup_audio_manager()

func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("radio_mute"):
		toggle_radio_mute()
		get_viewport().set_input_as_handled()
		return
	# AudioManager handles music_next / music_prev itself; fallback handles them only when absent.
	if audio_manager == null:
		if event.is_action_pressed("music_next"):
			cycle_radio_track(1)
			get_viewport().set_input_as_handled()
		elif event.is_action_pressed("music_prev"):
			cycle_radio_track(-1)
			get_viewport().set_input_as_handled()

func _setup_audio_manager() -> void:
	var existing := get_node_or_null("/root/AudioManager")
	if existing != null:
		audio_manager = existing
	elif ResourceLoader.exists(AUDIO_MANAGER_PATH):
		var script_res := load(AUDIO_MANAGER_PATH)
		if script_res is Script:
			var mgr := Node.new()
			mgr.name = "AudioManager"
			mgr.set_script(script_res)
			add_child(mgr)
			audio_manager = mgr

	if audio_manager != null:
		_bind_audio_manager(audio_manager)
		return

	_setup_fallback_soundtrack()

func _bind_audio_manager(mgr: Node) -> void:
	if mgr.has_method("bind_skater"):
		mgr.call("bind_skater", skater)
	else:
		if skater.has_signal("trick_performed") and mgr.has_method("_on_trick_performed"):
			if not skater.is_connected("trick_performed", Callable(mgr, "_on_trick_performed")):
				skater.connect("trick_performed", Callable(mgr, "_on_trick_performed"))
		if skater.has_signal("combo_banked") and mgr.has_method("_on_combo_banked"):
			if not skater.is_connected("combo_banked", Callable(mgr, "_on_combo_banked")):
				skater.connect("combo_banked", Callable(mgr, "_on_combo_banked"))

	if mgr.has_method("bind_hud"):
		mgr.call("bind_hud", hud)

	if mgr.has_signal("track_changed"):
		if not mgr.is_connected("track_changed", Callable(self, "_on_audio_manager_track_changed")):
			mgr.connect("track_changed", Callable(self, "_on_audio_manager_track_changed"))

	if mgr.has_method("start_music"):
		mgr.call("start_music")
	if mgr.has_method("announce_current_track"):
		mgr.call("announce_current_track")

func _on_audio_manager_track_changed(arg0 = "", arg1 = 0, _arg2 = 0) -> void:
	var idx := 0
	var title := ""
	if typeof(arg0) == TYPE_STRING:
		title = arg0
		idx = int(arg1)
	elif typeof(arg0) == TYPE_INT:
		idx = arg0
		title = str(arg1)
	_notify_hud_track(idx, title)

func _setup_fallback_soundtrack() -> void:
	_fallback_tracks.clear()
	for entry in ALPHA_TRACKS:
		for p in entry["paths"]:
			if ResourceLoader.exists(p):
				_fallback_tracks.append({
					"id": entry["id"],
					"title": entry["title"],
					"path": p,
				})
				break
	if _fallback_tracks.is_empty():
		return

	_fallback_music_player = AudioStreamPlayer.new()
	_fallback_music_player.name = "AlphaSoundtrackFallback"
	_fallback_music_player.volume_db = -8.0
	_fallback_music_player.finished.connect(func() -> void: cycle_radio_track(1))
	add_child(_fallback_music_player)
	_play_fallback_track(0)

func _play_fallback_track(idx: int) -> void:
	if _fallback_music_player == null or _fallback_tracks.is_empty():
		return
	_fallback_track_idx = posmod(idx, _fallback_tracks.size())
	var track: Dictionary = _fallback_tracks[_fallback_track_idx]
	var stream := load(track["path"]) as AudioStream
	if stream == null:
		return
	_fallback_music_player.stream = stream
	_fallback_music_player.volume_db = -80.0 if _radio_muted else -8.0
	_fallback_music_player.play()
	_notify_hud_track(_fallback_track_idx, track["title"])

func _notify_hud_track(idx: int, title: String) -> void:
	emit_signal("radio_track_changed", idx, title)
	if hud == null:
		return
	if hud.has_method("set_track_title"):
		hud.call("set_track_title", title)
	elif hud.has_method("_set_track_title"):
		hud.call("_set_track_title", title)
	elif hud.has_method("_on_track_changed"):
		hud.call("_on_track_changed", title)
	elif hud.has_method("update_radio_track"):
		hud.call("update_radio_track", idx, title)

func cycle_radio_track(step: int = 1) -> String:
	if audio_manager != null:
		if step >= 0 and audio_manager.has_method("next_track"):
			audio_manager.call("next_track")
		elif step < 0 and audio_manager.has_method("prev_track"):
			audio_manager.call("prev_track")
		return get_current_track_title()
	if not _fallback_tracks.is_empty():
		_play_fallback_track(_fallback_track_idx + step)
		return get_current_track_title()
	return ""

func toggle_radio_mute() -> void:
	_radio_muted = not _radio_muted
	if audio_manager != null and audio_manager.has_method("toggle_mute"):
		audio_manager.call("toggle_mute")
		return
	if _fallback_music_player != null:
		_fallback_music_player.volume_db = -80.0 if _radio_muted else -8.0

func get_current_track_title() -> String:
	if audio_manager != null:
		if audio_manager.has_method("get_current_track_info"):
			var info = audio_manager.call("get_current_track_info")
			if typeof(info) == TYPE_DICTIONARY and info.has("title"):
				return str(info["title"])
		for m in ["get_current_track_title", "get_track_title"]:
			if audio_manager.has_method(m):
				return str(audio_manager.call(m))
	if _fallback_track_idx >= 0 and _fallback_track_idx < _fallback_tracks.size():
		return str(_fallback_tracks[_fallback_track_idx]["title"])
	return ""

func get_audio_manager() -> Node:
	return audio_manager

func _discover_character_glbs() -> void:
	discovered_character_glbs.clear()
	var seen: Dictionary = {}

	# Guaranteed core 4 roller-skate riders (Chrom, Blaze, Talia, Volt).
	for cid in CORE_RIDER_IDS:
		var path := "%s/%s.glb" % [CHARACTERS_DIR, cid]
		seen[cid] = true
		discovered_character_glbs.append({
			"id": cid,
			"name": cid.to_upper(),
			"path": path,
			"is_core": true,
			"exists": ResourceLoader.exists(path),
		})

	# Discover any incoming full-quality character GLBs (e.g. kira.glb, jinx.glb, luna.glb).
	var dir := DirAccess.open(CHARACTERS_DIR)
	if dir == null:
		return
	dir.list_dir_begin()
	var fname := dir.get_next()
	var extras: Array[String] = []
	while fname != "":
		if not dir.current_is_dir():
			var clean := fname.trim_suffix(".import")
			if clean.ends_with(".glb"):
				var rid := clean.get_basename().to_lower()
				if not seen.has(rid):
					seen[rid] = true
					extras.append(rid)
		fname = dir.get_next()
	dir.list_dir_end()
	extras.sort()

	for rid in extras:
		var path := "%s/%s.glb" % [CHARACTERS_DIR, rid]
		if not ResourceLoader.exists(path):
			continue
		var entry := {
			"id": rid,
			"name": rid.to_upper(),
			"path": path,
			"is_core": false,
			"exists": true,
		}
		discovered_character_glbs.append(entry)
		if skater != null and skater.has_method("register_extra_rider"):
			skater.call("register_extra_rider", entry)

func get_discovered_character_glbs() -> Array[Dictionary]:
	return discovered_character_glbs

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
