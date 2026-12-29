// The WGSL of Talari's skins: what a shipped skin's shader can share (the uniforms Talari gives, gateway/skin-format.ts, and value noise), and what Talari draws a background through.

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

`;
/**
 * What Talari draws a skin's background through when it asks for a `halftone` or a `fade` (gateway/skin-format.ts):
 * `paper` the palette's background, `cell` the dots' spacing in points (0: no dots), `fade_from` and `fade_to` where
 * it fades into the paper (equal: it does not), `ready` changed when what it draws changes while it stands still.
 */
export const treatment = /* wgsl */ `struct Uniforms { paper: vec4f, cell: f32, fade_from: f32, fade_to: f32, ready: f32 }

fn shade(uv: vec2f) -> vec4f {
  // Read so that it draws again each frame while what is under it moves.
  let clock = nsh.time;
  let paper = uniforms.paper.rgb;
  let fade = select(0.0, smoothstep(uniforms.fade_from, uniforms.fade_to, uv.y), uniforms.fade_to > uniforms.fade_from);
  let here = sample_content(uv).rgb;
  if (uniforms.cell <= 0.0) {
    return vec4f(mix(here, paper, fade), 1.0);
  }
  // Paler on a light paper, darker and calmer on a dark one: the picture stays behind what is read.
  let tame = select(0.82, 0.55, dot(paper, vec3f(0.299, 0.587, 0.114)) < 0.5);
  // A small preview keeps its dots in proportion.
  let cell = max(uniforms.cell * min(1.0, nsh.size.x / 720.0), 1.5);
  let pt = uv * nsh.size;
  let ink = mix(paper, sample_content((floor(pt / cell) + vec2f(0.5)) * cell / nsh.size).rgb, tame);
  let wash = mix(paper, mix(paper, here, tame), 0.42 * pow(1.0 - fade, 1.6));
  let strength = clamp(distance(ink, paper) * 0.9, 0.0, 1.0);
  let radius = 0.56 * cell * sqrt((1.0 - fade) * mix(0.15, 1.0, strength));
  let d = length(fract(pt / cell) - vec2f(0.5)) * cell;
  let dot_mask = 1.0 - smoothstep(radius - 0.35, radius + 0.35, d);
  return vec4f(mix(wash, ink, dot_mask), 1.0);
}
`;
