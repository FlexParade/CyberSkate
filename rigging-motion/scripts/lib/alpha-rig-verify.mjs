import { readFileSync, existsSync, mkdtempSync, writeFileSync, copyFileSync, rmSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import validator from "gltf-validator";
import { parseGlbFull, readAccessorFloat, readAccessorInt } from "./meshy-rig-core.mjs";
import { loadContract } from "./meshy-alpha-rig.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

function matrix(n) {
  if (n.matrix) return new THREE.Matrix4().fromArray(n.matrix);
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...(n.translation || [0, 0, 0])),
    new THREE.Quaternion(...(n.rotation || [0, 0, 0, 1])),
    new THREE.Vector3(...(n.scale || [1, 1, 1])),
  );
}
function scene(g, rotations = {}) {
  const nodes = g.nodes || [];
  const parent = new Map();
  nodes.forEach((n, i) => (n.children || []).forEach(c => parent.set(c, i)));
  const cache = new Map();
  const get = i => {
    if (cache.has(i)) return cache.get(i);
    let m = matrix(nodes[i]);
    const r = rotations[nodes[i].name];
    if (r) {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...r.map(THREE.MathUtils.degToRad), "XYZ"));
      m = m.multiply(new THREE.Matrix4().makeRotationFromQuaternion(q));
    }
    if (parent.has(i)) m = get(parent.get(i)).clone().multiply(m);
    cache.set(i, m);
    return m;
  };
  nodes.forEach((_, i) => get(i));
  return { parent, world: cache };
}
function hierarchy(g) {
  const { parent } = scene(g);
  return (g.skins?.[0]?.joints || []).map(j => ({
    name: g.nodes[j].name,
    parent: parent.has(j) ? g.nodes[parent.get(j)].name : null,
  }));
}
function category(n) {
  if (n.startsWith("coat")) return "coat";
  const f = /^finger(Thumb|Index|Middle|Ring|Pinky)([LR])0[123]$/.exec(n);
  if (f) return "arm" + f[2];
  for (const [side, s] of [["Left", "L"], ["Right", "R"]]) {
    if ([side + "Arm", side + "ForeArm", side + "Hand", side + "HandEnd"].includes(n)) return "arm" + s;
    if (n === side + "Shoulder") return "shoulder" + s;
    if ([side + "UpLeg", side + "Leg", side + "Foot", side + "ToeBase", side + "Toe_End"].includes(n)) return "leg" + s;
  }
  return "torso";
}
const finger = n => /^finger(Thumb|Index|Middle|Ring|Pinky)([LR])/.exec(n)?.slice(1).join("") || null;

export async function verifyAlphaGlb(buffer, options = {}) {
  const contract = options.contract || loadContract();
  const { json: g, bin } = parseGlbFull(buffer);
  const checks = [];
  const check = (name, pass, detail = "") => checks.push({ name, pass: !!pass, detail: typeof detail === "string" ? detail : JSON.stringify(detail) });
  const h = hierarchy(g);
  const expected = contract.hierarchy.map(({ name, parent }) => ({ name, parent }));
  check("65-bone contract hierarchy", g.skins?.length === 1 && JSON.stringify(h) === JSON.stringify(expected), `${h.length} skin bones`);
  for (const id of contract.lockedCharacters) {
    const path = join(ROOT, contract.references[id].path);
    if (!existsSync(path)) { check("reference " + id, false, "Missing " + path); continue; }
    const ref = parseGlbFull(readFileSync(path)).json;
    check("hierarchy parity with " + id, JSON.stringify(h) === JSON.stringify(hierarchy(ref)), "Names, parents and skin joint order");
  }

  const rest = scene(g);
  const names = h.map(b => b.name);
  const skin = g.skins[0];
  const templateName = g.extras?.cyberskate?.template || contract.defaultTemplate;
  const template = contract.references[templateName];
  let axisError = 0, bindError = 0, fingerAxisError = 0;
  const ibm = readAccessorFloat(g, bin, skin.inverseBindMatrices);
  const binds = skin.joints.map((_, i) => new THREE.Matrix4().fromArray(ibm, i * 16));
  skin.joints.forEach((j, i) => {
    const w = rest.world.get(j);
    const m = w.clone().multiply(binds[i]).elements;
    bindError = Math.max(bindError, ...m.map((v, k) => Math.abs(v - (k % 5 === 0 ? 1 : 0))));
    const q = new THREE.Quaternion();
    w.decompose(new THREE.Vector3(), q, new THREE.Vector3());
    if (!names[i].startsWith("finger")) {
      const ref = new THREE.Quaternion(...template.bones[i].worldRotation).normalize();
      axisError = Math.max(axisError, q.angleTo(ref));
    } else {
      // Finger's local -Y should point toward the next phalanx.
      const n = names[i];
      if (!n.endsWith("03")) {
        const next = names.indexOf(n.slice(0, -1) + String(Number(n.slice(-1)) + 1));
        const a = new THREE.Vector3().setFromMatrixPosition(w);
        const b = new THREE.Vector3().setFromMatrixPosition(rest.world.get(skin.joints[next]));
        const dir = b.sub(a).normalize();
        const local = new THREE.Vector3(0, -1, 0).applyQuaternion(q);
        fingerAxisError = Math.max(fingerAxisError, 1 - dir.dot(local));
      }
    }
  });
  check("local-X hinge axes match reference template", axisError < 1e-3, `template=${templateName}, max angle=${axisError.toExponential(2)} rad`);
  if (options.fingerAxes !== "reference") check("finger bones follow local -Y", fingerAxisError < 1e-3, `max error=${fingerAxisError.toExponential(2)}`);
  check("inverse bind matrices", bindError < 1e-4, `max error=${bindError.toExponential(2)}`);

  const feet = ["LeftFoot", "RightFoot"];
  check("runtime wheel parents", feet.every(f => names.includes(f)) && !(g.nodes || []).some(n => /^Wheel/.test(n.name || "")),
    "LeftFoot and RightFoot present; engines create four runtime wheels");

  const socketDefs = contract.wardrobe?.sockets || [];
  let socketErrors = [];
  for (const s of socketDefs) {
    const matches = g.nodes.map((n, i) => n.name === s.name ? i : -1).filter(i => i >= 0);
    if (matches.length !== 1) { socketErrors.push(s.name + ": missing or duplicate"); continue; }
    const i = matches[0], p = rest.parent.get(i);
    if (p === undefined || g.nodes[p].name !== s.parent || skin.joints.includes(i)) socketErrors.push(s.name + ": wrong parent or included in skin");
    if (!rest.world.get(i).elements.every(Number.isFinite)) socketErrors.push(s.name + ": non-finite");
  }
  check("wardrobe and VFX sockets", socketDefs.length > 0 && socketErrors.length === 0,
    socketErrors.length ? socketErrors : `${socketDefs.length} non-skin attachment nodes`);

  const bleed = { coatLeg: 0, armCoatHip: 0, crossFinger: 0, oppositeSide: 0, invalidCoat: 0, invalidSkate: 0, bridgingTriangles: 0 };
  let invalidWeights = 0, triangles = 0, minY = Infinity, maxY = -Infinity;
  const prims = [];
  const roles = new Set();
  const activeFingers = new Set();

  for (const mesh of g.meshes || []) for (const pr of mesh.primitives) {
    const pos = readAccessorFloat(g, bin, pr.attributes.POSITION);
    const js = readAccessorInt(g, bin, pr.attributes.JOINTS_0);
    const ws = readAccessorFloat(g, bin, pr.attributes.WEIGHTS_0);
    const idx = readAccessorInt(g, bin, pr.indices);
    const role = pr.extras?.cyberskateRole;
    roles.add(role);
    triangles += idx.length / 3;
    const dominant = new Array(pos.length / 3);
    for (let v = 0; v < pos.length / 3; v++) {
      minY = Math.min(minY, pos[v * 3 + 1]); maxY = Math.max(maxY, pos[v * 3 + 1]);
      let sum = 0, best = -1;
      const cats = new Set(), fs = new Set(), bones = [];
      for (let k = 0; k < 4; k++) {
        const j = js[v * 4 + k], w = ws[v * 4 + k];
        if (!Number.isFinite(w) || w < 0 || j >= names.length) { invalidWeights++; continue; }
        sum += w;
        if (w > 0) {
          const n = names[j]; bones.push(n); cats.add(category(n));
          const f = finger(n); if (f) { fs.add(f); activeFingers.add(f); }
          if (w > best) { best = w; dominant[v] = category(n); }
        }
      }
      if (Math.abs(sum - 1) > 1e-4) invalidWeights++;
      const hasLeg = cats.has("legL") || cats.has("legR");
      const hasArm = cats.has("armL") || cats.has("armR");
      if (cats.has("coat") && hasLeg) bleed.coatLeg++;
      if (hasArm && (cats.has("coat") || hasLeg || bones.some(n => ["Hips", "Spine", "Spine1", "Spine2"].includes(n)))) bleed.armCoatHip++;
      if (fs.size > 1) bleed.crossFinger++;
      if ((cats.has("armL") && cats.has("armR")) || (cats.has("legL") && cats.has("legR"))) bleed.oppositeSide++;
      if (role === "jacket" && bones.some(n => !(n.startsWith("coat") || ["Hips", "Spine", "Spine1", "Spine2"].includes(n)))) bleed.invalidCoat++;
      if (role === "skates" && bones.some(n => !/^(Left|Right)(Foot|ToeBase|Toe_End)$/.test(n))) bleed.invalidSkate++;
    }
    for (let t = 0; t < idx.length; t += 3) {
      const cs = [dominant[idx[t]], dominant[idx[t + 1]], dominant[idx[t + 2]]];
      const arm = cs.some(c => c === "armL" || c === "armR");
      const other = cs.some(c => c === "coat" || c === "legL" || c === "legR");
      const coat = cs.includes("coat");
      const leg = cs.some(c => c === "legL" || c === "legR");
      if ((arm && other) || (coat && leg) || (cs.includes("armL") && cs.includes("armR"))) bleed.bridgingTriangles++;
    }
    prims.push({ pos, js, ws, dominant });
  }
  check("normalized finite skin weights", invalidWeights === 0, `${invalidWeights} invalid weights`);
  check("split body, jacket and skates", ["body", "jacket", "skates"].every(r => roles.has(r)) || (options.allowNoCoat && roles.has("body") && roles.has("skates")),
    [...roles].join(", "));
  for (const [k, v] of Object.entries(bleed)) check("zero " + k, v === 0, String(v));
  if (options.requireAllFingers) check("all ten fingers weighted", activeFingers.size === 10, `${activeFingers.size}/10`);

  const height = g.extras?.cyberskate?.heightM;
  check("grounded full-height mesh", Math.abs(minY) < 1e-4 && (!height || Math.abs(maxY - minY - height) < 1e-3),
    `minY=${minY.toFixed(5)}, height=${(maxY - minY).toFixed(5)}`);
  if (options.inputTriangles !== undefined) check("all input triangles preserved", triangles === options.inputTriangles, `${triangles}/${options.inputTriangles}`);

  const poses = {
    rest: {},
    armsWide: { LeftArm: [-90, 0, 0], RightArm: [90, 0, 0] },
    armsOverhead: { LeftArm: [-150, 0, 0], RightArm: [150, 0, 0] },
    wideStride: { LeftUpLeg: [45, 0, -25], RightUpLeg: [-35, 0, 25], LeftLeg: [-45, 0, 0], RightLeg: [-30, 0, 0] },
    deepCrouch: { LeftUpLeg: [85, 0, -10], RightUpLeg: [80, 0, 10], LeftLeg: [-115, 0, 0], RightLeg: [-110, 0, 0] },
    railGrind: { LeftUpLeg: [65, 0, -15], RightUpLeg: [-15, 0, 20], LeftLeg: [-80, 0, 0], RightLeg: [-20, 0, 0] },
    grab: Object.fromEntries(names.filter(n => n.startsWith("finger")).map(n => [n, [-80, 0, 0]])),
    coatSway: Object.fromEntries(names.filter(n => n.startsWith("coat")).map(n => [n, [-25, 0, 5]])),
  };
  const stress = {};
  let stressOk = true;
  for (const [pose, rotations] of Object.entries(poses)) {
    const posed = scene(g, rotations);
    const mats = skin.joints.map((j, i) => rest.world.get(j) && posed.world.get(j).clone().multiply(binds[i]));
    let nonFinite = 0, maxDisplacement = 0, isolatedMovement = 0;
    const v = new THREE.Vector3(), out = new THREE.Vector3(), tmp = new THREE.Vector3();
    for (const p of prims) {
      const stride = Math.max(1, Math.floor(p.pos.length / 3 / 100000));
      for (let i = 0; i < p.pos.length / 3; i += stride) {
        v.fromArray(p.pos, i * 3); out.set(0, 0, 0);
        for (let k = 0; k < 4; k++) {
          const w = p.ws[i * 4 + k];
          if (w) out.addScaledVector(tmp.copy(v).applyMatrix4(mats[p.js[i * 4 + k]]), w);
        }
        if (![out.x, out.y, out.z].every(Number.isFinite)) nonFinite++;
        const d = out.distanceTo(v);
        maxDisplacement = Math.max(maxDisplacement, d);
        if ((pose === "armsWide" || pose === "armsOverhead") && !["armL", "armR"].includes(p.dominant[i])) {
          // Shoulder vertices can blend at the shoulder seam; test only vertices with no arm influence.
          let armInfluence = false;
          for (let k = 0; k < 4; k++) if (p.ws[i * 4 + k] > 0 && category(names[p.js[i * 4 + k]]).startsWith("arm")) armInfluence = true;
          if (!armInfluence) isolatedMovement = Math.max(isolatedMovement, d);
        }
        if ((pose === "wideStride" || pose === "deepCrouch") && p.dominant[i] === "coat") isolatedMovement = Math.max(isolatedMovement, d);
        if (pose === "coatSway") {
          // Coat roots intentionally blend into Hips. Only vertices without any
          // coat influence must remain stationary when the coat sways.
          let coatInfluence = false;
          for (let k = 0; k < 4; k++) if (p.ws[i * 4 + k] > 0 && names[p.js[i * 4 + k]].startsWith("coat")) coatInfluence = true;
          if (!coatInfluence) isolatedMovement = Math.max(isolatedMovement, d);
        }
      }
    }
    const pass = nonFinite === 0 && isolatedMovement < 1e-4 && (pose !== "rest" || maxDisplacement < 1e-4);
    stressOk &&= pass;
    stress[pose] = { pass, nonFinite, maxDisplacement: +maxDisplacement.toFixed(5), isolatedMovement: +isolatedMovement.toFixed(7) };
  }
  check("pose stress and isolated deformation", stressOk, stress);

  const val = await validator.validateBytes(new Uint8Array(buffer), { maxIssues: 100 });
  const errors = val.issues.messages.filter(m => m.severity === 0);
  const warnings = val.issues.messages.filter(m => m.severity === 1);
  check("Khronos glTF validator", val.issues.numErrors === 0,
    { errors: val.issues.numErrors, warnings: val.issues.numWarnings, errorDetails: errors.slice(0, 10).map(e => e.code + " " + e.pointer), warningCodes: [...new Set(warnings.map(w => w.code))] });

  return {
    passed: checks.every(c => c.pass), passCount: checks.filter(c => c.pass).length, totalChecks: checks.length,
    bleed, activeFingers: [...activeFingers].sort(), triangles,
    khronosErrors: val.issues.numErrors, khronosWarnings: val.issues.numWarnings, stress, checks,
  };
}

const GODOT_TEST = `extends SceneTree

var failures: Array = []
var results: Array = []

func check(ok: bool, label: String) -> void:
	if not ok:
		failures.append(label)

func find_skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var s = find_skel(c)
		if s != null:
			return s
	return null

func count_surfaces(n: Node) -> int:
	var count := 0
	if n is MeshInstance3D and n.mesh != null:
		count += n.mesh.get_surface_count()
	for c in n.get_children():
		count += count_surfaces(c)
	return count

func _initialize() -> void:
	call_deferred("run")

func run() -> void:
	var cfg = JSON.parse_string(FileAccess.get_file_as_string("res://input.json"))
	var animator = load("res://skater_animator.gd")
	var controller = load("res://skater_controller.gd")
	check(animator != null, "animator loads")
	check(controller != null, "controller loads")
	for path in cfg["paths"]:
		var before := failures.size()
		var doc := GLTFDocument.new()
		var state := GLTFState.new()
		var err := doc.append_from_file(path, state)
		if err != OK:
			check(false, "load " + path)
			continue
		var inst: Node = doc.generate_scene(state)
		root.add_child(inst)
		var skel := find_skel(inst)
		check(skel != null, "skeleton " + path)
		if skel == null:
			inst.free()
			continue
		var deform_count := 0
		var unknown_bones: Array = []
		var expected_bones: Array = []
		for b in cfg["hierarchy"]:
			expected_bones.append(b["name"])
		var expected_sockets: Array = []
		if cfg["check_sockets"].has(path):
			for s in cfg["sockets"]:
				expected_sockets.append(s["name"])
		for i in range(skel.get_bone_count()):
			var bn := skel.get_bone_name(i)
			if expected_bones.has(bn):
				deform_count += 1
			elif not expected_sockets.has(bn):
				unknown_bones.append(bn)
		check(deform_count == 65 and unknown_bones.is_empty(), "65 deform bones " + path)
		for b in cfg["hierarchy"]:
			var i := skel.find_bone(b["name"])
			check(i >= 0, "bone " + b["name"])
			if i >= 0 and b["parent"] != "Armature":
				var p := skel.get_bone_parent(i)
				check(p >= 0 and skel.get_bone_name(p) == b["parent"], "parent " + b["name"])
		var an = animator.new()
		inst.add_child(an)
		an.setup(skel)
		var ctrl = controller.new()
		ctrl.call("_add_skate_wheels", skel, Color.CYAN)
		var wheels: Array = ctrl.get("skate_wheels")
		check(wheels.size() == 4, "four runtime wheels " + path)
		for side in ["LeftFoot", "RightFoot"]:
			var att = skel.get_node_or_null(side + "Skate")
			check(att != null and att is BoneAttachment3D and att.bone_name == side, "wheel attachment " + side)
		var socket_count := 0
		if cfg["check_sockets"].has(path):
			for s in cfg["sockets"]:
				# Godot imports non-skin children of joints as non-deforming attachment bones.
				var si := skel.find_bone(s["name"])
				var ok := si >= 0
				if ok:
					var parent_i := skel.get_bone_parent(si)
					ok = parent_i >= 0 and skel.get_bone_name(parent_i) == s["parent"]
				check(ok, "socket " + s["name"])
				if ok:
					var attachment := BoneAttachment3D.new()
					attachment.name = s["name"]
					skel.add_child(attachment)
					attachment.bone_name = s["name"]
					socket_count += 1
		var states := [
			["IDLE", 0.0, ""], ["SKATE", 3.0, ""], ["GRIND", 3.0, ""],
			["AIR", 3.0, "MUTE GRAB"], ["AIR", 3.0, "ROCKET"], ["WALLRIDE", 3.0, ""]
		]
		var coat_moved := false
		var fingers_moved := false
		var finite := true
		for st in states:
			for f in range(20):
				an.update_pose(1.0 / 60.0, st[0], st[1], 4.2, 0.2, false, st[2], 0.5 if st[2] != "" else 0.0, 0.0, 0)
			skel.force_update_all_bone_transforms()
			for i in range(skel.get_bone_count()):
				var tr := skel.get_bone_global_pose(i)
				if not tr.origin.is_finite() or not tr.basis.x.is_finite() or not tr.basis.y.is_finite() or not tr.basis.z.is_finite():
					finite = false
			for side in ["L", "R"]:
				var ci := skel.find_bone("coatBack" + side + "01")
				var fi := skel.find_bone("fingerIndex" + side + "01")
				if skel.get_bone_pose_rotation(ci).angle_to(skel.get_bone_rest(ci).basis.get_rotation_quaternion()) > 0.01:
					coat_moved = true
				if skel.get_bone_pose_rotation(fi).angle_to(skel.get_bone_rest(fi).basis.get_rotation_quaternion()) > 0.01:
					fingers_moved = true
		var wheel_before: Transform3D = wheels[0].transform
		wheels[0].rotate_x(0.5)
		check(not wheels[0].transform.is_equal_approx(wheel_before), "wheel rotation")
		if cfg["check_sockets"].has(path):
			for s in cfg["sockets"]:
				var si := skel.find_bone(s["name"])
				if si >= 0:
					var unchanged := skel.get_bone_pose_rotation(si).angle_to(skel.get_bone_rest(si).basis.get_rotation_quaternion()) < 0.002
					check(unchanged, "socket unchanged " + s["name"])
		check(finite, "finite poses " + path)
		check(coat_moved, "coat animation " + path)
		# Independently verify that every finger bone can close around local -X.
		# This checks the asset even if the shared animator drops finger controls.
		var direct_fingers := 0
		for i in range(skel.get_bone_count()):
			var bn := skel.get_bone_name(i)
			if bn.begins_with("finger"):
				var rest_q := skel.get_bone_rest(i).basis.get_rotation_quaternion()
				var closed := rest_q * Quaternion(Vector3.RIGHT, deg_to_rad(-60.0))
				skel.set_bone_pose_rotation(i, closed)
				if skel.get_bone_pose_rotation(i).angle_to(rest_q) > 1.0:
					direct_fingers += 1
				skel.set_bone_pose_rotation(i, rest_q)
		check(direct_fingers == 30, "direct finger deformation " + path)
		check(fingers_moved, "finger animation " + path)
		var surfaces := count_surfaces(inst)
		results.append({"path": path, "bones": deform_count, "godot_skeleton_entries": skel.get_bone_count(), "wheels": wheels.size(), "sockets": socket_count, "surfaces_including_wheels": surfaces, "coat_moved": coat_moved, "fingers_moved": fingers_moved, "direct_fingers": direct_fingers, "passed": failures.size() == before})
		ctrl.free()
		inst.free()
	var out := FileAccess.open("res://result.json", FileAccess.WRITE)
	out.store_string(JSON.stringify({"passed": failures.is_empty(), "failures": failures, "results": results}, "\t"))
	out.close()
	quit(0 if failures.is_empty() else 1)
`;

export function verifyGodot(paths, options = {}) {
  const contract = options.contract || loadContract();
  const dir = mkdtempSync(join(tmpdir(), "cyberskate-godot-rig-"));
  try {
    writeFileSync(join(dir, "project.godot"), 'config_version=5\n[application]\nconfig/name="CyberSkate Rig Verification"\n');
    // Copy read-only runtime scripts into an isolated project so verification cannot
    // rewrite Godot import files or extracted textures in the shared repository.
    const scripts = join(ROOT, "godot", "scripts");
    copyFileSync(join(scripts, "skater_animator.gd"), join(dir, "skater_animator.gd"));
    let controller = readFileSync(join(scripts, "skater_controller.gd"), "utf8");
    controller = controller.replaceAll('res://scripts/skater_animator.gd', 'res://skater_animator.gd');
    writeFileSync(join(dir, "skater_controller.gd"), controller);
    writeFileSync(join(dir, "test.gd"), GODOT_TEST);
    const absolute = paths.map(p => resolve(p));
    writeFileSync(join(dir, "input.json"), JSON.stringify({
      paths: absolute, hierarchy: contract.hierarchy, sockets: contract.wardrobe?.sockets || [],
      check_sockets: options.checkSockets === false ? [] : (options.socketPaths || absolute).map(p => resolve(p)),
    }));
    const run = spawnSync(process.env.GODOT || "godot", ["--headless", "--path", dir, "--script", "res://test.gd"], {
      encoding: "utf8", timeout: 120000, maxBuffer: 10 * 1024 * 1024,
    });
    const log = (run.stdout || "") + (run.stderr || "");
    const resultPath = join(dir, "result.json");
    const result = existsSync(resultPath) ? JSON.parse(readFileSync(resultPath, "utf8")) : { passed: false, failures: ["Godot produced no result"], results: [] };
    const lines = log.split("\n");
    // Godot 4.3 headless emits this dummy-renderer message when freeing any loaded
    // mesh, including the unchanged reference heroes.
    const knownDummy = lines.filter((l, i) => l.includes('Parameter "m" is null') && (lines[i + 1] || "").includes("mesh_storage.h"));
    const errors = lines.filter((l, i) => /SCRIPT ERROR|Parse Error|Failed to load|ERROR:/.test(l) &&
      !(l.includes('Parameter "m" is null') && (lines[i + 1] || "").includes("mesh_storage.h")));
    return {
      ...result,
      passed: result.passed && run.status === 0 && errors.length === 0,
      exitCode: run.status, errors, knownHeadlessRendererMessages: knownDummy.length,
      log: run.status === 0 && errors.length === 0 ? undefined : log.slice(-6000),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
