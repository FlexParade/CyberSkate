class_name StageRegistry
extends RefCounted

## Data-driven v2.0 Stage & Atmosphere Registry (§7B).
## Defines all 14 unique stages across the 4 lighting/audio atmospheres
## with 1:1 ID parity against AudioManager.STAGE_PROFILES and ATMOSPHERE_PROFILES.

const DEFAULT_STAGE_ID := "night_market_lot"
const DEFAULT_ATMOSPHERE_ID := "night_time"

const ATMOSPHERE_ALIASES := {
	"daylight": "broad_daylight",
	"day": "broad_daylight",
	"broad_daylight": "broad_daylight",
	"sunset": "sunset",
	"golden_hour": "sunset",
	"dusk": "sunset",
	"night": "night_time",
	"night_time": "night_time",
	"nightclub": "nightclub",
	"club": "nightclub",
	"indoor": "nightclub",
}

const ATMOSPHERES := {
	"broad_daylight": {
		"id": "broad_daylight",
		"name": "Broad Daylight",
		"short_label": "Daylight",
		"sky_top_color": Color(0.18, 0.52, 0.92),
		"sky_horizon_color": Color(0.72, 0.87, 0.98),
		"ground_bottom_color": Color(0.18, 0.22, 0.28),
		"ground_horizon_color": Color(0.54, 0.66, 0.76),
		"sun_angle_max": 24.0,
		"sun_color": Color(1.0, 0.97, 0.90),
		"sun_energy": 1.85,
		"sun_rotation_degrees": Vector3(-56.0, 28.0, 0.0),
		"fill_color": Color(0.55, 0.78, 1.0),
		"fill_energy": 0.45,
		"fill_rotation_degrees": Vector3(-28.0, -145.0, 0.0),
		"ambient_color": Color(0.68, 0.78, 0.90),
		"ambient_energy": 1.05,
		"fog_enabled": true,
		"fog_color": Color(0.68, 0.82, 0.94),
		"fog_density": 0.0016,
		"glow_enabled": true,
		"glow_intensity": 0.35,
		"glow_bloom": 0.12,
		"tonemap_mode": Environment.TONE_MAPPER_FILMIC,
	},
	"sunset": {
		"id": "sunset",
		"name": "Sunset",
		"short_label": "Sunset",
		"sky_top_color": Color(0.24, 0.15, 0.42),
		"sky_horizon_color": Color(0.96, 0.46, 0.24),
		"ground_bottom_color": Color(0.12, 0.07, 0.14),
		"ground_horizon_color": Color(0.68, 0.30, 0.22),
		"sun_angle_max": 28.0,
		"sun_color": Color(1.0, 0.72, 0.44),
		"sun_energy": 1.65,
		"sun_rotation_degrees": Vector3(-22.0, 42.0, 0.0),
		"fill_color": Color(0.58, 0.38, 0.88),
		"fill_energy": 0.55,
		"fill_rotation_degrees": Vector3(-24.0, -138.0, 0.0),
		"ambient_color": Color(0.62, 0.42, 0.54),
		"ambient_energy": 0.90,
		"fog_enabled": true,
		"fog_color": Color(0.56, 0.28, 0.34),
		"fog_density": 0.0028,
		"glow_enabled": true,
		"glow_intensity": 0.60,
		"glow_bloom": 0.22,
		"tonemap_mode": Environment.TONE_MAPPER_FILMIC,
	},
	"night_time": {
		"id": "night_time",
		"name": "Night Time",
		"short_label": "Night",
		"sky_top_color": Color(0.06, 0.04, 0.16),
		"sky_horizon_color": Color(0.22, 0.11, 0.36),
		"ground_bottom_color": Color(0.04, 0.03, 0.09),
		"ground_horizon_color": Color(0.16, 0.08, 0.26),
		"sun_angle_max": 18.0,
		"sun_color": Color(1.0, 0.96, 0.92),
		"sun_energy": 1.45,
		"sun_rotation_degrees": Vector3(-48.0, 32.0, 0.0),
		"fill_color": Color(0.35, 0.78, 1.0),
		"fill_energy": 0.55,
		"fill_rotation_degrees": Vector3(-25.0, -148.0, 0.0),
		"ambient_color": Color(0.45, 0.42, 0.62),
		"ambient_energy": 0.85,
		"fog_enabled": true,
		"fog_color": Color(0.14, 0.08, 0.26),
		"fog_density": 0.0038,
		"glow_enabled": true,
		"glow_intensity": 0.85,
		"glow_bloom": 0.30,
		"tonemap_mode": Environment.TONE_MAPPER_FILMIC,
	},
	"nightclub": {
		"id": "nightclub",
		"name": "Nightclub",
		"short_label": "Nightclub",
		"sky_top_color": Color(0.03, 0.02, 0.08),
		"sky_horizon_color": Color(0.32, 0.06, 0.42),
		"ground_bottom_color": Color(0.02, 0.01, 0.05),
		"ground_horizon_color": Color(0.22, 0.04, 0.30),
		"sun_angle_max": 14.0,
		"sun_color": Color(0.95, 0.55, 1.0),
		"sun_energy": 1.35,
		"sun_rotation_degrees": Vector3(-62.0, 18.0, 0.0),
		"fill_color": Color(0.10, 0.92, 1.0),
		"fill_energy": 0.85,
		"fill_rotation_degrees": Vector3(-30.0, -152.0, 0.0),
		"ambient_color": Color(0.36, 0.22, 0.52),
		"ambient_energy": 0.78,
		"fog_enabled": true,
		"fog_color": Color(0.18, 0.05, 0.28),
		"fog_density": 0.0048,
		"glow_enabled": true,
		"glow_intensity": 1.15,
		"glow_bloom": 0.42,
		"tonemap_mode": Environment.TONE_MAPPER_FILMIC,
	},
}

const STAGE_ORDER: PackedStringArray = [
	"night_market_lot",
	"neon_downtown_core",
	"sunburst_boulevard",
	"neo_market_arcade_strip",
	"harbor_container_docks",
	"pier_07_sunset_boardwalk",
	"harbor_line_subway_maglev",
	"club_pulse_underground",
	"industrial_power_grid",
	"chrome_highway_overpass",
	"residential_back_alleys",
	"temple_rooftops",
	"skyline_spire_district",
	"all_city_stadium_arena",
]

const STAGES := {
	"night_market_lot": {
		"id": "night_market_lot",
		"index": 1,
		"name": "Night-Market Lot",
		"district": "Night-Market Quarter",
		"zone_id": "zone_night_market",
		"default_atmosphere": "night_time",
		"supported_atmospheres": ["night_time", "sunset", "broad_daylight"],
		"audio_profile_id": "night_market_lot",
		"scene_path": "",
		"builder_script": "res://scripts/night_market_arena.gd",
		"spawn_point": Vector3(0.0, 0.2, 18.0),
		"spawn_yaw_deg": 0.0,
		"showcase_alpha": true,
		"signature_features": ["lanterns", "market_stalls", "chained_rails", "billboard_wall_rides"],
		"description": "Alpha Showcase Hub — glowing lanterns, street stalls, interconnected grind rails, and billboard wall-rides.",
	},
	"neon_downtown_core": {
		"id": "neon_downtown_core",
		"index": 2,
		"name": "Neon Downtown Core",
		"district": "Central Business Core",
		"zone_id": "zone_downtown_core",
		"default_atmosphere": "night_time",
		"supported_atmospheres": ["night_time", "sunset", "broad_daylight"],
		"audio_profile_id": "neon_downtown_core",
		"scene_path": "",
		"builder_script": "",
		"spawn_point": Vector3(0.0, 0.2, 24.0),
		"spawn_yaw_deg": 0.0,
		"showcase_alpha": false,
		"signature_features": ["vertical_jp_en_billboards", "skybridges", "twin_rail_plazas"],
		"description": "Towering vertical JP/EN billboards, elevated skybridges, and twin-rail downtown plazas.",
	},
	"sunburst_boulevard": {
		"id": "sunburst_boulevard",
		"index": 3,
		"name": "Sunburst Boulevard",
		"district": "Coastal Promenade",
		"zone_id": "zone_sunburst",
		"default_atmosphere": "broad_daylight",
		"supported_atmospheres": ["broad_daylight", "sunset", "night_time"],
		"audio_profile_id": "sunburst_boulevard",
		"scene_path": "",
		"builder_script": "",
		"spawn_point": Vector3(0.0, 0.2, 20.0),
		"spawn_yaw_deg": 0.0,
		"showcase_alpha": false,
		"signature_features": ["coastal_avenue", "palm_power_poles", "glass_wall_rides"],
		"description": "Bright coastal avenue with palm-lined power poles and sunlit glass wall-rides.",
	},
	"neo_market_arcade_strip": {
		"id": "neo_market_arcade_strip",
		"index": 4,
		"name": "Neo-Market Arcade Strip",
		"district": "Shopping Concourse",
		"zone_id": "zone_arcade_strip",
		"default_atmosphere": "sunset",
		"supported_atmospheres": ["sunset", "night_time", "broad_daylight"],
		"audio_profile_id": "neo_market_arcade_strip",
		"scene_path": "",
		"builder_script": "",
		"spawn_point": Vector3(0.0, 0.2, 16.0),
		"spawn_yaw_deg": 0.0,
		"showcase_alpha": false,
		"signature_features": ["golden_hour_concourse", "neon_sign_grind_loops", "rooftop_drops"],
		"description": "Golden-hour shopping concourse packed with neon-sign grind loops and rooftop drops.",
	},
	"harbor_container_docks": {
		"id": "harbor_container_docks",
		"index": 5,
		"name": "Harbor Container Docks",
		"district": "Port Freight Yard",
		"zone_id": "zone_harbor_docks",
		"default_atmosphere": "broad_daylight",
		"supported_atmospheres": ["broad_daylight", "sunset", "night_time"],
		"audio_profile_id": "harbor_container_docks",
		"scene_path": "",
		"builder_script": "",
		"spawn_point": Vector3(0.0, 0.2, 22.0),
		"spawn_yaw_deg": 0.0,
		"showcase_alpha": false,
		"signature_features": ["stacked_containers", "gantry_crane_rails", "pier_jumps"],
		"description": "Stacked 20/40 ft freight containers, towering gantry crane rails, and wide pier jumps.",
	},
	"pier_07_sunset_boardwalk": {
		"id": "pier_07_sunset_boardwalk",
		"index": 6,
		"name": "Pier 07 Sunset Boardwalk",
		"district": "South Waterfront",
		"zone_id": "zone_pier_07",
		"default_atmosphere": "sunset",
		"supported_atmospheres": ["sunset", "broad_daylight", "night_time"],
		"audio_profile_id": "pier_07_sunset_boardwalk",
		"scene_path": "",
		"builder_script": "",
		"spawn_point": Vector3(0.0, 0.2, 18.0),
		"spawn_yaw_deg": 0.0,
		"showcase_alpha": false,
		"signature_features": ["amber_boardwalk", "waterfront_billboards", "steel_cable_rails"],
		"description": "Amber-lit coastal boardwalk lined with waterfront billboards and long steel cable rails.",
	},
	"harbor_line_subway_maglev": {
		"id": "harbor_line_subway_maglev",
		"index": 7,
		"name": "Harbor Line Subway & Maglev",
		"district": "Underground Transit",
		"zone_id": "zone_harbor_subway",
		"default_atmosphere": "night_time",
		"supported_atmospheres": ["night_time", "nightclub"],
		"audio_profile_id": "harbor_line_subway_maglev",
		"scene_path": "",
		"builder_script": "",
		"spawn_point": Vector3(0.0, 0.2, 15.0),
		"spawn_yaw_deg": 0.0,
		"showcase_alpha": false,
		"signature_features": ["station_rails", "moving_train_transfers", "tiled_wall_rides"],
		"description": "Subterranean transit hub featuring station rails, moving-train transfer lines, and tiled wall-rides.",
	},
	"club_pulse_underground": {
		"id": "club_pulse_underground",
		"index": 8,
		"name": "Club Pulse Underground",
		"district": "Sub-Level Venue",
		"zone_id": "zone_club_pulse",
		"default_atmosphere": "nightclub",
		"supported_atmospheres": ["nightclub", "night_time"],
		"audio_profile_id": "club_pulse_underground",
		"scene_path": "",
		"builder_script": "",
		"spawn_point": Vector3(0.0, 0.2, 14.0),
		"spawn_yaw_deg": 0.0,
		"showcase_alpha": false,
		"signature_features": ["strobe_laser_dancefloor", "dj_booth_rails", "bass_reactive_walls"],
		"description": "Strobe-lit indoor dancefloor with elevated DJ-booth rails and bass-reactive neon walls.",
	},
	"industrial_power_grid": {
		"id": "industrial_power_grid",
		"index": 9,
		"name": "Industrial Power Grid",
		"district": "East Substation",
		"zone_id": "zone_power_grid",
		"default_atmosphere": "sunset",
		"supported_atmospheres": ["sunset", "night_time", "broad_daylight"],
		"audio_profile_id": "industrial_power_grid",
		"scene_path": "",
		"builder_script": "",
		"spawn_point": Vector3(0.0, 0.2, 20.0),
		"spawn_yaw_deg": 0.0,
		"showcase_alpha": false,
		"signature_features": ["substation_power_poles", "pipeline_grinds", "cooling_bowls"],
		"description": "High-voltage substation power poles, sweeping pipeline grinds, and half-pipe cooling bowls.",
	},
	"chrome_highway_overpass": {
		"id": "chrome_highway_overpass",
		"index": 10,
		"name": "Chrome Highway Overpass",
		"district": "Expressway Interchange",
		"zone_id": "zone_chrome_highway",
		"default_atmosphere": "night_time",
		"supported_atmospheres": ["night_time", "sunset", "broad_daylight"],
		"audio_profile_id": "chrome_highway_overpass",
		"scene_path": "",
		"builder_script": "",
		"spawn_point": Vector3(0.0, 0.2, 24.0),
		"spawn_yaw_deg": 0.0,
		"showcase_alpha": false,
		"signature_features": ["multi_tier_highway_rails", "gantry_billboards", "high_speed_boosts"],
		"description": "Multi-tier highway rails, overhead gantry billboards, and chained high-speed boost lanes.",
	},
	"residential_back_alleys": {
		"id": "residential_back_alleys",
		"index": 11,
		"name": "Residential Back-Alleys",
		"district": "Old Town Wards",
		"zone_id": "zone_back_alleys",
		"default_atmosphere": "broad_daylight",
		"supported_atmospheres": ["broad_daylight", "sunset", "night_time"],
		"audio_profile_id": "residential_back_alleys",
		"scene_path": "",
		"builder_script": "",
		"spawn_point": Vector3(0.0, 0.2, 16.0),
		"spawn_yaw_deg": 0.0,
		"showcase_alpha": false,
		"signature_features": ["vertical_wall_ride_corridors", "clothesline_chains", "utility_poles"],
		"description": "Tight sunlit residential corridors built for vertical wall-ride chaining and utility-pole spirals.",
	},
	"temple_rooftops": {
		"id": "temple_rooftops",
		"index": 12,
		"name": "Temple Rooftops",
		"district": "Shrine Heights",
		"zone_id": "zone_temple_rooftops",
		"default_atmosphere": "sunset",
		"supported_atmospheres": ["sunset", "broad_daylight", "night_time"],
		"audio_profile_id": "temple_rooftops",
		"scene_path": "",
		"builder_script": "",
		"spawn_point": Vector3(0.0, 0.2, 18.0),
		"spawn_yaw_deg": 0.0,
		"showcase_alpha": false,
		"signature_features": ["shrine_rooftops", "cable_bridges", "vert_ramps", "high_altitude_poles"],
		"description": "Sweeping shrine rooftops linked by cable bridges, vert ramps, and high-altitude power poles.",
	},
	"skyline_spire_district": {
		"id": "skyline_spire_district",
		"index": 13,
		"name": "Skyline Spire District",
		"district": "Upper Spires",
		"zone_id": "zone_skyline_spire",
		"default_atmosphere": "night_time",
		"supported_atmospheres": ["night_time", "sunset", "broad_daylight"],
		"audio_profile_id": "skyline_spire_district",
		"scene_path": "",
		"builder_script": "",
		"spawn_point": Vector3(0.0, 0.2, 22.0),
		"spawn_yaw_deg": 0.0,
		"showcase_alpha": false,
		"signature_features": ["skyscraper_billboard_transfers", "massive_rail_drops", "spire_boosts"],
		"description": "Skyscraper-to-skyscraper billboard transfers and massive multi-story rail drops.",
	},
	"all_city_stadium_arena": {
		"id": "all_city_stadium_arena",
		"index": 14,
		"name": "All-City Stadium Arena",
		"district": "Grand Dome",
		"zone_id": "zone_all_city_stadium",
		"default_atmosphere": "nightclub",
		"supported_atmospheres": ["nightclub", "night_time", "sunset"],
		"audio_profile_id": "all_city_stadium_arena",
		"scene_path": "",
		"builder_script": "",
		"spawn_point": Vector3(0.0, 0.2, 20.0),
		"spawn_yaw_deg": 0.0,
		"showcase_alpha": false,
		"signature_features": ["concert_mega_bowl", "multi_ring_rails", "finale_mural_walls"],
		"description": "Floodlit concert mega-bowl with multi-ring rails and giant finale mural walls.",
	},
}


static func resolve_atmosphere_id(raw_id: String) -> String:
	var key := raw_id.strip_edges().to_lower()
	if ATMOSPHERE_ALIASES.has(key):
		return str(ATMOSPHERE_ALIASES[key])
	return key


static func has_atmosphere(atmo_id: String) -> bool:
	return ATMOSPHERES.has(resolve_atmosphere_id(atmo_id))


static func get_atmosphere(atmo_id: String) -> Dictionary:
	var canonical := resolve_atmosphere_id(atmo_id)
	if not ATMOSPHERES.has(canonical):
		return {}
	return (ATMOSPHERES[canonical] as Dictionary).duplicate(true)


static func list_atmosphere_ids() -> PackedStringArray:
	var ids := PackedStringArray(["broad_daylight", "sunset", "night_time", "nightclub"])
	return ids


static func has_stage(stage_id: String) -> bool:
	return STAGES.has(stage_id.strip_edges().to_lower())


static func get_stage(stage_id: String) -> Dictionary:
	var key := stage_id.strip_edges().to_lower()
	if not STAGES.has(key):
		return {}
	return (STAGES[key] as Dictionary).duplicate(true)


static func list_stage_ids() -> PackedStringArray:
	return STAGE_ORDER.duplicate()


static func get_all_stages() -> Array[Dictionary]:
	var result: Array[Dictionary] = []
	for sid in STAGE_ORDER:
		result.append((STAGES[sid] as Dictionary).duplicate(true))
	return result


static func get_stages_by_atmosphere(atmo_id: String, include_supported: bool = false) -> Array[Dictionary]:
	var canonical := resolve_atmosphere_id(atmo_id)
	var result: Array[Dictionary] = []
	if not ATMOSPHERES.has(canonical):
		return result
	for sid in STAGE_ORDER:
		var stage: Dictionary = STAGES[sid]
		if str(stage["default_atmosphere"]) == canonical:
			result.append(stage.duplicate(true))
		elif include_supported and (stage["supported_atmospheres"] as Array).has(canonical):
			result.append(stage.duplicate(true))
	return result


static func apply_atmosphere_to_environment(
	env: Environment,
	sun: DirectionalLight3D,
	atmo_id: String,
	fill_light: DirectionalLight3D = null
) -> bool:
	var preset := get_atmosphere(atmo_id)
	if preset.is_empty():
		return false

	if env != null:
		env.background_mode = Environment.BG_SKY
		if env.sky == null:
			env.sky = Sky.new()
		var sky_mat: ProceduralSkyMaterial = env.sky.sky_material as ProceduralSkyMaterial
		if sky_mat == null:
			sky_mat = ProceduralSkyMaterial.new()
			env.sky.sky_material = sky_mat
		sky_mat.sky_top_color = preset["sky_top_color"]
		sky_mat.sky_horizon_color = preset["sky_horizon_color"]
		sky_mat.ground_bottom_color = preset["ground_bottom_color"]
		sky_mat.ground_horizon_color = preset["ground_horizon_color"]
		sky_mat.sun_angle_max = float(preset["sun_angle_max"])

		env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
		env.ambient_light_color = preset["ambient_color"]
		env.ambient_light_energy = float(preset["ambient_energy"])
		env.tonemap_mode = int(preset["tonemap_mode"])

		env.fog_enabled = bool(preset["fog_enabled"])
		env.fog_light_color = preset["fog_color"]
		env.fog_density = float(preset["fog_density"])

		env.glow_enabled = bool(preset["glow_enabled"])
		env.glow_intensity = float(preset["glow_intensity"])
		env.glow_bloom = float(preset["glow_bloom"])

	if sun != null:
		sun.light_color = preset["sun_color"]
		sun.light_energy = float(preset["sun_energy"])
		sun.rotation_degrees = preset["sun_rotation_degrees"]

	if fill_light != null:
		fill_light.light_color = preset["fill_color"]
		fill_light.light_energy = float(preset["fill_energy"])
		fill_light.rotation_degrees = preset["fill_rotation_degrees"]

	return true


static func apply_stage_audio(audio_manager: Node, stage_id: String, atmo_override: String = "") -> bool:
	if audio_manager == null:
		return false
	var stage := get_stage(stage_id)
	if stage.is_empty():
		return false
	var profile_id := str(stage["audio_profile_id"])
	var ok := false
	if audio_manager.has_method("set_stage"):
		audio_manager.call("set_stage", profile_id)
		ok = true
	if atmo_override != "":
		var canonical := resolve_atmosphere_id(atmo_override)
		if ATMOSPHERES.has(canonical) and audio_manager.has_method("set_atmosphere"):
			audio_manager.call("set_atmosphere", canonical)
			ok = true
	return ok


static func validate(
	audio_stage_ids: PackedStringArray = PackedStringArray(),
	audio_atmosphere_ids: PackedStringArray = PackedStringArray()
) -> Dictionary:
	var errors: Array[String] = []
	if ATMOSPHERES.size() != 4:
		errors.append("Expected 4 atmospheres, got %d" % ATMOSPHERES.size())
	if STAGES.size() != 14 or STAGE_ORDER.size() != 14:
		errors.append("Expected 14 stages, got STAGES=%d STAGE_ORDER=%d" % [STAGES.size(), STAGE_ORDER.size()])

	var required_stage_keys := [
		"id", "index", "name", "district", "zone_id", "default_atmosphere",
		"supported_atmospheres", "audio_profile_id", "spawn_point", "signature_features",
	]
	for sid in STAGE_ORDER:
		if not STAGES.has(sid):
			errors.append("STAGE_ORDER id missing in STAGES: %s" % sid)
			continue
		var st: Dictionary = STAGES[sid]
		for k in required_stage_keys:
			if not st.has(k):
				errors.append("Stage %s missing key: %s" % [sid, k])
		var def_atmo := str(st.get("default_atmosphere", ""))
		if not ATMOSPHERES.has(def_atmo):
			errors.append("Stage %s has unknown default_atmosphere: %s" % [sid, def_atmo])
		for sup in st.get("supported_atmospheres", []):
			if not ATMOSPHERES.has(str(sup)):
				errors.append("Stage %s has unknown supported_atmosphere: %s" % [sid, str(sup)])

	if audio_stage_ids.size() > 0:
		for aid in audio_stage_ids:
			if not STAGES.has(aid):
				errors.append("AudioManager stage missing from StageRegistry: %s" % aid)
		for sid in STAGE_ORDER:
			if not audio_stage_ids.has(sid):
				errors.append("StageRegistry stage missing from AudioManager: %s" % sid)

	if audio_atmosphere_ids.size() > 0:
		for aatmo in audio_atmosphere_ids:
			if not ATMOSPHERES.has(aatmo):
				errors.append("AudioManager atmosphere missing from StageRegistry: %s" % aatmo)
		for atmo in ATMOSPHERES.keys():
			if not audio_atmosphere_ids.has(str(atmo)):
				errors.append("StageRegistry atmosphere missing from AudioManager: %s" % str(atmo))

	return {
		"ok": errors.is_empty(),
		"stage_count": STAGES.size(),
		"atmosphere_count": ATMOSPHERES.size(),
		"errors": errors,
	}
