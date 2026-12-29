// Dunes: heat wavering over the sand, more while the agent works; warm at dusk, cool and dark at night.
struct Uniforms { day: f32, activity: f32, busy_time: f32 }

fn shade(uv: vec2f) -> vec4f {
  let working = clamp(uniforms.activity, 0.0, 1.0) * (1.0 - clamp(uniforms.activity - 1.0, 0.0, 1.0));
  let band = smoothstep(0.3, 0.5, uv.y) * (1.0 - smoothstep(0.5, 0.85, uv.y));
  let wave = sin(uv.y * 160.0 + nsh.time * 1.2 + uniforms.busy_time * 2.0) * sin(uv.x * 21.0 + nsh.time * 0.7);
  let color = sample_content(uv + vec2f(wave * band * (0.0015 + 0.003 * working), 0.0));
  let h = sin((uniforms.day - 0.25) * 6.2831853);
  let night = 1.0 - smoothstep(-0.2, 0.15, h);
  let dusk = (1.0 - smoothstep(0.0, 0.3, abs(h))) * (1.0 - night);
  var rgb = mix(color.rgb, color.rgb * vec3f(1.12, 0.86, 0.72), dusk * 0.6);
  rgb = mix(rgb, vec3f(dot(rgb, vec3f(0.3, 0.5, 0.2))) * vec3f(0.35, 0.42, 0.65), night * 0.8);
  return vec4f(rgb, color.a);
}
