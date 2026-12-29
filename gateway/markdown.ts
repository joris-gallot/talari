// What of a reply's Markdown is prose: its fenced code blocks (``` or ~~~, an unclosed one running to the end) cut out.

/** `markdown` without its fenced code blocks. */
export function withoutCodeBlocks(markdown: string): string {
  return markdown.replace(/^(```|~~~)[^\n]*\n[\s\S]*?(^\1[ \t]*$|(?![\s\S]))/gm, "");
}
