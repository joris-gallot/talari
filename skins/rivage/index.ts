// Rivage: a lighthouse on a pixel art coast, from morning to night, drawn as dots fading into the palette's
// background; its sea glints, and its beam turns at night.
import day from "./day.webp";
import morning from "./morning.webp";
import evening from "./evening.webp";
import night from "./night.webp";
import { shipped } from "../shipped";

const effect = /* wgsl */ `struct Uniforms { busy_time: f32 }

fn hash(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}

fn crop_k() -> vec2f {
  let aw = nsh.size.x / max(nsh.size.y, 1.0);
  return vec2f(min(1.0, aw / (16.0 / 9.0)), min(1.0, (16.0 / 9.0) / aw));
}

fn shade(uv: vec2f) -> vec4f {
  var color = sample_content(uv).rgb;
  let k = crop_k();
  let p = vec2f(0.5) + (uv - vec2f(0.5)) * k;
  let wide = vec2f(16.0 / 9.0, 1.0);

  // Night when the picture's own sky is dark (works whatever picture is shown).
  let sky_hi = sample_content(vec2f(0.5) + (vec2f(0.4, 0.15) - vec2f(0.5)) / k).rgb;
  let night = smoothstep(0.2, 0.11, dot(sky_hi, vec3f(0.299, 0.587, 0.114)));
  let sky_lo = sample_content(vec2f(0.5) + (vec2f(0.45, 0.72) - vec2f(0.5)) / k).rgb;

  // Sea shimmer: soft glints on a pixel grid, each fading in and out on its own phase.
  let t = nsh.time * 0.7 + uniforms.busy_time * 0.4;
  let sea = smoothstep(0.775, 0.79, p.y) * (1.0 - smoothstep(0.84, 0.865, p.y) * 0.0);
  let harbor = step(0.54, p.x) * (1.0 - smoothstep(0.855, 0.875, p.y));
  let grid = vec2f(p.x * 160.0, p.y * 180.0);
  let cell = floor(grid);
  let h = hash(cell);
  let col_bias = exp(-pow((p.x - 0.27) / 0.14, 2.0));
  let keep = step(0.935 - 0.05 * col_bias, h);
  let pulse = pow(0.5 + 0.5 * sin(t * (0.8 + 0.6 * hash(cell + 3.1)) + h * 80.0), 3.0);
  let local = abs(fract(grid) - vec2f(0.5));
  let glint = keep * pulse * step(local.x, 0.5) * step(local.y, 0.34);
  let pale = mix(sky_lo, vec3f(1.0), 0.55);
  color = mix(color, pale, glint * sea * (1.0 - harbor) * mix(0.6, 0.4, night));

  // Lighthouse beam at night, turning slowly: it reaches out to one side, then the other.
  let lamp = vec2f(0.84, 0.315);
  let ps = (floor(p * vec2f(320.0, 180.0)) + vec2f(0.5)) / vec2f(320.0, 180.0);
  let q = (ps - lamp) * wide;
  let ph = nsh.time * 0.3 + uniforms.busy_time * 0.15;
  let c = cos(ph);
  let s = sin(ph);
  let dir = normalize(vec2f(c, 0.16 * s - 0.02));
  let along = dot(q, dir);
  let perp = dot(q, vec2f(-dir.y, dir.x));
  let half_w = 0.008 + 0.05 * along;
  let ray = exp(-pow(perp / half_w, 2.0)) * smoothstep(0.0, 0.05, along) * exp(-along * 1.9);
  let sky_only = 1.0 - smoothstep(0.73, 0.77, ps.y);
  let level = floor(ray * pow(abs(c), 0.6) * sky_only * 5.0) / 5.0;
  let warm = vec3f(1.0, 0.92, 0.6);
  color = color + warm * level * 0.34 * night;

  // Lantern glow, a little stronger when the beam faces us.
  let r = length((p - lamp) * wide);
  let glow = exp(-r * r / 0.0008) * (0.3 + 0.25 * (1.0 - abs(c)));
  color = color + warm * glow * night;
  return vec4f(clamp(color, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

export const rivage = shipped(
  {
    format: "talari-skin/1",
    id: "rivage",
    name: "Rivage",
    author: "Talari",
    description: "A lighthouse on a pixel art coast, from morning to night",
    palette: {
      light: { background: "#eaf3fb", foreground: "#12304d", primary: "#c4382f", "muted-foreground": "#587089" },
      dark: { background: "#0a1230", foreground: "#e4ebf7", primary: "#ffc857", "muted-foreground": "#8c9ac0" },
    },
    background: {
      kind: "image",
      src: "assets/day.webp",
      color: "#2aa8ea",
      veil: 0,
      frameRate: 20,
      effect: effect,
      halftone: true,
      fade: [0.3, 0.88],
    },
    variants: [
      {
        when: { day: "morning" },
        palette: { light: { background: "#f1f1f6", primary: "#b8474a" }, dark: { background: "#1a2238" } },
        background: { src: "assets/morning.webp", color: "#c5cbdc" },
      },
      {
        when: { day: "evening" },
        palette: {
          light: { background: "#fcefe4", foreground: "#3a1c33", primary: "#d2541f", "muted-foreground": "#85606a" },
          dark: { background: "#1f1330", primary: "#ff9a4d" },
        },
        background: { src: "assets/evening.webp", color: "#d8683a" },
      },
      { when: { day: "night" }, background: { src: "assets/night.webp", color: "#0a1230" } },
    ],
  },
  { "day.webp": day, "morning.webp": morning, "evening.webp": evening, "night.webp": night },
);
