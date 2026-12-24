import type { JSX } from "nsh";
import { TitleBar } from "nsh/base";

export type WindowBarSurface = "background" | "sidebar";

const surfaceClass: Record<WindowBarSurface, string> = { background: "bg-background", sidebar: "bg-sidebar" };

/** A pane's part of the window's title bar: it moves the window and keeps clear of the system's window controls. */
export function WindowBar(props: { surface?: WindowBarSurface; bordered?: boolean; children?: JSX.Element }) {
  return (
    <TitleBar
      class={`h-11 items-center gap-1 px-2 ${surfaceClass[props.surface ?? "background"]} ${props.bordered ? "border-b border-border" : ""}`}
    >
      {props.children}
    </TitleBar>
  );
}
