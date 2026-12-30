import type { Bounds, JSX } from "nsh";
import { signal, View } from "nsh";
import { TitleBar } from "nsh/base";
import { ChromeWash } from "./ChromeWash";

// A sidebar's bar is see-through: the sidebar's ground is under it. A chrome one floats over content that scrolls under
// it; a clear one too, over the desktop the system blurs, the content fading out under it.
export type WindowBarSurface = "background" | "sidebar" | "chrome" | "clear";

// A chrome or clear bar draws its ground in a `ChromeWash`.
const surfaceClass: Record<WindowBarSurface, string> = { background: "bg-background", sidebar: "", chrome: "", clear: "" };

// The row's gap, between the leading part and what follows it.
const rowGap = 4;

/**
 * A pane's part of the window's title bar: it moves the window and keeps clear of the system's window controls.
 * `leading` stays at its start, and reaches `leadingWidth` from the window's left edge at least (a sidebar's width),
 * so what follows starts where the pane beside the sidebar does.
 * `bordered` draws its hairline.
 */
export function WindowBar(props: {
  surface?: WindowBarSurface;
  leading?: JSX.Element;
  leadingWidth?: number;
  bordered?: boolean;
  /** How much of the theme's background washes a chrome or clear bar over its blur (%). */
  wash?: number;
  onLayout?: (e: { bounds: Bounds }) => void;
  children?: JSX.Element;
}) {
  // How far the window's controls push the row in.
  const inset = signal(0);
  // What follows starts the row's padding (8) past `leadingWidth`, as it would at the start of its own pane.
  const leadingMin = () => Math.max(0, (props.leadingWidth ?? 0) - rowGap - inset());
  // The padding sits inside: on the TitleBar itself it would replace the inset that clears the window controls.
  return (
    <TitleBar class={`h-11 ${surfaceClass[props.surface ?? "background"]}`} onLayout={props.onLayout}>
      <If when={props.surface === "chrome" || props.surface === "clear"}>
        <ChromeWash percent={props.wash ?? 0} clear={props.surface === "clear"} />
      </If>
      <View class="flex-1 flex-row items-center gap-1 self-stretch px-2" onLayout={(e) => inset.set(e.bounds.origin.x)}>
        <If when={props.leading}>
          <View class="flex-row items-center gap-1" style={{ minWidth: leadingMin() }}>
            {props.leading}
          </View>
        </If>
        {props.children}
      </View>
      {/* Over the wash rather than a border, which the wash does not reach: the ground would show through it unblurred. */}
      <If when={props.bordered}>
        <View class="absolute bottom-0 left-0 right-0 h-px bg-border" style={{ pointerEvents: "none" }} />
      </If>
    </TitleBar>
  );
}
