// Drift: soft clouds of color drawn from the open conversation's agent, flowing faster while it works.
import { noise, uniforms } from "./wgsl";

const shader = /* wgsl */ `${uniforms}${noise}
fn shade(uv: vec2f) -> vec4f {
  let aspect = nsh.size.x / max(nsh.size.y, 1.0);
  let p = vec2f(uv.x * aspect, uv.y) * 1.3;
  let working = clamp(uniforms.activity, 0.0, 1.0) * (1.0 - clamp(uniforms.activity - 1.0, 0.0, 1.0));
  let t = nsh.time * (0.025 + 0.06 * working);
  let a = uniforms.accent.rgb;
  let b = mix(a, a.brg, 0.55);
  let c = mix(a, a.gbr, 0.55);
  let n1 = fbm(p + vec2f(t, -0.7 * t));
  let n2 = fbm(p * 0.8 - vec2f(0.6 * t, t) + n1);
  var color = mix(a, b, smoothstep(0.3, 0.7, n1));
  color = mix(color, c, 0.7 * smoothstep(0.35, 0.75, n2));
  // Waiting on the user: a slow breath. Failed: the colors drain.
  let waiting = clamp(uniforms.activity - 1.0, 0.0, 1.0) * (1.0 - clamp(uniforms.activity - 2.0, 0.0, 1.0));
  let failed = clamp(uniforms.activity - 2.0, 0.0, 1.0);
  color = color * (1.0 + 0.12 * waiting * sin(nsh.time * 1.6));
  color = mix(color, vec3f(dot(color, vec3f(0.3, 0.59, 0.11))), 0.7 * failed);
  let paper = mix(vec3f(0.96, 0.95, 0.93), vec3f(0.1, 0.1, 0.11), uniforms.dark);
  return vec4f(mix(paper, color, mix(0.7, 0.55, uniforms.dark)), 1.0);
}
`;

export const drift = {
  format: "talari-skin/1",
  id: "drift",
  name: "Drift",
  author: "Talari",
  description: "Clouds in the agent's color",
  palette: {
    light: { background: "#f3f1ee", foreground: "#24221f", primary: "#2b2926", "muted-foreground": "#6f6a63" },
    dark: { background: "#16161a", foreground: "#ecebe8", primary: "#e9e7e3", "muted-foreground": "#9c988f" },
  },
  background: { kind: "shader", color: "#8a86a0", source: shader, veil: 0.5, frameRate: 30 },
};
