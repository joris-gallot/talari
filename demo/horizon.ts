// Horizon, the skin the demo's agent writes when asked for a theme: hills under the sky of the hour, the sun by day and
// the moon by night crossing over them, drawn through Talari's dots. A talari-skin/1 reply skin: no files.

const sky = /* wgsl */ `struct Uniforms { day: f32, dark: f32, busy_time: f32, speaking: f32 }

// The line of a ridge at x: a few sines, each ridge its own.
fn ridge(x: f32, seed: f32) -> f32 {
  return 0.05 * sin(x * 1.9 + seed * 3.7) + 0.03 * sin(x * 4.7 + seed * 1.3) + 0.012 * sin(x * 11.0 + seed * 5.1);
}

fn shade(uv: vec2f) -> vec4f {
  let aspect = nsh.size.x / max(nsh.size.y, 1.0);
  let t = nsh.time * 0.02 + uniforms.busy_time * 0.08;
  // The sun's height over the day: 1 at noon, -1 at midnight; the glow of dawn and dusk where it crosses 0.
  let height = sin((uniforms.day - 0.25) * 6.2831853);
  let light = smoothstep(-0.2, 0.5, height);
  let glow = 1.0 - smoothstep(0.0, 0.45, abs(height));
  let top = mix(vec3f(0.06, 0.07, 0.19), vec3f(0.45, 0.63, 0.87), light);
  let low = mix(mix(vec3f(0.22, 0.18, 0.36), vec3f(0.94, 0.87, 0.77), light), vec3f(1.0, 0.6, 0.4), glow * 0.85);
  var color = mix(top, low, smoothstep(0.0, 0.6, uv.y));

  // The sun crosses by day, the moon by night, high on the right where the conversation is not.
  let phase = fract(uniforms.day - 0.25) * 2.0;
  let along = fract(phase);
  let at = vec2f(0.44 + 0.48 * along, 0.36 - 0.22 * sin(along * 3.14159));
  let body = select(vec3f(0.93, 0.94, 1.0), vec3f(1.0, 0.84, 0.58), phase < 1.0);
  let d = length((uv - at) * vec2f(aspect, 1.0));
  let halo = exp(-d * d * (34.0 - 10.0 * uniforms.speaking)) * (0.45 + 0.2 * uniforms.speaking);
  color = mix(color, body, clamp(halo + smoothstep(0.062, 0.056, d), 0.0, 1.0));

  // A band of clouds drifting over it, faster while the agent works.
  let wave = sin(uv.x * aspect * 3.2 + t * 6.0 + sin(uv.y * 11.0 + t * 2.0) * 0.8);
  let cloud = smoothstep(0.35, 0.9, wave) * exp(-pow((uv.y - 0.22) * 6.5, 2.0));
  color = mix(color, mix(vec3f(0.42, 0.42, 0.55), vec3f(1.0, 0.97, 0.93), light), cloud * 0.55);

  // Three ridges, the farthest palest, fading into the haze of the horizon.
  for (var i = 0; i < 3; i++) {
    let f = f32(i);
    let line = 0.47 + 0.075 * f + ridge(uv.x * aspect + t * (0.3 + 0.4 * f), f);
    let shade_of = mix(mix(vec3f(0.08, 0.08, 0.16), vec3f(0.3, 0.34, 0.45), light), low, 0.55 - 0.18 * f);
    color = mix(color, shade_of, smoothstep(line, line + 0.004, uv.y));
  }
  return vec4f(mix(color, color * vec3f(0.55, 0.57, 0.7), uniforms.dark * 0.5), 1.0);
}
`;

export const horizon = {
  format: "talari-skin/1",
  id: "horizon",
  name: "Horizon",
  author: "Hermes",
  description: "Hills under the sky of the hour, drawn in dots",
  palette: {
    light: { background: "#f6f1ea", foreground: "#221c19", primary: "#b9512c", "muted-foreground": "#7b6e66" },
    dark: { background: "#0c0e16", foreground: "#ebe6de", primary: "#f2a46e", "muted-foreground": "#8f8c99" },
  },
  background: { kind: "shader", color: "#28304a", source: sky, frameRate: 20, veil: 0, halftone: true, fade: [0.32, 0.9] },
  variants: [{ when: { day: "night" }, palette: { light: { primary: "#4a55b5" }, dark: { primary: "#b7b0ff" } } }],
};
