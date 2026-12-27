// Daylight: the sky of the hour, from dawn to the stars, its sun or moon crossing the window.
import { noise, uniforms } from "./wgsl";

const shader = /* wgsl */ `${uniforms}${noise}
fn shade(uv: vec2f) -> vec4f {
  let aspect = nsh.size.x / max(nsh.size.y, 1.0);
  let h = sun_height();
  let light = smoothstep(-0.25, 0.35, h);
  let dusk = (1.0 - smoothstep(0.0, 0.35, abs(h))) * smoothstep(-0.35, 0.0, h);
  let top = mix(vec3f(0.02, 0.03, 0.09), vec3f(0.29, 0.53, 0.86), light);
  var horizon = mix(vec3f(0.07, 0.08, 0.17), vec3f(0.76, 0.87, 0.96), light);
  horizon = mix(horizon, vec3f(0.98, 0.56, 0.36), dusk);
  var sky = mix(top, horizon, pow(uv.y, 1.4));
  // The sun by day, the moon by night, on an arc across the window.
  let along = fract(uniforms.day + 0.5 * step(h, 0.0));
  let disc = vec2f(0.1 + 0.8 * along, 0.7 - 0.6 * sin(along * 3.1415927));
  let d = distance(vec2f(uv.x * aspect, uv.y), vec2f(disc.x * aspect, disc.y));
  let sun = mix(vec3f(1.0, 0.75, 0.45), vec3f(1.0, 0.98, 0.9), light);
  let moon = vec3f(0.85, 0.88, 0.95);
  let body = select(moon, sun, h > 0.0);
  sky += body * (smoothstep(0.03, 0.022, d) + 0.18 * exp(-d * 12.0));
  // Stars, out once the sun is down.
  let cell = floor(vec2f(uv.x * aspect, uv.y) * 90.0);
  let star = step(0.996, hash21(cell)) * (0.6 + 0.4 * sin(nsh.time * 1.5 + hash21(cell + 3.0) * 6.28));
  sky += vec3f(star) * (1.0 - smoothstep(-0.25, 0.05, h)) * (1.0 - uv.y);
  // Clouds drifting, quicker while the agent works.
  let working = clamp(uniforms.activity, 0.0, 1.0) * (1.0 - clamp(uniforms.activity - 1.0, 0.0, 1.0));
  let clouds = smoothstep(0.55, 0.8, fbm(vec2f(uv.x * aspect * 2.0 + nsh.time * (0.01 + 0.03 * working), uv.y * 4.0)));
  sky = mix(sky, mix(vec3f(0.35, 0.36, 0.45), vec3f(1.0), light), 0.45 * clouds * (1.0 - uv.y * 0.5));
  return vec4f(sky * mix(1.0, 0.6, uniforms.dark), 1.0);
}
`;

export const daylight = {
  format: "talari-skin/1",
  id: "daylight",
  name: "Daylight",
  author: "Talari",
  description: "The sky of the hour",
  palette: {
    light: { background: "#f2f5f8", foreground: "#1d2430", primary: "#2c5d93", "muted-foreground": "#5d6878" },
    dark: { background: "#111723", foreground: "#e6ebf2", primary: "#8fb8e8", "muted-foreground": "#8d98a8" },
  },
  background: { kind: "shader", color: "#4a87d6", source: shader, veil: 0.45, frameRate: 24 },
  variants: [
    { when: { day: "evening" }, palette: { light: { primary: "#b5562c" }, dark: { primary: "#f0a070" } } },
    { when: { day: "night" }, palette: { light: { primary: "#4b4f8f" }, dark: { primary: "#c9c3f2" } } },
  ],
};
