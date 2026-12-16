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

void vertex() {
	v_world_pos = vec2(VERTEX.x + world_origin.x, -VERTEX.y + world_origin.y);
}

void fragment() {
	vec2 flow = v_world_pos * 0.9 + vec2(TIME * 0.28, -TIME * 0.19);
	float w1 = value_noise(flow);
	float w2 = value_noise(v_world_pos * 2.1 - vec2(TIME * 0.35, TIME * 0.22));
	float crest = smoothstep(0.68, 0.92, 0.55 * w1 + 0.45 * w2);
	vec3 deep_sea = vec3(0.03, 0.31, 0.56);
	vec3 mid_sea = vec3(0.06, 0.50, 0.77);
	vec3 foam = vec3(0.58, 0.87, 0.99);
	vec3 col = mix(deep_sea, mid_sea, w1);
	col = mix(col, foam, crest * 0.45);
	COLOR = vec4(col * (0.9 + 0.15 * COLOR.b), COLOR.a);
}
