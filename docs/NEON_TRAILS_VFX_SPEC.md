# CyberSkate — Cel-Shaded Neon Skate Trails VFX Spec (v1.0)

Owner: Art & UI Director · Consumers: Technical Director, Lead Gameplay Engineer (WebDemo + C++)
Data: `assets/vfx/neon-trails-manifest.json` (single source of truth) · Textures: `assets/vfx/trails/` (38 PNGs, all RGBA)
Coverage: **5 gear types · 8 intensity states · 12 playable riders · 20 rival crews** (`docs/RIVAL_CREWS_CATALOG.md` #1–#20).

## 1. Files (paths relative to `assets/`)
| Group | Files |
|---|---|
| Universal (tintable, greyscale) | `vfx/trails/trail_cel_ribbon_base.png` 512×128 · `trail_cel_boost_streak.png` 512×256 · `trail_cel_grind_sparks.png` 512×256 · `trail_cel_wallride_arc.png` 512×128 |
| Spark sprites | `vfx/trails/spark_cel_sheet.png` 512×512, 4×4 grid of 128² frames, 16 frames, 24 fps, row-major, no loop (tint with `sparkHex`) |
| Fade LUT | `vfx/trails/trail_alpha_ramp.png` — R = 8 hard steps along U (1→0.125), G = 4 hard steps across V (1/.66/.33/0), B = 1, A = R·G |
| Pre-baked rider ribbons (12) | `vfx/trails/trail_rider_<id>.png` 512×128 — ids: jinx razor vex witch kira volt blaze talia chrom inferno luna zeno |
| Pre-baked crew ribbons (20) | `vfx/trails/trail_crew_<id>.png` 512×128 — ids: neon_phantoms iron_tide volt_vandals sky_reapers metro_ghosts chrome_vipers solar_kings frost_bite crimson_shoguns pixel_punkz venom_drift starlight_divas rust_jackals bass_breakers cyber_monks apex_predators glitch_witches night_owls turbo_kitsune zero_gravity |
| Preview | `vfx/trails/_preview_contact_sheet.png` (not loaded at runtime) |

**Conventions:** U=0 is the emitter head, U=1 the tail tip (ribbon flows opposite travel). V=0.5 is the centerline. Straight (non-premultiplied) alpha, sRGB. Blend additive *or* premultiplied-over both look right (hard ink outline survives either; additive is recommended for the neon read). Ribbon taper and stepped alpha fade are **baked in** — use a plain constant-width quad strip (do not taper in geometry).

## 2. Two ways to color a trail (both ship)
1. **Pre-baked** (`ribbonTexture` in the manifest): sample the texture, multiply by `emissiveIntensity`/`alpha`. Zero shader tinting needed. Best for the WebDemo.
2. **Tinted base** (`trail_cel_ribbon_base.png`, `boost_streak`, `grind_sparks`, `wallride_arc`): greyscale cel bands, luminance → color:

| luminance L | band | color |
|---|---|---|
| L < 0.30 | ink outline / ink dots | `outlineHex` |
| 0.30–0.72 | outer band | `secondaryHex` |
| 0.72–0.92 | mid band | `primaryHex` |
| ≥ 0.92 | glowing core + highlight/dashes | `coreHex` |

Use pre-baked for the default/state `rider`/`crew` slot; use the tinted universal textures for state overrides (`textureSlot` of each intensity state: `rider`→pre-baked, `boost`→boost_streak, `grind`→grind_sparks, `wallride`→wallride_arc).

Palette lookup: riders → `playableRiders[id]`; crews → `rivalCrews[id].variants.{leader|grunt}` (each has its own `primaryHex/secondaryHex/coreHex/sparkHex`, `ribbonCount`, `widthScale`, `sparkRateMul`, `emissiveMul`; `outlineHex` is crew-level). Crew grunts are GPU-instanced ×3 per squad → share one ribbon material per crew; leader gets its own.

## 3. Intensity states
Select with priority `stateSelection` (bail > boost > wallride > grind > air_trick > carve > cruise > idle) and **lerp** all numeric fields toward the target over ~0.1 s (except `celBandCount`, which snaps).

| field | meaning / how to apply |
|---|---|
| `alpha` | ribbon opacity multiplier |
| `emissiveIntensity` | HDR color multiplier (bloom/glow); additive blend |
| `widthScale` | multiplies emitter `ribbonWidthM` × gear `widthScale` × variant `widthScale` |
| `lifetimeSec` | history length: segments older than this fade/drop |
| `sparkRate` | spark_sheet billboards per second at the emitter (× gear `sparkRateMul` × variant `sparkRateMul`) |
| `celBandCount` | quantize final alpha in shader: `a = floor(a*n+0.5)/n` (2–6 hard steps) |
| `outlineThickness` | extra ink rim in **texels at 128 px height** drawn inside the alpha edge (0 = baked ink only); implemented by alpha-edge dilation in the shader (below) |
| `pulseHz` | emissive pulse `1 + 0.25*sin(2πft)`; `bail` (12 Hz) = hard square flicker instead of sine |
| `textureSlot` | `rider` / `boost` / `grind` / `wallride` (see §2) |

Boost color shift: riders `boostColorShift {targetHex, amount}` → `color = mix(color, target, amount * boostBlend)` while in `boost`.

## 4. Equipment sockets
All offsets are meters in the parent socket's local space (Y up, **−Z forward**, rear = +Z). Gear aliases (`gearAliases`): `motorcycle/e_bike/cyber_motorcycle→bike`, `heelys/shoes→grind_shoes`, `broomstaff→skateboard`. Parent sockets are from `rigging-motion/rig_manifest.json` / VISION §2B; `socket_blade_L/R`, `socket_grind_L/R` are the rig's shoe sockets (`shoeL`/`shoeR`).

| gear | emitters (parent socket, offset) | ribbons / width | notes |
|---|---|---|---|
| `inline_skates` | `heel_L/R` (`socket_blade_L/R`, 0, .03, .10) | 2 × 0.07 m | twin narrow ribbons; **braid** on foot crossover (`braid.crossAmplitudeM` 0.10, 2.2 Hz) |
| `skateboard` | `rear_wheel_L/R` (`socket_board`, ∓.09, .03, .30) + `tail_edge` (0, .05, .42) | 2 × 0.09 + 1 × 0.30 arc | arc only in air_trick/grind/wallride/boost |
| `cyber_board` | `thruster_C` (0, .04, .40) + `edge_rail_L/R` (∓.24, .06, .05) | 0.22 + 2 × 0.10 (gear width ×1.25, core ×1.6 in boost) | additive glow disc, pulses with `boost` |
| `bike` | `rear_tire` (`socket_vehicle`, 0, .04, .55) + `peg_L/R` (∓.18, .20, .42) | 0.14 + 2 × 0.06 | rim-glow torus on both wheels (r 0.33 m); rear ribbon splits in two on boost |
| `grind_shoes` | `sole_L/R` (`socket_grind_L/R`) + `heel_spark_L/R` (spark-only) | 2 × 0.08 | `sparkRateMul` ×2 on rails/ledges |

WebDemo binding (`code/WebDemo/game/rider.ts`): `socket_board`→`rig.board`; `socket_blade_*`/`socket_grind_*`→`rig.shoeL/shoeR`; `socket_vehicle`→`rig.root`. Add a child `THREE.Object3D` per emitter at `localOffsetM`, read its `matrixWorld` each frame.
Note for Full Code: `Game/Player/EquipmentType.h` currently only has Skateboard/InlineSkates/Heelys/Shoes/Clothing; map new classes through `gearAliases` or add `CyberBoard/Bike/GrindShoes` (VISION §2B).

## 5. Three.js (r170, WebDemo) — ribbon
```ts
import * as THREE from "three";
const TRAIL = await (await fetch("/assets/vfx/neon-trails-manifest.json")).json();
const loader = new THREE.TextureLoader();
const tex = (p: string) => { const t = loader.load("/assets/" + p); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.flipY = false; return t; };

const MAX = 48;                                       // maxPoints
export function makeRibbon(texPath: string) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(MAX * 2 * 2), 2).setUsage(THREE.DynamicDrawUsage));
  const idx: number[] = []; for (let i = 0; i < MAX - 1; i++) { const a = i*2; idx.push(a,a+1,a+2, a+1,a+3,a+2); }
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uTex: { value: tex(texPath) }, uAlpha: { value: 1 }, uEmissive: { value: 1 }, uBands: { value: 4 },
      uInk: { value: 0 }, uInkColor: { value: new THREE.Color("#000") }, uTexel: { value: new THREE.Vector2(1/512, 1/128) },
      uTime: { value: 0 }, uPulseHz: { value: 0 }, uTint: { value: new THREE.Color(1,1,1) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform sampler2D uTex; uniform float uAlpha,uEmissive,uBands,uInk,uTime,uPulseHz; uniform vec3 uInkColor,uTint; uniform vec2 uTexel;
      varying vec2 vUv;
      void main(){
        vec4 t = texture2D(uTex, vUv);
        // alpha-edge ink dilation (outlineThickness)
        float e = min(min(texture2D(uTex, vUv+vec2(uTexel.x,0.)*uInk).a, texture2D(uTex, vUv-vec2(uTexel.x,0.)*uInk).a),
                      min(texture2D(uTex, vUv+vec2(0.,uTexel.y)*uInk).a, texture2D(uTex, vUv-vec2(0.,uTexel.y)*uInk).a));
        vec3 c = (uInk > 0. && t.a > .5 && e < .5) ? uInkColor : t.rgb * uTint;
        float a = floor(t.a * uAlpha * uBands + .5) / uBands;               // celBandCount
        float p = uPulseHz > 0. ? 1. + .25 * sin(6.2831853 * uPulseHz * uTime) : 1.;
        gl_FragColor = vec4(c * uEmissive * p, a);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; return mesh;
}
// Each frame: push emitter world pos + camera-facing/up-facing side vector into ring buffer `pts`;
// vertex 2i = p - side*w/2, 2i+1 = p + side*w/2 (w = ribbonWidthM*widthScale), uv = (i/(n-1), 0 / 1) (U=0 at newest point).
// Drop points older than state.lifetimeSec. Update uniforms from the lerped intensity state.
```
Tinted mode: replace `t.rgb * uTint` with the luminance band map (§2) using uniforms `uPrimary/uSecondary/uCore/uOutline`:
`float L=dot(t.rgb,vec3(.299,.587,.114)); vec3 c = L<.30?uOutline : L<.72?uSecondary : L<.92?uPrimary : uCore;`.
(For a no-shader fallback: `new THREE.MeshBasicMaterial({map, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, side:THREE.DoubleSide})` with the same ribbon geometry.)
Sparks: `THREE.Points`/instanced quads sampling `spark_cel_sheet.png` with `uv = (vec2(frame%4, frame/4) + quadUv)/4`, frame = floor(age*24).

## 6. C++ engine mapping
```cpp
struct TrailPoint { Vector3 pos; Vector3 side; float t; };          // ring buffer, maxPoints from manifest
struct TrailUniforms {                                              // per ribbon draw
  Vector4 primary, secondary, core, outline, spark;                 // hex -> linear RGBA (primaryHex ...)
  float alpha, emissive, widthScale, pulseHz, time, celBands, inkTexels; // intensityStates[state]
  Vector4 boostShift;                                               // rgb=targetHex, a=amount*boostBlend
  int   mode;                                                       // 0 = prebaked (sample ribbonTexture), 1 = tinted base
};
```
- **Vertex ribbon:** per emitter each frame append `{socketWorldPos + localOffsetM, side = normalize(cross(velDir, camUp or boardUp)), t}`; build a triangle strip (2 verts/point): `pos = p ± side * 0.5 * ribbonWidthM * widthScale`, `uv = (i/(n-1), {0,1})` with U=0 at the newest point; cull points older than `lifetimeSec`. `minSegmentM` (0.12) = min distance between samples. Multiple ribbons per emitter (leader `ribbonCount` 2): offset ±0.05 m along `side`.
- **Shader:** identical logic to §5 (`celBandCount` quantize on alpha, alpha-edge ink dilation for `outlineThickness`, optional luminance band tint when `mode==1`, additive blend, depth-write off, depth-test on). Load PNGs as RGBA8 sRGB, clamp-to-edge, mipmapped, no premultiply.
- **State machine:** from `Game/Physics/RiderPhysics` / `PlayerState` flags choose state via `stateSelection`; exponential-lerp numerics (τ≈0.06 s); hold `celBandCount` snapped.
- **Sparks:** emit `sparkRate * gearMul * variantMul` billboards/s at emitter (or at the rail contact for `grind`), animate 16-frame sheet at 24 fps, tint `sparkHex`.
- **Equipment/crew lookup:** `gear = rider.currentEquipment` → `equipmentSockets[gearAliases[gear] ?? gear]`; riders by `playableRiders[].id`; NPC crews by `rivalCrews[].id` (note: legacy ids in `Game/AI/FactionData.h`/`WebDemo/game/gameplay/factions.ts` — `volt_kings`, `tide_breakers`, `rust_reapers`, `sky_saints` — do **not** match the official catalog; add a mapping or update to the 20 catalog ids). Leader → `variants.leader` + `leaderGear`; grunts → `variants.grunt` + `gruntGear`.

## 7. Palette provenance
- Riders: roster palettes (`docs/CHARACTER_ROSTER_SPECS.md`); ZENO exact: charcoal `#23262E` (outline), crimson `#D8113A`, neon green `#3CE66B`, ice cyan `#9EE5F7`, white `#F8FAFC` (spark).
- Crews #1–#4: exact official hexes from the brief. Crews #5–#20: the catalog gives color **names** only, so hexes are Art & UI Director picks; any hex not in the named palette (hot-tint cores / deep ink outlines) is listed in that crew's `derivedFields`. Concept-art color tweaks are a one-line edit in `trail_data.py` + regenerate (generator scripts live in `/workspace/art-ui-director-work/gen/`, intentionally outside the ship tree).
