// Boost neon trail — additive cel-stepped neon ribbon with UV scroll,
// edge fade and rider palette uniforms. WebGL2 safe.
// Modular FX (§7A speed lines, §7D custom skate/trick trails):
//   fx_primary / fx_secondary / fx_accent  — palette preset colors (multiplied with the
//                                            legacy per-effect color uniforms below)
//   fx_intensity                          — global intensity scale
//   fx_style                              — 0 streaks, 1 dashed, 2 solid ribbon, 3 dotted
//   fx_scroll_scale                       — scroll speed multiplier
// Legacy uniform names are preserved so existing presets keep working.
shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, shadows_disabled;

uniform vec4 trail_color : source_color = vec4(0.608, 0.302, 1.0, 1.0);   // rider primary
uniform vec4 trail_accent : source_color = vec4(0.0, 0.898, 1.0, 1.0);   // rider spark accent
uniform float scroll_speed = 1.6;
uniform float intensity = 1.5;
uniform float boost_amount : hint_range(0.0, 1.0) = 0.0;
uniform float edge_fade : hint_range(0.01, 0.5) = 0.22;
uniform float opacity = 0.85;

uniform vec4 fx_primary : source_color = vec4(1.0);
uniform vec4 fx_secondary : source_color = vec4(1.0);
uniform float fx_intensity = 1.0;
uniform int fx_style = 0;
uniform float fx_scroll_scale = 1.0;

void fragment() {
	vec2 uv = UV;
	float across = 1.0 - abs(uv.x - 0.5) * 2.0;
	float edge = smoothstep(0.0, edge_fade, across);
	float banded = floor(edge * 3.0) / 3.0;
	float tail = smoothstep(0.0, 0.35, uv.y);
	float speed = scroll_speed * fx_scroll_scale * (1.0 + boost_amount * 1.8);
	float pulse = fract(uv.y * 2.0 - TIME * speed);
	float stripe = mix(0.65, 1.0, step(0.55, pulse));
	if (fx_style == 1) {
		stripe *= step(0.3, fract(uv.y * 5.0 - TIME * speed));
		stripe = max(stripe, 0.25);
	} else if (fx_style == 2) {
		stripe = 1.0;
	} else if (fx_style == 3) {
		stripe *= step(0.5, fract(uv.y * 8.0 - TIME * speed)) * step(0.5, fract(uv.x * 3.0));
		stripe = max(stripe, 0.2);
	}
	vec3 col = mix(trail_color.rgb * fx_primary.rgb, trail_accent.rgb * fx_secondary.rgb, banded * 0.6 + boost_amount * 0.3);
	col = mix(col, vec3(1.0), boost_amount * step(0.8, across) * 0.5);
	ALBEDO = col * intensity * fx_intensity * (1.0 + boost_amount * 0.8);
	ALPHA = clamp(banded * tail * stripe * opacity, 0.0, 1.0);
}
