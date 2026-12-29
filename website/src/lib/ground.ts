// The hero's ground, drawn as Talari draws a skin's background (skins/wgsl.ts `treatment`): the picture through dots
// that fade into the palette's background, Plume's glow through the same dots, or Talari's own quiet corners.
import type { Ground } from './themes'

const vertex = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }`

const fragment = `#version 300 es
precision highp float;
uniform sampler2D picture_tex;
uniform vec2 size;
uniform vec2 picture_size;
uniform vec3 paper;
uniform vec3 ink;
uniform vec3 accent;
uniform float cell;
uniform vec4 fade_range;
uniform int mode;
uniform float dark;
uniform float time;
out vec4 color;

vec3 picture(vec2 pt) {
  float s = max(size.x / picture_size.x, size.y / picture_size.y);
  vec2 shown = picture_size * s;
  return texture(picture_tex, (pt - (size - shown) * 0.5) / shown).rgb;
}

// Plume's glow (skins/plume): two soft lights drifting in the agent's color.
vec3 glow(vec2 pt) {
  vec2 uv = pt / size;
  float aspect = size.x / max(size.y, 1.0);
  float t = time * 0.05;
  vec2 p = vec2(uv.x * aspect, uv.y);
  vec2 high = vec2((0.62 + 0.08 * sin(t)) * aspect, 0.2 + 0.05 * cos(t * 1.3));
  vec2 low = vec2((0.86 + 0.06 * cos(t * 0.8)) * aspect, 0.58 + 0.06 * sin(t * 1.1));
  float g = exp(-pow(distance(p, high) / 0.42, 2.0)) * 0.9 + exp(-pow(distance(p, low) / 0.3, 2.0)) * 0.5;
  return mix(paper, accent, g * mix(0.5, 0.7, dark));
}

vec3 source(vec2 pt) { return mode == 0 ? picture(pt) : glow(pt); }

float corners(vec2 uv) {
  float r = max(size.x, size.y);
  vec2 p = uv * size;
  float a = exp(-dot(p, p) / pow(0.36 * r, 2.0));
  float b = exp(-dot(p - size, p - size) / pow(0.4 * r, 2.0)) * 0.9;
  float c = exp(-dot(p - vec2(size.x, 0.0), p - vec2(size.x, 0.0)) / pow(0.24 * r, 2.0)) * 0.5;
  return clamp(a + b + c, 0.0, 1.0);
}

void main() {
  vec2 pt = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec2 uv = pt / size;
  vec2 center = (floor(pt / cell) + 0.5) * cell;
  float d = length(pt - center);
  if (mode == 2) {
    float radius = 0.34 * cell * sqrt(corners(center / size));
    float dot_mask = 1.0 - smoothstep(radius - 0.5, radius + 0.5, d);
    color = vec4(mix(paper, ink, 0.1 * dot_mask), 1.0);
    return;
  }
  // Paper under the headline, the picture around the window, paper again below it.
  float fade = max(1.0 - smoothstep(fade_range.x, fade_range.y, uv.y), smoothstep(fade_range.z, fade_range.w, uv.y));
  vec3 here = source(pt);
  float tame = dot(paper, vec3(0.299, 0.587, 0.114)) < 0.5 ? 0.55 : 0.82;
  vec3 dotted = mix(paper, source(center), tame);
  vec3 wash = mix(paper, mix(paper, here, tame), 0.42 * pow(1.0 - fade, 1.6));
  float strength = clamp(distance(dotted, paper) * 0.9, 0.0, 1.0);
  float radius = 0.56 * cell * sqrt((1.0 - fade) * mix(0.15, 1.0, strength));
  float dot_mask = 1.0 - smoothstep(radius - 0.7, radius + 0.7, d);
  color = vec4(mix(wash, dotted, dot_mask), 1.0);
}`

const modes: Record<Ground['kind'], number> = { picture: 0, glow: 1, corners: 2 }

export interface GroundLook {
  ground: Ground
  paper: string
  ink: string
  accent: string
  dark: boolean
}

/** A color as the page computes it (hex, oklch, ...) in linear 0 to 1 sRGB channels, read through a canvas. */
function rgb(color: string): [number, number, number] {
  const probe = document.createElement('canvas').getContext('2d')!
  probe.fillStyle = color
  probe.fillRect(0, 0, 1, 1)
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data
  return [r! / 255, g! / 255, b! / 255]
}

/**
 * `copy` stays on the bare background; the picture shows behind `stage`, from just under its top to its lower part.
 */
export function drawGround(canvas: HTMLCanvasElement, copy: Element, stage: Element) {
  const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: false })
  if (!gl)
    return null
  const program = gl.createProgram()!
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const corner = gl.getAttribLocation(program, 'corner')
  gl.enableVertexAttribArray(corner)
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]))
  const at = (name: string) => gl.getUniformLocation(program, name)

  let look: GroundLook | null = null
  let pictureSize: [number, number] = [1, 1]
  let frame = 0
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const started = performance.now()

  // As fractions of the canvas' height: the picture fades in from the copy's end to a quarter down the stage, and out
  // over its last fifth, leaving the picker under it on the bare background.
  function fadeRange(): [number, number, number, number] {
    const area = canvas.getBoundingClientRect()
    const text = copy.getBoundingClientRect()
    const poster = stage.getBoundingClientRect()
    const share = (y: number) => Math.min(Math.max((y - area.top) / area.height, 0), 1)
    return [share(text.bottom + 8), share(poster.top + poster.height * 0.25), share(poster.bottom - poster.height * 0.2), share(poster.bottom + 24)]
  }

  function render() {
    if (!look)
      return
    const scale = devicePixelRatio || 1
    const width = Math.round(canvas.clientWidth * scale)
    const height = Math.round(canvas.clientHeight * scale)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    gl!.viewport(0, 0, width, height)
    gl!.uniform2f(at('size'), width, height)
    gl!.uniform2f(at('picture_size'), ...pictureSize)
    gl!.uniform3f(at('paper'), ...rgb(look.paper))
    gl!.uniform3f(at('ink'), ...rgb(look.ink))
    gl!.uniform3f(at('accent'), ...rgb(look.accent))
    // Talari's 3.5 point dots, a little larger on a wide page.
    gl!.uniform1f(at('cell'), 4 * scale)
    gl!.uniform4f(at('fade_range'), ...fadeRange())
    gl!.uniform1i(at('mode'), modes[look.ground.kind])
    gl!.uniform1f(at('dark'), look.dark ? 1 : 0)
    gl!.uniform1f(at('time'), (performance.now() - started) / 1000)
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4)
  }

  // Only the glow moves, at a calm frame rate, and not at all with reduced motion.
  function loop() {
    cancelAnimationFrame(frame)
    if (look?.ground.kind !== 'glow' || still.matches)
      return
    let last = 0
    const tick = (now: number) => {
      if (now - last > 50) {
        last = now
        render()
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
  }

  const resized = new ResizeObserver(render)
  for (const element of [canvas, copy, stage])
    resized.observe(element)

  // Each look asked for; a picture still decoding when another is asked is dropped.
  let asked = 0
  return {
    async show(next: GroundLook) {
      const turn = ++asked
      const ground = next.ground
      if (ground.kind === 'picture') {
        const image = new Image()
        image.src = ground.src
        await image.decode()
        if (turn !== asked)
          return
        gl!.bindTexture(gl!.TEXTURE_2D, texture)
        gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, image)
        pictureSize = [image.naturalWidth, image.naturalHeight]
      }
      look = next
      render()
      loop()
    },
  }
}
