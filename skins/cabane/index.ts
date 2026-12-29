// Cabane: a cabin by a lake, painted, from morning to night and through the winter; a duck on the water, a robin
// on the roof, the windows glowing and the chimney smoking while the agent works.
import day from "./day.webp";
import evening from "./evening.webp";
import night from "./night.webp";
import winterDay from "./winter-day.webp";
import winterEvening from "./winter-evening.webp";
import winterNight from "./winter-night.webp";
import duck from "./duck.webp";
import robin from "./robin.webp";
import { shipped } from "../shipped";

const effect = /* wgsl */ `struct Uniforms { activity: f32, busy_time: f32 }

const IA: f32 = 1.7777778;

fn hash(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}

// Window uv -> picture uv (the picture covers the window).
fn pic_uv(uv: vec2f) -> vec2f {
  let aw = nsh.size.x / max(nsh.size.y, 1.0);
  let k = vec2f(min(1.0, aw / IA), min(1.0, IA / aw));
  return vec2f(0.5) + (uv - vec2f(0.5)) * k;
}

// x: inside the window pane, y: halo around it.
fn window_light(p: vec2f, c: vec2f, h: vec2f) -> vec2f {
  let d = abs(p - c) * vec2f(IA, 1.0) - h * vec2f(IA, 1.0);
  let dist = length(max(d, vec2f(0.0)));
  let inner = 1.0 - smoothstep(0.0, 0.005, dist);
  let halo = exp(-dist * dist / 0.0009);
  return vec2f(inner, halo);
}

fn cabin(uv: vec2f) -> vec3f {
  var color = sample_content(uv).rgb;
  let p = pic_uv(uv);
  let work = clamp(1.0 - abs(uniforms.activity - 1.0), 0.0, 1.0);
  let sky = dot(sample_content(vec2f(0.45, 0.2)).rgb, vec3f(0.299, 0.587, 0.114));
  let dim = 1.0 - clamp(sky, 0.0, 1.0);
  let clock = nsh.time * 0.5 + uniforms.busy_time * 1.2;

  // Windows glow a little more while working.
  let a = window_light(p, vec2f(0.7133, 0.6056), vec2f(0.0117, 0.036));
  let b = window_light(p, vec2f(0.7746, 0.6028), vec2f(0.0129, 0.036));
  let breathe = 0.88 + 0.12 * sin(clock + 1.3);
  let pane = clamp(a.x + b.x, 0.0, 1.0);
  let halo = max(a.y, b.y);
  let warm = vec3f(1.0, 0.74, 0.38);
  color = mix(color, vec3f(1.0, 0.8, 0.45), pane * work * 0.42 * breathe);
  color += warm * halo * (0.07 + 0.20 * dim) * work * breathe;

  // Light smoke rising from the chimney.
  let t = nsh.time * 0.04 + uniforms.busy_time * 0.05;
  let chim = vec2f(0.849, 0.354);
  var smoke = 0.0;
  for (var i = 0; i < 6; i++) {
    let f = f32(i);
    let phase = t + f / 6.0;
    let age = fract(phase);
    let seed = hash(vec2f(floor(phase), f));
    let center = chim + vec2f((seed - 0.5) * 0.012 + sin(age * 4.5 + seed * 6.28) * 0.010 * age + 0.045 * age, -0.20 * age);
    let r = 0.007 + 0.026 * age;
    let d = (p - center) * vec2f(IA, 1.0);
    smoke += exp(-dot(d, d) / (r * r)) * smoothstep(0.0, 0.1, age) * (1.0 - age);
  }
  let local = dot(color, vec3f(0.299, 0.587, 0.114));
  let smoke_color = mix(vec3f(0.88, 0.88, 0.89), vec3f(0.50, 0.55, 0.66), max(dim, smoothstep(0.5, 0.75, local)));
  color = mix(color, smoke_color, clamp(smoke * 0.85, 0.0, 0.62) * work);
  return color;
}

fn shade(uv: vec2f) -> vec4f {
  return vec4f(cabin(uv), 1.0);
}
`;

const winterEffect = /* wgsl */ `struct Uniforms { activity: f32, busy_time: f32 }

const IA: f32 = 1.7777778;

fn hash(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}

// Window uv -> picture uv (the picture covers the window).
fn pic_uv(uv: vec2f) -> vec2f {
  let aw = nsh.size.x / max(nsh.size.y, 1.0);
  let k = vec2f(min(1.0, aw / IA), min(1.0, IA / aw));
  return vec2f(0.5) + (uv - vec2f(0.5)) * k;
}

// x: inside the window pane, y: halo around it.
fn window_light(p: vec2f, c: vec2f, h: vec2f) -> vec2f {
  let d = abs(p - c) * vec2f(IA, 1.0) - h * vec2f(IA, 1.0);
  let dist = length(max(d, vec2f(0.0)));
  let inner = 1.0 - smoothstep(0.0, 0.005, dist);
  let halo = exp(-dist * dist / 0.0009);
  return vec2f(inner, halo);
}

fn cabin(uv: vec2f) -> vec3f {
  var color = sample_content(uv).rgb;
  let p = pic_uv(uv);
  let work = clamp(1.0 - abs(uniforms.activity - 1.0), 0.0, 1.0);
  let sky = dot(sample_content(vec2f(0.45, 0.2)).rgb, vec3f(0.299, 0.587, 0.114));
  let dim = 1.0 - clamp(sky, 0.0, 1.0);
  let clock = nsh.time * 0.5 + uniforms.busy_time * 1.2;

  // Windows glow a little more while working.
  let a = window_light(p, vec2f(0.7133, 0.6056), vec2f(0.0117, 0.036));
  let b = window_light(p, vec2f(0.7746, 0.6028), vec2f(0.0129, 0.036));
  let breathe = 0.88 + 0.12 * sin(clock + 1.3);
  let pane = clamp(a.x + b.x, 0.0, 1.0);
  let halo = max(a.y, b.y);
  let warm = vec3f(1.0, 0.74, 0.38);
  color = mix(color, vec3f(1.0, 0.8, 0.45), pane * work * 0.42 * breathe);
  color += warm * halo * (0.07 + 0.20 * dim) * work * breathe;

  // Light smoke rising from the chimney.
  let t = nsh.time * 0.04 + uniforms.busy_time * 0.05;
  let chim = vec2f(0.849, 0.354);
  var smoke = 0.0;
  for (var i = 0; i < 6; i++) {
    let f = f32(i);
    let phase = t + f / 6.0;
    let age = fract(phase);
    let seed = hash(vec2f(floor(phase), f));
    let center = chim + vec2f((seed - 0.5) * 0.012 + sin(age * 4.5 + seed * 6.28) * 0.010 * age + 0.045 * age, -0.20 * age);
    let r = 0.007 + 0.026 * age;
    let d = (p - center) * vec2f(IA, 1.0);
    smoke += exp(-dot(d, d) / (r * r)) * smoothstep(0.0, 0.1, age) * (1.0 - age);
  }
  let local = dot(color, vec3f(0.299, 0.587, 0.114));
  let smoke_color = mix(vec3f(0.88, 0.88, 0.89), vec3f(0.50, 0.55, 0.66), max(dim, smoothstep(0.5, 0.75, local)));
  color = mix(color, smoke_color, clamp(smoke * 0.85, 0.0, 0.62) * work);
  return color;
}

fn shade(uv: vec2f) -> vec4f {
  var color = cabin(uv);
  let lum = dot(color, vec3f(0.299, 0.587, 0.114));
  let flake_color = mix(vec3f(1.0), vec3f(0.72, 0.81, 0.92), smoothstep(0.6, 0.85, lum));
  let aspect = nsh.size.x / max(nsh.size.y, 1.0);
  let fall = nsh.time * 0.5 + uniforms.busy_time * 0.3;
  for (var layer = 0; layer < 3; layer++) {
    let depth = 1.0 + f32(layer);
    let scale = 22.0 * depth;
    let flake_uv = vec2f(uv.x * aspect * scale + sin(nsh.time * 0.35 + uv.y * 4.0 + depth * 2.0) * 0.9, uv.y * scale - fall * scale * 0.045);
    let cell = floor(flake_uv);
    let jitter = vec2f(hash(cell + depth * 3.1), hash(cell + depth * 9.7)) * 0.5 + 0.25;
    let flake = step(0.9, hash(cell + depth * 17.0)) * smoothstep(0.22, 0.04, distance(fract(flake_uv), jitter));
    color = mix(color, flake_color, flake * (0.9 - 0.15 * depth));
  }
  return vec4f(color, 1.0);
}
`;

export const cabane = shipped(
  {
    format: "talari-skin/1",
    id: "cabane",
    name: "Cabane",
    author: "Talari",
    description: "A cabin by a lake, from morning to night and through the winter",
    palette: {
      light: {
        background: "#f2f5f3",
        foreground: "#18262a",
        primary: "#3f6f5c",
        "muted-foreground": "#4b5c5e",
        destructive: "#b4472f",
        success: "#3f8a5a",
        warning: "#a77a22",
      },
      dark: {
        background: "#0e1716",
        foreground: "#eef3ee",
        primary: "#9ccbb0",
        "muted-foreground": "#b2bfb8",
        destructive: "#e0705a",
        success: "#6fb58a",
        warning: "#e0b050",
      },
    },
    background: {
      kind: "image",
      src: "assets/day.webp",
      color: "#9ba599",
      veil: 0.55,
      frameRate: 20,
      effect: effect,
      sprites: [
        { src: "assets/duck.webp", at: [0.42, 0.88], size: 0.06, walk: { to: [0.58, 0.88], seconds: 60 } },
        { src: "assets/robin.webp", at: [0.785, 0.446], size: 0.06, motion: "bob" },
      ],
    },
    variants: [
      {
        when: { day: "evening" },
        palette: {
          light: { background: "#faf1e6", foreground: "#2e1f19", primary: "#b5622a", "muted-foreground": "#66503f" },
          dark: { background: "#150f12", foreground: "#f8ece0", primary: "#f2a04a", "muted-foreground": "#bfa99c" },
        },
        background: { src: "assets/evening.webp", color: "#b68656" },
      },
      {
        when: { day: "night" },
        palette: {
          light: { background: "#eef2fa", foreground: "#141c30", primary: "#3c5a99", "muted-foreground": "#3d485f" },
          dark: { background: "#070d1c", foreground: "#eaeef6", primary: "#f2b660", "muted-foreground": "#a4afc6" },
        },
        background: { src: "assets/night.webp", color: "#13375b" },
      },
      {
        when: { season: "winter" },
        palette: {
          light: { background: "#f1f5f9", foreground: "#1c2a36", primary: "#4a7699", "muted-foreground": "#4c5c6c" },
          dark: { background: "#0e151f", foreground: "#eef3f8", primary: "#9cc4e4", "muted-foreground": "#a6b4c4" },
        },
        background: {
          src: "assets/winter-day.webp",
          color: "#aab6b9",
          effect: winterEffect,
          sprites: [{ src: "assets/robin.webp", at: [0.785, 0.446], size: 0.06, motion: "bob" }],
        },
      },
      {
        when: { season: "winter", day: "evening" },
        palette: {
          light: { background: "#f8eff3", foreground: "#2b2032", primary: "#8a5a82", "muted-foreground": "#5a4c62" },
          dark: { background: "#170f1d", foreground: "#f7ecf2", primary: "#f0a47a", "muted-foreground": "#c0aab8" },
        },
        background: { src: "assets/winter-evening.webp", color: "#997981" },
      },
      {
        when: { season: "winter", day: "night" },
        palette: {
          light: { background: "#edf3fa", foreground: "#101c30", primary: "#35629a", "muted-foreground": "#3b4b64" },
          dark: { background: "#08101e", foreground: "#e9f1fa", primary: "#f2b860", "muted-foreground": "#aab9ce" },
        },
        background: { src: "assets/winter-night.webp", color: "#1b4472" },
      },
    ],
  },
  { "day.webp": day, "evening.webp": evening, "night.webp": night, "winter-day.webp": winterDay, "winter-evening.webp": winterEvening, "winter-night.webp": winterNight, "duck.webp": duck, "robin.webp": robin },
);
