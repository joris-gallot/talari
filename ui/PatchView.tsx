import { DiffView } from "nsh/base";

/**
 * A file's changes from its patch (`git diff`'s), in one column: the deleted lines over the added ones, both numbers in
 * the gutter, added lines tinted by the theme's `success` and deleted ones by its `destructive`, the words changed in a
 * stronger tint, unchanged runs folded into separators that open. Only the rows in view are drawn.
 */
export function PatchView(props: { patch: string; name: string; label: string }) {
  return (
    <DiffView
      patch={props.patch}
      language={props.name}
      layout="unified"
      softWrap
      accessibilityLabel={props.label}
      class="flex-1 bg-transparent"
      classes={{
        lineAdded: "bg-success/10",
        wordAdded: "bg-success/25",
        indicatorAdded: "bg-success",
        lineDeleted: "bg-destructive/10",
        wordDeleted: "bg-destructive/25",
        indicatorDeleted: "bg-destructive",
        separator: "bg-foreground/4",
      }}
    />
  );
}
