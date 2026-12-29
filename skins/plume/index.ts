// Plume: a calm ground with a glow in the agent's color drawn as dots, drifting faster while it works, and Talari's
// wing as the emblem of an empty conversation.
import wing from "./wing.webp";
import { shipped } from "../shipped";

const glow = /* wgsl */ `struct Uniforms { accent: vec4f, dark: f32, busy_time: f32 }

fn shade(uv: vec2f) -> vec4f {
  let aspect = nsh.size.x / max(nsh.size.y, 1.0);
  let ground = mix(vec3f(0.957, 0.953, 0.945), vec3f(0.055, 0.055, 0.067), uniforms.dark);
  let t = nsh.time * 0.05 + uniforms.busy_time * 0.12;
  let p = vec2f(uv.x * aspect, uv.y);
  let high = vec2f((0.62 + 0.08 * sin(t)) * aspect, 0.2 + 0.05 * cos(t * 1.3));
  let low = vec2f((0.86 + 0.06 * cos(t * 0.8)) * aspect, 0.58 + 0.06 * sin(t * 1.1));
  let glow = exp(-pow(distance(p, high) / 0.42, 2.0)) * 0.9 + exp(-pow(distance(p, low) / 0.3, 2.0)) * 0.5;
  return vec4f(mix(ground, uniforms.accent.rgb, glow * mix(0.5, 0.7, uniforms.dark)), 1.0);
}
`;

export const plume = shipped(
  {
    format: "talari-skin/1",
    id: "plume",
    name: "Plume",
    author: "Talari",
    description: "A glow in the agent's color, drawn in dots",
    palette: {
      light: { background: "#f4f3f1", foreground: "#1d1c22", primary: "#1d1c22", "muted-foreground": "#6b6975" },
      dark: { background: "#0e0e11", foreground: "#ecebef", primary: "#ecebef", "muted-foreground": "#8e8c99" },
    },
    background: {
      kind: "shader",
      color: "#0e0e11",
      source: glow,
      frameRate: 20,
      veil: 0,
      halftone: true,
      fade: [0.35, 0.95],
      emblem: { src: "assets/wing.webp", size: 140 },
    },
  },
  { "wing.webp": wing },
);
