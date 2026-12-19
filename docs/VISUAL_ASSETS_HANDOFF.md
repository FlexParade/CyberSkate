# CyberSkate — Visual Assets Handoff (v1.2)

From: Art & UI Director (Assets Pod) → 3D Models Pod, Full Code Pod, Audio Director · 2026-12-11

**548 visual files** under `/workspace/CyberSkate/assets/` — graffiti 67, spec 12, signage 151, skybox 11, texture 132, ui 166, font 9. Unified index: `assets/asset_manifest.json` (visual + `audio/audio-manifest.json`). Full per-file list with dimensions: `assets/visual-manifest.json`.

## Folder map
| Path | Contents |
|---|---|
| `style-guide.json` | palettes (hex/rgb/linear), districts, Zeno, rival crews, rendering, PBR, typography |
| `materials.json` (root) | cel/ink style layer by Audio Director convergence pass; links each surface to the PBR catalog via `pbrMaterial` |
| `materials/materials.json` | 31 materials (Three.js + glTF + C++ blocks); per-district presets `materials/<district>.json`; `loader-snippet.md` |
| `textures/<district>/<set>/` | 19 PBR sets, 1024², `_basecolor/_normal/_roughness/_metallic/_orm/_height/_emissive` |
| `textures/shared/deck_graphics/` | 5 deck graphics 2048×512 + emissive + SVG, `decks.json` |
| `signage/<district>/` | 30 neon signs: `.svg`, `_albedo.png`, `_emissive.png`, `_preview.png`; `signage-manifest.json` |
| `graffiti/<district|crews|characters|stencils>/` | 33 decals, transparent PNG + SVG; `graffiti-manifest.json` |
| `skyboxes/` | 5 equirect skies 4096×2048 (+1024 low-res) + gradient strips, `skybox-spec.json` |
| `ui/` | logo, `hud/`, `icons/`, `markers/`, `minimap/`, `characters/` (Zeno), `crews/` (4 badges + leader portraits + `rival-crews.json`), `fonts/`, `ui-spec.json`, `hud-theme.css` |

## For the 3D Models Pod
- **UVs:** world-scale UVs at 1 UV unit = `worldTileMeters` (listed per set below); set `repeat = meshMeters / worldTileMeters`. Ramps: `v=0` at the coping lip (emissive strip, V clamp).
- **Normals:** OpenGL +Y. Use `_orm.png` as glTF `metallicRoughnessTexture` + `occlusionTexture` (needs uv2/`TEXCOORD_1` = uv for Three aoMap).
- **Characters/crews:** MeshToon + ink hull; material slot names in `materials.json` → `char_zeno`, `crew_<crew>_leader|member`. Name mesh primitives to match slot keys (`hair_crimson`, `skate_wheels`, `glow` …).
- **Deck UV:** U nose→tail, V left→right rail; bottom = `deck_*.png`, top = `shared_grip_tape`.
- **Signs/decals:** quads at `worldSizeMeters` from the manifests; signs 0.05 m off wall; decals via DecalGeometry.

| Set | District | Tile (m) | Maps | Mesh slots |
|---|---|---|---|---|
| `wet_asphalt` | downtown | 2.0 | basecolor, normal, roughness, orm, height | Downtown street ground; TestStreet road quad (HalfWidth 16 m, -280 m); street demo road |
| `sidewalk_concrete` | downtown | 2.0 | basecolor, normal, roughness, orm, height | Downtown sidewalks; curbs/ledges (top face); plaza floors |
| `brick_wall` | downtown | 2.0 | basecolor, normal, roughness, orm, height | Downtown building walls; graffiti walls DT_WALL_01 / NEON_WALL / SIDE_WALL / FAR_WALL base |
| `wallride_panel` | downtown | 2.0 | basecolor, normal, roughness, metallic, orm, height, emissive | Wall-ride walls (WebDemo WALLS x=11 len 22 h 4.2); WallRideSurface; Downtown barrier walls |
| `building_facade` | downtown | 8.0 | basecolor, normal, roughness, metallic, orm, height, emissive | Downtown/Neon District background buildings (WebDemo InstancedMesh boxes); skyline blocks |
| `rusted_container` | harbor | 2.0 | basecolor, basecolor_ochre, basecolor_red, basecolor_rust, normal, roughness, metallic, orm, height | Harbor shipping containers (sides); rusted harbor sheds; corrugated walls / wall-ride containers |
| `dock_planks` | harbor | 2.0 | basecolor, normal, roughness, metallic, orm, height | Harbor dock / pier deck; boardwalk manual pads; crate tops |
| `cobblestone` | nightmarket | 2.0 | basecolor, normal, roughness, orm, height | Night Market stall aisles; plaza paving around the lot |
| `stucco_wall` | nightmarket | 2.0 | basecolor, normal, roughness, orm, height | Night Market stall back walls; lot perimeter walls; graffiti walls (Night Market) |
| `canopy_tarp` | nightmarket | 2.0 | basecolor, basecolor_alt, normal, roughness, orm, height | Night Market stall canopies; awnings; tarp-covered crates |
| `lot_grid_asphalt` | nightmarket | 4.0 | basecolor, normal, roughness, orm, height, emissive | WebDemo Night Market Lot ground (CircleGeometry r=40, color 0x242c3a); replaces cyan LineSegments grid every 4 m |
| `skate_ramp_concrete` | shared | 2.0 | basecolor, basecolor_alt, basecolor_harbor_teal, basecolor_harbor_red, basecolor_industrial_orange, normal, roughness, orm, height, emissive | Ramps / quarter pipes / kickers (WebDemo RAMPS, RampCollider); bowl transitions; manual pads |
| `grind_rail_steel` | shared | 0.5 | basecolor, normal, roughness, metallic, orm, height, emissive | Grind rails (WebDemo RAILS, RailCollider, TestStreet StreetRail); coping; handrails; wire/pole rails |
| `grip_tape` | shared | 0.25 | basecolor, normal, roughness, orm, height | Skateboard deck top (all boards); rail/ledge anti-slip strips |
| `diamond_plate_steel` | industrial | 1.0 | basecolor, normal, roughness, metallic, orm, height | Industrial walkways / ledges; modular ledge tops; loading bays |
| `pipeline_steel` | industrial | 4.0 | basecolor, normal, roughness, metallic, orm, height | Curved pipeline grind rails (concept 'PIPELINE RAIL'); steam pipes; pipe supports |
| `hazard_stripe_concrete` | shared | 1.0 | basecolor, normal, roughness, orm, height | Hazard curbs (Harbor); jersey barriers / half-pipe copings (Industrial); rooftop edges / kicker bases (Rooftops) |
| `roof_membrane` | rooftops | 2.0 | basecolor, normal, roughness, orm, height | Rooftop decks; water-tower platforms; AC-unit pads |
| `halfpipe_metal` | rooftops | 2.0 | basecolor, normal, roughness, metallic, orm, height, emissive | Neon-edged rooftop half-pipe skin (concept centerpiece); metal kickers; launch ramps |

## For the Full Code Pod
- `materials/loader-snippet.md` builds any material from `materials.json` (`makeMaterial(id, meshMeters)`); colour space: only `map`/`emissiveMap` are sRGB.
- District switch: load `materials/<district>.json` → apply `fog`, `hemisphere`, `keyLights`, set `scene.background`/`environment` from the equirect (`EquirectangularReflectionMapping`).
- HUD: import `ui/hud-theme.css`; classes `.cs-score .cs-mult(.pop) .cs-boost>i .cs-trick .cs-heat[data-level] .cs-speed .cs-minimap .cs-card .cs-btn`; tokens map 1:1 to the Tailwind names in `cyber-skate.tsx` (`bg fg primary accent muted surface border`).
- Heat: `ui/hud/hud_heat_level_{0..4}_*.png` ↔ `AlertLevel` None/Suspicious/Wanted/Pursuit/Citywide. Territory: `territory_*` ↔ `GraffitiState`. Rival badge: `CREWS[faction].assets.badgeSmall`.
- C++: glTF `pbrMetallicRoughness` blocks are ready for `ModelLoader`; Renderer.cpp fill colours are listed per district in `style-guide.json → rendering.cpp`.
- Wet asphalt is `MeshPhysicalMaterial` (clearcoat 0.6); everything else Standard.

## Factions (HUD + world)
| Crew | District | Palette | Badge | Tag | Leader portrait | Materials |
|---|---|---|---|---|---|---|
| Neon Phantoms (v1 (unchanged)) | downtown | #14161A #00D8FF #FF0084 #F8FAFC | `ui/crews/crew_neon_phantoms_badge.png` | `graffiti/crews/crew_tag_neon_phantoms.png` | `ui/crews/crew_neon_phantoms_leader_portrait.png` | `crew_neon_phantoms_leader/member` |
| Iron Tide (v2) | harbor | #F4C40F #9E1B24 #1A2E5A #00E5CC | `ui/crews/crew_iron_tide_badge.png` | `graffiti/crews/crew_tag_iron_tide.png` | `ui/crews/crew_iron_tide_leader_portrait.png` | `crew_iron_tide_leader/member` |
| Volt Vandals (v2) | industrial | #B8FF00 #FF5E00 #6D7278 #17191C | `ui/crews/crew_volt_vandals_badge.png` | `graffiti/crews/crew_tag_volt_vandals.png` | `ui/crews/crew_volt_vandals_leader_portrait.png` | `crew_volt_vandals_leader/member` |
| Sky Reapers (v2) | rooftops | #5B2BE0 #F8FAFC #D4AF37 #17154A | `ui/crews/crew_sky_reapers_badge.png` | `graffiti/crews/crew_tag_sky_reapers.png` | `ui/crews/crew_sky_reapers_leader_portrait.png` | `crew_sky_reapers_leader/member` |

## Character #12 ZENO
- portrait: `ui/characters/zeno_portrait.png`
- portraitSmall: `ui/characters/zeno_portrait_128.png`
- portraitSvg: `ui/characters/zeno_portrait.svg`
- palette: `ui/characters/zeno_palette.png`
- deck: `textures/shared/deck_graphics/deck_zeno_bolt.png`
- deckEmissive: `textures/shared/deck_graphics/deck_zeno_bolt_emissive.png`
- tag: `graffiti/characters/zeno_tag.png`
- tagSvg: `graffiti/characters/zeno_tag.svg`
- Material: `char_zeno` · palette in `style-guide.json → characters.zeno`

## Signage index
| ID | District | Text | Size (m) | Files |
|---|---|---|---|---|
| `sign_cyberskate_kana` | downtown | サイバースケート / CYBERSKATE | [4.0, 2.0] | `signage/downtown/sign_cyberskate_kana_albedo.png` + emissive |
| `sign_neon_downtown` | downtown | ネオンド / downtown / NEON DOWNTOWN | [4.0, 2.0] | `signage/downtown/sign_neon_downtown_albedo.png` + emissive |
| `sign_rebel` | downtown | 反 / 逆 / 者 / REBEL | [2.0, 4.0] | `signage/downtown/sign_rebel_albedo.png` + emissive |
| `sign_future_city` | downtown | 未来都市 / FUTURE CITY | [4.0, 2.0] | `signage/downtown/sign_future_city_albedo.png` + emissive |
| `sign_skate_the_future` | downtown | 未来 / を滑れ / SKATE / THE FUTURE | [2.0, 4.0] | `signage/downtown/sign_skate_the_future_albedo.png` + emissive |
| `sign_tokyo` | downtown | 東 / 京 / TOKYO | [2.0, 4.0] | `signage/downtown/sign_tokyo_albedo.png` + emissive |
| `sign_welcome_neon_district` | downtown | WELCOME TO / NEON DISTRICT | [4.0, 2.0] | `signage/downtown/sign_welcome_neon_district_albedo.png` + emissive |
| `sign_downtown_run` | downtown | DOWNTOWN / RUN | [4.0, 2.0] | `signage/downtown/sign_downtown_run_albedo.png` + emissive |
| `sign_take_back_the_block` | downtown | TAKE BACK / THE BLOCK | [4.0, 2.0] | `signage/downtown/sign_take_back_the_block_albedo.png` + emissive |
| `sign_harbor_gate` | downtown | HARBOR | [4.0, 1.5] | `signage/downtown/sign_harbor_gate_albedo.png` + emissive |
| `sign_pier_07` | harbor | PIER / 07 | [2.0, 4.0] | `signage/harbor/sign_pier_07_albedo.png` + emissive |
| `sign_dock_03_arrow` | harbor | 03 | [4.0, 1.5] | `signage/harbor/sign_dock_03_arrow_albedo.png` + emissive |
| `sign_dock_02_arrow` | harbor | 02 | [4.0, 1.5] | `signage/harbor/sign_dock_02_arrow_albedo.png` + emissive |
| `sign_harbor_district` | harbor | HARBOR / DISTRICT | [4.0, 2.0] | `signage/harbor/sign_harbor_district_albedo.png` + emissive |
| `sign_downtown_gate` | harbor | DOWNTOWN | [4.0, 1.5] | `signage/harbor/sign_downtown_gate_albedo.png` + emissive |
| `sign_harbor_no_skating` | harbor | NO SKATING | [2.0, 2.0] | `signage/harbor/sign_harbor_no_skating_albedo.png` + emissive |
| `sign_sector_7` | industrial | SECTOR / 7 | [2.0, 4.0] | `signage/industrial/sign_sector_7_albedo.png` + emissive |
| `sign_power_plant_b7_02` | industrial | POWER PLANT / B7-02 | [4.0, 2.0] | `signage/industrial/sign_power_plant_b7_02_albedo.png` + emissive |
| `sign_no_corp_just_flow` | industrial | NO / CORP / JUST / FLOW | [2.0, 4.0] | `signage/industrial/sign_no_corp_just_flow_albedo.png` + emissive |
| `sign_industrial_zone` | industrial | INDUSTRIAL / ZONE | [4.0, 2.0] | `signage/industrial/sign_industrial_zone_albedo.png` + emissive |
| `sign_z_emblem` | rooftops | Z | [2.0, 2.0] | `signage/rooftops/sign_z_emblem_albedo.png` + emissive |
| `sign_rooftop_paradise` | rooftops | ROOFTOP / PARADISE → | [4.0, 2.0] | `signage/rooftops/sign_rooftop_paradise_albedo.png` + emissive |
| `sign_2048_future` | rooftops | 2048 / FUTURE | [2.0, 2.0] | `signage/rooftops/sign_2048_future_albedo.png` + emissive |
| `sign_boost_up` | rooftops | BOOST ↑ | [4.0, 1.5] | `signage/rooftops/sign_boost_up_albedo.png` + emissive |
| `sign_no_limits` | rooftops | NO LIMITS | [4.0, 1.0] | `signage/rooftops/sign_no_limits_albedo.png` + emissive |
| `sign_night_market_lot` | nightmarket | NIGHT MARKET / LOT | [4.0, 2.0] | `signage/nightmarket/sign_night_market_lot_albedo.png` + emissive |
| `sign_ride_the_lot` | nightmarket | Ride the lot | [4.0, 1.0] | `signage/nightmarket/sign_ride_the_lot_albedo.png` + emissive |
| `sign_market_noodles` | nightmarket | NOODLES / OPEN 24H | [4.0, 2.0] | `signage/nightmarket/sign_market_noodles_albedo.png` + emissive |
| `sign_market_open` | nightmarket | OPEN | [2.0, 1.0] | `signage/nightmarket/sign_market_open_albedo.png` + emissive |
| `sign_boards_and_blades` | nightmarket | BOARDS / & BLADES | [4.0, 2.0] | `signage/nightmarket/sign_boards_and_blades_albedo.png` + emissive |

## Graffiti index
| ID | District | Size (m) | PNG |
|---|---|---|---|
| `zeno_tag` | characters | [4.0, 2.5] | `graffiti/characters/zeno_tag.png` |
| `gfx_wall_ride` | downtown | [4.0, 3.0] | `graffiti/downtown/gfx_wall_ride.png` |
| `gfx_skate_or_die_downtown` | downtown | [4.0, 4.0] | `graffiti/downtown/gfx_skate_or_die_downtown.png` |
| `gfx_no_rules` | downtown | [4.0, 2.0] | `graffiti/downtown/gfx_no_rules.png` |
| `gfx_boost` | downtown | [4.0, 2.0] | `graffiti/downtown/gfx_boost.png` |
| `gfx_chrom_tag` | downtown | [4.0, 2.0] | `graffiti/downtown/gfx_chrom_tag.png` |
| `gfx_harbour_district` | harbor | [4.0, 3.0] | `graffiti/harbor/gfx_harbour_district.png` |
| `gfx_rebirth` | harbor | [4.0, 2.0] | `graffiti/harbor/gfx_rebirth.png` |
| `gfx_no_limits_harbor` | harbor | [4.0, 3.0] | `graffiti/harbor/gfx_no_limits_harbor.png` |
| `gfx_sk8_or_die` | harbor | [4.0, 2.0] | `graffiti/harbor/gfx_sk8_or_die.png` |
| `gfx_flow` | harbor | [4.0, 2.0] | `graffiti/harbor/gfx_flow.png` |
| `gfx_rk` | harbor | [2.0, 2.0] | `graffiti/harbor/gfx_rk.png` |
| `gfx_ts` | harbor | [2.0, 2.0] | `graffiti/harbor/gfx_ts.png` |
| `gfx_grind_volt` | industrial | [4.0, 3.0] | `graffiti/industrial/gfx_grind_volt.png` |
| `gfx_pipeline_rail` | industrial | [4.0, 3.0] | `graffiti/industrial/gfx_pipeline_rail.png` |
| `gfx_wildstyle_orange_lime` | industrial | [8.0, 4.0] | `graffiti/industrial/gfx_wildstyle_orange_lime.png` |
| `gfx_skate_or_die_rooftops` | rooftops | [4.0, 3.0] | `graffiti/rooftops/gfx_skate_or_die_rooftops.png` |
| `gfx_tag_the_sky` | rooftops | [3.0, 4.0] | `graffiti/rooftops/gfx_tag_the_sky.png` |
| `gfx_no_gravity` | rooftops | [4.0, 3.0] | `graffiti/rooftops/gfx_no_gravity.png` |
| `gfx_high_risk_high_reward` | rooftops | [3.0, 4.0] | `graffiti/rooftops/gfx_high_risk_high_reward.png` |
| `gfx_ride_the_lot` | nightmarket | [4.0, 3.0] | `graffiti/nightmarket/gfx_ride_the_lot.png` |
| `gfx_jinx_throwup` | nightmarket | [4.0, 2.0] | `graffiti/nightmarket/gfx_jinx_throwup.png` |
| `gfx_kira_tag` | nightmarket | [4.0, 2.0] | `graffiti/nightmarket/gfx_kira_tag.png` |
| `gfx_take_back_the_block_mural` | downtown | [8.0, 4.0] | `graffiti/downtown/gfx_take_back_the_block_mural.png` |
| `crew_tag_neon_phantoms` | downtown | [4.0, 2.0] | `graffiti/crews/crew_tag_neon_phantoms.png` |
| `crew_tag_iron_tide` | harbor | [4.0, 2.5] | `graffiti/crews/crew_tag_iron_tide.png` |
| `crew_tag_volt_vandals` | industrial | [4.0, 2.0] | `graffiti/crews/crew_tag_volt_vandals.png` |
| `crew_tag_sky_reapers` | rooftops | [4.0, 2.5] | `graffiti/crews/crew_tag_sky_reapers.png` |
| `crew_player_emblem` | downtown | [2, 2] | `graffiti/crews/crew_player_emblem.png` |
| `crew_rival_emblem` | industrial | [2, 2] | `graffiti/crews/crew_rival_emblem.png` |
| `stencil_container_88` | harbor | [4.0, 2.0] | `graffiti/stencils/stencil_container_88.png` |
| `stencil_container_n20` | harbor | [4.0, 2.0] | `graffiti/stencils/stencil_container_n20.png` |
| `stencil_cs_ind_07` | harbor | [4.0, 1.0] | `graffiti/stencils/stencil_cs_ind_07.png` |

## Skyboxes
| Sky | Equirect | Fog | Exposure |
|---|---|---|---|
| `downtown_sky` | `skyboxes/downtown_sky_equirect.png` | {"color": "#1d103e", "near": 30, "far": 120} | 1.15 |
| `harbor_sky` | `skyboxes/harbor_sky_equirect.png` | {"color": "#3a2440", "near": 25, "far": 90} | 1.1 |
| `industrial_sky` | `skyboxes/industrial_sky_equirect.png` | {"color": "#2a2626", "near": 20, "far": 80} | 1.1 |
| `rooftops_sky` | `skyboxes/rooftops_sky_equirect.png` | {"color": "#0c0d23", "near": 40, "far": 160} | 1.2 |
| `nightmarket_sky` | `skyboxes/nightmarket_sky_equirect.png` | {"color": "#10151f", "near": 28, "far": 70} | 1.15 |

## For the Audio Director
Audio is referenced, not duplicated: `asset_manifest.json → audio.manifest = audio/audio-manifest.json`. District keys (`downtown, harbor, nightmarket, industrial, rooftops`) and faction keys (`neon_phantoms, iron_tide, volt_vandals, sky_reapers`) are shared so music/ambience can key off the same IDs.

## Verification (2026-12-11)
`art-ui-director-work/gen/verify.py`: all manifest paths exist; PNG dimensions match manifest; no flat images; alpha present (transparent + opaque pixels) on every graffiti/UI/sign-albedo/deck PNG; every SVG parses; every JSON parses; every tileable texture passes wrap-seam test (ramp set is U-tile only by design); no unindexed files; no dangling refs in sub-manifests. **0 errors.**

Regenerate: `cd /workspace/art-ui-director-work && ./venv/bin/python gen/<gen_textures|gen_signage|gen_graffiti|gen_zeno_decks|gen_sky|gen_ui|gen_crews_ui|gen_docs|gen_md|verify>.py`.
