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
