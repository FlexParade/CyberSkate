extends Node

# Drives real Skeleton3D bone rotations on full-quality Meshy riders (chrom, blaze, talia, volt)
# Verified bone hierarchy: root -> hips -> chest -> head, armL/forearmL/handL, armR/forearmR/handR,
# thighL/shinL/shoeL/toeL, thighR/shinR/shoeR/toeR (rest pose hangs down along -Y, facing -Z)

var skel: Skeleton3D
var bones: Dictionary = {}
var rest_rots: Dictionary = {}
var rest_hips_pos := Vector3(0.0, 0.82, 0.0)
var cur_rots: Dictionary = {}
var stride_phase := 0.0
var idle_phase := 0.0

const CANONICAL_BONES := [
	"root", "hips", "chest", "head",
	"armL", "forearmL", "handL",
	"armR", "forearmR", "handR",
	"thighL", "shinL", "shoeL", "toeL",
	"thighR", "shinR", "shoeR", "toeR",
	"coatBackL01", "coatBackR01", "coatFrontL01", "coatFrontR01",
]

func setup(skeleton: Skeleton3D) -> void:
	skel = skeleton
	bones.clear()
	rest_rots.clear()
	cur_rots.clear()
	if skel == null:
		return
	for bname in CANONICAL_BONES:
		var idx := skel.find_bone(bname)
		if idx >= 0:
			bones[bname] = idx
			var rq := skel.get_bone_rest(idx).basis.get_rotation_quaternion()
			rest_rots[bname] = rq
			cur_rots[bname] = rq
	if bones.has("hips"):
		rest_hips_pos = skel.get_bone_rest(bones["hips"]).origin

func _set_target(targets: Dictionary, bname: String, euler_deg: Vector3) -> void:
	if not bones.has(bname):
		return
	var q := Quaternion.from_euler(Vector3(deg_to_rad(euler_deg.x), deg_to_rad(euler_deg.y), deg_to_rad(euler_deg.z)))
	targets[bname] = rest_rots[bname] * q

func update_pose(
	delta: float,
	state: String,
	speed: float,
	max_cruise: float,
	steer_lean: float,
	is_boosting: bool,
	trick_name: String,
	trick_t: float,
	land_t: float,
	grind_variant: int
) -> void:
	if skel == null:
		return

	idle_phase += delta * 2.6
	var speed_norm := clampf(speed / maxf(max_cruise, 1.0), 0.0, 1.5)
	var stride_freq := lerpf(3.2, 8.8, clampf(speed_norm, 0.0, 1.3))
	if is_boosting:
		stride_freq *= 1.25
	if state == "SKATE":
		stride_phase += delta * stride_freq

	var targets: Dictionary = {}
	for bname in bones.keys():
		targets[bname] = rest_rots[bname]

	var hips_y_offset := 0.0
	var hips_z_offset := 0.0

	if state == "GRIND":
		var sway := sin(idle_phase * 2.4) * 8.0
		hips_y_offset = -0.14
		if grind_variant % 3 == 0:
			# Royale / Soul grind stance
			_set_target(targets, "hips", Vector3(-12, 22, sway * 0.4))
			_set_target(targets, "chest", Vector3(-16, -18, -sway * 0.5))
			_set_target(targets, "head", Vector3(12, -8, 0))
			_set_target(targets, "thighL", Vector3(38, 12, -16))
			_set_target(targets, "shinL", Vector3(-48, 0, 0))
			_set_target(targets, "shoeL", Vector3(16, 0, 0))
			_set_target(targets, "thighR", Vector3(-22, -14, 18))
			_set_target(targets, "shinR", Vector3(-36, 0, 0))
			_set_target(targets, "shoeR", Vector3(24, 0, 0))
			_set_target(targets, "armL", Vector3(18, 0, -58 + sway))
			_set_target(targets, "forearmL", Vector3(32, 0, 0))
			_set_target(targets, "armR", Vector3(-14, 0, 62 + sway))
			_set_target(targets, "forearmR", Vector3(28, 0, 0))
		elif grind_variant % 3 == 1:
			# Acid Soul / UFO crouched style
			hips_y_offset = -0.22
			_set_target(targets, "hips", Vector3(-18, -24, sway * 0.35))
			_set_target(targets, "chest", Vector3(-22, 22, -sway * 0.5))
			_set_target(targets, "head", Vector3(18, 6, 0))
			_set_target(targets, "thighL", Vector3(54, 0, -14))
			_set_target(targets, "shinL", Vector3(-68, 0, 0))
			_set_target(targets, "thighR", Vector3(18, 0, 22))
			_set_target(targets, "shinR", Vector3(-52, 0, 0))
			_set_target(targets, "armL", Vector3(45, 0, -48 + sway))
			_set_target(targets, "forearmL", Vector3(42, 0, 0))
			_set_target(targets, "armR", Vector3(-25, 0, 72 + sway))
			_set_target(targets, "forearmR", Vector3(22, 0, 0))
		else:
			# Unity Grind crossed-blade style
			_set_target(targets, "hips", Vector3(-14, 10, sway * 0.3))
			_set_target(targets, "chest", Vector3(-14, -10, -sway * 0.4))
			_set_target(targets, "thighL", Vector3(44, -10, 8))
			_set_target(targets, "shinL", Vector3(-56, 0, 0))
			_set_target(targets, "thighR", Vector3(26, 12, -6))
			_set_target(targets, "shinR", Vector3(-48, 0, 0))
			_set_target(targets, "armL", Vector3(25, 0, -70 + sway))
			_set_target(targets, "armR", Vector3(25, 0, 70 + sway))
			_set_target(targets, "forearmL", Vector3(20, 0, 0))
			_set_target(targets, "forearmR", Vector3(20, 0, 0))

	elif state == "WALLRIDE":
		hips_y_offset = -0.16
		_set_target(targets, "hips", Vector3(-14, 0, 0))
		_set_target(targets, "chest", Vector3(-20, 0, 0))
		_set_target(targets, "head", Vector3(16, 0, 0))
		_set_target(targets, "thighL", Vector3(42, 0, -10))
		_set_target(targets, "shinL", Vector3(-54, 0, 0))
		_set_target(targets, "thighR", Vector3(26, 0, 10))
		_set_target(targets, "shinR", Vector3(-44, 0, 0))
		_set_target(targets, "armL", Vector3(-18, 0, -55))
		_set_target(targets, "armR", Vector3(32, 0, 48))
		_set_target(targets, "forearmL", Vector3(35, 0, 0))
		_set_target(targets, "forearmR", Vector3(45, 0, 0))

	elif state == "AIR":
		if trick_t > 0.0:
			# Stylized mid-air grab / trick tuck
			hips_y_offset = -0.12
			_set_target(targets, "hips", Vector3(-18, 16, 0))
			_set_target(targets, "chest", Vector3(-24, -12, 0))
			_set_target(targets, "head", Vector3(16, 0, 0))
			_set_target(targets, "thighL", Vector3(68, 0, -14))
			_set_target(targets, "shinL", Vector3(-86, 0, 0))
			_set_target(targets, "thighR", Vector3(52, 0, 18))
			_set_target(targets, "shinR", Vector3(-78, 0, 0))
			_set_target(targets, "armL", Vector3(68, 18, -18))
			_set_target(targets, "forearmL", Vector3(38, 0, 0))
			_set_target(targets, "armR", Vector3(-24, 0, 74))
			_set_target(targets, "forearmR", Vector3(24, 0, 0))
		else:
			# Clean athletic jump tuck
			hips_y_offset = -0.06
			_set_target(targets, "hips", Vector3(-8, 0, steer_lean * 8.0))
			_set_target(targets, "chest", Vector3(-14, 0, 0))
			_set_target(targets, "head", Vector3(10, 0, 0))
			_set_target(targets, "thighL", Vector3(44, 0, -10))
			_set_target(targets, "shinL", Vector3(-62, 0, 0))
			_set_target(targets, "thighR", Vector3(30, 0, 10))
			_set_target(targets, "shinR", Vector3(-48, 0, 0))
			_set_target(targets, "armL", Vector3(26, 0, -44))
			_set_target(targets, "armR", Vector3(26, 0, 44))
			_set_target(targets, "forearmL", Vector3(38, 0, 0))
			_set_target(targets, "forearmR", Vector3(38, 0, 0))

	elif state == "SKATE" and speed > 0.65:
		var s := sin(stride_phase)
		var c := cos(stride_phase)
		var amp := clampf(speed_norm, 0.25, 1.15)
		var tuck := 1.0 if is_boosting else 0.0
		var lean_deg := steer_lean * 18.0
		hips_y_offset = -0.08 - tuck * 0.11 - absf(s) * 0.045 * amp
		_set_target(targets, "hips", Vector3(-10.0 - tuck * 12.0, s * 10.0 * amp, -lean_deg * 0.65))
		_set_target(targets, "chest", Vector3(-14.0 - tuck * 20.0, -s * 14.0 * amp, -lean_deg * 0.45))
		_set_target(targets, "head", Vector3(14.0 + tuck * 18.0, s * 4.0, lean_deg * 0.35))

		# Roller skate alternating push-out & knee drive
		var l_fwd := s * 34.0 * amp + 14.0
		var r_fwd := -s * 34.0 * amp + 14.0
		var l_out := maxf(-s, 0.0) * 18.0 * amp + 7.0
		var r_out := maxf(s, 0.0) * 18.0 * amp + 7.0
		_set_target(targets, "thighL", Vector3(l_fwd, 0.0, -l_out))
		_set_target(targets, "shinL", Vector3(-24.0 - maxf(c, 0.0) * 34.0 * amp - tuck * 14.0, 0.0, 0.0))
		_set_target(targets, "shoeL", Vector3(12.0, 0.0, 0.0))

		_set_target(targets, "thighR", Vector3(r_fwd, 0.0, r_out))
		_set_target(targets, "shinR", Vector3(-24.0 - maxf(-c, 0.0) * 34.0 * amp - tuck * 14.0, 0.0, 0.0))
		_set_target(targets, "shoeR", Vector3(12.0, 0.0, 0.0))

		# Counter-swinging arms (swept back in boost tuck)
		var arm_l_x := lerpf(-s * 42.0 * amp, -48.0, tuck)
		var arm_r_x := lerpf(s * 42.0 * amp, -48.0, tuck)
		_set_target(targets, "armL", Vector3(arm_l_x, 0.0, -18.0 - tuck * 10.0))
		_set_target(targets, "forearmL", Vector3(lerpf(42.0, 26.0, tuck), 0.0, 0.0))
		_set_target(targets, "armR", Vector3(arm_r_x, 0.0, 18.0 + tuck * 10.0))
		_set_target(targets, "forearmR", Vector3(lerpf(42.0, 26.0, tuck), 0.0, 0.0))

		if trick_t > 0.0:
			# Ground trick flare (Unity Spin / Crossover Hop / Cyber 360)
			_set_target(targets, "armL", Vector3(24.0, 0.0, -64.0))
			_set_target(targets, "armR", Vector3(24.0, 0.0, 64.0))

	else:
		# Athletic wide roller-skate idle stance with breathing
		var breath := sin(idle_phase)
		hips_y_offset = -0.045 + breath * 0.015
		_set_target(targets, "hips", Vector3(-4.0, 6.0, 0.0))
		_set_target(targets, "chest", Vector3(-5.0 + breath * 1.8, -6.0, 0.0))
		_set_target(targets, "head", Vector3(5.0, 4.0, 0.0))
		_set_target(targets, "thighL", Vector3(12.0, 6.0, -9.0))
		_set_target(targets, "shinL", Vector3(-20.0, 0.0, 0.0))
		_set_target(targets, "shoeL", Vector3(8.0, 0.0, 0.0))
		_set_target(targets, "thighR", Vector3(4.0, -8.0, 9.0))
		_set_target(targets, "shinR", Vector3(-16.0, 0.0, 0.0))
		_set_target(targets, "shoeR", Vector3(10.0, 0.0, 0.0))
		_set_target(targets, "armL", Vector3(6.0, 0.0, -16.0 - breath * 1.5))
		_set_target(targets, "forearmL", Vector3(24.0, 0.0, 0.0))
		_set_target(targets, "armR", Vector3(6.0, 0.0, 16.0 + breath * 1.5))
		_set_target(targets, "forearmR", Vector3(24.0, 0.0, 0.0))

	# Deliberate landing compression squash
	if land_t > 0.0:
		var squash := sin(clampf(land_t / 0.18, 0.0, 1.0) * PI)
		hips_y_offset -= squash * 0.14

	# Coat / jacket secondary flow behind movement
	var coat_back := clampf(speed_norm * 24.0, 0.0, 32.0)
	_set_target(targets, "coatBackL01", Vector3(-coat_back, 0.0, 0.0))
	_set_target(targets, "coatBackR01", Vector3(-coat_back, 0.0, 0.0))

	# Smooth quaternion slerp onto Skeleton3D
	var blend := clampf(delta * 16.0, 0.0, 1.0)
	for bname in bones.keys():
		var idx: int = bones[bname]
		var q_cur: Quaternion = cur_rots[bname]
		var q_tgt: Quaternion = targets[bname]
		var q_next := q_cur.slerp(q_tgt, blend)
		cur_rots[bname] = q_next
		skel.set_bone_pose_rotation(idx, q_next)

	if bones.has("hips"):
		var h_idx: int = bones["hips"]
		var cur_p := skel.get_bone_pose_position(h_idx)
		var tgt_p := rest_hips_pos + Vector3(0.0, hips_y_offset, hips_z_offset)
		skel.set_bone_pose_position(h_idx, cur_p.lerp(tgt_p, blend))
