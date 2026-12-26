// CyberSkate cel / toon shader — JSRF / Bomb Rush Cyberfunk look.
// 4-band stepped lighting, parameterized shadow floor (default cool indigo #1B1538,
// the Night Market kit), stepped neon rim.
// Godot 4.x, gl_compatibility / WebGL2 safe: no compute, no screen reads, no derivatives.
//
// Uniform names mirror StandardMaterial3D (albedo_color, albedo_texture, emission,
// emission_energy) so existing materials can be mirrored 1:1.
//
// v2.0 hooks (VISION_AND_SPECS §7B / §7D):
//  - Wardrobe color picker / custom clothing: primary_tint, secondary_tint,
//    accent_tint + optional palette_mask (R = primary, G = secondary, B = accent).
//    With no mask, primary_tint tints the whole surface.
//  - Time-of-day lighting kits: shadow_tint, shadow_strength, ambient_tint,
//    rim_color, rim_strength are all uniforms. Defaults = Night Time / Night Market.
shader_type spatial;
render_mode cull_back, specular_disabled;

uniform vec4 albedo_color : source_color = vec4(1.0);
uniform sampler2D albedo_texture : source_color, filter_linear_mipmap_anisotropic, hint_default_white;
uniform bool use_albedo_texture = true;
uniform vec4 emission : source_color = vec4(0.0, 0.0, 0.0, 1.0);
uniform sampler2D emission_texture : source_color, hint_default_white;
uniform float emission_energy = 0.0;
uniform vec4 emissive_tint : source_color = vec4(1.0);

// --- Custom color / wardrobe (§7D) ---
uniform vec4 primary_tint : source_color = vec4(1.0);
uniform vec4 secondary_tint : source_color = vec4(1.0);
uniform vec4 accent_tint : source_color = vec4(1.0);
uniform sampler2D palette_mask : hint_default_black;
uniform bool use_palette_mask = false;
uniform float tint_strength : hint_range(0.0, 1.0) = 1.0;

// --- Time-of-day lighting kit (§7B) ---
uniform vec4 shadow_tint : source_color = vec4(0.106, 0.082, 0.220, 1.0); // #1B1538 Night Market
uniform float shadow_strength : hint_range(0.0, 1.0) = 0.42;
uniform vec4 ambient_tint : source_color = vec4(1.0);
uniform int cel_bands : hint_range(2, 6) = 4;
uniform float band_softness : hint_range(0.0, 0.2) = 0.015;

uniform vec4 rim_color : source_color = vec4(0.0, 0.898, 1.0, 1.0);
uniform float rim_strength : hint_range(0.0, 2.0) = 0.55;
uniform float rim_power : hint_range(0.5, 8.0) = 2.6;
uniform float rim_steps : hint_range(1.0, 4.0) = 2.0;

void fragment() {
	vec4 tex = use_albedo_texture ? texture(albedo_texture, UV) : vec4(1.0);
	vec3 base = albedo_color.rgb * tex.rgb;

	// Custom coloring: luminance-preserving tint so painted detail survives recolor.
	float lum = dot(base, vec3(0.299, 0.587, 0.114));
	vec3 tinted;
	if (use_palette_mask) {
		vec3 m = texture(palette_mask, UV).rgb;
		float w = clamp(m.r + m.g + m.b, 0.0, 1.0);
		vec3 region = m.r * primary_tint.rgb + m.g * secondary_tint.rgb + m.b * accent_tint.rgb;
		vec3 recolored = mix(base, region * clamp(lum * 1.6, 0.0, 1.0), clamp(w, 0.0, 1.0));
		tinted = recolored;
	} else {
		tinted = mix(base, primary_tint.rgb * clamp(lum * 1.6, 0.0, 1.0), step(0.001, length(vec3(1.0) - primary_tint.rgb)));
	}
	base = mix(base, tinted, tint_strength);

	ALBEDO = base * ambient_tint.rgb;
	ALPHA = albedo_color.a * tex.a;

	// Stepped Fresnel rim, tinted per rider / neon accent / time of day.
	float fres = pow(1.0 - clamp(dot(normalize(NORMAL), normalize(VIEW)), 0.0, 1.0), rim_power);
	float rim = floor(fres * rim_steps + 0.5) / rim_steps;
	EMISSION = emission.rgb * emissive_tint.rgb * texture(emission_texture, UV).rgb * emission_energy + rim_color.rgb * rim * rim_strength;
}

void light() {
	float ndl = dot(normalize(NORMAL), normalize(LIGHT));
	// Half-Lambert keeps the unlit side readable.
	float hl = clamp(ndl * 0.5 + 0.5, 0.0, 1.0) * ATTENUATION;
	float bands = float(max(cel_bands, 2));
	float scaled = hl * bands;
	float idx = floor(scaled);
	float frac_part = scaled - idx;
	// Tiny softened step edge, stable on WebGL2.
	float edge = smoothstep(1.0 - band_softness * bands - 0.0001, 1.0, frac_part);
	float level = clamp((idx + edge) / (bands - 1.0), 0.0, 1.0);
	// Shadow floor: darkest band is lifted toward the kit's shadow tint instead of black.
	vec3 shadow_floor = mix(vec3(level), shadow_tint.rgb + vec3(level) * (1.0 - shadow_strength), shadow_strength * (1.0 - level));
	DIFFUSE_LIGHT += shadow_floor * LIGHT_COLOR;
}
