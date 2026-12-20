extends CanvasLayer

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

func _ready() -> void:
	_build_ui()

func bind_skater(s: CharacterBody3D) -> void:
	skater = s
	skater.connect("rider_changed", Callable(self, "_on_rider_changed"))
	skater.connect("trick_performed", Callable(self, "_on_trick_performed"))
	skater.connect("combo_banked", Callable(self, "_on_combo_banked"))
	_on_rider_changed(skater.get("active_rider_idx"), skater.RIDERS[skater.get("active_rider_idx")])

func _make_panel(bg: Color, border: Color) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(2)
	sb.set_corner_radius_all(8)
	sb.content_margin_left = 12
	sb.content_margin_right = 12
	sb.content_margin_top = 8
	sb.content_margin_bottom = 8
	return sb

func _build_ui() -> void:
	# TOP-LEFT: CyberSkate Title + Rider Card + 1-4 Switcher
	var tl := PanelContainer.new()
	tl.position = Vector2(18, 16)
	tl.add_theme_stylebox_override("panel", _make_panel(Color(0.06, 0.05, 0.14, 0.82), Color(0.61, 0.30, 1.0, 0.9)))
	add_child(tl)

	var tl_v := VBoxContainer.new()
	tl.add_child(tl_v)

	var title := Label.new()
	title.text = "CYBERSKATE // GODOT 4 ALPHA"
	title.add_theme_font_size_override("font_size", 12)
	title.add_theme_color_override("font_color", Color(0.0, 0.9, 1.0))
	tl_v.add_child(title)

	rider_label = Label.new()
	rider_label.text = "CHROM"
	rider_label.add_theme_font_size_override("font_size", 24)
	rider_label.add_theme_color_override("font_color", Color.WHITE)
	tl_v.add_child(rider_label)

	rider_sub = Label.new()
	rider_sub.text = "Inline Skates · Full 3D Rig"
	rider_sub.add_theme_font_size_override("font_size", 12)
	rider_sub.add_theme_color_override("font_color", Color(0.8, 0.84, 0.95))
	tl_v.add_child(rider_sub)

	var btn_row := HBoxContainer.new()
	btn_row.add_theme_constant_override("separation", 6)
	tl_v.add_child(btn_row)
	var names := ["1 CHROM", "2 BLAZE", "3 TALIA", "4 VOLT"]
	for i in range(4):
		var b := Button.new()
		b.text = names[i]
		b.focus_mode = Control.FOCUS_NONE
		b.add_theme_font_size_override("font_size", 11)
		var idx := i
		b.pressed.connect(func():
			if skater != null:
				skater.call("select_rider", idx, true)
		)
		btn_row.add_child(b)
		rider_btns.append(b)

	# TOP-RIGHT: Score + Live FPS + Speed + State
	var tr := PanelContainer.new()
	tr.anchor_left = 1.0
	tr.anchor_right = 1.0
	tr.offset_left = -255
	tr.offset_right = -18
	tr.offset_top = 16
	tr.add_theme_stylebox_override("panel", _make_panel(Color(0.06, 0.05, 0.14, 0.82), Color(0.0, 0.9, 1.0, 0.9)))
	add_child(tr)

	var tr_v := VBoxContainer.new()
	tr.add_child(tr_v)

	score_label = Label.new()
	score_label.text = "SCORE 0"
	score_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	score_label.add_theme_font_size_override("font_size", 22)
	score_label.add_theme_color_override("font_color", Color(1.0, 0.86, 0.2))
	tr_v.add_child(score_label)

	var stats_row := HBoxContainer.new()
	stats_row.alignment = BoxContainer.ALIGNMENT_END
	stats_row.add_theme_constant_override("separation", 12)
	tr_v.add_child(stats_row)

	speed_label = Label.new()
	speed_label.text = "0 KM/H"
	speed_label.add_theme_font_size_override("font_size", 14)
	speed_label.add_theme_color_override("font_color", Color(0.95, 0.97, 1.0))
	stats_row.add_child(speed_label)

	fps_label = Label.new()
	fps_label.text = "60 FPS"
	fps_label.add_theme_font_size_override("font_size", 14)
	fps_label.add_theme_color_override("font_color", Color(0.25, 1.0, 0.55))
	stats_row.add_child(fps_label)

	state_label = Label.new()
	state_label.text = "SKATING · ZERO BAILS"
	state_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	state_label.add_theme_font_size_override("font_size", 12)
	state_label.add_theme_color_override("font_color", Color(0.0, 0.9, 1.0))
	tr_v.add_child(state_label)

	# TOP-CENTER: Trick Callout + Combo Banner
	var tc := VBoxContainer.new()
	tc.anchor_left = 0.5
	tc.anchor_right = 0.5
	tc.offset_left = -220
	tc.offset_right = 220
	tc.offset_top = 24
	add_child(tc)

	trick_banner = Label.new()
	trick_banner.text = ""
	trick_banner.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	trick_banner.add_theme_font_size_override("font_size", 28)
	trick_banner.add_theme_color_override("font_color", Color(1.0, 0.92, 0.25))
	trick_banner.add_theme_color_override("font_outline_color", Color(0.05, 0.03, 0.12))
	trick_banner.add_theme_constant_override("outline_size", 6)
	tc.add_child(trick_banner)

	combo_label = Label.new()
	combo_label.text = ""
	combo_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	combo_label.add_theme_font_size_override("font_size", 16)
	combo_label.add_theme_color_override("font_color", Color(0.0, 0.95, 1.0))
	combo_label.add_theme_color_override("font_outline_color", Color(0.05, 0.03, 0.12))
	combo_label.add_theme_constant_override("outline_size", 4)
	tc.add_child(combo_label)

	# BOTTOM-LEFT: Boost Meter
	var bl := PanelContainer.new()
	bl.anchor_top = 1.0
	bl.anchor_bottom = 1.0
	bl.offset_left = 18
	bl.offset_right = 258
	bl.offset_top = -78
	bl.offset_bottom = -18
	bl.add_theme_stylebox_override("panel", _make_panel(Color(0.06, 0.05, 0.14, 0.82), Color(0.0, 0.9, 1.0, 0.85)))
	add_child(bl)

	var bl_v := VBoxContainer.new()
	bl.add_child(bl_v)
	var bl_lbl := Label.new()
	bl_lbl.text = "BOOST PACK [SHIFT / RT]"
	bl_lbl.add_theme_font_size_override("font_size", 11)
	bl_lbl.add_theme_color_override("font_color", Color(0.85, 0.92, 1.0))
	bl_v.add_child(bl_lbl)

	boost_bar = ProgressBar.new()
	boost_bar.min_value = 0.0
	boost_bar.max_value = 100.0
	boost_bar.value = 100.0
	boost_bar.show_percentage = false
	boost_bar.custom_minimum_size = Vector2(210, 16)
	var fill_sb := StyleBoxFlat.new()
	fill_sb.bg_color = Color(0.0, 0.92, 1.0)
	fill_sb.set_corner_radius_all(4)
	boost_bar.add_theme_stylebox_override("fill", fill_sb)
	bl_v.add_child(boost_bar)

	# BOTTOM-CENTER: Controls Hint
	var bc := PanelContainer.new()
	bc.anchor_left = 0.5
	bc.anchor_right = 0.5
	bc.anchor_top = 1.0
	bc.anchor_bottom = 1.0
	bc.offset_left = -360
	bc.offset_right = 360
	bc.offset_top = -52
	bc.offset_bottom = -18
	bc.add_theme_stylebox_override("panel", _make_panel(Color(0.06, 0.05, 0.14, 0.76), Color(0.61, 0.30, 1.0, 0.65)))
	add_child(bc)

	var hint := Label.new()
	hint.text = "WASD Move · SPACE Jump · F Trick (Zero Bails) · SHIFT Boost · E Grind · 1-4 Swap Rider · Gamepad Ready"
	hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	hint.add_theme_font_size_override("font_size", 12)
	hint.add_theme_color_override("font_color", Color(0.88, 0.92, 1.0))
	bc.add_child(hint)

func _on_rider_changed(index: int, r: Dictionary) -> void:
	rider_label.text = r["name"]
	rider_label.add_theme_color_override("font_color", r["color"])
	rider_sub.text = r["tagline"] + " · Full 12K Model"
	for i in range(rider_btns.size()):
		rider_btns[i].modulate = Color(1.0, 1.0, 1.0) if i == index else Color(0.65, 0.68, 0.78)

func _on_trick_performed(t_name: String, _pts: int, c_count: int, c_score: int) -> void:
	trick_banner.text = "%s!" % t_name
	combo_label.text = "%d× COMBO · +%d" % [c_count, c_score]
	trick_banner_timer = 1.5

func _on_combo_banked(banked: int, total: int) -> void:
	score_label.text = "SCORE %d" % total
	trick_banner.text = "LANDED +%d!" % banked
	combo_label.text = ""
	trick_banner_timer = 1.2

func _process(delta: float) -> void:
	if skater == null:
		return
	var fps := Engine.get_frames_per_second()
	fps_label.text = "%d FPS" % fps
	var spd_kmh := int(roundf(float(skater.get("horiz_speed")) * 3.6))
	speed_label.text = "%d KM/H" % spd_kmh
	var st: String = skater.get("state")
	var boost_txt := " · BOOST DASH" if bool(skater.get("is_boosting")) else ""
	state_label.text = st + boost_txt
	score_label.text = "SCORE %d" % int(skater.get("total_score"))
	boost_bar.value = float(skater.get("boost_energy"))

	if trick_banner_timer > 0.0:
		trick_banner_timer = maxf(0.0, trick_banner_timer - delta)
		if trick_banner_timer <= 0.0:
			trick_banner.text = ""
			if int(skater.get("combo_count")) == 0:
				combo_label.text = ""
