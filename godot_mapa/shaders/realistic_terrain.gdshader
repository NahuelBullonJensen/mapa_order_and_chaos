shader_type canvas_item;

uniform vec2 world_origin = vec2(0.0, 0.0);

varying vec2 v_world_pos;

float hash21(vec2 p) {
	p = fract(p * vec2(127.1, 311.7));
	p += dot(p, p + 34.5);
	return fract(p.x * p.y);
}

float value_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float a = hash21(i);
	float b = hash21(i + vec2(1.0, 0.0));
	float c = hash21(i + vec2(0.0, 1.0));
	float d = hash21(i + vec2(1.0, 1.0));
	return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm5(vec2 p) {
	float v = 0.0;
	float amp = 0.5;
	mat2 rot = mat2(vec2(0.8, 0.6), vec2(-0.6, 0.8));
	for (int i = 0; i < 5; i++) {
		v += amp * value_noise(p);
		p = rot * p * 2.07;
		amp *= 0.5;
	}
	return v;
}

void vertex() {
	v_world_pos = vec2(VERTEX.x + world_origin.x, -VERTEX.y + world_origin.y);
}

void fragment() {
	// Domain-warped macro relief + micro surface grain in world coordinates
	vec2 warp = vec2(fbm5(v_world_pos * 0.45), fbm5(v_world_pos * 0.45 + vec2(5.2, 1.3)));
	float h_macro = fbm5(v_world_pos * 0.75 + warp * 0.65);
	float h_micro = value_noise(v_world_pos * 14.0);
	float h_fine = value_noise(v_world_pos * 46.0);

	// Approximate surface normal from heightfield gradient for directional NW sunlight
	float eps = 0.04;
	float hx = fbm5((v_world_pos + vec2(eps, 0.0)) * 1.4 + warp * 0.4) - fbm5((v_world_pos - vec2(eps, 0.0)) * 1.4 + warp * 0.4);
	float hy = fbm5((v_world_pos + vec2(0.0, eps)) * 1.4 + warp * 0.4) - fbm5((v_world_pos - vec2(0.0, eps)) * 1.4 + warp * 0.4);
	vec3 normal = normalize(vec3(-hx * 5.5, -hy * 5.5, 1.0));
	vec3 sun_dir = normalize(vec3(-0.55, 0.60, 0.58));
	float ndotl = clamp(dot(normal, sun_dir), 0.25, 1.15);

	// Subtle wind ripple on grass/foliage
	float wind = sin(TIME * 1.6 + v_world_pos.x * 2.4 + v_world_pos.y * 1.7 + h_macro * 3.0) * 0.02;

	vec3 base_c = COLOR.rgb;
	vec3 dry_patch = base_c * vec3(1.12, 1.04, 0.80);
	vec3 lush_patch = base_c * vec3(0.78, 1.06, 0.86);
	vec3 col = mix(lush_patch, dry_patch, smoothstep(0.28, 0.75, h_macro));

	// Micro-grain + directional shading
	col *= (0.86 + 0.16 * h_micro + 0.07 * h_fine + wind);
	col *= mix(0.84, 1.12, ndotl);

	COLOR = vec4(col, COLOR.a);
}
