shader_type canvas_item;

uniform vec2 world_origin = vec2(0.0, 0.0);

varying vec2 v_world_pos;

float hash21(vec2 p) {
	p = fract(p * vec2(234.56, 789.12));
	p += dot(p, p + 33.17);
	return fract(p.x * p.y);
}

float value_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
		mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
		f.y
	);
}

float wave_height(vec2 p, float t) {
	float w1 = value_noise(p * 1.15 + vec2(t * 0.24, -t * 0.16));
	float w2 = value_noise(p * 2.65 - vec2(t * 0.31, t * 0.21));
	float w3 = value_noise(p * 6.20 + vec2(t * 0.12, t * 0.35));
	return w1 * 0.50 + w2 * 0.35 + w3 * 0.15;
}

void vertex() {
	v_world_pos = vec2(VERTEX.x + world_origin.x, -VERTEX.y + world_origin.y);
}

void fragment() {
	float h = wave_height(v_world_pos, TIME);
	float eps = 0.035;
	float hx = wave_height(v_world_pos + vec2(eps, 0.0), TIME) - h;
	float hy = wave_height(v_world_pos + vec2(0.0, eps), TIME) - h;

	vec3 normal = normalize(vec3(-hx * 7.5, -hy * 7.5, 1.0));
	vec3 sun_dir = normalize(vec3(-0.55, 0.58, 0.60));
	vec3 view_dir = vec3(0.0, 0.0, 1.0);
	vec3 half_vec = normalize(sun_dir + view_dir);

	float diff = clamp(dot(normal, sun_dir), 0.35, 1.0);
	float spec = pow(max(dot(normal, half_vec), 0.0), 42.0);
	float caustic = smoothstep(0.66, 0.88, value_noise(v_world_pos * 4.5 + vec2(TIME * 0.4, -TIME * 0.3)));

	vec3 abyss = vec3(0.02, 0.20, 0.42);
	vec3 mid_water = vec3(0.05, 0.44, 0.68);
	vec3 shallow = vec3(0.14, 0.64, 0.78);

	vec3 col = mix(abyss, mid_water, smoothstep(0.25, 0.70, h));
	col = mix(col, shallow, caustic * 0.25);
	col *= (0.82 + 0.28 * diff);
	col += vec3(0.95, 0.98, 1.0) * spec * 0.55;

	COLOR = vec4(col, COLOR.a);
}
