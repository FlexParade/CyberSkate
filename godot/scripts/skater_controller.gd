extends CharacterBody3D

const AnimatorScript = preload("res://scripts/skater_animator.gd")

signal rider_changed(index: int, rider_data: Dictionary)
signal trick_performed(trick_name: String, points: int, combo_count: int, combo_score: int)
signal combo_banked(banked_points: int, total_score: int)

const RIDERS := [
	{
		"id": "chrom", "name": "CHROM", "path": "res://assets/models/characters/chrom.glb",
		"color": Color("#9B4DFF"), "spark": Color("#00E5FF"), "tagline": "Inline · Night Phantom"
	},
	{
		"id": "blaze", "name": "BLAZE", "path": "res://assets/models/characters/blaze.glb",
		"color": Color("#FFC21A"), "spark": Color("#FFE066"), "tagline": "Inline · Gold Spark"
	},
	{
		"id": "talia", "name": "TALIA", "path": "res://assets/models/characters/talia.glb",
		"color": Color("#2E8BFF"), "spark": Color("#7FC4FF"), "tagline": "Inline · Azure Flow"
	},
	{
		"id": "volt", "name": "VOLT", "path": "res://assets/models/characters/volt.glb",
		"color": Color("#29B6FF"), "spark": Color("#8FDCFF"), "tagline": "Inline · Cyber Surge"
	},
]

# BRC / JSRF Roller-Skating Physics Tuning (Roller Skates Only, Zero Bails)
const CRUISE_SPEED := 15.5
const BOOST_SPEED := 23.0
const ACCEL_BASE := 13.5
const BOOST_ACCEL := 26.0
const COAST_DECEL := 9.0
const BRAKE_DECEL := 26.0
const LATERAL_GRIP := 18.0
const TURN_LOW_SPEED := 11.0
const TURN_CRUISE := 6.0

# ~1.0s slightly floaty jump arc (~2.11m peak)
const JUMP_VELOCITY := 8.6
const GRAVITY := 17.5
const AIR_CONTROL := 12.0

# Rail & Wallride tuning
const RAIL_SNAP_DIST := 2.35
const RAIL_MIN_SPEED := 15.5
const WALLRIDE_SNAP_DIST := 2.2
const WALLRIDE_MIN_SPEED := 14.5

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

func set_arena(a: Node3D) -> void:
	arena = a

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
	_setup_flat_sensor()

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

func select_rider(idx: int, with_burst: bool = true) -> void:
	var clamped := posmod(idx, RIDERS.size())
	active_rider_idx = clamped
	for i in range(rider_nodes.size()):
		rider_nodes[i].visible = (i == active_rider_idx)
	var r: Dictionary = RIDERS[active_rider_idx]
	var col: Color = r["color"]
	for tr in skate_trails:
		var bm := tr.mesh as BoxMesh
		var m := bm.material as StandardMaterial3D
		m.albedo_color = Color(col.r, col.g, col.b, 0.85)
	if with_burst:
		swap_ring_t = 0.35
		swap_ring.visible = true
		swap_ring.scale = Vector3(0.4, 0.4, 0.4)
		var rm := swap_ring.material_override as StandardMaterial3D
		rm.albedo_color = Color(col.r, col.g, col.b, 0.95)
	emit_signal("rider_changed", active_rider_idx, r)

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

func _award_trick(t_name: String, base_pts: int, spin_deg: float, flip_deg: float, dur: float = 0.34) -> void:
	combo_count += 1
	var pts := base_pts * combo_count
	combo_score += pts
	combo_timer = 3.2
	boost_energy = minf(100.0, boost_energy + 18.0)
	active_trick_name = t_name
	trick_anim_timer = dur
	trick_anim_dur = dur
	trick_spin_yaw = deg_to_rad(spin_deg)
	trick_flip_pitch = deg_to_rad(flip_deg)
	trick_recover = 0.0
	emit_signal("trick_performed", t_name, pts, combo_count, combo_score)

func _bank_combo() -> void:
	if combo_score > 0:
		var banked := combo_score
		total_score += banked
		combo_score = 0
		combo_count = 0
		combo_timer = 0.0
		emit_signal("combo_banked", banked, total_score)

func _physics_process(delta: float) -> void:
	grind_cooldown = maxf(0.0, grind_cooldown - delta)
	wall_cooldown = maxf(0.0, wall_cooldown - delta)
	trick_cooldown = maxf(0.0, trick_cooldown - delta)
	land_timer = maxf(0.0, land_timer - delta)
	jump_buffer = maxf(0.0, jump_buffer - delta)

	if Input.is_action_just_pressed("jump"):
		jump_buffer = 0.14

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

	if want_y and state == "SKATE":
		backwards = not backwards
	elif want_y:
		want_trick = true
		backwards = not backwards

	if want_boost and (input_vec.length() > 0.1 or state == "GRIND" or state == "WALLRIDE"):
		is_boosting = true
		boost_energy = maxf(0.0, boost_energy - delta * 24.0)
		if not was_boosting:
			_award_trick("BOOST DASH", 150, 0.0, 0.0, 0.25)
	else:
		is_boosting = false
		boost_energy = minf(100.0, boost_energy + delta * 9.0)
	was_boosting = is_boosting

	match state:
		"GRIND":
			_step_grind(delta, input_vec, want_trick)
		"WALLRIDE":
			_step_wallride(delta, input_vec, want_trick)
		"POLE":
			_step_pole(delta)
		_:
			_step_skate_or_air(delta, input_vec, want_trick, want_grind)

	# Check ground boost pads
	_check_boost_pads()

	# Combo decay when skating on ground (ZERO BAILS: always banks cleanly!)
	if combo_count > 0:
		if state == "SKATE":
			combo_timer -= delta
			if combo_timer <= 0.0:
				_bank_combo()
		else:
			combo_timer = 3.2

	_update_visuals_and_animation(delta)
	_update_audio()
	_update_drop_shadow()
	_update_camera(delta)

func _step_skate_or_air(delta: float, input_vec: Vector2, want_trick: bool, want_grind: bool) -> void:
	var grounded := is_on_floor()
	_read_flat_ground()
	if grounded:
		air_time = 0.0
		if not was_on_floor:
			land_timer = 0.18
			air_tricks_this_jump = 0
			# ZERO BAILS: cleanly finish any mid-air spin on landing!
			trick_anim_timer = minf(trick_anim_timer, 0.05)
		coyote_timer = 0.12
		state = "SKATE"
	else:
		coyote_timer = maxf(0.0, coyote_timer - delta)
		state = "AIR"
		air_time += delta
	was_on_floor = grounded
	is_braking = false

	# Camera-relative movement direction
	var cam_fwd := Vector3(-sin(cam_yaw), 0.0, -cos(cam_yaw)).normalized()
	var cam_right := Vector3(cos(cam_yaw), 0.0, -sin(cam_yaw)).normalized()
	var wish_dir := (cam_right * input_vec.x - cam_fwd * input_vec.y)
	var has_input := wish_dir.length() > 0.12
	if has_input:
		wish_dir = wish_dir.normalized()

	var horiz_vel := Vector3(velocity.x, 0.0, velocity.z)
	var cur_speed := horiz_vel.length()

	if grounded:
		var target_max := BOOST_SPEED if is_boosting else CRUISE_SPEED
		if has_input:
			var wish_yaw := atan2(-wish_dir.x, -wish_dir.z)
			var speed_ratio := clampf(cur_speed / CRUISE_SPEED, 0.0, 1.0)
			var turn_rate := lerpf(TURN_LOW_SPEED, TURN_CRUISE, speed_ratio)
			var yaw_diff := wrapf(wish_yaw - facing_yaw, -PI, PI)
			# Reverse hockey-stop braking if pulling >135 deg backward at speed
			if absf(yaw_diff) > 1.3 and cur_speed > 5.0 and on_flat_ground and quick_left <= 0.0:
				quick_left = 0.22
			if quick_left > 0.0:
				quick_left = maxf(0.0, quick_left - delta)
				var step := clampf(yaw_diff, -16.0 * delta, 16.0 * delta)
				facing_yaw = wrapf(facing_yaw + step, -PI, PI)
				is_braking = true
				if absf(yaw_diff) < 0.45:
					quick_left = 0.0
					is_braking = false
			elif absf(yaw_diff) > 2.35 and cur_speed > 5.0 and on_flat_ground:
				cur_speed = maxf(0.0, cur_speed - BRAKE_DECEL * delta)
				steer_lean = lerpf(steer_lean, 0.0, delta * 14.0)
				is_braking = true
			else:
				var step := clampf(yaw_diff, -turn_rate * delta, turn_rate * delta)
				facing_yaw = wrapf(facing_yaw + step, -PI, PI)
				steer_lean = lerpf(steer_lean, clampf(yaw_diff * 1.4, -1.0, 1.0), delta * 10.0)
				var acc := BOOST_ACCEL if is_boosting else ACCEL_BASE
				if cur_speed < target_max:
					cur_speed = minf(target_max, cur_speed + acc * delta)
				else:
					# Smooth boost bleed-back
					cur_speed = maxf(target_max, cur_speed - 8.5 * delta)
			var fwd := Vector3(-sin(facing_yaw), 0.0, -cos(facing_yaw))
			# High lateral grip — no ice-rink sliding!
			horiz_vel = horiz_vel.lerp(fwd * cur_speed, clampf(LATERAL_GRIP * delta, 0.0, 1.0))
		else:
			cur_speed = maxf(0.0, cur_speed - (3.2 if shuffling else COAST_DECEL) * delta)
			var fwd := Vector3(-sin(facing_yaw), 0.0, -cos(facing_yaw))
			horiz_vel = fwd * cur_speed
			steer_lean = lerpf(steer_lean, 0.0, delta * 10.0)
	else:
		# Responsive air control
		if has_input:
			horiz_vel += wish_dir * AIR_CONTROL * delta
			var max_air := BOOST_SPEED if is_boosting else maxf(CRUISE_SPEED + 2.0, cur_speed)
			if horiz_vel.length() > max_air:
				horiz_vel = horiz_vel.normalized() * max_air
			var wish_yaw := atan2(-wish_dir.x, -wish_dir.z)
			var yaw_diff := wrapf(wish_yaw - facing_yaw, -PI, PI)
			facing_yaw = wrapf(facing_yaw + clampf(yaw_diff, -5.0 * delta, 5.0 * delta), -PI, PI)
			steer_lean = lerpf(steer_lean, clampf(yaw_diff, -1.0, 1.0), delta * 8.0)

	velocity.x = horiz_vel.x
	velocity.z = horiz_vel.z
	horiz_speed = horiz_vel.length()

	# Jump (coyote time + jump buffer)
	if Input.is_action_just_pressed("jump") and (coyote_timer > 0.0 or state == "GRIND" or state == "WALLRIDE" or state == "POLE"):
		jump_holding = true
		jump_hold = 0.0
	if jump_holding and (coyote_timer > 0.0 or state == "SKATE"):
		jump_hold += delta
		var released := Input.is_action_just_released("jump")
		if released or jump_hold >= 0.22:
			velocity.y = 5.6 if jump_hold < 0.12 else 9.2
			jump_holding = false
			coyote_timer = 0.0
			state = "AIR"
			was_on_floor = false
	elif jump_buffer > 0.0 and coyote_timer > 0.0:
		velocity.y = JUMP_VELOCITY
		jump_buffer = 0.0
		coyote_timer = 0.0
		state = "AIR"
		was_on_floor = false
	else:
		velocity.y -= GRAVITY * delta

	# Tricks (ground & air, rapid chainable, ZERO BAILS)
	if want_trick and trick_cooldown <= 0.0:
		if state == "AIR" and air_tricks_this_jump < 12:
			var t = AIR_TRICKS[air_step % AIR_TRICKS.size()]
			air_step += 1
			air_tricks_this_jump += 1
			var travel := absf(t[2]) + absf(t[3])
			# Original JSR hangs on the pose. Future still names the spin.
			var dur := 0.78 + travel / 1600.0
			trick_cooldown = dur * 0.7
			_award_trick(t[0], t[1], t[2], t[3], dur)
		elif state == "SKATE":
			var t = GROUND_TRICKS[ground_step % GROUND_TRICKS.size()]
			ground_step += 1
			trick_cooldown = 0.55
			_award_trick(t[0], t[1], t[2], t[3], 0.62)

	move_and_slide()

	# Magnetic rail snap (automatic when airborne/descending near rail, or manual E press)
	if grind_cooldown <= 0.0 and (not is_on_floor() or want_grind):
		if _try_snap_rail(want_grind):
			return

	# Instant ~90 deg wallride snap when airborne near any neon billboard
	if wall_cooldown <= 0.0 and not is_on_floor():
		if _try_snap_wallride():
			return
		if _try_snap_pole():
			return

func _try_snap_pole() -> bool:
	if arena == null or not ("poles" in arena):
		return false
	var best := -1
	var best_d := 0.85
	for i in range(arena.poles.size()):
		var p: Vector3 = arena.poles[i]["pos"]
		var d := Vector2(global_position.x - p.x, global_position.z - p.z).length()
		if d < best_d and global_position.y < float(arena.poles[i]["top"]):
			best = i
			best_d = d
	if best < 0:
		return false
	if jump_buffer > 0.05 and jump_buffer < 0.12:
		horiz_speed = maxf(horiz_speed * 1.35, BOOST_SPEED)
		velocity.y = 6.2
		return false
	state = "POLE"
	wall_idx = best
	wall_v = global_position.y
	wall_speed = maxf(horiz_speed, 8.0)
	return true

func _step_pole(delta: float) -> void:
	var pole: Dictionary = arena.poles[wall_idx]
	var top := float(pole["top"])
	wall_v += maxf(wall_speed, 8.0) * 0.5 * delta
	var base: Vector3 = pole["pos"]
	global_position = Vector3(base.x, minf(wall_v, top), base.z)
	if jump_buffer > 0.0 and wall_v < base.y + 1.2:
		jump_buffer = 0.0
		state = "AIR"
		velocity.y = 8.0
		wall_idx = -1
		return
	if jump_buffer > 0.0 or wall_v >= top:
		jump_buffer = 0.0
		state = "AIR"
		velocity.y = 7.0
		wall_idx = -1

func _try_snap_rail(force_from_ground: bool) -> bool:
	if arena == null:
		return false
	var best_dist := RAIL_SNAP_DIST if not force_from_ground else (RAIL_SNAP_DIST + 0.8)
	var best_rail := -1
	var best_seg := 0
	var best_t := 0.0
	var best_pt := Vector3.ZERO
	var best_tan := Vector3.FORWARD

	var feet := global_position + Vector3(0.0, 0.25, 0.0)
	for r_idx in range(arena.rails.size()):
		var pts: PackedVector3Array = arena.rails[r_idx]["points"]
		for s in range(pts.size() - 1):
			var a := pts[s]
			var b := pts[s + 1]
			var ab := b - a
			var ab_len_sq := ab.length_squared()
			if ab_len_sq < 0.001:
				continue
			var t := clampf((feet - a).dot(ab) / ab_len_sq, 0.0, 1.0)
			var proj := a + ab * t
			var d := feet.distance_to(proj)
			if d < best_dist:
				best_dist = d
				best_rail = r_idx
				best_seg = s
				best_t = t
				best_pt = proj
				best_tan = ab.normalized()

	if best_rail < 0:
		return false
	if jump_buffer > 0.0 and jump_buffer < 0.1 and not force_from_ground:
		horiz_speed = maxf(horiz_speed * 1.35, BOOST_SPEED)
		velocity.y = 6.2
		jump_buffer = 0.0
		return false

	state = "GRIND"
	grind_rail_idx = best_rail
	grind_seg_idx = best_seg
	grind_seg_t = best_t
	var fwd := Vector3(-sin(facing_yaw), 0.0, -cos(facing_yaw))
	grind_dir = 1 if fwd.dot(best_tan) >= 0.0 else -1
	grind_speed = maxf(horiz_speed, RAIL_MIN_SPEED)
	global_position = best_pt + Vector3(0.0, 0.08, 0.0)
	velocity = Vector3.ZERO
	air_tricks_this_jump = 0
	grind_variant += 1
	_award_trick("RAIL GRIND", 200, 0.0, 0.0, 0.25)
	return true

func _step_grind(delta: float, input_vec: Vector2, want_trick: bool) -> void:
	var pts: PackedVector3Array = arena.rails[grind_rail_idx]["points"]
	var target_spd := BOOST_SPEED + 1.0 if is_boosting else RAIL_MIN_SPEED
	grind_speed = lerpf(grind_speed, maxf(grind_speed, target_spd), delta * 6.0)
	if not is_boosting and grind_speed > RAIL_MIN_SPEED:
		grind_speed = maxf(RAIL_MIN_SPEED, grind_speed - 5.0 * delta)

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
				_exit_grind(false, input_vec)
				return
		elif grind_seg_t < 0.0:
			remaining = (-grind_seg_t) * seg_len
			if grind_seg_idx > 0:
				grind_seg_idx -= 1
				grind_seg_t = 1.0
			else:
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

	# Rail 3-step trick chain (+ speed kick!)
	if want_trick and trick_cooldown <= 0.0:
		var t = RAIL_TRICKS[rail_step % RAIL_TRICKS.size()]
		rail_step += 1
		grind_variant += 1
		trick_cooldown = 0.22
		grind_speed = minf(BOOST_SPEED, grind_speed + 2.5)
		_award_trick(t[0], t[1], t[2], t[3], 0.30)

	# Steered lateral rail-to-rail jump!
	if jump_buffer > 0.0:
		jump_buffer = 0.0
		_exit_grind(true, input_vec)

func _exit_grind(jumped: bool, input_vec: Vector2) -> void:
	var pts: PackedVector3Array = arena.rails[grind_rail_idx]["points"]
	var rail_tan := (pts[grind_seg_idx + 1] - pts[grind_seg_idx]).normalized() * float(grind_dir)
	state = "AIR"
	grind_rail_idx = -1
	grind_cooldown = 0.20
	velocity = rail_tan * grind_speed
	if jumped:
		velocity.y = JUMP_VELOCITY * 0.96
		# Lateral impulse for crisp rail-to-rail hops!
		if absf(input_vec.x) > 0.15:
			var cam_right := Vector3(cos(cam_yaw), 0.0, -sin(cam_yaw)).normalized()
			velocity += cam_right * input_vec.x * 9.5
			_award_trick("RAIL HOP", 250, 180.0, 0.0, 0.26)
	else:
		grind_speed = maxf(grind_speed, BOOST_SPEED)
		velocity = rail_tan * grind_speed
		velocity.y = 5.5

func _try_snap_wallride() -> bool:
	if arena == null:
		return false
	var center := global_position + Vector3(0.0, 0.95, 0.0)
	var fwd := Vector3(-sin(facing_yaw), 0.0, -cos(facing_yaw))
	for i in range(arena.wallride_walls.size()):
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
		state = "WALLRIDE"
		wall_idx = i
		wall_dir = 1.0 if along_dot >= 0.0 else -1.0
		wall_u = u
		wall_v = clampf(v, -w["half_height"] + 0.8, w["half_height"] - 0.8)
		wall_speed = maxf(horiz_speed, WALLRIDE_MIN_SPEED)
		# Determine bank side (+1 right wall, -1 left wall)
		var ride_fwd := (w["right"] as Vector3) * wall_dir
		var ride_right := ride_fwd.cross(Vector3.UP).normalized()
		wall_side_sign = 1.0 if ride_right.dot(w["normal"]) < 0.0 else -1.0
		air_tricks_this_jump = 0
		_award_trick("WALLRIDE", 300, 0.0, 0.0, 0.25)
		return true
	return false

func _step_wallride(delta: float, _input_vec: Vector2, want_trick: bool) -> void:
	var w: Dictionary = arena.wallride_walls[wall_idx]
	wall_speed = maxf(WALLRIDE_MIN_SPEED, BOOST_SPEED if is_boosting else wall_speed)
	wall_u += wall_dir * wall_speed * delta
	wall_v = maxf(wall_v - 0.25 * delta, -w["half_height"] + 0.6)
	boost_energy = minf(100.0, boost_energy + delta * 14.0)

	if absf(wall_u) >= (w["half_width"] as float) - 0.2:
		_exit_wallride(false)
		return

	var ride_fwd := (w["right"] as Vector3) * wall_dir
	var pos := (w["origin"] as Vector3) + (w["right"] as Vector3) * wall_u + (w["up"] as Vector3) * wall_v + (w["normal"] as Vector3) * 0.55
	global_position = pos - Vector3(0.0, 0.85, 0.0)
	facing_yaw = atan2(-ride_fwd.x, -ride_fwd.z)
	horiz_speed = wall_speed
	velocity = ride_fwd * wall_speed

	if want_trick and trick_cooldown <= 0.0:
		trick_cooldown = 0.28
		_award_trick("WALL FLIP", 550, 360.0, 360.0, 0.34)
		_exit_wallride(true)
		return

	if jump_buffer > 0.0:
		jump_buffer = 0.0
		_award_trick("WALLIE", 350, 180.0, 0.0, 0.26)
		_exit_wallride(true)

func _exit_wallride(jumped: bool) -> void:
	var w: Dictionary = arena.wallride_walls[wall_idx]
	var ride_fwd := (w["right"] as Vector3) * wall_dir
	state = "AIR"
	wall_idx = -1
	wall_cooldown = 0.35
	velocity = ride_fwd * wall_speed + (w["normal"] as Vector3) * (8.2 if jumped else 4.0)
	velocity.y = JUMP_VELOCITY * 0.95 if jumped else 2.2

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
		target_bank = deg_to_rad(84.0) * wall_side_sign
	elif state == "SKATE" and not is_braking:
		target_bank = -steer_lean * deg_to_rad(7.0)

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

	model_holder.rotation.z = spin_z
	model_holder.rotation.x = spin_x
	model_holder.rotation.y = spin_y

	if active_rider_idx < rider_animators.size():
		rider_animators[active_rider_idx].call(
			"update_pose", delta, state, horiz_speed, CRUISE_SPEED,
			steer_lean, is_boosting, active_trick_name, trick_anim_timer, land_timer, grind_variant,
			is_braking, on_flat_ground, air_time, wall_side_sign, backwards, shuffling
		)
	if state != "AIR" and horiz_speed > 0.3:
		var roll := horiz_speed / 0.034 * delta
		for wheel in skate_wheels:
			wheel.rotate_x(roll)

	# Grind sparks & skate trails
	grind_sparks.emitting = (state == "GRIND")
	var show_trails := (horiz_speed > 3.5 or state == "GRIND" or state == "WALLRIDE")
	for tr in skate_trails:
		tr.emitting = show_trails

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

func _update_camera(delta: float) -> void:
	# Tight centered BRC/JSRF follow camera behind the rider's back
	if cam_orbit_idle > 0.0:
		cam_orbit_idle = maxf(0.0, cam_orbit_idle - delta)
	else:
		var align_rate := 5.8 if (horiz_speed > 1.5 or state == "GRIND" or state == "WALLRIDE") else 2.2
		var diff := wrapf(facing_yaw - cam_yaw, -PI, PI)
		cam_yaw = wrapf(cam_yaw + diff * clampf(delta * align_rate, 0.0, 1.0), -PI, PI)
		cam_pitch = lerpf(cam_pitch, -0.22, clampf(delta * 3.5, 0.0, 1.0))

	var cam_dist := 5.3 if not is_boosting else 5.9
	var cam_height := 2.15
	var offset := Vector3(
		sin(cam_yaw) * cos(cam_pitch) * cam_dist,
		cam_height - sin(cam_pitch) * cam_dist * 0.55,
		cos(cam_yaw) * cos(cam_pitch) * cam_dist
	)
	var target_pos := global_position + offset
	target_pos.y = maxf(target_pos.y, 0.8)
	camera.global_position = camera.global_position.lerp(target_pos, clampf(delta * 14.0, 0.0, 1.0))
	var look_target := global_position + Vector3(0.0, 1.25, 0.0)
	camera.look_at(look_target, Vector3.UP)

	var target_fov := 76.0 if is_boosting else (69.0 if state == "GRIND" else 65.0)
	camera.fov = lerpf(camera.fov, target_fov, clampf(delta * 8.0, 0.0, 1.0))
