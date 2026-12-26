// Skate wheel sparks — additive hot-core streaks scrolling around the wheel UV.
// CPUParticles3D / MeshInstance3D friendly. WebGL2 safe.
// Modular FX (§7A speed lines, §7D custom skate/trick trails):
//   fx_primary / fx_secondary / fx_accent  — palette preset colors (multiplied with the
//                                            legacy per-effect color uniforms below)
//   fx_intensity                          — global intensity scale
//   fx_style                              — 0 streaks, 1 dashed, 2 solid ribbon, 3 dotted
//   fx_scroll_scale                       — scroll speed multiplier
// Legacy uniform names are preserved so existing presets keep working.
shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, shadows_disabled;

uniform vec4 spark_color : source_color = vec4(0.0, 0.898, 1.0, 1.0);   // rider spark accent
uniform vec4 core_color : source_color = vec4(1.0, 0.98, 0.90, 1.0);
uniform float scroll_speed = 3.2;
uniform float streak_count = 5.0;
uniform float intensity = 1.8;
uniform float spark_amount : hint_range(0.0, 1.0) = 1.0;

uniform vec4 fx_primary : source_color = vec4(1.0);
uniform vec4 fx_accent : source_color = vec4(1.0);
uniform float fx_intensity = 1.0;
uniform int fx_style = 0;
uniform float fx_scroll_scale = 1.0;

void fragment() {
	vec2 uv = UV;
	float lane = fract(uv.x * streak_count);
	float streak = 1.0 - abs(lane - 0.5) * 2.0;
	streak = floor(streak * 3.0) / 3.0; // cel-stepped
	float travel = fract(uv.y * 2.0 - TIME * scroll_speed * fx_scroll_scale + floor(uv.x * streak_count) * 0.37);
	float dash = step(0.45, travel) * step(travel, 0.92);
	if (fx_style == 2) {
		dash = 1.0;
	} else if (fx_style == 3) {
		dash = step(0.7, travel);
	}
	float core = step(0.66, streak);
	float edge = smoothstep(0.0, 0.18, uv.y) * smoothstep(0.0, 0.18, 1.0 - uv.y);
	vec3 col = mix(spark_color.rgb * fx_primary.rgb, core_color.rgb * fx_accent.rgb, core);
	float a = streak * dash * edge * spark_amount;
	ALBEDO = col * intensity * fx_intensity;
	ALPHA = clamp(a, 0.0, 1.0);
}
