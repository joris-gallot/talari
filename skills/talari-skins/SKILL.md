---
name: talari-skins
description: "Theme Talari, the user's Hermes app: colors or a background."
version: 1.6.0
author: Talari
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [Talari, Theme, Skin, Appearance, WGSL, Shader]
    related_skills: []
---

# Talari skins

The user may talk to you in Talari, a desktop app for Hermes. It can take its look from two places:

- **Path A, the Hermes skin**: Talari can follow the skin of the agent whose conversation is open (Settings, Appearance,
  Hermes Skin). Colors only, and they also change the CLI and the other Hermes apps.
- **Path B, a Talari skin**: a `talari-skin/1` JSON written in your reply. Talari shows it as a card with a live
  preview; nothing changes until the user presses Apply (or Save, to keep it for later). Palettes for light and dark, and
  a background: a color, a picture you generate (or an https picture or video), or a WGSL shader, a picture and its
  shader changing with the hour, the season and what you are doing.

Pick path A when the user only wants other colors and is fine with Hermes changing everywhere. Pick path B as soon as
there is a background, motion, a look for Talari alone, or the user asks for a "Talari skin".

## Path A: the Hermes skin

```sh
hermes skin list                                     # * marks the active one
hermes skin use <name>                               # switch skins
hermes skin set <key> <#rrggbb> [--skin <name>]      # one color of the active skin (or of <name>)
```

Keys Talari reads: `background`, `ui_text`, `ui_accent`, `banner_dim`, `ui_ok`, `ui_warn`, `ui_error`. A built-in skin
is forked into `<name>-custom` on the first `set`. For both appearances, edit the yaml in `~/.hermes/skins/` and give
`light_colors` and `dark_colors` maps with the same keys. Talari picks the change up within a second, but only when the
user chose Hermes Skin in Appearance: tell them so.

## Path B: a talari-skin block

Write the skin as a fenced code block whose language is `talari-skin`, with the JSON inside. Write it whole each time:
the user applies the block, not a diff. One block per skin.

````text
```talari-skin
{
  "format": "talari-skin/1",
  "id": "evening-sky",
  "name": "Evening Sky",
  "author": "Hermes",
  "description": "The sky of the hour, darker at night",
  "palette": {
    "light": {
      "background": "#f2f4f8",
      "foreground": "#1b2030",
      "primary": "#3d5fd9",
      "muted-foreground": "#636b80"
    },
    "dark": {
      "background": "#0b0e18",
      "foreground": "#e6e9f2",
      "primary": "#8ea6ff",
      "muted-foreground": "#8b93a8"
    }
  },
  "background": {
    "kind": "shader",
    "color": "#1d2a4a",
    "veil": 0.5,
    "frameRate": 20,
    "source": "struct Uniforms { day: f32, dark: f32 }\n\nfn shade(uv: vec2f) -> vec4f {\n  let sun = sin((uniforms.day - 0.25) * 6.2831853);\n  let high = mix(vec3f(0.05, 0.07, 0.16), vec3f(0.42, 0.66, 0.92), smoothstep(-0.3, 0.6, sun));\n  let glow = 1.0 - smoothstep(0.0, 0.45, abs(sun));\n  let low = mix(high, vec3f(0.98, 0.66, 0.45), glow);\n  let color = mix(high, low, smoothstep(0.25, 1.0, uv.y));\n  return vec4f(mix(color, color * 0.4, uniforms.dark), 1.0);\n}"
  },
  "variants": [
    {
      "when": {
        "day": "night"
      },
      "palette": {
        "dark": {
          "primary": "#c7b8ff"
        }
      }
    }
  ]
}
```
````

### Fields

| Field | What it is |
|---|---|
| `format` | Always `"talari-skin/1"`. |
| `id` | Lowercase letters, digits and dashes, 64 at most. The same id replaces the skin the user kept under it. Not `ciel`, `rivage` or `plume` (shipped). |
| `name` | Shown on the card and in Appearance, 64 characters at most. |
| `author`, `description` | Optional; the description is one short line (200 at most). |
| `palette.light`, `palette.dark` | Colors by name: `background`, `foreground`, `primary`, `muted-foreground`, `destructive`, `success`, `warning`. At least one `background`. Talari derives every other color and moves the ones that would be hard to read; the card says how many it moved. Give both appearances when you can. |
| `background.kind` | `color`, `image`, `video` or `shader`. |
| `background.color` | Drawn under the background, and in its place when it cannot draw. Always give one. |
| `background.src` | An image's absolute path on your machine (what `image_generate` gives), or an image's or a video's `https://` URL. Talari copies them into the skin when the user applies or saves it. |
| `background.source` | A shader's WGSL, as a JSON string (`\n` for line breaks), 64 KB at most. |
| `background.effect` | WGSL drawn over an image (see below). |
| `background.veil` | How much of the palette's background covers it, 0 to 0.9 (Talari's default 0.6). Keep 0.4 or more under text. |
| `background.frameRate` | 1 to 60 (30 by default). A slow drift needs 15 to 20. |
| `background.sprites` | Up to 12 pictures standing on the background, over any kind (see Sprites). A variant's list replaces the skin's; `null` takes them away. |
| `background.halftone` | `true`, or `{ "cell": n }` (2 to 12 points apart, 3.5 by default): Talari draws the whole background, effect and sprites included, as a screen of dots over a pale wash of it on the palette's background. It makes a generated picture read as one designed piece and keeps it behind the text. `null` in a variant turns it off. |
| `background.emblem` | `{ "src": picture, "size": n }` (48 to 320 points, 160 by default): a picture an empty conversation shows above its question, drawn as dots in the palette's foreground, the lighter and more opaque the larger. Give a light shape on a clear or black ground: a symbol, a planet, an animal's head. `null` in a variant takes it away. |
| `background.fade` | `[from, to]`, fractions of the window's height (0 at the top): the background fades into the palette's background from `from` down to `to`, so the composer and the latest messages sit on a calm ground. `[0.3, 0.88]` suits a picture with its sky on top. |
| `variants` | Up to 32 `{ "when": {...}, "palette": {...}, "background": {...} }`, laid over the skin in order when every key of `when` matches: `day` (`night`, `morning`, `day`, `evening`), `season` (`spring`, `summer`, `autumn`, `winter`), `activity` (`idle`, `working`, `waiting`, `failed`), `appearance` (`light`, `dark`). They give only what changes. |

The whole JSON stays under 256 KB.

### Pictures

A picture is what makes a skin feel like a place. When you have the `image_generate` tool, draw the background
yourself rather than writing a shader alone:

1. Generate it with `aspect_ratio: "landscape"`. Describe one scene in one style ("pixel art", "watercolor", "isometric
   diorama"...), with a calm, even area in the middle where the conversation's text sits, and no text or logo in it.
2. Put the `image` it returns (a path or an `https://` URL) as `background.src`, with `kind: "image"`, a `color` taken
   from the picture, and a `veil` of 0.4 to 0.6. Or, for the cleanest look, `halftone: true` and `fade: [0.3, 0.88]`
   with a `veil` of 0 to 0.1: the dots and the fade keep the text readable on their own. A painted scene with a rich
   sky (clouds, light) suits them best, its subject high in the picture.
3. For a skin that changes with the hour or the season, generate one picture per moment, the same scene each time:
   when the image model can edit, pass the first picture as `image_url` and ask for the same scene at night, in snow...
   Each variant then gives only its `background.src` (and its colors). Four pictures at most: day, evening, night,
   and a winter one are plenty.
4. Bring it to life with an `effect` over it (see the last example under Shaders): falling snow or petals, fireflies,
   water shimmering, windows glowing while you work.

Pictures on your machine must stay where they are until the user applies the skin: Talari reads them then, through the
gateway. Generated pictures are large: do not send more than the skin shows.

### Sprites

Sprites are small pictures living on the background: a cat asleep on the dune, a bird floating in the sky, a fox walking
along the shore while you work. Talari moves them; you only place them.

```json
"sprites": [
  { "src": "/root/.hermes/cache/images/fox.png", "at": [0.7, 0.86], "size": 0.1, "walk": { "to": [0.92, 0.86], "seconds": 18 }, "key": "#ff00ff" },
  { "src": "/root/.hermes/cache/images/heron.png", "at": [0.82, 0.32], "size": 0.07, "motion": "float", "key": "#ff00ff" }
]
```

| Field | What it is |
|---|---|
| `src` | A picture, as `background.src` is: its path on your machine, or an `https://` URL. |
| `at` | Where its feet stand (the middle of its bottom edge), `[x, y]` in the window, 0 to 1 from the top left. |
| `size` | Its height, a fraction of the window's: 0.02 to 0.6 (0.15 by default). 0.06 to 0.12 suits most. |
| `motion` | How it moves where it stands: `none` (default), `bob` (a little hop), `float` (rises and sinks slowly), `sway` (leans from its feet, for grass and trees), `breathe` (swells a little, for something asleep). |
| `walk` | `{ "to": [x, y], "seconds": n }`: back and forth between `at` and `to`, `n` seconds each way (2 to 600), turned to face the way it goes. Draw it facing right. |
| `key` | The color of its picture's flat background, which Talari makes clear. |
| `frames`, `fps` | A picture holding `frames` drawings side by side (1 to 32, 1 by default), played `fps` a second (1 to 24, 8 by default). |
| `pixelated` | `true` keeps pixel art sharp. |

To draw one with `image_generate`: one subject, whole, seen from the side facing right, centered, in the background's
style, on a flat pure magenta background (`#ff00ff`) with no shadow and no magenta or pink in the subject, with
`aspect_ratio: "square"`; then give `"key": "#ff00ff"`. Image models rarely draw the same character twice in a row: give
one picture a `motion` or a `walk` rather than `frames`, unless the user gave you a sheet of frames.

Place them where the conversation is not: the sidebar covers the left quarter of the window and the text runs down its
middle, so keep sprites to the right side, the sky and the ground line of the picture (`y` 0.8 to 0.9). Three or four
are plenty. A variant by `activity` can change them: the fox asleep (`breathe`) while you wait, walking while you work.

### Shaders

A shader is WGSL with `fn shade(uv: vec2f) -> vec4f`: the color of each point, `uv` from 0,0 at the top left to 1,1 at
the bottom right, straight sRGB. It reads:

- `nsh.time` (seconds), `nsh.size` (points), `nsh.scale` (pixels per point);
- the members of its `struct Uniforms`, as `uniforms.<name>`. Declare only those you use, any of:
  - `day: f32`, 0 to 1 over the local day (0.5 is noon);
  - `season: f32`, 0 to 4 from the start of spring (the hemisphere is taken care of);
  - `activity: f32`, 0 idle, 1 working, 2 waiting on the user, 3 failed, easing between them;
  - `dark: f32`, 1 in the dark appearance, else 0;
  - `accent: vec4f`, the color of the agent whose conversation is open;
  - `pointer: vec2f`, where the pointer is over the window, in `uv`'s terms (it eases after it, and stays where it left);
  - `typing: f32`, 0 to 1: rises while the user types a message, falls back once they stop;
  - `speaking: f32`, 0 to 1: rises while your reply comes in, falls back once it is done;
  - `done: f32`, jumps to 1 as your reply ends, and falls back to 0 over about two seconds;
  - `busy_time: f32`, seconds, a clock that runs only while you work and stands still otherwise.

  `pointer`, `typing`, `speaking`, `done` and `busy_time` are for the window's background: previews read them at rest
  (the pointer in the middle, the others 0). Use them as a nudge, never as a flash: the user reads over it.

To move faster while you work, add `busy_time` to the time, never multiply `nsh.time` by a value that changes:
`nsh.time * 0.04 + uniforms.busy_time * 0.08` speeds up and slows down smoothly, where `nsh.time * (0.04 + 0.08 * x)`
jumps the whole picture each time `x` moves.

It is drawn at half resolution and stops while Talari is not in front and under Reduce Motion: keep it calm, a background
under text, not a show. No loops over more than a few dozen steps. Talari compiles every shader and effect of the skin,
its variants' too, as the card shows: if one does not compile (or the GPU refuses it), the card says which, with the line
and column in its WGSL and the compiler's message, and the user can ask you for a fix: send the whole block again.

Northern lights, faster while you work:

```wgsl
struct Uniforms { busy_time: f32, dark: f32 }

fn shade(uv: vec2f) -> vec4f {
  let t = nsh.time * 0.04 + uniforms.busy_time * 0.08;
  var color = mix(vec3f(0.94, 0.96, 0.97), vec3f(0.03, 0.05, 0.09), uniforms.dark);
  for (var i = 0; i < 3; i++) {
    let f = f32(i);
    let crest = 0.3 + 0.12 * f + 0.07 * sin(uv.x * (3.0 + f) + t * (1.0 + 0.4 * f) + f * 2.1);
    let band = exp(-pow((uv.y - crest) * 8.0, 2.0)) * (1.0 - 0.5 * uv.y);
    color = mix(color, mix(vec3f(0.2, 0.85, 0.6), vec3f(0.45, 0.5, 1.0), f * 0.5), 0.5 * band);
  }
  return vec4f(color, 1.0);
}
```

The sky of the hour (`day`), dimmer in the dark appearance:

```wgsl
struct Uniforms { day: f32, dark: f32 }

fn shade(uv: vec2f) -> vec4f {
  let sun = sin((uniforms.day - 0.25) * 6.2831853);
  let high = mix(vec3f(0.05, 0.07, 0.16), vec3f(0.42, 0.66, 0.92), smoothstep(-0.3, 0.6, sun));
  let glow = 1.0 - smoothstep(0.0, 0.45, abs(sun));
  let low = mix(high, vec3f(0.98, 0.66, 0.45), glow);
  let color = mix(high, low, smoothstep(0.25, 1.0, uv.y));
  return vec4f(mix(color, color * 0.4, uniforms.dark), 1.0);
}
```

A glow in the agent's color, breathing faster while it works:

```wgsl
struct Uniforms { accent: vec4f, busy_time: f32, dark: f32 }

fn shade(uv: vec2f) -> vec4f {
  let aspect = nsh.size.x / max(nsh.size.y, 1.0);
  let p = (uv - vec2f(0.5, 1.0)) * vec2f(aspect, 1.0);
  let pulse = 0.5 + 0.5 * sin(nsh.time * 0.5 + uniforms.busy_time * 1.5);
  let light = exp(-dot(p, p) * (2.4 - 0.6 * pulse));
  let paper = mix(vec3f(0.97, 0.96, 0.95), vec3f(0.07, 0.07, 0.08), uniforms.dark);
  return vec4f(mix(paper, uniforms.accent.rgb, 0.65 * light), 1.0);
}
```

A lantern following the pointer, waves while you reply, a ring opening as you finish:

```wgsl
struct Uniforms { pointer: vec2f, typing: f32, speaking: f32, done: f32, dark: f32 }

fn shade(uv: vec2f) -> vec4f {
  let aspect = nsh.size.x / max(nsh.size.y, 1.0);
  let paper = mix(vec3f(0.96, 0.95, 0.93), vec3f(0.05, 0.06, 0.09), uniforms.dark);
  let warm = vec3f(1.0, 0.68, 0.36);
  // A lantern where the pointer is, brighter while the user types.
  let d = (uv - uniforms.pointer) * vec2f(aspect, 1.0);
  let lantern = exp(-dot(d, d) * 16.0) * (0.3 + 0.25 * uniforms.typing);
  // Waves along the bottom, rising while the reply comes in.
  let wave = 0.5 + 0.5 * sin(uv.x * 14.0 - nsh.time * 1.5);
  let tide = smoothstep(0.6, 1.0, uv.y) * wave * (0.1 + 0.4 * uniforms.speaking);
  // A ring opening from the middle as a reply ends.
  let c = (uv - vec2f(0.5)) * vec2f(aspect, 1.0);
  let ring = exp(-pow((length(c) - (1.0 - uniforms.done) * 0.8) * 12.0, 2.0)) * uniforms.done;
  return vec4f(mix(paper, warm, clamp(lantern + tide + 0.5 * ring, 0.0, 0.8)), 1.0);
}
```

Over a picture (`kind: "image"` with `src` and `effect`), `sample_content(uv)` reads the picture:

```wgsl
struct Uniforms { activity: f32 }

fn shade(uv: vec2f) -> vec4f {
  let working = clamp(uniforms.activity, 0.0, 1.0);
  let wave = sin(uv.y * 120.0 + nsh.time * 2.0) * 0.002 * working;
  return sample_content(uv + vec2f(wave, 0.0));
}
```

Snow falling over a picture, a little faster while you work (change the color and the drift for petals or embers):

```wgsl
struct Uniforms { busy_time: f32 }

fn hash(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}

fn shade(uv: vec2f) -> vec4f {
  var color = sample_content(uv).rgb;
  let aspect = nsh.size.x / max(nsh.size.y, 1.0);
  let fall = nsh.time * 0.6 + uniforms.busy_time * 0.4;
  for (var layer = 0; layer < 3; layer++) {
    let depth = 1.0 + f32(layer);
    let scale = 24.0 * depth;
    let flake_uv = vec2f(uv.x * aspect * scale + sin(nsh.time * 0.4 + uv.y * 5.0 + depth) * 0.8, uv.y * scale - fall * scale * 0.05);
    let cell = floor(flake_uv);
    let flake = step(0.93, hash(cell + depth * 17.0)) * smoothstep(0.25, 0.05, distance(fract(flake_uv), vec2f(0.5)));
    color = mix(color, vec3f(1.0), flake * (0.9 - 0.2 * depth / 3.0));
  }
  return vec4f(color, 1.0);
}
```

## Limits

- Talari never applies a skin by itself: say that the card's Apply does it, and Save keeps it for later.
- No `assets/` paths in a reply: pictures (sprites' too) are paths on your machine or https links, videos https links. A skin with its
  own files is a `.talari-skin` file the user adds in Settings, not something you can send.
- Keep text readable: a busy or bright background needs a higher veil, and the palette's background should match the
  background's mood.
