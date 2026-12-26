extends CharacterBody3D

const AnimatorScript = preload("res://scripts/skater_animator.gd")

signal rider_changed(index: int, rider_data: Dictionary)
signal trick_performed(trick_name: String, points: int, combo_count: int, combo_score: int)
signal combo_banked(banked_points: int, total_score: int)

# Audio Director hooks
signal jumped(from_state: String, is_wall_kick: bool)
signal landed(impact_speed: float)
signal roll_speed_changed(speed_mps: float, grounded: bool, boosting: bool)
signal grind_started(rail_idx: int, speed_mps: float)
signal grind_ended()
signal wallride_started(side_sign: float, speed_mps: float)
signal wallride_ended()
signal boost_started()
signal boost_ended()
signal trick_popped(trick_name: String, points: int, combo_count: int, is_boost_trick: bool)
signal hockey_stop_changed(active: bool)

# Art & UI Director hook
signal hud_state_updated(snapshot: Dictionary)

# v2.0 §7A
signal power_pole_started(pole_id: String, speed_mps: float)
signal power_pole_launched(pole_id: String, is_apex: bool, launch_speed: float)
signal perfect_grind_boost(rail_idx: int, bonus_points: int)
signal trick_chain_step(step: int, multiplier: float, trick_name: String)

const RIDERS := [
	{
		"id": "chrom", "name": "CHROM", "path": "res://assets/models/characters/chrom.glb",
		"color": Color("#9B4DFF"), "spark": Color("#00E5FF"), "tagline": "Inline · Night Phantom",
		"stats": {"speed": 1.0, "acceleration": 1.0, "air": 1.0, "tricks": 1.0, "grind": 1.0, "boost": 1.0, "graffiti": 1.0},
		"fx": {"trail_color": Color("#9B4DFF"), "boost_color": Color("#00E5FF"), "trick_color": Color("#00E5FF"), "trail_style": "default", "intensity": 1.0}
	},
	{
		"id": "blaze", "name": "BLAZE", "path": "res://assets/models/characters/blaze.glb",
		"color": Color("#FFC21A"), "spark": Color("#FFE066"), "tagline": "Inline · Gold Spark",
		"stats": {"speed": 1.0, "acceleration": 1.0, "air": 1.0, "tricks": 1.0, "grind": 1.0, "boost": 1.0, "graffiti": 1.0},
		"fx": {"trail_color": Color("#FFC21A"), "boost_color": Color("#FFE066"), "trick_color": Color("#FFE066"), "trail_style": "default", "intensity": 1.0}
	},
	{
		"id": "talia", "name": "TALIA", "path": "res://assets/models/characters/talia.glb",
		"color": Color("#2E8BFF"), "spark": Color("#7FC4FF"), "tagline": "Inline · Azure Flow",
		"stats": {"speed": 1.0, "acceleration": 1.0, "air": 1.0, "tricks": 1.0, "grind": 1.0, "boost": 1.0, "graffiti": 1.0},
		"fx": {"trail_color": Color("#2E8BFF"), "boost_color": Color("#7FC4FF"), "trick_color": Color("#7FC4FF"), "trail_style": "default", "intensity": 1.0}
	},
	{
		"id": "volt", "name": "VOLT", "path": "res://assets/models/characters/volt.glb",
		"color": Color("#29B6FF"), "spark": Color("#8FDCFF"), "tagline": "Inline · Cyber Surge",
		"stats": {"speed": 1.0, "acceleration": 1.0, "air": 1.0, "tricks": 1.0, "grind": 1.0, "boost": 1.0, "graffiti": 1.0},
		"fx": {"trail_color": Color("#29B6FF"), "boost_color": Color("#8FDCFF"), "trick_color": Color("#8FDCFF"), "trail_style": "default", "intensity": 1.0}
	},
]

# BRC / JSRF Roller-Skating Physics Tuning (Roller Skates Only, Zero Bails)
const CRUISE_SPEED := 15.5
const BOOST_SPEED := 23.0
const ACCEL_BASE := 13.5
const PUSH_LAUNCH_ACCEL := 34.0
const PUSH_GLIDE_ACCEL := 17.0
const PUSH_STAGE_SPLIT := 0.5
const BOOST_ACCEL := 30.0
const BOOST_KICK := 4.5
const COAST_DECEL := 5.0
const BRAKE_DECEL := 58.0
const LATERAL_GRIP := 30.0
const TURN_LOW_SPEED := 11.0
const TURN_CRUISE := 6.0

# ~1.0s jump arc with a floaty apex (~1.82m peak)
const JUMP_VELOCITY := 8.6
const GRAVITY := 17.5
const GRAVITY_RISE := 21.0
const GRAVITY_APEX := 12.0
const GRAVITY_FALL := 23.0
const APEX_FLOAT_BAND := 3.0
const COYOTE_TIME := 0.15
const JUMP_BUFFER_TIME := 0.18
const AIR_CONTROL := 12.0

# Rail & Wallride tuning
const RAIL_SNAP_DIST := 2.35
const RAIL_MIN_SPEED := 15.5
const WALLRIDE_SNAP_DIST := 2.2
const WALLRIDE_MIN_SPEED := 14.5
const RAIL_REATTACH_TIME := 1.05
const WALL_REATTACH_TIME := 0.65
const RAIL_HOP_TIME := 0.42
const RAIL_HOP_GRAVITY := 22.0
const WALLRIDE_ANGLE := 86.0
const WALLRIDE_OFFSET := 0.20
const COMBO_LINK_WINDOW := 4.5
const BOOST_TRICK_MULTIPLIER := 1.5

# JSRF / BRC 3-Step Trick Chains (ZERO BAILS EVER)
const GROUND_TRICKS := [
	["UNITY SPIN", 250, 360.0, 0.0],
	["CROSSOVER HOP", 350, 360.0, 0.0],
	["CYBER 360", 500, 360.0, 0.0],
]
# Same air set for every rider, in the order of the JSRF air-trick reel.
# Yaw/pitch are how far the posed body turns. The limbs hold the grab.
const AIR_TRICKS := [
	["360", 200, 360.0, 0.0],
	["540", 300, 540.0, 0.0],
	["720", 400, 720.0, 0.0],
	["900", 550, 900.0, 0.0],
	["1080", 700, 1080.0, 0.0],
	["1260", 900, 1260.0, 0.0],
	["ABSTRACT 360", 350, 360.0, 0.0],
	["ABSTRACT 540", 500, 540.0, 0.0],
	["BUDNIK MUTE", 400, 0.0, 0.0],
	["BUDNIK MUTE 180", 500, 180.0, 0.0],
	["CROSS ROCKET 180", 500, 180.0, 0.0],
	["CROSS ROCKET 360", 650, 360.0, 0.0],
	["FLYING FISH 180", 450, 180.0, 0.0],
	["FLYING FISH 360", 600, 360.0, 0.0],
	["KARATE", 400, 0.0, 0.0],
	["KARATE 180", 500, 180.0, 0.0],
	["LK", 350, 0.0, 0.0],
	["LK 180", 450, 180.0, 0.0],
	["METHOD", 400, 0.0, 0.0],
	["METHOD 540", 700, 540.0, 0.0],
	["MUTE", 300, 0.0, 0.0],
	["MUTE 180", 400, 180.0, 0.0],
	["MUTE 360", 500, 360.0, 0.0],
	["MUTE 540", 650, 540.0, 0.0],
	["NEAR MUTE 180", 450, 180.0, 0.0],
	["ROCKET", 350, 0.0, 0.0],
	["ROCKET 180", 450, 180.0, 0.0],
	["SAFETY MUTE", 300, 0.0, 0.0],
	["SAFETY MUTE 180", 400, 180.0, 0.0],
	["SAFETY MUTE 360", 500, 360.0, 0.0],
	["SAFETY MUTE 540", 650, 540.0, 0.0],
	["SHIFTY", 300, 0.0, 0.0],
	["SHIFTY 180", 400, 180.0, 0.0],
	["STALEFISH", 350, 0.0, 0.0],
	["STALEFISH 180", 450, 180.0, 0.0],
	["STALE JUDO", 400, 0.0, 0.0],
	["STALE JUDO 180", 500, 180.0, 0.0],
	["STALE MUTE", 350, 0.0, 0.0],
	["STALE MUTE 180", 450, 180.0, 0.0],
	["CORKSCREW", 500, 360.0, 0.0],
	["MUTE CORKSCREW", 600, 360.0, 0.0],
	["SAFETY CORKSCREW", 600, 360.0, 0.0],
	["STALE CORKSCREW", 600, 360.0, 0.0],
	["BIO", 550, 0.0, 360.0],
	["JUDO BIO", 650, 0.0, 360.0],
	["LK BIO", 650, 0.0, 360.0],
	["MUTE BIO", 650, 0.0, 360.0],
	["SAFETY BIO", 650, 0.0, 360.0],
	["MUTE FLATSPIN 360", 600, 360.0, 0.0],
	["MUTE FLATSPIN 540", 750, 540.0, 0.0],
	["SAFETY FLATSPIN 360", 600, 360.0, 0.0],
	["SAFETY FLATSPIN 540", 750, 540.0, 0.0],
	["MISTY", 500, 360.0, 0.0],
	["BACKFLIP", 400, 0.0, 360.0],
	["BACKFLIP 180", 550, 180.0, 360.0],
	["LK BACKFLIP", 550, 0.0, 360.0],
	["LK BACKFLIP 180", 700, 180.0, 360.0],
	["METHOD BACKFLIP", 600, 0.0, 360.0],
	["METHOD BACKFLIP 180", 750, 180.0, 360.0],
	["FRONTFLIP", 400, 0.0, -360.0],
]
const RAIL_TRICKS := [
	["SOUL", 300, 0.0, 0.0],
	["MAKIO", 350, 0.0, 0.0],
	["FRONTSLIDE", 400, 0.0, 0.0],
	["UNITY GRIND", 600, 360.0, 0.0],
	["ACID SOUL", 450, 0.0, 0.0],
	["MISTRIAL", 450, 0.0, 0.0],
	["BACKSLIDE", 400, 0.0, 0.0],
	["ROYALE", 500, 0.0, 0.0],
]

var arena: Node3D
var camera: Camera3D
var visual_root: Node3D
var model_holder: Node3D
var drop_shadow: MeshInstance3D
var grind_sparks: CPUParticles3D
var swap_ring: MeshInstance3D
var skate_trails: Array[CPUParticles3D] = []
var roll_player: AudioStreamPlayer
var hit_player: AudioStreamPlayer
var was_airborne := false

var rider_nodes: Array[Node3D] = []
var rider_animators: Array[Node] = []
var skate_wheels: Array[MeshInstance3D] = []
var active_rider_idx := 0

# Movement state
var state := "SKATE" # SKATE, AIR, GRIND, WALLRIDE
var facing_yaw := 0.0 # 0 faces -Z
var cam_yaw := 0.0
var cam_pitch := -0.24
var cam_orbit_idle := 0.0
var mouse_dragging := false

var horiz_speed := 0.0
var steer_lean := 0.0
var is_boosting := false
var boost_energy := 100.0
var was_boosting := false

var coyote_timer := 0.0
var jump_buffer := 0.0
var was_on_floor := true
var land_timer := 0.0

# Grind state
var grind_rail_idx := -1
var grind_seg_idx := 0
var grind_seg_t := 0.0
var grind_dir := 1
var grind_speed := RAIL_MIN_SPEED
var grind_cooldown := 0.0
var grind_variant := 0

# Wallride state
var wall_idx := -1
var wall_dir := 1.0 # +1 along wall.right, -1 along -wall.right
var wall_u := 0.0
var wall_v := 0.0
var wall_speed := WALLRIDE_MIN_SPEED
var wall_cooldown := 0.0
var wall_side_sign := 1.0

# Trick & Combo state (ZERO BAILS!)
var total_score := 0
var combo_score := 0
var combo_count := 0
var combo_timer := 0.0
var trick_cooldown := 0.0
var air_tricks_this_jump := 0
var ground_step := 0
var air_step := 0
var rail_step := 0

var active_trick_name := ""
var trick_anim_timer := 0.0
var trick_anim_dur := 0.34
var trick_spin_yaw := 0.0
var trick_flip_pitch := 0.0
var trick_hold_y := 0.0
var trick_hold_x := 0.0
var trick_hold_z := 0.0
var trick_recover := 0.0
var swap_ring_t := 0.0
var is_braking := false
var backwards := false
var shuffling := false
var quick_left := 0.0
var jump_holding := false
var jump_hold := 0.0
var on_flat_ground := true
var air_time := 0.0
var ground_sensor: Area3D

# Kinetic flow and integration state
var rail_ignore_timers: Dictionary = {}
var wall_ignore_timers: Dictionary = {}
var rail_hop_dir := 0.0
var is_crouching := false
var _hop_active := false
var _hop_target := -1
var _hop_time := 0.0
var _hop_duration := 0.0
var _hop_forward_speed := 0.0
var _wall_kick_timer := 0.0
var wall_ride_time := 0.0
var wall_step := 0
var _flight_active := false
var _flight_velocity := Vector3.ZERO
var _just_jumped := false
var _hockey_active := false
var _hockey_wait_release := false
var _hockey_input_dir := Vector3.ZERO
var _boost_kick_cooldown := 0.0
var _push_time := 0.0
var _riders_posed := false
var _reported_braking := false
var _reported_boosting := false
var _smoothed_roll_speed := 0.0
var _last_roll_state := ""
var boost_vfx: CPUParticles3D
var boost_burst: CPUParticles3D
var _cam_velocity := Vector3.ZERO
var _cam_prev_rider := Vector3.ZERO
var _cam_initialized := false
var _cam_roll := 0.0
var _cam_roll_velocity := 0.0
var _cam_dist := 5.3
var _cam_fov_kick := 0.0

const POWER_POLE_TRICKS := [
	["VOLT SPIN", 450, 360.0, 0.0],
	["NEON HELIX", 550, 360.0, 0.0],
	["THUNDER LOOP", 700, 720.0, 0.0],
]

const WALL_TRICKS := [
	["WALL FLIP", 550, 360.0, 0.0],
	["MUTE", 400, 0.0, 0.0],
	["METHOD", 500, 0.0, 0.0],
	["KARATE", 450, 0.0, 0.0],
]

# Optional runtime customization and future movement extensions.
# Existing state strings remain unchanged for the animator.
var rider_customization: Dictionary = {}
var _extension_state_handlers: Dictionary = {}
const TRICK_SETS := {
	"SKATE": GROUND_TRICKS,
	"AIR": AIR_TRICKS,
	"GRIND": RAIL_TRICKS,
	"WALLRIDE": WALL_TRICKS,
	"POLE": [],
	"POWER_POLE": POWER_POLE_TRICKS,
}
var _extension_trick_sets: Dictionary = {}

# v2.0 §7A: power-pole spirals, rhythmic trick chains and grind timing.
const POWER_POLE_COOLDOWN := 1.25
const POWER_POLE_SNAP_MARGIN := 1.35
const POWER_POLE_BLEND_TIME := 0.16
const TRICK_CHAIN_WINDOW := 0.44
const TRICK_CHAIN_COOLDOWN := 0.16
const TRICK_CHAIN_MULTIPLIERS := [1.0, 1.35, 1.85]
const GRIND_BOOST_WINDOW := 0.24
const GRIND_RHYTHM_INTERVAL := 1.0

var power_pole_id := ""
var power_pole_cooldowns: Dictionary = {}
var _power_poles_cache: Array = []
var _power_cache_arena: Node3D
var _power_cache_count := -1
var _power_base := Vector3.ZERO
var _power_top := 0.0
var _power_radius := 0.65
var _power_angle := 0.0
var _power_dir := 1.0
var _power_height := 0.0
var _power_start_radius := 0.0
var _power_time := 0.0
var _power_climb := 3.2
var _power_speed := 15.5
var _power_step := 0
var _power_trail: Node3D
var _power_trail_segments: Array[MeshInstance3D] = []
var _power_trail_points: Array[Vector3] = []

var trick_step := 0
var trick_chain_timer := 0.0
var trick_chain_multiplier := 1.0
var last_chain_points := 0
var _chain_trick_active := false
var _visual_chain_step := 0
var _finisher_pop_timer := 0.0
var _pole_launch_anim_timer := 0.0

var grind_boost_timer := 0.0
var _grind_rhythm_timer := 0.0
var _perfect_this_frame := false
var _perfect_feedback_timer := 0.0

var crew_ai_manager: Node3D
var _suppress_challenge_grind := false
var _suppress_challenge_y := false

func _rider_stat(stat: String) -> float:
	var r: Dictionary = RIDERS[active_rider_idx]
	var stats: Dictionary = r.get("stats", {})
	return maxf(0.0, float(stats.get(stat, 1.0)))

func get_rider_profile(idx: int = -1) -> Dictionary:
	var index := active_rider_idx if idx < 0 else posmod(idx, RIDERS.size())
	var profile: Dictionary = (RIDERS[index] as Dictionary).duplicate(true)
	var custom: Dictionary = rider_customization.get(profile["id"], {})
	for group in ["stats", "fx"]:
		var values: Dictionary = profile.get(group, {}).duplicate(true)
		values.merge(custom.get(group, {}), true)
		profile[group] = values
	return profile

func set_rider_customization(idx: int, customization: Dictionary) -> void:
	var index := posmod(idx, RIDERS.size())
	var id: String = RIDERS[index]["id"]
	rider_customization[id] = customization.duplicate(true)
	if index == active_rider_idx:
		_apply_rider_fx()

func _apply_rider_fx() -> void:
	var profile := get_rider_profile()
	var fx: Dictionary = profile.get("fx", {})
	var col: Color = fx.get("trail_color", profile["color"])
	var spark: Color = fx.get("boost_color", profile["spark"])
	var intensity := clampf(float(fx.get("intensity", 1.0)), 0.0, 1.0)
	for tr in skate_trails:
		if tr.mesh == null:
			continue
		# Art & UI may replace the original material with its trail shader.
		var material: Material = tr.material_override
		if material == null and tr.mesh is PrimitiveMesh:
			material = (tr.mesh as PrimitiveMesh).material
		if material is StandardMaterial3D:
			(material as StandardMaterial3D).albedo_color = Color(col.r, col.g, col.b, 0.85 * intensity)
		elif material is ShaderMaterial:
			(material as ShaderMaterial).set_shader_parameter("trail_color", col)
			(material as ShaderMaterial).set_shader_parameter("trail_accent", spark)
	if boost_vfx != null:
		boost_vfx.color_ramp = _fade_ramp(Color(col.r, col.g, col.b, intensity).lightened(0.25), spark)
	if boost_burst != null:
		var trick_col: Color = fx.get("trick_color", spark)
		boost_burst.color_ramp = _fade_ramp(Color(col.r, col.g, col.b, intensity).lightened(0.25), trick_col)

func register_movement_state(state_name: String, handler: Callable) -> bool:
	# Future states (power-pole spirals, vert transfers, manual links) can opt in
	# without changing the built-in state names or the animator's call signature.
	if state_name.is_empty() or state_name in ["SKATE", "AIR", "GRIND", "WALLRIDE", "POLE"] or not handler.is_valid():
		return false
	_extension_state_handlers[state_name] = handler
	return true

func get_trick_set(state_name: String) -> Array:
	var tricks: Array = _extension_trick_sets.get(state_name, TRICK_SETS.get(state_name, []))
	return tricks.duplicate(true)

func set_trick_set(state_name: String, tricks: Array) -> void:
	_extension_trick_sets[state_name] = tricks.duplicate(true)

func set_arena(a: Node3D) -> void:
	arena = a
	_power_cache_arena = null
	if is_inside_tree():
		call_deferred("_mount_crew_manager")

func _ready() -> void:
	collision_layer = 2
	collision_mask = 1
	floor_max_angle = deg_to_rad(50.0)
	floor_snap_length = 0.35

	# Capsule collider for CharacterBody3D
	var cs := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.36
	cap.height = 1.72
	cs.shape = cap
	cs.position = Vector3(0.0, 0.86, 0.0)
	add_child(cs)

	visual_root = Node3D.new()
	visual_root.name = "VisualRoot"
	add_child(visual_root)

	model_holder = Node3D.new()
	model_holder.name = "ModelHolder"
	visual_root.add_child(model_holder)

	_setup_drop_shadow()
	_setup_vfx()
	_setup_audio()
	_setup_camera()
	_preload_all_riders()
	for anim in rider_animators:
		_prime_rider_pose(anim, null)
	_riders_posed = true
	select_rider(0, false)

func _setup_audio() -> void:
	roll_player = AudioStreamPlayer.new()
	roll_player.name = "Roll"
	var roll := load("res://assets/audio/roll.wav") as AudioStreamWAV
	if roll != null:
		roll = roll.duplicate()
		roll.loop_mode = AudioStreamWAV.LOOP_FORWARD
	roll_player.stream = roll
	roll_player.volume_db = -40.0
	roll_player.autoplay = true
	add_child(roll_player)
	hit_player = AudioStreamPlayer.new()
	hit_player.name = "Hit"
	hit_player.stream = load("res://assets/audio/land.wav")
	hit_player.volume_db = -6.0
	add_child(hit_player)

func _update_audio() -> void:
	if roll_player == null or roll_player.stream == null:
		return
	var moving := state == "SKATE" or state == "GRIND" or state == "WALLRIDE"
	if moving and horiz_speed > 1.2:
		var t := clampf(horiz_speed / BOOST_SPEED, 0.0, 1.0)
		roll_player.volume_db = lerpf(-24.0, -9.0, t)
		if state == "GRIND":
			roll_player.volume_db += 5.0
		roll_player.pitch_scale = clampf(0.8 + horiz_speed / 18.0, 0.75, 1.85)
	else:
		roll_player.volume_db = -40.0
		roll_player.pitch_scale = 0.8
	if state == "AIR":
		was_airborne = true
	elif was_airborne:
		was_airborne = false
		if hit_player.stream != null:
			hit_player.pitch_scale = randf_range(0.92, 1.08)
			hit_player.play()

func _setup_drop_shadow() -> void:
	drop_shadow = MeshInstance3D.new()
	drop_shadow.name = "DropShadow"
	var cyl := CylinderMesh.new()
	cyl.top_radius = 0.56
	cyl.bottom_radius = 0.56
	cyl.height = 0.02
	cyl.radial_segments = 20
	drop_shadow.mesh = cyl
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.albedo_color = Color(0.02, 0.02, 0.06, 0.72)
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	drop_shadow.material_override = mat
	drop_shadow.top_level = true
	add_child(drop_shadow)

func _setup_vfx() -> void:
	# Bright yellow/white grind sparks (CPUParticles3D works 100% cleanly on WebGL2)
	grind_sparks = CPUParticles3D.new()
	grind_sparks.name = "GrindSparks"
	grind_sparks.emitting = false
	grind_sparks.amount = 36
	grind_sparks.lifetime = 0.34
	grind_sparks.explosiveness = 0.0
	grind_sparks.direction = Vector3(0.0, 0.5, 1.0)
	grind_sparks.spread = 38.0
	grind_sparks.initial_velocity_min = 4.0
	grind_sparks.initial_velocity_max = 8.5
	grind_sparks.gravity = Vector3(0.0, -14.0, 0.0)
	var spark_mesh := BoxMesh.new()
	spark_mesh.size = Vector3(0.06, 0.06, 0.16)
	var spark_mat := StandardMaterial3D.new()
	spark_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	spark_mat.albedo_color = Color(1.0, 0.94, 0.45)
	spark_mesh.material = spark_mat
	grind_sparks.mesh = spark_mesh
	grind_sparks.position = Vector3(0.0, 0.08, 0.0)
	visual_root.add_child(grind_sparks)

	# Color-matched neon skate trails behind left & right skates
	for x_off in [-0.18, 0.18]:
		var tr := CPUParticles3D.new()
		tr.emitting = true
		tr.amount = 28
		tr.lifetime = 0.28
		tr.local_coords = false
		tr.direction = Vector3(0.0, 0.05, 1.0)
		tr.spread = 8.0
		tr.initial_velocity_min = 0.2
		tr.initial_velocity_max = 0.8
		tr.gravity = Vector3.ZERO
		var tm := BoxMesh.new()
		tm.size = Vector3(0.08, 0.05, 0.24)
		var tmat := StandardMaterial3D.new()
		tmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		tmat.albedo_color = Color("#9B4DFF")
		tmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		tm.material = tmat
		tr.mesh = tm
		tr.position = Vector3(x_off, 0.08, 0.18)
		visual_root.add_child(tr)
		skate_trails.append(tr)

	# Neon burst ring on rider swap
	swap_ring = MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = 0.65
	torus.outer_radius = 0.95
	torus.rings = 16
	torus.ring_segments = 8
	swap_ring.mesh = torus
	var rmat := StandardMaterial3D.new()
	rmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	rmat.albedo_color = Color("#9B4DFF")
	rmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	swap_ring.material_override = rmat
	swap_ring.position = Vector3(0.0, 0.9, 0.0)
	swap_ring.visible = false
	visual_root.add_child(swap_ring)

	# World-space sparks fall behind the skates and fade as they cool.
	grind_sparks.local_coords = false
	grind_sparks.amount = 56
	grind_sparks.lifetime = 0.38
	grind_sparks.spread = 30.0
	grind_sparks.scale_amount_min = 0.45
	grind_sparks.scale_amount_max = 1.15
	grind_sparks.color_ramp = _fade_ramp(Color(1.0, 1.0, 0.85), Color(1.0, 0.48, 0.08))
	var spark_material := (grind_sparks.mesh as BoxMesh).material as StandardMaterial3D
	spark_material.vertex_color_use_as_albedo = true
	spark_material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA

	boost_vfx = _make_boost_particles("BoostTrail", 32, 0.30, false)
	boost_burst = _make_boost_particles("BoostBurst", 24, 0.32, true)
	_setup_flat_sensor()

func _fade_ramp(start_color: Color, end_color: Color) -> Gradient:
	var ramp := Gradient.new()
	ramp.set_color(0, start_color)
	ramp.set_color(1, Color(end_color.r, end_color.g, end_color.b, 0.0))
	return ramp

func _make_boost_particles(p_name: String, count: int, life: float, burst: bool) -> CPUParticles3D:
	var particles := CPUParticles3D.new()
	particles.name = p_name
	particles.emitting = false
	particles.amount = count
	particles.lifetime = life
	particles.local_coords = false
	particles.one_shot = burst
	particles.explosiveness = 1.0 if burst else 0.0
	particles.direction = Vector3(0.0, 0.12, 1.0)
	particles.spread = 55.0 if burst else 12.0
	particles.initial_velocity_min = 3.0 if burst else 1.5
	particles.initial_velocity_max = 6.5 if burst else 3.5
	particles.gravity = Vector3.ZERO
	particles.scale_amount_min = 0.6
	particles.scale_amount_max = 1.2
	particles.emission_shape = CPUParticles3D.EMISSION_SHAPE_SPHERE
	particles.emission_sphere_radius = 0.25
	var mesh := BoxMesh.new()
	mesh.size = Vector3(0.07, 0.07, 0.42)
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.vertex_color_use_as_albedo = true
	mat.albedo_color = Color.WHITE
	mesh.material = mat
	particles.mesh = mesh
	particles.position = Vector3(0.0, 0.35, 0.25)
	particles.color_ramp = _fade_ramp(Color("#9B4DFF"), Color("#00E5FF"))
	visual_root.add_child(particles)
	return particles

func _setup_flat_sensor() -> void:
	ground_sensor = Area3D.new()
	ground_sensor.name = "FlatGroundSensor"
	ground_sensor.monitoring = true
	ground_sensor.monitorable = false
	ground_sensor.collision_layer = 0
	ground_sensor.collision_mask = 8
	var cs := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(0.7, 0.45, 0.7)
	cs.shape = box
	cs.position = Vector3(0.0, 0.28, 0.0)
	ground_sensor.add_child(cs)
	add_child(ground_sensor)

func _read_flat_ground() -> void:
	on_flat_ground = false
	if ground_sensor == null:
		return
	for area in ground_sensor.get_overlapping_areas():
		if area.name == "FlatGroundTrigger" or area.is_in_group("flat_ground"):
			on_flat_ground = true
			return

func _setup_camera() -> void:
	camera = Camera3D.new()
	camera.name = "FollowCamera"
	camera.fov = 66.0
	camera.near = 0.1
	camera.far = 260.0
	camera.top_level = true
	camera.current = true
	add_child(camera)
	camera.global_position = global_position + Vector3(0.0, 2.2, 5.4)
	camera.look_at(global_position + Vector3(0.0, 1.3, 0.0), Vector3.UP)

func _preload_all_riders() -> void:
	for r in RIDERS:
		var packed: PackedScene = load(r["path"])
		var inst: Node3D = packed.instantiate()
		inst.name = "Rider_" + r["id"]
		inst.visible = false
		model_holder.add_child(inst)
		_apply_cel_materials(inst)
		var skel := _find_skeleton(inst)
		var anim := Node.new()
		anim.set_script(AnimatorScript)
		inst.add_child(anim)
		anim.call("setup", skel)
		_add_skate_wheels(skel, r["color"])
		rider_nodes.append(inst)
		rider_animators.append(anim)

func _add_skate_wheels(skel: Skeleton3D, color: Color) -> void:
	if skel == null:
		return
	for bone_name in ["LeftFoot", "RightFoot"]:
		if skel.find_bone(bone_name) < 0:
			continue
		var att := BoneAttachment3D.new()
		att.bone_name = bone_name
		att.name = bone_name + "Skate"
		skel.add_child(att)
		# Two wheels on the foot: local -Y is toward the toe, +Z drops to the sole, X is the axle.
		for spot in [Vector3(0.0, -0.055, 0.042), Vector3(0.0, 0.018, 0.042)]:
			var wheel := MeshInstance3D.new()
			var cyl := CylinderMesh.new()
			cyl.top_radius = 0.034
			cyl.bottom_radius = 0.034
			cyl.height = 0.02
			var mat := StandardMaterial3D.new()
			mat.albedo_color = Color(0.07, 0.07, 0.09)
			mat.emission_enabled = true
			mat.emission = color
			mat.emission_energy_multiplier = 0.85
			mat.roughness = 0.35
			cyl.material = mat
			wheel.mesh = cyl
			wheel.position = spot
			wheel.rotation.z = PI * 0.5
			att.add_child(wheel)
			skate_wheels.append(wheel)

func _find_skeleton(node: Node) -> Skeleton3D:
	if node is Skeleton3D:
		return node as Skeleton3D
	for ch in node.get_children():
		var found := _find_skeleton(ch)
		if found != null:
			return found
	return null

func _apply_cel_materials(node: Node) -> void:
	if node is MeshInstance3D:
		var mi := node as MeshInstance3D
		if mi.mesh != null:
			for s in range(mi.mesh.get_surface_count()):
				var mat := mi.get_active_material(s)
				if mat is StandardMaterial3D:
					var dup := mat.duplicate() as StandardMaterial3D
					dup.diffuse_mode = StandardMaterial3D.DIFFUSE_TOON
					dup.specular_mode = StandardMaterial3D.SPECULAR_TOON
					dup.rim_enabled = true
					dup.rim = 0.28
					dup.rim_tint = 0.15
					dup.roughness = maxf(dup.roughness, 0.55)
					mi.set_surface_override_material(s, dup)
	for ch in node.get_children():
		_apply_cel_materials(ch)

func _pose_rider(anim: Node, delta: float) -> void:
	# Keep the physical pose state compatible with older animators. Newer
	# animators select their authored JSRF poses from the trick-name argument.
	var pose_state := "GRIND" if state == "POWER_POLE" else state
	var pose_trick := active_trick_name
	var pose_time := trick_anim_timer
	if "jsrf_state" in anim:
		if state == "POWER_POLE":
			pose_trick = "POLE_SPIRAL"
			pose_time = maxf(trick_anim_timer, 0.01)
		elif trick_anim_timer > 0.0 and _visual_chain_step > 0:
			var prefix := "AIR"
			match state:
				"SKATE":
					prefix = "GROUND"
				"GRIND", "WALLRIDE":
					prefix = "GRIND"
			pose_trick = "%s_COMBO_%d" % [prefix, _visual_chain_step]
		elif state == "AIR" and _pole_launch_anim_timer > 0.0:
			pose_trick = "POLE_LAUNCH"
			pose_time = _pole_launch_anim_timer
	anim.call(
		"update_pose", delta, pose_state, horiz_speed, CRUISE_SPEED,
		steer_lean, is_boosting, pose_trick, pose_time, land_timer, grind_variant,
		is_braking, on_flat_ground, air_time, wall_side_sign, backwards, shuffling
	)
	if "jsrf_state" in anim and trick_anim_timer > 0.0 and _visual_chain_step > 0 and "combo_step" in anim:
		anim.set("combo_step", _visual_chain_step)

func _prime_rider_pose(anim: Node, previous: Node) -> void:
	if anim == null:
		return
	if previous != null and previous != anim:
		for field in ["stride_phase", "idle_phase", "cloth_swing", "cloth_vel"]:
			var value = previous.get(field)
			if value != null and anim.get(field) != null:
				anim.set(field, value)
	# Evaluate the existing animator twice while hidden: first establish the
	# current pose key, then finish its quaternion blend before revealing it.
	_pose_rider(anim, 0.0)
	_pose_rider(anim, 0.20)

func select_rider(idx: int, with_burst: bool = true) -> void:
	var clamped := posmod(idx, RIDERS.size())
	var previous_idx := active_rider_idx
	if _riders_posed and clamped < rider_animators.size():
		var previous: Node = rider_animators[previous_idx] if previous_idx < rider_animators.size() else null
		if clamped != previous_idx:
			_prime_rider_pose(rider_animators[clamped], previous)
	active_rider_idx = clamped
	for i in range(rider_nodes.size()):
		rider_nodes[i].visible = (i == active_rider_idx)
	var r: Dictionary = RIDERS[active_rider_idx]
	var col: Color = r["color"]
	_apply_rider_fx()
	if with_burst and (clamped != previous_idx or not _riders_posed):
		swap_ring_t = 0.35
		swap_ring.visible = true
		swap_ring.scale = Vector3(0.4, 0.4, 0.4)
		var rm := swap_ring.material_override as StandardMaterial3D
		rm.albedo_color = Color(col.r, col.g, col.b, 0.95)
	emit_signal("rider_changed", active_rider_idx, r)
	if is_inside_tree():
		hud_state_updated.emit(get_hud_state())

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		match event.physical_keycode:
			KEY_1: select_rider(0, true)
			KEY_2: select_rider(1, true)
			KEY_3: select_rider(2, true)
			KEY_4: select_rider(3, true)
	elif event is InputEventJoypadButton and event.pressed:
		if event.button_index == JOY_BUTTON_LEFT_SHOULDER:
			select_rider(active_rider_idx - 1, true)
		elif event.button_index == JOY_BUTTON_RIGHT_SHOULDER:
			select_rider(active_rider_idx + 1, true)
	elif event is InputEventMouseButton:
		if event.button_index == MOUSE_BUTTON_RIGHT or event.button_index == MOUSE_BUTTON_LEFT:
			mouse_dragging = event.pressed
	elif event is InputEventMouseMotion and mouse_dragging:
		cam_yaw -= event.relative.x * 0.0045
		cam_pitch = clampf(cam_pitch - event.relative.y * 0.0035, -0.58, 0.12)
		cam_orbit_idle = 1.6

func _trick_at(state_name: String, index: int) -> Array:
	var tricks: Array = _extension_trick_sets.get(state_name, TRICK_SETS.get(state_name, []))
	if tricks.is_empty():
		tricks = TRICK_SETS.get(state_name, GROUND_TRICKS)
	if tricks.is_empty():
		return ["UNITY SPIN", 250, 360.0, 0.0]
	return tricks[posmod(index, tricks.size())]

func _award_chain_trick(t_name: String, base_pts: int, spin_deg: float, flip_deg: float, dur: float = 0.34) -> void:
	_chain_trick_active = true
	_award_trick(t_name, base_pts, spin_deg, flip_deg, dur)
	_chain_trick_active = false

func _award_trick(t_name: String, base_pts: int, spin_deg: float, flip_deg: float, dur: float = 0.34) -> void:
	combo_count += 1
	var boost_trick := is_boosting and t_name != "BOOST DASH"
	var pts := base_pts * combo_count
	if _chain_trick_active:
		if trick_chain_timer <= 0.0 or trick_step >= 3:
			trick_step = 1
		else:
			trick_step += 1
		trick_chain_multiplier = float(TRICK_CHAIN_MULTIPLIERS[trick_step - 1])
		trick_chain_timer = TRICK_CHAIN_WINDOW
		pts = int(roundf(float(base_pts) * trick_chain_multiplier)) * combo_count
		if trick_step == 3:
			spin_deg += -360.0 if spin_deg < 0.0 else 360.0
			dur = maxf(dur, 0.40)
			_finisher_pop_timer = 0.36
		_visual_chain_step = trick_step
	else:
		_visual_chain_step = 0
	if boost_trick:
		pts = int(roundf(float(pts) * BOOST_TRICK_MULTIPLIER))
	combo_score += pts
	combo_timer = COMBO_LINK_WINDOW
	boost_energy = minf(100.0, boost_energy + (28.0 if boost_trick else 18.0))
	if _chain_trick_active:
		last_chain_points = pts
		if trick_step == 3:
			boost_energy = minf(100.0, boost_energy + 35.0)
			_cam_fov_kick = maxf(_cam_fov_kick, 5.0)
			if boost_burst != null:
				boost_burst.restart()
				boost_burst.emitting = true
	active_trick_name = t_name
	trick_anim_timer = dur
	trick_anim_dur = dur
	trick_spin_yaw = deg_to_rad(spin_deg)
	trick_flip_pitch = deg_to_rad(flip_deg)
	trick_recover = 0.0
	if boost_trick and boost_burst != null:
		boost_burst.restart()
		boost_burst.emitting = true
	emit_signal("trick_performed", t_name, pts, combo_count, combo_score)
	trick_popped.emit(t_name, pts, combo_count, boost_trick)
	if _chain_trick_active:
		trick_chain_step.emit(trick_step, trick_chain_multiplier, t_name)

func _bank_combo() -> void:
	if combo_score > 0:
		var banked := combo_score
		total_score += banked
		combo_score = 0
		combo_count = 0
		combo_timer = 0.0
		emit_signal("combo_banked", banked, total_score)

func _tick_timers(timers: Dictionary, delta: float) -> void:
	for key in timers.keys():
		var remaining := float(timers[key]) - delta
		if remaining <= 0.0:
			timers.erase(key)
		else:
			timers[key] = remaining

func _wish_direction(input_vec: Vector2) -> Vector3:
	var cam_fwd := Vector3(-sin(cam_yaw), 0.0, -cos(cam_yaw))
	var cam_right := Vector3(cos(cam_yaw), 0.0, -sin(cam_yaw))
	return cam_right * input_vec.x - cam_fwd * input_vec.y

func _physics_process(delta: float) -> void:
	if not is_instance_valid(crew_ai_manager):
		if arena != null and is_instance_valid(arena) and arena.is_node_ready():
			_mount_crew_manager()
	_tick_timers(power_pole_cooldowns, delta)
	_perfect_feedback_timer = maxf(0.0, _perfect_feedback_timer - delta)
	_perfect_this_frame = false
	if trick_chain_timer > 0.0:
		trick_chain_timer -= delta
		if trick_chain_timer <= 0.0:
			trick_chain_timer = 0.0
			trick_step = 0
			trick_chain_multiplier = 1.0
	if state == "GRIND":
		grind_boost_timer = maxf(0.0, grind_boost_timer - delta)
		_grind_rhythm_timer += delta
		if _grind_rhythm_timer >= GRIND_RHYTHM_INTERVAL:
			_grind_rhythm_timer = 0.0
			grind_boost_timer = GRIND_BOOST_WINDOW
	else:
		grind_boost_timer = 0.0
	grind_cooldown = maxf(0.0, grind_cooldown - delta)
	wall_cooldown = maxf(0.0, wall_cooldown - delta)
	_tick_timers(rail_ignore_timers, delta)
	_tick_timers(wall_ignore_timers, delta)
	trick_cooldown = maxf(0.0, trick_cooldown - delta)
	land_timer = maxf(0.0, land_timer - delta)
	jump_buffer = maxf(0.0, jump_buffer - delta)
	_boost_kick_cooldown = maxf(0.0, _boost_kick_cooldown - delta)
	_wall_kick_timer = maxf(0.0, _wall_kick_timer - delta)
	_just_jumped = false

	if Input.is_action_just_pressed("jump"):
		jump_buffer = JUMP_BUFFER_TIME

	# Right-stick camera orbit
	var rs_x := Input.get_joy_axis(0, JOY_AXIS_RIGHT_X)
	var rs_y := Input.get_joy_axis(0, JOY_AXIS_RIGHT_Y)
	if absf(rs_x) > 0.18:
		cam_yaw -= rs_x * delta * 2.6
		cam_orbit_idle = 1.4
	if absf(rs_y) > 0.18:
		cam_pitch = clampf(cam_pitch - rs_y * delta * 1.6, -0.58, 0.12)
		cam_orbit_idle = 1.4

	# Input vector (WASD / Arrows / Left Stick)
	var input_vec := Input.get_vector("move_left", "move_right", "move_forward", "move_back")
	var want_boost := Input.is_action_pressed("boost") and boost_energy > 2.0
	var want_trick := Input.is_action_just_pressed("trick")
	var want_y := Input.is_action_just_pressed("trick_y")
	var want_grind := Input.is_action_just_pressed("grind")
	shuffling = Input.is_action_pressed("shuffle") and state == "SKATE" and not is_boosting

	if _suppress_challenge_grind:
		want_grind = false
		_suppress_challenge_grind = false
	if _suppress_challenge_y:
		want_y = false
		_suppress_challenge_y = false

	if want_y and state == "SKATE":
		backwards = not backwards
	elif want_y:
		want_trick = true
		backwards = not backwards

	var wish := _wish_direction(input_vec)
	if wish.length() <= 0.12:
		_hockey_wait_release = false
	elif _hockey_wait_release and wish.normalized().dot(_hockey_input_dir) < 0.7:
		_hockey_wait_release = false
	if state == "SKATE" and wish.length() > 0.12:
		var wish_n := wish.normalized()
		var diff := wrapf(atan2(-wish_n.x, -wish_n.z) - facing_yaw, -PI, PI)
		if _hockey_active or _hockey_wait_release or (absf(diff) > 2.35 and horiz_speed > 3.0):
			if absf(diff) > 2.35 or _hockey_wait_release:
				want_boost = false

	if state == "GRIND" and grind_boost_timer > 0.0:
		if Input.is_action_just_pressed("boost") or want_trick:
			_perfect_this_frame = true

	if want_boost and (input_vec.length() > 0.1 or state == "GRIND" or state == "WALLRIDE" or state == "POWER_POLE"):
		is_boosting = true
		boost_energy = maxf(0.0, boost_energy - delta * 24.0)
		if not was_boosting:
			_start_boost()
	else:
		is_boosting = false
		boost_energy = minf(100.0, boost_energy + delta * 9.0)
	was_boosting = is_boosting

	if _perfect_this_frame and state == "GRIND":
		_trigger_perfect_grind_boost()
		if want_trick:
			trick_cooldown = 0.0

	match state:
		"GRIND":
			_step_grind(delta, input_vec, want_trick)
		"WALLRIDE":
			_step_wallride(delta, input_vec, want_trick)
		"POLE":
			_step_pole(delta)
		"POWER_POLE":
			_step_power_pole(delta, want_trick)
		"SKATE", "AIR":
			_step_skate_or_air(delta, input_vec, want_trick, want_grind)
		_:
			if _extension_state_handlers.has(state):
				var handler: Callable = _extension_state_handlers[state]
				if handler.is_valid():
					handler.call(delta, input_vec, want_trick, want_grind)
				else:
					_step_skate_or_air(delta, input_vec, want_trick, want_grind)
			else:
				_step_skate_or_air(delta, input_vec, want_trick, want_grind)

	if state != "SKATE":
		is_braking = false
		_hockey_active = false

	# Check ground boost pads
	_check_boost_pads()

	# Combo decay when skating on ground (ZERO BAILS: always banks cleanly!)
	if combo_count > 0:
		if state == "SKATE":
			combo_timer -= delta
			if combo_timer <= 0.0:
				_bank_combo()
		else:
			combo_timer = COMBO_LINK_WINDOW

	_update_visuals_and_animation(delta)
	_update_audio()
	_update_drop_shadow()
	_update_camera(delta)
	_emit_frame_hooks(delta)

func _start_boost() -> void:
	if _boost_kick_cooldown <= 0.0:
		_boost_kick_cooldown = 0.35
		match state:
			"GRIND":
				if not _perfect_this_frame:
					grind_speed = maxf(grind_speed, minf(BOOST_SPEED + 1.0, grind_speed + BOOST_KICK))
					horiz_speed = grind_speed
			"WALLRIDE":
				wall_speed = maxf(wall_speed, minf(BOOST_SPEED, wall_speed + BOOST_KICK))
				horiz_speed = wall_speed
			"SKATE", "AIR":
				if not _hop_active:
					var hv := Vector3(velocity.x, 0.0, velocity.z)
					var dir := hv.normalized() if hv.length() > 0.5 else Vector3(-sin(facing_yaw), 0.0, -cos(facing_yaw))
					if state == "SKATE" and hv.length() <= 0.5:
						var wish := _wish_direction(Input.get_vector("move_left", "move_right", "move_forward", "move_back"))
						if wish.length() > 0.12:
							dir = wish.normalized()
							facing_yaw = atan2(-dir.x, -dir.z)
					var kicked := maxf(hv.length(), minf(BOOST_SPEED, hv.length() + BOOST_KICK))
					velocity.x = dir.x * kicked
					velocity.z = dir.z * kicked
					horiz_speed = kicked
		_cam_fov_kick = 3.0
	if boost_burst != null:
		boost_burst.restart()
		boost_burst.emitting = true
	_sync_boost_signal()
	if not _perfect_this_frame:
		_award_trick("BOOST DASH", 150, 0.0, 0.0, 0.25)

func _sync_boost_signal() -> void:
	if is_boosting != _reported_boosting:
		_reported_boosting = is_boosting
		if is_boosting:
			boost_started.emit()
		else:
			boost_ended.emit()

func get_hud_state() -> Dictionary:
	return {
		"speed_kmh": horiz_speed * 3.6,
		"speed_mps": horiz_speed,
		"state": state,
		"combo_count": combo_count,
		"combo_score": combo_score,
		"total_score": total_score,
		"combo_timer": maxf(0.0, combo_timer),
		"active_trick_name": active_trick_name if combo_count > 0 else "",
		"boost_energy": boost_energy,
		"is_boosting": is_boosting,
		"is_braking": is_braking,
		"active_rider_idx": active_rider_idx,
		"active_rider_data": (RIDERS[active_rider_idx] as Dictionary).duplicate(true),
		"trick_step": trick_step,
		"trick_chain_timer": maxf(0.0, trick_chain_timer),
		"trick_chain_multiplier": trick_chain_multiplier,
		"grind_boost_window": maxf(0.0, grind_boost_timer),
		"grind_boost_ready": state == "GRIND" and grind_boost_timer > 0.0,
		"perfect_grind_boost": _perfect_feedback_timer > 0.0,
		"power_pole_id": power_pole_id,
		"power_pole_progress": clampf((_power_height - _power_base.y) / maxf(0.01, _power_top - _power_base.y), 0.0, 1.0) if state == "POWER_POLE" else 0.0,
		"challenge_state": crew_ai_manager.call("get_challenge_state") if is_instance_valid(crew_ai_manager) else {},
		"crew_count": int((crew_ai_manager.call("get_crew_roster") as Array).size()) if is_instance_valid(crew_ai_manager) else 1,
	}

func _emit_frame_hooks(delta: float) -> void:
	_sync_boost_signal()
	if is_braking != _reported_braking:
		_reported_braking = is_braking
		hockey_stop_changed.emit(is_braking)
	_smoothed_roll_speed = lerpf(_smoothed_roll_speed, horiz_speed, 1.0 - exp(-18.0 * delta))
	if absf(_smoothed_roll_speed - horiz_speed) < 0.02:
		_smoothed_roll_speed = horiz_speed
	_last_roll_state = state
	roll_speed_changed.emit(_smoothed_roll_speed, state == "SKATE", is_boosting)
	hud_state_updated.emit(get_hud_state())

func _air_gravity() -> float:
	if _hop_active:
		return RAIL_HOP_GRAVITY
	if absf(velocity.y) < APEX_FLOAT_BAND:
		return GRAVITY_APEX
	return GRAVITY_RISE if velocity.y > 0.0 else GRAVITY_FALL

func _begin_air() -> void:
	state = "AIR"
	was_on_floor = false
	_flight_active = true
	_flight_velocity = velocity
	air_time = 0.0
	is_braking = false
	_hockey_active = false

func _launch_jump(from_state: String, is_wall_kick: bool = false) -> void:
	_begin_air()
	_just_jumped = true
	jump_buffer = 0.0
	jump_holding = false
	jump_hold = 0.0
	coyote_timer = 0.0
	is_crouching = false
	jumped.emit(from_state, is_wall_kick)

func _finish_landing(carried: Vector3, impact: float) -> void:
	_flight_active = false
	_hop_active = false
	_hop_target = -1
	_wall_kick_timer = 0.0
	rail_hop_dir = 0.0
	state = "SKATE"
	was_on_floor = true
	land_timer = 0.18
	air_tricks_this_jump = 0
	air_time = 0.0
	coyote_timer = COYOTE_TIME
	# ZERO BAILS: cleanly finish any mid-air spin on landing.
	trick_anim_timer = minf(trick_anim_timer, 0.05)
	trick_recover = 0.0

	var horizontal := Vector3(carried.x, 0.0, carried.z)
	# Preserve all horizontal momentum on a normal landing. A solid wall still
	# deflects the rider along its surface rather than stopping the flow.
	for i in range(get_slide_collision_count()):
		var n := get_slide_collision(i).get_normal()
		if absf(n.y) < 0.45:
			var wall_n := Vector3(n.x, 0.0, n.z).normalized()
			if horizontal.dot(wall_n) < 0.0:
				var speed_before := horizontal.length()
				horizontal -= wall_n * horizontal.dot(wall_n)
				if horizontal.length() > 0.1:
					horizontal = horizontal.normalized() * speed_before
	velocity = Vector3(horizontal.x, 0.0, horizontal.z)
	horiz_speed = horizontal.length()
	if horiz_speed > 0.5:
		facing_yaw = atan2(-horizontal.x, -horizontal.z)
	if combo_count > 0:
		combo_timer = COMBO_LINK_WINDOW
	landed.emit(absf(impact))

func _step_skate_or_air(delta: float, input_vec: Vector2, want_trick: bool, want_grind: bool) -> void:
	var grounded := is_on_floor()
	_read_flat_ground()
	var landed_this_frame := false
	if grounded:
		if _flight_active or not was_on_floor:
			_finish_landing(_flight_velocity if _flight_active else velocity, _flight_velocity.y)
			landed_this_frame = true
		air_time = 0.0
		coyote_timer = COYOTE_TIME
		state = "SKATE"
	else:
		if not _flight_active:
			_flight_active = true
			_flight_velocity = velocity
		coyote_timer = maxf(0.0, coyote_timer - delta)
		state = "AIR"
		air_time += delta
	was_on_floor = grounded
	is_braking = false

	var wish_dir := _wish_direction(input_vec)
	var has_input := wish_dir.length() > 0.12
	if has_input:
		wish_dir = wish_dir.normalized()

	var horiz_vel := Vector3(velocity.x, 0.0, velocity.z)
	var cur_speed := horiz_vel.length()

	if grounded:
		var target_max := (BOOST_SPEED if is_boosting else CRUISE_SPEED) * _rider_stat("speed")
		var yaw_diff := 0.0
		if has_input:
			var wish_yaw := atan2(-wish_dir.x, -wish_dir.z)
			yaw_diff = wrapf(wish_yaw - facing_yaw, -PI, PI)

		if has_input and absf(yaw_diff) > 2.35 and (cur_speed > 3.0 or _hockey_active):
			if not _hockey_active:
				_hockey_input_dir = wish_dir
			_hockey_active = true
		elif not has_input or absf(yaw_diff) <= 2.35:
			_hockey_active = false

		if _hockey_active:
			# Crisp hockey stop: scrub speed along the current line, then hold.
			quick_left = 0.0
			_push_time = 0.0
			cur_speed = maxf(0.0, cur_speed - BRAKE_DECEL * delta)
			horiz_vel = horiz_vel.normalized() * cur_speed if horiz_vel.length() > 0.001 else Vector3.ZERO
			steer_lean = lerpf(steer_lean, 0.0, 1.0 - exp(-18.0 * delta))
			is_braking = true
			if cur_speed <= 0.01:
				_hockey_active = false
				_hockey_wait_release = true
		elif _hockey_wait_release:
			horiz_vel = Vector3.ZERO
			_push_time = 0.0
			steer_lean = lerpf(steer_lean, 0.0, 1.0 - exp(-18.0 * delta))
		elif landed_this_frame:
			# The landing frame carries exactly the incoming horizontal momentum.
			_push_time = 0.0 if not has_input else _push_time
		elif has_input:
			var speed_ratio := clampf(cur_speed / CRUISE_SPEED, 0.0, 1.0)
			var turn_rate := lerpf(TURN_LOW_SPEED, TURN_CRUISE, speed_ratio)
			if absf(yaw_diff) > 1.3 and cur_speed > 5.0 and on_flat_ground and quick_left <= 0.0:
				quick_left = 0.22
			if quick_left > 0.0:
				quick_left = maxf(0.0, quick_left - delta)
				turn_rate = 16.0
				if absf(yaw_diff) < 0.45:
					quick_left = 0.0
			var step := clampf(yaw_diff, -turn_rate * delta, turn_rate * delta)
			facing_yaw = wrapf(facing_yaw + step, -PI, PI)
			steer_lean = lerpf(steer_lean, clampf(yaw_diff * 1.4, -1.0, 1.0), 1.0 - exp(-12.0 * delta))

			# Two-stage push: explosive first strides, then a sustained glide build.
			_push_time += delta
			var acc := PUSH_LAUNCH_ACCEL if cur_speed < CRUISE_SPEED * PUSH_STAGE_SPLIT else PUSH_GLIDE_ACCEL
			if is_boosting:
				acc = BOOST_ACCEL
			acc *= _rider_stat("acceleration")
			if cur_speed < target_max:
				cur_speed = minf(target_max, cur_speed + acc * delta)
			else:
				# Smooth boost bleed-back
				cur_speed = maxf(target_max, cur_speed - 6.0 * delta)

			# High lateral grip: rotate velocity into the carve without losing speed.
			if horiz_vel.length() < 0.1:
				horiz_vel = Vector3(-sin(facing_yaw), 0.0, -cos(facing_yaw)) * cur_speed
			else:
				var vel_yaw := atan2(-horiz_vel.x, -horiz_vel.z)
				var grip_diff := wrapf(facing_yaw - vel_yaw, -PI, PI)
				var new_yaw := wrapf(vel_yaw + grip_diff * (1.0 - exp(-LATERAL_GRIP * delta)), -PI, PI)
				horiz_vel = Vector3(-sin(new_yaw), 0.0, -cos(new_yaw)) * cur_speed
		else:
			_push_time = 0.0
			quick_left = 0.0
			cur_speed = maxf(0.0, cur_speed - (3.2 if shuffling else COAST_DECEL) * delta)
			var fwd := Vector3(-sin(facing_yaw), 0.0, -cos(facing_yaw))
			horiz_vel = fwd * cur_speed
			steer_lean = lerpf(steer_lean, 0.0, 1.0 - exp(-12.0 * delta))
	else:
		# Ballistic rail hops and wall kicks keep their launch trajectory.
		if _hop_active:
			_hop_time += delta
		elif _wall_kick_timer <= 0.0 and has_input:
			# Responsive air control that preserves carried speed.
			var wish_yaw := atan2(-wish_dir.x, -wish_dir.z)
			var yaw_diff := wrapf(wish_yaw - facing_yaw, -PI, PI)
			facing_yaw = wrapf(facing_yaw + clampf(yaw_diff, -5.0 * delta, 5.0 * delta), -PI, PI)
			if cur_speed < 0.5:
				horiz_vel += wish_dir * AIR_CONTROL * delta
			else:
				var air_yaw := atan2(-horiz_vel.x, -horiz_vel.z)
				var air_diff := wrapf(wish_yaw - air_yaw, -PI, PI)
				var max_turn := minf(2.4, AIR_CONTROL / maxf(cur_speed, 1.0)) * delta
				air_yaw = wrapf(air_yaw + clampf(air_diff, -max_turn, max_turn), -PI, PI)
				var air_speed := cur_speed
				if is_boosting and air_speed < BOOST_SPEED:
					air_speed = minf(BOOST_SPEED, air_speed + BOOST_ACCEL * 0.35 * delta)
				elif air_speed < CRUISE_SPEED:
					air_speed = minf(CRUISE_SPEED, air_speed + 2.0 * delta)
				horiz_vel = Vector3(-sin(air_yaw), 0.0, -cos(air_yaw)) * air_speed
			steer_lean = lerpf(steer_lean, clampf(yaw_diff, -1.0, 1.0), 1.0 - exp(-8.0 * delta))

	velocity.x = horiz_vel.x
	velocity.z = horiz_vel.z
	horiz_speed = horiz_vel.length()

	# Immediate jump on press, with coyote time and buffered landing jumps.
	if jump_buffer > 0.0 and (coyote_timer > 0.0 or grounded):
		velocity.y = JUMP_VELOCITY
		_launch_jump("SKATE", false)
		_hockey_wait_release = false
	elif grounded:
		velocity.y = -0.5 if velocity.y <= 0.0 else velocity.y - GRAVITY * delta
	else:
		velocity.y -= _air_gravity() * delta

	# Tricks (ground & air, rapid chainable, ZERO BAILS)
	if want_trick and trick_cooldown <= 0.0:
		if state == "AIR" and air_tricks_this_jump < 12:
			var t = _trick_at("AIR", air_step)
			air_step += 1
			air_tricks_this_jump += 1
			var travel := absf(t[2]) + absf(t[3])
			# Original JSR hangs on the pose. Future still names the spin.
			var dur := 0.78 + travel / 1600.0
			trick_cooldown = TRICK_CHAIN_COOLDOWN
			_award_chain_trick(t[0], t[1], t[2], t[3], minf(dur, 0.42))
		elif state == "SKATE":
			var t = _trick_at("SKATE", ground_step)
			ground_step += 1
			trick_cooldown = TRICK_CHAIN_COOLDOWN
			_award_chain_trick(t[0], t[1], t[2], t[3], 0.42)

	var before_move := velocity
	move_and_slide()

	if _flight_active and not _just_jumped:
		_flight_velocity = before_move
		if is_on_floor() and before_move.y <= 0.0:
			_finish_landing(before_move, before_move.y)
	elif _flight_active:
		_flight_velocity = before_move

	# Power poles can be caught while skating on the ground or jumping.
	if _try_snap_power_pole(want_grind):
		return

	# Magnetic rail snap. Only the rail just exited is ignored.
	if not is_on_floor() or want_grind:
		if _try_snap_rail(want_grind):
			return

	# Instant wallride snap when airborne near any neon billboard
	if not is_on_floor():
		if _try_snap_wallride():
			return
		if wall_cooldown <= 0.0 and not _hop_active and _try_snap_pole():
			return

func _power_vector(value: Variant) -> Vector3:
	if value is Vector3:
		return value
	if value is Array and (value as Array).size() >= 3:
		return Vector3(float(value[0]), float(value[1]), float(value[2]))
	return Vector3.ZERO

func _get_power_poles() -> Array:
	if arena == null or not is_instance_valid(arena):
		return []
	var count := -1
	if "power_poles" in arena:
		count = (arena.get("power_poles") as Array).size()
	if _power_cache_arena == arena and count == _power_cache_count and count >= 0:
		return _power_poles_cache
	var defs: Array = []
	if arena.has_method("get_power_pole_definitions"):
		defs = arena.call("get_power_pole_definitions")
	if defs.is_empty() and "poles" in arena:
		for i in range(arena.poles.size()):
			var legacy: Dictionary = arena.poles[i]
			defs.append({
				"id": "pole_%d" % i,
				"pole_index": i,
				"position": legacy["pos"],
				"top": legacy["top"],
				"spiral_radius_m": float(legacy.get("spiral_radius_m", 0.65)),
			})
	_power_poles_cache = defs
	_power_cache_arena = arena
	_power_cache_count = count
	return defs

func _try_snap_pole() -> bool:
	return _try_snap_power_pole(false)

func _try_snap_power_pole(force: bool = false) -> bool:
	if arena == null or not is_instance_valid(arena):
		return false
	if not force and state == "SKATE" and horiz_speed < 1.0:
		return false
	var local := arena.to_local(global_position)
	var best: Dictionary = {}
	var best_d := INF
	var best_base := Vector3.ZERO
	var best_top := 0.0
	var defs := _get_power_poles()
	for i in range(defs.size()):
		var d: Dictionary = defs[i]
		var id := str(d.get("id", "pole_%d" % i))
		if float(power_pole_cooldowns.get(id, 0.0)) > 0.0:
			continue
		var base := _power_vector(d.get("position", d.get("base", Vector3.ZERO)))
		var spiral: Dictionary = d.get("spiral", {})
		if spiral.has("center"):
			var center := _power_vector(spiral["center"])
			base.x = center.x
			base.z = center.z
		var top := base.y + float(d.get("height", 5.0))
		if d.has("top"):
			var top_value: Variant = d["top"]
			if top_value is Array or top_value is Vector3:
				top = _power_vector(top_value).y
			else:
				top = float(top_value)
		elif not d.has("height") and spiral.has("max_height_m"):
			top = base.y + float(spiral["max_height_m"])
		if local.y < base.y - 0.6 or local.y >= top - 0.15:
			continue
		var radius := maxf(0.1, float(d.get("spiral_radius_m", spiral.get("radius_m", 0.65))))
		var snap := maxf(radius + POWER_POLE_SNAP_MARGIN, float(spiral.get("snap_distance_m", 0.0)))
		var dist := Vector2(local.x - base.x, local.z - base.z).length()
		if dist <= snap and dist < best_d:
			best = d
			best_d = dist
			best_base = base
			best_top = top
	if best.is_empty():
		return false

	power_pole_id = str(best.get("id", "pole_%d" % int(best.get("pole_index", 0))))
	_power_base = best_base
	_power_top = best_top
	_power_radius = maxf(0.1, float(best.get("spiral_radius_m", 0.65)))
	var rel := local - best_base
	_power_angle = atan2(rel.z, rel.x) if best_d > 0.001 else facing_yaw
	var forward := Vector3(-sin(facing_yaw), 0.0, -cos(facing_yaw))
	var hv := Vector3(velocity.x, 0.0, velocity.z)
	if hv.length() > 0.5:
		forward = hv.normalized()
	var local_forward := arena.global_basis.inverse() * forward
	var tangent := Vector3(-sin(_power_angle), 0.0, cos(_power_angle))
	_power_dir = 1.0 if local_forward.dot(tangent) >= 0.0 else -1.0
	_power_height = clampf(local.y, best_base.y, best_top)
	_power_start_radius = best_d
	_power_time = 0.0
	_power_speed = maxf(horiz_speed, CRUISE_SPEED)
	_power_climb = 3.2 + (0.5 if is_boosting else 0.0)
	state = "POWER_POLE"
	_clear_flight_for_attachment()
	jump_buffer = 0.0
	jump_holding = false
	air_tricks_this_jump = 0
	trick_cooldown = 0.0
	_power_trail_points.clear()
	_apply_power_pose(0.0)
	power_pole_started.emit(power_pole_id, _power_speed)
	return true

func _power_radial() -> Vector3:
	return Vector3(cos(_power_angle), 0.0, sin(_power_angle))

func _power_tangent() -> Vector3:
	return Vector3(-sin(_power_angle), 0.0, cos(_power_angle)) * _power_dir

func _apply_power_pose(climb: float) -> void:
	var blend := clampf(_power_time / POWER_POLE_BLEND_TIME, 0.0, 1.0)
	blend = blend * blend * (3.0 - 2.0 * blend)
	var radius := lerpf(_power_start_radius, _power_radius, blend)
	var local := _power_base + _power_radial() * radius
	local.y = _power_height
	global_position = arena.to_global(local)
	var tangent := (arena.global_basis * _power_tangent()).normalized()
	var target_yaw := atan2(-tangent.x, -tangent.z)
	if blend >= 1.0:
		facing_yaw = target_yaw
	elif _power_time > 0.0:
		facing_yaw = wrapf(facing_yaw + wrapf(target_yaw - facing_yaw, -PI, PI) * maxf(blend, 0.35), -PI, PI)
	horiz_speed = _power_speed
	velocity = tangent * _power_speed + Vector3.UP * climb

func _step_power_pole(delta: float, want_trick: bool) -> void:
	if arena == null or not is_instance_valid(arena):
		_begin_air()
		power_pole_id = ""
		return
	if jump_buffer > 0.0:
		jump_buffer = 0.0
		_launch_from_power_pole(false)
		return
	if want_trick and trick_cooldown <= 0.0:
		var t = _trick_at("POWER_POLE", _power_step)
		_power_step += 1
		trick_cooldown = TRICK_CHAIN_COOLDOWN
		_power_climb = minf(7.5, _power_climb + 1.15)
		_power_speed = minf(BOOST_SPEED + 4.0, _power_speed + 1.5)
		_award_chain_trick(t[0], t[1], t[2], t[3], 0.32)
		grind_sparks.restart()
		grind_sparks.emitting = true

	var climb := _power_climb * (1.15 if is_boosting else 1.0)
	_power_time += delta
	var previous := _power_height
	_power_height = minf(_power_top, _power_height + climb * delta)
	var risen := _power_height - previous
	_power_angle = wrapf(_power_angle + _power_dir * risen / 2.4 * TAU, -PI, PI)
	boost_energy = minf(100.0, boost_energy + delta * 12.0)
	_apply_power_pose(climb)
	if _power_height >= _power_top - 0.0001:
		_launch_from_power_pole(true)

func _launch_from_power_pole(is_apex: bool) -> void:
	var id := power_pole_id
	var radial := (arena.global_basis * _power_radial()).normalized()
	var tangent := (arena.global_basis * _power_tangent()).normalized()
	var direction := (tangent + radial * (0.30 if is_apex else 0.65)).normalized()
	var launch_horizontal := maxf(_power_speed, BOOST_SPEED) + (5.0 if is_apex else 1.5)
	velocity = direction * launch_horizontal
	velocity.y = 13.5 if is_apex else 9.2
	horiz_speed = launch_horizontal
	facing_yaw = atan2(-direction.x, -direction.z)
	power_pole_cooldowns[id] = POWER_POLE_COOLDOWN
	power_pole_id = ""
	_wall_kick_timer = 0.35
	air_tricks_this_jump = 0
	trick_cooldown = 0.0
	if is_apex:
		boost_energy = 100.0
		_add_bonus_points(1000)
		active_trick_name = "APEX LAUNCH!"
		trick_anim_timer = 0.30
		trick_anim_dur = 0.30
		trick_spin_yaw = 0.0
		trick_flip_pitch = 0.0
		_visual_chain_step = 0
		_finisher_pop_timer = 0.36
		_cam_fov_kick = 8.0
		boost_burst.restart()
		boost_burst.emitting = true
		emit_signal("trick_performed", active_trick_name, 1000, combo_count, combo_score)
	_pole_launch_anim_timer = 0.34
	_visual_chain_step = 0
	_launch_jump("POWER_POLE", not is_apex)
	power_pole_launched.emit(id, is_apex, velocity.length())

func _add_bonus_points(points: int) -> void:
	if combo_count <= 0:
		combo_count = 1
	combo_score += points
	combo_timer = COMBO_LINK_WINDOW

func _trigger_perfect_grind_boost() -> void:
	grind_boost_timer = 0.0
	grind_speed += 4.5
	horiz_speed = grind_speed
	var pts: PackedVector3Array = arena.rails[grind_rail_idx]["points"]
	var tangent := (pts[grind_seg_idx + 1] - pts[grind_seg_idx]).normalized() * float(grind_dir)
	velocity = tangent * grind_speed
	_add_bonus_points(250)
	boost_energy = minf(100.0, boost_energy + 18.0)
	_perfect_feedback_timer = 1.0
	_cam_fov_kick = maxf(_cam_fov_kick, 5.0)
	boost_burst.restart()
	boost_burst.emitting = true
	active_trick_name = "PERFECT GRIND BOOST!"
	emit_signal("trick_performed", active_trick_name, 250, combo_count, combo_score)
	perfect_grind_boost.emit(grind_rail_idx, 250)

func _mount_crew_manager() -> void:
	if not is_inside_tree() or arena == null or not is_instance_valid(arena) or not arena.is_node_ready():
		return
	if is_instance_valid(crew_ai_manager):
		if crew_ai_manager.get("arena") != arena:
			crew_ai_manager.call("setup", self, arena)
		return
	var host := get_parent()
	if host == null:
		return
	var script_res := load("res://scripts/crew_ai_manager.gd") as Script
	if script_res == null:
		return
	var manager := Node3D.new()
	manager.name = "CrewAIManager"
	manager.set_script(script_res)
	crew_ai_manager = manager
	host.add_child(manager)
	manager.call("setup", self, arena)

func _update_power_trail(_delta: float) -> void:
	if state == "POWER_POLE":
		if _power_trail == null:
			_power_trail = Node3D.new()
			_power_trail.name = "PowerPoleTrail"
			_power_trail.top_level = true
			add_child(_power_trail)
			_power_trail.global_transform = Transform3D.IDENTITY
			var mesh := BoxMesh.new()
			mesh.size = Vector3.ONE
			var mat := StandardMaterial3D.new()
			mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
			mesh.material = mat
			for i in range(12):
				var seg := MeshInstance3D.new()
				seg.mesh = mesh
				seg.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
				seg.visible = false
				_power_trail.add_child(seg)
				_power_trail_segments.append(seg)
		var point := global_position + Vector3.UP * 0.18
		if _power_trail_points.is_empty() or _power_trail_points[-1].distance_to(point) > 0.08:
			_power_trail_points.append(point)
			if _power_trail_points.size() > 13:
				_power_trail_points.pop_front()
		var color: Color = RIDERS[active_rider_idx]["spark"]
		var trail_mat := (_power_trail_segments[0].mesh as BoxMesh).material as StandardMaterial3D
		trail_mat.albedo_color = color
		for i in range(_power_trail_segments.size()):
			var seg := _power_trail_segments[i]
			seg.visible = false
			if i + 1 < _power_trail_points.size():
				var a := _power_trail_points[i]
				var b := _power_trail_points[i + 1]
				var length := a.distance_to(b)
				if length > 0.001:
					var z := (b - a) / length
					var x := z.cross(Vector3.UP)
					if x.length() < 0.001:
						x = z.cross(Vector3.RIGHT)
					x = x.normalized()
					var y := z.cross(x).normalized()
					var width := 0.025 + 0.075 * float(i + 1) / float(_power_trail_segments.size())
					seg.global_transform = Transform3D(Basis(x * width, y * width, z * length), (a + b) * 0.5)
					seg.visible = true
	elif _power_trail != null:
		_power_trail_points.clear()
	if _power_trail != null:
		_power_trail.visible = state == "POWER_POLE"

func _step_pole(delta: float) -> void:
	var pole: Dictionary = arena.poles[wall_idx]
	var top := float(pole["top"])
	wall_v += maxf(wall_speed, 8.0) * 0.5 * delta
	var base: Vector3 = pole["pos"]
	global_position = Vector3(base.x, minf(wall_v, top), base.z)
	if jump_buffer > 0.0 and wall_v < base.y + 1.2:
		velocity.y = 8.0
		wall_idx = -1
		_launch_jump("POLE", false)
		return
	if jump_buffer > 0.0 or wall_v >= top:
		velocity.y = 7.0
		wall_idx = -1
		_launch_jump("POLE", false)

func _rail_ignored(r_idx: int) -> bool:
	return float(rail_ignore_timers.get(r_idx, 0.0)) > 0.0

func _try_snap_rail(force_from_ground: bool) -> bool:
	if arena == null:
		return false
	var best_dist := RAIL_SNAP_DIST if not force_from_ground else (RAIL_SNAP_DIST + 0.8)
	var best_rail := -1
	var best_seg := 0
	var best_t := 0.0
	var best_pt := Vector3.ZERO
	var best_tan := Vector3.FORWARD
	var fwd := Vector3(-sin(facing_yaw), 0.0, -cos(facing_yaw))

	var feet := global_position + Vector3(0.0, 0.25, 0.0)
	for r_idx in range(arena.rails.size()):
		if _rail_ignored(r_idx):
			continue
		var pts: PackedVector3Array = arena.rails[r_idx]["points"]
		for s in range(pts.size() - 1):
			var a := pts[s]
			var b := pts[s + 1]
			var ab := b - a
			var ab_len_sq := ab.length_squared()
			if ab_len_sq < 0.001:
				continue
			var t := clampf((feet - a).dot(ab) / ab_len_sq, 0.0, 1.0)
			var tan := ab.normalized()
			var direction := 1 if fwd.dot(tan) >= 0.0 else -1
			# Never catch the outgoing tip of a rail and immediately ride off it.
			if direction == 1 and s == pts.size() - 2 and t >= 0.98:
				continue
			if direction == -1 and s == 0 and t <= 0.02:
				continue
			var proj := a + ab * t
			var d := feet.distance_to(proj)
			if _hop_active and not force_from_ground:
				# Let the ballistic arc play out before magnetically catching.
				if _hop_time < _hop_duration * 0.65 and d > 0.65:
					continue
			if d < best_dist:
				best_dist = d
				best_rail = r_idx
				best_seg = s
				best_t = t
				best_pt = proj
				best_tan = tan

	if best_rail < 0:
		return false

	state = "GRIND"
	grind_rail_idx = best_rail
	grind_seg_idx = best_seg
	grind_seg_t = best_t
	grind_dir = 1 if fwd.dot(best_tan) >= 0.0 else -1
	grind_speed = maxf(horiz_speed, RAIL_MIN_SPEED)
	if _hop_active:
		grind_speed = maxf(_hop_forward_speed, RAIL_MIN_SPEED)
	global_position = best_pt + Vector3(0.0, 0.08, 0.0)
	var travel := best_tan * float(grind_dir)
	facing_yaw = atan2(-travel.x, -travel.z)
	velocity = travel * grind_speed
	horiz_speed = grind_speed
	_clear_flight_for_attachment()
	air_tricks_this_jump = 0
	trick_cooldown = 0.0
	grind_variant += 1
	grind_boost_timer = GRIND_BOOST_WINDOW
	_grind_rhythm_timer = 0.0
	grind_started.emit(grind_rail_idx, grind_speed)
	_award_trick("RAIL GRIND", 200, 0.0, 0.0, 0.25)
	return true

func _clear_flight_for_attachment() -> void:
	_flight_active = false
	_hop_active = false
	_hop_target = -1
	_hop_time = 0.0
	_wall_kick_timer = 0.0
	rail_hop_dir = 0.0
	coyote_timer = 0.0
	was_on_floor = false
	is_braking = false

func _step_grind(delta: float, input_vec: Vector2, want_trick: bool) -> void:
	var pts: PackedVector3Array = arena.rails[grind_rail_idx]["points"]
	var target_spd := BOOST_SPEED + 1.0 if is_boosting else RAIL_MIN_SPEED
	grind_speed = lerpf(grind_speed, maxf(grind_speed, target_spd), 1.0 - exp(-8.0 * delta))
	if not is_boosting and grind_speed > RAIL_MIN_SPEED:
		grind_speed = maxf(RAIL_MIN_SPEED, grind_speed - 3.5 * delta)

	boost_energy = minf(100.0, boost_energy + delta * 14.0)
	var remaining := grind_speed * delta
	while remaining > 0.0:
		var a := pts[grind_seg_idx]
		var b := pts[grind_seg_idx + 1]
		var seg_len := maxf(a.distance_to(b), 0.001)
		var dt := remaining / seg_len
		grind_seg_t += dt * float(grind_dir)
		if grind_seg_t > 1.0:
			remaining = (grind_seg_t - 1.0) * seg_len
			if grind_seg_idx + 1 < pts.size() - 1:
				grind_seg_idx += 1
				grind_seg_t = 0.0
			else:
				grind_seg_t = 1.0
				_exit_grind(false, input_vec)
				return
		elif grind_seg_t < 0.0:
			remaining = (-grind_seg_t) * seg_len
			if grind_seg_idx > 0:
				grind_seg_idx -= 1
				grind_seg_t = 1.0
			else:
				grind_seg_t = 0.0
				_exit_grind(false, input_vec)
				return
		else:
			remaining = 0.0

	var p_a := pts[grind_seg_idx]
	var p_b := pts[grind_seg_idx + 1]
	var rail_pos := p_a.lerp(p_b, grind_seg_t)
	var rail_tan := (p_b - p_a).normalized() * float(grind_dir)
	global_position = rail_pos + Vector3(0.0, 0.08, 0.0)
	facing_yaw = atan2(-rail_tan.x, -rail_tan.z)
	horiz_speed = grind_speed
	velocity = rail_tan * grind_speed

	# Rail trick chain (+ speed kick!)
	if want_trick and trick_cooldown <= 0.0:
		var t = _trick_at("GRIND", rail_step)
		rail_step += 1
		grind_variant += 1
		trick_cooldown = TRICK_CHAIN_COOLDOWN
		grind_speed = maxf(grind_speed, minf(BOOST_SPEED + (1.0 if is_boosting else 0.0), grind_speed + 2.5))
		_award_chain_trick(t[0], t[1], t[2], t[3], 0.30)

	# Steered lateral rail-to-rail jump!
	if jump_buffer > 0.0:
		jump_buffer = 0.0
		_exit_grind(true, input_vec)

func _find_lateral_rail_target(hop_dir: Vector3, forward: Vector3) -> Dictionary:
	var best := {}
	var best_score := INF
	var start := global_position
	var travel := grind_speed * RAIL_HOP_TIME
	for r_idx in range(arena.rails.size()):
		if r_idx == grind_rail_idx or _rail_ignored(r_idx):
			continue
		var pts: PackedVector3Array = arena.rails[r_idx]["points"]
		for s in range(pts.size() - 1):
			var a := pts[s]
			var b := pts[s + 1]
			var da := (a - start).dot(forward)
			var db := (b - start).dot(forward)
			if absf(db - da) < 0.001:
				continue
			var t := (travel - da) / (db - da)
			if t < 0.0 or t > 1.0:
				continue
			var target := a.lerp(b, t) + Vector3(0.0, 0.08, 0.0)
			var rel := target - start
			var lateral := Vector3(rel.x, 0.0, rel.z).dot(hop_dir)
			if lateral < 0.6 or lateral > 14.0 or absf(rel.y) > 3.5:
				continue
			var tangent := (b - a).normalized()
			if absf(tangent.dot(forward)) < 0.45:
				continue
			var score := lateral + absf(rel.y) * 0.5
			if score < best_score:
				best_score = score
				best = {"index": r_idx, "position": target}
	return best

func _exit_grind(do_jump: bool, input_vec: Vector2) -> void:
	grind_boost_timer = 0.0
	_grind_rhythm_timer = 0.0
	var old_rail := grind_rail_idx
	var pts: PackedVector3Array = arena.rails[old_rail]["points"]
	var rail_tan := (pts[grind_seg_idx + 1] - pts[grind_seg_idx]).normalized() * float(grind_dir)
	var forward := Vector3(rail_tan.x, 0.0, rail_tan.z).normalized()
	var right := forward.cross(Vector3.UP).normalized()
	rail_ignore_timers[old_rail] = RAIL_REATTACH_TIME
	grind_cooldown = 0.0
	grind_rail_idx = -1
	_hop_active = false
	_hop_target = -1
	rail_hop_dir = 0.0
	velocity = rail_tan * grind_speed

	if do_jump:
		velocity.y = JUMP_VELOCITY * 0.96
		var wish := _wish_direction(input_vec)
		var lateral_input := wish.dot(right)
		if absf(input_vec.x) > 0.15 and absf(lateral_input) > 0.12:
			var side := signf(lateral_input)
			var hop_dir := right * side
			rail_hop_dir = side
			var target := _find_lateral_rail_target(hop_dir, forward)
			_hop_active = true
			_hop_time = 0.0
			_hop_duration = RAIL_HOP_TIME
			_hop_forward_speed = grind_speed
			var dt := 1.0 / float(Engine.physics_ticks_per_second)
			if not target.is_empty():
				_hop_target = int(target["index"])
				var rel: Vector3 = (target["position"] as Vector3) - global_position
				velocity = Vector3(rel.x, 0.0, rel.z) / RAIL_HOP_TIME
				# Compensate for semi-implicit integration so the arc meets the rail.
				velocity.y = (rel.y + 0.5 * RAIL_HOP_GRAVITY * RAIL_HOP_TIME * RAIL_HOP_TIME) / RAIL_HOP_TIME + 0.5 * RAIL_HOP_GRAVITY * dt
			else:
				velocity = forward * grind_speed + hop_dir * (9.5 * clampf(absf(lateral_input), 0.35, 1.0))
				velocity.y = 6.4
		elif absf(input_vec.x) > 0.15:
			# Camera may look across the rail; retain a predictable screen-side hop.
			var side := signf(input_vec.x)
			rail_hop_dir = side
			velocity = forward * grind_speed + right * side * 9.5
			velocity.y = 6.4
			_hop_active = true
			_hop_time = 0.0
			_hop_duration = RAIL_HOP_TIME
			_hop_forward_speed = grind_speed
	else:
		grind_speed = maxf(grind_speed, BOOST_SPEED)
		velocity = rail_tan * grind_speed
		velocity.y = 5.5

	horiz_speed = Vector2(velocity.x, velocity.z).length()
	grind_ended.emit()
	if do_jump:
		_launch_jump("GRIND", false)
		if absf(rail_hop_dir) > 0.0:
			_award_trick("RAIL HOP", 250, 180.0, 0.0, 0.26)
	else:
		_begin_air()
		coyote_timer = 0.0

func _wall_key(i: int) -> int:
	# Both faces of one billboard share a cooldown after kicking off.
	return i / 2

func _try_snap_wallride() -> bool:
	if arena == null:
		return false
	var center := global_position + Vector3(0.0, 0.95, 0.0)
	var fwd := Vector3(-sin(facing_yaw), 0.0, -cos(facing_yaw))
	for i in range(arena.wallride_walls.size()):
		if float(wall_ignore_timers.get(_wall_key(i), 0.0)) > 0.0:
			continue
		var w: Dictionary = arena.wallride_walls[i]
		var rel := center - (w["origin"] as Vector3)
		var dist_n := rel.dot(w["normal"])
		if dist_n < -0.2 or dist_n > WALLRIDE_SNAP_DIST:
			continue
		var u := rel.dot(w["right"])
		var v := rel.dot(w["up"])
		if absf(u) > (w["half_width"] as float) - 0.6 or absf(v) > (w["half_height"] as float) - 0.35:
			continue
		var along_dot := fwd.dot(w["right"])
		var carried := _hop_forward_speed if _hop_active else horiz_speed
		state = "WALLRIDE"
		wall_idx = i
		wall_dir = 1.0 if along_dot >= 0.0 else -1.0
		wall_u = u
		wall_v = clampf(v, -w["half_height"] + 0.8, w["half_height"] - 0.8)
		wall_speed = maxf(carried, WALLRIDE_MIN_SPEED)
		wall_ride_time = 0.0
		# Determine bank side (+1 right wall, -1 left wall)
		var ride_fwd := (w["right"] as Vector3) * wall_dir
		var ride_right := ride_fwd.cross(Vector3.UP).normalized()
		wall_side_sign = 1.0 if ride_right.dot(w["normal"]) < 0.0 else -1.0
		air_tricks_this_jump = 0
		trick_cooldown = 0.0
		_clear_flight_for_attachment()
		_place_on_wall(w, 0.0)
		wallride_started.emit(wall_side_sign, wall_speed)
		_award_trick("WALLRIDE", 300, 0.0, 0.0, 0.25)
		return true
	return false

func _place_on_wall(w: Dictionary, vertical_speed: float) -> void:
	var ride_fwd := (w["right"] as Vector3) * wall_dir
	var pos := (w["origin"] as Vector3) + (w["right"] as Vector3) * wall_u + (w["up"] as Vector3) * wall_v + (w["normal"] as Vector3) * WALLRIDE_OFFSET
	global_position = pos - Vector3(0.0, 0.85, 0.0)
	facing_yaw = atan2(-ride_fwd.x, -ride_fwd.z)
	horiz_speed = wall_speed
	velocity = ride_fwd * wall_speed + Vector3.UP * vertical_speed

func _step_wallride(delta: float, _input_vec: Vector2, want_trick: bool) -> void:
	var w: Dictionary = arena.wallride_walls[wall_idx]
	wall_speed = maxf(WALLRIDE_MIN_SPEED, maxf(wall_speed, BOOST_SPEED) if is_boosting else wall_speed)
	wall_u += wall_dir * wall_speed * delta
	wall_ride_time += delta
	# Subtle rise that eases into a level ride.
	var rise_phase := clampf(wall_ride_time / 0.50, 0.0, 1.0)
	var vertical_speed := 1.5 * (1.0 - rise_phase) * (1.0 - rise_phase)
	var old_v := wall_v
	wall_v = minf(wall_v + vertical_speed * delta, float(w["half_height"]) - 0.6)
	vertical_speed = (wall_v - old_v) / maxf(delta, 0.0001)
	boost_energy = minf(100.0, boost_energy + delta * 14.0)

	if absf(wall_u) >= (w["half_width"] as float) - 0.2:
		_exit_wallride(false)
		return

	_place_on_wall(w, vertical_speed)

	# Tricks chain while remaining attached to the wall.
	if want_trick and trick_cooldown <= 0.0:
		var t = _trick_at("WALLRIDE", wall_step)
		wall_step += 1
		trick_cooldown = TRICK_CHAIN_COOLDOWN
		wall_speed = maxf(wall_speed, minf(BOOST_SPEED, wall_speed + 1.0))
		_award_chain_trick(t[0], t[1], t[2], t[3], 0.34)

	if jump_buffer > 0.0:
		jump_buffer = 0.0
		_award_trick("WALLIE", 350, 180.0, 0.0, 0.26)
		_exit_wallride(true)

func _exit_wallride(do_jump: bool) -> void:
	var w: Dictionary = arena.wallride_walls[wall_idx]
	var ride_fwd := (w["right"] as Vector3) * wall_dir
	var normal: Vector3 = w["normal"]
	wall_ignore_timers[_wall_key(wall_idx)] = WALL_REATTACH_TIME
	wall_idx = -1
	wall_cooldown = 0.0
	var outward := 0.48 if do_jump else 0.25
	var exit_dir := (ride_fwd * sqrt(1.0 - outward * outward) + normal * outward).normalized()
	var exit_speed := maxf(wall_speed, WALLRIDE_MIN_SPEED) + (1.5 if do_jump else 0.0)
	velocity = exit_dir * exit_speed
	velocity.y = JUMP_VELOCITY * 0.90 if do_jump else 2.2
	facing_yaw = atan2(-exit_dir.x, -exit_dir.z)
	horiz_speed = exit_speed
	_wall_kick_timer = 0.32
	wallride_ended.emit()
	if do_jump:
		_launch_jump("WALLRIDE", true)
	else:
		_begin_air()
		coyote_timer = 0.0

func _check_boost_pads() -> void:
	if arena == null or state != "SKATE":
		return
	for pad in arena.boost_pads:
		var p: Vector3 = pad["position"]
		if Vector2(global_position.x - p.x, global_position.z - p.z).length() < (pad["radius"] as float):
			boost_energy = minf(100.0, boost_energy + 35.0)
			var fwd := Vector3(-sin(facing_yaw), 0.0, -cos(facing_yaw))
			velocity.x = fwd.x * BOOST_SPEED
			velocity.z = fwd.z * BOOST_SPEED
			horiz_speed = BOOST_SPEED

func _update_visuals_and_animation(delta: float) -> void:
	visual_root.rotation.y = facing_yaw + (PI if backwards else 0.0)

	# Wall contact banks the rig onto the wall. Tricks stay on the skeleton.
	var target_bank := 0.0
	if state == "WALLRIDE":
		target_bank = deg_to_rad(WALLRIDE_ANGLE) * wall_side_sign
	elif state == "POWER_POLE":
		target_bank = deg_to_rad(28.0) * _power_dir * (-1.0 if backwards else 1.0)
	elif state == "SKATE" and not is_braking:
		# Positive yaw turns left; positive local Z rotation banks the head left.
		var bank_speed := clampf(horiz_speed / CRUISE_SPEED, 0.0, 1.25)
		target_bank = steer_lean * deg_to_rad(24.0) * bank_speed
	if backwards and state in ["SKATE", "WALLRIDE"]:
		target_bank = -target_bank

	var spin_y := 0.0
	var spin_x := 0.0
	var spin_z := target_bank
	if trick_anim_timer > 0.0:
		trick_anim_timer = maxf(0.0, trick_anim_timer - delta)
		var posed := 1.0 - (trick_anim_timer / maxf(trick_anim_dur, 0.01))
		# Pose locks first, then the body turns around that frozen shape.
		var spin_p := 0.0
		if posed > 0.14:
			spin_p = clampf((posed - 0.14) / 0.68, 0.0, 1.0)
			spin_p = spin_p * spin_p * (3.0 - 2.0 * spin_p)
		if state == "AIR":
			spin_y = trick_spin_yaw * spin_p
			spin_x = trick_flip_pitch * spin_p
			var key := active_trick_name.to_upper()
			var flat := key.contains("CORKSCREW") or key.contains("FLATSPIN") or key.contains("MISTY") or key.contains("FLYING FISH")
			spin_z = deg_to_rad(76.0) * sin(spin_p * PI) if flat else 0.0
		if trick_anim_timer <= 0.0 and state == "AIR":
			trick_hold_y = wrapf(spin_y, -PI, PI)
			trick_hold_x = wrapf(spin_x, -PI, PI)
			trick_hold_z = wrapf(spin_z, -PI, PI)
			trick_recover = 0.12
	elif trick_recover > 0.0 and state == "AIR":
		trick_recover = maxf(0.0, trick_recover - delta)
		var k := trick_recover / 0.12
		spin_y = trick_hold_y * k
		spin_x = trick_hold_x * k
		spin_z = trick_hold_z * k
	else:
		spin_z = lerpf(model_holder.rotation.z, target_bank, clampf(delta * 18.0, 0.0, 1.0))

	if state == "WALLRIDE" and trick_anim_timer > 0.0 and active_trick_name not in ["WALLRIDE", "BOOST DASH"]:
		# Keep the skates flush to the wall while showing a chained wall trick.
		var wall_progress := 1.0 - trick_anim_timer / maxf(trick_anim_dur, 0.01)
		spin_y = deg_to_rad(18.0) * sin(wall_progress * TAU) * sin(wall_progress * PI)

	if state != "AIR" and trick_anim_timer > 0.0 and _visual_chain_step > 0:
		var chain_progress := 1.0 - trick_anim_timer / maxf(trick_anim_dur, 0.01)
		if _visual_chain_step == 3:
			var eased := chain_progress * chain_progress * (3.0 - 2.0 * chain_progress)
			spin_y = TAU * eased * (-1.0 if trick_spin_yaw < 0.0 else 1.0)
		elif state != "WALLRIDE":
			var amplitude := 22.0 if _visual_chain_step == 1 else 45.0
			spin_y = deg_to_rad(amplitude) * sin(chain_progress * TAU) * sin(chain_progress * PI)
	_finisher_pop_timer = maxf(0.0, _finisher_pop_timer - delta)
	model_holder.position.y = 0.32 * sin((1.0 - _finisher_pop_timer / 0.36) * PI) if _finisher_pop_timer > 0.0 else 0.0

	model_holder.rotation.z = spin_z
	model_holder.rotation.x = spin_x
	model_holder.rotation.y = spin_y

	_pole_launch_anim_timer = maxf(0.0, _pole_launch_anim_timer - delta)
	if state != "AIR":
		_pole_launch_anim_timer = 0.0
	if active_rider_idx < rider_animators.size():
		_pose_rider(rider_animators[active_rider_idx], delta)
	if state != "AIR" and horiz_speed > 0.3:
		var roll := horiz_speed / 0.034 * delta
		for wheel in skate_wheels:
			wheel.rotate_x(roll)

	# Grind sparks, wall sparks & skate trails
	grind_sparks.emitting = (state == "GRIND" or state == "WALLRIDE" or state == "POWER_POLE")
	var spark_intensity := clampf(horiz_speed / BOOST_SPEED, 0.35, 1.3)
	grind_sparks.initial_velocity_min = 3.5 + 2.0 * spark_intensity
	grind_sparks.initial_velocity_max = 7.0 + 4.0 * spark_intensity + (2.0 if is_boosting else 0.0)
	grind_sparks.speed_scale = 1.25 if is_boosting else 1.0
	boost_vfx.emitting = is_boosting
	var show_trails := (horiz_speed > 3.5 or state == "GRIND" or state == "WALLRIDE" or state == "POWER_POLE")
	for tr in skate_trails:
		tr.emitting = show_trails
		tr.speed_scale = 1.5 if state == "POWER_POLE" else (1.35 if is_boosting else 1.0)
	_update_power_trail(delta)

	# Rider swap burst ring animation
	if swap_ring_t > 0.0:
		swap_ring_t = maxf(0.0, swap_ring_t - delta)
		var prog := 1.0 - (swap_ring_t / 0.35)
		var sc := lerpf(0.4, 2.8, prog)
		swap_ring.scale = Vector3(sc, sc, sc)
		var rm := swap_ring.material_override as StandardMaterial3D
		rm.albedo_color.a = (1.0 - prog) * 0.9
		if swap_ring_t <= 0.0:
			swap_ring.visible = false

func _update_drop_shadow() -> void:
	if state == "WALLRIDE":
		drop_shadow.visible = false
		return
	drop_shadow.visible = true
	var space := get_world_3d().direct_space_state
	var from_pt := global_position + Vector3(0.0, 0.5, 0.0)
	var to_pt := global_position + Vector3(0.0, -18.0, 0.0)
	var query := PhysicsRayQueryParameters3D.create(from_pt, to_pt, 1)
	var hit := space.intersect_ray(query)
	var shadow_y := 0.025
	if not hit.is_empty():
		shadow_y = (hit["position"] as Vector3).y + 0.025
	drop_shadow.global_position = Vector3(global_position.x, shadow_y, global_position.z)
	var h_above := maxf(0.0, global_position.y - shadow_y)
	var s := clampf(1.0 - h_above * 0.075, 0.42, 1.0)
	drop_shadow.scale = Vector3(s, 1.0, s)

func _spring(current: Vector3, vel: Vector3, target: Vector3, omega: float, delta: float) -> Array:
	var x := current - target
	var b := vel + x * omega
	var e := exp(-omega * delta)
	return [target + (x + b * delta) * e, (vel - b * omega * delta) * e]

func _update_camera(delta: float) -> void:
	# Tight centered BRC/JSRF follow camera behind the rider's back
	if cam_orbit_idle > 0.0:
		cam_orbit_idle = maxf(0.0, cam_orbit_idle - delta)
	else:
		var align_rate := 5.8 if (horiz_speed > 1.5 or state == "GRIND" or state == "WALLRIDE") else 2.2
		if state == "POWER_POLE":
			align_rate = 0.65
		var diff := wrapf(facing_yaw - cam_yaw, -PI, PI)
		cam_yaw = wrapf(cam_yaw + diff * (1.0 - exp(-align_rate * delta)), -PI, PI)
		cam_pitch = lerpf(cam_pitch, -0.22, 1.0 - exp(-3.5 * delta))

	var desired_dist := 6.0 if is_boosting else 5.3
	_cam_dist = lerpf(_cam_dist, desired_dist, 1.0 - exp(-7.0 * delta))
	var cam_height := 2.15
	var offset := Vector3(
		sin(cam_yaw) * cos(cam_pitch) * _cam_dist,
		cam_height - sin(cam_pitch) * _cam_dist * 0.55,
		cos(cam_yaw) * cos(cam_pitch) * _cam_dist
	)
	var target_pos := global_position + offset
	target_pos.y = maxf(target_pos.y, 0.8)

	var rider_delta := global_position - _cam_prev_rider
	if not _cam_initialized or rider_delta.length() > 8.0:
		camera.global_position = target_pos
		_cam_velocity = Vector3.ZERO
		_cam_initialized = true
	else:
		# Carry the camera with horizontal travel; spring out vertical and orbit changes.
		camera.global_position += Vector3(rider_delta.x, rider_delta.y * 0.65, rider_delta.z)
		var spring := _spring(camera.global_position, _cam_velocity, target_pos, 16.0, delta)
		camera.global_position = spring[0]
		_cam_velocity = spring[1]
	_cam_prev_rider = global_position

	var look_target := global_position + Vector3(0.0, 1.25, 0.0)
	if camera.global_position.distance_squared_to(look_target) > 0.0001:
		camera.look_at(look_target, Vector3.UP)

	var target_roll := 0.0
	if state == "WALLRIDE":
		target_roll = deg_to_rad(4.0) * wall_side_sign
	elif state == "SKATE" and not is_braking:
		target_roll = deg_to_rad(2.8) * steer_lean * clampf(horiz_speed / CRUISE_SPEED, 0.0, 1.0)
	var roll_spring := _spring(Vector3(_cam_roll, 0.0, 0.0), Vector3(_cam_roll_velocity, 0.0, 0.0), Vector3(target_roll, 0.0, 0.0), 9.0, delta)
	_cam_roll = (roll_spring[0] as Vector3).x
	_cam_roll_velocity = (roll_spring[1] as Vector3).x
	camera.rotate_object_local(Vector3(0.0, 0.0, 1.0), _cam_roll)

	_cam_fov_kick = maxf(0.0, _cam_fov_kick - delta * 10.0)
	var speed_fov := 65.0 + 3.0 * clampf(horiz_speed / CRUISE_SPEED, 0.0, 1.0)
	var target_fov := speed_fov
	if state == "GRIND":
		target_fov = 71.0
	elif state == "WALLRIDE":
		target_fov = 72.0
	if is_boosting:
		target_fov = 77.0
	target_fov += _cam_fov_kick
	camera.fov = lerpf(camera.fov, target_fov, 1.0 - exp(-8.0 * delta))
