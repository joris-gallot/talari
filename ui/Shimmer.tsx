import { Animated, createAnimatedValue, effect, reduceMotion, signal, Text, View } from "nsh";

// The bright band's width, and the pause between two sweeps.
const band = 48;
const rest = 600;

/**
 * A label a brighter band sweeps across while `live` (work going on): muted, the band in the foreground color. At
 * rest it takes `settled`'s color. Still under reduced motion. `class` sets its type, not its color.
 */
export function ShimmerText(props: { text: string; live: boolean; settled?: "muted" | "foreground"; class?: string }) {
  const width = signal(0);
  const x = createAnimatedValue(-band);
  // The band moves right while the text in it moves left as much, so the text stays in place.
  const back = x.mul(-1);
  effect(() => {
    const w = width();
    if (!props.live || reduceMotion() || !w) return;
    x.set(-band);
    const sweep = Animated.loop(
      Animated.sequence([Animated.timing(x, { toValue: w, duration: 1200, easing: "easeInOut" }), Animated.delay(rest)]),
      { resetBeforeIteration: true },
    );
    void sweep.start();
    return () => sweep.stop();
  });
  const tone = () => (props.live || props.settled !== "foreground" ? "text-muted-foreground" : "text-foreground");
  return (
    <View class="relative">
      <Text class={`${props.class ?? ""} ${tone()}`} onLayout={(e) => width.set(e.bounds.size.width)}>
        {props.text}
      </Text>
      <If when={props.live && !reduceMotion() && width() > 0}>
        <View accessibilityElementsHidden class="absolute inset-0 overflow-hidden" style={{ pointerEvents: "none" }}>
          <View
            class="absolute top-0 bottom-0 left-0 overflow-hidden"
            style={{
              width: band,
              transform: [{ translateX: x }],
              maskImage: "linear-gradient(to right, transparent, black, transparent)",
            }}
          >
            <Text class={`${props.class ?? ""} absolute top-0 left-0 text-foreground`} style={{ width: width(), transform: [{ translateX: back }] }}>
              {props.text}
            </Text>
          </View>
        </View>
      </If>
    </View>
  );
}
