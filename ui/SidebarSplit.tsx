import { type JSX, View } from "nsh";
import { ResizablePanel, ResizablePanelGroup } from "nsh/base";
import { ChromeWash } from "./ChromeWash";

/** How the pane on the trailing side of the main one is laid out, as the sidebar is on its leading side. */
export interface SplitPanel {
  width: number;
  laidOut: boolean;
  slidingWidth: number | null;
  minWidth: number;
  maxWidth: number;
  onResize: (width: number) => void;
}

/**
 * A sidebar beside the main pane, and a panel on its other side, whose edges the user drags to resize them, and which
 * slide out to the window's edges. All stand on the window's ground: the sidebar and the panel are blurred chrome over
 * it, under the window's bar; the main pane is the ground.
 */
export function SidebarSplit(props: {
  /** The width it takes: 0 while hidden, animated by the caller's `LayoutAnimation`. */
  width: number;
  /** Laid out: shown, or sliding in or out. */
  laidOut: boolean;
  /** The width its content keeps while it slides, clipped by the window's edge; null lets the content follow the panel. */
  slidingWidth: number | null;
  /** Where the sidebar starts: under the window's bar, which floats over the main pane. */
  top: number;
  minWidth: number;
  maxWidth: number;
  onResize: (width: number) => void;
  /** Over the system's blur of the desktop: the sidebar takes the wash alone. */
  clear?: boolean;
  /** How much of the theme's background washes the sidebar over its blur (%). */
  wash: number;
  sidebar: JSX.Element;
  /** The trailing pane's layout, `null` for none; its content is `panel`, made once. */
  panelLayout?: SplitPanel | null;
  panel?: JSX.Element;
  /** The main pane's narrowest. */
  childrenMinWidth: number;
  children: JSX.Element;
}) {
  // The edge's hairline is the sidebar's, so it starts under the bar and follows the edge as it slides; the handle only
  // draws over it while hovered or dragged.
  return (
    <ResizablePanelGroup
      class="flex-1"
      handleAccessibilityLabel="Pane width"
      handleClass="w-[2px] bg-transparent transition-colors duration-120 ease-out group-hover:bg-foreground/15 group-active:bg-foreground/15 motion-reduce:transition-none"
    >
      <ResizablePanel
        fixed
        size={props.width}
        minSize={props.width < props.minWidth ? 0 : props.minWidth}
        maxSize={props.maxWidth}
        visible={props.laidOut}
        onResize={(event) => props.onResize(event.size)}
        class="flex-row justify-end overflow-hidden"
      >
        <View class="flex-1" style={{ minWidth: props.slidingWidth ?? 0, marginTop: props.top }}>
          <ChromeWash percent={props.wash} clear={props.clear} />
          {props.sidebar}
          {/* Over the wash, as the bar's: a border would show the ground through it unblurred. */}
          <View class="absolute bottom-0 right-0 top-0 w-px bg-sidebar-border" style={{ pointerEvents: "none" }} />
        </View>
      </ResizablePanel>
      <ResizablePanel minSize={props.childrenMinWidth} class="min-w-0">
        {props.children}
      </ResizablePanel>
      {/* Always a panel of the group, its direct child: hidden while there is none. */}
      <ResizablePanel
        fixed
        size={props.panelLayout?.width ?? 0}
        minSize={(props.panelLayout?.width ?? 0) < (props.panelLayout?.minWidth ?? 0) ? 0 : (props.panelLayout?.minWidth ?? 0)}
        maxSize={props.panelLayout?.maxWidth ?? 0}
        visible={!!props.panelLayout?.laidOut}
        onResize={(event) => props.panelLayout?.onResize(event.size)}
        class="flex-row overflow-hidden"
      >
        <View class="flex-1" style={{ minWidth: props.panelLayout?.slidingWidth ?? 0, marginTop: props.top }}>
          <ChromeWash percent={props.wash} clear={props.clear} />
          {props.panel}
          <View class="absolute bottom-0 left-0 top-0 w-px bg-sidebar-border" style={{ pointerEvents: "none" }} />
        </View>
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}
