// WebDemo territory encounters (VISION_AND_SPECS §2E): renders every active rival faction squad
// as 1 unique leader mesh + ONE THREE.InstancedMesh (count 3) for the identical crew members,
// driven by sim.session.factions (shared gameplay core, parity with C++ FactionSystem).
// Procedural placeholders until Pod 3 delivers npc_rival_<faction>_{leader,member}.glb.
import * as THREE from "three";
import { SQUAD_MEMBERS, type FactionSystem, type RivalSquad } from "./gameplay/index.ts";

type SquadView = { faction: string; leader: THREE.Group; members: THREE.InstancedMesh; ring: THREE.Mesh };

export type RivalSquadLayer = {
  group: THREE.Group;
  update(factions: FactionSystem, time: number): void;
  /** active faction squads, leader meshes, instanced batches, instanced members */
  stats(): { squads: number; leaders: number; batches: number; instances: number };
  dispose(): void;
};

export function mountRivalSquads(scene: THREE.Scene): RivalSquadLayer {
  const group = new THREE.Group();
  group.name = "rival_squads";
  scene.add(group);
  const views = new Map<string, SquadView>();
  const memberGeo = new THREE.CapsuleGeometry(0.22, 0.95, 4, 8);
  memberGeo.translate(0, 0.7, 0);
  const leaderBody = new THREE.CapsuleGeometry(0.27, 1.05, 4, 10);
  leaderBody.translate(0, 0.8, 0);
  const crown = new THREE.ConeGeometry(0.2, 0.32, 6);
  crown.translate(0, 1.72, 0);
  const ringGeo = new THREE.RingGeometry(0.55, 0.7, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);

  function build(sq: RivalSquad): SquadView {
    const f = sq.faction;
    const primary = new THREE.Color(f.colorPrimary);
    const secondary = new THREE.Color(f.colorSecondary);
    const leader = new THREE.Group();
    leader.name = `npc_rival_${f.name}_leader`;
    leader.add(
      new THREE.Mesh(
        leaderBody,
        new THREE.MeshLambertMaterial({ color: secondary, emissive: primary, emissiveIntensity: 0.55 }),
      ),
    );
    leader.add(new THREE.Mesh(crown, new THREE.MeshBasicMaterial({ color: primary })));
    const members = new THREE.InstancedMesh(
      memberGeo,
      new THREE.MeshLambertMaterial({ color: primary, emissive: primary, emissiveIntensity: 0.25 }),
      SQUAD_MEMBERS,
    );
    members.name = f.instancingGroup;
    members.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    members.frustumCulled = false;
    const ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: primary, transparent: true, opacity: 0.0, depthWrite: false }),
    );
    group.add(leader, members, ring);
    return { faction: f.name, leader, members, ring };
  }

  function update(factions: FactionSystem, time: number) {
    const live = new Set<string>();
    for (const sq of factions.squads) {
      live.add(sq.faction.name);
      let v = views.get(sq.faction.name);
      if (!v) {
        v = build(sq);
        views.set(sq.faction.name, v);
      }
      const l = sq.members[0];
      v.leader.position.set(l.pos.x, 0, l.pos.z);
      v.leader.rotation.y = Math.atan2(-l.dirX, -l.dirZ);
      for (let i = 1; i < sq.members.length; i++) {
        const m = sq.members[i];
        pos.set(m.pos.x, 0, m.pos.z);
        q.setFromAxisAngle(up, Math.atan2(-m.dirX, -m.dirZ));
        m4.compose(pos, q, one);
        v.members.setMatrixAt(m.instanceIndex, m4);
      }
      v.members.instanceMatrix.needsUpdate = true;
      v.ring.position.set(l.pos.x, 0.03, l.pos.z);
      const mat = v.ring.material as THREE.MeshBasicMaterial;
      const hot = sq.state === "challenge" || sq.state === "hunt";
      mat.opacity = hot ? 0.55 + 0.35 * Math.sin(time * 8) : 0.18;
    }
    for (const [id, v] of views)
      if (!live.has(id)) {
        group.remove(v.leader, v.members, v.ring);
        v.members.dispose();
        views.delete(id);
      }
  }

  return {
    group,
    update,
    stats() {
      let instances = 0;
      for (const v of views.values()) instances += v.members.count;
      return { squads: views.size, leaders: views.size, batches: views.size, instances };
    },
    dispose() {
      for (const v of views.values()) v.members.dispose();
      views.clear();
      scene.remove(group);
    },
  };
}
