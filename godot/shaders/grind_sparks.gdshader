// Grind sparks — additive hot-core spark streaks for rail grinds.
// Designed for the CPUParticles3D box spark mesh. WebGL2 safe.
// Modular FX (§7A speed lines, §7D custom skate/trick trails):
//   fx_primary / fx_secondary / fx_accent  — palette preset colors (multiplied with the
//                                            legacy per-effect color uniforms below)
//   fx_intensity                          — global intensity scale
//   fx_style                              — 0 streaks, 1 dashed, 2 solid ribbon, 3 dotted
//   fx_scroll_scale                       — scroll speed multiplier
// Legacy uniform names are preserved so existing presets keep working.
shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, shadows_disabled;

uniform vec4 spark_color : source_color = vec4(1.0, 0.80, 0.16, 1.0);
uniform vec4 core_color : source_color = vec4(1.0, 0.98, 0.86, 1.0);
uniform vec4 rider_tint : source_color = vec4(1.0, 1.0, 1.0, 1.0);
uniform float tint_mix : hint_range(0.0, 1.0) = 0.25;
uniform float scroll_speed = 4.0;
uniform float intensity = 2.2;

uniform vec4 fx_primary : source_color = vec4(1.0);
uniform vec4 fx_accent : source_color = vec4(1.0);
uniform float fx_intensity = 1.0;
uniform int fx_style = 0;
uniform float fx_scroll_scale = 1.0;

void fragment() {
	vec2 uv = UV;
	float across = 1.0 - abs(uv.x - 0.5) * 2.0;
	float body = floor(clamp(across, 0.0, 1.0) * 3.0) / 3.0;
	float core = step(0.62, across);
	float head = fract(uv.y - TIME * scroll_speed * fx_scroll_scale);
	if (fx_style == 1) {
		body *= step(0.35, fract(uv.y * 4.0 - TIME * scroll_speed * fx_scroll_scale));
	} else if (fx_style == 3) {
		body *= step(0.6, fract(uv.y * 6.0 - TIME * scroll_speed * fx_scroll_scale));
	}
	float taper = smoothstep(0.0, 0.25, uv.y) * smoothstep(0.0, 0.35, 1.0 - uv.y);
	float flicker = 0.75 + 0.25 * step(0.5, fract(TIME * 18.0 + uv.y * 3.0));
	vec3 base = mix(spark_color.rgb, rider_tint.rgb, tint_mix) * fx_primary.rgb;
	vec3 col = mix(base, core_color.rgb * fx_accent.rgb, core);
	ALBEDO = col * intensity * fx_intensity * flicker;
	ALPHA = clamp(body * taper * (0.6 + 0.4 * head), 0.0, 1.0);
}
