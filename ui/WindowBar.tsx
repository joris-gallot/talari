import type { Bounds, JSX } from "nsh";
import { View } from "nsh";
import { TitleBar } from "nsh/base";
import { glassSurface } from "./surface";

// A sidebar's bar is see-through: the sidebar's ground is under it. A glass one floats over content that scrolls under it.
export type WindowBarSurface = "background" | "sidebar" | "glass";

const surfaceClass: Record<WindowBarSurface, string> = { background: "bg-background", sidebar: "", glass: glassSurface };

/**
 * A pane's part of the window's title bar: it moves the window and keeps clear of the system's window controls.
 * `bordered` draws its hairline; `false` keeps the line's room, clear, so it can fade in.
 */
export function WindowBar(props: { surface?: WindowBarSurface; bordered?: boolean; onLayout?: (e: { bounds: Bounds }) => void; children?: JSX.Element }) {
  const border = () =>
    props.bordered === undefined ? "" : `border-b transition-colors duration-120 motion-reduce:transition-none ${props.bordered ? "border-border" : "border-transparent"}`;
  // The padding sits inside: on the TitleBar itself it would replace the inset that clears the window controls.
  return (
    <TitleBar class={`h-11 ${surfaceClass[props.surface ?? "background"]} ${border()}`} onLayout={props.onLayout}>
      <View class="flex-1 flex-row items-center gap-1 self-stretch px-2">{props.children}</View>
    </TitleBar>
  );
}
