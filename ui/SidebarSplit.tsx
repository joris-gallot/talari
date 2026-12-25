import { type JSX, View } from "nsh";
import { ResizablePanel, ResizablePanelGroup } from "nsh/base";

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
  // The edge's hairline is the panel's, so it slides with it; the handle only draws over it while hovered or dragged.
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
        class="flex-row justify-end overflow-hidden border-r border-sidebar-border bg-sidebar"
      >
        <View class="flex-1" style={{ minWidth: props.slidingWidth ?? 0 }}>
          {props.sidebar}
        </View>
      </ResizablePanel>
      <ResizablePanel minSize={360} class="min-w-0">
        {props.children}
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}
