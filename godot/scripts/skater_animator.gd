extends Node

# One shared skate pose set for every rider.
# Clothes are driven only on coat* bones. Arms, hands, fingers and legs are separate.

var skel: Skeleton3D
var bones: Dictionary = {}
var rest_rots: Dictionary = {}
var cur_rots: Dictionary = {}
var rest_hips_pos := Vector3(0.0, 0.82, 0.0)
var stride_phase := 0.0
var idle_phase := 0.0
var cloth_swing := 0.0
var cloth_vel := 0.0
var last_key := ""
var blend_from_q: Dictionary = {}
var blend_t := 1.0
var hip_from := 0.0
var ankle_l := -1
var ankle_r := -1
var ground_y := 0.12
var face := Vector3(0.0, 0.0, 1.0)
var mixamo: Dictionary = {}
var mixamo_time := 0.0

const CORE := ["hips", "chest", "head"]
const TORSO := ["hips", "spine", "spine1", "chest", "head"]
const LEG_L := ["thighL", "shinL", "shoeL", "toeL"]
const LEG_R := ["thighR", "shinR", "shoeR", "toeR"]
const ARM_L := ["armL", "forearmL", "handL", "fingersL", "thumbL", "forearmTwistL"]
const ARM_R := ["armR", "forearmR", "handR", "fingersR", "thumbR", "forearmTwistR"]

# Rig Bench skeletons use these names. The pose set still speaks the old ones.
const RIG_ALIAS := {
	"hips": "Hips",
	"spine": "Spine",
	"spine1": "Spine1",
	"chest": "Spine2",
	"head": "Head",
	"thighL": "LeftUpLeg",
	"shinL": "LeftLeg",
	"footL": "LeftFoot",
	"toeL": "LeftToeBase",
	"thighR": "RightUpLeg",
	"shinR": "RightLeg",
	"footR": "RightFoot",
	"toeR": "RightToeBase",
	"armL": "LeftArm",
	"forearmL": "LeftForeArm",
	"handL": "LeftHand",
	"armR": "RightArm",
	"forearmR": "RightForeArm",
	"handR": "RightHand",
}

func setup(skeleton: Skeleton3D) -> void:
	skel = skeleton
	bones.clear()
	rest_rots.clear()
	cur_rots.clear()
	if skel == null:
		return
	for i in skel.get_bone_count():
		var bname := String(skel.get_bone_name(i))
		bones[bname] = i
		var rq: Quaternion = skel.get_bone_rest(i).basis.get_rotation_quaternion()
		rest_rots[bname] = rq
		cur_rots[bname] = rq
	if bones.has("LeftUpLeg") and not bones.has("thighL"):
		var mapped_bones := {}
		var mapped_rest := {}
		var mapped_cur := {}
		for pose_name in RIG_ALIAS:
			var src: String = RIG_ALIAS[pose_name]
			if not bones.has(src):
				continue
			mapped_bones[pose_name] = bones[src]
			mapped_rest[pose_name] = rest_rots[src]
			mapped_cur[pose_name] = cur_rots[src]
		for bname in bones.keys():
			if bname.begins_with("coat") or bname.begins_with("hair") or bname.begins_with("finger"):
				mapped_bones[bname] = bones[bname]
				mapped_rest[bname] = rest_rots[bname]
				mapped_cur[bname] = cur_rots[bname]
		bones = mapped_bones
		rest_rots = mapped_rest
		cur_rots = mapped_cur
	if bones.has("hips"):
		rest_hips_pos = skel.get_bone_rest(bones["hips"]).origin
	ankle_l = skel.find_bone("LeftFoot")
	ankle_r = skel.find_bone("RightFoot")
	var toe_l := skel.find_bone("LeftToeBase")
	if ankle_l >= 0:
		var ankle: Vector3 = skel.get_bone_global_pose(ankle_l).origin
		ground_y = ankle.y
		if toe_l >= 0:
			var fwd: Vector3 = skel.get_bone_global_pose(toe_l).origin - ankle
			fwd.y = 0.0
			if fwd.length() > 0.02:
				face = fwd.normalized()

func _put(pose: Dictionary, bname: String, deg: Vector3) -> void:
	if bones.has(bname):
		pose[bname] = deg

func _fill_fingers(pose: Dictionary, curl: float, spread: float) -> void:
	_put(pose, "fingersL", Vector3(curl, 0.0, spread))
	_put(pose, "fingersR", Vector3(curl, 0.0, -spread))
	_put(pose, "thumbL", Vector3(curl * 0.45, -12.0, spread * 0.4))
	_put(pose, "thumbR", Vector3(curl * 0.45, 12.0, -spread * 0.4))
	_put(pose, "handL", Vector3(curl * 0.15, 0.0, 0.0))
	_put(pose, "handR", Vector3(curl * 0.15, 0.0, 0.0))

func _fill_toes(pose: Dictionary, lift: float) -> void:
	_put(pose, "toeL", Vector3(lift, 0.0, 0.0))
	_put(pose, "toeR", Vector3(lift, 0.0, 0.0))
	_put(pose, "shoeL", Vector3(lift * 0.35, 0.0, 0.0))
	_put(pose, "shoeR", Vector3(lift * 0.35, 0.0, 0.0))

func _pose_idle(pose: Dictionary, _breath: float) -> void:
	# Fixed T. Arms straight out, legs straight, nothing cycling.
	_put(pose, "armL", Vector3(-90.0, 0.0, 0.0))
	_put(pose, "armR", Vector3(90.0, 0.0, 0.0))
	_put(pose, "forearmL", Vector3(0.0, 0.0, 0.0))
	_put(pose, "forearmR", Vector3(0.0, 0.0, 0.0))
	_fill_fingers(pose, 0.0, 0.0)

func _pose_stride(pose: Dictionary, s: float, amp: float, lean: float, tuck: float) -> void:
	# s = +1 right skate pushes back, left knee carries the glide.
	var push := s
	var chest_pitch := lerpf(-32.0, -42.0, amp)
	_put(pose, "hips", Vector3(-34.0 - tuck * 8.0, push * 14.0 * amp, push * 10.0 * amp - lean * 22.0))
	_put(pose, "chest", Vector3(chest_pitch, -push * 6.0 * amp, -lean * 24.0))
	_put(pose, "head", Vector3(10.0, push * 4.0, lean * 8.0))
	var l_push := maxf(-push, 0.0)
	var r_push := maxf(push, 0.0)
	# Glide knee stays under the chest. Push thigh sweeps back. The shin stays soft
	# so the foot can reach the ground instead of hanging in the air.
	_put(pose, "thighL", Vector3(lerpf(24.0, -34.0, l_push), push * 6.0, lerpf(-4.0, -18.0, l_push) - lean * 8.0))
	_put(pose, "shinL", Vector3(-lerpf(58.0, 26.0, l_push), 0.0, 0.0))
	_put(pose, "thighR", Vector3(lerpf(20.0, -34.0, r_push), -push * 6.0, lerpf(4.0, 18.0, r_push) - lean * 8.0))
	_put(pose, "shinR", Vector3(-lerpf(54.0, 26.0, r_push), 0.0, 0.0))
	_fill_toes(pose, lerpf(4.0, 10.0, amp))
	# Same side: the arm on the pushing leg reaches forward, the other trails.
	# Local Z negative is forward on both arms. Local X holds them slightly out.
	var swing := push * 64.0 * amp
	_put(pose, "armL", Vector3(-16.0, 0.0, swing))
	_put(pose, "armR", Vector3(16.0, 0.0, -swing))
	_put(pose, "forearmL", Vector3(34.0, 0.0, 0.0))
	_put(pose, "forearmR", Vector3(34.0, 0.0, 0.0))
	_fill_fingers(pose, 8.0, 2.0)

func _pose_cruise(pose: Dictionary, lean: float, tuck: float) -> void:
	_put(pose, "hips", Vector3(-30.0, 3.0, -lean * 26.0))
	_put(pose, "chest", Vector3(-24.0, -2.0, -lean * 18.0))
	_put(pose, "head", Vector3(8.0, 0.0, lean * 6.0))
	_put(pose, "thighL", Vector3(22.0, 2.0, -5.0))
	_put(pose, "shinL", Vector3(-36.0, 0.0, 0.0))
	_put(pose, "thighR", Vector3(16.0, -2.0, 5.0))
	_put(pose, "shinR", Vector3(-30.0, 0.0, 0.0))
	_put(pose, "armL", Vector3(-14.0, 0.0, 34.0 - maxf(lean, 0.0) * 10.0))
	_put(pose, "armR", Vector3(14.0, 0.0, 34.0 + minf(lean, 0.0) * 10.0))
	_put(pose, "forearmL", Vector3(20.0, 0.0, 0.0))
	_put(pose, "forearmR", Vector3(18.0, 0.0, 0.0))
	_fill_fingers(pose, 8.0, 3.0)
	_fill_toes(pose, 6.0)

func _pose_boost(pose: Dictionary, lean: float) -> void:
	# The hips carry one lean. The chest does not fold on top of it.
	_put(pose, "hips", Vector3(-50.0, 0.0, -lean * 20.0))
	_put(pose, "chest", Vector3(-4.0, 0.0, -lean * 6.0))
	_put(pose, "head", Vector3(6.0, 0.0, lean * 4.0))
	_put(pose, "thighL", Vector3(36.0, 2.0, -4.0))
	_put(pose, "shinL", Vector3(-46.0, 0.0, 0.0))
	_put(pose, "thighR", Vector3(32.0, -2.0, 4.0))
	_put(pose, "shinR", Vector3(-42.0, 0.0, 0.0))
	_put(pose, "armL", Vector3(-12.0, 0.0, 68.0))
	_put(pose, "armR", Vector3(12.0, 0.0, 68.0))
	_put(pose, "forearmL", Vector3(12.0, 0.0, 0.0))
	_put(pose, "forearmR", Vector3(12.0, 0.0, 0.0))
	_fill_fingers(pose, 6.0, 2.0)
	_fill_toes(pose, 6.0)

func _pose_hockey(pose: Dictionary) -> void:
	# Long leg out, deep knee under the body, both skates kept for the planter.
	_put(pose, "hips", Vector3(18.0, 8.0, 0.0))
	_put(pose, "chest", Vector3(10.0, -4.0, 0.0))
	_put(pose, "head", Vector3(-6.0, 0.0, 0.0))
	_put(pose, "thighL", Vector3(6.0, 48.0, -8.0))
	_put(pose, "shinL", Vector3(-14.0, 0.0, 0.0))
	_put(pose, "footL", Vector3(6.0, 0.0, 36.0))
	_put(pose, "thighR", Vector3(42.0, -8.0, 8.0))
	_put(pose, "shinR", Vector3(-70.0, 0.0, 0.0))
	_put(pose, "armL", Vector3(8.0, 0.0, -68.0))
	_put(pose, "armR", Vector3(8.0, 0.0, 68.0))
	_put(pose, "forearmL", Vector3(16.0, 0.0, 0.0))
	_put(pose, "forearmR", Vector3(16.0, 0.0, 0.0))
	_fill_fingers(pose, 6.0, 8.0)
	_fill_toes(pose, 4.0)

func _pose_crouch(pose: Dictionary) -> void:
	_put(pose, "hips", Vector3(-12.0, 0.0, 0.0))
	_put(pose, "chest", Vector3(-20.0, 0.0, 0.0))
	_put(pose, "head", Vector3(12.0, 0.0, 0.0))
	_put(pose, "thighL", Vector3(52.0, 0.0, -6.0))
	_put(pose, "shinL", Vector3(-78.0, 0.0, 0.0))
	_put(pose, "thighR", Vector3(48.0, 0.0, 6.0))
	_put(pose, "shinR", Vector3(-74.0, 0.0, 0.0))
	_put(pose, "armL", Vector3(20.0, 0.0, -28.0))
	_put(pose, "armR", Vector3(16.0, 0.0, 28.0))
	_fill_fingers(pose, 16.0, 2.0)

func _pose_air(pose: Dictionary, lean: float) -> void:
	_put(pose, "hips", Vector3(-8.0, 0.0, -lean * 10.0))
	_put(pose, "chest", Vector3(-16.0, 0.0, -lean * 14.0))
	_put(pose, "head", Vector3(10.0, 0.0, lean * 6.0))
	_put(pose, "thighL", Vector3(28.0, 0.0, -8.0))
	_put(pose, "shinL", Vector3(-36.0, 0.0, 0.0))
	_put(pose, "thighR", Vector3(18.0, 0.0, 10.0))
	_put(pose, "shinR", Vector3(-24.0, 0.0, 0.0))
	_put(pose, "armL", Vector3(-12.0, 0.0, -36.0))
	_put(pose, "armR", Vector3(-8.0, 0.0, 36.0))
	_put(pose, "forearmL", Vector3(16.0, 0.0, 0.0))
	_put(pose, "forearmR", Vector3(16.0, 0.0, 0.0))
	_fill_fingers(pose, 8.0, 6.0)
	_fill_toes(pose, 12.0)

func _pose_land(pose: Dictionary) -> void:
	_put(pose, "hips", Vector3(-8.0, 0.0, 0.0))
	_put(pose, "chest", Vector3(-28.0, 0.0, 0.0))
	_put(pose, "head", Vector3(16.0, 0.0, 0.0))
	_put(pose, "thighL", Vector3(68.0, 0.0, -10.0))
	_put(pose, "shinL", Vector3(-102.0, 0.0, 0.0))
	_put(pose, "thighR", Vector3(64.0, 0.0, 10.0))
	_put(pose, "shinR", Vector3(-98.0, 0.0, 0.0))
	_put(pose, "armL", Vector3(18.0, 0.0, -42.0))
	_put(pose, "armR", Vector3(18.0, 0.0, 42.0))
	_fill_fingers(pose, 12.0, 4.0)

func _pose_trick(pose: Dictionary, trick: String) -> void:
	var key := trick.to_upper()
	if key.contains("UNITY") or key.contains("CROSSOVER") or key.contains("SKATE CROSS"):
		_put(pose, "hips", Vector3(-10.0, 18.0, 0.0))
		_put(pose, "chest", Vector3(-14.0, -16.0, 0.0))
		_put(pose, "thighL", Vector3(36.0, 22.0, -8.0))
		_put(pose, "shinL", Vector3(-48.0, 0.0, 0.0))
		_put(pose, "thighR", Vector3(20.0, -28.0, 14.0))
		_put(pose, "shinR", Vector3(-30.0, 0.0, 0.0))
		_put(pose, "armL", Vector3(12.0, 0.0, -70.0))
		_put(pose, "armR", Vector3(8.0, 0.0, 64.0))
		_fill_fingers(pose, 10.0, 8.0)
	elif key.contains("CYBER"):
		_pose_cruise(pose, 0.0, 1.0)
	elif key.contains("FLYING FISH"):
		# Laid out over the front skate, both hands reaching.
		_put(pose, "hips", Vector3(-36.0, 0.0, 0.0))
		_put(pose, "chest", Vector3(-18.0, 0.0, 0.0))
		_put(pose, "head", Vector3(8.0, 0.0, 0.0))
		_put(pose, "thighL", Vector3(8.0, 0.0, -8.0))
		_put(pose, "shinL", Vector3(-14.0, 0.0, 0.0))
		_put(pose, "thighR", Vector3(-20.0, 0.0, 10.0))
		_put(pose, "shinR", Vector3(-8.0, 0.0, 0.0))
		_put(pose, "armL", Vector3(64.0, 0.0, -18.0))
		_put(pose, "armR", Vector3(64.0, 0.0, 18.0))
		_put(pose, "forearmL", Vector3(28.0, 0.0, 0.0))
		_put(pose, "forearmR", Vector3(28.0, 0.0, 0.0))
		_fill_fingers(pose, 48.0, 6.0)
	elif key.contains("CROSS ROCKET"):
		_put(pose, "hips", Vector3(-6.0, 0.0, 0.0))
		_put(pose, "chest", Vector3(-10.0, 14.0, 0.0))
		_put(pose, "thighL", Vector3(96.0, 26.0, -6.0))
		_put(pose, "shinL", Vector3(-130.0, 0.0, 0.0))
		_put(pose, "thighR", Vector3(96.0, -26.0, 6.0))
		_put(pose, "shinR", Vector3(-130.0, 0.0, 0.0))
		_put(pose, "armL", Vector3(58.0, 8.0, -10.0))
		_put(pose, "armR", Vector3(58.0, -8.0, 10.0))
		_put(pose, "forearmL", Vector3(72.0, 0.0, 0.0))
		_put(pose, "forearmR", Vector3(72.0, 0.0, 0.0))
		_fill_fingers(pose, 88.0, 0.0)
	elif key.contains("ROCKET"):
		# Both knees up, both hands on the skates.
		_put(pose, "chest", Vector3(-8.0, 0.0, 0.0))
		_put(pose, "thighL", Vector3(98.0, 0.0, -8.0))
		_put(pose, "shinL", Vector3(-128.0, 0.0, 0.0))
		_put(pose, "thighR", Vector3(98.0, 0.0, 8.0))
		_put(pose, "shinR", Vector3(-128.0, 0.0, 0.0))
		_put(pose, "armL", Vector3(62.0, 0.0, -8.0))
		_put(pose, "armR", Vector3(62.0, 0.0, 8.0))
		_put(pose, "forearmL", Vector3(76.0, 0.0, 0.0))
		_put(pose, "forearmR", Vector3(76.0, 0.0, 0.0))
		_fill_fingers(pose, 90.0, 0.0)
	elif key.contains("BUDNIK"):
		_put(pose, "chest", Vector3(-16.0, -8.0, 6.0))
		_put(pose, "thighL", Vector3(70.0, -18.0, -16.0))
		_put(pose, "shinL", Vector3(-40.0, 0.0, 0.0))
		_put(pose, "thighR", Vector3(10.0, 8.0, 14.0))
		_put(pose, "shinR", Vector3(-12.0, 0.0, 0.0))
		_put(pose, "armL", Vector3(64.0, -12.0, -20.0))
		_put(pose, "forearmL", Vector3(28.0, 0.0, 0.0))
		_put(pose, "armR", Vector3(-16.0, 0.0, 40.0))
		_put(pose, "fingersL", Vector3(32.0, 0.0, 0.0))
		_put(pose, "fingersR", Vector3(8.0, 0.0, -6.0))
	elif key.contains("NEAR MUTE"):
		_put(pose, "chest", Vector3(-12.0, 6.0, 0.0))
		_put(pose, "thighR", Vector3(48.0, -6.0, 8.0))
		_put(pose, "shinR", Vector3(-70.0, 0.0, 0.0))
		_put(pose, "thighL", Vector3(16.0, 4.0, -8.0))
		_put(pose, "shinL", Vector3(-18.0, 0.0, 0.0))
		_put(pose, "armR", Vector3(36.0, 8.0, 10.0))
		_put(pose, "forearmR", Vector3(24.0, 0.0, 0.0))
		_put(pose, "armL", Vector3(-8.0, 0.0, -28.0))
		_put(pose, "fingersR", Vector3(22.0, 0.0, 0.0))
	elif key.contains("SAFETY") and (key.contains("MUTE") or key.contains("BIO") or key.contains("CORK") or key.contains("FLAT")):
		_put(pose, "chest", Vector3(-14.0, 0.0, -8.0))
		_put(pose, "thighR", Vector3(72.0, 6.0, 16.0))
		_put(pose, "shinR", Vector3(-96.0, 0.0, 0.0))
		_put(pose, "thighL", Vector3(22.0, 0.0, -10.0))
		_put(pose, "shinL", Vector3(-20.0, 0.0, 0.0))
		_put(pose, "armR", Vector3(58.0, 0.0, 22.0))
		_put(pose, "forearmR", Vector3(34.0, 0.0, 0.0))
		_put(pose, "armL", Vector3(-18.0, 0.0, -46.0))
		_put(pose, "fingersR", Vector3(34.0, 0.0, 0.0))
		_put(pose, "fingersL", Vector3(8.0, 0.0, 6.0))
	elif key.contains("STALE JUDO") or (key.contains("JUDO") and not key.contains("BIO")):
		_put(pose, "chest", Vector3(8.0, -10.0, 0.0))
		_put(pose, "thighL", Vector3(92.0, 8.0, -14.0))
		_put(pose, "shinL", Vector3(-8.0, 0.0, 0.0))
		_put(pose, "thighR", Vector3(-20.0, 0.0, 12.0))
		_put(pose, "shinR", Vector3(-16.0, 0.0, 0.0))
		_put(pose, "armR", Vector3(-36.0, 12.0, 18.0))
		_put(pose, "forearmR", Vector3(30.0, 0.0, 0.0))
		_put(pose, "armL", Vector3(12.0, 0.0, -70.0))
		_put(pose, "fingersR", Vector3(20.0, 0.0, 0.0))
	elif key.contains("STALE MUTE") or key.contains("STALEFISH") or key.contains("STALE"):
		_put(pose, "chest", Vector3(12.0, 8.0, 0.0))
		_put(pose, "hips", Vector3(6.0, 0.0, 0.0))
		_put(pose, "thighR", Vector3(24.0, 10.0, 18.0))
		_put(pose, "shinR", Vector3(-70.0, 0.0, 0.0))
		_put(pose, "thighL", Vector3(36.0, -6.0, -8.0))
		_put(pose, "shinL", Vector3(-30.0, 0.0, 0.0))
		_put(pose, "armR", Vector3(-48.0, 16.0, 20.0))
		_put(pose, "forearmR", Vector3(62.0, 0.0, 0.0))
		_put(pose, "armL", Vector3(8.0, 0.0, -58.0))
		_put(pose, "fingersR", Vector3(86.0, 0.0, 0.0))
		_put(pose, "fingersL", Vector3(6.0, 0.0, 8.0))
	elif key.contains("METHOD"):
		# Arched back, back hand grabbing between the skates.
		_put(pose, "hips", Vector3(20.0, 0.0, 0.0))
		_put(pose, "chest", Vector3(26.0, -6.0, 6.0))
		_put(pose, "head", Vector3(-14.0, 0.0, 0.0))
		_put(pose, "thighR", Vector3(34.0, 8.0, 16.0))
		_put(pose, "shinR", Vector3(-78.0, 0.0, 0.0))
		_put(pose, "thighL", Vector3(22.0, 0.0, -10.0))
		_put(pose, "shinL", Vector3(-30.0, 0.0, 0.0))
		_put(pose, "armR", Vector3(-28.0, 14.0, 16.0))
		_put(pose, "forearmR", Vector3(70.0, 0.0, 0.0))
		_put(pose, "armL", Vector3(10.0, 0.0, -52.0))
		_put(pose, "fingersR", Vector3(88.0, 0.0, 0.0))
		_put(pose, "thumbR", Vector3(64.0, 0.0, 0.0))
		_put(pose, "fingersL", Vector3(8.0, 0.0, 8.0))
	elif key.contains("KARATE"):
		_put(pose, "chest", Vector3(-4.0, 10.0, -4.0))
		_put(pose, "head", Vector3(4.0, -6.0, 0.0))
		_put(pose, "thighL", Vector3(102.0, 8.0, -8.0))
		_put(pose, "shinL", Vector3(-8.0, 0.0, 0.0))
		_put(pose, "thighR", Vector3(-6.0, 0.0, 8.0))
		_put(pose, "shinR", Vector3(-12.0, 0.0, 0.0))
		_put(pose, "armL", Vector3(18.0, 16.0, -28.0))
		_put(pose, "forearmL", Vector3(64.0, 0.0, 0.0))
		_put(pose, "armR", Vector3(-6.0, -8.0, 20.0))
		_put(pose, "forearmR", Vector3(24.0, 0.0, 0.0))
		_fill_fingers(pose, 22.0, 4.0)
	elif key.contains("MUTE"):
		# Front knee up, front hand closed on that skate, back arm out.
		_put(pose, "chest", Vector3(-6.0, 8.0, 4.0))
		_put(pose, "head", Vector3(4.0, -4.0, 0.0))
		_put(pose, "thighL", Vector3(92.0, -8.0, -4.0))
		_put(pose, "shinL", Vector3(-124.0, 0.0, 0.0))
		_put(pose, "thighR", Vector3(14.0, 4.0, 8.0))
		_put(pose, "shinR", Vector3(-16.0, 0.0, 0.0))
		_put(pose, "armR", Vector3(42.0, 14.0, 12.0))
		_put(pose, "forearmR", Vector3(82.0, 0.0, 0.0))
		_put(pose, "armL", Vector3(-18.0, 0.0, -48.0))
		_put(pose, "forearmL", Vector3(16.0, 0.0, 0.0))
		_put(pose, "fingersR", Vector3(90.0, 0.0, 0.0))
		_put(pose, "thumbR", Vector3(70.0, 6.0, 0.0))
		_put(pose, "fingersL", Vector3(6.0, 0.0, 8.0))
	elif key.contains("SHIFTY"):
		_put(pose, "hips", Vector3(-6.0, 22.0, 14.0))
		_put(pose, "chest", Vector3(-10.0, -18.0, -12.0))
		_put(pose, "thighL", Vector3(18.0, 16.0, -20.0))
		_put(pose, "shinL", Vector3(-24.0, 0.0, 0.0))
		_put(pose, "thighR", Vector3(34.0, -20.0, 16.0))
		_put(pose, "shinR", Vector3(-20.0, 0.0, 0.0))
		_put(pose, "armL", Vector3(20.0, 0.0, -36.0))
		_put(pose, "armR", Vector3(-24.0, 0.0, 28.0))
		_fill_fingers(pose, 8.0, 6.0)
	elif key.contains("ABSTRACT"):
		_put(pose, "chest", Vector3(-12.0, 20.0, 10.0))
		_put(pose, "hips", Vector3(0.0, -14.0, 0.0))
		_put(pose, "thighR", Vector3(64.0, -24.0, 18.0))
		_put(pose, "shinR", Vector3(-36.0, 0.0, 0.0))
		_put(pose, "thighL", Vector3(8.0, 10.0, -6.0))
		_put(pose, "shinL", Vector3(-16.0, 0.0, 0.0))
		_put(pose, "armL", Vector3(18.0, -20.0, -48.0))
		_put(pose, "forearmL", Vector3(30.0, 0.0, 0.0))
		_put(pose, "armR", Vector3(-30.0, 10.0, 20.0))
		_fill_fingers(pose, 10.0, 4.0)
	elif key.contains("MISTY") or key.contains("CORKSCREW") or key.contains("FLATSPIN"):
		_put(pose, "chest", Vector3(-48.0, 0.0, 18.0))
		_put(pose, "hips", Vector3(-10.0, 0.0, 8.0))
		_put(pose, "thighL", Vector3(40.0, 0.0, -14.0))
		_put(pose, "shinL", Vector3(-48.0, 0.0, 0.0))
		_put(pose, "thighR", Vector3(24.0, 0.0, 12.0))
		_put(pose, "shinR", Vector3(-20.0, 0.0, 0.0))
		_put(pose, "armL", Vector3(10.0, 0.0, -70.0))
		_put(pose, "armR", Vector3(-20.0, 0.0, 24.0))
		_fill_fingers(pose, 8.0, 10.0)
	elif key.contains("LK"):
		_put(pose, "chest", Vector3(6.0, 4.0, 0.0))
		_put(pose, "thighR", Vector3(-28.0, 8.0, 14.0))
		_put(pose, "shinR", Vector3(-48.0, 0.0, 0.0))
		_put(pose, "thighL", Vector3(22.0, 0.0, -8.0))
		_put(pose, "shinL", Vector3(-18.0, 0.0, 0.0))
		_put(pose, "armR", Vector3(-58.0, 8.0, 16.0))
		_put(pose, "forearmR", Vector3(42.0, 0.0, 0.0))
		_put(pose, "armL", Vector3(4.0, 0.0, -36.0))
		_put(pose, "fingersR", Vector3(32.0, 0.0, 0.0))
		_put(pose, "fingersL", Vector3(8.0, 0.0, 4.0))
	elif key.contains("FRONTFLIP"):
		_put(pose, "chest", Vector3(-36.0, 0.0, 0.0))
		_put(pose, "thighL", Vector3(70.0, 0.0, -8.0))
		_put(pose, "shinL", Vector3(-100.0, 0.0, 0.0))
		_put(pose, "thighR", Vector3(70.0, 0.0, 8.0))
		_put(pose, "shinR", Vector3(-100.0, 0.0, 0.0))
		_put(pose, "armL", Vector3(30.0, 0.0, -16.0))
		_put(pose, "armR", Vector3(30.0, 0.0, 16.0))
		_fill_fingers(pose, 16.0, 0.0)
	else:
		_put(pose, "chest", Vector3(-20.0, 0.0, 0.0))
		_put(pose, "thighL", Vector3(48.0, 0.0, -8.0))
		_put(pose, "shinL", Vector3(-62.0, 0.0, 0.0))
		_put(pose, "thighR", Vector3(42.0, 0.0, 8.0))
		_put(pose, "shinR", Vector3(-56.0, 0.0, 0.0))
		_put(pose, "armL", Vector3(6.0, 0.0, -22.0))
		_put(pose, "armR", Vector3(6.0, 0.0, 22.0))
		_fill_fingers(pose, 12.0, 2.0)
	if key.contains("BACKFLIP") or key.contains("BIO"):
		_put(pose, "hips", Vector3(-24.0, 0.0, 0.0))
		_put(pose, "chest", Vector3(-42.0, pose.get("chest", Vector3.ZERO).y, pose.get("chest", Vector3.ZERO).z))
		_fill_toes(pose, 16.0)

func _pose_grind(pose: Dictionary, variant: int, sway: float) -> void:
	var v := posmod(variant, 6)
	if v == 0:
		# Soul: back foot locked, front knee up.
		_put(pose, "hips", Vector3(-8.0, 16.0, sway * 0.4))
		_put(pose, "chest", Vector3(-18.0, -12.0, -sway))
		_put(pose, "head", Vector3(10.0, -6.0, 0.0))
		_put(pose, "thighL", Vector3(18.0, 8.0, -6.0))
		_put(pose, "shinL", Vector3(-22.0, 0.0, 0.0))
		_put(pose, "thighR", Vector3(62.0, -10.0, 14.0))
		_put(pose, "shinR", Vector3(-88.0, 0.0, 0.0))
		_put(pose, "armL", Vector3(6.0, 0.0, -62.0))
		_put(pose, "armR", Vector3(-8.0, 0.0, 54.0))
	elif v == 1:
		# Royale: both knees, front foot angled across the rail.
		_put(pose, "hips", Vector3(-14.0, -10.0, sway * 0.3))
		_put(pose, "chest", Vector3(-20.0, 8.0, -sway))
		_put(pose, "thighL", Vector3(46.0, 14.0, -8.0))
		_put(pose, "shinL", Vector3(-58.0, 0.0, 0.0))
		_put(pose, "thighR", Vector3(28.0, -16.0, 12.0))
		_put(pose, "shinR", Vector3(-40.0, 0.0, 0.0))
		_put(pose, "armL", Vector3(8.0, 0.0, -48.0))
		_put(pose, "armR", Vector3(22.0, 0.0, 36.0))
	elif v == 2:
		_put(pose, "hips", Vector3(-6.0, 0.0, sway * 0.5))
		_put(pose, "chest", Vector3(-12.0, 0.0, -sway))
		_put(pose, "thighL", Vector3(24.0, 0.0, -4.0))
		_put(pose, "shinL", Vector3(-32.0, 0.0, 0.0))
		_put(pose, "thighR", Vector3(24.0, 0.0, 4.0))
		_put(pose, "shinR", Vector3(-32.0, 0.0, 0.0))
		_put(pose, "armL", Vector3(4.0, 0.0, -70.0))
		_put(pose, "armR", Vector3(4.0, 0.0, 70.0))
	elif v == 3:
		_put(pose, "chest", Vector3(-20.0, 6.0, 0.0))
		_put(pose, "thighL", Vector3(-16.0, 0.0, -8.0))
		_put(pose, "shinL", Vector3(-18.0, 0.0, 0.0))
		_put(pose, "thighR", Vector3(64.0, 0.0, 10.0))
		_put(pose, "shinR", Vector3(-100.0, 0.0, 0.0))
	elif v == 4:
		_put(pose, "hips", Vector3(18.0, 0.0, 10.0))
		_put(pose, "chest", Vector3(10.0, 0.0, 12.0))
		_put(pose, "thighL", Vector3(6.0, 0.0, -8.0))
		_put(pose, "shinL", Vector3(-14.0, 0.0, 0.0))
		_put(pose, "thighR", Vector3(6.0, 0.0, 8.0))
		_put(pose, "shinR", Vector3(-14.0, 0.0, 0.0))
	else:
		_put(pose, "hips", Vector3(18.0, 8.0, 0.0))
		_put(pose, "chest", Vector3(10.0, -4.0, 0.0))
		_put(pose, "thighL", Vector3(6.0, 0.0, -8.0))
		_put(pose, "shinL", Vector3(-14.0, 0.0, 0.0))
		_put(pose, "thighR", Vector3(42.0, 0.0, 8.0))
		_put(pose, "shinR", Vector3(-70.0, 0.0, 0.0))
		_put(pose, "armL", Vector3(8.0, 0.0, -68.0))
		_put(pose, "armR", Vector3(8.0, 0.0, 68.0))
	_put(pose, "head", Vector3(8.0, 0.0, 0.0))
	_fill_fingers(pose, 8.0, 8.0)
	_fill_toes(pose, 6.0)

func _pose_shuffle(pose: Dictionary) -> void:
	_put(pose, "hips", Vector3(-22.0, 0.0, 0.0))
	_put(pose, "chest", Vector3(-28.0, 0.0, 0.0))
	_put(pose, "thighL", Vector3(34.0, 0.0, -4.0))
	_put(pose, "shinL", Vector3(-74.0, 0.0, 0.0))
	_put(pose, "thighR", Vector3(34.0, 0.0, 4.0))
	_put(pose, "shinR", Vector3(-74.0, 0.0, 0.0))
	_put(pose, "armL", Vector3(6.0, 0.0, -10.0))
	_put(pose, "armR", Vector3(6.0, 0.0, 10.0))
	_fill_fingers(pose, 8.0, 2.0)

func _pose_pole(pose: Dictionary) -> void:
	_put(pose, "chest", Vector3(-12.0, 20.0, 0.0))
	_put(pose, "thighL", Vector3(60.0, 0.0, -10.0))
	_put(pose, "shinL", Vector3(-80.0, 0.0, 0.0))
	_put(pose, "thighR", Vector3(40.0, 0.0, 12.0))
	_put(pose, "shinR", Vector3(-50.0, 0.0, 0.0))
	_put(pose, "armL", Vector3(-20.0, 0.0, -80.0))
	_put(pose, "armR", Vector3(16.0, 0.0, 20.0))
	_fill_fingers(pose, 16.0, 4.0)

func _pose_wall(pose: Dictionary, side: float) -> void:
	_put(pose, "hips", Vector3(-16.0, 0.0, side * 18.0))
	_put(pose, "chest", Vector3(-28.0, 0.0, side * 22.0))
	_put(pose, "head", Vector3(12.0, 0.0, -side * 6.0))
	_put(pose, "thighL", Vector3(36.0, 0.0, -12.0))
	_put(pose, "shinL", Vector3(-48.0, 0.0, 0.0))
	_put(pose, "thighR", Vector3(22.0, 0.0, 12.0))
	_put(pose, "shinR", Vector3(-30.0, 0.0, 0.0))
	_put(pose, "armL", Vector3(-6.0, 0.0, -50.0))
	_put(pose, "armR", Vector3(18.0, 0.0, 42.0))
	_put(pose, "forearmL", Vector3(20.0, 0.0, 0.0))
	_put(pose, "forearmR", Vector3(28.0, 0.0, 0.0))
	_fill_fingers(pose, 8.0, 6.0)

func _fold_torso(pose: Dictionary) -> void:
	# The chest bone is only the upper spine. Share the lean down the column
	# so the waist bends with the shoulders instead of staying upright.
	if not pose.has("chest"):
		return
	var c: Vector3 = pose["chest"]
	_put(pose, "spine", Vector3(c.x * 0.34, c.y * 0.2, c.z * 0.4))
	_put(pose, "spine1", Vector3(c.x * 0.28, c.y * 0.16, c.z * 0.3))
	pose["chest"] = Vector3(c.x * 0.72, c.y, c.z * 0.62)

func _expand_fingers(pose: Dictionary) -> void:
	# The pose set still says "fingersL". Each finger is three bones, and -X closes them.
	var digits := ["Index", "Middle", "Ring", "Pinky"]
	for side in ["L", "R"]:
		var curl: Vector3 = pose.get("fingers" + side, Vector3.ZERO)
		var thumb: Vector3 = pose.get("thumb" + side, Vector3.ZERO)
		if curl == Vector3.ZERO and thumb == Vector3.ZERO:
			continue
		var amount := absf(curl.x)
		for digit in digits:
			var spread := 0.0
			if digit == "Index":
				spread = curl.z * 0.35
			elif digit == "Pinky":
				spread = -curl.z * 0.35
			for joint in [1, 2, 3]:
				var mul := 0.55 if joint == 1 else (0.9 if joint == 2 else 1.05)
				_put(pose, "finger%s%s0%d" % [digit, side, joint], Vector3(-amount * mul, spread, 0.0))
		var thumb_amt := absf(thumb.x) if absf(thumb.x) > 1.0 else amount * 0.7
		for joint in [1, 2, 3]:
			_put(pose, "fingerThumb%s0%d" % [side, joint], Vector3(-thumb_amt * (0.65 if joint == 1 else 0.95), 0.0, 0.0))

func _apply_cloth(pose: Dictionary, speed_norm: float, lean: float, tuck: float, braking: bool) -> void:
	var target := -clampf(speed_norm, 0.0, 1.4) * 32.0 - tuck * 24.0
	if braking:
		target = 16.0
	cloth_vel += (target - cloth_swing) * 0.18
	cloth_vel *= 0.82
	cloth_swing += cloth_vel
	var side := lean * 10.0
	var chain := [
		["coatBackL01", 1.0], ["coatBackL02", 1.35], ["coatBackL03", 1.7], ["coatBackL04", 2.05],
		["coatBackR01", 1.0], ["coatBackR02", 1.35], ["coatBackR03", 1.7], ["coatBackR04", 2.05],
		["coatFrontL01", 0.55], ["coatFrontL02", 0.8], ["coatFrontL03", 1.05],
		["coatFrontR01", 0.55], ["coatFrontR02", 0.8], ["coatFrontR03", 1.05],
	]
	for item in chain:
		var bname: String = item[0]
		var mul: float = item[1]
		var lat := side * mul
		if bname.contains("R"):
			lat = -lat * 0.15 + side * mul
		_put(pose, bname, Vector3(cloth_swing * mul * 0.85, 0.0, lat))
	_put(pose, "coatCollar01", Vector3(cloth_swing * 0.15, 0.0, side * 0.4))
	_put(pose, "hairFringe01", Vector3(cloth_swing * 0.35, 0.0, -side * 0.3))
	_put(pose, "hairFringe02", Vector3(cloth_swing * 0.55, 0.0, -side * 0.4))

func _play_mixamo(clip: String, t: float) -> bool:
	if mixamo.is_empty():
		var txt := FileAccess.get_file_as_string("res://assets/animations/mixamo_locomotion.json")
		if txt == "":
			return false
		var parsed = JSON.parse_string(txt)
		if typeof(parsed) != TYPE_DICTIONARY:
			return false
		mixamo = parsed
	if not mixamo.has(clip):
		return false
	var data: Dictionary = mixamo[clip]
	var frames: Array = data["frames"]
	if frames.is_empty():
		return false
	var fps := float(data["fps"])
	var n := frames.size()
	var x := fposmod(t * fps, float(n))
	var i0 := int(x) % n
	var i1 := (i0 + 1) % n
	var u := x - float(int(x))
	var f0: Dictionary = frames[i0]
	var f1: Dictionary = frames[i1]
	skel.reset_bone_poses()
	for bname in f0.keys():
		var idx := skel.find_bone(String(bname))
		if idx < 0 or not f1.has(bname):
			continue
		var a: Array = f0[bname]
		var b: Array = f1[bname]
		var q := Quaternion(float(a[0]), float(a[1]), float(a[2]), float(a[3])).slerp(
			Quaternion(float(b[0]), float(b[1]), float(b[2]), float(b[3])), u)
		skel.set_bone_pose_rotation(idx, q)
		for alias in RIG_ALIAS.keys():
			if RIG_ALIAS[alias] == String(bname) and cur_rots.has(alias):
				cur_rots[alias] = q
	return true

func _pose_quat(bname: String, deg: Vector3) -> Quaternion:
	# On this rig local Z pitches toward the toes. The pose numbers store that lean in X.
	if bname in TORSO:
		deg = Vector3(deg.z, deg.y, deg.x)
	return rest_rots[bname] * Quaternion.from_euler(Vector3(deg_to_rad(deg.x), deg_to_rad(deg.y), deg_to_rad(deg.z)))

func _is_cloth(bname: String) -> bool:
	return bname.begins_with("coat") or bname.begins_with("hair")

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
	grind_variant: int,
	is_braking: bool = false,
	on_flat: bool = true,
	air_time: float = 1.0,
	wall_side: float = 1.0,
	backwards: bool = false,
	shuffling: bool = false
) -> void:
	if skel == null:
		return
	idle_phase += delta * 2.4
	var speed_norm := clampf(speed / maxf(max_cruise, 1.0), 0.0, 1.6)
	var pushing := state == "SKATE" and speed > 1.2 and not is_braking and not is_boosting and speed_norm < 0.78
	if pushing:
		stride_phase += delta * lerpf(5.5, 8.2, speed_norm) * (-1.0 if backwards else 1.0)
	var pose: Dictionary = {}
	var tuck := 1.0 if is_boosting else 0.0
	var lean := steer_lean
	var key := state
	if is_braking and state == "SKATE":
		key = "HOCKEY"
		_pose_hockey(pose)
	elif shuffling and state == "SKATE":
		key = "SHUFFLE"
		_pose_shuffle(pose)
	elif land_t > 0.05 and state == "SKATE":
		key = "LAND"
		_pose_land(pose)
	elif state == "GRIND":
		key = "GRIND%d" % (grind_variant % 3)
		_pose_grind(pose, grind_variant, sin(idle_phase * 2.2) * 6.0)
	elif state == "WALLRIDE":
		key = "WALL"
		_pose_wall(pose, wall_side)
	elif state == "POLE":
		key = "POLE"
		_pose_pole(pose)
	elif state == "AIR":
		if trick_t > 0.0 and trick_name != "":
			key = "TRICK:" + trick_name
			_pose_trick(pose, trick_name)
		elif air_time < 0.09:
			key = "POP"
			_pose_crouch(pose)
		else:
			key = "AIR"
			_pose_air(pose, lean)
	elif state == "SKATE" and speed > 0.8:
		if is_boosting:
			key = "BOOST"
			_pose_boost(pose, lean)
		elif speed_norm >= 0.78 and absf(lean) < 0.55:
			key = "CRUISE"
			_pose_cruise(pose, lean, 0.0)
		else:
			key = "STRIDE"
			var amp := clampf(speed_norm * 1.15, 0.45, 1.0)
			if not on_flat:
				amp *= 0.85
			_pose_stride(pose, sin(stride_phase), amp, lean, 0.0)
	else:
		key = "IDLE"
		_pose_idle(pose, sin(idle_phase))
	if trick_t > 0.0 and state == "SKATE" and not is_braking:
		key = "GTRICK:" + trick_name
		_pose_trick(pose, trick_name)
	_apply_cloth(pose, speed_norm, lean, tuck, is_braking and state == "SKATE")
	_fold_torso(pose)
	_expand_fingers(pose)
	var targets := {}
	for bname in bones.keys():
		targets[bname] = _pose_quat(bname, pose.get(bname, Vector3.ZERO))
	if key != last_key:
		blend_from_q = cur_rots.duplicate(true)
		hip_from = skel.get_bone_pose_position(bones["hips"]).y - rest_hips_pos.y if bones.has("hips") else 0.0
		blend_t = 0.0
	var dur := 0.1 if (key.begins_with("TRICK") or key.begins_with("GTRICK") or key == "POP" or key == "HOCKEY") else 0.18
	blend_t = minf(1.0, blend_t + delta / dur)
	var w := blend_t * blend_t * (3.0 - 2.0 * blend_t)
	last_key = key
	for bname in bones.keys():
		var target: Quaternion = targets[bname]
		# Coat and hair already ease through the cloth spring. Blending them again makes the jacket swim.
		var nxt: Quaternion = target
		if not _is_cloth(bname):
			var src: Quaternion = blend_from_q.get(bname, cur_rots[bname])
			nxt = (src as Quaternion).slerp(target, w)
		cur_rots[bname] = nxt
		skel.set_bone_pose_rotation(bones[bname], nxt)
	if bones.has("hips"):
		var drop := 0.0
		if key == "LAND":
			drop = -0.12
		elif key == "POP" or key == "HOCKEY":
			drop = -0.08
		elif key == "BOOST":
			drop = -0.16
		elif key == "STRIDE":
			drop = -0.03
		var hip_y := lerpf(hip_from, drop, w)
		var hip_i: int = bones["hips"]
		skel.set_bone_pose_position(hip_i, rest_hips_pos + Vector3(0.0, hip_y, 0.0))
	# The foot plant rewrites the legs. Hold it until the crossfade is done
	# or the blend never shows up on the skates.
	if w >= 0.999 and key in ["IDLE", "STRIDE", "CRUISE", "BOOST", "HOCKEY", "LAND", "POP"]:
		skel.force_update_all_bone_transforms()
		_plant_feet()

func _plant_feet() -> void:
	if ankle_l < 0 or not bones.has("thighL"):
		return
	var side := face.cross(Vector3.UP)
	if side.length() < 0.01:
		side = Vector3.RIGHT
	else:
		side = side.normalized()
	_plant_leg("thighL", "shinL", ankle_l, side)
	_plant_leg("thighR", "shinR", ankle_r, -side)

func _plant_leg(thigh_name: String, shin_name: String, ankle: int, outward: Vector3) -> void:
	if ankle < 0 or not bones.has(thigh_name) or not bones.has(shin_name):
		return
	var thigh_i: int = bones[thigh_name]
	var shin_i: int = bones[shin_name]
	var a: Vector3 = skel.get_bone_global_pose(thigh_i).origin
	var b: Vector3 = skel.get_bone_global_pose(shin_i).origin
	var c: Vector3 = skel.get_bone_global_pose(ankle).origin
	var l1 := a.distance_to(b)
	var l2 := b.distance_to(c)
	if l1 < 0.02 or l2 < 0.02:
		return
	var target := Vector3(c.x, ground_y, c.z)
	var height := a.y - ground_y
	var max_r := l1 + l2 - 0.004
	var horiz_max := sqrt(maxf(0.0, max_r * max_r - height * height))
	var flat := Vector3(target.x - a.x, 0.0, target.z - a.z)
	if flat.length() > horiz_max:
		flat = flat.normalized() * horiz_max if flat.length() > 0.001 else Vector3.ZERO
		target = Vector3(a.x, ground_y, a.z) + flat
	var offset := target - a
	var dist := offset.length()
	if dist < 0.001:
		return
	var min_r := absf(l1 - l2) + 0.004
	var dc := clampf(dist, min_r, max_r)
	var dir := offset / dist
	var cos_a := clampf((l1 * l1 + dc * dc - l2 * l2) / (2.0 * l1 * dc), -1.0, 1.0)
	var sin_a := sqrt(maxf(0.0, 1.0 - cos_a * cos_a))
	var pole := target + face * 0.55 + Vector3.UP * 0.4 + outward * 0.18
	var up := pole - a
	up = up - dir * up.dot(dir)
	if up.length() < 0.0001:
		up = Vector3.UP
	up = up.normalized()
	var mid: Vector3 = a + dir * (l1 * cos_a) + up * (l1 * sin_a)
	var end: Vector3 = a + dir * dc
	_aim_bone(thigh_i, b - a, mid - a)
	skel.force_update_all_bone_transforms()
	b = skel.get_bone_global_pose(shin_i).origin
	c = skel.get_bone_global_pose(ankle).origin
	_aim_bone(shin_i, c - b, end - b)

func _aim_bone(bone_idx: int, current_dir: Vector3, want_dir: Vector3) -> void:
	if current_dir.length() < 0.0001 or want_dir.length() < 0.0001:
		return
	var dq := Quaternion(current_dir.normalized(), want_dir.normalized())
	var parent := skel.get_bone_parent(bone_idx)
	var parent_basis := Basis.IDENTITY
	if parent >= 0:
		parent_basis = skel.get_bone_global_pose(parent).basis
	var turned: Basis = Basis(dq) * skel.get_bone_global_pose(bone_idx).basis
	skel.set_bone_pose_rotation(bone_idx, (parent_basis.inverse() * turned).get_rotation_quaternion())
