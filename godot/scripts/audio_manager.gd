class_name AudioManager
extends Node

## CyberSkate alpha audio. Works as an Autoload or as a child of the main scene.
## Register the Autoload as "GameAudio" to avoid hiding the AudioManager class name.
## Existing land.wav and roll.wav remain owned and played by skater_controller.gd.

signal track_changed(title: String, index: int, total: int)
signal music_muted_changed(muted: bool)
signal atmosphere_changed(atmosphere: String)
signal stage_changed(stage_id: String)

const TRACKS := [
	{"title": "All I Need Is One Night", "path": "res://assets/audio/music/alpha_01_all_i_need_is_one_night.ogg"},
	{"title": "Untitled Track", "path": "res://assets/audio/music/alpha_02_untitled.ogg"},
	{"title": "Iceman", "path": "res://assets/audio/music/alpha_03_iceman.ogg"},
	{"title": "Spankin", "path": "res://assets/audio/music/alpha_04_spankin.ogg"},
]
const SFX := {
	"jump": "res://assets/audio/sfx/jump.wav",
	"grind_metal_loop": "res://assets/audio/sfx/grind_metal_loop.wav",
	"grind_concrete_loop": "res://assets/audio/sfx/grind_concrete_loop.wav",
	"wallride_loop": "res://assets/audio/sfx/wallride_loop.wav",
	"boost": "res://assets/audio/sfx/boost.wav",
	"trick_pop": "res://assets/audio/sfx/trick_pop.wav",
	"trick_complete": "res://assets/audio/sfx/trick_complete.wav",
	"graffiti_spray": "res://assets/audio/sfx/graffiti_spray.wav",
	"bail": "res://assets/audio/sfx/bail.wav",
	"combo_up": "res://assets/audio/sfx/combo_up.wav",
	"police_alert": "res://assets/audio/sfx/police_alert.wav",
}
const COOLDOWNS_MS := {
	"jump": 120, "boost": 250, "trick_pop": 70, "trick_complete": 120,
	"graffiti_spray": 300, "bail": 500, "combo_up": 70, "police_alert": 1000,
}
const LOOP_IDS := ["grind_metal_loop", "grind_concrete_loop", "wallride_loop"]
const DEFAULT_MUSIC_DB := -8.5
const DEFAULT_SFX_DB := -1.5
const LOOP_MIN_DB := -6.0
const LOOP_MAX_DB := -4.0
const SILENCE_DB := -80.0
const POOL_SIZE := 10
const MAX_SPEED := 23.0
const AMBIENCE_CROSSFADE_SEC := 1.5
const GROUP := "cyberskate_audio_manager"


# --- v2.0 data: stages, atmospheres, and modular SFX banks --------------------
# Every stage uses the same four user-supplied tracks. Ambience stays silent until
# set_stage() or set_atmosphere() is called. Empty stage ambience inherits the atmosphere.
# Empty stage playlists inherit the atmosphere playlist, then fall back to TRACKS.

const DEFAULT_STAGE := "night_market_lot"
const ATMOSPHERE_PROFILES := {
	"broad_daylight": {"name": "Broad Daylight", "playlist": [], "ambience": "res://assets/audio/ambient/amb_broad_daylight.ogg", "ambience_db": -20.0, "music_offset_db": 0.0},
	"sunset": {"name": "Sunset", "playlist": [], "ambience": "res://assets/audio/ambient/amb_sunset.ogg", "ambience_db": -20.0, "music_offset_db": 0.0},
	"night_time": {"name": "Night Time", "playlist": [], "ambience": "res://assets/audio/ambient/amb_night_time.ogg", "ambience_db": -20.0, "music_offset_db": 0.0},
	"nightclub": {"name": "Nightclub", "playlist": [], "ambience": "res://assets/audio/ambient/amb_nightclub.ogg", "ambience_db": -22.0, "music_offset_db": 0.0},
}
const STAGE_PROFILES := {
	"night_market_lot": {"name": "Night-Market Lot", "atmosphere": "night_time", "playlist": TRACKS, "ambience": ""},
	"neon_downtown_core": {"name": "Neon Downtown Core", "atmosphere": "night_time", "playlist": TRACKS, "ambience": ""},
	"sunburst_boulevard": {"name": "Sunburst Boulevard", "atmosphere": "broad_daylight", "playlist": TRACKS, "ambience": ""},
	"neo_market_arcade_strip": {"name": "Neo-Market Arcade Strip", "atmosphere": "sunset", "playlist": TRACKS, "ambience": ""},
	"harbor_container_docks": {"name": "Harbor Container Docks", "atmosphere": "broad_daylight", "playlist": TRACKS, "ambience": ""},
	"pier_07_sunset_boardwalk": {"name": "Pier 07 Sunset Boardwalk", "atmosphere": "sunset", "playlist": TRACKS, "ambience": ""},
	"harbor_line_subway_maglev": {"name": "Harbor Line Subway & Maglev", "atmosphere": "night_time", "playlist": TRACKS, "ambience": ""},
	"club_pulse_underground": {"name": "Club Pulse Underground", "atmosphere": "nightclub", "playlist": TRACKS, "ambience": ""},
	"industrial_power_grid": {"name": "Industrial Power Grid", "atmosphere": "sunset", "playlist": TRACKS, "ambience": ""},
	"chrome_highway_overpass": {"name": "Chrome Highway Overpass", "atmosphere": "night_time", "playlist": TRACKS, "ambience": ""},
	"residential_back_alleys": {"name": "Residential Back-Alleys", "atmosphere": "broad_daylight", "playlist": TRACKS, "ambience": ""},
	"temple_rooftops": {"name": "Temple Rooftops", "atmosphere": "sunset", "playlist": TRACKS, "ambience": ""},
	"skyline_spire_district": {"name": "Skyline Spire District", "atmosphere": "night_time", "playlist": TRACKS, "ambience": ""},
	"all_city_stadium_arena": {"name": "All-City Stadium Arena", "atmosphere": "nightclub", "playlist": TRACKS, "ambience": ""},
}

# Set "path" to a dedicated WAV/OGG to replace a cue without changing its public API.
# An empty or unavailable path uses the shipped P0 "fallback" sound.
# "pitch" applies to fallback sounds; dedicated sounds play at "dedicated_pitch" (default 1.0).
const SFX_BANKS := {
	"tricks": {
		"trick_combo_1": {"path": "res://assets/audio/sfx/trick_combo_hit_1.wav", "fallback": "trick_pop", "volume_db": -2.5, "pitch": 0.96, "cooldown_ms": 70},
		"trick_combo_2": {"path": "res://assets/audio/sfx/trick_combo_hit_2.wav", "fallback": "trick_pop", "volume_db": -1.2, "pitch": 1.08, "cooldown_ms": 70, "layer": "combo_up", "layer_volume_db": -8.0},
		"trick_combo_3": {"path": "res://assets/audio/sfx/trick_combo_hit_3.wav", "fallback": "trick_pop", "volume_db": 0.0, "pitch": 1.2, "cooldown_ms": 70, "duck": [-3.0, 0.25, 0.35], "layer": "combo_up", "layer_volume_db": -5.0},
	},
	"movement": {
		"boost_dash": {"path": "", "fallback": "boost", "volume_db": 0.0, "pitch": 1.06, "cooldown_ms": 200, "duck": [-2.5, 0.25, 0.35]},
		"grind_boost": {"path": "res://assets/audio/sfx/grind_boost_burst.wav", "fallback": "boost", "volume_db": -1.5, "pitch": 1.18, "cooldown_ms": 150, "layer": "combo_up", "layer_volume_db": -5.0},
		"wall_chain": {"path": "", "fallback": "jump", "volume_db": -1.0, "pitch": 1.04, "cooldown_ms": 100, "layer": "combo_up", "layer_volume_db": -8.0},
		"pole_spiral_loop": {"path": "res://assets/audio/sfx/pole_spiral_loop.wav", "fallback": "grind_metal_loop", "volume_db": 0.0, "pitch": 1.1, "cooldown_ms": 70},
	},
	"graffiti": {
		"spray_can_rattle": {"path": "res://assets/audio/sfx/spray_can_rattle.wav", "fallback": "trick_pop", "volume_db": -3.0, "pitch": 1.0, "cooldown_ms": 500},
		"spray_pickup": {"path": "", "fallback": "combo_up", "volume_db": -1.5, "pitch": 1.12, "cooldown_ms": 120},
		"graffiti_complete": {"path": "", "fallback": "trick_complete", "volume_db": 0.0, "pitch": 1.05, "cooldown_ms": 200, "duck": [-4.0, 0.6, 0.5], "layer": "combo_up", "layer_volume_db": -6.0},
		"graffiti_stamp": {"path": "res://assets/audio/sfx/graffiti_stamp.wav", "fallback": "trick_pop", "volume_db": -2.0, "pitch": 1.0, "cooldown_ms": 150, "pitch_variance": 0.025, "duck": [-2.50, 0.20, 0.30] },
	},
	"challenges": {
		"challenge_offer": {"path": "res://assets/audio/sfx/challenge_sting.wav", "fallback": "combo_up", "volume_db": -3.0, "pitch": 0.94, "cooldown_ms": 200},
		"challenge_start": {"path": "res://assets/audio/sfx/challenge_sting.wav", "fallback": "trick_complete", "volume_db": -1.0, "pitch": 1.0, "cooldown_ms": 200, "duck": [-3.0, 0.5, 0.4]},
		"challenge_progress": {"path": "", "fallback": "combo_up", "volume_db": -3.0, "pitch": 1.06, "cooldown_ms": 120},
		"challenge_success": {"path": "", "fallback": "trick_complete", "volume_db": 0.0, "pitch": 1.12, "cooldown_ms": 200, "duck": [-5.0, 0.8, 0.6], "layer": "combo_up", "layer_volume_db": -5.0},
		"challenge_fail": {"path": "", "fallback": "trick_pop", "volume_db": -5.0, "pitch": 0.8, "cooldown_ms": 200, "duck": [-3.0, 0.4, 0.5]},
		"challenge_recruit": {"path": "", "fallback": "trick_complete", "volume_db": 0.0, "pitch": 1.2, "cooldown_ms": 200, "duck": [-5.0, 0.8, 0.6], "layer": "combo_up", "layer_volume_db": -4.0},
	},
	"ui": {
		"ui_equip": {"path": "res://assets/audio/sfx/ui_equip.wav", "fallback": "trick_pop", "volume_db": -5.0, "pitch": 1.0, "cooldown_ms": 100, "pitch_variance": 0.020 },
		"ui_swatch": {"path": "res://assets/audio/sfx/ui_swatch.wav", "fallback": "combo_up", "volume_db": -8.0, "pitch": 1.0, "cooldown_ms": 40, "pitch_variance": 0.030 },
		"ui_dialogue_blip": {"path": "res://assets/audio/sfx/ui_dialogue_blip.wav", "fallback": "trick_pop", "volume_db": -10.0, "pitch": 1.0, "cooldown_ms": 40, "pitch_variance": 0.060 },
		"crew_recruit_fanfare": {"path": "res://assets/audio/sfx/crew_recruit_fanfare.wav", "fallback": "trick_complete", "volume_db": -1.5, "pitch": 1.0, "cooldown_ms": 1200, "pitch_variance": 0.005, "duck": [-5.00, 1.15, 0.50] },
	},
	"creator": {
		"stage_snap": {"path": "res://assets/audio/sfx/stage_snap.wav", "fallback": "trick_pop", "volume_db": -5.0, "pitch": 1.0, "cooldown_ms": 80, "pitch_variance": 0.030 },
		"stage_delete": {"path": "res://assets/audio/sfx/stage_delete.wav", "fallback": "boost", "volume_db": -5.0, "pitch": 1.0, "cooldown_ms": 100, "pitch_variance": 0.030 },
	},
}

const CHALLENGE_EVENTS := {
	"offer": "challenge_offer", "invite": "challenge_offer", "available": "challenge_offer",
	"start": "challenge_start", "accept": "challenge_start", "accepted": "challenge_start",
	"progress": "challenge_progress", "checkpoint": "challenge_progress",
	"success": "challenge_success", "win": "challenge_success", "won": "challenge_success",
	"complete": "challenge_success", "completed": "challenge_success",
	"fail": "challenge_fail", "failed": "challenge_fail", "loss": "challenge_fail", "lost": "challenge_fail",
	"recruit": "challenge_recruit", "recruited": "challenge_recruit",
}

@export var autoplay_music := true

var _initialized := false
var _duplicate := false
var _is_web := false
var _music: AudioStreamPlayer
var _pool: Array[AudioStreamPlayer] = []
var _pool_cursor := 0
var _loops: Dictionary = {}
var _cache: Dictionary = {}
var _warned: Dictionary = {}
var _last_played: Dictionary = {}

var _index := 0
var _music_wanted := false
var _resume_position := 0.0
var _music_db := DEFAULT_MUSIC_DB
var _sfx_db := DEFAULT_SFX_DB
var _muted := false
var _web_unlocked := false
var _web_initial_start := false

var _duck_db := 0.0
var _duck_target := 0.0
var _duck_tween: Tween
var _pause_db := 0.0
var _pause_tween: Tween
var _manual_pause := false
var _tree_paused := false
var _pause_active := false

var _skater: CharacterBody3D
var _hud: Node
var _prev_state := "SKATE"
var _prev_boost := false
var _prev_pad := false
var _playlist: Array = TRACKS
var _stage := DEFAULT_STAGE
var _atmosphere := "night_time"
var _bank_overrides: Dictionary = {}
var _ambience: AudioStreamPlayer
var _ambience_path := ""
var _ambience_db := -20.0
var _ambience_players: Array[AudioStreamPlayer] = []
var _ambience_gains: Array[float] = [0.0, 0.0]
var _ambience_from: Array[float] = [0.0, 0.0]
var _ambience_levels: Array[float] = [-20.0, -20.0]
var _ambience_fade := 1.0
var _environment_active := false


func _ready() -> void:
	for other in get_tree().get_nodes_in_group(GROUP):
		if other != self and not other.is_queued_for_deletion():
			_duplicate = true
			push_warning("AudioManager: another instance is already active; removing duplicate.")
			queue_free()
			return
	add_to_group(GROUP)
	process_mode = Node.PROCESS_MODE_ALWAYS
	_is_web = OS.has_feature("web")
	_music = _make_player("Music")
	# Stream music on web so long songs are not decoded entirely into PCM.
	_music.playback_type = AudioServer.PLAYBACK_TYPE_STREAM
	_music.finished.connect(_on_music_finished)
	for i in POOL_SIZE:
		_pool.append(_make_player("SFX_%02d" % i))
	for id in LOOP_IDS:
		_loops[id] = {
			"player": _make_player("Loop_" + str(id)),
			"active": false, "envelope": 0.0, "speed": 0.0, "level": 0.0,
		}
	_loops["pole_spiral_loop"] = {
		"player": _make_player("Loop_pole_spiral"),
		"active": false, "envelope": 0.0, "speed": 0.0, "level": 0.0,
	}
	_ambience = _make_player("Ambience")
	_ambience.playback_type = AudioServer.PLAYBACK_TYPE_STREAM
	var ambience_b := _make_player("AmbienceB")
	ambience_b.playback_type = AudioServer.PLAYBACK_TYPE_STREAM
	_ambience_players = [_ambience, ambience_b]
	for p in _ambience_players:
		p.volume_db = SILENCE_DB
	for id in SFX:
		_get_sfx(str(id))
	for bank in SFX_BANKS:
		for cue in SFX_BANKS[bank]:
			var entry: Dictionary = SFX_BANKS[bank][cue]
			if not str(entry.get("path", "")).is_empty():
				_load_dedicated(entry, str(cue), str(cue) == "pole_spiral_loop")
	_initialized = true
	_apply_music_volume()
	if _is_web:
		# Capture clicks on HUD controls too, which may consume Godot input events.
		JavaScriptBridge.eval("""
			(function() {
				window.__cyberskateAudioGesture = false;
				var events = ['keydown', 'pointerdown', 'mousedown', 'touchstart', 'touchend'];
				function unlock() {
					window.__cyberskateAudioGesture = true;
					events.forEach(function(e) { window.removeEventListener(e, unlock, true); });
				}
				events.forEach(function(e) { window.addEventListener(e, unlock, true); });
			})();
		""", true)
	if autoplay_music:
		start_music()
		_web_initial_start = _is_web and _music_wanted


func _exit_tree() -> void:
	if _duplicate or not _initialized:
		return
	unbind_skater()
	for child in get_children():
		if child is AudioStreamPlayer:
			(child as AudioStreamPlayer).stop()
			(child as AudioStreamPlayer).stream = null
	_cache.clear()
	_initialized = false


func _make_player(player_name: String) -> AudioStreamPlayer:
	var p := AudioStreamPlayer.new()
	p.name = player_name
	p.bus = &"Master"
	p.autoplay = false
	add_child(p)
	return p


func _warn_once(key: String, message: String) -> void:
	if not _warned.has(key):
		_warned[key] = true
		push_warning("AudioManager: " + message)


func _load_audio(path: String) -> AudioStream:
	var stream: AudioStream = null
	if ResourceLoader.exists(path):
		var resource := ResourceLoader.load(path)
		if resource is AudioStream:
			stream = (resource as AudioStream).duplicate() as AudioStream
	# Fallback for a source checkout whose audio has not been imported yet.
	if stream == null and FileAccess.file_exists(path):
		var bytes := FileAccess.get_file_as_bytes(path)
		if not bytes.is_empty():
			if path.ends_with(".ogg"):
				stream = AudioStreamOggVorbis.load_from_buffer(bytes)
			elif path.ends_with(".wav"):
				stream = _parse_wav(bytes)
	if stream == null:
		_warn_once(path, "audio unavailable (missing or not imported): " + path)
	return stream


func _parse_wav(bytes: PackedByteArray) -> AudioStreamWAV:
	if bytes.size() < 12 or bytes.slice(0, 4).get_string_from_ascii() != "RIFF" or bytes.slice(8, 12).get_string_from_ascii() != "WAVE":
		return null
	var offset := 12
	var channels := 0
	var rate := 0
	var valid := false
	while offset + 8 <= bytes.size():
		var chunk := bytes.slice(offset, offset + 4).get_string_from_ascii()
		var size := bytes.decode_u32(offset + 4)
		var start := offset + 8
		if start + size > bytes.size():
			return null
		if chunk == "fmt " and size >= 16:
			channels = bytes.decode_u16(start + 2)
			rate = bytes.decode_u32(start + 4)
			valid = bytes.decode_u16(start) == 1 and bytes.decode_u16(start + 14) == 16 and (channels == 1 or channels == 2) and rate > 0
		elif chunk == "data" and valid and size > 0:
			var wav := AudioStreamWAV.new()
			wav.format = AudioStreamWAV.FORMAT_16_BITS
			wav.mix_rate = rate
			wav.stereo = channels == 2
			wav.data = bytes.slice(start, start + size)
			return wav
		offset = start + size + (size % 2)
	return null


func _get_sfx(id: String) -> AudioStream:
	if _cache.has(id):
		return _cache[id] as AudioStream
	if id == "pole_spiral_loop":
		var pole := _find_bank_cue(id)
		var dedicated := _load_dedicated(pole, id, true)
		if dedicated != null:
			return dedicated
		return _get_sfx(str(pole.get("fallback", "grind_metal_loop")))
	if not SFX.has(id):
		_warn_once("id:" + id, "unknown SFX id: " + id)
		return null
	var stream := _load_audio(str(SFX[id]))
	if stream == null:
		return null
	_configure_loop(stream, LOOP_IDS.has(id))
	_cache[id] = stream
	return stream


func _configure_loop(stream: AudioStream, looping: bool) -> void:
	if stream is AudioStreamWAV:
		var wav := stream as AudioStreamWAV
		if looping:
			var bytes_per_sample := 2
			if wav.format == AudioStreamWAV.FORMAT_8_BITS:
				bytes_per_sample = 1
			if wav.format == AudioStreamWAV.FORMAT_16_BITS or wav.format == AudioStreamWAV.FORMAT_8_BITS:
				wav.loop_begin = 0
				wav.loop_end = int(wav.data.size() / (bytes_per_sample * (2 if wav.stereo else 1)))
			else:
				wav.loop_begin = 0
				wav.loop_end = int(round(wav.get_length() * wav.mix_rate))
			wav.loop_mode = AudioStreamWAV.LOOP_FORWARD
		else:
			wav.loop_mode = AudioStreamWAV.LOOP_DISABLED
	elif stream is AudioStreamOggVorbis:
		(stream as AudioStreamOggVorbis).loop = looping


# --- Music -------------------------------------------------------------------

func start_music() -> void:
	if not _initialized:
		return
	if _music_wanted and _music.playing:
		return
	_music_wanted = true
	var position := _resume_position
	_resume_position = 0.0
	_start_available(_index, 1, position)


func stop_music() -> void:
	if not _initialized:
		return
	if _music.playing:
		_resume_position = _music.get_playback_position()
	_music_wanted = false
	_web_initial_start = false
	_music.stop()


func next_track() -> void:
	play_track(_index + 1)


func prev_track() -> void:
	play_track(_index - 1)


func play_track(index: int) -> void:
	if not _initialized:
		return
	_resume_position = 0.0
	_music_wanted = true
	_web_initial_start = false
	_start_available(posmod(index, _playlist.size()), 1, 0.0)


func _start_available(index: int, direction: int, position: float) -> void:
	_music.stop()
	for attempt in _playlist.size():
		var candidate := posmod(index + attempt * direction, _playlist.size())
		var track: Dictionary = _playlist[candidate]
		var stream := _load_audio(str(track["path"]))
		if stream == null:
			continue
		if stream is AudioStreamOggVorbis:
			# Individual tracks must finish so the playlist can advance, including on web.
			(stream as AudioStreamOggVorbis).loop = false
		_index = candidate
		_music.stream = stream
		_apply_music_volume()
		var start_at := position if attempt == 0 else 0.0
		if start_at >= stream.get_length():
			start_at = 0.0
		_music.play(start_at)
		_emit_track_changed()
		return
	_music.stream = null


func _on_music_finished() -> void:
	if _initialized and _music_wanted:
		_resume_position = 0.0
		_web_initial_start = false
		_start_available(_index + 1, 1, 0.0)


func get_current_track_info() -> Dictionary:
	var track: Dictionary = _playlist[_index]
	var playing := _initialized and _music.playing
	return {
		"title": str(track["title"]),
		"index": _index,
		"total": _playlist.size(),
		"path": str(track["path"]),
		"playing": playing,
		"position": _music.get_playback_position() if playing else _resume_position,
		"duration": _music.stream.get_length() if _initialized and _music.stream != null else 0.0,
		"muted": _muted,
	}


## Call after a late HUD connects, because Autoloads start before the main scene.
func announce_current_track() -> void:
	if _initialized and _music.stream != null:
		_emit_track_changed()


func get_current_track_title() -> String:
	return str(_playlist[_index]["title"])


## Used by main.gd to show the initial track, which starts before the HUD connects.
func bind_hud(hud: Node) -> void:
	if hud == null:
		return
	_hud = hud
	if hud.has_method("_on_audio_track_signal"):
		var cb := Callable(hud, "_on_audio_track_signal")
		if not track_changed.is_connected(cb):
			track_changed.connect(cb)
	elif hud.has_method("set_track_title"):
		var setter := Callable(hud, "set_track_title")
		if not track_changed.is_connected(setter):
			track_changed.connect(setter)
	if _initialized and _music.stream != null:
		if hud.has_method("set_track_title"):
			hud.call("set_track_title", get_current_track_title(), _index)
		elif hud.has_method("_on_track_changed"):
			hud.call("_on_track_changed", get_current_track_title(), _index, TRACKS.size())


func _emit_track_changed() -> void:
	# main.gd's original handler accepts two arguments. Adapt only that listener
	# while preserving the public three-argument signal.
	for connection in track_changed.get_connections():
		var cb: Callable = connection["callable"]
		var obj: Object = cb.get_object()
		if obj == null or cb.get_method() != &"_on_audio_manager_track_changed":
			continue
		if cb != Callable(obj, "_on_audio_manager_track_changed"):
			continue
		for method in obj.get_method_list():
			if str(method["name"]) == "_on_audio_manager_track_changed":
				var count: int = (method["args"] as Array).size()
				if count < 3 and (method.get("flags", 0) & METHOD_FLAG_VARARG) == 0:
					track_changed.disconnect(cb)
					track_changed.connect(cb.unbind(3 - count))
				break
	track_changed.emit(get_current_track_title(), _index, TRACKS.size())


func toggle_mute() -> void:
	set_muted(not _muted)


func set_muted(muted: bool) -> void:
	if _muted == muted:
		return
	_muted = muted
	_apply_music_volume()
	music_muted_changed.emit(_muted)


func set_music_volume_db(db: float) -> void:
	if is_nan(db):
		return
	_music_db = clampf(db, SILENCE_DB, 0.0)
	_apply_music_volume()


func set_sfx_volume_db(db: float) -> void:
	if is_nan(db):
		return
	_sfx_db = clampf(db, SILENCE_DB, 0.0)
	for p in _pool:
		p.volume_db = _sfx_level(float(p.get_meta("offset_db", 0.0)))
	_apply_ambience_volumes()
	_update_loops(0.0)


func _sfx_level(offset: float) -> float:
	if _sfx_db <= SILENCE_DB:
		return SILENCE_DB
	return clampf(_sfx_db + offset, SILENCE_DB, 0.0)


func _apply_music_volume() -> void:
	if _music == null:
		return
	if _muted or _music_db <= SILENCE_DB:
		_music.volume_db = SILENCE_DB
	else:
		var atmosphere_offset := float(ATMOSPHERE_PROFILES[_atmosphere].get("music_offset_db", 0.0))
		_music.volume_db = clampf(_music_db + atmosphere_offset + minf(_duck_db, _pause_db), SILENCE_DB, 0.0)


func _is_activation(event: InputEvent) -> bool:
	if event is InputEventKey:
		var key := event as InputEventKey
		return key.pressed and not key.echo
	if event is InputEventMouseButton:
		return (event as InputEventMouseButton).pressed
	if event is InputEventScreenTouch:
		return (event as InputEventScreenTouch).pressed
	if event is InputEventJoypadButton:
		return (event as InputEventJoypadButton).pressed
	return false


func _unlock_web_audio() -> void:
	if not _initialized or _web_unlocked:
		return
	_web_unlocked = true
	for i in _ambience_players.size():
		var ambient_player := _ambience_players[i]
		if ambient_player.stream != null and not ambient_player.playing and (ambient_player == _ambience or _ambience_gains[i] > 0.0):
			ambient_player.play()
	if not _music_wanted:
		return
	if not _music.playing:
		_start_available(_index, 1, _resume_position)
		_resume_position = 0.0
	elif _web_initial_start:
		# Godot can report a stream as playing while the browser is still blocking audio.
		# Restart the initial track once, inside the first user gesture.
		_music.stop()
		_music.play(0.0)
	_web_initial_start = false


func _unhandled_input(event: InputEvent) -> void:
	if not _initialized or _duplicate:
		return
	var activating := _is_activation(event)
	if activating:
		_handle_user_activation()
	if not activating:
		return
	if InputMap.has_action("music_next") and event.is_action_pressed("music_next"):
		next_track()
		get_viewport().set_input_as_handled()
	elif InputMap.has_action("music_prev") and event.is_action_pressed("music_prev"):
		prev_track()
		get_viewport().set_input_as_handled()


func _handle_user_activation() -> void:
	if _is_web:
		_unlock_web_audio()
	elif _music_wanted and not _music.playing and _music.stream != null:
		start_music()


# --- Ducking -----------------------------------------------------------------

func duck_music(target_db_offset: float = -6.0, hold_sec: float = 0.6, release_sec: float = 0.5) -> void:
	if not _initialized:
		return
	var target := clampf(target_db_offset, -40.0, 0.0)
	if _duck_tween != null and _duck_tween.is_valid() and _duck_tween.is_running():
		# Overlapping cues should not make an already ducked track jump back up.
		target = minf(target, minf(_duck_db, _duck_target))
		_duck_tween.kill()
	_duck_target = target
	_duck_tween = create_tween()
	_duck_tween.set_pause_mode(Tween.TWEEN_PAUSE_PROCESS)
	_duck_tween.tween_method(_set_duck, _duck_db, target, 0.08)
	_duck_tween.tween_interval(maxf(hold_sec, 0.0))
	_duck_tween.tween_callback(func() -> void: _duck_target = 0.0)
	_duck_tween.tween_method(_set_duck, target, 0.0, maxf(release_sec, 0.01)).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)


func _set_duck(value: float) -> void:
	_duck_db = value
	_apply_music_volume()


func set_paused_duck(paused: bool) -> void:
	_manual_pause = paused
	_refresh_pause()


func _refresh_pause() -> void:
	if not _initialized:
		return
	var paused := _manual_pause or _tree_paused
	if paused == _pause_active:
		return
	_pause_active = paused
	if _pause_tween != null and _pause_tween.is_valid():
		_pause_tween.kill()
	_pause_tween = create_tween()
	_pause_tween.set_pause_mode(Tween.TWEEN_PAUSE_PROCESS)
	_pause_tween.tween_method(_set_pause_duck, _pause_db, -10.0 if paused else 0.0, 0.18 if paused else 0.4)


func _set_pause_duck(value: float) -> void:
	_pause_db = value
	_apply_music_volume()


# --- Sound effects -----------------------------------------------------------

func play_sfx(id: String, volume_offset_db: float = 0.0, pitch_scale: float = 1.0) -> bool:
	if not _initialized or id == "bail":
		return false
	if LOOP_IDS.has(id) or id == "pole_spiral_loop":
		_warn_once("loop:" + id, id + " is a loop; use update_grind(), update_wallride(), or update_pole_spiral().")
		return false
	if not SFX.has(id) and not _find_bank_cue(id).is_empty():
		return play_bank_cue(id, volume_offset_db, pitch_scale)
	var now := Time.get_ticks_msec()
	if _last_played.has(id) and now - int(_last_played[id]) < int(COOLDOWNS_MS.get(id, 60)):
		return false
	var stream := _get_sfx(id)
	if stream == null:
		return false
	return _play_stream(id, stream, volume_offset_db, pitch_scale, true)


func _play_stream(id: String, stream: AudioStream, volume_offset_db: float, pitch_scale: float, randomize_pitch: bool) -> bool:
	var chosen := -1
	for n in _pool.size():
		var i := (_pool_cursor + n) % _pool.size()
		if not _pool[i].playing:
			chosen = i
			break
	if chosen < 0:
		# All voices busy: replace the oldest playing voice.
		chosen = 0
		var oldest := int(_pool[0].get_meta("started_usec", 0))
		for i in range(1, _pool.size()):
			var started := int(_pool[i].get_meta("started_usec", 0))
			if started < oldest:
				oldest = started
				chosen = i
		_pool[chosen].stop()
	var p := _pool[chosen]
	_pool_cursor = (chosen + 1) % _pool.size()
	p.stream = stream
	p.set_meta("offset_db", volume_offset_db)
	p.set_meta("started_usec", Time.get_ticks_usec())
	p.set_meta("cue", id)
	p.volume_db = _sfx_level(volume_offset_db)
	p.pitch_scale = clampf((randf_range(0.96, 1.05) if randomize_pitch else 1.0) * pitch_scale, 0.25, 4.0)
	p.play()
	_last_played[id] = Time.get_ticks_msec()
	return true


func play_jump() -> void:
	play_sfx("jump")


func play_trick_pop(combo_count: int = 1) -> void:
	var lift := float(clampi(combo_count - 1, 0, 8)) * 0.005
	play_sfx("trick_pop", 0.0, 1.0 + lift)


func play_trick_complete() -> void:
	play_sfx("trick_complete", -1.0)


func play_boost() -> void:
	play_sfx("boost", -1.0)


func play_graffiti_spray() -> void:
	if play_sfx("graffiti_spray", -1.0):
		duck_music(-5.0, 1.5, 0.5)


## Legacy compatibility entry point. Zero bails: this never plays audio.
func play_bail() -> void:
	pass


func play_combo_up(combo_count: int = 1) -> void:
	var lift := float(clampi(combo_count - 1, 0, 8)) * 0.006
	play_sfx("combo_up", -3.0, 1.0 + lift)


func play_police_alert() -> void:
	if play_sfx("police_alert", -1.0):
		duck_music(-8.0, 1.4, 0.7)


## speed is in meters per second, matching skater_controller.gd.
func update_grind(active: bool, speed: float, surface: String = "metal") -> void:
	if not _initialized:
		return
	var concrete := surface.to_lower() in ["concrete", "ledge", "curb", "asphalt", "stone"]
	_set_loop("grind_metal_loop", active and not concrete, speed)
	_set_loop("grind_concrete_loop", active and concrete, speed)


func update_wallride(active: bool, speed: float) -> void:
	if _initialized:
		_set_loop("wallride_loop", active, speed)


func stop_loops() -> void:
	update_grind(false, 0.0)
	update_wallride(false, 0.0)
	update_pole_spiral(false, 0.0)


func _set_loop(id: String, active: bool, speed: float) -> void:
	var state: Dictionary = _loops[id]
	state["active"] = active
	if active:
		state["speed"] = clampf(absf(speed) / MAX_SPEED, 0.0, 1.0)


func _update_loops(delta: float) -> void:
	for id in _loops:
		var state: Dictionary = _loops[id]
		var p: AudioStreamPlayer = state["player"]
		var active: bool = state["active"]
		var envelope := float(state["envelope"])
		var level := float(state["level"])
		var target_speed := float(state["speed"])
		if active and not p.playing:
			var stream := _get_sfx(str(id))
			if stream == null:
				continue
			p.stream = stream
			envelope = 0.0
			level = target_speed
			p.volume_db = SILENCE_DB
			p.play()
		envelope = move_toward(envelope, 1.0 if active else 0.0, delta / (0.10 if active else 0.16))
		level = lerpf(level, target_speed, 1.0 - exp(-12.0 * delta))
		state["envelope"] = envelope
		state["level"] = level
		if not active and envelope <= 0.0:
			if p.playing:
				p.stop()
			p.volume_db = SILENCE_DB
			continue
		var base_db := lerpf(LOOP_MIN_DB, LOOP_MAX_DB, level) + (_sfx_db - DEFAULT_SFX_DB)
		if _sfx_db <= SILENCE_DB or envelope <= 0.0001:
			p.volume_db = SILENCE_DB
		else:
			p.volume_db = clampf(base_db + linear_to_db(envelope), SILENCE_DB, 0.0)
		p.pitch_scale = lerpf(0.88, 1.12, level)
		if str(id) == "pole_spiral_loop":
			var pole := _find_bank_cue("pole_spiral_loop")
			var dedicated := _cache.has("bank:pole_spiral_loop")
			var pole_pitch := float(pole.get("dedicated_pitch", 1.0)) if dedicated else float(pole.get("pitch", 1.0))
			p.pitch_scale *= pole_pitch
			if p.volume_db > SILENCE_DB:
				p.volume_db = clampf(p.volume_db + float(pole.get("volume_db", 0.0)), SILENCE_DB, 0.0)


func _process(delta: float) -> void:
	if not _initialized:
		return
	if _is_web and not _web_unlocked:
		var gesture: Variant = JavaScriptBridge.eval("window.__cyberskateAudioGesture === true", true)
		if gesture is bool and gesture:
			_unlock_web_audio()
	var tree_paused := get_tree().paused
	if tree_paused != _tree_paused:
		_tree_paused = tree_paused
		_refresh_pause()
		for id in _loops:
			(_loops[id]["player"] as AudioStreamPlayer).stream_paused = tree_paused
		for p in _pool:
			p.stream_paused = tree_paused
		for ambient_player in _ambience_players:
			ambient_player.stream_paused = tree_paused
	if not tree_paused:
		_update_loops(delta)
		_update_ambience(delta)


# --- Optional read-only adapter for skater_controller.gd ----------------------

## Observes the existing skater without changing its land/roll playback.
## Use either this adapter or direct SFX calls from the controller.
func bind_skater(skater: CharacterBody3D) -> void:
	if not _initialized or skater == null or skater == _skater:
		return
	unbind_skater()
	_skater = skater
	_prev_state = str(skater.get("state"))
	_prev_boost = bool(skater.get("is_boosting"))
	_prev_pad = false
	if skater.has_signal("trick_performed"):
		skater.connect("trick_performed", _on_skater_trick)
	if skater.has_signal("combo_banked"):
		skater.connect("combo_banked", _on_skater_combo_banked)
	if skater.has_signal("jumped"):
		skater.connect("jumped", _on_skater_jumped)


func unbind_skater() -> void:
	if is_instance_valid(_skater):
		if _skater.is_connected("trick_performed", _on_skater_trick):
			_skater.disconnect("trick_performed", _on_skater_trick)
		if _skater.is_connected("combo_banked", _on_skater_combo_banked):
			_skater.disconnect("combo_banked", _on_skater_combo_banked)
		if _skater.has_signal("jumped") and _skater.is_connected("jumped", _on_skater_jumped):
			_skater.disconnect("jumped", _on_skater_jumped)
	_skater = null
	stop_loops()


func _on_skater_jumped(_from_state: String, _is_wall_kick: bool) -> void:
	play_jump()


func _on_skater_trick(trick_name: String, _points: int, combo_count: int, _score: int) -> void:
	if trick_name == "BOOST DASH":
		play_boost()
	else:
		play_trick_pop(combo_count)
	if combo_count > 1:
		play_combo_up(combo_count)


func _on_skater_combo_banked(banked_points: int, _total: int) -> void:
	if banked_points > 0:
		play_trick_complete()


func _physics_process(_delta: float) -> void:
	if not _initialized or get_tree().paused:
		return
	if _skater == null:
		return
	if not is_instance_valid(_skater):
		_skater = null
		stop_loops()
		return
	var state := str(_skater.get("state"))
	var speed := float(_skater.get("horiz_speed"))
	if not _skater.has_signal("jumped") and state == "AIR" and _prev_state != "AIR" and _skater.velocity.y > 2.0:
		play_jump()
	var boosting := bool(_skater.get("is_boosting"))
	if boosting and not _prev_boost:
		play_boost()
	var surface := "metal"
	var on_pad := false
	var arena_value: Variant = _skater.get("arena")
	if arena_value is Node3D and is_instance_valid(arena_value):
		var arena := arena_value as Node3D
		if state == "GRIND":
			var rails_value: Variant = arena.get("rails")
			var rail_index := int(_skater.get("grind_rail_idx"))
			if rails_value is Array and rail_index >= 0 and rail_index < (rails_value as Array).size():
				var rail: Dictionary = (rails_value as Array)[rail_index]
				surface = str(rail.get("surface", "metal"))
		elif state == "SKATE":
			var pads_value: Variant = arena.get("boost_pads")
			if pads_value is Array:
				for pad in pads_value:
					var pos: Vector3 = pad["position"]
					var here := _skater.global_position
					if absf(here.y - pos.y) < 1.5 and Vector2(here.x - pos.x, here.z - pos.z).length() < float(pad["radius"]):
						on_pad = true
						break
	if on_pad and not _prev_pad:
		play_boost()
	var grind_speed := float(_skater.get("grind_speed")) if state == "GRIND" else speed
	update_grind(state == "GRIND", grind_speed, surface)
	update_pole_spiral(state == "POLE", speed)
	update_wallride(state == "WALLRIDE", float(_skater.get("wall_speed")) if state == "WALLRIDE" else speed)
	_prev_state = state
	_prev_boost = boosting
	_prev_pad = on_pad

# --- Stages and atmospheres ---------------------------------------------------

func set_stage(stage_id: String) -> void:
	if not STAGE_PROFILES.has(stage_id):
		_warn_once("stage:" + stage_id, "unknown stage: " + stage_id)
		return
	var changed := _stage != stage_id
	_stage = stage_id
	var atmosphere := str(STAGE_PROFILES[stage_id]["atmosphere"])
	var atmosphere_differs := atmosphere != _atmosphere
	_atmosphere = atmosphere
	_apply_environment_audio()
	if changed:
		stage_changed.emit(_stage)
	if atmosphere_differs:
		atmosphere_changed.emit(_atmosphere)


func set_atmosphere(atmosphere: String) -> void:
	if not ATMOSPHERE_PROFILES.has(atmosphere):
		_warn_once("atmosphere:" + atmosphere, "unknown atmosphere: " + atmosphere)
		return
	if atmosphere == _atmosphere and _environment_active:
		return
	var changed := atmosphere != _atmosphere
	_atmosphere = atmosphere
	_apply_environment_audio()
	if changed:
		atmosphere_changed.emit(_atmosphere)


func get_current_stage() -> String:
	return _stage


func get_current_atmosphere() -> String:
	return _atmosphere


func _resolve_playlist() -> Array:
	var stage: Dictionary = STAGE_PROFILES[_stage]
	var atmosphere: Dictionary = ATMOSPHERE_PROFILES[_atmosphere]
	# An explicit atmosphere override can supply its own playlist in a later release.
	if _atmosphere != str(stage["atmosphere"]):
		var override_tracks: Array = atmosphere.get("playlist", [])
		if _playlist_available(override_tracks):
			return override_tracks
	var stage_tracks: Array = stage.get("playlist", [])
	if _playlist_available(stage_tracks):
		return stage_tracks
	var atmosphere_tracks: Array = atmosphere.get("playlist", [])
	if _playlist_available(atmosphere_tracks):
		return atmosphere_tracks
	return TRACKS


func _audio_available(path: String) -> bool:
	return not path.is_empty() and (ResourceLoader.exists(path) or FileAccess.file_exists(path))


func _playlist_available(tracks: Array) -> bool:
	for track in tracks:
		if track is Dictionary and _audio_available(str(track.get("path", ""))):
			return true
	return false


func _apply_environment_audio() -> void:
	_environment_active = true
	var next_playlist := _resolve_playlist()
	if next_playlist != _playlist:
		_playlist = next_playlist
		_index = 0
		_resume_position = 0.0
		if _initialized:
			if _music_wanted:
				_start_available(0, 1, 0.0)
			else:
				_music.stream = null
	_apply_music_volume()
	_apply_ambience()


func _apply_ambience() -> void:
	if not _initialized or _ambience == null:
		return
	var atmosphere: Dictionary = ATMOSPHERE_PROFILES[_atmosphere]
	var path := str(STAGE_PROFILES[_stage].get("ambience", ""))
	if path.is_empty() or _atmosphere != str(STAGE_PROFILES[_stage]["atmosphere"]):
		path = str(atmosphere.get("ambience", ""))
	_ambience_db = float(atmosphere.get("ambience_db", -20.0))
	var current := _ambience_players.find(_ambience)
	if path == _ambience_path and (_ambience.playing or path.is_empty()):
		_ambience_levels[current] = _ambience_db
		_apply_ambience_volumes()
		return

	var stream: AudioStream = null
	if not path.is_empty() and _audio_available(path):
		stream = _load_audio(path)
	var next := 1 - current
	if stream != null:
		_configure_loop(stream, true)
		var incoming := _ambience_players[next]
		incoming.stop()
		incoming.stream = stream
		incoming.stream_paused = get_tree().paused
		_ambience_gains[next] = 0.0
		_ambience_levels[next] = _ambience_db
		incoming.volume_db = SILENCE_DB
		incoming.play()
		_ambience = incoming
		_ambience_path = path
	else:
		_ambience_path = ""
	for i in _ambience_players.size():
		_ambience_from[i] = _ambience_gains[i]
	_ambience_fade = 0.0
	_apply_ambience_volumes()


func _update_ambience(delta: float) -> void:
	if _ambience_fade >= 1.0:
		return
	_ambience_fade = minf(1.0, _ambience_fade + delta / AMBIENCE_CROSSFADE_SEC)
	var angle := _ambience_fade * PI * 0.5
	for i in _ambience_players.size():
		var p := _ambience_players[i]
		if p == _ambience and not _ambience_path.is_empty():
			# Equal-power curve; preserve any remaining energy when reversing a fade.
			var remaining := _ambience_from[i]
			_ambience_gains[i] = sqrt(remaining * remaining * cos(angle) * cos(angle) + sin(angle) * sin(angle))
		else:
			_ambience_gains[i] = _ambience_from[i] * cos(angle)
		if _ambience_fade >= 1.0 and (p != _ambience or _ambience_path.is_empty()):
			_ambience_gains[i] = 0.0
			p.stop()
			p.stream = null
	_apply_ambience_volumes()


func _apply_ambience_volumes() -> void:
	for i in _ambience_players.size():
		var p := _ambience_players[i]
		var gain := _ambience_gains[i]
		if _sfx_db <= SILENCE_DB or gain <= 0.0001 or p.stream == null:
			p.volume_db = SILENCE_DB
		else:
			p.volume_db = clampf(_ambience_levels[i] + _sfx_db - DEFAULT_SFX_DB + linear_to_db(gain), SILENCE_DB, 0.0)


func _ambience_level() -> float:
	if _sfx_db <= SILENCE_DB:
		return SILENCE_DB
	return clampf(_ambience_db + _sfx_db - DEFAULT_SFX_DB, SILENCE_DB, 0.0)


# --- Modular SFX bank hooks ---------------------------------------------------

func _find_bank_cue(cue: String) -> Dictionary:
	for bank in SFX_BANKS:
		var entries: Dictionary = SFX_BANKS[bank]
		if entries.has(cue):
			var result: Dictionary = (entries[cue] as Dictionary).duplicate()
			if _bank_overrides.has(cue):
				result.merge(_bank_overrides[cue], true)
			return result
	return {}


## Replace or tune an existing bank cue at runtime, for example with {"path": "res://..."}.
func configure_bank_cue(bank: String, cue: String, settings: Dictionary) -> bool:
	if not SFX_BANKS.has(bank) or not (SFX_BANKS[bank] as Dictionary).has(cue):
		_warn_once("bank:" + bank + ":" + cue, "unknown SFX bank cue: " + bank + "/" + cue)
		return false
	if not _bank_overrides.has(cue):
		_bank_overrides[cue] = {}
	(_bank_overrides[cue] as Dictionary).merge(settings, true)
	_cache.erase("bank:" + cue)
	if cue == "pole_spiral_loop" and _loops.has(cue):
		var player: AudioStreamPlayer = _loops[cue]["player"]
		player.stop()
	return true


func _load_dedicated(entry: Dictionary, cue: String, looping: bool = false) -> AudioStream:
	var key := "bank:" + cue
	if _cache.has(key):
		return _cache[key] as AudioStream
	var path := str(entry.get("path", ""))
	if not _audio_available(path):
		return null
	var stream := _load_audio(path)
	if stream != null:
		_configure_loop(stream, looping)
		_cache[key] = stream
	return stream


func play_bank_cue(cue: String, volume_offset_db: float = 0.0, pitch_scale: float = 1.0) -> bool:
	if not _initialized:
		return false
	var entry := _find_bank_cue(cue)
	if entry.is_empty():
		_warn_once("cue:" + cue, "unknown SFX bank cue: " + cue)
		return false
	if cue == "pole_spiral_loop":
		_warn_once("loop:" + cue, "use update_pole_spiral() for this loop.")
		return false
	if str(entry.get("path", "")).get_file() == "bail.wav" or str(entry.get("fallback", "")) == "bail" or str(entry.get("layer", "")) == "bail":
		return false
	var key := "bank:" + cue
	var now := Time.get_ticks_msec()
	if _last_played.has(key) and now - int(_last_played[key]) < int(entry.get("cooldown_ms", 60)):
		return false
	var stream := _load_dedicated(entry, cue)
	var pitch := float(entry.get("dedicated_pitch", 1.0))
	if stream == null:
		stream = _get_sfx(str(entry.get("fallback", "")))
		pitch = float(entry.get("pitch", 1.0))
	if stream == null:
		return false
	var variance := float(entry.get("pitch_variance", 0.0))
	if variance > 0.0:
		pitch *= randf_range(1.0 - variance, 1.0 + variance)
	var volume := float(entry.get("volume_db", 0.0)) + volume_offset_db
	if not _play_stream(key, stream, volume, pitch * pitch_scale, false):
		return false
	var layer := str(entry.get("layer", ""))
	if not layer.is_empty() and not _cache.has(key):
		var layer_stream := _get_sfx(layer)
		if layer_stream != null:
			_play_stream(key + ":layer", layer_stream, float(entry.get("layer_volume_db", -6.0)) + volume_offset_db, pitch * pitch_scale, false)
	var duck: Array = entry.get("duck", [])
	if duck.size() == 3:
		duck_music(float(duck[0]), float(duck[1]), float(duck[2]))
	return true


## Steps 1, 2, and 3 escalate; longer chains cycle through the three-hit pattern.
func play_trick_combo_hit(step: int) -> void:
	var hit := posmod(maxi(step, 1) - 1, 3) + 1
	play_bank_cue("trick_combo_%d" % hit)


func play_boost_dash() -> void:
	play_bank_cue("boost_dash")


func play_grind_boost() -> void:
	play_bank_cue("grind_boost")


func play_wall_chain(chain_count: int) -> void:
	var lift := float(clampi(chain_count - 1, 0, 6)) * 0.04
	play_bank_cue("wall_chain", minf(float(clampi(chain_count - 1, 0, 6)) * 0.15, 1.0), 1.0 + lift)


func update_pole_spiral(active: bool, speed: float) -> void:
	if _initialized:
		_set_loop("pole_spiral_loop", active, speed)


func play_spray_rattle() -> void:
	play_bank_cue("spray_can_rattle")


func play_challenge_sting() -> void:
	play_bank_cue("challenge_start")


func play_spray_pickup() -> void:
	play_bank_cue("spray_pickup")


func play_graffiti_complete() -> void:
	play_bank_cue("graffiti_complete")


## Supported events: offer, start, progress, success, fail, recruit (and aliases above).
func play_challenge_event(event_type: String) -> void:
	var event := event_type.to_lower().strip_edges()
	if not CHALLENGE_EVENTS.has(event):
		_warn_once("challenge:" + event, "unknown challenge event: " + event_type)
		return
	play_bank_cue(str(CHALLENGE_EVENTS[event]))


# --- UI, wardrobe, and creator helpers (§7C–§7E) -----------------------------

func play_ui_equip() -> void:
	play_bank_cue("ui_equip")


func play_ui_swatch() -> void:
	play_bank_cue("ui_swatch")


func play_ui_dialogue_blip() -> void:
	play_bank_cue("ui_dialogue_blip")


func play_crew_recruit_fanfare() -> void:
	play_bank_cue("crew_recruit_fanfare")


func play_graffiti_stamp() -> void:
	play_bank_cue("graffiti_stamp")


func play_stage_snap() -> void:
	play_bank_cue("stage_snap")


func play_stage_delete() -> void:
	play_bank_cue("stage_delete")
