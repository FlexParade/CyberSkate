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

# Additive fluidity layer. Offsets are expressed in the rider's rest frame so
# the four Rig Bench skeletons lean, carve and trail in the same directions.
var carve_lean := 0.0
var carve_vel := 0.0
var gaze_lean := 0.0
var gaze_vel := 0.0
var landing_absorb := 0.0
var landing_vel := 0.0
var cloth_side := 0.0
var cloth_side_vel := 0.0
var cloth_chain: Array[Vector2] = [Vector2.ZERO, Vector2.ZERO, Vector2.ZERO, Vector2.ZERO]
var cloth_side_chain: Array[Vector2] = [Vector2.ZERO, Vector2.ZERO, Vector2.ZERO, Vector2.ZERO]
var _polish_dt := 0.0
var _polish_ready := false
var _polish_forward := Vector3(0.0, 0.0, -1.0)
var _polish_right := Vector3(1.0, 0.0, 0.0)
var _polish_rest_global: Dictionary = {}
var _polish_wall_side := 1.0
var _weight_shift := 0.0
var _previous_key := ""

# JSRF+ poses. Channels: forward swing, left yaw, lateral movement toward the rider's left.
# All values are degrees in the rider frame; the existing quaternion crossfade applies them.
const JSRF_POSES := {
	"PUMP": {"drop": -0.09, "fingers": Vector2(12.0, 12.0), "bones": {"hips": Vector3(12.0, 0.0, 0.0), "spine": Vector3(8.0, 0.0, 0.0), "chest": Vector3(6.0, 0.0, 0.0), "head": Vector3(-12.0, 0.0, 0.0), "thighL": Vector3(42.0, 0.0, 6.0), "shinL": Vector3(-62.0, 0.0, 0.0), "thighR": Vector3(38.0, 0.0, -6.0), "shinR": Vector3(-58.0, 0.0, 0.0), "armL": Vector3(12.0, 0.0, 38.0), "forearmL": Vector3(24.0, 0.0, 0.0), "armR": Vector3(12.0, 0.0, -38.0), "forearmR": Vector3(24.0, 0.0, 0.0)}},
	"PRELOAD": {"drop": -0.18, "fingers": Vector2(22.0, 22.0), "bones": {"hips": Vector3(18.0, 0.0, 0.0), "spine": Vector3(16.0, 0.0, 0.0), "chest": Vector3(10.0, 0.0, 0.0), "head": Vector3(-24.0, 0.0, 0.0), "thighL": Vector3(72.0, 0.0, 8.0), "shinL": Vector3(-104.0, 0.0, 0.0), "thighR": Vector3(68.0, 0.0, -8.0), "shinR": Vector3(-100.0, 0.0, 0.0), "armL": Vector3(-38.0, 0.0, 22.0), "forearmL": Vector3(18.0, 0.0, 0.0), "armR": Vector3(-38.0, 0.0, -22.0), "forearmR": Vector3(18.0, 0.0, 0.0)}},
	"BOOST_DASH": {"drop": -0.19, "fingers": Vector2(65.0, 65.0), "bones": {"hips": Vector3(42.0, 0.0, 0.0), "spine": Vector3(18.0, 0.0, 0.0), "chest": Vector3(12.0, 0.0, 0.0), "head": Vector3(-48.0, 0.0, 0.0), "thighL": Vector3(62.0, 0.0, 4.0), "shinL": Vector3(-48.0, 0.0, 0.0), "thighR": Vector3(28.0, 0.0, -4.0), "shinR": Vector3(-36.0, 0.0, 0.0), "armL": Vector3(-112.0, 0.0, 12.0), "forearmL": Vector3(8.0, 0.0, 0.0), "armR": Vector3(-112.0, 0.0, -12.0), "forearmR": Vector3(8.0, 0.0, 0.0)}},
	"AIR_BOOST": {"drop": -0.05, "fingers": Vector2(70.0, 70.0), "bones": {"hips": Vector3(58.0, 0.0, 0.0), "spine": Vector3(16.0, 0.0, 0.0), "chest": Vector3(10.0, 0.0, 0.0), "head": Vector3(-55.0, 0.0, 0.0), "thighL": Vector3(100.0, 0.0, 5.0), "shinL": Vector3(-112.0, 0.0, 0.0), "thighR": Vector3(38.0, 0.0, -5.0), "shinR": Vector3(-18.0, 0.0, 0.0), "armL": Vector3(-135.0, 0.0, 10.0), "forearmL": Vector3(5.0, 0.0, 0.0), "armR": Vector3(-135.0, 0.0, -10.0), "forearmR": Vector3(5.0, 0.0, 0.0)}},
	"GROUND_COMBO_1": {"drop": -0.07, "fingers": Vector2(12.0, 18.0), "bones": {"hips": Vector3(10.0, 22.0, 0.0), "spine": Vector3(6.0, 12.0, 0.0), "chest": Vector3(4.0, 18.0, 0.0), "head": Vector3(-8.0, -20.0, 0.0), "thighL": Vector3(38.0, 0.0, 10.0), "shinL": Vector3(-52.0, 0.0, 0.0), "thighR": Vector3(-18.0, 0.0, -28.0), "shinR": Vector3(-30.0, 0.0, 0.0), "armL": Vector3(78.0, 0.0, 35.0), "forearmL": Vector3(20.0, 0.0, 0.0), "armR": Vector3(-30.0, 0.0, -48.0), "forearmR": Vector3(35.0, 0.0, 0.0)}},
	"GROUND_COMBO_2": {"drop": -0.12, "fingers": Vector2(18.0, 12.0), "bones": {"hips": Vector3(16.0, -24.0, 0.0), "spine": Vector3(8.0, -14.0, 0.0), "chest": Vector3(6.0, -20.0, 0.0), "head": Vector3(-12.0, 22.0, 0.0), "thighL": Vector3(-16.0, 0.0, 28.0), "shinL": Vector3(-28.0, 0.0, 0.0), "thighR": Vector3(58.0, 0.0, -8.0), "shinR": Vector3(-82.0, 0.0, 0.0), "armL": Vector3(-25.0, 0.0, 55.0), "forearmL": Vector3(40.0, 0.0, 0.0), "armR": Vector3(100.0, 0.0, -30.0), "forearmR": Vector3(15.0, 0.0, 0.0)}},
	"GROUND_COMBO_3": {"drop": -0.05, "fingers": Vector2(8.0, 8.0), "bones": {"hips": Vector3(4.0, 0.0, 0.0), "spine": Vector3(-6.0, 0.0, 0.0), "chest": Vector3(-8.0, 0.0, 0.0), "head": Vector3(4.0, 0.0, 0.0), "thighL": Vector3(82.0, 0.0, 12.0), "shinL": Vector3(-18.0, 0.0, 0.0), "thighR": Vector3(24.0, 0.0, -8.0), "shinR": Vector3(-48.0, 0.0, 0.0), "armL": Vector3(145.0, 0.0, 38.0), "forearmL": Vector3(12.0, 0.0, 0.0), "armR": Vector3(145.0, 0.0, -38.0), "forearmR": Vector3(12.0, 0.0, 0.0)}},
	"AIR_COMBO_1": {"drop": 0.0, "fingers": Vector2(90.0, 10.0), "bones": {"hips": Vector3(12.0, 12.0, 0.0), "spine": Vector3(18.0, 8.0, 0.0), "chest": Vector3(10.0, 0.0, 0.0), "head": Vector3(-16.0, 0.0, 0.0), "thighL": Vector3(100.0, 0.0, 8.0), "shinL": Vector3(-124.0, 0.0, 0.0), "thighR": Vector3(18.0, 0.0, -12.0), "shinR": Vector3(-30.0, 0.0, 0.0), "armL": Vector3(62.0, 0.0, 8.0), "forearmL": Vector3(38.0, 0.0, 0.0), "armR": Vector3(10.0, 0.0, -100.0), "forearmR": Vector3(12.0, 0.0, 0.0)}},
	"AIR_COMBO_2": {"drop": 0.0, "fingers": Vector2(10.0, 90.0), "bones": {"hips": Vector3(-8.0, -18.0, 0.0), "spine": Vector3(-12.0, -12.0, 0.0), "chest": Vector3(-10.0, -10.0, 0.0), "head": Vector3(12.0, 12.0, 0.0), "thighL": Vector3(12.0, 0.0, 32.0), "shinL": Vector3(-22.0, 0.0, 0.0), "thighR": Vector3(76.0, 0.0, -18.0), "shinR": Vector3(-118.0, 0.0, 0.0), "armL": Vector3(130.0, 0.0, 48.0), "forearmL": Vector3(18.0, 0.0, 0.0), "armR": Vector3(-28.0, 0.0, -28.0), "forearmR": Vector3(62.0, 0.0, 0.0)}},
	"AIR_COMBO_3": {"drop": 0.0, "fingers": Vector2(90.0, 90.0), "bones": {"hips": Vector3(20.0, 0.0, 0.0), "spine": Vector3(22.0, 0.0, 0.0), "chest": Vector3(12.0, 0.0, 0.0), "head": Vector3(-28.0, 0.0, 0.0), "thighL": Vector3(112.0, 0.0, 12.0), "shinL": Vector3(-132.0, 0.0, 0.0), "thighR": Vector3(108.0, 0.0, -12.0), "shinR": Vector3(-128.0, 0.0, 0.0), "armL": Vector3(72.0, 0.0, 18.0), "forearmL": Vector3(62.0, 0.0, 0.0), "armR": Vector3(72.0, 0.0, -18.0), "forearmR": Vector3(62.0, 0.0, 0.0)}},
	"GRIND_COMBO_1": {"drop": -0.06, "fingers": Vector2(10.0, 14.0), "bones": {"hips": Vector3(8.0, 18.0, 0.0), "spine": Vector3(8.0, 14.0, 0.0), "chest": Vector3(4.0, 12.0, 0.0), "head": Vector3(-10.0, -18.0, 0.0), "thighL": Vector3(28.0, 0.0, 4.0), "shinL": Vector3(-42.0, 0.0, 0.0), "thighR": Vector3(62.0, 0.0, -24.0), "shinR": Vector3(-88.0, 0.0, 0.0), "armL": Vector3(35.0, 0.0, 88.0), "forearmL": Vector3(12.0, 0.0, 0.0), "armR": Vector3(-20.0, 0.0, -65.0), "forearmR": Vector3(28.0, 0.0, 0.0)}},
	"GRIND_COMBO_2": {"drop": -0.08, "fingers": Vector2(14.0, 88.0), "bones": {"hips": Vector3(12.0, -20.0, 0.0), "spine": Vector3(14.0, -16.0, 0.0), "chest": Vector3(8.0, -12.0, 0.0), "head": Vector3(-16.0, 18.0, 0.0), "thighL": Vector3(58.0, 0.0, 26.0), "shinL": Vector3(-96.0, 0.0, 0.0), "thighR": Vector3(26.0, 0.0, -4.0), "shinR": Vector3(-40.0, 0.0, 0.0), "armL": Vector3(120.0, 0.0, 42.0), "forearmL": Vector3(20.0, 0.0, 0.0), "armR": Vector3(48.0, 0.0, -12.0), "forearmR": Vector3(48.0, 0.0, 0.0)}},
	"GRIND_COMBO_3": {"drop": -0.04, "fingers": Vector2(8.0, 8.0), "bones": {"hips": Vector3(-4.0, 0.0, 0.0), "spine": Vector3(-10.0, 0.0, 0.0), "chest": Vector3(-8.0, 28.0, 0.0), "head": Vector3(10.0, -16.0, 0.0), "thighL": Vector3(20.0, 0.0, 5.0), "shinL": Vector3(-32.0, 0.0, 0.0), "thighR": Vector3(-38.0, 0.0, -18.0), "shinR": Vector3(-62.0, 0.0, 0.0), "armL": Vector3(155.0, 0.0, 28.0), "forearmL": Vector3(10.0, 0.0, 0.0), "armR": Vector3(70.0, 0.0, -85.0), "forearmR": Vector3(10.0, 0.0, 0.0)}},
	"WALL_TRANSFER": {"drop": -0.02, "fingers": Vector2(12.0, 12.0), "bones": {"hips": Vector3(8.0, 0.0, -12.0), "spine": Vector3(6.0, 0.0, -8.0), "chest": Vector3(4.0, 0.0, -4.0), "head": Vector3(-8.0, 12.0, 10.0), "thighL": Vector3(64.0, 0.0, 12.0), "shinL": Vector3(-92.0, 0.0, 0.0), "thighR": Vector3(-12.0, 0.0, -38.0), "shinR": Vector3(-12.0, 0.0, 0.0), "armL": Vector3(65.0, 0.0, 62.0), "forearmL": Vector3(30.0, 0.0, 0.0), "armR": Vector3(-35.0, 0.0, -72.0), "forearmR": Vector3(15.0, 0.0, 0.0)}},
	"BILLBOARD_TRANSFER": {"drop": -0.02, "fingers": Vector2(8.0, 8.0), "bones": {"hips": Vector3(4.0, 24.0, -8.0), "spine": Vector3(2.0, 18.0, -6.0), "chest": Vector3(0.0, 16.0, 0.0), "head": Vector3(0.0, 18.0, 6.0), "thighL": Vector3(38.0, 0.0, 28.0), "shinL": Vector3(-64.0, 0.0, 0.0), "thighR": Vector3(-20.0, 0.0, -48.0), "shinR": Vector3(-18.0, 0.0, 0.0), "armL": Vector3(150.0, 0.0, 55.0), "forearmL": Vector3(18.0, 0.0, 0.0), "armR": Vector3(20.0, 0.0, -100.0), "forearmR": Vector3(12.0, 0.0, 0.0)}},
	"POLE_SPIRAL": {"drop": -0.04, "fingers": Vector2(92.0, 92.0), "bones": {"hips": Vector3(8.0, 28.0, 10.0), "spine": Vector3(4.0, 24.0, 6.0), "chest": Vector3(0.0, 20.0, 0.0), "head": Vector3(-6.0, 18.0, -8.0), "thighL": Vector3(62.0, 0.0, -8.0), "shinL": Vector3(-88.0, 0.0, 0.0), "thighR": Vector3(18.0, 0.0, 12.0), "shinR": Vector3(-52.0, 0.0, 0.0), "armL": Vector3(82.0, 0.0, -12.0), "forearmL": Vector3(62.0, 0.0, 0.0), "armR": Vector3(76.0, 0.0, 18.0), "forearmR": Vector3(70.0, 0.0, 0.0)}},
	"POLE_LAUNCH": {"drop": 0.02, "fingers": Vector2(18.0, 18.0), "bones": {"hips": Vector3(-4.0, 12.0, 0.0), "spine": Vector3(-6.0, 16.0, 0.0), "chest": Vector3(-4.0, 12.0, 0.0), "head": Vector3(8.0, 10.0, 0.0), "thighL": Vector3(8.0, 0.0, 3.0), "shinL": Vector3(-12.0, 0.0, 0.0), "thighR": Vector3(72.0, 0.0, -6.0), "shinR": Vector3(-110.0, 0.0, 0.0), "armL": Vector3(168.0, 0.0, 12.0), "forearmL": Vector3(8.0, 0.0, 0.0), "armR": Vector3(158.0, 0.0, -16.0), "forearmR": Vector3(12.0, 0.0, 0.0)}},
	"VERT_STALL": {"drop": -0.03, "fingers": Vector2(90.0, 8.0), "bones": {"hips": Vector3(-18.0, 0.0, 0.0), "spine": Vector3(-12.0, 0.0, 8.0), "chest": Vector3(-8.0, 0.0, 6.0), "head": Vector3(22.0, 0.0, 0.0), "thighL": Vector3(96.0, 0.0, 18.0), "shinL": Vector3(-118.0, 0.0, 0.0), "thighR": Vector3(48.0, 0.0, -38.0), "shinR": Vector3(-38.0, 0.0, 0.0), "armL": Vector3(65.0, 0.0, 12.0), "forearmL": Vector3(42.0, 0.0, 0.0), "armR": Vector3(140.0, 0.0, -62.0), "forearmR": Vector3(16.0, 0.0, 0.0)}},
	"VERT_TRANSFER": {"drop": 0.0, "fingers": Vector2(12.0, 86.0), "bones": {"hips": Vector3(22.0, -28.0, 0.0), "spine": Vector3(12.0, -18.0, 0.0), "chest": Vector3(6.0, -14.0, 0.0), "head": Vector3(-20.0, 24.0, 0.0), "thighL": Vector3(-22.0, 0.0, 24.0), "shinL": Vector3(-28.0, 0.0, 0.0), "thighR": Vector3(88.0, 0.0, -10.0), "shinR": Vector3(-108.0, 0.0, 0.0), "armL": Vector3(100.0, 0.0, 78.0), "forearmL": Vector3(14.0, 0.0, 0.0), "armR": Vector3(55.0, 0.0, -10.0), "forearmR": Vector3(45.0, 0.0, 0.0)}},
	"MANUAL": {"drop": -0.1, "fingers": Vector2(10.0, 10.0), "bones": {"hips": Vector3(-8.0, 0.0, 0.0), "spine": Vector3(8.0, 0.0, 0.0), "chest": Vector3(6.0, 0.0, 0.0), "head": Vector3(-4.0, 0.0, 0.0), "thighL": Vector3(30.0, 0.0, 5.0), "shinL": Vector3(-48.0, 0.0, 0.0), "thighR": Vector3(48.0, 0.0, -8.0), "shinR": Vector3(-30.0, 0.0, 0.0), "footL": Vector3(-18.0, 0.0, 0.0), "footR": Vector3(12.0, 0.0, 0.0), "armL": Vector3(28.0, 0.0, 72.0), "forearmL": Vector3(18.0, 0.0, 0.0), "armR": Vector3(-18.0, 0.0, -68.0), "forearmR": Vector3(22.0, 0.0, 0.0)}},
	"MANUAL_TOE": {"drop": -0.11, "fingers": Vector2(10.0, 10.0), "bones": {"hips": Vector3(18.0, 0.0, 0.0), "spine": Vector3(12.0, 0.0, 0.0), "chest": Vector3(6.0, 0.0, 0.0), "head": Vector3(-20.0, 0.0, 0.0), "thighL": Vector3(52.0, 0.0, 8.0), "shinL": Vector3(-38.0, 0.0, 0.0), "thighR": Vector3(38.0, 0.0, -5.0), "shinR": Vector3(-58.0, 0.0, 0.0), "footL": Vector3(-12.0, 0.0, 0.0), "footR": Vector3(20.0, 0.0, 0.0), "armL": Vector3(-12.0, 0.0, 64.0), "forearmL": Vector3(24.0, 0.0, 0.0), "armR": Vector3(32.0, 0.0, -70.0), "forearmR": Vector3(16.0, 0.0, 0.0)}},
	"CESS_SLIDE": {"drop": -0.15, "fingers": Vector2(8.0, 8.0), "bones": {"hips": Vector3(8.0, 38.0, 12.0), "spine": Vector3(8.0, -12.0, 4.0), "chest": Vector3(4.0, -18.0, 0.0), "head": Vector3(-10.0, -12.0, -8.0), "thighL": Vector3(38.0, 0.0, 30.0), "shinL": Vector3(-58.0, 0.0, 0.0), "thighR": Vector3(52.0, 0.0, -22.0), "shinR": Vector3(-78.0, 0.0, 0.0), "footL": Vector3(0.0, 0.0, 18.0), "footR": Vector3(0.0, 0.0, 18.0), "armL": Vector3(18.0, 0.0, 82.0), "forearmL": Vector3(16.0, 0.0, 0.0), "armR": Vector3(-12.0, 0.0, -42.0), "forearmR": Vector3(38.0, 0.0, 0.0)}},
}
const JSRF_ALIASES := {
	"SKATE_PUMP": "PUMP", "CROUCH_PRELOAD": "PRELOAD", "CROUCH": "PRELOAD",
	"GROUND_BOOST": "BOOST_DASH", "AIR_BOOST_BURST": "AIR_BOOST",
	"BILLBOARD_RIDE": "BILLBOARD_TRANSFER", "POWER_POLE": "POLE_SPIRAL",
	"VERTICAL_GRIND": "POLE_SPIRAL", "VERT": "VERT_STALL", "HALFPIPE": "VERT_STALL",
	"HEEL_MANUAL": "MANUAL", "TOE_MANUAL": "MANUAL_TOE", "CESSSLIDE": "CESS_SLIDE"
}

var jsrf_state := ""
var combo_step := 0
var _jsrf_time := 0.0
var _jsrf_last_physical := ""
var _jsrf_transfer := ""
var _jsrf_transfer_time := 0.0
var _jsrf_side := 1.0
var _combo_context := ""
var _combo_gap := 0.0
var _combo_prev_name := ""
var _combo_prev_t := 0.0
var _combo_active := false
var _burst_time := 10.0
var _was_boosting := false
var _pump_phase := 0.0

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
	var previous_skeleton: Skeleton3D = skel if is_instance_valid(skel) else null
	skel = skeleton
	_reset_polish()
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
	for bname in bones.keys():
		_polish_rest_global[bname] = skel.get_bone_global_rest(bones[bname]).basis.orthonormalized().get_rotation_quaternion()
	if bones.has("head"):
		var head_forward: Vector3 = (_polish_rest_global["head"] as Quaternion) * Vector3(0.0, 0.0, 1.0)
		head_forward.y = 0.0
		if skel.find_bone("LeftUpLeg") >= 0 and head_forward.length() > 0.1:
			_polish_forward = head_forward.normalized()
			_polish_right = _polish_forward.cross(Vector3.UP).normalized()
	var toe_l := skel.find_bone("LeftToeBase")
	if ankle_l >= 0:
		var ankle: Vector3 = skel.get_bone_global_pose(ankle_l).origin
		ground_y = ankle.y
		if toe_l >= 0:
			var fwd: Vector3 = skel.get_bone_global_pose(toe_l).origin - ankle
			fwd.y = 0.0
			if fwd.length() > 0.02:
				face = fwd.normalized()
	_setup_personality(previous_skeleton)
	_decorate_wheels()

func _put(pose: Dictionary, bname: String, deg: Vector3) -> void:
	if bones.has(bname):
		pose[bname] = deg
	elif bname in ["fingersL", "fingersR", "thumbL", "thumbR"]:
		# These are virtual controls for rigs with individual finger bones.
		var side := bname.substr(bname.length() - 1, 1)
		if bones.has("fingerIndex" + side + "01"):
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

func _spring(value: float, velocity: float, target: float, hz: float, dt: float) -> Vector2:
	# Exact critically damped spring: stable and independent of frame rate.
	if dt <= 0.0:
		return Vector2(value, velocity)
	var omega := TAU * hz
	var x := value - target
	var c := velocity + omega * x
	var decay := exp(-omega * dt)
	return Vector2(target + (x + c * dt) * decay, (velocity - omega * c * dt) * decay)

func _apply_cloth(pose: Dictionary, speed_norm: float, lean: float, tuck: float, braking: bool) -> void:
	var target := -clampf(speed_norm, 0.0, 1.4) * 20.0 - tuck * 10.0
	if braking:
		target = 10.0
	target -= landing_absorb * 4.0
	var root_spring := _spring(cloth_swing, cloth_vel, target, 3.2, _polish_dt)
	cloth_swing = clampf(root_spring.x, -40.0, 16.0)
	cloth_vel = root_spring.y
	var side_spring := _spring(cloth_side, cloth_side_vel, clampf(lean, -1.0, 1.0) * 6.0, 2.8, _polish_dt)
	cloth_side = side_spring.x
	cloth_side_vel = side_spring.y

	# Each lower segment follows the one above it, giving the hem a delayed settle.
	var prev := cloth_swing
	var prev_side := cloth_side
	for i in range(4):
		if i == 0:
			cloth_chain[i] = Vector2(cloth_swing, cloth_vel)
			cloth_side_chain[i] = Vector2(cloth_side, cloth_side_vel)
		else:
			cloth_chain[i] = _spring(cloth_chain[i].x, cloth_chain[i].y, prev, 3.6 - 0.25 * i, _polish_dt)
			cloth_side_chain[i] = _spring(cloth_side_chain[i].x, cloth_side_chain[i].y, prev_side, 3.4 - 0.25 * i, _polish_dt)
		prev = cloth_chain[i].x
		prev_side = cloth_side_chain[i].x

	for bname in bones.keys():
		var n := String(bname)
		if not _is_cloth(n):
			continue
		var seg := 0
		if n.ends_with("02"):
			seg = 1
		elif n.ends_with("03"):
			seg = 2
		elif n.ends_with("04"):
			seg = 3
		var amount := 0.65 if seg == 0 else 0.22
		if n.begins_with("coatFront"):
			amount *= 0.65
		elif n == "coatCollar01":
			amount = 0.12
		elif n.begins_with("hair"):
			amount = 0.30 if seg == 0 else 0.18
		# All panels trail in the same direction; no front/back or left/right shear.
		_put(pose, n, Vector3(cloth_chain[seg].x * amount, 0.0, cloth_side_chain[seg].x * amount))

func _reset_polish() -> void:
	carve_lean = 0.0
	carve_vel = 0.0
	gaze_lean = 0.0
	gaze_vel = 0.0
	landing_absorb = 0.0
	landing_vel = 0.0
	cloth_swing = 0.0
	cloth_vel = 0.0
	cloth_side = 0.0
	cloth_side_vel = 0.0
	cloth_chain = [Vector2.ZERO, Vector2.ZERO, Vector2.ZERO, Vector2.ZERO]
	cloth_side_chain = [Vector2.ZERO, Vector2.ZERO, Vector2.ZERO, Vector2.ZERO]
	_polish_ready = false
	_polish_rest_global.clear()
	_polish_forward = Vector3(0.0, 0.0, -1.0)
	_polish_right = Vector3(1.0, 0.0, 0.0)
	_weight_shift = 0.0
	_previous_key = ""
	jsrf_state = ""
	combo_step = 0
	_jsrf_time = 0.0
	_jsrf_last_physical = ""
	_jsrf_transfer = ""
	_jsrf_transfer_time = 0.0
	_jsrf_side = 1.0
	_combo_context = ""
	_combo_gap = 0.0
	_combo_prev_name = ""
	_combo_prev_t = 0.0
	_combo_active = false
	_burst_time = 10.0
	_was_boosting = false
	_pump_phase = 0.0
	last_key = ""
	blend_from_q.clear()
	blend_t = 1.0

func _is_flip_key(key: String) -> bool:
	var k := key.to_upper()
	return k.contains("BACKFLIP") or k.contains("FRONTFLIP") or k.contains("BIO")

func _transition_duration(key: String, previous: String) -> float:
	if key == "LAND" and _is_flip_key(previous):
		return 0.18
	if JSRF_POSES.has(key):
		if key in ["MANUAL", "MANUAL_TOE", "CESS_SLIDE", "PUMP"]:
			return 0.14
		if key in ["WALL_TRANSFER", "BILLBOARD_TRANSFER", "POLE_LAUNCH"]:
			return 0.06
		return 0.07
	if key.begins_with("GRIND") or key == "POP":
		return 0.06
	if key.begins_with("TRICK") or key.begins_with("GTRICK") or key == "WALL":
		return 0.07
	if key == "LAND" or key == "HOCKEY":
		return 0.08
	if previous == "LAND":
		# Character swaps prime the animator with a 0.20 s update.
		return 0.20
	if key == "BOOST" or key == "AIR":
		return 0.12
	return 0.15

func _transition_weight(t: float, key: String, previous: String) -> float:
	if key == "LAND" and _is_flip_key(previous):
		var f := clampf(t, 0.0, 1.0)
		return f * f * f * (f * (f * 6.0 - 15.0) + 10.0)
	var x := clampf(t, 0.0, 1.0)
	var smooth := x * x * (3.0 - 2.0 * x)
	if previous == "LAND" and key in ["IDLE", "STRIDE", "CRUISE", "BOOST", "SHUFFLE"]:
		return smooth
	var fast := key.begins_with("GRIND") or key.begins_with("TRICK") or key.begins_with("GTRICK") or key in ["POP", "WALL", "LAND", "HOCKEY", "BOOST"]
	if JSRF_POSES.has(key) and key not in ["MANUAL", "MANUAL_TOE", "CESS_SLIDE", "PUMP"]:
		fast = true
	if fast:
		# Respond immediately, then ease into the held silhouette.
		var ease_out := 1.0 - pow(1.0 - x, 2.0)
		return lerpf(smooth, ease_out, 0.55)
	return lerpf(smooth, 1.0 - pow(1.0 - x, 2.0), 0.25)

func _add_pose(pose: Dictionary, bname: String, offset: Vector3) -> void:
	if bones.has(bname):
		var current: Vector3 = pose.get(bname, Vector3.ZERO)
		pose[bname] = current + offset

func _polish_pose(pose: Dictionary, key: String, speed_norm: float, wall_side: float) -> void:
	var recovery := 0.0
	if key in ["IDLE", "STRIDE", "CRUISE", "BOOST", "SHUFFLE"]:
		recovery = landing_absorb
	if key == "LAND":
		# Both knees share the impact; never straighten the leading leg.
		_add_pose(pose, "thighL", Vector3(4.0, 0.0, 0.0))
		_add_pose(pose, "thighR", Vector3(6.0, 0.0, 0.0))
		_add_pose(pose, "shinL", Vector3(-4.0, 0.0, 0.0))
		_add_pose(pose, "shinR", Vector3(-6.0, 0.0, 0.0))
	elif recovery > 0.0001:
		for side in ["L", "R"]:
			_add_pose(pose, "thigh" + side, Vector3(22.0 * recovery, 0.0, 0.0))
			_add_pose(pose, "shin" + side, Vector3(-32.0 * recovery, 0.0, 0.0))

	if key in ["STRIDE", "CRUISE", "BOOST"]:
		var load := absf(carve_lean)
		for side in ["L", "R"]:
			_add_pose(pose, "thigh" + side, Vector3(5.0 * load, 0.0, 0.0))
			_add_pose(pose, "shin" + side, Vector3(-8.0 * load, 0.0, 0.0))
	if key == "STRIDE":
		var push := sin(stride_phase)
		# The gliding knee stays loaded while the opposite skate pushes outward.
		_add_pose(pose, "shinL", Vector3(-5.0 * maxf(push, 0.0), 0.0, 0.0))
		_add_pose(pose, "shinR", Vector3(-5.0 * maxf(-push, 0.0), 0.0, 0.0))
		_add_pose(pose, "forearmL", Vector3(6.0 * maxf(push, 0.0), 0.0, 0.0))
		_add_pose(pose, "forearmR", Vector3(6.0 * maxf(-push, 0.0), 0.0, 0.0))
	elif key == "AIR":
		var float_phase := sin(idle_phase * 1.5)
		_add_pose(pose, "thighL", Vector3(6.0 + 2.0 * float_phase, 0.0, 0.0))
		_add_pose(pose, "shinL", Vector3(-8.0 - 2.0 * float_phase, 0.0, 0.0))
		_add_pose(pose, "thighR", Vector3(4.0 - 2.0 * float_phase, 0.0, 0.0))
		_add_pose(pose, "shinR", Vector3(-6.0 + 2.0 * float_phase, 0.0, 0.0))
	elif key == "WALL":
		_add_pose(pose, "thighL", Vector3(6.0, 0.0, 0.0))
		_add_pose(pose, "shinL", Vector3(-10.0, 0.0, 0.0))
		_add_pose(pose, "thighR", Vector3(8.0, 0.0, 0.0))
		_add_pose(pose, "shinR", Vector3(-12.0, 0.0, 0.0))
	elif key.begins_with("GRIND"):
		var balance := sin(idle_phase * 2.2)
		_add_pose(pose, "forearmL", Vector3(18.0 + balance * 5.0, 0.0, 0.0))
		_add_pose(pose, "forearmR", Vector3(18.0 - balance * 5.0, 0.0, 0.0))

	# Keep the authored grab closure and complete the opposing thumb grip.
	if key != "IDLE":
		for side in ["L", "R"]:
			var sign_side := 1.0 if side == "L" else -1.0
			if not pose.has("fingers" + side):
				_put(pose, "fingers" + side, Vector3(10.0, 0.0, 4.0 * sign_side))
			var curl: Vector3 = pose.get("fingers" + side, Vector3.ZERO)
			if absf(curl.x) >= 40.0 and not pose.has("thumb" + side):
				_put(pose, "thumb" + side, Vector3(absf(curl.x) * 0.78, -12.0 * sign_side, 0.0))
			elif absf(curl.x) < 40.0 and not pose.has("hand" + side):
				_put(pose, "hand" + side, Vector3(3.0 * sin(idle_phase + sign_side), 0.0, 0.0))

func _offset_target(targets: Dictionary, bname: String, axis: Vector3, degrees: float) -> void:
	if not targets.has(bname) or not _polish_rest_global.has(bname) or absf(degrees) < 0.00001:
		return
	var global_rest: Quaternion = _polish_rest_global[bname]
	var local_axis := (global_rest.inverse() * axis).normalized()
	var rest: Quaternion = rest_rots[bname]
	var offset := Quaternion(local_axis, deg_to_rad(degrees))
	targets[bname] = (rest * offset * rest.inverse() * (targets[bname] as Quaternion)).normalized()

func _polish_targets(targets: Dictionary, pose: Dictionary, key: String, speed_norm: float, wall_side: float) -> void:
	var pitch_axis := _polish_right
	var bank_axis := -_polish_forward
	var forward := 0.0
	var bank := 0.0
	match key:
		"STRIDE":
			forward = 5.0 + 3.0 * clampf(speed_norm / 0.78, 0.0, 1.0)
			bank = carve_lean * 12.0
		"CRUISE":
			forward = 5.0
			bank = carve_lean * 14.0
		"BOOST":
			forward = 8.0
			bank = carve_lean * 10.0
		"AIR":
			forward = 2.0
			bank = carve_lean * 5.0
		"LAND":
			forward = 3.0
		"WALL":
			forward = 3.0
			bank = -wall_side * 3.0
		"HOCKEY":
			forward = -3.0
	if key.begins_with("GRIND"):
		forward = 4.0
		bank = sin(idle_phase * 2.2) * 2.5
	if key in ["STRIDE", "CRUISE", "BOOST", "SHUFFLE"]:
		forward += landing_absorb * 6.0

	# Distribute forward lean through the spine, leaving the skate cycle intact.
	_offset_target(targets, "spine", pitch_axis, -forward * 0.45)
	_offset_target(targets, "spine1", pitch_axis, -forward * 0.30)
	_offset_target(targets, "chest", pitch_axis, -forward * 0.25)

	if key == "STRIDE":
		# Transfer weight over the gliding skate and counter-rotate the shoulders.
		var sway := sin(stride_phase) * 3.0
		_offset_target(targets, "hips", bank_axis, sway)
		_offset_target(targets, "chest", bank_axis, -sway * 0.6)

	_offset_target(targets, "hips", bank_axis, bank * 0.35)
	_offset_target(targets, "spine", bank_axis, bank * 0.30)
	_offset_target(targets, "chest", bank_axis, bank * 0.35)

	if key != "IDLE":
		var look := gaze_lean
		if key.begins_with("TRICK") or key.begins_with("GTRICK"):
			look *= 0.35
		if key == "WALL":
			look = -wall_side * 0.45
		_offset_target(targets, "head", Vector3.UP, look * 20.0)
		_offset_target(targets, "head", bank_axis, -bank * 0.45)
		_offset_target(targets, "head", pitch_axis, forward * 0.55)

	if key in ["STRIDE", "CRUISE", "BOOST", "HOCKEY", "LAND"]:
		var edge := carve_lean * 14.0
		for side in ["L", "R"]:
			var foot: String = "foot" + side if bones.has("foot" + side) else "shoe" + side
			var foot_edge := edge
			if key == "HOCKEY":
				foot_edge = 16.0 if side == "L" else -16.0
			elif key == "STRIDE":
				var push := sin(stride_phase)
				if side == "L":
					foot_edge -= 8.0 * maxf(-push, 0.0)
				else:
					foot_edge += 8.0 * maxf(push, 0.0)
			_offset_target(targets, foot, bank_axis, clampf(foot_edge, -22.0, 22.0))

	# Replace only the cloth targets with coherent character-space trailing.
	for bname in bones.keys():
		var n := String(bname)
		if _is_cloth(n) and pose.has(n):
			var d: Vector3 = pose[n]
			targets[n] = rest_rots[n]
			_offset_target(targets, n, pitch_axis, d.x)
			_offset_target(targets, n, bank_axis, d.z)
	_apply_jsrf_targets(targets, key)
	if jsrf_state != "":
		# Keep coat panels hanging and trailing naturally when the new poses pitch the hips.
		var authored: Dictionary = JSRF_POSES[jsrf_state]["bones"]
		var hip_angles: Vector3 = authored.get("hips", Vector3.ZERO)
		for bname in bones.keys():
			var n := String(bname)
			if n.begins_with("coat") and n.ends_with("01"):
				_semantic_offset(targets, n, Vector3(hip_angles.x * 0.75, 0.0, 0.0))

func _canonical_jsrf(value: String, context: String = "") -> String:
	var n := value.to_upper().replace(" ", "_").replace("-", "_")
	if JSRF_ALIASES.has(n):
		return String(JSRF_ALIASES[n])
	if JSRF_POSES.has(n):
		return n
	if n.begins_with("COMBO_") and n.length() == 6:
		var step := int(n.substr(5, 1))
		if step >= 1 and step <= 3:
			var prefix := "AIR"
			if context == "SKATE":
				prefix = "GROUND"
			elif context == "GRIND":
				prefix = "GRIND"
			return "%s_COMBO_%d" % [prefix, step]
	return ""

func _is_attachment_bone(n: String) -> bool:
	var low := n.to_lower()
	return low.begins_with("socket") or low.contains("socket_") or low.begins_with("wheel") or low.contains("_wheel") or low.begins_with("trail")

func _select_jsrf(state: String, key: String, trick_name: String, trick_t: float, is_boosting: bool, wall_side: float, speed_norm: float, on_flat: bool) -> String:
	var dt := _polish_dt
	var trick := trick_name.to_upper()
	var active_trick := trick_t > 0.0 and trick_name != ""
	if is_boosting and not _was_boosting:
		_burst_time = 0.0
	else:
		_burst_time += dt
	_was_boosting = is_boosting
	_pump_phase += dt * lerpf(5.0, 8.0, clampf(speed_norm, 0.0, 1.0))

	if state == "WALLRIDE":
		_jsrf_side = -1.0 if wall_side < 0.0 else 1.0
	if state == "AIR" and _jsrf_last_physical == "WALLRIDE":
		_jsrf_transfer = "WALL_TRANSFER"
		_jsrf_transfer_time = 0.30
	elif state == "AIR" and _jsrf_last_physical == "POLE":
		_jsrf_transfer = "POLE_LAUNCH"
		_jsrf_transfer_time = 0.34
	else:
		_jsrf_transfer_time = maxf(0.0, _jsrf_transfer_time - dt)
	if state != "AIR":
		_jsrf_transfer_time = 0.0
	_jsrf_last_physical = state

	var context := state
	var combo_trick := active_trick and trick not in ["BOOST DASH", "RAIL GRIND", "WALLRIDE", "WALLIE", "WALL FLIP", "RAIL HOP"]
	if combo_trick and state in ["SKATE", "AIR", "GRIND"]:
		var fresh := not _combo_active or trick_name != _combo_prev_name or trick_t > _combo_prev_t + 0.0001
		if fresh:
			if _combo_context != context or _combo_gap > 0.85:
				combo_step = 0
			combo_step = combo_step % 3 + 1
			_combo_context = context
		_combo_gap = 0.0
		_combo_active = true
	else:
		_combo_active = false
		_combo_gap += dt
		if _combo_gap > 0.85:
			combo_step = 0
			_combo_context = ""
	_combo_prev_name = trick_name
	_combo_prev_t = trick_t

	var selected := _canonical_jsrf(state, state)
	if selected == "" and active_trick:
		selected = _canonical_jsrf(trick_name, state)
		if selected != "" and state == "SKATE" and key == "HOCKEY":
			selected = ""
	if selected == "":
		if active_trick and trick == "BOOST DASH":
			if state == "AIR":
				selected = "AIR_BOOST"
			elif state == "SKATE" and key != "HOCKEY" and key != "LAND":
				selected = "BOOST_DASH"
		elif state == "AIR" and _jsrf_transfer_time > 0.0 and (not active_trick or trick in ["WALLIE", "WALL FLIP"]):
			selected = _jsrf_transfer
		elif state == "AIR" and active_trick and trick == "WALLIE":
			selected = "WALL_TRANSFER"
		elif state == "AIR" and is_boosting and not active_trick:
			selected = "AIR_BOOST"
		elif state == "POLE":
			selected = "POLE_SPIRAL"
		elif state == "GRIND" and combo_trick:
			selected = "GRIND_COMBO_%d" % maxi(combo_step, 1)
		elif state == "SKATE" and key == "CRUISE" and not on_flat:
			selected = "PUMP"
	if selected != jsrf_state:
		_jsrf_time = 0.0
	else:
		_jsrf_time += dt
	jsrf_state = selected
	return selected

func _semantic_axis(bname: String, channel: int) -> Vector3:
	var upward := bname in TORSO
	var left := -_polish_right
	if channel == 0:
		return (Vector3.UP if upward else Vector3.DOWN).cross(_polish_forward).normalized()
	if channel == 1:
		return _polish_forward.cross(left).normalized()
	return (Vector3.UP if upward else Vector3.DOWN).cross(left).normalized()

func _semantic_offset(targets: Dictionary, bname: String, angles: Vector3) -> void:
	var n := bname
	if n.begins_with("foot") and not bones.has(n):
		n = "shoe" + n.substr(4)
	for channel in range(3):
		_offset_target(targets, n, _semantic_axis(n, channel), angles[channel])

func _burst_envelope() -> float:
	# Strong initial burst, followed by a smooth release into the sustained dash.
	var t := clampf(_burst_time / 0.42, 0.0, 1.0)
	return 1.0 - t * t * (3.0 - 2.0 * t)

func _pump_amount() -> float:
	return 0.5 - 0.5 * cos(_pump_phase)

func _apply_jsrf_fingers(pose: Dictionary) -> void:
	if jsrf_state == "":
		return
	var data: Dictionary = JSRF_POSES[jsrf_state]
	var fingers: Vector2 = data["fingers"]
	_put(pose, "fingersL", Vector3(fingers.x, 0.0, 2.0 if fingers.x >= 40.0 else 8.0))
	_put(pose, "fingersR", Vector3(fingers.y, 0.0, -2.0 if fingers.y >= 40.0 else -8.0))
	_put(pose, "thumbL", Vector3(fingers.x * 0.78, -12.0, 0.0))
	_put(pose, "thumbR", Vector3(fingers.y * 0.78, 12.0, 0.0))
	_put(pose, "handL", Vector3(fingers.x * 0.12, 0.0, 0.0))
	_put(pose, "handR", Vector3(fingers.y * 0.12, 0.0, 0.0))

func _apply_jsrf_targets(targets: Dictionary, key: String) -> void:
	if jsrf_state != "":
		var data: Dictionary = JSRF_POSES[jsrf_state]
		var authored: Dictionary = data["bones"]
		for bname in ["hips", "spine", "spine1", "chest", "head", "thighL", "shinL", "footL", "shoeL", "toeL", "thighR", "shinR", "footR", "shoeR", "toeR", "armL", "forearmL", "armR", "forearmR"]:
			if bones.has(bname):
				targets[bname] = rest_rots[bname]
		var mirror := jsrf_state in ["WALL_TRANSFER", "BILLBOARD_TRANSFER"] and _jsrf_side < 0.0
		for bname in authored:
			var n := String(bname)
			var angles: Vector3 = authored[bname]
			if mirror:
				if n.ends_with("L"):
					n = n.substr(0, n.length() - 1) + "R"
				elif n.ends_with("R"):
					n = n.substr(0, n.length() - 1) + "L"
				angles = Vector3(angles.x, -angles.y, -angles.z)
			_semantic_offset(targets, n, angles)

		if jsrf_state == "PUMP":
			var pump := _pump_amount()
			for side in ["L", "R"]:
				_semantic_offset(targets, "thigh" + side, Vector3(16.0 * pump, 0.0, 0.0))
				_semantic_offset(targets, "shin" + side, Vector3(-24.0 * pump, 0.0, 0.0))
			_semantic_offset(targets, "spine", Vector3(8.0 * pump, 0.0, 0.0))
		elif jsrf_state in ["BOOST_DASH", "AIR_BOOST"]:
			var burst := _burst_envelope()
			_semantic_offset(targets, "spine", Vector3(8.0 * burst, 0.0, 0.0))
			_semantic_offset(targets, "armL", Vector3(-8.0 * burst, 0.0, 5.0 * (1.0 - burst)))
			_semantic_offset(targets, "armR", Vector3(-8.0 * burst, 0.0, -5.0 * (1.0 - burst)))
		elif jsrf_state == "PRELOAD":
			var load_in := clampf(_jsrf_time / 0.09, 0.0, 1.0)
			load_in = load_in * load_in * (3.0 - 2.0 * load_in)
			_semantic_offset(targets, "spine", Vector3(5.0 * load_in, 0.0, 0.0))
		elif jsrf_state == "POLE_SPIRAL":
			var coil := sin(_jsrf_time * 7.0)
			_semantic_offset(targets, "spine", Vector3(0.0, 12.0 * coil, 0.0))
			_semantic_offset(targets, "chest", Vector3(0.0, 10.0 * coil, 0.0))
		elif jsrf_state == "POLE_LAUNCH":
			var release := clampf(_jsrf_time / 0.34, 0.0, 1.0)
			_semantic_offset(targets, "chest", Vector3(0.0, -24.0 * release * release * (3.0 - 2.0 * release), 0.0))
		elif jsrf_state in ["WALL_TRANSFER", "BILLBOARD_TRANSFER"]:
			var follow := clampf(_jsrf_time / 0.30, 0.0, 1.0)
			follow = follow * follow * (3.0 - 2.0 * follow)
			_semantic_offset(targets, "chest", Vector3(6.0 * follow, 0.0, 0.0))
		elif jsrf_state in ["MANUAL", "MANUAL_TOE", "CESS_SLIDE", "VERT_STALL"]:
			var balance := sin(idle_phase * 1.8)
			_semantic_offset(targets, "chest", Vector3(0.0, 0.0, 2.5 * balance))
			_semantic_offset(targets, "armL", Vector3(0.0, 0.0, 5.0 * balance))
			_semantic_offset(targets, "armR", Vector3(0.0, 0.0, 5.0 * balance))

		if jsrf_state in ["PUMP", "BOOST_DASH", "AIR_BOOST", "MANUAL", "MANUAL_TOE"]:
			_semantic_offset(targets, "hips", Vector3(0.0, 0.0, carve_lean * 5.0))
			_semantic_offset(targets, "chest", Vector3(0.0, 0.0, carve_lean * 5.0))
			_semantic_offset(targets, "head", Vector3(0.0, gaze_lean * 15.0, -carve_lean * 4.0))
		return

	# Rhythmic pumping on the existing stride and cruise cycle.
	if key == "STRIDE" or key == "CRUISE":
		var pulse := (0.5 - 0.5 * cos(stride_phase * 2.0)) if key == "STRIDE" else _pump_amount()
		var amount := 1.0 if key == "STRIDE" else 0.55
		for side in ["L", "R"]:
			_semantic_offset(targets, "thigh" + side, Vector3(4.0 * pulse * amount, 0.0, 0.0))
			_semantic_offset(targets, "shin" + side, Vector3(-6.0 * pulse * amount, 0.0, 0.0))
		_semantic_offset(targets, "spine", Vector3(2.5 * pulse * amount, 0.0, 0.0))
	elif key == "POP":
		# Load both knees before the airborne extension.
		for side in ["L", "R"]:
			_semantic_offset(targets, "thigh" + side, Vector3(10.0, 0.0, 0.0))
			_semantic_offset(targets, "shin" + side, Vector3(-14.0, 0.0, 0.0))
		_semantic_offset(targets, "spine", Vector3(8.0, 0.0, 0.0))
	elif key == "BOOST":
		var burst := _burst_envelope()
		_semantic_offset(targets, "spine", Vector3(5.0 + 5.0 * burst, 0.0, 0.0))
		_semantic_offset(targets, "chest", Vector3(4.0, 0.0, 0.0))

	# Preserve authored tricks and grabs, adding a distinct accent for each combo hit.
	if _combo_active and (key.begins_with("TRICK") or key.begins_with("GTRICK")):
		if combo_step == 1:
			_semantic_offset(targets, "chest", Vector3(3.0, 10.0, 0.0))
		elif combo_step == 2:
			_semantic_offset(targets, "chest", Vector3(-3.0, -14.0, 5.0))
		elif combo_step == 3:
			_semantic_offset(targets, "spine", Vector3(8.0, 0.0, 0.0))
			_semantic_offset(targets, "chest", Vector3(4.0, 0.0, -6.0))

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
	if not _personality_explicit and last_key == "":
		_assign_rider(_infer_rider())
	_decorate_wheels()
	var named_spray_state := _is_spray_name(state)
	var named_spray_trick := trick_t > 0.0 and _is_spray_name(trick_name)
	if named_spray_state:
		state = "SKATE"
		speed = 0.0
		is_braking = false
		shuffling = false
		land_t = 0.0
	if named_spray_trick or named_spray_state:
		trick_name = ""
		trick_t = 0.0
	_spray_context = state
	_personality_time += maxf(delta, 0.0)
	_update_spray(maxf(delta, 0.0), named_spray_state or named_spray_trick)
	idle_phase += delta * 2.4
	_polish_dt = maxf(delta, 0.0)
	var speed_norm := clampf(speed / maxf(max_cruise, 1.0), 0.0, 1.6)
	var pushing := state == "SKATE" and speed > 1.2 and not is_braking and not is_boosting and speed_norm < 0.78
	if pushing:
		stride_phase += delta * lerpf(5.5, 8.2, speed_norm) * float(_profile()["cadence"]) * (-1.0 if backwards else 1.0)
	var pose: Dictionary = {}
	var tuck := 1.0 if is_boosting else 0.0
	var steer := clampf(steer_lean, -1.0, 1.0)
	if not _polish_ready:
		carve_lean = steer
		gaze_lean = steer
		_polish_ready = true
	else:
		# Enter a carve promptly and release it a little more softly.
		var carve_hz := 4.2 if absf(steer) > absf(carve_lean) else 3.3
		var c := _spring(carve_lean, carve_vel, steer, carve_hz, _polish_dt)
		carve_lean = c.x
		carve_vel = c.y
		var g := _spring(gaze_lean, gaze_vel, steer, 5.5, _polish_dt)
		gaze_lean = g.x
		gaze_vel = g.y
	var lean := carve_lean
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
		elif speed_norm >= 0.78 and absf(steer_lean) < 0.55:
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
	var extension := _select_jsrf(state, key, trick_name, trick_t, is_boosting, wall_side, speed_norm, on_flat)
	if extension != "":
		key = extension
	var land_target := 1.0 if key == "LAND" else 0.0
	var land_hz := 2.0
	if key == "LAND":
		land_hz = 7.0
	elif state != "SKATE":
		land_hz = 5.0
	var absorption := _spring(landing_absorb, landing_vel, land_target, land_hz, _polish_dt)
	landing_absorb = clampf(absorption.x, 0.0, 1.0)
	landing_vel = absorption.y
	var shift_target := 0.0
	if key == "STRIDE":
		# Positive stride pushes with the right skate; weight sits over the left.
		shift_target = -sin(stride_phase) * 0.025
	elif key in ["CRUISE", "BOOST"]:
		shift_target = -carve_lean * 0.018
	_weight_shift = lerpf(_weight_shift, shift_target, 1.0 - exp(-_polish_dt / 0.07))

	_polish_pose(pose, key, speed_norm, wall_side)
	_apply_jsrf_fingers(pose)
	if jsrf_state in ["BOOST_DASH", "AIR_BOOST"]:
		tuck = 1.0
	_apply_cloth(pose, speed_norm, lean, tuck, is_braking and state == "SKATE")
	_fold_torso(pose)
	_expand_fingers(pose)
	var targets := {}
	for bname in bones.keys():
		targets[bname] = _pose_quat(bname, pose.get(bname, Vector3.ZERO))
	_polish_targets(targets, pose, key, speed_norm, wall_side)
	_apply_personality(targets, key)
	var wall_changed := key == "WALL" and last_key == "WALL" and wall_side != _polish_wall_side
	_polish_wall_side = wall_side
	if key != last_key or wall_changed:
		blend_from_q = cur_rots.duplicate(true)
		# Start from the legs actually displayed, including the previous foot plant.
		if last_key != "":
			for leg in ["thighL", "shinL", "thighR", "shinR"]:
				if bones.has(leg):
					blend_from_q[leg] = skel.get_bone_pose_rotation(bones[leg])
		hip_from = skel.get_bone_pose_position(bones["hips"]).y - rest_hips_pos.y if bones.has("hips") else 0.0
		blend_t = 0.0
		_previous_key = last_key
	var dur := _transition_duration(key, _previous_key)
	blend_t = minf(1.0, blend_t + _polish_dt / dur)
	var w := _transition_weight(blend_t, key, _previous_key)
	last_key = key
	for bname in bones.keys():
		# Wardrobe sockets, wheels and trail hooks retain their own transforms.
		if _is_attachment_bone(String(bname)):
			continue
		var target: Quaternion = (targets[bname] as Quaternion).normalized()
		# Coat and hair already ease through the cloth spring. Blending them again makes the jacket swim.
		var nxt: Quaternion = target
		if not _is_cloth(bname):
			var src: Quaternion = blend_from_q.get(bname, cur_rots[bname])
			if src.dot(target) < 0.0:
				target = -target
			nxt = (src as Quaternion).slerp(target, w).normalized()
		cur_rots[bname] = nxt
		skel.set_bone_pose_rotation(bones[bname], nxt)
	if bones.has("hips"):
		var drop := 0.0
		if key == "IDLE":
			drop = float(_profile()["drop"])
			if rider_personality == "blaze":
				drop -= 0.018 * (0.5 - 0.5 * cos(_personality_time * float(_profile()["rhythm"])))
		elif key == "LAND":
			drop = -0.14
		elif key == "POP" or key == "HOCKEY":
			drop = -0.08
		elif key == "BOOST":
			drop = -0.16
		elif key == "STRIDE":
			drop = -0.03
		elif key == "CRUISE":
			drop = -0.015
		if JSRF_POSES.has(key):
			drop = float(JSRF_POSES[key]["drop"])
			if key == "PUMP":
				drop -= 0.045 * _pump_amount()
		if key in ["STRIDE", "CRUISE", "BOOST"]:
			drop -= absf(carve_lean) * 0.025
		if key in ["IDLE", "STRIDE", "CRUISE", "BOOST", "SHUFFLE"]:
			drop -= landing_absorb * 0.065
		_visual_target_drop = drop
		var hip_y := lerpf(hip_from, drop, w)
		var hip_i: int = bones["hips"]
		var hip_offset := Vector3(0.0, hip_y, 0.0) + _polish_right * _weight_shift
		skel.set_bone_pose_position(hip_i, rest_hips_pos + hip_offset)
	# Fade the foot plant in with the quaternion crossfade so the legs neither
	# lose the transition nor pop onto the floor on its final frame.
	if key in ["IDLE", "STRIDE", "CRUISE", "BOOST", "HOCKEY", "LAND", "POP", "PUMP", "PRELOAD", "BOOST_DASH", "CESS_SLIDE", "GROUND_COMBO_1", "GROUND_COMBO_2", "MANUAL", "MANUAL_TOE"]:
		var unplanted := {}
		for leg in ["thighL", "shinL", "thighR", "shinR"]:
			if bones.has(leg):
				unplanted[leg] = skel.get_bone_pose_rotation(bones[leg])
		skel.force_update_all_bone_transforms()
		if key == "MANUAL" or key == "MANUAL_TOE":
			var outward := face.cross(Vector3.UP)
			outward = outward.normalized() if outward.length() >= 0.01 else Vector3.RIGHT
			if key == "MANUAL":
				_plant_leg("thighL", "shinL", ankle_l, outward)
			else:
				_plant_leg("thighR", "shinR", ankle_r, -outward)
		else:
			_plant_feet()
		if w < 0.999:
			for leg in unplanted:
				var idx: int = bones[leg]
				var a: Quaternion = unplanted[leg]
				var b: Quaternion = skel.get_bone_pose_rotation(idx)
				if a.dot(b) < 0.0:
					b = -b
				skel.set_bone_pose_rotation(idx, a.slerp(b, w).normalized())

	_blend_corrected_target(targets, key, w)
	_apply_spray_overlay()
	_direct_spray_arms()
	# Store the displayed result so an interrupted transition starts without a snap.
	for n in bones:
		if not _is_attachment_bone(String(n)):
			cur_rots[n] = skel.get_bone_pose_rotation(bones[n])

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

const RIDER_PERSONALITIES := {
	"chrom": {"cadence": 0.92, "drop": -0.045, "rhythm": 2.2, "swing": 5.0, "fingers": [7.2, 5.4, 9.6, 11.4, 6.1], "idle": {"hips": Vector3(-3.0, 10.0, 3.0), "spine": Vector3(-2.0, 0.0, -2.0), "chest": Vector3(-3.0, -12.0, -3.0), "head": Vector3(-5.0, 10.0, 4.0), "thighL": Vector3(12.0, 0.0, 17.0), "shinL": Vector3(-22.0, 0.0, 0.0), "thighR": Vector3(4.0, 0.0, -17.0), "shinR": Vector3(-14.0, 0.0, 0.0), "armL": Vector3(8.0, 0.0, 28.0), "forearmL": Vector3(28.0, 0.0, 0.0), "armR": Vector3(22.0, 0.0, -42.0), "forearmR": Vector3(78.0, 0.0, 0.0)}, "push": {"hips": Vector3(0.0, 3.0, 2.0), "chest": Vector3(-3.0, -5.0, 0.0), "head": Vector3(-3.0, 0.0, 0.0), "armL": Vector3(0.0, 0.0, 8.0), "armR": Vector3(0.0, 0.0, -8.0), "forearmL": Vector3(4.0, 0.0, 0.0), "forearmR": Vector3(12.0, 0.0, 0.0)}, "trick": {"spine": Vector3(-3.0, 0.0, 0.0), "chest": Vector3(-4.0, -12.0, 5.0), "head": Vector3(-6.0, -8.0, 6.0), "armL": Vector3(-12.0, 0.0, 22.0), "armR": Vector3(8.0, 0.0, -12.0), "forearmL": Vector3(8.0, 0.0, 0.0), "forearmR": Vector3(24.0, 0.0, 0.0)}},
	"blaze": {"cadence": 1.10, "drop": -0.140, "rhythm": 5.0, "swing": 10.0, "fingers": [14.8, 15.9, 16.6, 17.0, 12.4], "idle": {"hips": Vector3(16.0, 0.0, 0.0), "spine": Vector3(12.0, 0.0, 0.0), "chest": Vector3(8.0, 0.0, 0.0), "head": Vector3(-26.0, 0.0, 0.0), "thighL": Vector3(48.0, 0.0, 13.0), "shinL": Vector3(-76.0, 0.0, 0.0), "thighR": Vector3(38.0, 0.0, -13.0), "shinR": Vector3(-68.0, 0.0, 0.0), "armL": Vector3(42.0, 0.0, 24.0), "forearmL": Vector3(88.0, 0.0, 0.0), "armR": Vector3(30.0, 0.0, -28.0), "forearmR": Vector3(96.0, 0.0, 0.0)}, "push": {"hips": Vector3(4.0, 0.0, 0.0), "chest": Vector3(5.0, 0.0, 0.0), "head": Vector3(-5.0, 0.0, 0.0), "armL": Vector3(6.0, 0.0, 10.0), "armR": Vector3(6.0, 0.0, -10.0), "forearmL": Vector3(18.0, 0.0, 0.0), "forearmR": Vector3(18.0, 0.0, 0.0), "thighL": Vector3(3.0, 0.0, 0.0), "thighR": Vector3(3.0, 0.0, 0.0)}, "trick": {"spine": Vector3(5.0, 0.0, 0.0), "chest": Vector3(6.0, 10.0, -4.0), "head": Vector3(-8.0, 0.0, 0.0), "armL": Vector3(18.0, 0.0, 30.0), "armR": Vector3(16.0, 0.0, -30.0), "forearmL": Vector3(28.0, 0.0, 0.0), "forearmR": Vector3(28.0, 0.0, 0.0)}},
	"talia": {"cadence": 0.97, "drop": -0.055, "rhythm": 2.8, "swing": -4.0, "fingers": [5.0, 6.1, 7.5, 8.9, 5.4], "idle": {"hips": Vector3(2.0, -12.0, 7.0), "spine": Vector3(0.0, 8.0, -5.0), "chest": Vector3(-2.0, 12.0, -6.0), "head": Vector3(-4.0, -10.0, 9.0), "thighL": Vector3(18.0, 0.0, 5.0), "shinL": Vector3(-24.0, 0.0, 0.0), "thighR": Vector3(28.0, 0.0, -8.0), "shinR": Vector3(-42.0, 0.0, 0.0), "armL": Vector3(72.0, 0.0, 62.0), "forearmL": Vector3(38.0, 0.0, 0.0), "armR": Vector3(28.0, 0.0, -18.0), "forearmR": Vector3(62.0, 0.0, 0.0)}, "push": {"hips": Vector3(0.0, 0.0, 4.0), "chest": Vector3(0.0, 5.0, -5.0), "head": Vector3(0.0, 0.0, 5.0), "armL": Vector3(4.0, 0.0, 18.0), "armR": Vector3(4.0, 0.0, -18.0), "forearmL": Vector3(-8.0, 0.0, 0.0), "forearmR": Vector3(-8.0, 0.0, 0.0)}, "trick": {"spine": Vector3(0.0, 6.0, 4.0), "chest": Vector3(-5.0, 14.0, 9.0), "head": Vector3(0.0, 10.0, -8.0), "armL": Vector3(32.0, 0.0, 34.0), "armR": Vector3(-18.0, 0.0, -38.0), "forearmL": Vector3(32.0, 0.0, 0.0), "forearmR": Vector3(-6.0, 0.0, 0.0)}},
	"volt": {"cadence": 1.15, "drop": -0.180, "rhythm": 8.0, "swing": 7.0, "fingers": [5.8, 16.2, 15.9, 6.1, 11.0], "idle": {"hips": Vector3(30.0, 0.0, -3.0), "spine": Vector3(16.0, 0.0, 0.0), "chest": Vector3(10.0, 4.0, 3.0), "head": Vector3(-42.0, 0.0, 0.0), "thighL": Vector3(62.0, 0.0, 10.0), "shinL": Vector3(-88.0, 0.0, 0.0), "thighR": Vector3(50.0, 0.0, -12.0), "shinR": Vector3(-80.0, 0.0, 0.0), "armL": Vector3(-38.0, 0.0, 32.0), "forearmL": Vector3(32.0, 0.0, 0.0), "armR": Vector3(-42.0, 0.0, -34.0), "forearmR": Vector3(38.0, 0.0, 0.0)}, "push": {"hips": Vector3(3.0, 0.0, 0.0), "chest": Vector3(7.0, 0.0, 0.0), "head": Vector3(-7.0, 0.0, 0.0), "armL": Vector3(-12.0, 0.0, -3.0), "armR": Vector3(-12.0, 0.0, 3.0), "forearmL": Vector3(22.0, 0.0, 0.0), "forearmR": Vector3(22.0, 0.0, 0.0), "thighL": Vector3(5.0, 0.0, 0.0), "thighR": Vector3(5.0, 0.0, 0.0)}, "trick": {"spine": Vector3(8.0, 0.0, -3.0), "chest": Vector3(8.0, -16.0, -8.0), "head": Vector3(-12.0, 12.0, 0.0), "armL": Vector3(-28.0, 0.0, 38.0), "armR": Vector3(-30.0, 0.0, -36.0), "forearmL": Vector3(42.0, 0.0, 0.0), "forearmR": Vector3(12.0, 0.0, 0.0)}},
	"kira": {"cadence": 1.03, "drop": -0.025, "rhythm": 3.4, "swing": -7.0, "fingers": [4.7, 5.4, 16.6, 17.3, 9.2], "idle": {"hips": Vector3(0.0, 0.0, 0.0), "spine": Vector3(1.0, 0.0, 0.0), "chest": Vector3(0.0, 0.0, 0.0), "head": Vector3(0.0, 0.0, 0.0), "thighL": Vector3(10.0, 0.0, 4.0), "shinL": Vector3(-18.0, 0.0, 0.0), "thighR": Vector3(10.0, 0.0, -4.0), "shinR": Vector3(-18.0, 0.0, 0.0), "armL": Vector3(18.0, 0.0, 10.0), "forearmL": Vector3(92.0, 0.0, 0.0), "armR": Vector3(-12.0, 0.0, -10.0), "forearmR": Vector3(18.0, 0.0, 0.0)}, "push": {"hips": Vector3(0.0, 0.0, 0.0), "chest": Vector3(1.0, 0.0, 0.0), "head": Vector3(0.0, 0.0, 0.0), "armL": Vector3(0.0, 0.0, -5.0), "armR": Vector3(0.0, 0.0, 5.0), "forearmL": Vector3(8.0, 0.0, 0.0), "forearmR": Vector3(8.0, 0.0, 0.0)}, "trick": {"spine": Vector3(-2.0, 0.0, 0.0), "chest": Vector3(0.0, 0.0, 0.0), "head": Vector3(-3.0, 0.0, -3.0), "armL": Vector3(8.0, 0.0, 48.0), "armR": Vector3(42.0, 0.0, -8.0), "forearmL": Vector3(-8.0, 0.0, 0.0), "forearmR": Vector3(48.0, 0.0, 0.0)}},
	"jinx": {"cadence": 1.08, "drop": -0.080, "rhythm": 6.0, "swing": 8.0, "fingers": [4.7, 16.6, 17.0, 4.7, 7.5], "idle": {"hips": Vector3(8.0, 14.0, -6.0), "spine": Vector3(4.0, -8.0, 6.0), "chest": Vector3(2.0, -10.0, 8.0), "head": Vector3(-8.0, 16.0, -12.0), "thighL": Vector3(30.0, 0.0, 12.0), "shinL": Vector3(-48.0, 0.0, 0.0), "thighR": Vector3(18.0, 0.0, -6.0), "shinR": Vector3(-30.0, 0.0, 0.0), "armL": Vector3(110.0, 0.0, 38.0), "forearmL": Vector3(100.0, 0.0, 0.0), "armR": Vector3(-8.0, 0.0, -48.0), "forearmR": Vector3(30.0, 0.0, 0.0)}, "push": {"hips": Vector3(0.0, 0.0, -3.0), "chest": Vector3(2.0, -6.0, 4.0), "head": Vector3(0.0, 6.0, -5.0), "armL": Vector3(10.0, 0.0, 14.0), "armR": Vector3(-6.0, 0.0, -6.0), "forearmL": Vector3(26.0, 0.0, 0.0), "forearmR": Vector3(4.0, 0.0, 0.0)}, "trick": {"spine": Vector3(2.0, -5.0, 0.0), "chest": Vector3(2.0, 18.0, -10.0), "head": Vector3(-4.0, -12.0, -10.0), "armL": Vector3(48.0, 0.0, 12.0), "armR": Vector3(-8.0, 0.0, -50.0), "forearmL": Vector3(52.0, 0.0, 0.0), "forearmR": Vector3(36.0, 0.0, 0.0)}},
	"luna": {"cadence": 0.94, "drop": -0.035, "rhythm": 1.8, "swing": -3.0, "fingers": [8.9, 8.2, 7.5, 6.8, 7.2], "idle": {"hips": Vector3(3.0, -5.0, 2.0), "spine": Vector3(4.0, 3.0, 0.0), "chest": Vector3(3.0, 4.0, 2.0), "head": Vector3(10.0, -12.0, -7.0), "thighL": Vector3(14.0, 0.0, 3.0), "shinL": Vector3(-24.0, 0.0, 0.0), "thighR": Vector3(16.0, 0.0, -3.0), "shinR": Vector3(-26.0, 0.0, 0.0), "armL": Vector3(14.0, 0.0, 6.0), "forearmL": Vector3(48.0, 0.0, 0.0), "armR": Vector3(16.0, 0.0, -6.0), "forearmR": Vector3(52.0, 0.0, 0.0)}, "push": {"hips": Vector3(0.0, 0.0, 1.0), "chest": Vector3(2.0, 2.0, 0.0), "head": Vector3(3.0, -3.0, 0.0), "armL": Vector3(8.0, 0.0, -2.0), "armR": Vector3(8.0, 0.0, 2.0), "forearmL": Vector3(14.0, 0.0, 0.0), "forearmR": Vector3(14.0, 0.0, 0.0)}, "trick": {"spine": Vector3(3.0, 3.0, 0.0), "chest": Vector3(3.0, -6.0, -4.0), "head": Vector3(6.0, 8.0, 5.0), "armL": Vector3(24.0, 0.0, -4.0), "armR": Vector3(26.0, 0.0, 4.0), "forearmL": Vector3(44.0, 0.0, 0.0), "forearmR": Vector3(40.0, 0.0, 0.0)}},
	"fallback": {"cadence": 1.00, "drop": -0.040, "rhythm": 2.4, "swing": 2.0, "fingers": [6.4, 6.4, 6.4, 6.4, 5.8], "idle": {"hips": Vector3(4.0, 0.0, 0.0), "spine": Vector3(2.0, 0.0, 0.0), "chest": Vector3(1.0, 0.0, 0.0), "head": Vector3(-5.0, 0.0, 0.0), "thighL": Vector3(16.0, 0.0, 7.0), "shinL": Vector3(-28.0, 0.0, 0.0), "thighR": Vector3(16.0, 0.0, -7.0), "shinR": Vector3(-28.0, 0.0, 0.0), "armL": Vector3(6.0, 0.0, 14.0), "forearmL": Vector3(20.0, 0.0, 0.0), "armR": Vector3(6.0, 0.0, -14.0), "forearmR": Vector3(20.0, 0.0, 0.0)}, "push": {"chest": Vector3(1.0, 0.0, 0.0), "armL": Vector3(0.0, 0.0, 3.0), "armR": Vector3(0.0, 0.0, -3.0), "forearmL": Vector3(3.0, 0.0, 0.0), "forearmR": Vector3(3.0, 0.0, 0.0)}, "trick": {"chest": Vector3(1.0, 4.0, 0.0), "armL": Vector3(4.0, 0.0, 8.0), "armR": Vector3(4.0, 0.0, -8.0), "forearmL": Vector3(6.0, 0.0, 0.0), "forearmR": Vector3(6.0, 0.0, 0.0)}}
}

# ---- Rider personalities (§7C) and graffiti spray ----
var rider_personality := "fallback"
var rider_id := ""
var _personality_explicit := false
var _personality_time := 0.0
var _spray_remaining := 0.0
var _spray_time := 0.0
var _spray_active := false
var _spray_weight := 0.0
var _spray_from := 0.0
var _spray_blend := 1.0
var _spray_context := "SKATE"

func _match_rider(value: String) -> String:
	var text := value.strip_edges().replace("\\", "/").get_file()
	var normalized := ""
	for i in text.length():
		var c := text.substr(i, 1)
		var low := c.to_lower()
		var alpha := low >= "a" and low <= "z"
		var digit := c >= "0" and c <= "9"
		if alpha or digit:
			if alpha and c != low and i > 0:
				var prev := text.substr(i - 1, 1)
				if prev >= "a" and prev <= "z":
					normalized += "_"
			normalized += low
		else:
			normalized += "_"
	for token in normalized.split("_", false):
		var t := String(token)
		while t.length() > 0 and t.right(1) >= "0" and t.right(1) <= "9":
			t = t.left(t.length() - 1)
		if t != "fallback" and RIDER_PERSONALITIES.has(t):
			return t
	return ""

func _infer_rider() -> String:
	var node: Node = skel
	var depth := 0
	var model: Node = skel
	while node != null and depth < 8:
		var n := String(node.name)
		if n.begins_with("Rider_") and n.length() > 6:
			var id := n.substr(6).to_lower()
			var known := _match_rider(id)
			return known if known != "" else id
		var found := _match_rider(n)
		if found == "" and node.scene_file_path != "":
			found = _match_rider(node.scene_file_path.get_file())
		if found != "":
			return found
		if node.scene_file_path != "" or n == "AuxScene":
			model = node
			break
		if node.get_parent() == null:
			model = node
		node = node.get_parent()
		depth += 1

	var parent := get_parent()
	depth = 0
	while parent != null and depth < 3:
		var found := _match_rider(String(parent.name))
		if found == "" and parent.scene_file_path != "":
			found = _match_rider(parent.scene_file_path.get_file())
		if found != "":
			return found
		parent = parent.get_parent()
		depth += 1

	# Unimported glTF scenes have generic roots, but their meshes retain rider names.
	if model != null and skel != null and model == skel:
		var p := skel.get_parent()
		while p != null:
			model = p
			if String(p.name) != "Armature":
				break
			p = p.get_parent()
	if model != null:
		var queue: Array[Node] = [model]
		var visited := 0
		while not queue.is_empty() and visited < 100:
			var item: Node = queue.pop_front()
			visited += 1
			var found := _match_rider(String(item.name))
			if found != "":
				return found
			for child in item.get_children():
				if child != self:
					queue.append(child)
	return ""

func _assign_rider(id: String) -> void:
	rider_id = id
	var matched := _match_rider(id)
	rider_personality = matched if matched != "" else "fallback"

func set_rider_personality(id = "") -> void:
	var value := "" if id == null else str(id).strip_edges()
	var before := rider_personality
	if value == "" or value.to_lower() == "auto":
		_personality_explicit = false
		_assign_rider(_infer_rider())
	else:
		_personality_explicit = true
		_assign_rider(value)
	if before != rider_personality and skel != null and last_key != "":
		blend_from_q = cur_rots.duplicate(true)
		for leg in ["thighL", "shinL", "thighR", "shinR"]:
			if bones.has(leg):
				blend_from_q[leg] = skel.get_bone_pose_rotation(bones[leg])
		if bones.has("hips"):
			hip_from = skel.get_bone_pose_position(bones["hips"]).y - rest_hips_pos.y
		blend_t = 0.0
		_previous_key = last_key

func _setup_personality(previous_skeleton: Skeleton3D) -> void:
	_spray_remaining = 0.0
	_spray_time = 0.0
	_spray_active = false
	_spray_weight = 0.0
	_spray_from = 0.0
	_spray_blend = 1.0
	_personality_time = 0.0
	if previous_skeleton != null and is_instance_valid(previous_skeleton) and previous_skeleton != skel:
		_personality_explicit = false
	if not _personality_explicit:
		_assign_rider(_infer_rider())

func _profile() -> Dictionary:
	return RIDER_PERSONALITIES.get(rider_personality, RIDER_PERSONALITIES["fallback"])

func _anatomical_left() -> Vector3:
	if bones.has("thighL") and bones.has("thighR"):
		var d: Vector3 = skel.get_bone_global_rest(bones["thighL"]).origin - skel.get_bone_global_rest(bones["thighR"]).origin
		d.y = 0.0
		if d.length() > 0.001:
			return d.normalized()
	return -_polish_right

# New poses use the rider's actual left and right, including the mirrored shipped rigs.
func _anat(targets: Dictionary, n: String, angles: Vector3) -> void:
	var a := angles
	if _anatomical_left().dot(-_polish_right) < 0.0:
		a.y = -a.y
		a.z = -a.z
	_semantic_offset(targets, n, a)

func _is_spray_name(value: String) -> bool:
	var n := value.strip_edges().to_lower().replace("-", "_").replace(" ", "_")
	return n == "graffiti_spray" or n == "spray"

func trigger_graffiti_spray(duration: float = 0.6) -> void:
	if not is_finite(duration):
		return
	if duration <= 0.0:
		_spray_remaining = 0.0
		return
	if not _spray_active and _spray_weight <= 0.0:
		_spray_time = 0.0
	_spray_remaining = duration

# Can be connected directly to the arena's graffiti_sprayed signal.
func on_graffiti_sprayed(_spot_id = "", _color = null, _points = 0) -> void:
	trigger_graffiti_spray(0.6)

func is_spraying() -> bool:
	return _spray_active

func _update_spray(dt: float, named: bool) -> void:
	var active := named or _spray_remaining > 0.0
	if active != _spray_active:
		_spray_active = active
		_spray_from = _spray_weight
		_spray_blend = 0.0
		if active and _spray_weight <= 0.0:
			_spray_time = 0.0
	if active or _spray_weight > 0.0:
		var duration := 0.05 if _spray_active else 0.18
		_spray_blend = minf(1.0, _spray_blend + dt / duration)
		var x := _spray_blend
		_spray_weight = lerpf(_spray_from, 1.0 if _spray_active else 0.0, x * x * (3.0 - 2.0 * x))
	if active:
		_spray_time += dt
		_spray_remaining = maxf(0.0, _spray_remaining - dt)
	elif _spray_weight <= 0.0:
		_spray_time = 0.0

func _set_finger(targets: Dictionary, side: String, digit: String, amount: float, spread: float = 0.0) -> void:
	for joint in [1, 2, 3]:
		var n := "finger%s%s0%d" % [digit, side, joint]
		if bones.has(n):
			var mul := 0.55 if joint == 1 else (0.9 if joint == 2 else 1.05)
			if digit == "Thumb":
				mul = 0.65 if joint == 1 else 0.95
			targets[n] = _pose_quat(n, Vector3(-amount * mul, spread if digit != "Thumb" else 0.0, 0.0))

func _hand_is_grabbing(targets: Dictionary, side: String) -> bool:
	var n := "fingerMiddle" + side + "02"
	if not targets.has(n):
		return false
	return rad_to_deg((targets[n] as Quaternion).angle_to(rest_rots[n])) > 36.0

func _apply_personality(targets: Dictionary, key: String) -> void:
	var pr := _profile()
	var t := _personality_time * float(pr["rhythm"])
	if key == "IDLE":
		for n in ["hips", "spine", "spine1", "chest", "head", "thighL", "shinL", "footL", "toeL", "thighR", "shinR", "footR", "toeR", "armL", "forearmL", "armR", "forearmR"]:
			if bones.has(n):
				targets[n] = rest_rots[n]
		var idle: Dictionary = pr["idle"]
		for n in idle:
			_anat(targets, n, idle[n])
		var wave := sin(t)
		match rider_personality:
			"chrom":
				_anat(targets, "head", Vector3(5.0 * wave, 0.0, 0.0))
				_anat(targets, "chest", Vector3(0.0, 2.0 * wave, 0.0))
			"blaze":
				var bounce := 0.5 - 0.5 * cos(t)
				for side in ["L", "R"]:
					_anat(targets, "thigh" + side, Vector3(7.0 * bounce, 0.0, 0.0))
					_anat(targets, "shin" + side, Vector3(-12.0 * bounce, 0.0, 0.0))
				_anat(targets, "armL", Vector3(5.0 * wave, 0.0, 0.0))
				_anat(targets, "armR", Vector3(-5.0 * wave, 0.0, 0.0))
			"talia":
				_anat(targets, "hips", Vector3(0.0, 3.0 * wave, 4.0 * wave))
				_anat(targets, "chest", Vector3(0.0, -4.0 * wave, -5.0 * wave))
				_anat(targets, "armL", Vector3(8.0 * wave, 0.0, 5.0 * cos(t)))
				_anat(targets, "armR", Vector3(-8.0 * wave, 0.0, 5.0 * cos(t)))
			"volt":
				_anat(targets, "chest", Vector3(2.0 * wave, 3.0 * wave, 0.0))
				_anat(targets, "forearmL", Vector3(6.0 * wave, 0.0, 0.0))
				_anat(targets, "forearmR", Vector3(-6.0 * wave, 0.0, 0.0))
			"kira":
				_anat(targets, "spine", Vector3(1.2 * wave, 0.0, 0.0))
				_anat(targets, "head", Vector3(0.0, 3.0 * wave, 0.0))
			_:
				_anat(targets, "spine", Vector3(1.8 * wave, 0.0, 0.0))
				_anat(targets, "head", Vector3(0.0, 0.0, 2.5 * wave))
				_anat(targets, "armL", Vector3(3.0 * wave, 0.0, 0.0))
		var hip_angles: Vector3 = idle.get("hips", Vector3.ZERO)
		for n in bones:
			if String(n).begins_with("coat") and String(n).ends_with("01"):
				_semantic_offset(targets, n, Vector3(hip_angles.x * 0.75, 0.0, 0.0))
		for side in ["L", "R"]:
			for digit in ["Index", "Middle", "Ring", "Pinky", "Thumb"]:
				_set_finger(targets, side, digit, 12.0)
	elif key == "STRIDE" or key == "PUMP" or key == "CRUISE":
		var amount := 1.0 if key == "STRIDE" else (0.65 if key == "PUMP" else 0.4)
		var push: Dictionary = pr["push"]
		for n in push:
			_anat(targets, n, (push[n] as Vector3) * amount)
		var swing := sin(stride_phase if key == "STRIDE" else _pump_phase) * float(pr["swing"]) * amount
		_anat(targets, "armL", Vector3(swing, 0.0, 0.0))
		_anat(targets, "armR", Vector3(-swing, 0.0, 0.0))
		_anat(targets, "thighL", Vector3(-swing * 0.25, 0.0, 0.0))
		_anat(targets, "thighR", Vector3(swing * 0.25, 0.0, 0.0))
	elif key.begins_with("TRICK:") or key.begins_with("GTRICK:") or key.contains("_COMBO_") or key in ["VERT_STALL", "VERT_TRANSFER"]:
		# Constant accents keep trick and combo holds readable.
		var trick: Dictionary = pr["trick"]
		for n in trick:
			var offset: Vector3 = trick[n]
			var side := ""
			if String(n).ends_with("L"):
				side = "L"
			elif String(n).ends_with("R"):
				side = "R"
			if side != "" and _hand_is_grabbing(targets, side):
				offset *= 0.25
			_anat(targets, n, offset)
		var fingers: Array = pr["fingers"]
		var digits := ["Index", "Middle", "Ring", "Pinky", "Thumb"]
		for side in ["L", "R"]:
			if not _hand_is_grabbing(targets, side):
				for i in digits.size():
					var spread := 0.0
					if i == 0:
						spread = 5.0 if side == "L" else -5.0
					elif i == 3:
						spread = -5.0 if side == "L" else 5.0
					_set_finger(targets, side, digits[i], float(fingers[i]), spread)

func _spray_pose() -> Dictionary:
	var phase := _spray_time * TAU * 2.8
	var sweep := sin(phase)
	var arc := cos(phase)
	var flick := sin(phase * 2.0)
	var out := {}
	for n in ["hips", "spine", "spine1", "chest", "head", "thighL", "shinL", "footL", "toeL", "thighR", "shinR", "footR", "toeR", "armL", "forearmL", "handL", "armR", "forearmR", "handR"]:
		if bones.has(n):
			out[n] = rest_rots[n]
	var angles := {
		"hips": Vector3(14.0, -12.0, 0.0),
		"spine": Vector3(12.0, -12.0 + sweep * 3.0, 3.0),
		"chest": Vector3(6.0, -12.0 + sweep * 4.0, 2.0),
		"head": Vector3(-24.0 - arc * 5.0, -12.0 + sweep * 16.0, -3.0),
		"thighL": Vector3(52.0, 0.0, 12.0),
		"shinL": Vector3(-78.0, 0.0, 0.0),
		"thighR": Vector3(38.0, 0.0, -14.0),
		"shinR": Vector3(-66.0, 0.0, 0.0),
		"armR": Vector3(66.0 + arc * 7.0, sweep * 20.0, -16.0),
		"forearmR": Vector3(38.0 + 14.0 * sin(phase + 0.8), 0.0, 0.0),
		"handR": Vector3(-12.0 + flick * 14.0, sweep * 8.0, 0.0),
		"armL": Vector3(18.0 - sweep * 8.0, 0.0, 72.0 + arc * 5.0),
		"forearmL": Vector3(26.0, 0.0, 0.0)
	}
	for n in angles:
		_anat(out, n, angles[n])
	_set_finger(out, "R", "Index", 24.0 + flick * 3.0)
	_set_finger(out, "R", "Middle", 78.0)
	_set_finger(out, "R", "Ring", 82.0)
	_set_finger(out, "R", "Pinky", 84.0)
	_set_finger(out, "R", "Thumb", 68.0)
	for digit in ["Index", "Middle", "Ring", "Pinky", "Thumb"]:
		_set_finger(out, "L", digit, 8.0)
	return out

func _slerp_q(a: Quaternion, b: Quaternion, weight: float) -> Quaternion:
	var target := b
	if a.dot(target) < 0.0:
		target = -target
	return a.slerp(target, clampf(weight, 0.0, 1.0)).normalized()

func _apply_spray_overlay() -> void:
	if _spray_weight <= 0.0:
		return
	var spray := _spray_pose()
	var preserve_lower := _spray_context in ["GRIND", "WALLRIDE", "POLE", "AIR"] or _spray_context.begins_with("GRIND") or _spray_context in ["MANUAL", "MANUAL_TOE", "CESS_SLIDE", "POLE_SPIRAL", "WALL_TRANSFER", "BILLBOARD_TRANSFER"]
	for n in spray:
		if _is_attachment_bone(String(n)):
			continue
		var weight := _spray_weight
		if preserve_lower:
			if n in ["thighL", "shinL", "footL", "toeL", "thighR", "shinR", "footR", "toeR", "hips"]:
				continue
			if n in ["spine", "spine1", "chest"]:
				weight *= 0.65
		var q := _slerp_q(skel.get_bone_pose_rotation(bones[n]), spray[n], weight)
		skel.set_bone_pose_rotation(bones[n], q)
	if not preserve_lower:
		for n in bones:
			if String(n).begins_with("coat") and String(n).ends_with("01"):
				var coat := {n: skel.get_bone_pose_rotation(bones[n])}
				_semantic_offset(coat, n, Vector3(10.5 * _spray_weight, 0.0, 0.0))
				skel.set_bone_pose_rotation(bones[n], coat[n])
		if bones.has("hips"):
			var hi: int = bones["hips"]
			var hp := skel.get_bone_pose_position(hi)
			hp.y = lerpf(hp.y, rest_hips_pos.y - 0.14, _spray_weight)
			skel.set_bone_pose_position(hi, hp)
		var unplanted := {}
		for leg in ["thighL", "shinL", "thighR", "shinR"]:
			if bones.has(leg):
				unplanted[leg] = skel.get_bone_pose_rotation(bones[leg])
		skel.force_update_all_bone_transforms()
		_plant_feet()
		for leg in unplanted:
			var idx: int = bones[leg]
			skel.set_bone_pose_rotation(idx, _slerp_q(unplanted[leg], skel.get_bone_pose_rotation(idx), _spray_weight))

# ---- Skeleton-space corrections for contact, lean and readable silhouettes ----
func _bp(n: String) -> Vector3:
	return skel.get_bone_global_pose(bones[n]).origin

func _neck_index() -> int:
	var n := skel.find_bone("Neck")
	if n < 0:
		n = skel.find_bone("neck")
	if n < 0:
		n = int(bones.get("head", -1))
	return n

func _rotate_skeleton_bone(n: String, q: Quaternion) -> void:
	if not bones.has(n):
		return
	var idx: int = bones[n]
	var parent := skel.get_bone_parent(idx)
	var pb := Basis.IDENTITY
	if parent >= 0:
		pb = skel.get_bone_global_pose(parent).basis
	var gb := skel.get_bone_global_pose(idx).basis
	skel.set_bone_pose_rotation(idx, (pb.inverse() * Basis(q) * gb).orthonormalized().get_rotation_quaternion().normalized())
	skel.force_update_all_bone_transforms()

func _set_global_basis(n: String, basis: Basis) -> void:
	var idx: int = bones[n]
	var parent := skel.get_bone_parent(idx)
	var pb := Basis.IDENTITY
	if parent >= 0:
		pb = skel.get_bone_global_pose(parent).basis
	skel.set_bone_pose_rotation(idx, (pb.inverse() * basis).orthonormalized().get_rotation_quaternion().normalized())
	skel.force_update_all_bone_transforms()

func _point_bone(n: String, child: String, direction: Vector3) -> void:
	if not bones.has(n) or not bones.has(child) or direction.length() < 0.00001:
		return
	var current := _bp(child) - _bp(n)
	if current.length() < 0.00001:
		return
	var a := current.normalized()
	var b := direction.normalized()
	if a.dot(b) < -0.9999:
		var axis := a.cross(_polish_forward)
		if axis.length() < 0.001:
			axis = a.cross(Vector3.RIGHT)
		_rotate_skeleton_bone(n, Quaternion(axis.normalized(), PI))
	else:
		_rotate_skeleton_bone(n, Quaternion(a, b))

func _pitch_axis() -> Vector3:
	return Vector3.UP.cross(_polish_forward).normalized()

func _torso_angle() -> float:
	var v := skel.get_bone_global_pose(_neck_index()).origin - _bp("hips")
	return rad_to_deg(atan2(v.dot(_polish_forward), v.y))

func _rotate_hips_keep_legs(q: Quaternion) -> void:
	var legs := {}
	for side in ["L", "R"]:
		if bones.has("thigh" + side):
			legs[side] = skel.get_bone_global_pose(bones["thigh" + side]).basis
	var coats := {}
	for n in bones:
		if String(n).begins_with("coat") and String(n).ends_with("01"):
			coats[n] = skel.get_bone_global_pose(bones[n]).basis
	_rotate_skeleton_bone("hips", q)
	for side in legs:
		_set_global_basis("thigh" + side, legs[side])
	# Let the coat follow only part of a large torso correction.
	for n in coats:
		var current := skel.get_bone_global_pose(bones[n]).basis.orthonormalized().get_rotation_quaternion()
		var original: Quaternion = (coats[n] as Basis).orthonormalized().get_rotation_quaternion()
		_set_global_basis(n, Basis(_slerp_q(current, original, 0.7)))

func _correct_torso(desired: float) -> void:
	var delta := wrapf(desired - _torso_angle(), -180.0, 180.0)
	_rotate_hips_keep_legs(Quaternion(_pitch_axis(), deg_to_rad(delta)))
	if bones.has("head"):
		_rotate_skeleton_bone("head", Quaternion(_pitch_axis(), deg_to_rad(-delta * 0.55)))

func _shoulder_twist() -> float:
	var d := _bp("armL") - _bp("armR")
	var left := _anatomical_left()
	return rad_to_deg(atan2(d.dot(_polish_forward), d.dot(left)))

func _correct_twist(desired: float) -> void:
	if not bones.has("spine") or not bones.has("armL") or not bones.has("armR"):
		return
	var delta := wrapf(desired - _shoulder_twist(), -180.0, 180.0)
	# Determine the yaw direction that moves the anatomical left shoulder forward.
	var axis := Vector3.UP
	var test := Quaternion(axis, 0.1) * _anatomical_left()
	if test.dot(_polish_forward) < 0.0:
		axis = -axis
	_rotate_skeleton_bone("spine", Quaternion(axis, deg_to_rad(delta)))

func skate_sole_height(side: String) -> float:
	var foot := "foot" + side
	if not bones.has(foot):
		foot = "shoe" + side
	if not bones.has(foot):
		return 0.0
	var idx: int = bones[foot]
	var rest := skel.get_bone_global_rest(idx)
	var sole_rest := Vector3(rest.origin.x, 0.0, rest.origin.z)
	var local := rest.affine_inverse() * sole_rest
	return (skel.get_bone_global_pose(idx) * local).y

func _lower_to_soles() -> void:
	var lowest := minf(skate_sole_height("L"), skate_sole_height("R"))
	var hi: int = bones["hips"]
	var parent := skel.get_bone_parent(hi)
	var delta := Vector3(0.0, -lowest, 0.0)
	if parent >= 0:
		delta = skel.get_bone_global_pose(parent).basis.inverse() * delta
	skel.set_bone_pose_position(hi, skel.get_bone_pose_position(hi) + delta)
	skel.force_update_all_bone_transforms()

func _flatten_feet() -> void:
	for side in ["L", "R"]:
		var foot: String = "foot" + side
		if bones.has(foot):
			_set_global_basis(foot, skel.get_bone_global_rest(bones[foot]).basis)
		var toe: String = "toe" + side
		if bones.has(toe):
			skel.set_bone_pose_rotation(bones[toe], rest_rots[toe])
	skel.force_update_all_bone_transforms()

func _level_contact_feet() -> void:
	var left := skate_sole_height("L")
	var right := skate_sole_height("R")
	var target_height := minf(left, right)
	for side in ["L", "R"]:
		var difference := skate_sole_height(side) - target_height
		if difference > 0.001:
			var ankle := _bp("foot" + side)
			var outward := _anatomical_left() if side == "L" else -_anatomical_left()
			var pole := (_bp("shin" + side) - _bp("thigh" + side)).normalized() + _polish_forward * 0.5 + outward * 0.1
			_solve_two_bone("thigh" + side, "shin" + side, "foot" + side, ankle - Vector3.UP * difference, pole)
	_flatten_feet()

func _set_bent_legs(bend: float, spread_deg: float = 6.0, stagger: float = 0.0) -> void:
	for side in ["L", "R"]:
		var outward := _anatomical_left() if side == "L" else -_anatomical_left()
		var b := bend + (stagger if side == "R" else 0.0)
		var front := deg_to_rad(b * 0.55)
		var back := deg_to_rad(b * 0.45)
		var spread := tan(deg_to_rad(spread_deg))
		var thigh := Vector3.DOWN * cos(front) + _polish_forward * sin(front) + outward * spread
		var shin := Vector3.DOWN * cos(back) - _polish_forward * sin(back) + outward * spread * 0.3
		_point_bone("thigh" + side, "shin" + side, thigh)
		_point_bone("shin" + side, "foot" + side, shin)
	_flatten_feet()

func _grab_pairs(key: String) -> Dictionary:
	var k := key.to_upper()
	if k.begins_with("TRICK:"):
		k = k.substr(6)
	elif k.begins_with("GTRICK:"):
		k = k.substr(7)
	else:
		match k:
			"AIR_COMBO_1", "VERT_STALL":
				return {"L": "L"}
			"AIR_COMBO_2", "GRIND_COMBO_2", "VERT_TRANSFER":
				return {"R": "R"}
			"AIR_COMBO_3":
				return {"L": "L", "R": "R"}
		return {}
	if k.contains("UNITY") or k.contains("CROSSOVER") or k.contains("SKATE CROSS") or k.contains("CYBER"):
		return {}
	if k.contains("FLYING FISH") or k.contains("ROCKET") and not k.contains("CROSS ROCKET"):
		return {"L": "L", "R": "R"}
	if k.contains("CROSS ROCKET"):
		return {"L": "R", "R": "L"}
	if k.contains("BUDNIK"):
		return {"L": "L"}
	if k.contains("NEAR MUTE"):
		return {"R": "R"}
	if k.contains("SAFETY") and (k.contains("MUTE") or k.contains("BIO") or k.contains("CORK") or k.contains("FLAT")):
		return {"R": "R"}
	if k.contains("STALE JUDO") or (k.contains("JUDO") and not k.contains("BIO")):
		return {"R": "L"}
	if k.contains("STALE") or k.contains("METHOD"):
		return {"R": "R"}
	if k.contains("MUTE"):
		return {"R": "L"}
	if k.contains("LK") and not k.contains("BACKFLIP"):
		return {"R": "R"}
	return {}

func _solve_two_bone(a_name: String, b_name: String, c_name: String, target: Vector3, pole: Vector3) -> void:
	var a := _bp(a_name)
	var b := _bp(b_name)
	var c := _bp(c_name)
	var l1 := a.distance_to(b)
	var l2 := b.distance_to(c)
	if l1 < 0.0001 or l2 < 0.0001:
		return
	var to_target := target - a
	if to_target.length() < 0.0001:
		return
	var dir := to_target.normalized()
	var dist := clampf(to_target.length(), absf(l1 - l2) + 0.001, l1 + l2 - 0.001)
	var bend := pole - dir * pole.dot(dir)
	if bend.length() < 0.0001:
		bend = (b - a) - dir * (b - a).dot(dir)
	if bend.length() < 0.0001:
		bend = dir.cross(Vector3.UP)
	if bend.length() < 0.0001:
		bend = dir.cross(Vector3.RIGHT)
	bend = bend.normalized()
	var along := (l1 * l1 - l2 * l2 + dist * dist) / (2.0 * dist)
	var height := sqrt(maxf(0.0, l1 * l1 - along * along))
	var mid := a + dir * along + bend * height
	_point_bone(a_name, b_name, mid - a)
	_point_bone(b_name, c_name, a + dir * dist - _bp(b_name))

func _apply_grab_ik(key: String) -> void:
	var pairs := _grab_pairs(key)
	if pairs.is_empty():
		return
	# Bring the torso toward the skates when the arms cannot reach them.
	for iteration in range(2):
		var needs_lean := false
		for hand in pairs:
			var foot: String = pairs[hand]
			var reach := _bp("arm" + hand).distance_to(_bp("forearm" + hand)) + _bp("forearm" + hand).distance_to(_bp("hand" + hand))
			if _bp("arm" + hand).distance_to(_bp("foot" + foot)) > reach * 0.92:
				needs_lean = true
		if needs_lean and _torso_angle() < 38.0:
			_correct_torso(minf(38.0, _torso_angle() + 18.0))

	for hand in pairs:
		var foot: String = pairs[hand]
		if not (bones.has("arm" + hand) and bones.has("forearm" + hand) and bones.has("hand" + hand) and bones.has("foot" + foot)):
			continue
		var shoulder := _bp("arm" + hand)
		var reach := shoulder.distance_to(_bp("forearm" + hand)) + _bp("forearm" + hand).distance_to(_bp("hand" + hand))
		var ankle := _bp("foot" + foot)
		if shoulder.distance_to(ankle) > reach * 0.90:
			var hip := _bp("thigh" + foot)
			var leg_out := _anatomical_left() if foot == "L" else -_anatomical_left()
			var thigh_len := hip.distance_to(_bp("shin" + foot))
			var shin_len := _bp("shin" + foot).distance_to(ankle)
			# Prefer a natural knee angle of roughly 100 degrees.
			var natural := sqrt(thigh_len * thigh_len + shin_len * shin_len + 2.0 * thigh_len * shin_len * cos(deg_to_rad(100.0)))
			var best := shoulder + (ankle - shoulder).normalized() * reach * 0.86
			var best_score := INF
			for i in range(25):
				var candidate := ankle
				if i > 0:
					var ring := 0 if i <= 8 else (1 if i <= 16 else 2)
					var angle := TAU * float((i - 1) % 8) / 8.0
					var radius := reach * (0.35 + 0.25 * float(ring))
					var offset := Vector3.DOWN * cos(angle) + _polish_forward * sin(angle)
					if ring == 2:
						offset = (offset + leg_out * 0.7).normalized()
					candidate = shoulder + offset * radius
				else:
					candidate = best
				var score := candidate.distance_to(ankle) + absf(candidate.distance_to(hip) - natural) * 1.5
				if candidate.distance_to(shoulder) > reach * 0.92:
					score += 10.0
				if score < best_score:
					best_score = score
					best = candidate
			var pole := _polish_forward + Vector3.UP * 0.25 + leg_out * 0.45
			_solve_two_bone("thigh" + foot, "shin" + foot, "foot" + foot, best, pole)
		ankle = _bp("foot" + foot)
		var outward := _anatomical_left() if hand == "L" else -_anatomical_left()
		var target := ankle + (shoulder - ankle).normalized() * 0.025
		_solve_two_bone("arm" + hand, "forearm" + hand, "hand" + hand, target, outward - _polish_forward * 0.35 + Vector3.DOWN * 0.2)

func _direct_spray_arms() -> void:
	if _spray_weight <= 0.0:
		return
	var names := ["armL", "forearmL", "armR", "forearmR"]
	var before := {}
	for n in names:
		if not bones.has(n):
			return
		before[n] = skel.get_bone_pose_rotation(bones[n])
	skel.force_update_all_bone_transforms()
	var phase := _spray_time * TAU * 2.8
	var sweep := sin(phase)
	var arc := cos(phase)
	var left := _anatomical_left()
	var right := -left
	var forward := _polish_forward
	var upper := forward * 0.85 + right * (0.38 - sweep * 0.28) + Vector3.DOWN * (0.12 - arc * 0.10)
	var lower := forward * 0.90 + right * (0.05 - sweep * 0.48) + Vector3.UP * (0.18 + arc * 0.22)
	_point_bone("armR", "forearmR", upper)
	_point_bone("forearmR", "handR", lower)
	_point_bone("armL", "forearmL", left * 0.90 - forward * (0.15 + sweep * 0.10) + Vector3.DOWN * 0.25)
	_point_bone("forearmL", "handL", left * 0.85 + forward * 0.20 + Vector3.UP * (0.05 + arc * 0.08))
	for n in names:
		skel.set_bone_pose_rotation(bones[n], _slerp_q(before[n], skel.get_bone_pose_rotation(bones[n]), _spray_weight))
	skel.force_update_all_bone_transforms()

var _visual_target_drop := 0.0

func _blend_corrected_target(targets: Dictionary, key: String, w: float) -> void:
	var relevant := key in ["STRIDE", "BOOST", "AIR", "LAND", "WALL"] or key.begins_with("GRIND") or not _grab_pairs(key).is_empty()
	if not relevant or not bones.has("hips"):
		return
	# Correct the destination pose first, then crossfade from the pose actually displayed.
	for n in targets:
		if not _is_attachment_bone(String(n)):
			skel.set_bone_pose_rotation(bones[n], (targets[n] as Quaternion).normalized())
	var hi: int = bones["hips"]
	skel.set_bone_pose_position(hi, rest_hips_pos + Vector3(0.0, _visual_target_drop, 0.0) + _polish_right * _weight_shift)
	skel.force_update_all_bone_transforms()
	if key in ["STRIDE", "BOOST", "LAND"]:
		_plant_feet()
		skel.force_update_all_bone_transforms()
	var saved_spray := _spray_weight
	_spray_weight = 0.0
	_apply_visual_corrections(key, 1.0)
	_spray_weight = saved_spray
	for n in bones:
		if _is_attachment_bone(String(n)):
			continue
		var target := skel.get_bone_pose_rotation(bones[n])
		var src: Quaternion = blend_from_q.get(n, cur_rots[n])
		if _is_cloth(String(n)):
			# Preserve independent cloth motion, easing only the correction at state changes.
			var original: Quaternion = (targets[n] as Quaternion).normalized()
			if target.angle_to(original) < 0.0001:
				continue
		skel.set_bone_pose_rotation(bones[n], _slerp_q(src, target, w))
	var corrected_hip := skel.get_bone_pose_position(hi)
	corrected_hip.y = lerpf(rest_hips_pos.y + hip_from, corrected_hip.y, w)
	skel.set_bone_pose_position(hi, corrected_hip)
	skel.force_update_all_bone_transforms()

func _apply_visual_corrections(key: String, weight: float) -> void:
	if not bones.has("hips") or _neck_index() < 0:
		return
	var is_grind := key.begins_with("GRIND") 
	var grabs := _grab_pairs(key)
	var relevant := key in ["STRIDE", "BOOST", "AIR", "LAND", "WALL"] or is_grind or not grabs.is_empty()
	if not relevant:
		return

	var before := {}
	for n in bones:
		if not _is_attachment_bone(String(n)):
			before[n] = skel.get_bone_pose_rotation(bones[n])
	var hi: int = bones["hips"]
	var before_hip := skel.get_bone_pose_position(hi)
	skel.force_update_all_bone_transforms()

	match key:
		"STRIDE":
			_correct_torso(42.5)
			_plant_feet()
			skel.force_update_all_bone_transforms()
		"BOOST":
			_correct_torso(68.0)
			_plant_feet()
			skel.force_update_all_bone_transforms()
			for side in ["L", "R"]:
				var outward := _anatomical_left() if side == "L" else -_anatomical_left()
				_point_bone("arm" + side, "forearm" + side, -_polish_forward + Vector3.DOWN * 0.35 + outward * 0.22)
				_point_bone("forearm" + side, "hand" + side, -_polish_forward + Vector3.DOWN * 0.2 + outward * 0.12)
		"AIR":
			for side in ["L", "R"]:
				var outward := _anatomical_left() if side == "L" else -_anatomical_left()
				_point_bone("arm" + side, "forearm" + side, outward + Vector3.UP * 0.04)
				_point_bone("forearm" + side, "hand" + side, outward + Vector3.UP * 0.04)
		"LAND":
			_correct_torso(28.0)
			_set_bent_legs(60.0, 7.0)
			_level_contact_feet()
			_lower_to_soles()
		"WALL":
			_correct_torso(30.0)
			_set_bent_legs(92.0, 10.0, -8.0)
			_level_contact_feet()
			_lower_to_soles()
		_:
			if is_grind:
				if key == "GRIND0":
					_correct_torso(30.0)
					_correct_twist(45.0)
					_correct_torso(30.0)
				_flatten_feet()
				_lower_to_soles()

	if not grabs.is_empty():
		_apply_grab_ik(key)
		if is_grind:
			_lower_to_soles()

	var blend := clampf(weight, 0.0, 1.0)
	var spray_reduce := 1.0 - _spray_weight
	for n in before:
		var amount := blend
		if not (String(n).begins_with("thigh") or String(n).begins_with("shin") or String(n).begins_with("foot") or String(n).begins_with("toe") or n == "hips"):
			amount *= spray_reduce
		elif _spray_weight > 0.0 and not is_grind and key != "WALL":
			amount *= spray_reduce
		var corrected := skel.get_bone_pose_rotation(bones[n])
		skel.set_bone_pose_rotation(bones[n], _slerp_q(before[n], corrected, amount))
	var hip_amount := blend
	if _spray_weight > 0.0 and not is_grind and key != "WALL":
		hip_amount *= spray_reduce
	skel.set_bone_pose_position(hi, before_hip.lerp(skel.get_bone_pose_position(hi), hip_amount))
	skel.force_update_all_bone_transforms()

# ---- Contrasting markers make the controller-driven wheel rotation visible ----
func _decorate_wheels() -> void:
	if skel == null:
		return
	for child in skel.get_children():
		if child is BoneAttachment3D and String(child.name) in ["LeftFootSkate", "RightFootSkate"]:
			for wheel in child.get_children():
				if wheel is MeshInstance3D and not wheel.has_meta("spoke_markers"):
					_add_wheel_markers(wheel as MeshInstance3D)

func _add_wheel_markers(wheel: MeshInstance3D) -> void:
	wheel.set_meta("spoke_markers", true)
	var radius := 0.034
	var width := 0.020
	if wheel.mesh is CylinderMesh:
		var cyl := wheel.mesh as CylinderMesh
		radius = cyl.top_radius
		width = cyl.height
	var light := StandardMaterial3D.new()
	light.albedo_color = Color(0.96, 0.96, 0.88)
	light.emission_enabled = true
	light.emission = Color(0.75, 0.75, 0.68)
	light.emission_energy_multiplier = 0.65
	light.roughness = 0.6
	var dark := StandardMaterial3D.new()
	dark.albedo_color = Color(0.015, 0.015, 0.025)
	dark.roughness = 0.7

	# Cylinder faces lie in the wheel's local XZ plane; local Y is the axle.
	for i in range(3):
		var spoke := MeshInstance3D.new()
		spoke.name = "WheelSpoke%d" % i
		var mesh := BoxMesh.new()
		mesh.size = Vector3(radius * 1.75, width + 0.006, radius * 0.24)
		spoke.mesh = mesh
		spoke.material_override = light if i != 1 else dark
		spoke.rotation.y = PI * float(i) / 3.0
		spoke.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		wheel.add_child(spoke)

	for i in range(4):
		var stripe := MeshInstance3D.new()
		stripe.name = "WheelStripe%d" % i
		var mesh := BoxMesh.new()
		mesh.size = Vector3(radius * 0.30, width + 0.004, radius * 0.48)
		stripe.mesh = mesh
		stripe.material_override = light if i % 2 == 0 else dark
		var angle := TAU * float(i) / 4.0
		stripe.position = Vector3(cos(angle) * radius, 0.0, sin(angle) * radius)
		stripe.rotation.y = -angle
		stripe.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		wheel.add_child(stripe)
