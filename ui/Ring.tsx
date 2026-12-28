import { View } from "nsh";

// Each half of the ring is a circle bordered on two sides (an arc from -45° to 135°), turned into place and clipped
// to its half of the box.
const arc = "absolute top-0 size-3.5 rounded-full border-2 border-b-transparent border-l-transparent transition-colors duration-240 motion-reduce:transition-none";

/** How full something is, as a small ring (a context window): `value` from 0 to 100; past 85 it warns. */
export function Ring(props: { value: number }) {
  const degrees = () => Math.max(0, Math.min(100, props.value)) * 3.6;
  const tone = () => (props.value > 85 ? "border-t-destructive border-r-destructive" : "border-t-primary border-r-primary");
  return (
    <View accessibilityElementsHidden class="size-3.5">
      <View class="absolute inset-0 rounded-full border-2 border-foreground/15" />
      <View class="absolute right-0 top-0 h-3.5 w-1.75 overflow-hidden">
        <View class={`${arc} -left-1.75 ${tone()}`} style={{ transform: [{ rotate: `${Math.min(degrees(), 180) - 135}deg` }] }} />
      </View>
      <View class="absolute left-0 top-0 h-3.5 w-1.75 overflow-hidden">
        <View class={`${arc} left-0 ${tone()}`} style={{ transform: [{ rotate: `${Math.max(degrees(), 180) - 135}deg` }] }} />
      </View>
    </View>
  );
}
