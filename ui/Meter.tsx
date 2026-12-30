import { View } from "nsh";

/** A shade of the meter's fill, from 0 (the whole color) to 7 (the faintest): a part of what fills it. */
export type MeterShade = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

const shades: Record<"calm" | "warn", Record<MeterShade, string>> = {
  calm: { 0: "bg-primary", 1: "bg-primary/80", 2: "bg-primary/65", 3: "bg-primary/50", 4: "bg-primary/40", 5: "bg-primary/30", 6: "bg-primary/22", 7: "bg-primary/15" },
  warn: {
    0: "bg-destructive",
    1: "bg-destructive/80",
    2: "bg-destructive/65",
    3: "bg-destructive/50",
    4: "bg-destructive/40",
    5: "bg-destructive/30",
    6: "bg-destructive/22",
    7: "bg-destructive/15",
  },
};

const warns = (value: number) => value > 85;

/**
 * How full something is, as a short bar (a context window): `value` from 0 to 100; past 85 it warns. `parts` splits
 * the fill, each by its share of it (summing to 1) in its shade; `tall` for one read on its own, in a popover.
 */
export function Meter(props: { value: number; parts?: readonly { share: number; shade: MeterShade }[]; tall?: boolean; class?: string }) {
  const value = () => Math.max(0, Math.min(100, props.value));
  const tone = () => shades[warns(value()) ? "warn" : "calm"];
  return (
    <View
      accessibilityElementsHidden
      class={`${props.tall ? "h-1.5" : "h-1"} w-8 overflow-hidden rounded-full bg-foreground/15 ${props.class ?? ""}`}
    >
      <If
        when={props.parts?.length}
        else={
          <View
            style={{ width: `${value()}%` }}
            class={`h-full rounded-full transition-all duration-240 ease-out motion-reduce:transition-none ${tone()[0]}`}
          />
        }
      >
        <View style={{ width: `${value()}%` }} class="h-full flex-row gap-px overflow-hidden rounded-full">
          <Each of={props.parts ?? []}>
            {(part) => <View style={{ width: `${part().share * 100}%` }} class={`h-full ${tone()[part().shade]}`} />}
          </Each>
        </View>
      </If>
    </View>
  );
}

/** A part's shade, as a small square beside its name. */
export function MeterSwatch(props: { shade: MeterShade; value?: number }) {
  return <View accessibilityElementsHidden class={`size-2 rounded-full ${shades[warns(props.value ?? 0) ? "warn" : "calm"][props.shade]}`} />;
}
