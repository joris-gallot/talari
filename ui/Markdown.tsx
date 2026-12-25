import type { Bounds, JSX } from "nsh";
import { TextView, type TextViewMenuItem, type TextViewRef } from "nsh/base";

export type MarkdownTone = "body" | "muted";

const rootClass: Record<MarkdownTone, string> = {
  body: "gap-3 text-(length:--text-chat) leading-6 text-foreground",
  muted: "gap-2 text-sm leading-6 text-muted-foreground",
};

/**
 * What is selected in a text: `""` once nothing is, its Markdown source once the drag ended (`settled`); `anchor` its
 * box in the window; `clear` takes the highlight away.
 */
export interface TextSelection {
  text: string;
  anchor: Bounds | null;
  settled: boolean;
  clear: () => void;
}

// The right-click menu of a text that quotes; the others keep the view's own (a link's two items).
const quotingMenu: TextViewMenuItem[] = [{ id: "openLink" }, { id: "copyLink" }, { id: "copy", label: "Copy" }, { id: "quote", label: "Quote" }];

/**
 * A reply's Markdown at the chat's scale; `streaming` shows open syntax as closed while it is written. `onQuote`
 * adds Quote to its right-click menu.
 */
export function Markdown(props: {
  markdown: string;
  streaming?: boolean;
  tone?: MarkdownTone;
  caret?: JSX.Element;
  onSelect?: (selection: TextSelection) => void;
  onQuote?: () => void;
}) {
  let view: TextViewRef | undefined;
  // Events come faster than the source is read: only the latest one reports.
  let events = 0;
  const select = (text: string, anchor: Bounds | null, settled: boolean) => {
    const event = ++events;
    const clear = () => view?.node.clearSelection();
    const report = (selected: string) => event === events && props.onSelect?.({ text: selected, anchor, settled, clear });
    if (!settled || !text || !view) return report(text);
    view.selectedText({ format: "markdown" }).then((source) => report(source || text), () => report(text));
  };
  return (
    <TextView
      ref={(ref) => (view = ref)}
      markdown={props.markdown}
      options={{ streaming: !!props.streaming }}
      selectable
      links="open"
      codeBlockScrollbar={false}
      streamingCaret={props.caret}
      codeBlockActions={[{ id: "copy", label: "Copy code" }]}
      contextMenu={props.onQuote ? quotingMenu : undefined}
      onContextMenuSelect={(e) => e.id === "quote" && props.onQuote?.()}
      onSelectionChange={props.onSelect ? (e) => select(e.text, e.pageBounds ?? null, !e.dragging) : undefined}
      classes={{
        root: rootClass[props.tone ?? "body"],
        heading1: "text-xl font-semibold",
        heading2: "text-lg font-semibold",
        heading3: "text-base font-semibold",
        code: "font-mono text-sm rounded-sm bg-foreground/5 px-1",
        codeBlock: "rounded-md bg-foreground/5",
        codeBlockCode: "font-mono text-(length:--text-code) leading-5",
        link: "text-foreground underline decoration-foreground/35",
        blockquote: "border-l-2 border-border pl-3 text-muted-foreground",
      }}
    />
  );
}
