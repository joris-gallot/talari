import { Editor } from "nsh/base";

/**
 * A file's text, read-only, in the code editor: the theme's mono, line numbers, the colors of the language its `name`
 * says, selectable and copied as text. Only the lines in view are drawn, so a long file opens at once.
 */
export function CodeView(props: { text: string; name: string; label: string }) {
  return <Editor value={props.text} language={props.name} readOnly accessibilityLabel={props.label} class="flex-1 bg-transparent" />;
}
