import type { AnimatedNode, CanvasRenderingContext2D, CanvasSize, JSX } from "nsh";
import { Canvas, cleanup, createAnimatedValue, Easing, effect, reduceMotion, Text, token, untracked, View } from "nsh";
import { Slider } from "nsh/base";
import { Icon } from "./Icon";
import { focusRing } from "./classes";

/** One step of a `LevelTrack`: `rank` (0 to 1) sets its heat color, else its place on the track; a `costly` one shows a flame. */
export interface Level {
  id: string;
  label: string;
  rank?: number;
  costly?: boolean;
}

// The heat scale along ranks, from the theme.
const heatStops = [
  [0.14, "effort-low"],
  [0.29, "effort-medium"],
  [0.43, "effort-high"],
  [0.71, "effort-max"],
  [0.86, "effort-ultra"],
] as const;

function channels(hex: string): number[] {
  return [1, 3, 5, 7].map((at) => Number.parseInt(hex.slice(at, at + 2) || "ff", 16));
}

function mix(a: string, b: string, t: number): string {
  const from = channels(a);
  const to = channels(b);
  return `#${from.map((value, index) => Math.round(value + (to[index]! - value) * t).toString(16).padStart(2, "0")).join("")}`;
}

/** The heat color of a rank, read from the theme (reactive to the appearance). */
export function heatColor(rank: number): string {
  const colors = heatStops.map(([at, name]) => [at, token(name)] as const);
  if (rank <= colors[0]![0]) return colors[0]![1];
  for (let index = 1; index < colors.length; index++) {
    const [at, color] = colors[index]!;
    const [before, previous] = colors[index - 1]!;
    if (rank <= at) return mix(previous, color, (rank - before) / (at - before));
  }
  return colors[colors.length - 1]![1];
}

const inset = 6; // from the track's ends to the first and last levels: the thumb's half width and a hair
const barWidth = 2;
const barPitch = 5;
const waveLength = 0.8; // waves across the track

/**
 * One level out of a rising few (the reasoning effort) on a track to drag or press, level by level: a field of thin
 * bars rising left to right, lit up to the thumb in a heat scale and swaying in a wave that grows with the level. The
 * level's name sits above in its color; `aside` goes on the right of it.
 */
export function LevelTrack(props: {
  name: string;
  levels: readonly Level[];
  /** The level the thumb sits on; `null` puts it on the first. */
  value: string | null;
  /** The level's name as shown ("Medium (default)", "Off"). */
  label: string;
  onChange: (id: string) => void;
  /** Dims the track and stills its wave (thinking off); a pick still goes through. */
  resting?: boolean;
  aside?: JSX.Element;
  ends?: readonly [string, string];
  testID?: string;
}) {
  const index = () => Math.max(props.levels.findIndex((level) => level.id === props.value), 0);
  const fraction = (at: number) => (props.levels.length > 1 ? at / (props.levels.length - 1) : 0.5);
  const rank = (at: number) => props.levels[at]?.rank ?? fraction(at);
  const current = () => props.levels[index()];
  const color = () => (props.resting ? token("muted-foreground") : heatColor(rank(index())));

  // Where the thumb is (0 to 1 along the track), how much the lit bars sway, the wave's phase, the thumb's swell.
  const at = createAnimatedValue(untracked(() => fraction(index())));
  const energy = createAnimatedValue(untracked(() => (props.resting ? 0 : 0.3 + 0.7 * rank(index()))));
  const phase = createAnimatedValue(0);
  const swell = createAnimatedValue(1);
  const moving = createAnimatedValue(0);
  const spring = { stiffness: 380, damping: 24 };

  effect(() => {
    const to = fraction(index());
    if (reduceMotion()) at.set(to);
    else void at.spring(to, spring);
  });
  effect(() => {
    const to = props.resting ? 0 : 0.3 + 0.7 * rank(index());
    if (reduceMotion()) energy.set(to);
    else void energy.spring(to, { stiffness: 120, damping: 18 });
  });
  effect(() => {
    if (reduceMotion()) {
      phase.set(0.25);
      return;
    }
    void phase.keyframes([0, 1], { duration: 2400, easing: Easing.linear, iterations: "infinite", frameRate: 60 });
    cleanup(() => void phase.stop());
  });

  const draw = (cx: CanvasRenderingContext2D, size: CanvasSize) => {
    const { width, height } = size;
    const span = width - inset * 2;
    const count = Math.max(Math.floor(span / barPitch) + 1, 2);
    const tallest = height - 16;
    const middle = height / 2;
    const thumbX: AnimatedNode = at.mul(span).add(inset);
    const bars = Array.from({ length: count }, (_, bar) => {
      const t = bar / (count - 1);
      const base = 4 + (tallest * 0.62 - 4) * t ** 1.4;
      return { x: inset + t * span - barWidth / 2, base, reach: (tallest - base) * (0.35 + 0.65 * t), t };
    });
    const levels = props.levels.map((_, level) => ({ x: inset + fraction(level) * span, color: heatColor(rank(level)) }));

    // Resting bars, beyond the thumb.
    cx.save();
    cx.beginPath();
    cx.rect(thumbX, 0, thumbX.mul(-1).add(width), height);
    cx.clip();
    cx.globalAlpha = 0.16;
    cx.fillStyle = token("foreground");
    cx.beginPath();
    for (const bar of bars) cx.roundRect(bar.x, middle - bar.base / 2, barWidth, bar.base, 1);
    cx.fill();
    cx.restore();

    // Lit bars, up to the thumb, swaying.
    const heat = cx.createLinearGradient(inset, 0, inset + span, 0);
    if (levels.length > 1) for (const level of levels) heat.addColorStop((level.x - inset) / span, level.color);
    else heat.addColorStop(0, levels[0]?.color ?? token("primary"));
    cx.save();
    cx.beginPath();
    cx.rect(0, 0, thumbX, height);
    cx.clip();
    if (props.resting) cx.globalAlpha = 0.35;
    cx.fillStyle = props.resting ? token("muted-foreground") : heat;
    cx.beginPath();
    for (const bar of bars) {
      const wave = phase
        .sub(bar.t * waveLength)
        .mod(1)
        .interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 1, 0], easing: Easing.inOut(Easing.sin) });
      const tall = wave.mul(energy).mul(bar.reach).add(bar.base);
      cx.roundRect(bar.x, tall.mul(-0.5).add(middle), barWidth, tall, 1);
    }
    cx.fill();
    cx.restore();

    // A dot under each level.
    cx.globalAlpha = 0.3;
    cx.fillStyle = token("foreground");
    cx.beginPath();
    for (const level of levels) cx.arc(level.x, height - 3.5, 1.25, 0, Math.PI * 2);
    cx.fill();

    // The thumb, on a ring of the popup's color, taking the level's color while it moves.
    cx.globalAlpha = 1;
    cx.fillStyle = token("popover");
    cx.beginPath();
    cx.roundRect(thumbX.sub(swell.mul(5)), swell.mul(-16).add(middle), swell.mul(10), swell.mul(32), swell.mul(5));
    cx.fill();
    cx.fillStyle = token("foreground");
    cx.beginPath();
    cx.roundRect(thumbX.sub(swell.mul(3)), swell.mul(-14).add(middle), swell.mul(6), swell.mul(28), swell.mul(3));
    cx.fill();
    if (!props.resting) {
      cx.globalAlpha = moving;
      cx.fillStyle =
        levels.length > 1
          ? at.interpolate({ inputRange: levels.map((_, level) => fraction(level)), outputRange: levels.map((level) => level.color) })
          : (levels[0]?.color ?? token("primary"));
      cx.beginPath();
      cx.roundRect(thumbX.sub(swell.mul(3)), swell.mul(-14).add(middle), swell.mul(6), swell.mul(28), swell.mul(3));
      cx.fill();
    }
  };

  return (
    <View class="gap-2">
      <View class="flex-row items-end justify-between gap-3">
        <View class="gap-0.5">
          <Text class="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{props.name}</Text>
          <View class="flex-row items-center gap-1">
            <Text style={{ color: color() }} class="text-xs font-semibold transition-colors duration-180 ease-out motion-reduce:transition-none">
              {props.label}
            </Text>
            <If when={current()?.costly && !props.resting}>
              <Icon name="flame" size="xs" tone={rank(index()) >= 0.8 ? "effort-ultra" : "effort-max"} />
            </If>
          </View>
        </View>
        {props.aside}
      </View>
      <View
        class={`h-12 rounded-lg bg-foreground/5 transition-opacity duration-180 motion-reduce:transition-none ${props.resting ? "opacity-60" : ""}`}>
        <Canvas draw={draw} class="absolute inset-0" style={{ pointerEvents: "none" }} />
        <Slider
          value={index()}
          min={0}
          max={Math.max(props.levels.length - 1, 0)}
          step={1}
          // The thumb only tells its index: the level's name goes in its label.
          accessibilityLabel={`${props.name}: ${props.label}`}
          testID={props.testID}
          onChange={(event) => {
            void swell.spring(1.15, spring);
            void moving.timing(1, { duration: 120 });
            const level = props.levels[event.value as number];
            if (level && level.id !== props.value) props.onChange(level.id);
          }}
          onChangeEnd={() => {
            void swell.spring(1, spring);
            void moving.timing(0, { duration: 180 });
          }}
          class="absolute inset-0"
          trackClass="h-full cursor-pointer justify-center px-1.5"
          indicatorClass="h-full"
          thumbClass={`h-8 w-2.5 cursor-grab rounded-full data-dragging:cursor-grabbing ${focusRing}`}
        />
      </View>
      <If when={props.ends}>
        {(ends) => (
          <View class="flex-row justify-between px-1">
            <Text class="text-[11px] text-muted-foreground">{ends()[0]}</Text>
            <Text class="text-[11px] text-muted-foreground">{ends()[1]}</Text>
          </View>
        )}
      </If>
    </View>
  );
}
