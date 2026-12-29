// What the shipped skins' shaders share: the uniforms Talari gives (gateway/skin-format.ts) and value noise.

/** `day` 0 to 1 over the local day (0.5 noon), `season` 0 to 4 from spring, `activity` 0 idle to 3 failed, `dark` 0 or 1, `accent` the agent's color, `busy_time` seconds of the agent working. */
export const uniforms = /* wgsl */ `
struct Uniforms { day: f32, season: f32, activity: f32, dark: f32, accent: vec4f, busy_time: f32 }
`;

export const noise = /* wgsl */ `
fn hash21(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}

fn noise2(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = mix(hash21(i), hash21(i + vec2f(1.0, 0.0)), u.x);
  let b = mix(hash21(i + vec2f(0.0, 1.0)), hash21(i + vec2f(1.0, 1.0)), u.x);
  return mix(a, b, u.y);
}

fn fbm(p: vec2f) -> f32 {
  var value = 0.0;
  var amplitude = 0.5;
  var q = p;
  for (var i = 0; i < 4; i++) {
    value += amplitude * noise2(q);
    q = q * 2.03 + vec2f(1.7, 9.2);
    amplitude *= 0.5;
  }
  return value;
}

// The sun's height: -1 at midnight, 1 at noon.
fn sun_height() -> f32 {
  return sin((uniforms.day - 0.25) * 6.2831853);
}
`;
