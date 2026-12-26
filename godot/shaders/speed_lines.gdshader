// Speed / blur lines — screen-space radial anime speed lines for high speed and
// Boost Dash (§7A camera FOV & speed-line pull). canvas_item, drawn on a full-rect
// ColorRect in the HUD. WebGL2 safe: no screen texture reads, no derivatives.
//
// Modular FX preset uniforms (§7D custom speed/blur lines):
//   line_color / line_accent, intensity, line_count, line_width, inner_radius,
//   scroll_speed, fx_style (0 thin streaks, 1 bold wedges, 2 dashed, 3 double ring)
shader_type canvas_item;
render_mode blend_add;

uniform vec4 line_color : source_color = vec4(1.0, 1.0, 1.0, 1.0);
uniform vec4 line_accent : source_color = vec4(0.0, 0.898, 1.0, 1.0);
uniform float intensity : hint_range(0.0, 1.0) = 0.0;
uniform float line_count = 48.0;
uniform float line_width : hint_range(0.02, 0.9) = 0.10;
uniform float inner_radius : hint_range(0.0, 1.0) = 0.58;
uniform float scroll_speed = 1.8;
uniform int fx_style = 0;
uniform float accent_mix : hint_range(0.0, 1.0) = 0.35;

float hash11(float p) {
	return fract(sin(p * 127.1) * 43758.5453);
}

void fragment() {
	vec2 p = UV - vec2(0.5);
	p.x *= 1.777; // approximate aspect; lines stay radial enough on expand stretch
	float r = length(p) * 1.4142;
	float ang = atan(p.y, p.x) / 6.2831853 + 0.5;
	float lane_f = ang * line_count;
	float lane = floor(lane_f);
	float in_lane = fract(lane_f);
	float rnd = hash11(lane);
	float width = line_width * (0.5 + rnd);
	if (fx_style == 1) {
		width = min(width * 2.2, 0.9);
	}
	float spoke = step(abs(in_lane - 0.5) * 2.0, width) * step(0.35, rnd + 0.2);

	// Lines live outside inner_radius and streak inward over time.
	float start = inner_radius + rnd * 0.12;
	float radial = smoothstep(start, start + 0.25, r);
	float travel = fract(r * 1.5 + TIME * scroll_speed * (0.7 + rnd * 0.6) + rnd * 7.0);
	float streak = smoothstep(0.0, 0.35, travel) * smoothstep(1.0, 0.6, travel);
	if (fx_style == 2) {
		streak *= step(0.5, fract(r * 6.0 + TIME * scroll_speed));
	} else if (fx_style == 3) {
		radial *= 0.6 + 0.4 * step(0.5, fract(r * 3.0 - TIME * scroll_speed));
	}
	float a = spoke * radial * streak * intensity;
	// Cel-step the alpha for a graphic, inked look.
	a = floor(a * 3.0 + 0.5) / 3.0;
	vec3 col = mix(line_color.rgb, line_accent.rgb, step(0.5, rnd) * accent_mix * 2.0 * 0.5 + accent_mix * 0.5 * step(0.5, rnd));
	COLOR = vec4(col, clamp(a, 0.0, 1.0));
}
