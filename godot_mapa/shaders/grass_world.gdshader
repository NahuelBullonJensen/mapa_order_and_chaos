shader_type canvas_item;

uniform vec2 world_origin = vec2(0.0, 0.0);

varying vec2 v_world_pos;

float hash21(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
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

float fbm(vec2 p) {
	float v = 0.0;
	float amp = 0.5;
	for (int i = 0; i < 3; i++) {
		v += amp * value_noise(p);
		p *= 2.13;
		amp *= 0.5;
	}
	return v;
}

void vertex() {
	v_world_pos = vec2(VERTEX.x + world_origin.x, -VERTEX.y + world_origin.y);
}

void fragment() {
	float macro_n = fbm(v_world_pos * 0.35);
	float micro_n = value_noise(v_world_pos * 4.2);
	float sway = sin(TIME * 1.4 + v_world_pos.x * 1.1 + v_world_pos.y * 0.7) * 0.025;
	vec3 base_c = COLOR.rgb;
	vec3 tint_dry = base_c * vec3(1.08, 1.03, 0.84);
	vec3 tint_lush = base_c * vec3(0.84, 1.07, 0.90);
	vec3 col = mix(tint_lush, tint_dry, macro_n);
	col *= (0.93 + 0.14 * micro_n + sway);
	COLOR = vec4(col, COLOR.a);
}
