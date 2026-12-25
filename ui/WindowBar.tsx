import { type JSX, View } from "nsh";
import { TitleBar } from "nsh/base";

// A sidebar's bar is see-through: the sidebar's ground is under it.
export type WindowBarSurface = "background" | "sidebar";

const surfaceClass: Record<WindowBarSurface, string> = { background: "bg-background", sidebar: "" };

/** A pane's part of the window's title bar: it moves the window and keeps clear of the system's window controls. */
export function WindowBar(props: { surface?: WindowBarSurface; bordered?: boolean; children?: JSX.Element }) {
  // The padding sits inside: on the TitleBar itself it would replace the inset that clears the window controls.
  return (
    <TitleBar class={`h-11 ${surfaceClass[props.surface ?? "background"]} ${props.bordered ? "border-b border-border" : ""}`}>
      <View class="flex-1 flex-row items-center gap-1 self-stretch px-2">{props.children}</View>
    </TitleBar>
  );
}
