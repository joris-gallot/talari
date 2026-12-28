import { View } from "nsh";

/**
 * The chrome's ground, under its content: what is behind it blurred (unless the system's blur is already under it,
 * `clear`), then `percent` of the theme's background (0 to 100) over that. The blur is masked, which draws it without
 * the system material's tint, so at 0 it is the ground as the conversation shows it, blurred.
 */
export function ChromeWash(props: { percent: number; clear?: boolean }) {
  return (
    <View
      class={`absolute inset-0 ${props.clear ? "" : "backdrop-blur-xl"}`}
      style={{ maskImage: props.clear ? undefined : "linear-gradient(black, black)", pointerEvents: "none" }}
    >
      <View class="absolute inset-0 bg-background" style={{ opacity: props.percent / 100 }} />
    </View>
  );
}
