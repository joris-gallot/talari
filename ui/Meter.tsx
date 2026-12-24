import { View } from "nsh";

/** How full something is, as a short bar (a context window): `value` from 0 to 100; past 85 it warns. */
export function Meter(props: { value: number; class?: string }) {
  const value = () => Math.max(0, Math.min(100, props.value));
  return (
    <View accessibilityElementsHidden class={`h-1 w-8 overflow-hidden rounded-full bg-foreground/15 ${props.class ?? ""}`}>
      <View
        style={{ width: `${value()}%` }}
        class={`h-full rounded-full transition-all duration-240 ease-out motion-reduce:transition-none ${value() > 85 ? "bg-destructive" : "bg-primary"}`}
      />
    </View>
  );
}
