// Lake: hills over still water, in the colors of the season and the light of the hour; snow in winter.
import { noise, uniforms } from "./wgsl";

const shader = /* wgsl */ `${uniforms}${noise}
// The season's land: spring, summer, autumn, winter, blended between them.
fn land(season: f32) -> vec3f {
  var colors = array<vec3f, 4>(vec3f(0.42, 0.62, 0.38), vec3f(0.33, 0.5, 0.27), vec3f(0.72, 0.45, 0.22), vec3f(0.86, 0.89, 0.93));
  let i = i32(floor(season)) % 4;
  return mix(colors[i], colors[(i + 1) % 4], smoothstep(0.75, 1.0, fract(season)));
}

fn sky(y: f32, light: f32, season: f32) -> vec3f {
  let winter = smoothstep(2.6, 3.2, season) * (1.0 - smoothstep(3.8, 4.0, season));
  let day = mix(vec3f(0.55, 0.74, 0.92), vec3f(0.78, 0.83, 0.88), winter);
  let top = mix(vec3f(0.03, 0.04, 0.1), day * 0.85, light);
  let low = mix(vec3f(0.1, 0.1, 0.2), mix(day, vec3f(0.98, 0.82, 0.7), 0.35 * (1.0 - light)), light);
  return mix(top, low, y);
}

fn shade(uv: vec2f) -> vec4f {
  let aspect = nsh.size.x / max(nsh.size.y, 1.0);
  let x = uv.x * aspect;
  let light = smoothstep(-0.2, 0.3, sun_height());
  let shore = 0.66;
  // Two ridges of hills, the far one paler.
  let far = 0.5 + 0.08 * fbm(vec2f(x * 1.5, 3.0));
  let near = 0.58 + 0.07 * fbm(vec2f(x * 2.4 + 7.0, 1.0));
  // Below the shore, the water mirrors what is above it, rippling.
  let ripple = 0.004 * sin(uv.y * 160.0 + nsh.time * 1.2) * smoothstep(shore, 1.0, uv.y);
  let y = select(uv.y, 2.0 * shore - uv.y + ripple, uv.y > shore);
  let ground = land(uniforms.season) * mix(0.25, 1.0, light);
  var color = sky(clamp(y / shore, 0.0, 1.0), light, uniforms.season);
  color = mix(color, mix(color, ground, 0.55), step(far, y));
  color = mix(color, ground * 0.8, step(near, y));
  if (uv.y > shore) {
    color = mix(color, vec3f(0.08, 0.14, 0.22) * mix(0.4, 1.0, light), 0.35 + 0.3 * smoothstep(shore, 1.0, uv.y));
  }
  // Snow falling in winter.
  let winter = smoothstep(2.7, 3.1, uniforms.season) * (1.0 - smoothstep(3.85, 4.0, uniforms.season));
  let flake_uv = vec2f(x * 64.0 + sin(nsh.time * 0.3 + uv.y * 4.0) * 0.6, uv.y * 64.0 - nsh.time * 1.6);
  let cell = floor(flake_uv);
  let flake = step(0.97, hash21(cell)) * smoothstep(0.22, 0.06, distance(fract(flake_uv), vec2f(0.5)));
  color = mix(color, vec3f(0.97), flake * winter * 0.55);
  // While the agent works, a light runs along the shore.
  let working = clamp(uniforms.activity, 0.0, 1.0) * (1.0 - clamp(uniforms.activity - 1.0, 0.0, 1.0));
  let glint = exp(-abs(uv.y - shore) * 120.0) * (0.5 + 0.5 * sin(x * 6.0 - nsh.time * 2.0));
  color += vec3f(1.0, 0.92, 0.75) * glint * working * 0.35;
  return vec4f(color * mix(1.0, 0.6, uniforms.dark), 1.0);
}
`;

export const lake = {
  format: "talari-skin/1",
  id: "lake",
  name: "Lake",
  author: "Talari",
  description: "Hills over water, by season",
  palette: {
    light: { background: "#f1f4f1", foreground: "#1f2622", primary: "#2f6b4f", "muted-foreground": "#5f6b64" },
    dark: { background: "#101714", foreground: "#e4ece7", primary: "#8fcfae", "muted-foreground": "#8a9890" },
  },
  background: { kind: "shader", color: "#5d8f74", source: shader, veil: 0.5, frameRate: 30 },
  variants: [
    { when: { season: "autumn" }, palette: { light: { primary: "#9a4f1f" }, dark: { primary: "#f0a566" } } },
    { when: { season: "winter" }, palette: { light: { primary: "#3b5f86" }, dark: { primary: "#a9c8ea" } } },
  ],
};
