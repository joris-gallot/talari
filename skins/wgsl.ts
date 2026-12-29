// Talari's own WGSL for skins: the dots and fade it draws a background through, and the dots of a skin's emblem.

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

/**
 * A skin's emblem as dots (DESIGN.md, the empty conversation): the lighter and more opaque its picture under a dot,
 * the larger and brighter the dot, in `ink`; a slow wave runs across them. `ready` changes once its picture loads.
 */
export const emblemDots = /* wgsl */ `struct Uniforms { ink: vec4f, cell: f32, ready: f32 }

fn shade(uv: vec2f) -> vec4f {
  let cell = uniforms.cell;
  let pt = uv * nsh.size;
  let id = floor(pt / cell);
  let picked = sample_content((id + vec2f(0.5)) * cell / nsh.size);
  let shape = picked.a * max(picked.r, max(picked.g, picked.b));
  let wave = 0.84 + 0.16 * sin(nsh.time * 1.05 - id.x * 0.3 - id.y * 0.18);
  let radius = 0.52 * cell * sqrt(shape) * wave;
  let d = length(fract(pt / cell) - vec2f(0.5)) * cell;
  let dot_mask = 1.0 - smoothstep(radius - 0.35, radius + 0.35, d);
  return vec4f(uniforms.ink.rgb, dot_mask * mix(0.3, 0.8, shape));
}
`;
