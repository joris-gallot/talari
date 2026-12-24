import type { JSX } from "nsh";
import { TextView } from "nsh/base";

export type MarkdownTone = "body" | "muted";

const rootClass: Record<MarkdownTone, string> = {
  body: "gap-3 text-(length:--text-chat) leading-6 text-foreground",
  muted: "gap-2 text-sm leading-6 text-muted-foreground",
};

/** A reply's Markdown at the chat's scale; `streaming` shows open syntax as closed while it is written. */
export function Markdown(props: { markdown: string; streaming?: boolean; tone?: MarkdownTone; caret?: JSX.Element }) {
  return (
    <TextView
      markdown={props.markdown}
      options={{ streaming: !!props.streaming }}
      selectable
      links="open"
      codeBlockScrollbar={false}
      streamingCaret={props.caret}
      codeBlockActions={[{ id: "copy", label: "Copy code" }]}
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
