class_name WardrobeManager
extends RefCounted

## Modular Wardrobe & Visual FX Customization Manager (v2.0 §7D).
## Anchored directly to 4a8c29d's split-mesh & BoneAttachment3D roller-skate architecture:
##   - Surface 0: Body (head, torso/shirt, pants, limbs)
##   - Surface 1: Split Jacket / Outerwear (with secondary coatFront*/coatBack* cloth bones)
##   - Surface 2: Split Roller Skates (boots/frames) + LeftFootSkate / RightFootSkate wheel attachments
##   - Bone sockets: Head (glasses/shades), Neck (jewelry)
##   - FX slots: skate_trail, trick_trail, blur_lines

const SAVE_VERSION := 1
const DEFAULT_SAVE_PATH := "user://cyberskate_wardrobe.json"

const SURFACE_BODY := 0
const SURFACE_JACKET := 1
const SURFACE_SKATES := 2

const WHEEL_ATTACHMENTS := ["LeftFootSkate", "RightFootSkate"]

const SLOT_ORDER: PackedStringArray = [
	"skates",
	"jacket",
	"hoodie",
	"shirt",
	"pants",
	"glasses",
	"shades",
	"jewelry",
	"skate_trail",
	"trick_trail",
	"blur_lines",
]

const SLOTS := {
	"skates": {
		"id": "skates",
		"name": "Roller Skates",
		"category": "gear",
		"anchor_type": "surface_and_wheels",
		"surface_index": SURFACE_SKATES,
		"bone_name": "LeftFoot",
		"socket_name": "",
		"supports_color": true,
		"supports_mesh_swap": true,
		"default_item": "inline_pro_stock",
	},
	"jacket": {
		"id": "jacket",
		"name": "Jacket",
		"category": "outerwear",
		"anchor_type": "surface",
		"surface_index": SURFACE_JACKET,
		"bone_name": "Spine2",
		"socket_name": "",
		"supports_color": true,
		"supports_mesh_swap": true,
		"default_item": "signature_split_jacket",
	},
	"hoodie": {
		"id": "hoodie",
		"name": "Hoodie",
		"category": "outerwear",
		"anchor_type": "surface",
		"surface_index": SURFACE_JACKET,
		"bone_name": "Spine2",
		"socket_name": "",
		"supports_color": true,
		"supports_mesh_swap": true,
		"default_item": "none",
	},
	"shirt": {
		"id": "shirt",
		"name": "Shirt",
		"category": "clothing",
		"anchor_type": "surface",
		"surface_index": SURFACE_BODY,
		"bone_name": "Spine1",
		"socket_name": "",
		"supports_color": true,
		"supports_mesh_swap": true,
		"default_item": "signature_tee",
	},
	"pants": {
		"id": "pants",
		"name": "Pants",
		"category": "clothing",
		"anchor_type": "surface",
		"surface_index": SURFACE_BODY,
		"bone_name": "Hips",
		"socket_name": "",
		"supports_color": true,
		"supports_mesh_swap": true,
		"default_item": "signature_pants",
	},
	"glasses": {
		"id": "glasses",
		"name": "Glasses",
		"category": "accessory",
		"anchor_type": "bone_socket",
		"surface_index": -1,
		"bone_name": "Head",
		"socket_name": "WardrobeSocket_Glasses",
		"socket_offset": Vector3(0.0, 0.055, 0.095),
		"supports_color": true,
		"supports_mesh_swap": true,
		"default_item": "none",
	},
	"shades": {
		"id": "shades",
		"name": "Shades",
		"category": "accessory",
		"anchor_type": "bone_socket",
		"surface_index": -1,
		"bone_name": "Head",
		"socket_name": "WardrobeSocket_Shades",
		"socket_offset": Vector3(0.0, 0.055, 0.102),
		"supports_color": true,
		"supports_mesh_swap": true,
		"default_item": "none",
	},
	"jewelry": {
		"id": "jewelry",
		"name": "Jewelry",
		"category": "accessory",
		"anchor_type": "bone_socket",
		"surface_index": -1,
		"bone_name": "Neck",
		"socket_name": "WardrobeSocket_Jewelry",
		"socket_offset": Vector3(0.0, -0.02, 0.075),
		"supports_color": true,
		"supports_mesh_swap": true,
		"default_item": "none",
	},
	"skate_trail": {
		"id": "skate_trail",
		"name": "Skate Trail",
		"category": "fx",
		"anchor_type": "fx",
		"surface_index": -1,
		"bone_name": "",
		"socket_name": "",
		"supports_color": true,
		"supports_mesh_swap": false,
		"default_item": "neon_ribbon",
	},
	"trick_trail": {
		"id": "trick_trail",
		"name": "Trick Trail",
		"category": "fx",
		"anchor_type": "fx",
		"surface_index": -1,
		"bone_name": "",
		"socket_name": "",
		"supports_color": true,
		"supports_mesh_swap": false,
		"default_item": "cyber_spark",
	},
	"blur_lines": {
		"id": "blur_lines",
		"name": "Speed / Blur Lines",
		"category": "fx",
		"anchor_type": "fx",
		"surface_index": -1,
		"bone_name": "",
		"socket_name": "",
		"supports_color": true,
		"supports_mesh_swap": false,
		"default_item": "jsrf_boost_pull",
	},
}

const DEFAULT_RIDER_PALETTES := {
	"chrom": {"primary": Color("#9B4DFF"), "accent": Color("#00E5FF")},
	"blaze": {"primary": Color("#FFC21A"), "accent": Color("#FFE066")},
	"talia": {"primary": Color("#2E8BFF"), "accent": Color("#7FC4FF")},
	"volt": {"primary": Color("#29B6FF"), "accent": Color("#8FDCFF")},
}

var _loadouts: Dictionary = {}


func _init() -> void:
	for rid in DEFAULT_RIDER_PALETTES.keys():
		_loadouts[str(rid)] = _build_default_loadout(str(rid))


static func list_slot_ids() -> PackedStringArray:
	return SLOT_ORDER.duplicate()


static func has_slot(slot_id: String) -> bool:
	return SLOTS.has(slot_id.strip_edges().to_lower())


static func get_slot_definition(slot_id: String) -> Dictionary:
	var key := slot_id.strip_edges().to_lower()
	if not SLOTS.has(key):
		return {}
	return (SLOTS[key] as Dictionary).duplicate(true)


func _build_default_loadout(rider_id: String) -> Dictionary:
	var rid := rider_id.strip_edges().to_lower()
	var pal: Dictionary = DEFAULT_RIDER_PALETTES.get(
		rid,
		{"primary": Color("#00E5FF"), "accent": Color("#FF4D9D")}
	)
	var primary: Color = pal["primary"]
	var accent: Color = pal["accent"]
	var slots_dict: Dictionary = {}
	for sid in SLOT_ORDER:
		var def: Dictionary = SLOTS[sid]
		var is_fx := str(def["category"]) == "fx"
		var is_default_tinted := (sid == "skates" or is_fx)
		var slot_color := Color.WHITE
		if sid == "skate_trail":
			slot_color = primary
		elif sid == "trick_trail" or sid == "blur_lines":
			slot_color = accent
		elif sid == "skates":
			slot_color = primary
		slots_dict[sid] = {
			"item_id": str(def["default_item"]),
			"mesh_path": "",
			"color": slot_color,
			"accent_color": accent,
			"tint_enabled": is_default_tinted,
			"visible": str(def["default_item"]) != "none",
			"style": "default",
			"intensity": 1.0,
		}
	return {
		"rider_id": rid,
		"slots": slots_dict,
	}


func _ensure_loadout(rider_id: String) -> Dictionary:
	var rid := rider_id.strip_edges().to_lower()
	if not _loadouts.has(rid):
		_loadouts[rid] = _build_default_loadout(rid)
	return _loadouts[rid] as Dictionary


func get_loadout(rider_id: String) -> Dictionary:
	return _ensure_loadout(rider_id).duplicate(true)


func reset_rider(rider_id: String) -> Dictionary:
	var rid := rider_id.strip_edges().to_lower()
	_loadouts[rid] = _build_default_loadout(rid)
	return (_loadouts[rid] as Dictionary).duplicate(true)


func set_slot_item(rider_id: String, slot_id: String, item_id: String, mesh_path: String = "") -> bool:
	var key := slot_id.strip_edges().to_lower()
	if not SLOTS.has(key):
		return false
	var loadout := _ensure_loadout(rider_id)
	var slot_state: Dictionary = (loadout["slots"] as Dictionary)[key]
	slot_state["item_id"] = item_id
	slot_state["mesh_path"] = mesh_path
	slot_state["visible"] = (item_id != "" and item_id != "none")
	# Jacket and hoodie share the split outerwear surface: equipping hoodie hides jacket and vice versa.
	if key == "hoodie" and slot_state["visible"]:
		((loadout["slots"] as Dictionary)["jacket"] as Dictionary)["visible"] = false
	elif key == "jacket" and slot_state["visible"]:
		((loadout["slots"] as Dictionary)["hoodie"] as Dictionary)["visible"] = false
	return true


func set_slot_color(
	rider_id: String,
	slot_id: String,
	color: Color,
	accent_color: Color = Color(0.0, 0.0, 0.0, 0.0)
) -> bool:
	var key := slot_id.strip_edges().to_lower()
	if not SLOTS.has(key):
		return false
	var loadout := _ensure_loadout(rider_id)
	var slot_state: Dictionary = (loadout["slots"] as Dictionary)[key]
	slot_state["color"] = color
	slot_state["tint_enabled"] = true
	if accent_color.a > 0.0:
		slot_state["accent_color"] = accent_color
	return true


func set_slot_visible(rider_id: String, slot_id: String, is_visible: bool) -> bool:
	var key := slot_id.strip_edges().to_lower()
	if not SLOTS.has(key):
		return false
	var loadout := _ensure_loadout(rider_id)
	var slot_state: Dictionary = (loadout["slots"] as Dictionary)[key]
	slot_state["visible"] = is_visible
	return true


func set_fx_preset(
	rider_id: String,
	slot_id: String,
	color: Color,
	style: String = "default",
	intensity: float = 1.0
) -> bool:
	var key := slot_id.strip_edges().to_lower()
	if not SLOTS.has(key) or str((SLOTS[key] as Dictionary)["category"]) != "fx":
		return false
	var loadout := _ensure_loadout(rider_id)
	var slot_state: Dictionary = (loadout["slots"] as Dictionary)[key]
	slot_state["color"] = color
	slot_state["tint_enabled"] = true
	slot_state["style"] = style if style != "" else "default"
	slot_state["intensity"] = clampf(intensity, 0.0, 2.5)
	slot_state["visible"] = float(slot_state["intensity"]) > 0.0
	return true


func build_skater_fx_customization(rider_id: String) -> Dictionary:
	var loadout := _ensure_loadout(rider_id)
	var slots: Dictionary = loadout["slots"]
	var skate_fx: Dictionary = slots["skate_trail"]
	var trick_fx: Dictionary = slots["trick_trail"]
	var blur_fx: Dictionary = slots["blur_lines"]
	return {
		"fx": {
			"trail_color": skate_fx["color"],
			"trick_color": trick_fx["color"],
			"boost_color": blur_fx["color"],
			"trail_style": str(skate_fx["style"]),
			"intensity": float(skate_fx["intensity"]),
			"blur_intensity": float(blur_fx["intensity"]),
		},
	}


func apply_to_rider_root(rider_root: Node3D, rider_id: String) -> Dictionary:
	var summary := {
		"ok": false,
		"rider_id": rider_id.strip_edges().to_lower(),
		"surfaces_updated": 0,
		"wheels_updated": 0,
		"sockets_updated": 0,
	}
	if rider_root == null:
		return summary

	var loadout := _ensure_loadout(rider_id)
	var slots: Dictionary = loadout["slots"]
	var mesh_inst := _find_primary_mesh(rider_root)
	var skel := _find_skeleton(rider_root)

	if mesh_inst != null and mesh_inst.mesh != null:
		var surface_count := mesh_inst.mesh.get_surface_count()

		# Surface 0 (Body: shirt/pants tint if explicitly enabled)
		if surface_count > SURFACE_BODY:
			var body_slot: Dictionary = slots["shirt"]
			if not bool(body_slot["tint_enabled"]) and bool((slots["pants"] as Dictionary)["tint_enabled"]):
				body_slot = slots["pants"]
			if _apply_surface_tint(mesh_inst, SURFACE_BODY, body_slot, false):
				summary["surfaces_updated"] = int(summary["surfaces_updated"]) + 1

		# Surface 1 (Split Jacket / Hoodie outerwear)
		if surface_count > SURFACE_JACKET:
			var outer_slot: Dictionary = slots["hoodie"] if bool((slots["hoodie"] as Dictionary)["visible"]) else slots["jacket"]
			if _apply_surface_tint(mesh_inst, SURFACE_JACKET, outer_slot, true):
				summary["surfaces_updated"] = int(summary["surfaces_updated"]) + 1

		# Surface 2 (Split Roller Skates)
		if surface_count > SURFACE_SKATES:
			var skates_slot: Dictionary = slots["skates"]
			if _apply_surface_tint(mesh_inst, SURFACE_SKATES, skates_slot, false):
				summary["surfaces_updated"] = int(summary["surfaces_updated"]) + 1

	# Spinning wheel BoneAttachment3D emission tint (4a8c29d LeftFootSkate / RightFootSkate)
	if skel != null:
		var skates_slot: Dictionary = slots["skates"]
		var wheel_color: Color = skates_slot["color"]
		for att_name in WHEEL_ATTACHMENTS:
			var att := skel.get_node_or_null(NodePath(att_name))
			if att == null:
				continue
			for ch in att.get_children():
				if ch is MeshInstance3D:
					var wmi := ch as MeshInstance3D
					var wmat := _get_editable_material(wmi, 0)
					if wmat is StandardMaterial3D:
						var sm := wmat as StandardMaterial3D
						sm.emission_enabled = true
						sm.emission = wheel_color
						summary["wheels_updated"] = int(summary["wheels_updated"]) + 1

		# Bone sockets for modular accessories (glasses, shades, jewelry)
		for acc_slot_id in ["glasses", "shades", "jewelry"]:
			if _apply_accessory_socket(skel, acc_slot_id, slots[acc_slot_id]):
				summary["sockets_updated"] = int(summary["sockets_updated"]) + 1

	summary["ok"] = true
	return summary


func _apply_surface_tint(
	mi: MeshInstance3D,
	surface_idx: int,
	slot_state: Dictionary,
	allow_hide_alpha: bool
) -> bool:
	var mat := _get_editable_material(mi, surface_idx)
	if mat == null:
		return false

	var base_key := "wardrobe_base_albedo_%d" % surface_idx
	if mat is StandardMaterial3D:
		var sm := mat as StandardMaterial3D
		if not mi.has_meta(base_key):
			mi.set_meta(base_key, sm.albedo_color)
		var base_col: Color = mi.get_meta(base_key)
		var target_col: Color = slot_state["color"] if bool(slot_state["tint_enabled"]) else base_col
		if allow_hide_alpha and not bool(slot_state["visible"]):
			sm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
			sm.albedo_color = Color(target_col.r, target_col.g, target_col.b, 0.0)
		else:
			if allow_hide_alpha and sm.transparency == BaseMaterial3D.TRANSPARENCY_ALPHA and base_col.a >= 0.99:
				sm.transparency = BaseMaterial3D.TRANSPARENCY_DISABLED
			sm.albedo_color = Color(target_col.r, target_col.g, target_col.b, base_col.a)
		return true
	elif mat is ShaderMaterial:
		var shm := mat as ShaderMaterial
		var target_col: Color = slot_state["color"] if bool(slot_state["tint_enabled"]) else Color.WHITE
		shm.set_shader_parameter("wardrobe_tint", target_col)
		shm.set_shader_parameter("wardrobe_visible", 1.0 if bool(slot_state["visible"]) else 0.0)
		return true
	return false


func _apply_accessory_socket(skel: Skeleton3D, slot_id: String, slot_state: Dictionary) -> bool:
	var def: Dictionary = SLOTS[slot_id]
	var bone_name := str(def["bone_name"])
	var socket_name := str(def["socket_name"])
	if bone_name == "" or socket_name == "" or skel.find_bone(bone_name) < 0:
		return false

	var existing := skel.get_node_or_null(NodePath(socket_name))
	var is_vis := bool(slot_state["visible"])
	var mesh_path := str(slot_state.get("mesh_path", ""))

	if not is_vis and existing == null:
		return false

	var att: BoneAttachment3D = existing as BoneAttachment3D
	if att == null:
		att = BoneAttachment3D.new()
		att.name = socket_name
		att.bone_name = bone_name
		skel.add_child(att)

	att.visible = is_vis
	if mesh_path != "" and ResourceLoader.exists(mesh_path):
		var prev_path := str(att.get_meta("wardrobe_mesh_path", ""))
		if prev_path != mesh_path:
			for ch in att.get_children():
				ch.queue_free()
			var res := load(mesh_path)
			if res is PackedScene:
				var inst := (res as PackedScene).instantiate()
				if inst is Node3D:
					(inst as Node3D).position = def.get("socket_offset", Vector3.ZERO)
				att.add_child(inst)
			elif res is Mesh:
				var acc_mi := MeshInstance3D.new()
				acc_mi.mesh = res as Mesh
				acc_mi.position = def.get("socket_offset", Vector3.ZERO)
				att.add_child(acc_mi)
			att.set_meta("wardrobe_mesh_path", mesh_path)

	if bool(slot_state["tint_enabled"]):
		var tint: Color = slot_state["color"]
		for ch in att.get_children():
			if ch is MeshInstance3D:
				var mat := _get_editable_material(ch as MeshInstance3D, 0)
				if mat is StandardMaterial3D:
					(mat as StandardMaterial3D).albedo_color = tint
	return true


func _get_editable_material(mi: MeshInstance3D, surface_idx: int) -> Material:
	if mi == null or mi.mesh == null or surface_idx < 0 or surface_idx >= mi.mesh.get_surface_count():
		return null
	var ov := mi.get_surface_override_material(surface_idx)
	if ov != null:
		return ov
	var active := mi.get_active_material(surface_idx)
	if active == null:
		return null
	var dup := active.duplicate() as Material
	mi.set_surface_override_material(surface_idx, dup)
	return dup


func _find_primary_mesh(node: Node) -> MeshInstance3D:
	if node is MeshInstance3D:
		var mi := node as MeshInstance3D
		if mi.mesh != null and mi.mesh.get_surface_count() >= 1:
			return mi
	for ch in node.get_children():
		var found := _find_primary_mesh(ch)
		if found != null:
			return found
	return null


func _find_skeleton(node: Node) -> Skeleton3D:
	if node is Skeleton3D:
		return node as Skeleton3D
	for ch in node.get_children():
		var found := _find_skeleton(ch)
		if found != null:
			return found
	return null


func to_dict() -> Dictionary:
	var out_riders: Dictionary = {}
	for rid in _loadouts.keys():
		var loadout: Dictionary = _loadouts[rid]
		var out_slots: Dictionary = {}
		var slots: Dictionary = loadout["slots"]
		for sid in SLOT_ORDER:
			var s: Dictionary = slots[sid]
			out_slots[sid] = {
				"item_id": str(s["item_id"]),
				"mesh_path": str(s["mesh_path"]),
				"color": "#" + (s["color"] as Color).to_html(true),
				"accent_color": "#" + (s["accent_color"] as Color).to_html(true),
				"tint_enabled": bool(s["tint_enabled"]),
				"visible": bool(s["visible"]),
				"style": str(s["style"]),
				"intensity": float(s["intensity"]),
			}
		out_riders[str(rid)] = {
			"rider_id": str(rid),
			"slots": out_slots,
		}
	return {
		"version": SAVE_VERSION,
		"riders": out_riders,
	}


func from_dict(data: Dictionary) -> bool:
	if typeof(data) != TYPE_DICTIONARY or not data.has("riders"):
		return false
	var riders_raw = data["riders"]
	if typeof(riders_raw) != TYPE_DICTIONARY:
		return false

	for rid_raw in (riders_raw as Dictionary).keys():
		var rid := str(rid_raw).strip_edges().to_lower()
		var base := _build_default_loadout(rid)
		var entry = (riders_raw as Dictionary)[rid_raw]
		if typeof(entry) == TYPE_DICTIONARY and (entry as Dictionary).has("slots"):
			var raw_slots = (entry as Dictionary)["slots"]
			if typeof(raw_slots) == TYPE_DICTIONARY:
				for sid in SLOT_ORDER:
					if not (raw_slots as Dictionary).has(sid):
						continue
					var rs = (raw_slots as Dictionary)[sid]
					if typeof(rs) != TYPE_DICTIONARY:
						continue
					var dst: Dictionary = (base["slots"] as Dictionary)[sid]
					if (rs as Dictionary).has("item_id"):
						dst["item_id"] = str((rs as Dictionary)["item_id"])
					if (rs as Dictionary).has("mesh_path"):
						dst["mesh_path"] = str((rs as Dictionary)["mesh_path"])
					if (rs as Dictionary).has("color"):
						dst["color"] = _parse_color((rs as Dictionary)["color"], dst["color"])
					if (rs as Dictionary).has("accent_color"):
						dst["accent_color"] = _parse_color((rs as Dictionary)["accent_color"], dst["accent_color"])
					if (rs as Dictionary).has("tint_enabled"):
						dst["tint_enabled"] = bool((rs as Dictionary)["tint_enabled"])
					if (rs as Dictionary).has("visible"):
						dst["visible"] = bool((rs as Dictionary)["visible"])
					if (rs as Dictionary).has("style"):
						dst["style"] = str((rs as Dictionary)["style"])
					if (rs as Dictionary).has("intensity"):
						dst["intensity"] = clampf(float((rs as Dictionary)["intensity"]), 0.0, 2.5)
		_loadouts[rid] = base
	return true


func save_to_user(path: String = DEFAULT_SAVE_PATH) -> int:
	var f := FileAccess.open(path, FileAccess.WRITE)
	if f == null:
		return FileAccess.get_open_error()
	f.store_string(JSON.stringify(to_dict(), "\t"))
	f.close()
	return OK


func load_from_user(path: String = DEFAULT_SAVE_PATH) -> int:
	if not FileAccess.file_exists(path):
		return ERR_FILE_NOT_FOUND
	var f := FileAccess.open(path, FileAccess.READ)
	if f == null:
		return FileAccess.get_open_error()
	var text := f.get_as_text()
	f.close()
	var parsed = JSON.parse_string(text)
	if typeof(parsed) != TYPE_DICTIONARY:
		return ERR_PARSE_ERROR
	return OK if from_dict(parsed as Dictionary) else ERR_INVALID_DATA


static func _parse_color(value, fallback: Color) -> Color:
	if value is Color:
		return value as Color
	if typeof(value) == TYPE_STRING and Color.html_is_valid(str(value)):
		return Color.html(str(value))
	return fallback


static func validate() -> Dictionary:
	var errors: Array[String] = []
	if SLOTS.size() != 11 or SLOT_ORDER.size() != 11:
		errors.append("Expected 11 wardrobe/FX slots, got SLOTS=%d SLOT_ORDER=%d" % [SLOTS.size(), SLOT_ORDER.size()])
	for sid in SLOT_ORDER:
		if not SLOTS.has(sid):
			errors.append("SLOT_ORDER entry missing in SLOTS: %s" % sid)
	return {
		"ok": errors.is_empty(),
		"slot_count": SLOTS.size(),
		"default_riders": DEFAULT_RIDER_PALETTES.size(),
		"errors": errors,
	}
