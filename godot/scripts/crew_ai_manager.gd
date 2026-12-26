class_name CrewAIManager
extends Node3D

# Lightweight roller-skating crew, street encounters and zero-bail challenges.

signal world_skater_nearby(skater_data: Dictionary)
signal challenge_started(challenge: Dictionary)
signal challenge_progress(challenge: Dictionary)
signal challenge_completed(challenge: Dictionary, won: bool)
signal crew_member_recruited(skater_data: Dictionary, crew_size: int)

const PROXIMITY_RADIUS := 5.5
const CHECKPOINT_RADIUS := 3.8
const CHALLENGE_TYPES := ["trick_duel", "race", "tag_duel"]

const WORLD_SKATERS := [
	{"id": "nova", "name": "NOVA", "style": "Freestyle spins", "color": "#FF3CAC", "greeting": "Show me three clean hits!"},
	{"id": "kairo", "name": "KAIRO", "style": "Street racing", "color": "#39FF88", "greeting": "Think you can keep up?"},
	{"id": "mika", "name": "MIKA", "style": "Graffiti flow", "color": "#FF7A2F", "greeting": "Let's paint the night market."},
	{"id": "echo", "name": "ECHO", "style": "Rail dancing", "color": "#B8FF3D", "greeting": "Join the rhythm, join the crew."},
]

const SPAWN_CANDIDATES := [
	Vector3(-5.5, 0.0, 21.0),
	Vector3(7.0, 0.0, 5.0),
	Vector3(-9.0, 0.0, -5.0),
	Vector3(6.0, 0.0, -18.0),
	Vector3(-12.0, 0.0, 25.0),
	Vector3(16.0, 0.0, -4.0),
	Vector3(-7.0, 0.0, -25.0),
	Vector3(14.0, 0.0, 28.0),
]

var player: CharacterBody3D
var arena: Node3D
var wingmen: Dictionary = {}
var world_skaters: Dictionary = {}
var recruited: Array[String] = []
var nearby_id := ""
var challenge: Dictionary = {}

var _initialized := false
var _time := 0.0
var _rng := RandomNumberGenerator.new()
var _rails: Array[Dictionary] = []
var _meshes: Dictionary = {}
var _materials: Dictionary = {}
var _objective_root: Node3D
var _heading := Vector3.FORWARD
var _last_player_pos := Vector3.ZERO
var _rail_refresh := 0.0
var _challenge_serial := 0

func _ready() -> void:
	top_level = true
	global_transform = Transform3D.IDENTITY
	if not _initialized:
		call_deferred("_discover_scene")

func _discover_scene() -> void:
	if _initialized or not is_inside_tree():
		return
	var host := get_parent()
	if host == null:
		return
	var found_player: CharacterBody3D
	var found_arena: Node3D
	for child in host.get_children():
		if child is CharacterBody3D and child.has_method("get_hud_state"):
			found_player = child
		elif child is Node3D and child.has_method("get_rail_definitions"):
			found_arena = child
	if found_player != null and found_arena != null:
		setup(found_player, found_arena)

func setup(player_node: CharacterBody3D, arena_node: Node3D) -> void:
	if _initialized and player == player_node and arena == arena_node:
		return
	_disconnect_sources()
	for child in get_children():
		child.queue_free()
	wingmen.clear()
	world_skaters.clear()
	recruited.clear()
	challenge.clear()
	nearby_id = ""
	player = player_node
	arena = arena_node
	if player == null or arena == null:
		_initialized = false
		return
	_rng.randomize()
	_refresh_rails()
	_objective_root = Node3D.new()
	_objective_root.name = "ChallengeObjectives"
	add_child(_objective_root)
	player.connect("rider_changed", _on_rider_changed)
	player.connect("trick_performed", _on_player_trick)
	if arena.has_signal("graffiti_sprayed"):
		arena.connect("graffiti_sprayed", _on_graffiti_sprayed)
	_initialized = true
	_last_player_pos = player.global_position
	_heading = _player_forward()
	_sync_crew()
	_spawn_world_skaters()

func _disconnect_sources() -> void:
	if is_instance_valid(player):
		if player.is_connected("rider_changed", _on_rider_changed):
			player.disconnect("rider_changed", _on_rider_changed)
		if player.is_connected("trick_performed", _on_player_trick):
			player.disconnect("trick_performed", _on_player_trick)
	if is_instance_valid(arena) and arena.has_signal("graffiti_sprayed"):
		if arena.is_connected("graffiti_sprayed", _on_graffiti_sprayed):
			arena.disconnect("graffiti_sprayed", _on_graffiti_sprayed)

func _vec(v: Variant) -> Vector3:
	if v is Vector3:
		return v
	if v is Array and (v as Array).size() >= 3:
		return Vector3(float(v[0]), float(v[1]), float(v[2]))
	return Vector3.ZERO

func _arr(v: Vector3) -> Array:
	return [v.x, v.y, v.z]

func _color(v: Variant) -> Color:
	if v is Color:
		return v
	if v is String:
		return Color(v)
	if v is Array and (v as Array).size() >= 3:
		return Color(float(v[0]), float(v[1]), float(v[2]))
	return Color("#00E5FF")

func _flat(v: Vector3) -> Vector3:
	return Vector3(v.x, 0.0, v.z)

func _player_forward() -> Vector3:
	var yaw := float(player.get("facing_yaw"))
	return Vector3(-sin(yaw), 0.0, -cos(yaw))

func _core_riders() -> Array:
	var script_res := player.get_script() as Script
	var constants := script_res.get_script_constant_map()
	return constants.get("RIDERS", [])

func _active_rider_id() -> String:
	var riders := _core_riders()
	var index := int(player.get("active_rider_idx"))
	return str(riders[index]["id"])

func get_crew_roster() -> Array:
	var roster: Array = []
	if not _initialized or not is_instance_valid(player):
		return roster
	var active := _active_rider_id()
	for r in _core_riders():
		var id := str(r["id"])
		var entry := {
			"id": id,
			"name": str(r["name"]),
			"color": _color_array(_color(r["color"])),
			"style": str(r.get("tagline", "")),
			"recruited": false,
			"is_active": id == active,
			"state": str(player.get("state")) if id == active else "SKATE",
		}
		if wingmen.has(id):
			var w: Dictionary = wingmen[id]
			entry["state"] = w["state"]
			entry["rail_index"] = w["rail"]
			entry["position"] = _arr((w["node"] as Node3D).global_position)
		elif id == active:
			entry["position"] = _arr(player.global_position)
		roster.append(entry)
	for id in recruited:
		var w: Dictionary = wingmen.get(id, {})
		if w.is_empty():
			continue
		var entry: Dictionary = (w["data"] as Dictionary).duplicate(true)
		entry["is_active"] = false
		entry["recruited"] = true
		entry["state"] = w["state"]
		entry["rail_index"] = w["rail"]
		entry["position"] = _arr((w["node"] as Node3D).global_position)
		roster.append(entry)
	return roster

func get_world_skaters() -> Array:
	var result: Array = []
	for id in world_skaters:
		result.append(_world_data(str(id)))
	return result

func get_challenge_state() -> Dictionary:
	var result := challenge.duplicate(true)
	if result.is_empty():
		result = {"active": false, "status": "idle", "type": "", "progress": 0, "target": 0, "time_remaining": 0.0}
	result["nearby_skater"] = _world_data(nearby_id) if world_skaters.has(nearby_id) else {}
	return result

func _color_array(c: Color) -> Array:
	return [c.r, c.g, c.b, c.a]

func _world_data(id: String) -> Dictionary:
	if not world_skaters.has(id):
		return {}
	var w: Dictionary = world_skaters[id]
	var data: Dictionary = (w["data"] as Dictionary).duplicate(true)
	data["position"] = _arr((w["node"] as Node3D).global_position)
	data["recruited"] = false
	return data

func _material(color: Color, neon: bool = false) -> StandardMaterial3D:
	var key := color.to_html() + ("_neon" if neon else "_solid")
	if _materials.has(key):
		return _materials[key]
	var mat := StandardMaterial3D.new()
	mat.albedo_color = color
	mat.roughness = 0.65
	if neon:
		mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_materials[key] = mat
	return mat

func _mesh(kind: String) -> Mesh:
	if _meshes.has(kind):
		return _meshes[kind]
	var mesh: PrimitiveMesh
	match kind:
		"sphere":
			var sphere := SphereMesh.new()
			sphere.radius = 0.5
			sphere.height = 1.0
			sphere.radial_segments = 8
			sphere.rings = 4
			mesh = sphere
		"wheel":
			var wheel := CylinderMesh.new()
			wheel.top_radius = 0.5
			wheel.bottom_radius = 0.5
			wheel.height = 1.0
			wheel.radial_segments = 8
			wheel.rings = 1
			mesh = wheel
		"ring":
			var ring := TorusMesh.new()
			ring.inner_radius = 0.85
			ring.outer_radius = 1.0
			ring.rings = 20
			ring.ring_segments = 6
			mesh = ring
		_:
			var box := BoxMesh.new()
			box.size = Vector3.ONE
			mesh = box
	_meshes[kind] = mesh
	return mesh

func _part(parent: Node3D, kind: String, pos: Vector3, size: Vector3, mat: Material, part_name: String = "") -> MeshInstance3D:
	var part := MeshInstance3D.new()
	if not part_name.is_empty():
		part.name = part_name
	part.mesh = _mesh(kind)
	part.material_override = mat
	part.position = pos
	part.scale = size
	part.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(part)
	return part

func _build_rig(data: Dictionary) -> Dictionary:
	var id := str(data["id"])
	var color := _color(data["color"])
	var neon := _material(color, true)
	var dark := _material(Color("#171827"))
	var jacket := _material(color.darkened(0.35))
	var skin := _material(Color("#D9A27F"))
	var root := Node3D.new()
	root.name = "Crew_" + id
	add_child(root)
	var body := Node3D.new()
	body.name = "Body"
	root.add_child(body)
	_part(body, "box", Vector3(0, 1.16, 0), Vector3(0.48, 0.58, 0.28), jacket, "Jacket")
	_part(body, "box", Vector3(0, 1.18, -0.15), Vector3(0.12, 0.50, 0.025), neon, "NeonStripe")
	_part(body, "sphere", Vector3(0, 1.65, 0), Vector3(0.32, 0.36, 0.32), skin, "Head")
	_part(body, "sphere", Vector3(0, 1.75, 0.015), Vector3(0.36, 0.23, 0.36), neon, "Helmet")
	_part(body, "box", Vector3(0, 1.67, -0.16), Vector3(0.29, 0.07, 0.04), dark, "Visor")
	var arms: Array[Node3D] = []
	var legs: Array[Node3D] = []
	var wheels: Array[MeshInstance3D] = []
	var trails: Array[CPUParticles3D] = []
	for side in [-1.0, 1.0]:
		var arm := Node3D.new()
		arm.position = Vector3(side * 0.31, 1.40, 0)
		body.add_child(arm)
		_part(arm, "box", Vector3(side * 0.04, -0.25, 0), Vector3(0.14, 0.52, 0.16), jacket)
		_part(arm, "sphere", Vector3(side * 0.04, -0.53, 0), Vector3(0.14, 0.14, 0.14), neon)
		arms.append(arm)
		var leg := Node3D.new()
		leg.position = Vector3(side * 0.14, 0.87, 0)
		body.add_child(leg)
		_part(leg, "box", Vector3(0, -0.34, 0), Vector3(0.18, 0.66, 0.20), dark)
		_part(leg, "box", Vector3(0, -0.70, -0.04), Vector3(0.17, 0.14, 0.34), neon, "InlineSkate")
		for z in [-0.15, 0.0, 0.12]:
			var wheel := _part(leg, "wheel", Vector3(0, -0.81, z), Vector3(0.11, 0.07, 0.11), dark)
			wheel.rotation.z = PI * 0.5
			wheels.append(wheel)
		legs.append(leg)
		var trail := CPUParticles3D.new()
		trail.name = "SkateTrail"
		trail.amount = 12
		trail.lifetime = 0.32
		trail.local_coords = false
		trail.emitting = false
		trail.direction = Vector3(0, 0.1, 1)
		trail.spread = 5.0
		trail.initial_velocity_min = 0.1
		trail.initial_velocity_max = 0.4
		trail.gravity = Vector3.ZERO
		trail.mesh = _mesh("box")
		trail.material_override = neon
		trail.scale_amount_min = 0.055
		trail.scale_amount_max = 0.09
		trail.position = Vector3(side * 0.14, 0.08, 0.18)
		trail.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		root.add_child(trail)
		trails.append(trail)
	return {
		"id": id, "data": data.duplicate(true), "node": root, "body": body,
		"arms": arms, "legs": legs, "wheels": wheels, "trails": trails,
		"state": "SKATE", "rail": -1, "distance": 0.0, "direction": 1.0,
		"rail_cooldown": 0.0, "transition": 0.0, "transition_start": Vector3.ZERO,
		"jump_time": 0.0, "jump_timer": 1.5 + _rng.randf() * 2.5,
		"speed": 0.0, "phase": _rng.randf() * TAU, "appear": 1.0,
		"grind_count": 0, "marker": null,
	}

func _make_ring(parent: Node3D, color: Color, radius: float, pos: Vector3) -> MeshInstance3D:
	return _part(parent, "ring", pos, Vector3(radius, radius, radius), _material(color, true), "NeonRing")

func _label(parent: Node3D, text: String, color: Color, pos: Vector3) -> Label3D:
	var label := Label3D.new()
	label.text = text
	label.font_size = 40
	label.pixel_size = 0.009
	label.outline_size = 10
	label.modulate = color
	label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	label.no_depth_test = false
	label.position = pos
	parent.add_child(label)
	return label

func _formation(slot: int) -> Vector3:
	var side := -1.0 if slot % 2 == 0 else 1.0
	var row := int(slot / 2)
	var right := _heading.cross(Vector3.UP).normalized()
	return right * side * (1.8 + float(row) * 1.35) - _heading * (0.8 + float(row) * 1.6)

func _clamp_arena(p: Vector3) -> Vector3:
	var local := arena.to_local(p)
	local.x = clampf(local.x, -64.0, 64.0)
	local.z = clampf(local.z, -64.0, 64.0)
	return arena.to_global(local)

func _sync_crew(spawn_position: Variant = null) -> void:
	if not _initialized:
		return
	var active := _active_rider_id()
	var desired: Dictionary = {}
	for r in _core_riders():
		var id := str(r["id"])
		if id == active:
			continue
		var color: Color = r["color"]
		var fx: Dictionary = r.get("fx", {})
		if player.has_method("get_rider_profile"):
			var profile: Dictionary = player.call("get_rider_profile", _core_riders().find(r))
			fx = profile.get("fx", fx)
		desired[id] = {
			"id": id, "name": str(r["name"]), "color": _color_array(color),
			"trail_color": _color_array(_color(fx.get("trail_color", color))),
			"style": str(r.get("tagline", "")), "recruited": false,
		}
	for id in recruited:
		if wingmen.has(id):
			desired[id] = wingmen[id]["data"]

	for id in wingmen.keys():
		if not desired.has(id):
			var old: Dictionary = wingmen[id]
			if spawn_position == null:
				spawn_position = (old["node"] as Node3D).global_position
			(old["node"] as Node3D).visible = false
			(old["node"] as Node3D).queue_free()
			wingmen.erase(id)

	var slot := 0
	for id in desired:
		if not wingmen.has(id):
			var w := _build_rig(desired[id])
			var node := w["node"] as Node3D
			node.global_position = _clamp_arena(spawn_position as Vector3) if spawn_position is Vector3 else _clamp_arena(player.global_position + _formation(slot))
			w["appear"] = 0.0
			node.scale = Vector3.ONE * 0.05
			_apply_trail_color(w)
			wingmen[id] = w
		slot += 1

func _apply_trail_color(w: Dictionary) -> void:
	var data: Dictionary = w["data"]
	var c := _color(data.get("trail_color", data["color"]))
	for trail in w["trails"]:
		(trail as CPUParticles3D).material_override = _material(c, true)

func _on_rider_changed(_index: int, _data: Dictionary) -> void:
	_sync_crew()

func _spawn_world_skaters() -> void:
	var candidates: Array = SPAWN_CANDIDATES.duplicate()
	# Keep one encounter close to the starting area and randomize the others.
	var first: Vector3 = candidates.pop_front()
	_shuffle(candidates)
	candidates.push_front(first)
	var types: Array = CHALLENGE_TYPES.duplicate()
	types.append(CHALLENGE_TYPES[_rng.randi_range(0, CHALLENGE_TYPES.size() - 1)])
	_shuffle(types)
	for i in range(WORLD_SKATERS.size()):
		var src: Dictionary = WORLD_SKATERS[i]
		var color := Color(str(src["color"]))
		var data := {
			"id": str(src["id"]), "name": str(src["name"]), "style": str(src["style"]),
			"color": _color_array(color), "trail_color": _color_array(color),
			"greeting": str(src["greeting"]), "challenge_type": str(types[i]),
			"recruited": false,
		}
		var w := _build_rig(data)
		var node := w["node"] as Node3D
		node.name = "WorldSkater_" + str(src["id"])
		var home := arena.to_global(candidates[i] as Vector3)
		home.y = _ground_height(home, home.y)
		node.global_position = home
		w["home"] = home
		w["roam_angle"] = _rng.randf() * TAU
		var marker := Node3D.new()
		marker.name = "EncounterMarker"
		node.add_child(marker)
		_make_ring(marker, color, 0.85, Vector3(0, 0.06, 0))
		_make_ring(marker, color, 0.42, Vector3(0, 2.35, 0))
		_part(marker, "wheel", Vector3(0, 2.75, 0), Vector3(0.10, 0.65, 0.10), _material(color, true), "Beacon")
		var label := _label(marker, str(data["name"]) + "\n[E] CHALLENGE", color, Vector3(0, 3.15, 0))
		w["marker"] = marker
		w["label"] = label
		world_skaters[str(src["id"])] = w

func _shuffle(items: Array) -> void:
	for i in range(items.size() - 1, 0, -1):
		var j := _rng.randi_range(0, i)
		var temp: Variant = items[i]
		items[i] = items[j]
		items[j] = temp

func _refresh_rails() -> void:
	_rails.clear()
	if arena == null or not arena.has_method("get_rail_definitions"):
		return
	var defs: Array = arena.call("get_rail_definitions")
	for i in range(defs.size()):
		var d: Dictionary = defs[i]
		var points: Array[Vector3] = []
		var cumulative: Array[float] = [0.0]
		for p in d.get("points", []):
			points.append(arena.to_global(_vec(p)) + Vector3.UP * 0.08)
		if points.size() < 2:
			continue
		for j in range(points.size() - 1):
			cumulative.append(cumulative[-1] + points[j].distance_to(points[j + 1]))
		_rails.append({"index": int(d.get("index", i)), "points": points, "cumulative": cumulative, "length": cumulative[-1]})

func _rail_lookup(index: int) -> Dictionary:
	for rail in _rails:
		if int(rail["index"]) == index:
			return rail
	return {}

func _sample_rail(index: int, distance: float) -> Dictionary:
	var rail := _rail_lookup(index)
	if rail.is_empty():
		return {}
	var points: Array = rail["points"]
	var cumulative: Array = rail["cumulative"]
	var d := clampf(distance, 0.0, float(rail["length"]))
	for j in range(points.size() - 1):
		if d <= float(cumulative[j + 1]) or j == points.size() - 2:
			var a: Vector3 = points[j]
			var b: Vector3 = points[j + 1]
			var length := maxf(0.0001, float(cumulative[j + 1]) - float(cumulative[j]))
			return {"position": a.lerp(b, clampf((d - float(cumulative[j])) / length, 0.0, 1.0)), "tangent": (b - a).normalized()}
	return {}

func _project_rail(rail: Dictionary, p: Vector3) -> Dictionary:
	var points: Array = rail["points"]
	var cumulative: Array = rail["cumulative"]
	var best_d := INF
	var best_s := 0.0
	var best_t := Vector3.FORWARD
	for j in range(points.size() - 1):
		var a: Vector3 = points[j]
		var b: Vector3 = points[j + 1]
		var ab := b - a
		var t := clampf((p - a).dot(ab) / maxf(ab.length_squared(), 0.0001), 0.0, 1.0)
		var q := a + ab * t
		var d := p.distance_to(q)
		if d < best_d:
			best_d = d
			best_s = lerpf(float(cumulative[j]), float(cumulative[j + 1]), t)
			best_t = ab.normalized()
	return {"gap": best_d, "distance": best_s, "tangent": best_t}

func _ground_height(p: Vector3, fallback: float = 0.0) -> float:
	if not is_inside_tree():
		return fallback
	var query := PhysicsRayQueryParameters3D.create(Vector3(p.x, maxf(p.y, arena.global_position.y) + 1.2, p.z), Vector3(p.x, arena.global_position.y - 5.0, p.z), 1)
	var hit := get_world_3d().direct_space_state.intersect_ray(query)
	if not hit.is_empty():
		return (hit["position"] as Vector3).y
	return fallback

func _physics_process(delta: float) -> void:
	if not _initialized:
		return
	if not is_instance_valid(player) or not is_instance_valid(arena):
		queue_free()
		return
	_time += delta
	_rail_refresh -= delta
	if _rail_refresh <= 0.0:
		_rail_refresh = 2.0
		if "rails" in arena and (arena.get("rails") as Array).size() != _rails.size():
			_refresh_rails()

	var pv: Vector3 = player.velocity
	var horizontal := _flat(pv)
	if horizontal.length() > 1.0 and str(player.get("state")) != "POWER_POLE":
		_heading = _heading.slerp(horizontal.normalized(), 1.0 - exp(-5.0 * delta)).normalized() if _heading.dot(horizontal.normalized()) > -0.98 else horizontal.normalized()

	var slot := 0
	for id in wingmen:
		_step_wingman(wingmen[id], slot, delta)
		slot += 1
	for id in world_skaters:
		_step_world_skater(world_skaters[id], delta)
	_update_proximity()
	_update_challenge(delta)
	_animate_objectives()
	_last_player_pos = player.global_position

func _try_wingman_rail(w: Dictionary, slot: int) -> void:
	if float(w["rail_cooldown"]) > 0.0 or _rails.is_empty():
		return
	var node := w["node"] as Node3D
	var player_grinding := str(player.get("state")) == "GRIND"
	var player_rail := int(player.get("grind_rail_idx"))
	var best: Dictionary = {}
	var best_score := INF
	var best_projection: Dictionary = {}
	for rail in _rails:
		var projection := _project_rail(rail, player.global_position)
		var gap := float(projection["gap"])
		var preferred := player_grinding and int(rail["index"]) == player_rail
		if gap > (5.0 if player_grinding else 3.2):
			continue
		if not player_grinding:
			# Independent rail attempts happen periodically while skating nearby.
			if float(player.get("horiz_speed")) < 5.0:
				continue
			if sin(_time * 1.3 + float(w["phase"])) < 0.65:
				continue
		var score := gap - (2.0 if preferred else 0.0)
		# Spread wingmen across parallel rails when available.
		if player_grinding and slot % 2 == 1 and not preferred:
			score -= 1.0
		if score < best_score:
			best_score = score
			best = rail
			best_projection = projection
	if best.is_empty():
		return
	var tangent: Vector3 = best_projection["tangent"]
	var direction := 1.0 if tangent.dot(_heading) >= 0.0 else -1.0
	if player_grinding and int(best["index"]) == player_rail:
		direction = float(player.get("grind_dir"))
	var offset := (1.4 + float(slot) * 0.65)
	var distance := float(best_projection["distance"]) - direction * offset
	var length := float(best["length"])
	if distance < 0.0 or distance > length:
		distance = clampf(float(best_projection["distance"]), 0.0, length)
	if (direction > 0.0 and distance > length - 2.0) or (direction < 0.0 and distance < 2.0):
		return
	w["rail"] = int(best["index"])
	w["distance"] = distance
	w["direction"] = direction
	w["state"] = "RAIL_APPROACH"
	w["transition"] = 0.0
	w["transition_start"] = node.global_position
	w["jump_time"] = 0.0

func _leave_rail(w: Dictionary) -> void:
	w["rail"] = -1
	w["state"] = "JUMP"
	w["jump_time"] = 0.001
	w["rail_cooldown"] = 1.4 + _rng.randf() * 0.8
	var node := w["node"] as Node3D
	w["jump_origin_y"] = node.global_position.y

func _step_wingman(w: Dictionary, slot: int, delta: float) -> void:
	var node := w["node"] as Node3D
	var before := node.global_position
	w["rail_cooldown"] = maxf(0.0, float(w["rail_cooldown"]) - delta)
	w["appear"] = minf(1.0, float(w["appear"]) + delta * 4.0)
	var appear := float(w["appear"])
	node.scale = Vector3.ONE * maxf(0.05, appear * appear * (3.0 - 2.0 * appear))

	var player_pos := player.global_position
	if before.distance_to(player_pos) > 40.0:
		# Recover only after a teleport or an extreme separation.
		node.global_position = _clamp_arena(player_pos + _formation(slot))
		w["state"] = "SKATE"
		w["rail"] = -1
		w["jump_time"] = 0.0
		before = node.global_position

	var state := str(w["state"])
	if state == "SKATE":
		_try_wingman_rail(w, slot)
		state = str(w["state"])

	var player_speed := float(player.get("horiz_speed"))
	if state == "RAIL_APPROACH" or state == "GRIND":
		var rail := _rail_lookup(int(w["rail"]))
		if rail.is_empty():
			_leave_rail(w)
		else:
			var direction := float(w["direction"])
			var distance := float(w["distance"])
			var projection := _project_rail(rail, player_pos)
			var desired := float(projection["distance"]) - direction * (1.4 + float(slot) * 0.65)
			var speed := maxf(player_speed, 8.0)
			speed += clampf((desired - distance) * direction * 2.0, -5.0, 12.0)
			distance += direction * maxf(speed, 2.0) * delta
			w["distance"] = distance
			var sample := _sample_rail(int(w["rail"]), distance)
			var target: Vector3 = sample["position"]
			if state == "RAIL_APPROACH":
				w["transition"] = minf(1.0, float(w["transition"]) + delta / 0.28)
				var t := float(w["transition"])
				node.global_position = (w["transition_start"] as Vector3).lerp(target, t) + Vector3.UP * sin(t * PI) * 0.65
				if t >= 1.0:
					w["state"] = "GRIND"
					w["grind_count"] = int(w["grind_count"]) + 1
			else:
				node.global_position = target
			var tangent: Vector3 = (sample["tangent"] as Vector3) * direction
			_face(node, tangent, delta)
			var player_far := node.global_position.distance_to(player_pos) > 13.0
			var player_left := str(player.get("state")) != "GRIND" and node.global_position.distance_to(player_pos) > 7.0
			if distance <= 0.0 or distance >= float(rail["length"]) or player_far or player_left:
				_leave_rail(w)
		_finish_animation(w, before, delta, 0.0)
		return

	var target := player_pos + _formation(slot)
	var moving := player_speed > 1.0
	var carve := sin(_time * 2.2 + float(w["phase"]))
	if moving:
		target += _heading.cross(Vector3.UP).normalized() * carve * 0.45
	target = _clamp_arena(target)

	var player_state := str(player.get("state"))
	var ground := _ground_height(target, arena.global_position.y)
	if player_state == "AIR":
		# Wingmen echo the player's jumps with a small individual variation.
		target.y = maxf(ground, player_pos.y - 0.12 * float(slot % 2))
	else:
		target.y = ground

	var current := node.global_position
	var base_y := current.y
	var previous_jump := _jump_offset(w)
	base_y -= previous_jump

	if state == "JUMP" or float(w["jump_time"]) > 0.0:
		w["jump_time"] = float(w["jump_time"]) + delta
		if float(w["jump_time"]) >= 0.65:
			w["jump_time"] = 0.0
			w["state"] = "SKATE"
	elif moving:
		w["jump_timer"] = float(w["jump_timer"]) - delta
		if float(w["jump_timer"]) <= 0.0:
			w["jump_time"] = 0.001
			w["state"] = "JUMP"
			w["jump_timer"] = 2.8 + _rng.randf() * 3.2

	var gap := _flat(target - current).length()
	var follow := 5.5 + clampf(gap * 0.65, 0.0, 12.0)
	var next := current.lerp(target, 1.0 - exp(-follow * delta))
	next.y = lerpf(base_y, target.y, 1.0 - exp(-10.0 * delta)) + _jump_offset(w)
	node.global_position = next
	var motion := _flat(next - before)
	if motion.length() > 0.015:
		_face(node, motion, delta)
	_finish_animation(w, before, delta, carve if moving else 0.0)

func _jump_offset(w: Dictionary) -> float:
	var t := float(w["jump_time"])
	if t <= 0.0:
		return 0.0
	return sin(clampf(t / 0.65, 0.0, 1.0) * PI) * 0.9

func _face(node: Node3D, direction: Vector3, delta: float) -> void:
	var flat := _flat(direction)
	if flat.length() < 0.001:
		return
	var yaw := atan2(-flat.x, -flat.z)
	node.rotation.y = wrapf(node.rotation.y + wrapf(yaw - node.rotation.y, -PI, PI) * (1.0 - exp(-12.0 * delta)), -PI, PI)

func _finish_animation(w: Dictionary, before: Vector3, delta: float, carve: float) -> void:
	var node := w["node"] as Node3D
	var speed := node.global_position.distance_to(before) / maxf(delta, 0.0001)
	w["speed"] = speed
	var body := w["body"] as Node3D
	var state := str(w["state"])
	var phase := _time * 5.0 + float(w["phase"])
	var amount := clampf(speed / 12.0, 0.0, 1.0)
	body.rotation.z = lerpf(body.rotation.z, -carve * 0.24 * amount, 1.0 - exp(-10.0 * delta))
	body.position.y = -0.08 * amount if state == "GRIND" else absf(sin(phase)) * 0.025 * amount
	var arms: Array = w["arms"]
	var legs: Array = w["legs"]
	for i in range(2):
		var side := -1.0 if i == 0 else 1.0
		var arm := arms[i] as Node3D
		var leg := legs[i] as Node3D
		var spread := 0.85 if state in ["GRIND", "JUMP", "RAIL_APPROACH"] else 0.28
		arm.rotation.z = side * spread
		arm.rotation.x = sin(phase + float(i) * PI) * 0.35 * amount
		leg.rotation.z = side * (0.08 + 0.10 * sin(phase + float(i) * PI) * amount)
		leg.rotation.x = -0.25 if state == "JUMP" else sin(phase + float(i) * PI) * 0.12 * amount
	for wheel in w["wheels"]:
		(wheel as MeshInstance3D).rotate_object_local(Vector3.UP, speed * delta / 0.055)
	for trail in w["trails"]:
		(trail as CPUParticles3D).emitting = speed > 2.0

func _step_world_skater(w: Dictionary, delta: float) -> void:
	var node := w["node"] as Node3D
	var before := node.global_position
	var id := str(w["id"])
	var racing := bool(challenge.get("active", false)) and str(challenge.get("type", "")) == "race" and str(challenge.get("skater_id", "")) == id
	if racing:
		var points: Array = challenge["checkpoints"]
		var progress := clampf(float(challenge["rival_progress"]), 0.0, 1.0)
		var route: Array = [challenge["start_position"]]
		route.append_array(points)
		var scaled := progress * float(route.size() - 1)
		var seg := mini(int(floor(scaled)), route.size() - 2)
		var a := _vec(route[seg])
		var b := _vec(route[seg + 1])
		var p := a.lerp(b, scaled - float(seg))
		p.y = _ground_height(p, arena.global_position.y)
		node.global_position = p
		_face(node, b - a, delta)
	else:
		var home: Vector3 = w["home"]
		var angle := float(w["roam_angle"])
		if id != nearby_id:
			angle += delta * 0.65
		else:
			angle += delta * 0.18
		w["roam_angle"] = angle
		var p := home + Vector3(cos(angle) * 1.6, 0.0, sin(angle) * 1.6)
		p.y = _ground_height(p, home.y)
		node.global_position = p
		_face(node, p - before, delta)
	var marker := w["marker"] as Node3D
	if marker != null:
		marker.rotation.y += delta * 1.8
		var label := w["label"] as Label3D
		label.visible = node.global_position.distance_to(player.global_position) < 22.0
	_finish_animation(w, before, delta, 0.45)

func _update_proximity() -> void:
	var best := ""
	var best_d := PROXIMITY_RADIUS
	if not bool(challenge.get("active", false)):
		for id in world_skaters:
			var node := world_skaters[id]["node"] as Node3D
			var d := player.global_position.distance_to(node.global_position)
			if d <= best_d:
				best_d = d
				best = str(id)
	if best != nearby_id:
		nearby_id = best
		if not best.is_empty():
			world_skater_nearby.emit(_world_data(best))

func _input(event: InputEvent) -> void:
	if not _initialized or not is_instance_valid(player) or bool(challenge.get("active", false)):
		return
	var interact := false
	var grind_key := false
	var y_button := false
	if event is InputEventKey:
		var key := event as InputEventKey
		if key.pressed and not key.echo and (key.physical_keycode == KEY_E or key.keycode == KEY_E):
			interact = true
			grind_key = true
	elif event is InputEventJoypadButton:
		var button := event as InputEventJoypadButton
		if button.pressed and button.button_index in [JOY_BUTTON_Y, JOY_BUTTON_BACK]:
			interact = true
			y_button = button.button_index == JOY_BUTTON_Y
	if not interact and InputMap.has_action("interact"):
		interact = event.is_action_pressed("interact")
	if not interact:
		return
	_update_proximity()
	if nearby_id.is_empty():
		return
	if start_challenge(nearby_id):
		if grind_key:
			player.set("_suppress_challenge_grind", true)
		if y_button:
			player.set("_suppress_challenge_y", true)
		get_viewport().set_input_as_handled()

func start_challenge(skater_id: String = "", challenge_type: String = "") -> bool:
	if not _initialized or bool(challenge.get("active", false)):
		return false
	var id := skater_id
	# Allow start_challenge("race") as a convenient override for the nearby skater.
	if id in CHALLENGE_TYPES and challenge_type.is_empty():
		challenge_type = id
		id = ""
	if id.is_empty():
		_update_proximity()
		id = nearby_id
	if id.is_empty() or not world_skaters.has(id):
		return false
	var w: Dictionary = world_skaters[id]
	var data: Dictionary = w["data"]
	var kind := challenge_type if not challenge_type.is_empty() else str(data["challenge_type"])
	if kind not in CHALLENGE_TYPES:
		return false
	_challenge_serial += 1
	var duration := 15.0
	var target := 1500
	var title := "TRICK DUEL"
	match kind:
		"race":
			duration = 20.0
			target = 3
			title = "STREET RACE"
		"tag_duel":
			duration = 30.0
			target = 2
			title = "TAG DUEL"
	challenge = {
		"id": _challenge_serial,
		"active": true,
		"status": "active",
		"type": kind,
		"title": title,
		"skater_id": id,
		"skater_name": str(data["name"]),
		"progress": 0,
		"target": target,
		"elapsed": 0.0,
		"duration": duration,
		"time_remaining": duration,
		"rival_progress": 0.0,
		"start_position": _arr(player.global_position),
		"checkpoints": [],
		"graffiti_targets": [],
		"sprayed_spots": [],
		"reward_points": 1500,
		"won": false,
		"message": "",
	}
	if kind == "race":
		challenge["checkpoints"] = _create_race_route()
	elif kind == "tag_duel":
		challenge["graffiti_targets"] = _graffiti_targets()
	nearby_id = ""
	_build_objectives()
	challenge_started.emit(get_challenge_state())
	return true

func _create_race_route() -> Array:
	var start := player.global_position
	var forward := _heading.normalized()
	var center := arena.to_global(Vector3.ZERO)
	var to_center := _flat(center - start)
	var directions: Array[Vector3] = [forward]
	if to_center.length() > 0.1:
		directions.append(to_center.normalized())
	for i in range(8):
		directions.append(forward.rotated(Vector3.UP, float(i + 1) * TAU / 9.0))
	var best: Array = []
	var best_score := -INF
	for direction in directions:
		var route: Array = []
		var score := 0.0
		var previous := start
		for i in range(3):
			var side := direction.cross(Vector3.UP).normalized()
			var bend := 0.0 if i == 0 else (2.5 if i == 1 else -1.5)
			var p := start + direction * float(i + 1) * 11.0 + side * bend
			p = _clamp_arena(p)
			p.y = arena.global_position.y
			var query := PhysicsRayQueryParameters3D.create(previous + Vector3.UP, p + Vector3.UP, 1)
			var hit := get_world_3d().direct_space_state.intersect_ray(query)
			if not hit.is_empty():
				score -= 30.0
			score += previous.distance_to(p)
			route.append(_arr(p))
			previous = p
		if direction == forward:
			score += 2.0
		if score > best_score:
			best_score = score
			best = route
	return best

func _graffiti_targets() -> Array:
	var result: Array = []
	if not arena.has_method("get_graffiti_spots"):
		return result
	for spot in arena.call("get_graffiti_spots"):
		if not bool(spot.get("interactive", false)):
			continue
		var pos := _vec(spot["position"])
		var normal := _vec(spot.get("normal", [0, 0, 1]))
		var world := arena.to_global(pos)
		var approach := arena.to_global(pos + normal * 1.5)
		approach.y = arena.global_position.y
		result.append({
			"id": str(spot["id"]),
			"position": _arr(world),
			"approach_position": _arr(approach),
			"sprayed": false,
			"distance": player.global_position.distance_to(world),
		})
	result.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a["distance"]) < float(b["distance"]))
	return result

func _build_objectives() -> void:
	for child in _objective_root.get_children():
		child.queue_free()
	var kind := str(challenge.get("type", ""))
	if kind == "race":
		var points: Array = challenge["checkpoints"]
		for i in range(points.size()):
			var marker := Node3D.new()
			marker.name = "Checkpoint_%d" % (i + 1)
			_objective_root.add_child(marker)
			marker.global_position = _vec(points[i])
			var color := Color("#00E5FF") if i < 2 else Color("#FFE066")
			var ring := _make_ring(marker, color, 2.5, Vector3(0, 1.5, 0))
			ring.rotation.x = PI * 0.5
			var previous := _vec(challenge["start_position"]) if i == 0 else _vec(points[i - 1])
			var direction := _flat(_vec(points[i]) - previous)
			marker.rotation.y = atan2(-direction.x, -direction.z)
			_label(marker, "FINISH" if i == 2 else "CHECKPOINT %d" % (i + 1), color, Vector3(0, 4.3, 0))
	elif kind == "tag_duel":
		for spot in challenge["graffiti_targets"]:
			var marker := Node3D.new()
			marker.name = "Tag_" + str(spot["id"])
			_objective_root.add_child(marker)
			marker.global_position = _vec(spot["approach_position"])
			var color := Color("#FF3CAC")
			_make_ring(marker, color, 1.1, Vector3(0, 0.12, 0))
			_label(marker, "SPRAY [G]", color, Vector3(0, 2.5, 0))
			marker.set_meta("spot_id", str(spot["id"]))

func _animate_objectives() -> void:
	if _objective_root == null or not bool(challenge.get("active", false)):
		return
	var index := 0
	for child in _objective_root.get_children():
		if child.is_queued_for_deletion():
			continue
		var marker := child as Node3D
		if str(challenge["type"]) == "race":
			var progress := int(challenge["progress"])
			marker.visible = index >= progress
			var pulse := 1.0 + (0.08 * sin(_time * 6.0) if index == progress else 0.0)
			marker.scale = Vector3.ONE * pulse
		elif str(challenge["type"]) == "tag_duel":
			marker.visible = not (str(marker.get_meta("spot_id", "")) in (challenge["sprayed_spots"] as Array))
		index += 1

func _on_player_trick(_trick_name: String, points: int, _combo_count: int, _combo_score: int) -> void:
	if not bool(challenge.get("active", false)) or str(challenge.get("type", "")) != "trick_duel":
		return
	challenge["progress"] = int(challenge["progress"]) + maxi(0, points)
	challenge_progress.emit(get_challenge_state())
	if int(challenge["progress"]) >= int(challenge["target"]):
		_complete_challenge(true, "Trick duel won!")

func _on_graffiti_sprayed(spot_id: String, _color_value: Color, _points: int) -> void:
	if not bool(challenge.get("active", false)) or str(challenge.get("type", "")) != "tag_duel":
		return
	var sprayed: Array = challenge["sprayed_spots"]
	if spot_id in sprayed:
		return
	var valid := false
	for spot in challenge["graffiti_targets"]:
		if str(spot["id"]) == spot_id:
			spot["sprayed"] = true
			valid = true
	if not valid:
		return
	sprayed.append(spot_id)
	challenge["progress"] = sprayed.size()
	challenge_progress.emit(get_challenge_state())
	if sprayed.size() >= int(challenge["target"]):
		_complete_challenge(true, "Tag duel won!")

func _update_challenge(delta: float) -> void:
	if not bool(challenge.get("active", false)):
		return
	challenge["elapsed"] = float(challenge["elapsed"]) + delta
	challenge["time_remaining"] = maxf(0.0, float(challenge["duration"]) - float(challenge["elapsed"]))
	var kind := str(challenge["type"])
	if kind == "race":
		var points: Array = challenge["checkpoints"]
		var route_length := 0.0
		var previous := _vec(challenge["start_position"])
		for p in points:
			route_length += _flat(_vec(p) - previous).length()
			previous = _vec(p)
		challenge["rival_progress"] = minf(1.0, float(challenge["rival_progress"]) + delta * 11.0 / maxf(route_length, 1.0))
		var index := int(challenge["progress"])
		if index < points.size():
			var cp := _vec(points[index])
			var current := player.global_position
			# Swept horizontal test prevents missing a checkpoint at high speed.
			var a := _flat(_last_player_pos)
			var b := _flat(current)
			var c := _flat(cp)
			var ab := b - a
			var t := clampf((c - a).dot(ab) / maxf(ab.length_squared(), 0.000001), 0.0, 1.0)
			var closest := a + ab * t
			if a.distance_to(b) > 12.0:
				closest = b
			if closest.distance_to(c) <= CHECKPOINT_RADIUS and absf(current.y - cp.y) < 6.0:
				challenge["progress"] = index + 1
				challenge_progress.emit(get_challenge_state())
				if int(challenge["progress"]) >= points.size():
					_complete_challenge(true, "Race won!")
					return
		if float(challenge["rival_progress"]) >= 1.0:
			_complete_challenge(false, "Your rival finished first. Challenge them again!")
			return
	else:
		challenge["rival_progress"] = minf(1.0, float(challenge["elapsed"]) / float(challenge["duration"]))
	if float(challenge["time_remaining"]) <= 0.0:
		_complete_challenge(false, "Time is up. Challenge them again!")

func _complete_challenge(won: bool, message: String) -> void:
	if not bool(challenge.get("active", false)):
		return
	challenge["active"] = false
	challenge["status"] = "won" if won else "lost"
	challenge["won"] = won
	challenge["message"] = message
	var id := str(challenge["skater_id"])
	for child in _objective_root.get_children():
		child.queue_free()
	var recruited_data: Dictionary = {}
	if won and world_skaters.has(id):
		var w: Dictionary = world_skaters[id]
		world_skaters.erase(id)
		recruited.append(id)
		var marker := w["marker"] as Node3D
		if marker != null:
			marker.queue_free()
		w["marker"] = null
		w["state"] = "SKATE"
		w["rail"] = -1
		w["rail_cooldown"] = 0.5
		(w["data"] as Dictionary)["recruited"] = true
		(w["node"] as Node3D).name = "Crew_" + id
		wingmen[id] = w
		player.set("total_score", int(player.get("total_score")) + int(challenge["reward_points"]))
		player.set("boost_energy", 100.0)
		recruited_data = (w["data"] as Dictionary).duplicate(true)
	challenge_completed.emit(get_challenge_state(), won)
	if not recruited_data.is_empty():
		crew_member_recruited.emit(recruited_data, get_crew_roster().size())

func cancel_challenge() -> void:
	if bool(challenge.get("active", false)):
		_complete_challenge(false, "Challenge cancelled.")
