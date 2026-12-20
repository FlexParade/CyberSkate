extends SceneTree

func _init():
	var chars = ["chrom", "blaze", "talia", "volt"]
	for c in chars:
		var path = "res://assets/models/characters/%s.glb" % c
		var scene = load(path)
		if scene == null:
			print("ERROR loading: ", path)
			continue
		var inst = scene.instantiate()
		print("=== CHARACTER: %s ===" % c)
		_inspect_node(inst, 0)
		inst.free()
	quit()

func _inspect_node(node: Node, depth: int):
	var indent = "  ".repeat(depth)
	if node is Skeleton3D:
		var skel := node as Skeleton3D
		print("%sSkeleton3D '%s' bones=%d" % [indent, skel.name, skel.get_bone_count()])
		for i in range(skel.get_bone_count()):
			var p = skel.get_bone_parent(i)
			var pname = skel.get_bone_name(p) if p >= 0 else "ROOT"
			var rest = skel.get_bone_rest(i).origin
			print("%s  [%02d] %s (parent: %s) rest=(%.3f, %.3f, %.3f)" % [indent, i, skel.get_bone_name(i), pname, rest.x, rest.y, rest.z])
	elif node is MeshInstance3D:
		var mi := node as MeshInstance3D
		var m = mi.mesh
		var tris = 0
		var surfs = 0
		if m:
			surfs = m.get_surface_count()
			for s in range(surfs):
				var arrs = m.surface_get_arrays(s)
				if arrs.size() > Mesh.ARRAY_INDEX and arrs[Mesh.ARRAY_INDEX] != null:
					tris += arrs[Mesh.ARRAY_INDEX].size() / 3
				elif arrs.size() > Mesh.ARRAY_VERTEX and arrs[Mesh.ARRAY_VERTEX] != null:
					tris += arrs[Mesh.ARRAY_VERTEX].size() / 3
		var aabb = mi.get_aabb()
		print("%sMeshInstance3D '%s' surfs=%d tris=%d aabb_min=%s aabb_size=%s" % [indent, mi.name, surfs, tris, aabb.position, aabb.size])
	else:
		print("%s%s '%s'" % [indent, node.get_class(), node.name])
	for ch in node.get_children():
		_inspect_node(ch, depth + 1)
