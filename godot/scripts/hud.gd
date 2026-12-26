extends CanvasLayer

## CyberSkate Godot 4 alpha HUD — JSRF / Bomb Rush Cyberfunk styling.
## Backwards compatible: bind_skater(), rider_changed / trick_performed / combo_banked
## hooks and every original widget variable are preserved.
## Adds: skewed ink panels, big speedometer, trick/combo popups + trick feed,
## segmented rider-colored boost meter, NOW PLAYING cassette ticker (defensive
## hook to Audio Director's audio_manager.gd), Chrom/Blaze/Talia/Volt rider dock,
## and runtime application of res://shaders/ cel, ink and VFX shaders.

var skater: CharacterBody3D

var rider_label: Label
var rider_sub: Label
var rider_btns: Array[Button] = []

var score_label: Label
var fps_label: Label
var speed_label: Label
var state_label: Label

var trick_banner: Label
var combo_label: Label
var trick_banner_timer := 0.0

var boost_bar: ProgressBar

# --- New alpha HUD widgets -------------------------------------------------
var speed_big: Label
var speed_unit: Label
var speed_gauge: SpeedGauge
var boost_segments: BoostSegments
var boost_state_label: Label
var combo_badge: Label
var trick_feed: Array[Label] = []
var now_playing_title: Label
var now_playing_sub: Label
var cassette_icon: CassetteIcon
var rider_slot_labels: Array[Label] = []
var rider_hint: Label
var panels: Array[Control] = []

const INK := Color("#0E0D18")
const PANEL_BG := Color(0.055, 0.045, 0.125, 0.88)
const CYAN := Color("#00E5FF")
const MAGENTA := Color("#FF3D9A")
const YELLOW := Color("#FFE23D")

# Rider signature palettes (primary, accent) — Chrom / Blaze / Talia / Volt.
const RIDER_PRIMARY := [Color("#9B4DFF"), Color("#FFC21A"), Color("#2E8BFF"), Color("#29B6FF")]
const RIDER_ACCENT := [Color("#00E5FF"), Color("#FF8A00"), Color("#DDEEFF"), Color("#B8FF00")]
const RIDER_NAMES := ["CHROM", "BLAZE", "TALIA", "VOLT"]

# Official rider palettes (primary, accent). Kira / Jinx / Luna from
# assets/vfx/neon-trails-manifest.json + VISION_AND_SPECS roster colors.
var rider_palettes := {
	"chrom": {"primary": Color("#9B4DFF"), "accent": Color("#00E5FF")},
	"blaze": {"primary": Color("#FFC21A"), "accent": Color("#FF8A00")},
	"talia": {"primary": Color("#2E8BFF"), "accent": Color("#DDEEFF")},
	"volt": {"primary": Color("#29B6FF"), "accent": Color("#B8FF00")},
	"kira": {"primary": Color("#FFC93C"), "accent": Color("#14B8B0")},
	"jinx": {"primary": Color("#76FF03"), "accent": Color("#8E2DE2")},
	"luna": {"primary": Color("#B79CFF"), "accent": Color("#DCD0FF")},
}
const CHARACTERS_DIR := "res://assets/models/characters"
const SPEED_LINES_BALANCE := 0.72  # ~28% dial-back so rails/ramps stay readable
const SWITCHER_COLUMNS := 5      # buttons per row before wrapping
const SWITCHER_COMPACT_AT := 6   # >= this many riders: compact number chips

# Roster shown by the switcher: [{id, name, selectable}] in key order 1..N.
var rider_roster: Array[Dictionary] = []
var rider_btn_grid: GridContainer
var controls_hint: Label
var _roster_signature := ""
var _roster_scan_timer := 0.0

# Graffiti toast
var graffiti_toast: PanelContainer
var graffiti_toast_title: Label
var graffiti_toast_spot: Label
var graffiti_toast_points: Label
var _graffiti_toast_timer := 0.0
var _graffiti_sources: Array[Node] = []
var _graffiti_scan_timer := 0.0

# Alpha soundtrack titles (Audio Director AD-6 playlist order).
const ALPHA_TITLES := {
	"alpha_01_all_i_need_is_one_night": "All I Need Is One Night",
	"alpha_02_untitled": "Untitled Track",
	"alpha_03_iceman": "Iceman",
	"alpha_04_spankin": "Spankin",
}
const AUDIO_SIGNALS := [
	"track_changed", "track_started", "now_playing_changed", "soundtrack_track_changed",
	"music_track_changed", "song_changed", "track_title_changed",
]
const AUDIO_GETTERS := [
	"get_current_track_title", "get_track_title", "get_now_playing", "get_current_track_name",
	"get_current_track",
	"get_current_track_info",
	"get_track_info",
]
const AUDIO_PROPS := ["current_track_title", "track_title", "now_playing", "current_track_name"]

var active_rider_idx := 0
var rider_primary: Color = RIDER_PRIMARY[0]
var rider_accent: Color = RIDER_ACCENT[0]

var _ui_time := 0.0
var _speed_display := 0.0
var _last_speed := 0.0
var _trick_pop := 0.0
var _rider_pop := 0.0
var _bank_flash := 0.0
var _feed_lines: Array[String] = []
var _last_combo_count := 0

var _audio_node: Node = null
var _audio_connected := false
var _audio_scan_timer := 0.0
var _track_title := ""
var _ticker_offset := 0.0
var _shaders_applied := false
var _trail_mats: Array[ShaderMaterial] = []
var _grind_mats: Array[ShaderMaterial] = []
var _wheel_mats: Array[ShaderMaterial] = []
var _cel_mats: Array[ShaderMaterial] = []
var _ink_mats: Array[ShaderMaterial] = []
var speed_lines: ColorRect
var speed_lines_mat: ShaderMaterial
var _speed_lines_level := 0.0

# ---------------------------------------------------------------------------
# Theme / palette dictionary (§7D wardrobe + custom UI colors, §7E creators).
# Everything visual in the HUD reads from here; override with set_hud_theme().
# ---------------------------------------------------------------------------
var hud_theme := {
	"ink": Color("#0E0D18"),
	"panel_bg": Color(0.055, 0.045, 0.125, 0.88),
	"cyan": Color("#00E5FF"),
	"magenta": Color("#FF3D9A"),
	"yellow": Color("#FFE23D"),
	"banked": Color("#7CFF4D"),
	"text": Color(0.95, 0.97, 1.0),
	"rider_primary": [Color("#9B4DFF"), Color("#FFC21A"), Color("#2E8BFF"), Color("#29B6FF")],
	"rider_accent": [Color("#00E5FF"), Color("#FF8A00"), Color("#DDEEFF"), Color("#B8FF00")],
}

# Layout hooks (1280x720 design space; canvas_items stretch handles scaling).
var hud_layout := {
	"margin": 18.0,
	"rider_card_skew": -1.5,
	"score_skew": 1.5,
	"speedo_skew": -3.0,
	"now_playing_pos": Vector2(18, 196),
}

# Time-of-day lighting kits (§7B). Mirrors res://shaders/fx_presets.json.
const LIGHTING_KITS := {
	"broad_daylight": {"shadow_tint": "#6E7FA8", "shadow_strength": 0.28, "ambient_tint": "#FFFFFF", "rim_color": "#FFF4D6", "rim_strength": 0.35, "outline_color": "#1A1830"},
	"sunset": {"shadow_tint": "#4A2A5E", "shadow_strength": 0.38, "ambient_tint": "#FFE2CC", "rim_color": "#FFB347", "rim_strength": 0.6, "outline_color": "#1C1024"},
	"night_time": {"shadow_tint": "#1B1538", "shadow_strength": 0.42, "ambient_tint": "#FFFFFF", "rim_color": "#00E5FF", "rim_strength": 0.55, "outline_color": "#0E0D18"},
	"nightclub": {"shadow_tint": "#2A0F45", "shadow_strength": 0.5, "ambient_tint": "#F0D8FF", "rim_color": "#FF3D9A", "rim_strength": 0.8, "outline_color": "#0A0714"},
}
var lighting_kit := "night_time"

# Modular FX palette presets (§7D custom skate trails / trick trails / speed lines).
var fx_preset := {
	"trail_style": 0,
	"trail_intensity": 1.0,
	"grind_style": 0,
	"wheel_style": 0,
	"speed_lines_style": 0,
	"speed_lines_enabled": true,
	"trail_primary": Color.WHITE,   # multipliers over rider colors
	"trail_accent": Color.WHITE,
}


func theme_color(key: String) -> Color:
	var v = hud_theme.get(key, Color.WHITE)
	return v if v is Color else Color.WHITE


## Deterministic fallback palette for any newly discovered rider id.
func fallback_rider_palette(id: String) -> Dictionary:
	var h := float(absi(id.hash()) % 360) / 360.0
	return {
		"primary": Color.from_hsv(h, 0.72, 1.0),
		"accent": Color.from_hsv(fmod(h + 0.42, 1.0), 0.55, 1.0),
	}


func rider_palette_for_id(id: String) -> Dictionary:
	var key := id.to_lower()
	if rider_palettes.has(key):
		return rider_palettes[key]
	var pal := fallback_rider_palette(key)
	rider_palettes[key] = pal
	return pal


func rider_id_at(index: int) -> String:
	if index >= 0 and index < rider_roster.size():
		return String(rider_roster[index].get("id", ""))
	if skater != null:
		var riders = skater.get("RIDERS")
		if riders is Array and index >= 0 and index < riders.size():
			return String((riders[index] as Dictionary).get("id", ""))
	return ""


func rider_palette_color(index: int, accent: bool = false) -> Color:
	var id := rider_id_at(index)
	if id != "":
		var pal := rider_palette_for_id(id)
		return pal["accent" if accent else "primary"]
	var arr: Array = hud_theme["rider_accent" if accent else "rider_primary"]
	if arr.is_empty():
		return Color.WHITE
	return arr[clampi(index, 0, arr.size() - 1)]


func playable_rider_count() -> int:
	if skater != null:
		var riders = skater.get("RIDERS")
		if riders is Array:
			return riders.size()
	return 4


## Build the switcher roster: game RIDERS first (key order), then any extra
## character GLBs discovered in characters/ (e.g. kira.glb) not yet registered.
func _refresh_rider_roster(force: bool = false) -> void:
	var roster: Array[Dictionary] = []
	var seen := {}
	if skater != null:
		var riders = skater.get("RIDERS")
		if riders is Array:
			for r in riders:
				var id := String((r as Dictionary).get("id", "")).to_lower()
				if id == "" or seen.has(id):
					continue
				seen[id] = true
				roster.append({"id": id, "name": String((r as Dictionary).get("name", id.to_upper())), "selectable": true})
	var extras: Array[String] = []
	var dir := DirAccess.open(CHARACTERS_DIR)
	if dir != null:
		dir.list_dir_begin()
		var fname := dir.get_next()
		while fname != "":
			if not dir.current_is_dir():
				var clean := fname.trim_suffix(".import").trim_suffix(".remap")
				if clean.ends_with(".glb"):
					var rid := clean.get_basename().to_lower()
					if not seen.has(rid) and not extras.has(rid):
						extras.append(rid)
			fname = dir.get_next()
		dir.list_dir_end()
	# Prefer main.gd discovery order if exposed.
	var main := get_parent()
	if main != null and main.has_method("get_discovered_character_glbs"):
		var disc = main.call("get_discovered_character_glbs")
		if disc is Array:
			for e in disc:
				var rid := String((e as Dictionary).get("id", "")).to_lower()
				if rid != "" and not seen.has(rid) and not extras.has(rid) and bool((e as Dictionary).get("exists", true)):
					extras.append(rid)
	extras.sort()
	for rid in extras:
		seen[rid] = true
		roster.append({"id": rid, "name": rid.to_upper(), "selectable": false})
	if roster.is_empty():
		for n in RIDER_NAMES:
			roster.append({"id": n.to_lower(), "name": n, "selectable": true})
	var sig := ""
	for e in roster:
		sig += String(e["id"]) + ("1" if e["selectable"] else "0") + ","
	rider_roster = roster
	if force or sig != _roster_signature:
		_roster_signature = sig
		_rebuild_rider_buttons()


func _make_rider_button(i: int) -> Button:
	var entry: Dictionary = rider_roster[i]
	var id := String(entry["id"])
	var pal := rider_palette_for_id(id)
	var compact := rider_roster.size() >= SWITCHER_COMPACT_AT
	var b := Button.new()
	var key := str(i + 1) if i < 9 else "·"
	b.text = key if compact else "%s %s" % [key, String(entry["name"])]
	b.tooltip_text = String(entry["name"])
	b.focus_mode = Control.FOCUS_NONE
	b.add_theme_font_size_override("font_size", 11 if not compact else 12)
	b.add_theme_color_override("font_color", (pal["primary"] as Color).lightened(0.25))
	b.add_theme_color_override("font_outline_color", theme_color("ink"))
	b.add_theme_constant_override("outline_size", 3)
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.08, 0.07, 0.16, 0.95)
	sb.border_color = pal["primary"]
	sb.set_border_width_all(2)
	sb.border_width_bottom = 4
	sb.content_margin_left = 6
	sb.content_margin_right = 6
	sb.content_margin_top = 3
	sb.content_margin_bottom = 3
	if compact:
		b.custom_minimum_size = Vector2(26, 0)
	if not bool(entry["selectable"]):
		# Discovered on disk but not yet in the game's RIDERS list.
		sb.border_color = (pal["primary"] as Color).darkened(0.25)
		b.modulate = Color(0.8, 0.82, 0.9)
	b.add_theme_stylebox_override("normal", sb)
	b.add_theme_stylebox_override("hover", sb)
	b.add_theme_stylebox_override("pressed", sb)
	var idx := i
	b.pressed.connect(func(): _request_rider(idx))
	return b


func _rebuild_rider_buttons() -> void:
	if rider_btn_grid == null:
		return
	for c in rider_btn_grid.get_children():
		rider_btn_grid.remove_child(c)
		c.queue_free()
	rider_btns.clear()
	rider_btn_grid.columns = mini(SWITCHER_COLUMNS, maxi(1, rider_roster.size()))
	for i in range(rider_roster.size()):
		var b := _make_rider_button(i)
		rider_btn_grid.add_child(b)
		rider_btns.append(b)
	_update_rider_hint()
	_highlight_rider_buttons(active_rider_idx)
	call_deferred("_place_now_playing")


func _update_rider_hint() -> void:
	var n := rider_roster.size()
	var keys := "1-%d" % n if n > 1 else "1"
	if rider_hint != null:
		rider_hint.text = "◀ %s SWITCH RIDER · LB/RB CYCLE ▶" % keys
	if controls_hint != null:
		controls_hint.text = "WASD Move · SPACE Jump · F Trick (Zero Bails) · SHIFT Boost · E Grind · G Spray · %s Swap Rider · Gamepad Ready" % keys


func _place_now_playing() -> void:
	# Keep NOW PLAYING tucked just under the rider card as the roster grows.
	if panels.size() > 0 and is_instance_valid(panels[0]):
		var card := panels[0]
		hud_layout["now_playing_pos"] = Vector2(18, card.position.y + card.size.y + 14.0)
		for c in get_children():
			if c is PanelContainer and c != card and (c as Control).position.x == 18 and c.get_child_count() > 0:
				var h := (c as PanelContainer).get_child(0)
				if h is HBoxContainer and cassette_icon != null and cassette_icon.get_parent() == h:
					(c as Control).position = hud_layout["now_playing_pos"]


func _highlight_rider_buttons(index: int) -> void:
	for i in range(rider_btns.size()):
		var selectable := i < rider_roster.size() and bool(rider_roster[i]["selectable"])
		var base := Color(1.0, 1.0, 1.0) if i == index else Color(0.6, 0.62, 0.74)
		if not selectable:
			base = base.darkened(0.2)
		rider_btns[i].modulate = base
		rider_btns[i].scale = Vector2.ONE
	if index >= 0 and index < rider_btns.size():
		rider_btns[index].pivot_offset = rider_btns[index].size * 0.5


## Switch request from a button or number key. Never wraps onto another rider
## when the slot is only a discovered (not yet registered) character.
func _request_rider(idx: int) -> void:
	if skater == null:
		return
	if idx < 0 or idx >= rider_roster.size():
		return
	if idx < playable_rider_count():
		skater.call("select_rider", idx, true)
	else:
		_show_rider_unavailable(idx)


func _show_rider_unavailable(idx: int) -> void:
	var nm := String(rider_roster[idx].get("name", "RIDER"))
	if rider_hint != null:
		rider_hint.text = "%s · MODEL READY, NOT IN ROSTER YET" % nm
		_rider_pop = 1.0


func _unhandled_key_input(event: InputEvent) -> void:
	pass


## Merge a partial palette (e.g. from a wardrobe / UI color picker) and restyle.
func set_hud_theme(overrides: Dictionary) -> void:
	for k in overrides.keys():
		hud_theme[k] = overrides[k]
	_restyle_panels()


func _restyle_panels() -> void:
	if panels.size() > 0 and panels[0] is PanelContainer:
		(panels[0] as PanelContainer).add_theme_stylebox_override("panel", _make_panel(theme_color("panel_bg"), rider_palette_color(active_rider_idx)))
	if boost_segments != null:
		boost_segments.primary = rider_palette_color(active_rider_idx)
		boost_segments.accent = rider_palette_color(active_rider_idx, true)
		boost_segments.queue_redraw()
	if speed_gauge != null:
		speed_gauge.accent = rider_palette_color(active_rider_idx, true)
		speed_gauge.queue_redraw()


## Apply a §7B lighting kit to every cel / ink material this HUD installed.
func set_lighting_kit(kit_name: String) -> void:
	if not LIGHTING_KITS.has(kit_name):
		return
	lighting_kit = kit_name
	var kit: Dictionary = LIGHTING_KITS[kit_name]
	for m in _cel_mats:
		m.set_shader_parameter("shadow_tint", Color(kit["shadow_tint"]))
		m.set_shader_parameter("shadow_strength", float(kit["shadow_strength"]))
		m.set_shader_parameter("ambient_tint", Color(kit["ambient_tint"]))
		m.set_shader_parameter("rim_color", Color(kit["rim_color"]))
		m.set_shader_parameter("rim_strength", float(kit["rim_strength"]))
	for m in _ink_mats:
		m.set_shader_parameter("outline_color", Color(kit["outline_color"]))


## §7D wardrobe color picker hook: tint rider surfaces (optionally via palette mask).
func set_wardrobe_tint(primary: Color = Color.WHITE, secondary: Color = Color.WHITE, accent: Color = Color.WHITE, mask: Texture2D = null) -> void:
	for m in _cel_mats:
		m.set_shader_parameter("primary_tint", primary)
		m.set_shader_parameter("secondary_tint", secondary)
		m.set_shader_parameter("accent_tint", accent)
		m.set_shader_parameter("use_palette_mask", mask != null)
		if mask != null:
			m.set_shader_parameter("palette_mask", mask)


## §7D custom FX hook: merge trail / spark / speed-line preset values.
func set_fx_preset(preset: Dictionary) -> void:
	for k in preset.keys():
		fx_preset[k] = preset[k]
	for m in _trail_mats:
		m.set_shader_parameter("fx_style", int(fx_preset["trail_style"]))
		m.set_shader_parameter("fx_intensity", float(fx_preset["trail_intensity"]))
		m.set_shader_parameter("fx_primary", fx_preset["trail_primary"])
		m.set_shader_parameter("fx_secondary", fx_preset["trail_accent"])
	for m in _grind_mats:
		m.set_shader_parameter("fx_style", int(fx_preset["grind_style"]))
	for m in _wheel_mats:
		m.set_shader_parameter("fx_style", int(fx_preset["wheel_style"]))
	if speed_lines_mat != null:
		speed_lines_mat.set_shader_parameter("fx_style", int(fx_preset["speed_lines_style"]))
	if speed_lines != null:
		speed_lines.visible = bool(fx_preset["speed_lines_enabled"])


# ---------------------------------------------------------------------------
# Custom-drawn comic widgets
# ---------------------------------------------------------------------------
class SpeedGauge extends Control:
	var ratio := 0.0
	var accent := Color("#00E5FF")
	var hot := false
	var pulse := 0.0

	func _draw() -> void:
		var w := size.x
		var h := size.y
		var skew := 10.0
		var back := PackedVector2Array([Vector2(skew, 0), Vector2(w, 0), Vector2(w - skew, h), Vector2(0, h)])
		draw_colored_polygon(back, Color(0.03, 0.025, 0.07, 0.9))
		var segs := 16
		var gap := 3.0
		var seg_w := (w - skew - gap * float(segs - 1)) / float(segs)
		var lit := int(round(ratio * float(segs)))
		for i in range(segs):
			var x := skew * (1.0 - float(i) / float(segs)) + float(i) * (seg_w + gap)
			var pts := PackedVector2Array([
				Vector2(x + skew * 0.6, 3), Vector2(x + skew * 0.6 + seg_w, 3),
				Vector2(x + seg_w, h - 3), Vector2(x, h - 3)])
			var c := Color(0.30, 0.28, 0.46, 0.95)
			if i < lit:
				var t := float(i) / float(segs - 1)
				c = accent.lerp(Color("#FF3D9A"), smoothstep(0.55, 1.0, t))
				if hot:
					c = c.lerp(Color.WHITE, 0.25 + 0.25 * sin(pulse * 14.0))
			draw_colored_polygon(pts, c)
		var outline := back
		outline.append(back[0])
		draw_polyline(outline, Color("#0E0D18"), 3.0)


class BoostSegments extends Control:
	var value := 100.0
	var accent := Color("#00E5FF")
	var primary := Color("#9B4DFF")
	var boosting := false
	var pulse := 0.0

	func _draw() -> void:
		var w := size.x
		var h := size.y
		var skew := 12.0
		var back := PackedVector2Array([Vector2(skew, 0), Vector2(w, 0), Vector2(w - skew, h), Vector2(0, h)])
		draw_colored_polygon(back, Color(0.03, 0.025, 0.07, 0.92))
		var segs := 10
		var gap := 4.0
		var seg_w := (w - skew - 8.0 - gap * float(segs - 1)) / float(segs)
		var lit := value / 100.0 * float(segs)
		var full := value >= 99.0
		for i in range(segs):
			var x := 4.0 + skew * (1.0 - float(i) / float(segs)) + float(i) * (seg_w + gap)
			var pts := PackedVector2Array([
				Vector2(x + skew * 0.55, 4), Vector2(x + skew * 0.55 + seg_w, 4),
				Vector2(x + seg_w, h - 4), Vector2(x, h - 4)])
			var c := Color(0.15, 0.14, 0.25, 0.9)
			if float(i) < lit:
				c = primary.lerp(accent, float(i) / float(segs - 1))
				if float(i) + 1.0 > lit:
					c.a = clampf(lit - float(i), 0.25, 1.0)
				if boosting:
					c = c.lerp(Color.WHITE, 0.2 + 0.3 * absf(sin(pulse * 12.0 + float(i) * 0.5)))
				elif full:
					c = c.lerp(Color.WHITE, 0.15 + 0.2 * sin(pulse * 6.0))
			draw_colored_polygon(pts, c)
		var outline := back
		outline.append(back[0])
		var oc := Color("#0E0D18")
		draw_polyline(outline, oc, 3.0)
		if full or boosting:
			var glow := accent
			glow.a = 0.45 + 0.4 * absf(sin(pulse * (10.0 if boosting else 5.0)))
			draw_polyline(outline, glow, 2.0)


class CassetteIcon extends Control:
	var accent := Color("#00E5FF")
	var spin := 0.0
	var playing := false

	func _draw() -> void:
		var w := size.x
		var h := size.y
		draw_rect(Rect2(Vector2(1, 1), Vector2(w - 2, h - 2)), Color("#0E0D18"))
		draw_rect(Rect2(Vector2(3, 3), Vector2(w - 6, h - 6)), Color(0.16, 0.13, 0.28))
		draw_rect(Rect2(Vector2(6, 5), Vector2(w - 12, h * 0.34)), accent.darkened(0.25))
		draw_rect(Rect2(Vector2(9, h * 0.52), Vector2(w - 18, h * 0.34)), Color(0.86, 0.89, 0.96))
		for k in range(2):
			var c := Vector2(w * (0.34 + 0.32 * float(k)), h * 0.69)
			draw_circle(c, h * 0.12, Color("#0E0D18"))
			var an := spin * (1.0 if playing else 0.0) + float(k) * 0.8
			draw_line(c, c + Vector2(cos(an), sin(an)) * h * 0.11, accent, 1.5)
		draw_rect(Rect2(Vector2(1, 1), Vector2(w - 2, h - 2)), accent, false, 2.0)


# ---------------------------------------------------------------------------
# Lifecycle
# ---------------------------------------------------------------------------
func _ready() -> void:
	_build_ui()
	get_tree().node_added.connect(_on_node_added)
	_scan_for_audio()


func bind_skater(s: CharacterBody3D) -> void:
	skater = s
	skater.connect("rider_changed", Callable(self, "_on_rider_changed"))
	skater.connect("trick_performed", Callable(self, "_on_trick_performed"))
	skater.connect("combo_banked", Callable(self, "_on_combo_banked"))
	_on_rider_changed(skater.get("active_rider_idx"), skater.RIDERS[skater.get("active_rider_idx")])
	_apply_visual_shaders()


func _make_panel(bg: Color, border: Color) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(3)
	sb.border_width_bottom = 5
	sb.border_width_right = 5
	sb.set_corner_radius_all(2)
	sb.content_margin_left = 14
	sb.content_margin_right = 14
	sb.content_margin_top = 8
	sb.content_margin_bottom = 8
	sb.shadow_color = Color(theme_color("ink").r, theme_color("ink").g, theme_color("ink").b, 0.85)
	sb.shadow_size = 4
	sb.shadow_offset = Vector2(4, 4)
	return sb


func _style_label(l: Label, size_px: int, col: Color, outline: int = 0) -> void:
	l.add_theme_font_size_override("font_size", size_px)
	l.add_theme_color_override("font_color", col)
	if outline > 0:
		l.add_theme_color_override("font_outline_color", theme_color("ink"))
		l.add_theme_constant_override("outline_size", outline)


func _skew(c: Control, deg: float) -> void:
	c.rotation_degrees = deg


func _build_ui() -> void:
	_build_speed_lines()
	# TOP-LEFT: CyberSkate Title + Rider Card + 1-4 Switcher
	var tl := PanelContainer.new()
	tl.position = Vector2(18, 16)
	tl.pivot_offset = Vector2(0, 0)
	tl.rotation_degrees = float(hud_layout["rider_card_skew"])
	tl.add_theme_stylebox_override("panel", _make_panel(theme_color("panel_bg"), hud_theme["rider_primary"][0]))
	add_child(tl)
	panels.append(tl)

	var tl_v := VBoxContainer.new()
	tl.add_child(tl_v)

	var title := Label.new()
	title.text = "CYBERSKATE // GODOT 4 ALPHA"
	_style_label(title, 12, theme_color("cyan"), 3)
	tl_v.add_child(title)

	rider_label = Label.new()
	rider_label.text = "CHROM"
	_style_label(rider_label, 30, Color.WHITE, 6)
	tl_v.add_child(rider_label)

	rider_sub = Label.new()
	rider_sub.text = "Inline Skates · Full 3D Rig"
	_style_label(rider_sub, 12, Color(0.8, 0.84, 0.95), 3)
	tl_v.add_child(rider_sub)

	rider_btn_grid = GridContainer.new()
	rider_btn_grid.columns = 4
	rider_btn_grid.add_theme_constant_override("h_separation", 6)
	rider_btn_grid.add_theme_constant_override("v_separation", 5)
	tl_v.add_child(rider_btn_grid)

	rider_hint = Label.new()
	rider_hint.text = "◀ 1-4 SWITCH RIDER ▶"
	_style_label(rider_hint, 10, Color(0.75, 0.8, 0.95), 2)
	tl_v.add_child(rider_hint)

	# TOP-RIGHT: Score + Live FPS + Speed + State
	var tr := PanelContainer.new()
	tr.anchor_left = 1.0
	tr.anchor_right = 1.0
	tr.offset_left = -270
	tr.offset_right = -18
	tr.offset_top = 16
	tr.rotation_degrees = float(hud_layout["score_skew"])
	tr.add_theme_stylebox_override("panel", _make_panel(theme_color("panel_bg"), theme_color("cyan")))
	add_child(tr)

	var tr_v := VBoxContainer.new()
	tr.add_child(tr_v)

	score_label = Label.new()
	score_label.text = "SCORE 0"
	score_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_style_label(score_label, 26, theme_color("yellow"), 6)
	tr_v.add_child(score_label)

	var stats_row := HBoxContainer.new()
	stats_row.alignment = BoxContainer.ALIGNMENT_END
	stats_row.add_theme_constant_override("separation", 12)
	tr_v.add_child(stats_row)

	speed_label = Label.new()
	speed_label.text = "0 KM/H"
	_style_label(speed_label, 14, Color(0.95, 0.97, 1.0), 3)
	stats_row.add_child(speed_label)

	fps_label = Label.new()
	fps_label.text = "60 FPS"
	_style_label(fps_label, 14, Color(0.25, 1.0, 0.55), 3)
	stats_row.add_child(fps_label)

	state_label = Label.new()
	state_label.text = "SKATING · ZERO BAILS"
	state_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_style_label(state_label, 12, theme_color("cyan"), 3)
	tr_v.add_child(state_label)

	# TOP-CENTER: Trick Callout + Combo Banner
	var tc := VBoxContainer.new()
	tc.anchor_left = 0.5
	tc.anchor_right = 0.5
	tc.offset_left = -260
	tc.offset_right = 260
	tc.offset_top = 22
	tc.rotation_degrees = -2.0
	tc.pivot_offset = Vector2(260, 30)
	add_child(tc)

	trick_banner = Label.new()
	trick_banner.text = ""
	trick_banner.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	trick_banner.pivot_offset = Vector2(260, 22)
	_style_label(trick_banner, 36, theme_color("yellow"), 10)
	trick_banner.add_theme_color_override("font_shadow_color", theme_color("magenta"))
	trick_banner.add_theme_constant_override("shadow_offset_x", 4)
	trick_banner.add_theme_constant_override("shadow_offset_y", 4)
	tc.add_child(trick_banner)

	combo_label = Label.new()
	combo_label.text = ""
	combo_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	combo_label.pivot_offset = Vector2(260, 12)
	_style_label(combo_label, 18, theme_color("cyan"), 6)
	tc.add_child(combo_label)

	combo_badge = Label.new()
	combo_badge.text = ""
	combo_badge.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	combo_badge.pivot_offset = Vector2(260, 14)
	_style_label(combo_badge, 22, theme_color("magenta"), 7)
	tc.add_child(combo_badge)

	# RIGHT-MIDDLE: trick feed (recent tricks in the current combo)
	var feed := VBoxContainer.new()
	feed.anchor_left = 1.0
	feed.anchor_right = 1.0
	feed.offset_left = -270
	feed.offset_right = -18
	feed.offset_top = 150
	feed.rotation_degrees = 1.0
	feed.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(feed)
	for i in range(4):
		var fl := Label.new()
		fl.text = ""
		fl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		_style_label(fl, 14 - i, Color(1.0, 1.0, 1.0, 0.95 - 0.18 * float(i)), 4)
		feed.add_child(fl)
		trick_feed.append(fl)

	# BOTTOM-LEFT: Boost Meter (segmented, skewed, rider colored)
	var bl := PanelContainer.new()
	bl.anchor_top = 1.0
	bl.anchor_bottom = 1.0
	bl.offset_left = 18
	bl.offset_right = 290
	bl.offset_top = -92
	bl.offset_bottom = -18
	bl.rotation_degrees = -1.5
	bl.add_theme_stylebox_override("panel", _make_panel(theme_color("panel_bg"), theme_color("cyan")))
	add_child(bl)

	var bl_v := VBoxContainer.new()
	bl_v.add_theme_constant_override("separation", 4)
	bl.add_child(bl_v)
	var bl_row := HBoxContainer.new()
	bl_v.add_child(bl_row)
	var bl_lbl := Label.new()
	bl_lbl.text = "BOOST PACK [SHIFT / RT]"
	bl_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_style_label(bl_lbl, 11, Color(0.85, 0.92, 1.0), 3)
	bl_row.add_child(bl_lbl)
	boost_state_label = Label.new()
	boost_state_label.text = "READY"
	_style_label(boost_state_label, 11, theme_color("yellow"), 3)
	bl_row.add_child(boost_state_label)

	# Kept for backwards compatibility; the segmented comic meter is drawn on top.
	boost_bar = ProgressBar.new()
	boost_bar.min_value = 0.0
	boost_bar.max_value = 100.0
	boost_bar.value = 100.0
	boost_bar.show_percentage = false
	boost_bar.custom_minimum_size = Vector2(236, 22)
	boost_bar.modulate = Color(1, 1, 1, 0)
	bl_v.add_child(boost_bar)

	boost_segments = BoostSegments.new()
	boost_segments.mouse_filter = Control.MOUSE_FILTER_IGNORE
	boost_segments.anchor_top = 1.0
	boost_segments.anchor_bottom = 1.0
	boost_segments.offset_left = 32
	boost_segments.offset_right = 276
	boost_segments.offset_top = -50
	boost_segments.offset_bottom = -28
	boost_segments.rotation_degrees = -1.5
	add_child(boost_segments)

	# BOTTOM-RIGHT: Speedometer
	var br := Control.new()
	br.anchor_left = 1.0
	br.anchor_right = 1.0
	br.anchor_top = 1.0
	br.anchor_bottom = 1.0
	br.offset_left = -300
	br.offset_right = -18
	br.offset_top = -150
	br.offset_bottom = -62
	br.rotation_degrees = float(hud_layout["speedo_skew"])
	br.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(br)

	speed_big = Label.new()
	speed_big.text = "0"
	speed_big.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	speed_big.position = Vector2(0, -6)
	speed_big.size = Vector2(200, 64)
	speed_big.pivot_offset = Vector2(200, 60)
	_style_label(speed_big, 58, Color.WHITE, 12)
	speed_big.add_theme_color_override("font_shadow_color", Color(theme_color("magenta").r, theme_color("magenta").g, theme_color("magenta").b, 0.9))
	speed_big.add_theme_constant_override("shadow_offset_x", 5)
	speed_big.add_theme_constant_override("shadow_offset_y", 5)
	br.add_child(speed_big)

	speed_unit = Label.new()
	speed_unit.text = "KM/H"
	speed_unit.position = Vector2(208, 30)
	speed_unit.size = Vector2(70, 26)
	_style_label(speed_unit, 18, theme_color("cyan"), 5)
	br.add_child(speed_unit)

	speed_gauge = SpeedGauge.new()
	speed_gauge.position = Vector2(10, 64)
	speed_gauge.size = Vector2(262, 18)
	speed_gauge.mouse_filter = Control.MOUSE_FILTER_IGNORE
	br.add_child(speed_gauge)

	# TOP-LEFT (under rider card): NOW PLAYING cassette ticker
	var np := PanelContainer.new()
	np.position = hud_layout["now_playing_pos"]
	np.rotation_degrees = -1.0
	np.mouse_filter = Control.MOUSE_FILTER_IGNORE
	np.add_theme_stylebox_override("panel", _make_panel(theme_color("panel_bg"), theme_color("magenta")))
	add_child(np)

	var np_h := HBoxContainer.new()
	np_h.add_theme_constant_override("separation", 8)
	np.add_child(np_h)
	cassette_icon = CassetteIcon.new()
	cassette_icon.custom_minimum_size = Vector2(40, 28)
	np_h.add_child(cassette_icon)
	var np_v := VBoxContainer.new()
	np_v.add_theme_constant_override("separation", 0)
	np_v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	np_h.add_child(np_v)
	now_playing_sub = Label.new()
	now_playing_sub.text = "♪ NOW PLAYING · ALPHA DECK"
	_style_label(now_playing_sub, 10, theme_color("magenta"), 3)
	np_v.add_child(now_playing_sub)
	now_playing_title = Label.new()
	now_playing_title.text = "ALPHA SOUNDTRACK"
	now_playing_title.clip_text = true
	now_playing_title.custom_minimum_size = Vector2(210, 0)
	_style_label(now_playing_title, 15, Color.WHITE, 4)
	np_v.add_child(now_playing_title)
	var radio_hint := Label.new()
	radio_hint.text = "[N / ]] NEXT · [ PREV · M MUTE"
	_style_label(radio_hint, 9, Color(0.75, 0.8, 0.95), 2)
	np_v.add_child(radio_hint)

	# BOTTOM-CENTER: Controls Hint
	var bc := PanelContainer.new()
	bc.anchor_left = 0.5
	bc.anchor_right = 0.5
	bc.anchor_top = 1.0
	bc.anchor_bottom = 1.0
	bc.offset_left = -350
	bc.offset_right = 350
	bc.offset_top = -50
	bc.offset_bottom = -16
	bc.add_theme_stylebox_override("panel", _make_panel(Color(0.06, 0.05, 0.14, 0.76), Color(0.61, 0.30, 1.0, 0.85)))
	add_child(bc)

	var hint := Label.new()
	controls_hint = hint
	hint.text = "WASD Move · SPACE Jump · F Trick (Zero Bails) · SHIFT Boost · E Grind · G Spray · 1-4 Swap Rider · Gamepad Ready"
	hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_style_label(hint, 12, Color(0.88, 0.92, 1.0), 3)
	bc.add_child(hint)


func _build_speed_lines() -> void:
	var sh := _load_shader("res://shaders/speed_lines.gdshader")
	if sh == null:
		return
	speed_lines = ColorRect.new()
	speed_lines.name = "SpeedLines"
	speed_lines.set_anchors_preset(Control.PRESET_FULL_RECT)
	speed_lines.mouse_filter = Control.MOUSE_FILTER_IGNORE
	speed_lines.color = Color(1, 1, 1, 1)
	speed_lines_mat = ShaderMaterial.new()
	speed_lines_mat.shader = sh
	speed_lines_mat.set_shader_parameter("intensity", 0.0)
	speed_lines.material = speed_lines_mat
	add_child(speed_lines)


func _update_speed_lines(delta: float, spd: float, boosting: bool) -> void:
	if speed_lines_mat == null:
		return
	var kmh := spd * 3.6
	var target := smoothstep(50.0, 85.0, kmh) * 0.55
	if boosting:
		target = maxf(target, 0.6)
	target = minf(target, 0.75) * SPEED_LINES_BALANCE
	_speed_lines_level = lerpf(_speed_lines_level, target, clampf(delta * 6.0, 0.0, 1.0))
	speed_lines_mat.set_shader_parameter("intensity", _speed_lines_level)
	var accent := rider_palette_color(active_rider_idx, true)
	speed_lines_mat.set_shader_parameter("line_accent", accent)


# ---------------------------------------------------------------------------
# Skater signal hooks (original signatures preserved)
# ---------------------------------------------------------------------------
func _on_rider_changed(index: int, r: Dictionary) -> void:
	active_rider_idx = maxi(index, 0)
	if rider_roster.is_empty():
		_refresh_rider_roster(true)
	rider_primary = r.get("color", hud_theme["rider_primary"][active_rider_idx])
	rider_accent = r.get("spark", hud_theme["rider_accent"][active_rider_idx])
	# Use the art-directed accent palette for HUD chrome (Volt lime, Blaze orange...).
	var hud_accent: Color = rider_palette_color(active_rider_idx, true)
	rider_label.text = r["name"]
	rider_label.add_theme_color_override("font_color", rider_primary.lightened(0.2))
	rider_sub.text = r["tagline"] + " · Full 12K Model"
	_highlight_rider_buttons(index)
	if panels.size() > 0 and panels[0] is PanelContainer:
		(panels[0] as PanelContainer).add_theme_stylebox_override("panel", _make_panel(theme_color("panel_bg"), rider_primary))
	if boost_segments != null:
		boost_segments.primary = rider_primary
		boost_segments.accent = hud_accent
	if speed_gauge != null:
		speed_gauge.accent = hud_accent
	if cassette_icon != null:
		cassette_icon.accent = hud_accent
	combo_label.add_theme_color_override("font_color", hud_accent)
	_rider_pop = 1.0
	_tint_vfx_shaders()


func _on_trick_performed(t_name: String, _pts: int, c_count: int, c_score: int) -> void:
	trick_banner.text = "%s!" % t_name
	trick_banner.add_theme_color_override("font_color", theme_color("yellow"))
	combo_label.text = "%d× COMBO · +%d" % [c_count, c_score]
	combo_badge.text = "×%d" % c_count if c_count > 1 else ""
	trick_banner_timer = 1.5
	_trick_pop = 1.0
	_last_combo_count = c_count
	_feed_lines.push_front("%s  +%d" % [t_name, _pts])
	while _feed_lines.size() > trick_feed.size():
		_feed_lines.pop_back()
	_refresh_feed()


func _on_combo_banked(banked: int, total: int) -> void:
	score_label.text = "SCORE %d" % total
	trick_banner.text = "LANDED +%d!" % banked
	trick_banner.add_theme_color_override("font_color", theme_color("banked"))
	combo_label.text = "CLEAN BANK · ZERO BAILS" if banked > 0 else ""
	combo_badge.text = ""
	trick_banner_timer = 1.2
	_trick_pop = 1.0
	_bank_flash = 1.0
	_feed_lines.clear()
	_refresh_feed()


func _refresh_feed() -> void:
	for i in range(trick_feed.size()):
		trick_feed[i].text = _feed_lines[i] if i < _feed_lines.size() else ""


func _process(delta: float) -> void:
	_ui_time += delta
	_update_audio_hook(delta)
	if cassette_icon != null:
		cassette_icon.spin += delta * 5.0
		cassette_icon.queue_redraw()
	if skater == null:
		return
	var fps := Engine.get_frames_per_second()
	fps_label.text = "%d FPS" % fps
	var spd := float(skater.get("horiz_speed"))
	var spd_kmh := int(roundf(spd * 3.6))
	speed_label.text = "%d KM/H" % spd_kmh
	var st: String = skater.get("state")
	var boosting := bool(skater.get("is_boosting"))
	var boost_txt := " · BOOST DASH" if boosting else ""
	state_label.text = st + boost_txt
	score_label.text = "SCORE %d" % int(skater.get("total_score"))
	var energy := float(skater.get("boost_energy"))
	boost_bar.value = energy

	# Speedometer: smoothed readout, color shifts with speed, pulses on boost.
	_speed_display = lerpf(_speed_display, float(spd_kmh), clampf(delta * 12.0, 0.0, 1.0))
	speed_big.text = "%d" % int(roundf(_speed_display))
	var ratio := clampf(spd * 3.6 / 90.0, 0.0, 1.0)
	speed_gauge.ratio = ratio
	speed_gauge.hot = boosting or ratio > 0.8
	speed_gauge.pulse = _ui_time
	speed_gauge.queue_redraw()
	var scol := Color.WHITE
	if ratio > 0.62:
		scol = Color.WHITE.lerp(theme_color("yellow"), smoothstep(0.62, 0.85, ratio))
	if boosting:
		scol = rider_accent.lerp(Color.WHITE, 0.35 + 0.35 * sin(_ui_time * 16.0))
	speed_big.add_theme_color_override("font_color", scol)
	if absf(spd - _last_speed) > 6.0:
		speed_big.scale = Vector2(1.12, 1.12)
	_last_speed = spd
	speed_big.scale = speed_big.scale.lerp(Vector2.ONE, clampf(delta * 10.0, 0.0, 1.0))

	# Boost meter
	boost_segments.value = energy
	boost_segments.boosting = boosting
	boost_segments.pulse = _ui_time
	boost_segments.queue_redraw()
	if boosting:
		boost_state_label.text = "DASH!"
		boost_state_label.add_theme_color_override("font_color", rider_accent)
	elif energy >= 99.0:
		boost_state_label.text = "FULL"
		boost_state_label.add_theme_color_override("font_color", theme_color("yellow"))
	elif energy < 15.0:
		boost_state_label.text = "LOW"
		boost_state_label.add_theme_color_override("font_color", theme_color("magenta"))
	else:
		boost_state_label.text = "CHARGING"
		boost_state_label.add_theme_color_override("font_color", Color(0.8, 0.86, 1.0))

	# Trick / combo pop animation (overshoot then settle, comic tilt)
	if _trick_pop > 0.0:
		_trick_pop = maxf(0.0, _trick_pop - delta * 3.2)
		var k := sin(_trick_pop * PI) * 0.35 + _trick_pop * 0.25
		trick_banner.scale = Vector2.ONE * (1.0 + k)
		combo_badge.scale = Vector2.ONE * (1.0 + k * 1.3)
		trick_banner.rotation_degrees = -6.0 * sin(_trick_pop * PI)
	else:
		trick_banner.scale = Vector2.ONE
		trick_banner.rotation_degrees = 0.0
		combo_badge.scale = Vector2.ONE
	if _rider_pop > 0.0:
		_rider_pop = maxf(0.0, _rider_pop - delta * 3.0)
		rider_label.pivot_offset = Vector2(0, rider_label.size.y * 0.5)
		rider_label.scale = Vector2.ONE * (1.0 + 0.22 * sin(_rider_pop * PI))
		if active_rider_idx < rider_btns.size():
			rider_btns[active_rider_idx].scale = Vector2.ONE * (1.0 + 0.18 * sin(_rider_pop * PI))
	if _bank_flash > 0.0:
		_bank_flash = maxf(0.0, _bank_flash - delta * 2.5)
		score_label.scale = Vector2.ONE * (1.0 + 0.15 * sin(_bank_flash * PI))
		score_label.pivot_offset = Vector2(score_label.size.x, score_label.size.y * 0.5)
	else:
		score_label.scale = Vector2.ONE

	# Combo badge throb while a combo is live
	var cc := int(skater.get("combo_count"))
	if cc > 1 and combo_badge.text != "":
		combo_badge.modulate = Color.WHITE.lerp(theme_color("yellow"), 0.5 + 0.5 * sin(_ui_time * 8.0))
	else:
		combo_badge.modulate = Color.WHITE

	if trick_banner_timer > 0.0:
		trick_banner_timer = maxf(0.0, trick_banner_timer - delta)
		if trick_banner_timer <= 0.0:
			trick_banner.text = ""
			combo_badge.text = ""
			if cc == 0:
				combo_label.text = ""
				_feed_lines.clear()
				_refresh_feed()

	_update_vfx_uniforms(boosting, spd)
	_update_speed_lines(delta, spd, boosting)


# ---------------------------------------------------------------------------
# Audio Director hook (defensive: works before and after audio_manager.gd lands)
# ---------------------------------------------------------------------------
func _on_node_added(n: Node) -> void:
	if _audio_connected:
		return
	if _looks_like_audio(n):
		_attach_audio(n)


func _looks_like_audio(n: Node) -> bool:
	if n == null:
		return false
	var nm := String(n.name).to_lower()
	if nm.contains("audio") or nm.contains("music") or nm.contains("soundtrack") or nm.contains("radio"):
		return true
	for s in AUDIO_SIGNALS:
		if n.has_signal(s):
			return true
	return false


func _scan_for_audio() -> void:
	var scene := get_tree().current_scene
	if scene != null and scene.has_signal("radio_track_changed"):
		var rcb := Callable(self, "_on_audio_track_signal")
		if not scene.is_connected("radio_track_changed", rcb):
			scene.connect("radio_track_changed", rcb)
	if _audio_connected and _audio_node != null and is_instance_valid(_audio_node):
		return
	var root := get_tree().root
	# Autoloads live directly under /root.
	for c in root.get_children():
		if _looks_like_audio(c):
			_attach_audio(c)
			if _audio_connected:
				return
	scene = get_tree().current_scene
	if scene != null:
		var found := _find_audio_recursive(scene, 0)
		if found != null:
			_attach_audio(found)


func _find_audio_recursive(n: Node, depth: int) -> Node:
	if depth > 4:
		return null
	for c in n.get_children():
		if c != self and _looks_like_audio(c) and not (c is AudioStreamPlayer):
			return c
		var f := _find_audio_recursive(c, depth + 1)
		if f != null:
			return f
	return null


func _attach_audio(n: Node) -> void:
	_audio_node = n
	var cb := Callable(self, "_on_audio_track_signal")
	for s in AUDIO_SIGNALS:
		if n.has_signal(s) and not n.is_connected(s, cb):
			n.connect(s, cb)
			_audio_connected = true
	# Also accept any user signal whose name mentions track/playing.
	for info in n.get_signal_list():
		var sn := String(info.get("name", ""))
		var low := sn.to_lower()
		if (low.contains("track") or low.contains("playing") or low.contains("song")) and not n.is_connected(sn, cb):
			var argc: int = (info.get("args", []) as Array).size()
			if argc <= 4:
				n.connect(sn, cb)
				_audio_connected = true
	_poll_audio_title()


func _on_audio_track_signal(a = null, b = null, c = null, d = null) -> void:
	for v in [a, b, c, d]:
		var t := _extract_title(v)
		if t != "":
			_set_track_title(t)
			return


func _extract_title(v) -> String:
	if v == null:
		return ""
	if v is String or v is StringName:
		var s := String(v)
		if s.is_valid_int() or s.is_valid_float():
			return _title_from_index(int(s))
		return _prettify_title(s)
	if v is int:
		return _title_from_index(v)
	if v is Dictionary:
		for k in ["title", "name", "track_title", "display_name", "id"]:
			if v.has(k):
				return _prettify_title(String(v[k]))
	if v is Object and not (v is Node):
		var rp = v.get("resource_path")
		if rp != null and String(rp) != "":
			return _prettify_title(String(rp).get_file().get_basename())
	return ""


func _title_from_index(i: int) -> String:
	var keys := ALPHA_TITLES.keys()
	if i >= 0 and i < keys.size():
		return ALPHA_TITLES[keys[i]]
	if i >= 1 and i <= keys.size():
		return ALPHA_TITLES[keys[i - 1]]
	return ""


func _prettify_title(s: String) -> String:
	var base := s.get_file().get_basename() if (s.contains("/") or s.contains(".")) else s
	if ALPHA_TITLES.has(base):
		return ALPHA_TITLES[base]
	for k in ALPHA_TITLES.keys():
		if base.begins_with(String(k).substr(0, 8)):
			return ALPHA_TITLES[k]
	return s


func _poll_audio_title() -> void:
	if _audio_node == null or not is_instance_valid(_audio_node):
		return
	for g in AUDIO_GETTERS:
		if _audio_node.has_method(g):
			var t := _extract_title(_audio_node.call(g))
			if t != "":
				_set_track_title(t)
				return
	for p in AUDIO_PROPS:
		var v = _audio_node.get(p)
		if v != null:
			var t := _extract_title(v)
			if t != "":
				_set_track_title(t)
				return


## Public hooks used by main.gd (_notify_hud_track) and Audio Director integrations.
func set_track_title(title = "", index = -1) -> void:
	var t := _extract_title(title)
	if t == "" and index is int and index >= 0:
		t = _title_from_index(index)
	if t != "":
		_set_track_title(t)


func set_now_playing(title = "", index = -1) -> void:
	set_track_title(title, index)


func update_radio_track(index = -1, title = "") -> void:
	var t := _extract_title(title)
	if t == "" and index is int and index >= 0:
		t = _title_from_index(index)
	if t != "":
		_set_track_title(t)


func _on_track_changed(a = null, b = null, c = null) -> void:
	_on_audio_track_signal(a, b, c)


func get_now_playing_title() -> String:
	return _track_title


func _set_track_title(t: String) -> void:
	if t == _track_title or now_playing_title == null:
		return
	_track_title = t
	now_playing_title.text = t.to_upper()
	now_playing_sub.text = "♪ NOW PLAYING · ALPHA DECK"
	if cassette_icon != null:
		cassette_icon.playing = true
	now_playing_title.pivot_offset = now_playing_title.size * 0.5
	var tw := create_tween()
	now_playing_title.scale = Vector2(1.25, 1.25)
	tw.tween_property(now_playing_title, "scale", Vector2.ONE, 0.25).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)


func _update_audio_hook(delta: float) -> void:
	_audio_scan_timer -= delta
	if _audio_scan_timer <= 0.0:
		_audio_scan_timer = 1.0
		if _audio_node == null or not is_instance_valid(_audio_node):
			_audio_connected = false
			_scan_for_audio()
		else:
			_poll_audio_title()


# ---------------------------------------------------------------------------
# Shader application (res://shaders/) — runtime, additive, never edits other scripts
# ---------------------------------------------------------------------------
func _load_shader(path: String) -> Shader:
	if ResourceLoader.exists(path):
		return load(path) as Shader
	return null


func _apply_visual_shaders() -> void:
	if _shaders_applied or skater == null:
		return
	_shaders_applied = true
	var cel := _load_shader("res://shaders/cel_toon.gdshader")
	var ink := _load_shader("res://shaders/ink_outline.gdshader")
	var holder = skater.get("model_holder")
	if cel != null and holder is Node:
		_apply_cel_recursive(holder, cel, ink)
	var wheels = skater.get("skate_wheels")
	var wheel_shader := _load_shader("res://shaders/wheel_sparks.gdshader")
	if wheel_shader != null and wheels is Array:
		for w in wheels:
			if w is MeshInstance3D:
				var wm := ShaderMaterial.new()
				wm.shader = wheel_shader
				(w as MeshInstance3D).material_overlay = wm
				_wheel_mats.append(wm)
	var grind = skater.get("grind_sparks")
	var grind_shader := _load_shader("res://shaders/grind_sparks.gdshader")
	if grind_shader != null and grind is CPUParticles3D:
		var gm := _particle_shader_material(grind as CPUParticles3D, grind_shader)
		if gm != null:
			_grind_mats.append(gm)
	var trails = skater.get("skate_trails")
	var trail_shader := _load_shader("res://shaders/boost_trail.gdshader")
	if trail_shader != null and trails is Array:
		for t in trails:
			if t is CPUParticles3D:
				var tm := _particle_shader_material(t as CPUParticles3D, trail_shader)
				if tm != null:
					_trail_mats.append(tm)
	_tint_vfx_shaders()
	set_lighting_kit(lighting_kit)
	set_fx_preset({})


func _particle_shader_material(p: CPUParticles3D, sh: Shader) -> ShaderMaterial:
	if p.mesh == null:
		return null
	var sm := ShaderMaterial.new()
	sm.shader = sh
	# Particle mesh material lives on the mesh; overlay keeps the original intact.
	if p.mesh.get_surface_count() > 0:
		p.mesh.surface_set_material(0, sm)
	return sm


func _apply_cel_recursive(node: Node, cel: Shader, ink: Shader) -> void:
	if node is MeshInstance3D:
		var mi := node as MeshInstance3D
		# Skip VFX meshes (shadow disc, swap ring) — they are unshaded transparents.
		var skip := mi.name == "DropShadow" or mi.mesh is TorusMesh or mi.mesh is CylinderMesh and mi.get_parent() is BoneAttachment3D
		if mi.mesh != null and not skip and not mi.has_meta("cs_cel_applied"):
			for s in range(mi.mesh.get_surface_count()):
				var src := mi.get_active_material(s)
				if src is StandardMaterial3D:
					var std := src as StandardMaterial3D
					if std.transparency != BaseMaterial3D.TRANSPARENCY_DISABLED:
						continue
					var sm := ShaderMaterial.new()
					sm.shader = cel
					sm.set_shader_parameter("albedo_color", std.albedo_color)
					if std.albedo_texture != null:
						sm.set_shader_parameter("albedo_texture", std.albedo_texture)
						sm.set_shader_parameter("use_albedo_texture", true)
					else:
						sm.set_shader_parameter("use_albedo_texture", false)
					if std.emission_enabled:
						sm.set_shader_parameter("emission", std.emission)
						sm.set_shader_parameter("emission_energy", std.emission_energy_multiplier)
						if std.emission_texture != null:
							sm.set_shader_parameter("emission_texture", std.emission_texture)
					_cel_mats.append(sm)
					if ink != null:
						var om := ShaderMaterial.new()
						om.shader = ink
						sm.next_pass = om
						_ink_mats.append(om)
					mi.set_surface_override_material(s, sm)
					mi.set_meta("cs_cel_applied", true)
	for ch in node.get_children():
		_apply_cel_recursive(ch, cel, ink)


func _tint_vfx_shaders() -> void:
	var accent: Color = rider_palette_color(active_rider_idx, true)
	for m in _trail_mats:
		m.set_shader_parameter("trail_color", rider_primary)
		m.set_shader_parameter("trail_accent", accent)
	for m in _grind_mats:
		m.set_shader_parameter("rider_tint", accent)
	for m in _wheel_mats:
		m.set_shader_parameter("spark_color", accent)
	for m in _trail_mats + _grind_mats + _wheel_mats:
		pass


func _update_vfx_uniforms(boosting: bool, spd: float) -> void:
	var b := 1.0 if boosting else 0.0
	for m in _trail_mats:
		var cur := float(m.get_shader_parameter("boost_amount") if m.get_shader_parameter("boost_amount") != null else 0.0)
		m.set_shader_parameter("boost_amount", lerpf(cur, b, 0.15))
	var wheel_amt := clampf(spd / 12.0, 0.0, 1.0) * (1.0 if skater.get("state") != "AIR" else 0.2)
	for m in _wheel_mats:
		m.set_shader_parameter("spark_amount", wheel_amt * (1.0 if boosting else 0.7))
