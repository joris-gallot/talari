// A skin's sprites (DESIGN.md, Foundations, Material): pictures standing on its background where the skin puts them,
// their frames played, moving where they stand or walking, all natively; frozen where they are while the ground stands still.
import { type AnimatedValue, createAnimatedValue, Easing, effect, Image, ShaderEffect, signal, untracked, View } from "nsh";
import type { SkinSprite, SpriteMotion } from "../gateway/skin-format";

/** The sprites of a ground `width` by `height` points; `paused` holds them as they are. */
export function SkinSprites(props: { sprites: SkinSprite[]; width: number; height: number; paused: boolean }) {
  return (
    <Each of={props.sprites} key={(sprite) => JSON.stringify(sprite)}>
      {(sprite) => <Sprite sprite={sprite()} width={props.width} height={props.height} paused={props.paused} />}
    </Each>
  );
}

// The key color made clear, its fringe greyed so it does not tint the edge.
const keyEffect = /* wgsl */ `struct Uniforms { key: vec4f }

fn shade(uv: vec2f) -> vec4f {
  let c = sample_content(uv);
  let shown = smoothstep(0.12, 0.3, distance(c.rgb, uniforms.key.rgb));
  let rgb = mix(vec3f(dot(c.rgb, vec3f(0.3, 0.59, 0.11))), c.rgb, shown);
  return vec4f(rgb, c.a * shown);
}`;

const smooth = Easing.inOut(Easing.ease);

/** Each motion: one period (ms) and the transform it plays over it, from a phase 0 to 1, for a sprite `tall` points high. */
const motions = {
  bob: { period: 1400, transform: (phase, tall) => [{ translateY: phase.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -0.05 * tall, 0], easing: smooth }) }] },
  float: { period: 4200, transform: (phase, tall) => [{ translateY: phase.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -0.1 * tall, 0], easing: smooth }) }] },
  sway: { period: 3200, transform: (phase) => [{ rotate: phase.interpolate({ inputRange: [0, 0.5, 1], outputRange: ["-3deg", "3deg", "-3deg"], easing: smooth }) }] },
  breathe: { period: 3600, transform: (phase) => [{ scaleY: phase.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.035, 1], easing: smooth }) }] },
} satisfies Record<Exclude<SpriteMotion, "none">, { period: number; transform: (phase: AnimatedValue, tall: number) => unknown[] }>;

/**
 * A phase going 0 to 1 over `period` ms, again and again, from `start`: stopped where it is while `paused`, and going on
 * from there.
 */
function looping(period: number, start: number, paused: () => boolean, frameRate?: number): AnimatedValue {
  const phase = createAnimatedValue(start);
  effect(() => {
    if (paused()) return;
    let live = true;
    untracked(() =>
      void phase.getValue().then((at) => {
        if (!live) return;
        void phase.timing(1, { duration: (1 - at) * period, easing: Easing.linear, frameRate }).then(({ finished }) => {
          if (finished && live) void phase.keyframes([0, 1], { duration: period, easing: Easing.linear, iterations: "infinite", frameRate });
        });
      }),
    );
    return () => {
      live = false;
      void phase.stop();
    };
  });
  return phase;
}

function Sprite(props: { sprite: SkinSprite; width: number; height: number; paused: boolean }) {
  // A row is kept by its sprite's content: a changed sprite is a new row.
  const sprite = untracked(() => props.sprite);
  const paused = () => props.paused;
  const picture = signal<{ width: number; height: number } | null>(null);
  const tall = () => sprite.size * props.height;
  const wide = () => {
    const size = picture();
    return size ? (tall() * size.width) / sprite.frames / size.height : 0;
  };
  const motion = sprite.motion === "none" ? null : motions[sprite.motion];
  const frame = sprite.frames > 1 ? looping((sprite.frames / sprite.fps) * 1000, 0, paused, sprite.fps) : null;
  const moving = motion ? looping(motion.period, Math.random(), paused) : null;
  const walking = sprite.walk ? looping(sprite.walk.seconds * 2000, 0, paused) : null;

  // The frame shown: the strip moved a frame's width at a time.
  const strip = () => {
    if (!frame) return [];
    const inputRange: number[] = [];
    const outputRange: number[] = [];
    for (let i = 0; i < sprite.frames; i++) {
      inputRange.push(i / sprite.frames, (i + 1) / sprite.frames - 1e-4);
      outputRange.push(-i * wide(), -i * wide());
    }
    return [{ translateX: frame.interpolate({ inputRange, outputRange }) }];
  };
  // There and back, facing the way it goes (its picture faces right).
  const walk = () => {
    const to = sprite.walk?.to;
    if (!walking || !to) return [];
    const way = to[0] >= sprite.at[0] ? 1 : -1;
    const along = (distance: number) => walking.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, distance, 0] });
    return [
      { translateX: along((to[0] - sprite.at[0]) * props.width) },
      { translateY: along((to[1] - sprite.at[1]) * props.height) },
      { scaleX: walking.interpolate({ inputRange: [0, 0.5, 0.5001, 1], outputRange: [way, way, -way, -way] }) },
    ];
  };
  const pictureView = (
    <Image
      src={sprite.src}
      onLoad={(e) => picture.set(e.size)}
      fadeDuration={240}
      style={{ width: wide() * sprite.frames, height: tall(), transform: strip(), imageRendering: sprite.pixelated ? "pixelated" : "auto" }}
    />
  );
  const box = () => ({ width: wide(), height: tall(), overflow: "hidden" as const });
  return (
    <View
      class="absolute"
      style={{ left: sprite.at[0] * props.width - wide() / 2, top: sprite.at[1] * props.height - tall(), opacity: picture() ? 1 : 0, transform: walk() }}
    >
      <View style={{ transformOrigin: "50% 100%", transform: motion && moving ? motion.transform(moving, tall()) : [] }}>
        {sprite.key ? (
          <ShaderEffect source={keyEffect} uniforms={{ key: sprite.key }} paused style={box()}>
            {pictureView}
          </ShaderEffect>
        ) : (
          <View style={box()}>{pictureView}</View>
        )}
      </View>
    </View>
  );
}
