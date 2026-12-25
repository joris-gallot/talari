import { type JSX, View } from "nsh";
import { ResizablePanel, ResizablePanelGroup } from "nsh/base";
import { sidebarSurface } from "./surface";

/** A sidebar beside the main pane, whose edge the user drags to resize it, and which slides out to the window's edge. */
export function SidebarSplit(props: {
  /** The width it takes: 0 while hidden, animated by the caller's `LayoutAnimation`. */
  width: number;
  /** Laid out: shown, or sliding in or out. */
  laidOut: boolean;
  /** The width its content keeps while it slides, clipped by the window's edge; null lets the content follow the panel. */
  slidingWidth: number | null;
  minWidth: number;
  maxWidth: number;
  onResize: (width: number) => void;
  sidebar: JSX.Element;
  children: JSX.Element;
}) {
  // The edge's hairline is the main pane's, over its opaque ground (on the sidebar's material it reads heavier); it
  // follows the sidebar's edge as it slides, and the handle only draws over it while hovered or dragged. It covers the
  // point the group keeps between the panes for the handle's line, which would show the bare material.
  return (
    <ResizablePanelGroup
      class="flex-1"
      handleAccessibilityLabel="Sidebar width"
      handleClass="w-[2px] bg-transparent transition-colors duration-120 ease-out group-hover:bg-foreground/15 group-active:bg-foreground/15 motion-reduce:transition-none"
    >
      <ResizablePanel
        fixed
        size={props.width}
        minSize={props.width < props.minWidth ? 0 : props.minWidth}
        maxSize={props.maxWidth}
        visible={props.laidOut}
        onResize={(event) => props.onResize(event.size)}
        class={`flex-row justify-end overflow-hidden ${sidebarSurface}`}
      >
        <View class="flex-1" style={{ minWidth: props.slidingWidth ?? 0 }}>
          {props.sidebar}
        </View>
      </ResizablePanel>
      <ResizablePanel minSize={360} class={`min-w-0 bg-background ${props.laidOut ? "-ml-px border-l border-sidebar-border" : ""}`}>
        {props.children}
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}
