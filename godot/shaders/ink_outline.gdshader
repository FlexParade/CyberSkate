// CyberSkate ink outline — inverted hull, distance-scaled so lines stay crisp
// near and never balloon far away. Default ink #0E0D18.
// Apply as next_pass of the cel material. Works on skinned meshes (skinning is
// applied before vertex()). Godot 4 gl_compatibility / WebGL2 safe.
//
// v2.0 hooks: outline_tint multiplies outline_color (custom outline colors, §7D);
// time-of-day kits (§7B) can shift outline_color (e.g. warm ink at sunset).
shader_type spatial;
render_mode unshaded, cull_front, depth_draw_opaque;

uniform vec4 outline_color : source_color = vec4(0.055, 0.051, 0.094, 1.0); // #0E0D18
uniform vec4 outline_tint : source_color = vec4(1.0);
uniform float outline_width = 0.0105;      // metres at reference distance (character)
uniform float outline_min = 0.005;         // clamp, metres
uniform float outline_max = 0.032;         // clamp, metres
uniform float reference_distance = 6.0;    // metres where outline_width is exact
uniform float distance_influence : hint_range(0.0, 1.0) = 0.85;

void vertex() {
	float dist = length((MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).xyz);
	float scale = mix(1.0, dist / max(reference_distance, 0.001), distance_influence);
	float w = clamp(outline_width * scale, outline_min, outline_max);
	VERTEX += normalize(NORMAL) * w;
}

void fragment() {
	ALBEDO = outline_color.rgb * outline_tint.rgb;
}
