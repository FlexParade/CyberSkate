extends Node3D

var rails: Array[Dictionary] = []
var wallride_walls: Array[Dictionary] = []
var boost_pads: Array[Dictionary] = []
var poles: Array[Dictionary] = []

const ARENA_HALF := 68.0

func _ready() -> void:
	_build_ground()
	_build_boundary_walls()
	_build_rails()
	_build_wallride_billboards()
	_build_ramps()
	_build_boost_pads()
	_build_poles()
	_build_night_market_props()
	_build_skyline()
	_mount_arena_manifest()

func _make_toon_mat(color: Color, emission: Color = Color.BLACK, emission_energy: float = 0.0, tex: Texture2D = null, emissive_tex: Texture2D = null) -> StandardMaterial3D:
	var mat := StandardMaterial3D.new()
	mat.albedo_color = color
	mat.diffuse_mode = StandardMaterial3D.DIFFUSE_TOON
	mat.specular_mode = StandardMaterial3D.SPECULAR_TOON
	mat.roughness = 0.65
	if tex != null:
		mat.albedo_texture = tex
	if emission_energy > 0.0 or emissive_tex != null:
		mat.emission_enabled = true
		mat.emission = emission
		mat.emission_energy_multiplier = maxf(emission_energy, 1.0)
		if emissive_tex != null:
			mat.emission_texture = emissive_tex
	return mat

func _make_asphalt_texture() -> ImageTexture:
	var sz := 256
	var img := Image.create(sz, sz, false, Image.FORMAT_RGBA8)
	img.fill(Color(0.11, 0.11, 0.17, 1.0))
	for y in range(sz):
		for x in range(sz):
			var border := (x < 3 or y < 3)
			var sub_grid := ((x == 128 or y == 128) and ((x + y) % 8 < 4))
			if border:
				img.set_pixel(x, y, Color(0.24, 0.34, 0.56, 1.0))
			elif sub_grid:
				img.set_pixel(x, y, Color(0.16, 0.19, 0.30, 1.0))
			else:
				var grain := float(((x * 37 + y * 17) & 15)) / 255.0 * 0.25
				img.set_pixel(x, y, Color(0.10 + grain, 0.10 + grain, 0.16 + grain * 1.2, 1.0))
	return ImageTexture.create_from_image(img)

func _build_ground() -> void:
	var body := StaticBody3D.new()
	body.name = "Ground"
	body.collision_layer = 1
	var col := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(ARENA_HALF * 2.0, 1.0, ARENA_HALF * 2.0)
	col.shape = box
	col.position = Vector3(0.0, -0.5, 0.0)
	body.add_child(col)

	var mi := MeshInstance3D.new()
	var plane := PlaneMesh.new()
	plane.size = Vector2(ARENA_HALF * 2.0, ARENA_HALF * 2.0)
	mi.mesh = plane
	var mat := _make_toon_mat(Color.WHITE, Color.BLACK, 0.0, _make_asphalt_texture())
	mat.uv1_scale = Vector3(28.0, 28.0, 1.0)
	mat.roughness = 0.78
	mi.material_override = mat
	body.add_child(mi)
	add_child(body)

	var flat := Area3D.new()
	flat.name = "FlatGroundTrigger"
	flat.add_to_group("flat_ground")
	flat.monitoring = false
	flat.monitorable = true
	flat.collision_layer = 8
	flat.collision_mask = 0
	var flat_col := CollisionShape3D.new()
	var flat_box := BoxShape3D.new()
	flat_box.size = Vector3(ARENA_HALF * 2.0, 0.55, ARENA_HALF * 2.0)
	flat_col.shape = flat_box
	flat_col.position = Vector3(0.0, 0.28, 0.0)
	flat.add_child(flat_col)
	add_child(flat)

	# Center glowing plaza ring + runway lines for visual speed readability
	var runway_mat := _make_toon_mat(Color(0.0, 0.9, 1.0), Color(0.0, 0.9, 1.0), 1.4)
	for x_off in [-6.5, 6.5]:
		var strip := MeshInstance3D.new()
		var sm := BoxMesh.new()
		sm.size = Vector3(0.22, 0.02, 76.0)
		strip.mesh = sm
		strip.position = Vector3(x_off, 0.015, 0.0)
		strip.material_override = runway_mat
		add_child(strip)

	var cross_mat := _make_toon_mat(Color(1.0, 0.25, 0.72), Color(1.0, 0.25, 0.72), 1.2)
	for z_off in [-30.0, 0.0, 30.0]:
		var cstrip := MeshInstance3D.new()
		var cm := BoxMesh.new()
		cm.size = Vector3(76.0, 0.02, 0.22)
		cstrip.mesh = cm
		cstrip.position = Vector3(0.0, 0.016, z_off)
		cstrip.material_override = cross_mat
		add_child(cstrip)

func _build_boundary_walls() -> void:
	var wall_mat := _make_toon_mat(Color(0.14, 0.12, 0.24))
	var trim_mat := _make_toon_mat(Color(0.0, 0.9, 1.0), Color(0.0, 0.9, 1.0), 1.8)
	var configs := [
		[Vector3(0, 2.5, -ARENA_HALF), Vector3(ARENA_HALF * 2.0, 5.0, 1.2)],
		[Vector3(0, 2.5, ARENA_HALF), Vector3(ARENA_HALF * 2.0, 5.0, 1.2)],
		[Vector3(-ARENA_HALF, 2.5, 0), Vector3(1.2, 5.0, ARENA_HALF * 2.0)],
		[Vector3(ARENA_HALF, 2.5, 0), Vector3(1.2, 5.0, ARENA_HALF * 2.0)],
	]
	for cfg in configs:
		var sb := StaticBody3D.new()
		sb.position = cfg[0]
		var cs := CollisionShape3D.new()
		var bs := BoxShape3D.new()
		bs.size = cfg[1]
		cs.shape = bs
		sb.add_child(cs)
		var mi := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = cfg[1]
		mi.mesh = bm
		mi.material_override = wall_mat
		sb.add_child(mi)
		var trim := MeshInstance3D.new()
		var tm := BoxMesh.new()
		tm.size = Vector3(cfg[1].x + 0.1, 0.22, cfg[1].z + 0.1)
		trim.mesh = tm
		trim.position = Vector3(0, 2.55, 0)
		trim.material_override = trim_mat
		sb.add_child(trim)
		add_child(sb)

func _add_rail(r_name: String, pts: PackedVector3Array, color: Color) -> void:
	rails.append({
		"name": r_name,
		"points": pts,
		"color": color,
	})
	var rail_mat := _make_toon_mat(color.lightened(0.25), color, 2.0)
	var post_mat := _make_toon_mat(Color(0.22, 0.24, 0.34))
	var holder := Node3D.new()
	holder.name = "Rail_" + r_name
	add_child(holder)

	for i in range(pts.size() - 1):
		var a := pts[i]
		var b := pts[i + 1]
		var diff := b - a
		var seg_len := diff.length()
		if seg_len < 0.05:
			continue
		var seg := MeshInstance3D.new()
		var cyl := CylinderMesh.new()
		cyl.top_radius = 0.095
		cyl.bottom_radius = 0.095
		cyl.height = seg_len
		cyl.radial_segments = 10
		seg.mesh = cyl
		seg.material_override = rail_mat
		var mid := (a + b) * 0.5
		var dir := diff.normalized()
		var up_ref := Vector3.UP if absf(dir.dot(Vector3.UP)) < 0.98 else Vector3.RIGHT
		var x_axis := up_ref.cross(dir).normalized()
		var z_axis := dir.cross(x_axis).normalized()
		seg.transform = Transform3D(Basis(x_axis, dir, z_axis), mid)
		holder.add_child(seg)

	# Support posts along the rail
	for i in range(pts.size()):
		if i == 0 or i == pts.size() - 1 or i % 2 == 0:
			var p := pts[i]
			if p.y > 0.2:
				var post := MeshInstance3D.new()
				var pc := CylinderMesh.new()
				pc.top_radius = 0.06
				pc.bottom_radius = 0.09
				pc.height = p.y
				pc.radial_segments = 8
				post.mesh = pc
				post.position = Vector3(p.x, p.y * 0.5, p.z)
				post.material_override = post_mat
				holder.add_child(post)

func _build_rails() -> void:
	# 1 & 2. Parallel Twin Center Rails (for instant lateral rail-to-rail jumps like BRC/JSRF!)
	var twin_l := PackedVector3Array()
	var twin_r := PackedVector3Array()
	for i in range(13):
		var t := float(i) / 12.0
		var z := lerpf(10.0, -34.0, t)
		var y := 1.15 + sin(t * PI) * 0.95
		twin_l.append(Vector3(-2.1, y, z))
		twin_r.append(Vector3(2.1, y, z))
	_add_rail("Twin Center Left", twin_l, Color(0.0, 0.92, 1.0))
	_add_rail("Twin Center Right", twin_r, Color(1.0, 0.2, 0.78))

	# 3. East Sweeping Neon Circuit Rail
	var east_pts := PackedVector3Array()
	for i in range(17):
		var t := float(i) / 16.0
		var ang := lerpf(-0.55, 1.15, t) * PI * 0.5
		var rad := 26.0
		var x := 12.0 + cos(ang) * rad * 0.85
		var z := -6.0 - sin(ang) * rad * 1.15
		var y := 1.35 + sin(t * PI * 2.0) * 0.45
		east_pts.append(Vector3(x, y, z))
	_add_rail("East Neon Circuit", east_pts, Color(1.0, 0.78, 0.12))

	# 4. West Market S-Curve Rail
	var west_pts := PackedVector3Array()
	for i in range(15):
		var t := float(i) / 14.0
		var z := lerpf(32.0, -28.0, t)
		var x := -22.0 + sin(t * PI * 2.0) * 6.0
		var y := 1.1 + cos(t * PI) * 0.35 + 0.35
		west_pts.append(Vector3(x, y, z))
	_add_rail("West Market S-Curve", west_pts, Color(0.62, 0.3, 1.0))

	# 5. North Skyline High Rail
	var north_pts := PackedVector3Array([
		Vector3(-24.0, 1.1, -44.0),
		Vector3(-12.0, 1.9, -46.0),
		Vector3(0.0, 2.3, -47.0),
		Vector3(12.0, 1.9, -46.0),
		Vector3(24.0, 1.1, -44.0),
	])
	_add_rail("North Skyline Rail", north_pts, Color(0.18, 1.0, 0.55))

	# 6. South Warmup Low Rail (right behind spawn)
	var south_pts := PackedVector3Array([
		Vector3(-16.0, 0.95, 34.0),
		Vector3(-6.0, 1.25, 36.0),
		Vector3(6.0, 1.25, 36.0),
		Vector3(16.0, 0.95, 34.0),
	])
	_add_rail("South Plaza Rail", south_pts, Color(0.16, 0.72, 1.0))

func _add_wallride_billboard(b_name: String, pos: Vector3, yaw_deg: float, width: float, height: float, tex_path: String, em_path: String, accent: Color) -> void:
	var root := StaticBody3D.new()
	root.name = "Wallride_" + b_name
	root.position = pos
	root.rotation_degrees = Vector3(0.0, yaw_deg, 0.0)
	add_child(root)

	var cs := CollisionShape3D.new()
	var bs := BoxShape3D.new()
	bs.size = Vector3(width, height, 0.7)
	cs.shape = bs
	root.add_child(cs)

	# Main billboard panel
	var tex: Texture2D = load(tex_path)
	var em_tex: Texture2D = load(em_path)
	var frame := MeshInstance3D.new()
	var fm := BoxMesh.new()
	fm.size = Vector3(width + 0.4, height + 0.4, 0.55)
	frame.mesh = fm
	frame.material_override = _make_toon_mat(Color(0.12, 0.12, 0.2), accent, 0.65)
	root.add_child(frame)

	var face_mat := StandardMaterial3D.new()
	face_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	face_mat.albedo_texture = tex
	face_mat.albedo_color = Color(0.95, 0.95, 1.0)
	for side in [-1.0, 1.0]:
		var face := MeshInstance3D.new()
		var qm := QuadMesh.new()
		qm.size = Vector2(width, height)
		face.mesh = qm
		face.position = Vector3(0.0, 0.0, 0.31 * side)
		if side < 0.0:
			face.rotation_degrees = Vector3(0.0, 180.0, 0.0)
		face.material_override = face_mat
		root.add_child(face)

	# Glowing top/bottom neon rail trim
	var trim_mat := _make_toon_mat(accent, accent, 2.2)
	for y_off in [-height * 0.5 - 0.18, height * 0.5 + 0.18]:
		var tr := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(width + 0.5, 0.16, 0.72)
		tr.mesh = bm
		tr.position = Vector3(0.0, y_off, 0.0)
		tr.material_override = trim_mat
		root.add_child(tr)

	# Register BOTH faces of the billboard as valid ~90 deg wallride surfaces!
	var basis_y := Basis(Vector3.UP, deg_to_rad(yaw_deg))
	var right_dir := basis_y.x.normalized()
	var normal_front := basis_y.z.normalized()
	wallride_walls.append({
		"name": b_name,
		"origin": pos + normal_front * 0.38,
		"right": right_dir,
		"up": Vector3.UP,
		"normal": normal_front,
		"half_width": width * 0.5,
		"half_height": height * 0.5,
	})
	wallride_walls.append({
		"name": b_name + " Back",
		"origin": pos - normal_front * 0.38,
		"right": -right_dir,
		"up": Vector3.UP,
		"normal": -normal_front,
		"half_width": width * 0.5,
		"half_height": height * 0.5,
	})

func _build_wallride_billboards() -> void:
	_add_wallride_billboard("CyberSkate Night Market", Vector3(-13.5, 3.0, -8.0), 90.0, 18.0, 5.2,
		"res://assets/arena/billboards/bb_cyberskate_nightmarket.png",
		"res://assets/arena/billboards/bb_cyberskate_nightmarket_emissive.png",
		Color(0.0, 0.9, 1.0))
	_add_wallride_billboard("Neon Phantoms", Vector3(13.5, 3.0, -8.0), -90.0, 18.0, 5.2,
		"res://assets/arena/billboards/bb_neon_phantoms.png",
		"res://assets/arena/billboards/bb_neon_phantoms_emissive.png",
		Color(0.65, 0.32, 1.0))
	_add_wallride_billboard("Skate Or Die", Vector3(0.0, 3.2, -39.5), 0.0, 20.0, 5.4,
		"res://assets/arena/billboards/bb_skate_or_die.png",
		"res://assets/arena/billboards/bb_skate_or_die_emissive.png",
		Color(1.0, 0.25, 0.65))
	_add_wallride_billboard("Volt Vandals", Vector3(32.0, 3.0, 14.0), -90.0, 16.0, 5.0,
		"res://assets/arena/billboards/bb_volt_vandals.png",
		"res://assets/arena/billboards/bb_volt_vandals_emissive.png",
		Color(0.18, 0.72, 1.0))
	_add_wallride_billboard("Ramen Synth", Vector3(-32.0, 3.0, 14.0), 90.0, 16.0, 5.0,
		"res://assets/arena/billboards/bb_ramen_synth_ad.png",
		"res://assets/arena/billboards/bb_ramen_synth_ad_emissive.png",
		Color(1.0, 0.76, 0.14))
	_add_wallride_billboard("Zeno Tag", Vector3(0.0, 3.0, 44.0), 180.0, 18.0, 5.0,
		"res://assets/arena/billboards/bb_zeno_tag.png",
		"res://assets/arena/billboards/bb_zeno_tag_emissive.png",
		Color(0.2, 1.0, 0.55))

func _add_ramp(pos: Vector3, yaw_deg: float, width: float, length: float, height: float) -> void:
	var sb := StaticBody3D.new()
	sb.position = pos
	sb.rotation_degrees = Vector3(0.0, yaw_deg, 0.0)
	add_child(sb)

	var hw := width * 0.5
	var hl := length * 0.5
	# Wedge vertices: low end at +Z (entry), high end at -Z (launch)
	var verts := PackedVector3Array([
		Vector3(-hw, 0.0, hl), Vector3(hw, 0.0, hl),
		Vector3(-hw, 0.0, -hl), Vector3(hw, 0.0, -hl),
		Vector3(-hw, height, -hl), Vector3(hw, height, -hl),
	])
	var shape := ConvexPolygonShape3D.new()
	shape.points = verts
	var cs := CollisionShape3D.new()
	cs.shape = shape
	sb.add_child(cs)

	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var add_quad := func(a: Vector3, b: Vector3, c: Vector3, d: Vector3):
		st.set_uv(Vector2(0, 1)); st.add_vertex(a)
		st.set_uv(Vector2(1, 1)); st.add_vertex(b)
		st.set_uv(Vector2(1, 0)); st.add_vertex(c)
		st.set_uv(Vector2(0, 1)); st.add_vertex(a)
		st.set_uv(Vector2(1, 0)); st.add_vertex(c)
		st.set_uv(Vector2(0, 0)); st.add_vertex(d)
	# Slope top
	add_quad.call(Vector3(-hw, 0, hl), Vector3(hw, 0, hl), Vector3(hw, height, -hl), Vector3(-hw, height, -hl))
	# Back vertical face
	add_quad.call(Vector3(hw, 0, -hl), Vector3(-hw, 0, -hl), Vector3(-hw, height, -hl), Vector3(hw, height, -hl))
	# Side triangles
	st.set_uv(Vector2(0, 1)); st.add_vertex(Vector3(-hw, 0, -hl))
	st.set_uv(Vector2(1, 1)); st.add_vertex(Vector3(-hw, 0, hl))
	st.set_uv(Vector2(0, 0)); st.add_vertex(Vector3(-hw, height, -hl))
	st.set_uv(Vector2(0, 1)); st.add_vertex(Vector3(hw, 0, hl))
	st.set_uv(Vector2(1, 1)); st.add_vertex(Vector3(hw, 0, -hl))
	st.set_uv(Vector2(1, 0)); st.add_vertex(Vector3(hw, height, -hl))
	st.generate_normals()

	var mi := MeshInstance3D.new()
	mi.mesh = st.commit()
	var ramp_tex: Texture2D = load("res://assets/arena/ramps/ramp_surface_cel.png")
	var mat := _make_toon_mat(Color(0.95, 0.95, 1.0), Color(0.1, 0.45, 0.65), 0.25, ramp_tex)
	mi.material_override = mat
	sb.add_child(mi)

	# Glowing lip trim
	var lip := MeshInstance3D.new()
	var lm := BoxMesh.new()
	lm.size = Vector3(width + 0.12, 0.12, 0.16)
	lip.mesh = lm
	lip.position = Vector3(0.0, height, -hl)
	lip.material_override = _make_toon_mat(Color(1.0, 0.85, 0.15), Color(1.0, 0.85, 0.15), 2.0)
	sb.add_child(lip)

func _build_ramps() -> void:
	_add_ramp(Vector3(-14.0, 0.0, 22.0), -12.0, 5.5, 7.5, 2.2)
	_add_ramp(Vector3(-19.0, 0.0, -24.0), -30.0, 5.5, 7.5, 2.3)
	_add_ramp(Vector3(19.0, 0.0, -24.0), 30.0, 5.5, 7.5, 2.3)
	_add_ramp(Vector3(24.0, 0.0, 22.0), 145.0, 5.0, 7.0, 2.0)

func _build_poles() -> void:
	_add_pole(Vector3(10.0, 0.0, 18.0), 6.2)
	_add_pole(Vector3(-16.0, 0.0, 8.0), 5.4)

func _add_pole(pos: Vector3, height: float) -> void:
	var mesh := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = 0.08
	cyl.bottom_radius = 0.08
	cyl.height = height
	mesh.mesh = cyl
	mesh.position = pos + Vector3(0.0, height * 0.5, 0.0)
	mesh.material_override = _make_toon_mat(Color(0.2, 0.22, 0.28), Color(0.3, 0.8, 1.0), 0.4)
	add_child(mesh)
	poles.append({"pos": pos, "top": height})

func _build_boost_pads() -> void:
	var pad_tex: Texture2D = load("res://assets/arena/ramps/boost_pad_chevrons.png")
	var pad_em: Texture2D = load("res://assets/arena/ramps/boost_pad_emissive.png")
	var pad_mat := _make_toon_mat(Color.WHITE, Color(0.0, 1.0, 0.9), 1.6, pad_tex, pad_em)
	var pad_positions := [
		[Vector3(0.0, 0.03, 14.0), 0.0],
		[Vector3(0.0, 0.03, -24.0), 0.0],
		[Vector3(-16.0, 0.03, 4.0), 0.0],
		[Vector3(16.0, 0.03, 4.0), 0.0],
		[Vector3(-24.0, 0.03, -12.0), 90.0],
		[Vector3(24.0, 0.03, -12.0), -90.0],
	]
	for cfg in pad_positions:
		var pos: Vector3 = cfg[0]
		var yaw_deg: float = cfg[1]
		var mi := MeshInstance3D.new()
		var qm := PlaneMesh.new()
		qm.size = Vector2(3.4, 5.2)
		mi.mesh = qm
		mi.position = pos
		mi.rotation_degrees = Vector3(0.0, yaw_deg, 0.0)
		mi.material_override = pad_mat
		add_child(mi)
		boost_pads.append({
			"position": pos,
			"radius": 2.6,
		})

func _build_night_market_props() -> void:
	var vend_tex: Texture2D = load("res://assets/arena/props/vending_neon_front.png")
	var crate_tex: Texture2D = load("res://assets/arena/props/crate_shipping_cel.png")
	var vend_mat := _make_toon_mat(Color(0.92, 0.94, 1.0), Color(0.15, 0.45, 0.65), 0.25, vend_tex)
	var crate_mat := _make_toon_mat(Color.WHITE, Color.BLACK, 0.0, crate_tex)

	# Night Market neon kiosks around the outer plaza
	var kiosk_locs := [
		Vector3(-42.0, 1.6, -24.0),
		Vector3(-42.0, 1.6, 0.0),
		Vector3(42.0, 1.6, -24.0),
		Vector3(42.0, 1.6, 0.0),
		Vector3(-24.0, 1.6, 42.0),
		Vector3(24.0, 1.6, 42.0),
	]
	for kp in kiosk_locs:
		var sb := StaticBody3D.new()
		sb.position = kp
		var cs := CollisionShape3D.new()
		var bs := BoxShape3D.new()
		bs.size = Vector3(3.6, 3.2, 2.4)
		cs.shape = bs
		sb.add_child(cs)
		var mi := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(3.6, 3.2, 2.4)
		mi.mesh = bm
		mi.material_override = vend_mat
		sb.add_child(mi)
		add_child(sb)

	# Stylized shipping crates
	var crate_locs := [
		Vector3(-36.0, 1.1, -38.0),
		Vector3(36.0, 1.1, -38.0),
		Vector3(-44.0, 1.1, 28.0),
		Vector3(44.0, 1.1, 28.0),
	]
	for cp in crate_locs:
		var sb := StaticBody3D.new()
		sb.position = cp
		var cs := CollisionShape3D.new()
		var bs := BoxShape3D.new()
		bs.size = Vector3(4.5, 2.2, 2.2)
		cs.shape = bs
		sb.add_child(cs)
		var mi := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(4.5, 2.2, 2.2)
		mi.mesh = bm
		mi.material_override = crate_mat
		sb.add_child(mi)
		add_child(sb)

	# Overhead neon portal arches framing the center twin-rail runway
	var arch_colors := [Color(0.0, 0.92, 1.0), Color(0.66, 0.3, 1.0), Color(1.0, 0.25, 0.7)]
	var arch_zs := [6.0, -14.0, -34.0]
	for idx in range(arch_zs.size()):
		var z: float = arch_zs[idx]
		var col: Color = arch_colors[idx]
		var am := _make_toon_mat(col, col, 2.0)
		for side in [-1.0, 1.0]:
			var pillar := MeshInstance3D.new()
			var pm := BoxMesh.new()
			pm.size = Vector3(0.45, 9.0, 0.45)
			pillar.mesh = pm
			pillar.position = Vector3(side * 8.5, 4.5, z)
			pillar.material_override = am
			add_child(pillar)
		var beam := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(17.5, 0.45, 0.45)
		beam.mesh = bm
		beam.position = Vector3(0.0, 9.0, z)
		beam.material_override = am
		add_child(beam)

func _build_skyline() -> void:
	# Stylized distant cyberpunk towers surrounding the Night Market
	var tower_mat := _make_toon_mat(Color(0.09, 0.08, 0.18))
	var neon_colors := [Color(0.0, 0.9, 1.0), Color(1.0, 0.25, 0.7), Color(0.65, 0.3, 1.0), Color(1.0, 0.8, 0.15)]
	for i in range(28):
		var ang := float(i) / 28.0 * TAU
		var dist := 84.0 + float((i * 19) % 24)
		var h := 22.0 + float((i * 13) % 36)
		var w := 9.0 + float((i * 7) % 10)
		var tower := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(w, h, w)
		tower.mesh = bm
		tower.position = Vector3(cos(ang) * dist, h * 0.5, sin(ang) * dist)
		tower.material_override = tower_mat
		add_child(tower)

		var band := MeshInstance3D.new()
		var band_m := BoxMesh.new()
		band_m.size = Vector3(w + 0.3, 0.65, w + 0.3)
		band.mesh = band_m
		band.position = Vector3(tower.position.x, h - 2.2, tower.position.z)
		var nc: Color = neon_colors[i % neon_colors.size()]
		band.material_override = _make_toon_mat(nc, nc, 1.9)
		add_child(band)


# --- Additive environment integration API ------------------------------------
# All coordinates below are local to NightMarketArena. Returned data are copies.

signal external_prop_registered(node: Node3D, slot_name: String)

var _external_props: Dictionary = {}

# Stage metadata is plain data so the Custom Stage Maker can save it as JSON.
@export var stage_id: String = "night_market"
@export var lighting_preset: String = "night"
@export var power_poles: Array[Dictionary] = []

func _serialize_stage_value(value: Variant) -> Variant:
	match typeof(value):
		TYPE_VECTOR3:
			var v: Vector3 = value
			return [v.x, v.y, v.z]
		TYPE_COLOR:
			var c: Color = value
			return [c.r, c.g, c.b, c.a]
		TYPE_AABB:
			var box: AABB = value
			return {"position": _serialize_stage_value(box.position), "size": _serialize_stage_value(box.size)}
		TYPE_TRANSFORM3D:
			var tr: Transform3D = value
			return {
				"origin": _serialize_stage_value(tr.origin),
				"basis_x": _serialize_stage_value(tr.basis.x),
				"basis_y": _serialize_stage_value(tr.basis.y),
				"basis_z": _serialize_stage_value(tr.basis.z),
			}
		TYPE_NODE_PATH, TYPE_STRING_NAME:
			return str(value)
		TYPE_DICTIONARY:
			var out := {}
			for key in value.keys():
				out[str(key)] = _serialize_stage_value(value[key])
			return out
		TYPE_ARRAY, TYPE_PACKED_VECTOR3_ARRAY, TYPE_PACKED_STRING_ARRAY, TYPE_PACKED_FLOAT32_ARRAY, TYPE_PACKED_FLOAT64_ARRAY, TYPE_PACKED_INT32_ARRAY, TYPE_PACKED_INT64_ARRAY:
			var items := []
			for item in value:
				items.append(_serialize_stage_value(item))
			return items
		_:
			return value

func _stage_vector(value: Array) -> Vector3:
	return Vector3(float(value[0]), float(value[1]), float(value[2]))

func get_stage_metadata() -> Dictionary:
	var metadata := {
		"schema_version": 1,
		"stage_id": stage_id,
		"name": "Night-Market Lot",
		"lighting_preset": lighting_preset,
		"coordinate_space": "local",
		"bounds": {"min": [-ARENA_HALF, 0.0, -ARENA_HALF], "max": [ARENA_HALF, 12.0, ARENA_HALF]},
		"spawn": [0.0, 0.2, 18.0],
		"power_poles": power_poles.duplicate(true),
		"graffiti_spots": get_graffiti_spots(),
		"poles": poles.duplicate(true),
		"boost_pads": boost_pads.duplicate(true),
	}
	return _serialize_stage_value(metadata)

func get_rail_definitions() -> Array[Dictionary]:
	var result: Array[Dictionary] = []
	for i in range(rails.size()):
		var rail: Dictionary = rails[i]
		var pts: PackedVector3Array = (rail["points"] as PackedVector3Array).duplicate()
		var length := 0.0
		var segments: Array[Dictionary] = []
		var bounds := AABB(pts[0], Vector3.ZERO) if not pts.is_empty() else AABB()
		for j in range(pts.size()):
			bounds = bounds.expand(pts[j])
			if j < pts.size() - 1:
				var seg_len := pts[j].distance_to(pts[j + 1])
				length += seg_len
				segments.append({
					"start": pts[j],
					"end": pts[j + 1],
					"length": seg_len,
					"direction": (pts[j + 1] - pts[j]).normalized(),
				})
		var clearance := Vector3(2.35, 0.0, 2.35)
		var clear_bounds := AABB(
			bounds.position - clearance,
			bounds.size + Vector3(clearance.x * 2.0, 3.0, clearance.z * 2.0)
		)
		result.append({
			"index": i,
			"name": rail["name"],
			"points": pts,
			"color": rail["color"],
			"length": length,
			"radius": 0.095,
			"segments": segments,
			"snap_distance": 2.35,
			"clearance_radius": 2.35,
			"clearance_height": 3.0,
			"bounds": bounds,
			"clearance_bounds": clear_bounds,
			"node_path": NodePath(str(rail.get("node_path", "Rail_" + String(rail["name"])))),
		})
	result.assign(_serialize_stage_value(result))
	return result

func get_wallride_definitions() -> Array[Dictionary]:
	var result: Array[Dictionary] = []
	for i in range(wallride_walls.size()):
		var w: Dictionary = wallride_walls[i]
		var origin: Vector3 = w["origin"]
		var right: Vector3 = w["right"]
		var up: Vector3 = w["up"]
		var normal: Vector3 = w["normal"]
		var hw := float(w["half_width"])
		var hh := float(w["half_height"])
		var corners := PackedVector3Array([
			origin - right * hw - up * hh,
			origin + right * hw - up * hh,
			origin + right * hw + up * hh,
			origin - right * hw + up * hh,
		])
		var bounds := AABB(corners[0], Vector3.ZERO)
		for corner in corners:
			bounds = bounds.expand(corner)
			bounds = bounds.expand(corner + normal * 2.2)
		var d := w.duplicate(true)
		d.merge({
			"index": i,
			"width": hw * 2.0,
			"height": hh * 2.0,
			"corners": corners,
			"snap_distance": 2.2,
			"ride_offset": 0.20,
			"clearance_depth": 2.2,
			"clearance_bounds": bounds,
			"transform": Transform3D(Basis(right, up, normal), origin),
		}, true)
		result.append(d)
	result.assign(_serialize_stage_value(result))
	return result

func _add_prop_slot(slots: Dictionary, slot_name: String, pos: Vector3, kind: String, size: Vector3, face_center: bool = true) -> void:
	var basis := Basis.IDENTITY
	if face_center:
		var toward := Vector3(-pos.x, 0.0, -pos.z)
		if toward.length() > 0.01:
			# Slot +Z faces the arena center.
			var z_axis := toward.normalized()
			var x_axis := Vector3.UP.cross(z_axis).normalized()
			basis = Basis(x_axis, Vector3.UP, z_axis)
	slots[slot_name] = {
		"name": slot_name,
		"kind": kind,
		"position": pos,
		"transform": Transform3D(basis, pos),
		"size": size,
	}

func get_prop_anchor_slots() -> Dictionary:
	var slots: Dictionary = {}
	var market := [
		Vector3(-50.0, 0.0, -30.0), Vector3(-50.0, 0.0, -10.0),
		Vector3(-50.0, 0.0, 10.0), Vector3(-50.0, 0.0, 30.0),
		Vector3(50.0, 0.0, -30.0), Vector3(50.0, 0.0, -10.0),
		Vector3(50.0, 0.0, 10.0), Vector3(50.0, 0.0, 30.0),
	]
	for i in range(market.size()):
		_add_prop_slot(slots, "market_%d" % i, market[i], "market", Vector3(6.0, 5.0, 6.0))

	var corners := [
		Vector3(-56.0, 0.0, -56.0), Vector3(56.0, 0.0, -56.0),
		Vector3(-56.0, 0.0, 56.0), Vector3(56.0, 0.0, 56.0),
	]
	for i in range(corners.size()):
		_add_prop_slot(slots, "landmark_%d" % i, corners[i], "landmark", Vector3(10.0, 12.0, 10.0))

	for i in range(0, wallride_walls.size(), 2):
		var w: Dictionary = wallride_walls[i]
		var origin: Vector3 = w["origin"]
		var normal: Vector3 = w["normal"]
		var right: Vector3 = w["right"]
		var hh := float(w["half_height"])
		var center := origin - normal * 0.38
		var idx := i / 2
		var top := center + Vector3.UP * (hh + 0.35)
		slots["billboard_%d_top" % idx] = {
			"name": "billboard_%d_top" % idx,
			"kind": "billboard_top",
			"position": top,
			"transform": Transform3D(Basis(right, Vector3.UP, normal), top),
			"size": Vector3(float(w["half_width"]) * 2.0, 2.0, 0.7),
		}

	var arch_zs := [6.0, -14.0, -34.0]
	for i in range(arch_zs.size()):
		_add_prop_slot(slots, "arch_%d_top" % i, Vector3(0.0, 9.25, arch_zs[i]), "overhead", Vector3(17.5, 3.0, 1.0), false)

	for key in slots.keys():
		var count := 0
		if _external_props.has(key):
			for existing in _external_props[key]:
				if is_instance_valid(existing):
					count += 1
		slots[key]["prop_count"] = count
	return _serialize_stage_value(slots)

func register_external_prop(node: Node3D, slot_name: String) -> bool:
	if node == null or not is_instance_valid(node) or node == self or node.is_ancestor_of(self):
		push_warning("NightMarketArena: invalid external prop.")
		return false
	var slots := get_prop_anchor_slots()
	if not slots.has(slot_name):
		push_warning("NightMarketArena: unknown prop anchor slot '%s'." % slot_name)
		return false

	for key in _external_props.keys():
		var registered: Array = _external_props[key]
		registered.erase(node)

	var container := get_node_or_null("ExternalProps") as Node3D
	if container == null:
		container = Node3D.new()
		container.name = "ExternalProps"
		add_child(container)

	var parent := node.get_parent()
	if parent != null:
		parent.remove_child(node)
	container.add_child(node)
	var anchor: Dictionary = slots[slot_name]["transform"]
	node.transform = Transform3D(
		Basis(_stage_vector(anchor["basis_x"]), _stage_vector(anchor["basis_y"]), _stage_vector(anchor["basis_z"])),
		_stage_vector(anchor["origin"])
	)
	node.set_meta("arena_prop_slot", slot_name)
	if not _external_props.has(slot_name):
		_external_props[slot_name] = []
	(_external_props[slot_name] as Array).append(node)
	external_prop_registered.emit(node, slot_name)
	return true


# --- Pod 3 arena mesh kit -----------------------------------------------------
const ARENA_MANIFEST_PATH := "res://assets/arena/arena_manifest.json"

signal graffiti_sprayed(spot_id: String, color: Color, points: int)

var arena_asset_instances: Array[Dictionary] = []
var graffiti_spots: Array[Dictionary] = []
var _arena_scene_cache: Dictionary = {}
var _graffiti_texture: ImageTexture

# The manifest leaves these additional assets unplaced. Keep them on the
# outskirts so the original center combo routes remain clear.
const ADDITIONAL_ARENA_PLACEMENTS := {
	"ramp_quarterpipe": {"position": [-12.0, 0.0, -56.0], "rotation_y_degrees": 0.0},
	"rail_low_flatbar_046": {"position": [0.0, 0.0, 54.0], "rotation_y_degrees": 0.0},
	"rail_mid_street_105": {"position": [4.0, 0.0, 54.0], "rotation_y_degrees": 0.0},
	"rail_sky_320": {"position": [8.0, 0.0, 54.0], "rotation_y_degrees": 0.0},
	"billboard_rooftop": {"position": [16.0, 0.0, -56.0], "rotation_y_degrees": 0.0},
	"billboard_street_sign": {"position": [-36.0, 0.0, 50.0], "rotation_y_degrees": 0.0},
	"wall_graffiti_taggable": {"position": [-28.0, 0.0, -56.0], "rotation_y_degrees": 0.0},
	"prop_vending_machine": {"position": [36.0, 0.0, 50.0], "rotation_y_degrees": 180.0},
	"prop_barrier": {"position": [32.0, 0.0, -54.0], "rotation_y_degrees": 0.0},
	"prop_neon_pylon": {"position": [40.0, 0.0, -54.0], "rotation_y_degrees": 0.0},
	"prop_bench": {"position": [-40.0, 0.0, 54.0], "rotation_y_degrees": 180.0},
	"prop_lantern": {"position": [44.0, 0.0, 54.0], "rotation_y_degrees": 0.0},
}

func _load_arena_manifest() -> Dictionary:
	var parsed: Variant = null
	if FileAccess.file_exists(ARENA_MANIFEST_PATH):
		var json := JSON.new()
		if json.parse(FileAccess.get_file_as_string(ARENA_MANIFEST_PATH)) == OK:
			parsed = json.data
	if not parsed is Dictionary and ResourceLoader.exists(ARENA_MANIFEST_PATH):
		var resource: Resource = ResourceLoader.load(ARENA_MANIFEST_PATH)
		if resource is JSON:
			parsed = (resource as JSON).data
	if parsed is Dictionary and (parsed as Dictionary).get("assets") is Array:
		return parsed
	return {}

func _instantiate_arena_asset(path: String) -> Node3D:
	if path.is_empty():
		return null
	if not _arena_scene_cache.has(path):
		var packed: PackedScene = null
		if ResourceLoader.exists(path, "PackedScene"):
			packed = ResourceLoader.load(path, "PackedScene") as PackedScene
		_arena_scene_cache[path] = packed
	var scene := _arena_scene_cache[path] as PackedScene
	if scene == null:
		return null
	var instance := scene.instantiate()
	if instance is Node3D:
		return instance as Node3D
	if instance != null:
		instance.free()
	return null

func _mount_arena_manifest() -> void:
	var manifest := _load_arena_manifest()
	if manifest.is_empty():
		return
	var container := Node3D.new()
	container.name = "ArenaAssetKit"
	add_child(container)
	var originals := get_children()

	for value in manifest["assets"]:
		if not value is Dictionary:
			continue
		var asset: Dictionary = value
		var id := str(asset.get("id", ""))
		if id.is_empty():
			continue
		var placements: Array = []
		var raw_placements: Variant = asset.get("placements", [])
		if raw_placements is Array:
			placements = raw_placements
		var additional := str(asset.get("integration", "existing")) == "additional"
		if placements.is_empty() and additional and ADDITIONAL_ARENA_PLACEMENTS.has(id):
			placements = [ADDITIONAL_ARENA_PLACEMENTS[id]]

		for j in range(placements.size()):
			if not placements[j] is Dictionary:
				continue
			var placement: Dictionary = placements[j]
			var p: Variant = placement.get("position")
			if not p is Array or (p as Array).size() != 3:
				continue
			var tr := Transform3D(
				Basis(Vector3.UP, deg_to_rad(float(placement.get("rotation_y_degrees", 0.0)))),
				_stage_vector(p)
			)
			var holder := Node3D.new()
			holder.name = "%s_%d" % [id, j]
			holder.transform = tr
			container.add_child(holder)

			var model := _instantiate_arena_asset(str(asset.get("path", "")))
			var loaded := model != null
			if loaded:
				holder.add_child(model)
				if not additional:
					for original in _find_original_arena_visuals(originals, id, placement, tr.origin):
						_hide_arena_visuals(original)
			elif additional:
				holder.add_child(_make_arena_fallback(asset))

			if additional:
				_build_additional_arena_collision(holder, asset)

			var record := {
				"id": "%s_%d" % [id, j],
				"asset_id": id,
				"path": str(asset.get("path", "")),
				"node_path": str(get_path_to(holder)),
				"position": tr.origin,
				"transform": tr,
				"loaded": loaded,
				"additional": additional,
			}
			if asset.has("wallride_normal"):
				record["wallride_normal"] = (tr.basis * _stage_vector(asset["wallride_normal"])).normalized()
			if asset.has("spiral_radius_m"):
				record["spiral_radius_m"] = float(asset["spiral_radius_m"])
			arena_asset_instances.append(record)
			holder.set_meta("arena_asset_id", id)
			holder.set_meta("arena_asset_loaded", loaded)
			_register_arena_asset_metadata(asset, tr, str(record["id"]), additional)

func _horizontal_near(a: Vector3, b: Vector3) -> bool:
	return Vector2(a.x - b.x, a.z - b.z).length() < 0.05

func _find_original_arena_visuals(originals: Array, id: String, placement: Dictionary, pos: Vector3) -> Array[Node3D]:
	var found: Array[Node3D] = []
	var source := str(placement.get("source", ""))
	for child in originals:
		if not is_instance_valid(child) or not child is Node3D:
			continue
		var n := child as Node3D
		if source.begins_with("Rail_"):
			if str(n.name) == source:
				found.append(n)
			continue
		match source:
			"_build_wallride_billboards":
				if n is StaticBody3D and str(n.name).begins_with("Wallride_") and _horizontal_near(n.position, pos):
					found.append(n)
			"_build_ramps":
				if n is StaticBody3D and n.position.distance_to(pos) < 0.05:
					found.append(n)
			"_build_boost_pads":
				if n is MeshInstance3D and (n as MeshInstance3D).mesh is PlaneMesh and _horizontal_near(n.position, pos):
					found.append(n)
			"_build_poles":
				if n is MeshInstance3D and (n as MeshInstance3D).mesh is CylinderMesh and _horizontal_near(n.position, pos):
					found.append(n)
			"_build_night_market_props":
				if id.begins_with("prop_portal_arch_"):
					if n is MeshInstance3D and (n as MeshInstance3D).mesh is BoxMesh:
						if absf(n.position.z - pos.z) < 0.05 and n.position.y >= 4.0 and absf(n.position.x - pos.x) <= 8.6:
							found.append(n)
				elif n is StaticBody3D and _horizontal_near(n.position, pos):
					found.append(n)
	return found

func _hide_arena_visuals(node: Node) -> void:
	if node is MeshInstance3D:
		(node as MeshInstance3D).visible = false
	for child in node.get_children():
		_hide_arena_visuals(child)

func _make_arena_fallback(asset: Dictionary) -> Node3D:
	var root := Node3D.new()
	root.name = "Fallback"
	var collision: Dictionary = asset.get("collision", {})
	var kind := str(collision.get("type", "none"))
	var mat := _make_toon_mat(Color(0.25, 0.22, 0.42), Color(0.12, 0.10, 0.25), 0.5)
	if kind == "grind_polyline":
		var pts: Array = collision.get("points", [])
		for i in range(pts.size() - 1):
			var a := _stage_vector(pts[i])
			var b := _stage_vector(pts[i + 1])
			var mi := MeshInstance3D.new()
			var cyl := CylinderMesh.new()
			cyl.top_radius = float(collision.get("radius", 0.095))
			cyl.bottom_radius = cyl.top_radius
			cyl.height = a.distance_to(b)
			mi.mesh = cyl
			mi.material_override = mat
			var dir := (b - a).normalized()
			var x_axis := Vector3.UP.cross(dir)
			if x_axis.length() < 0.001:
				x_axis = Vector3.RIGHT
			x_axis = x_axis.normalized()
			mi.transform = Transform3D(Basis(x_axis, dir, dir.cross(x_axis).normalized()), (a + b) * 0.5)
			root.add_child(mi)
			for endpoint in [a, b]:
				var post := MeshInstance3D.new()
				var pc := CylinderMesh.new()
				pc.top_radius = 0.06
				pc.bottom_radius = 0.08
				pc.height = maxf(0.05, endpoint.y)
				post.mesh = pc
				post.position = Vector3(endpoint.x, pc.height * 0.5, endpoint.z)
				post.material_override = mat
				root.add_child(post)
	elif kind == "profile_extrusion":
		var mi := MeshInstance3D.new()
		var arrays := []
		arrays.resize(Mesh.ARRAY_MAX)
		arrays[Mesh.ARRAY_VERTEX] = _arena_profile_faces(collision)
		var mesh := ArrayMesh.new()
		mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
		mi.mesh = mesh
		mat.cull_mode = BaseMaterial3D.CULL_DISABLED
		mi.material_override = mat
		root.add_child(mi)
	else:
		var bounds: Dictionary = asset.get("bounds", {})
		var lo := _stage_vector(bounds.get("min", [-0.5, 0.0, -0.5]))
		var hi := _stage_vector(bounds.get("max", [0.5, 1.0, 0.5]))
		var mi := MeshInstance3D.new()
		var box := BoxMesh.new()
		box.size = (hi - lo).max(Vector3.ONE * 0.01)
		mi.mesh = box
		mi.position = (lo + hi) * 0.5
		mi.material_override = mat
		root.add_child(mi)
	return root

func _arena_profile_faces(collision: Dictionary) -> PackedVector3Array:
	var faces := PackedVector3Array()
	var profile: Array = collision.get("profile_zy", [])
	var hw := float(collision.get("width", 1.0)) * 0.5
	var polygon: Array[Vector2] = []
	for p in profile:
		polygon.append(Vector2(float(p[0]), float(p[1])))
	if polygon.size() < 3:
		return faces
	# Close the underside along the ground.
	var last := polygon[polygon.size() - 1]
	if last.y > 0.001:
		polygon.append(Vector2(last.x, 0.0))
	var packed := PackedVector2Array(polygon)
	var indices := Geometry2D.triangulate_polygon(packed)
	for i in range(0, indices.size(), 3):
		for side in [-1.0, 1.0]:
			var order := [0, 1, 2] if side < 0.0 else [0, 2, 1]
			for k in order:
				var p2 := polygon[indices[i + k]]
				faces.append(Vector3(side * hw, p2.y, p2.x))
	for i in range(polygon.size()):
		var a := polygon[i]
		var b := polygon[(i + 1) % polygon.size()]
		var al := Vector3(-hw, a.y, a.x)
		var ar := Vector3(hw, a.y, a.x)
		var bl := Vector3(-hw, b.y, b.x)
		var br := Vector3(hw, b.y, b.x)
		faces.append_array(PackedVector3Array([al, ar, br, al, br, bl]))
	return faces

func _build_additional_arena_collision(holder: Node3D, asset: Dictionary) -> void:
	var collision: Dictionary = asset.get("collision", {})
	var kind := str(collision.get("type", "none"))
	var tr := holder.transform
	if kind == "grind_polyline":
		var pts := PackedVector3Array()
		for p in collision.get("points", []):
			pts.append(tr * _stage_vector(p))
		if pts.size() >= 2:
			rails.append({
				"name": str(holder.name),
				"points": pts,
				"color": Color(0.0, 0.92, 1.0),
				"asset_id": str(asset["id"]),
				"node_path": str(get_path_to(holder)),
			})
		return

	var shape: Shape3D = null
	var center := Vector3.ZERO
	match kind:
		"box":
			var box := BoxShape3D.new()
			box.size = _stage_vector(collision.get("size", [1, 1, 1]))
			center = _stage_vector(collision.get("center", [0, 0, 0]))
			shape = box
		"convex":
			var convex := ConvexPolygonShape3D.new()
			var pts := PackedVector3Array()
			for p in collision.get("points", []):
				pts.append(_stage_vector(p))
			convex.points = pts
			shape = convex
		"profile_extrusion":
			var concave := ConcavePolygonShape3D.new()
			concave.backface_collision = true
			concave.set_faces(_arena_profile_faces(collision))
			shape = concave
		"pole":
			var cyl := CylinderShape3D.new()
			cyl.radius = float(collision.get("radius", 0.08))
			cyl.height = float(collision.get("height", 1.0))
			center.y = cyl.height * 0.5
			shape = cyl
	if shape != null:
		var body := StaticBody3D.new()
		body.name = "Collision"
		body.collision_layer = 1
		var cs := CollisionShape3D.new()
		cs.shape = shape
		cs.position = center
		body.add_child(cs)
		holder.add_child(body)

func _register_arena_asset_metadata(asset: Dictionary, tr: Transform3D, instance_id: String, additional: bool) -> void:
	var id := str(asset["id"])
	var planes: Array = asset.get("wallride_planes", [])
	for i in range(planes.size()):
		var plane: Dictionary = planes[i]
		var origin := tr * _stage_vector(plane["center"])
		var normal := (tr.basis * _stage_vector(plane["normal"])).normalized()
		var matched := -1
		if not additional:
			for w_idx in range(wallride_walls.size()):
				var w: Dictionary = wallride_walls[w_idx]
				if (w["origin"] as Vector3).distance_to(origin) < 0.1 and (w["normal"] as Vector3).dot(normal) > 0.99:
					matched = w_idx
					break
		if matched >= 0:
			wallride_walls[matched]["wallride_normal"] = normal
			wallride_walls[matched]["asset_id"] = id
		elif additional:
			var right := Vector3.UP.cross(normal).normalized()
			wallride_walls.append({
				"name": instance_id if i == 0 else instance_id + " Back",
				"origin": origin,
				"right": right,
				"up": Vector3.UP,
				"normal": normal,
				"wallride_normal": normal,
				"half_width": float(plane["width"]) * 0.5,
				"half_height": float(plane["height"]) * 0.5,
				"asset_id": id,
			})

	if asset.has("spiral_radius_m"):
		for i in range(poles.size()):
			var pole: Dictionary = poles[i]
			if _horizontal_near(pole["pos"], tr.origin):
				pole["spiral_radius_m"] = float(asset["spiral_radius_m"])
				pole["asset_id"] = id
				var spiral: Dictionary = (asset.get("spiral", {}) as Dictionary).duplicate(true)
				if spiral.has("center"):
					spiral["center"] = _serialize_stage_value(tr * _stage_vector(spiral["center"]))
				if spiral.has("axis"):
					spiral["axis"] = _serialize_stage_value((tr.basis * _stage_vector(spiral["axis"])).normalized())
				pole["spiral"] = spiral
				power_poles.append({
					"id": instance_id,
					"pole_index": i,
					"position": pole["pos"],
					"top": pole["top"],
					"spiral_radius_m": float(asset["spiral_radius_m"]),
					"spiral": spiral.duplicate(true),
				})

	var zones: Array = asset.get("graffiti_zones", [])
	if zones.is_empty() and asset.get("graffiti_zone_uv") is Dictionary:
		zones = [asset["graffiti_zone_uv"]]
	for i in range(zones.size()):
		var zone: Dictionary = zones[i]
		var center := tr * _stage_vector(zone["center"])
		var normal := (tr.basis * _stage_vector(zone["normal"])).normalized()
		var right := (tr.basis * _stage_vector(zone["right"])).normalized()
		var up := (tr.basis * _stage_vector(zone.get("up", [0, 1, 0]))).normalized()
		graffiti_spots.append({
			"id": "%s_graffiti_%d" % [instance_id, i],
			"asset_id": id,
			"position": center,
			"normal": normal,
			"right": right,
			"up": up,
			"width": float(zone["width"]),
			"height": float(zone["height"]),
			"graffiti_zone_uv": zone.duplicate(true),
			"interactive": bool(asset.get("taggable", true)),
			"interaction_radius": 4.5,
			"sprayed": false,
			"spray_count": 0,
			"color": [0.0, 0.0, 0.0, 0.0],
		})

func get_arena_asset_instances() -> Array[Dictionary]:
	var result: Array[Dictionary] = []
	result.assign(_serialize_stage_value(arena_asset_instances))
	return result

func get_power_pole_definitions() -> Array[Dictionary]:
	var result: Array[Dictionary] = []
	result.assign(_serialize_stage_value(power_poles))
	return result

func get_graffiti_spots() -> Array[Dictionary]:
	var result: Array[Dictionary] = []
	result.assign(_serialize_stage_value(graffiti_spots))
	return result

func find_nearest_graffiti_spot(world_position: Vector3) -> Dictionary:
	var local := to_local(world_position)
	var best: Dictionary = {}
	var best_distance := INF
	for spot in graffiti_spots:
		if not bool(spot["interactive"]):
			continue
		var center: Vector3 = spot["position"]
		var rel := local + Vector3.UP - center
		var right: Vector3 = spot["right"]
		var up: Vector3 = spot["up"]
		var normal: Vector3 = spot["normal"]
		var depth := rel.dot(normal)
		if depth < -0.25:
			continue
		var dx := maxf(0.0, absf(rel.dot(right)) - float(spot["width"]) * 0.5)
		var dy := maxf(0.0, absf(rel.dot(up)) - float(spot["height"]) * 0.5)
		var distance := Vector3(dx, dy, depth).length()
		if distance <= float(spot["interaction_radius"]) and distance < best_distance:
			best_distance = distance
			best = spot
	return _serialize_stage_value(best)

func spray_graffiti(spot_id: String, color: Color = Color("#00E5FF")) -> bool:
	for spot in graffiti_spots:
		if str(spot["id"]) != spot_id:
			continue
		if not bool(spot["interactive"]):
			return false
		var first := not bool(spot["sprayed"])
		spot["sprayed"] = true
		spot["spray_count"] = int(spot["spray_count"]) + 1
		spot["color"] = [color.r, color.g, color.b, color.a]

		var container := get_node_or_null("GraffitiTags") as Node3D
		if container == null:
			container = Node3D.new()
			container.name = "GraffitiTags"
			add_child(container)
		var tag := container.get_node_or_null(NodePath(spot_id)) as MeshInstance3D
		if tag == null:
			tag = MeshInstance3D.new()
			tag.name = spot_id
			var quad := QuadMesh.new()
			var size := minf(float(spot["width"]), float(spot["height"])) * 0.8
			quad.size = Vector2(size, size)
			tag.mesh = quad
			var normal: Vector3 = spot["normal"]
			tag.transform = Transform3D(
				Basis(spot["right"] as Vector3, spot["up"] as Vector3, normal),
				(spot["position"] as Vector3) + normal * 0.025
			)
			container.add_child(tag)
		var mat := StandardMaterial3D.new()
		mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		mat.albedo_texture = _get_graffiti_texture()
		mat.albedo_color = color
		mat.cull_mode = BaseMaterial3D.CULL_DISABLED
		tag.material_override = mat
		graffiti_sprayed.emit(spot_id, color, 500 if first else 0)
		return true
	return false

func spray_nearest_graffiti(world_position: Vector3, color: Color = Color("#00E5FF")) -> bool:
	var spot := find_nearest_graffiti_spot(world_position)
	if spot.is_empty():
		return false
	return spray_graffiti(str(spot["id"]), color)

func _get_graffiti_texture() -> ImageTexture:
	if _graffiti_texture != null:
		return _graffiti_texture
	var size := 64
	var img := Image.create(size, size, false, Image.FORMAT_RGBA8)
	for y in range(size):
		for x in range(size):
			var p := Vector2((float(x) + 0.5) / size * 2.0 - 1.0, (float(y) + 0.5) / size * 2.0 - 1.0)
			var angle := atan2(p.y, p.x)
			var radius := 0.62 + 0.25 * cos(angle * 5.0)
			var alpha := 1.0 - smoothstep(radius - 0.06, radius + 0.06, p.length())
			img.set_pixel(x, y, Color(1.0, 1.0, 1.0, alpha))
	_graffiti_texture = ImageTexture.create_from_image(img)
	return _graffiti_texture

func _unhandled_input(event: InputEvent) -> void:
	var spray := false
	if event is InputEventKey and event.pressed and not event.echo:
		spray = event.physical_keycode == KEY_G
	elif event is InputEventJoypadButton and event.pressed:
		spray = event.button_index == JOY_BUTTON_DPAD_UP
	if not spray:
		return
	var parent := get_parent()
	if parent == null:
		return
	var skater := parent.get_node_or_null("Skater") as Node3D
	if skater == null:
		return
	var color := Color("#00E5FF")
	if skater.has_method("get_hud_state"):
		var hud: Dictionary = skater.call("get_hud_state")
		var rider: Dictionary = hud.get("active_rider_data", {})
		color = rider.get("color", color)
	if spray_nearest_graffiti(skater.global_position, color):
		get_viewport().set_input_as_handled()
