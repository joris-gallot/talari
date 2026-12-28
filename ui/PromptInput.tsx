import type { InputRef, JSX, PasteEvent } from "nsh";
import { effect, keymap, platform, signal, Text, untracked, View } from "nsh";
import { Input } from "nsh/base";
import { glassSurface } from "./surface";

/** The composer: a card holding a growing multiline field and its actions, over a line of quiet controls. One line, it
 * is a pill, its actions either side of the field; longer, or with something above it, the field spans the card over a
 * row of its actions. Return sends on the desktops. */
export function PromptInput(props: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  placeholder: string;
  label: string;
  /** The buttons before the field (Attach), and after it (Dictate, Send). */
  leading: JSX.Element;
  trailing: JSX.Element;
  /** The line under the card, outside it: what the next message goes with (its agent, folder, model, usage). */
  footer?: JSX.Element;
  /** What waits above the field (the attachments). */
  header?: JSX.Element;
  /** The field spans the card over its actions whatever its length (something waits above it). */
  stacked?: boolean;
  /** Files pasted in the field; a paste without files inserts its text as usual. */
  onPasteFiles?: (e: PasteEvent) => void;
  /** The largest pasted file read, in bytes. */
  pasteMaxSize?: number;
  ref?: (input: InputRef) => void;
  /** What the empty field offers to write (shown as its placeholder): Tab or the right arrow writes it, Escape hides it. */
  suggestion?: string | null;
  onDismissSuggestion?: () => void;
}) {
  // 20pt is one line at the composer's 15/20 type; it grows to five lines, then scrolls.
  const contentHeight = signal(20);
  const leadingWidth = signal(32);
  const trailingWidth = signal(72);
  // Wrapped past one line beside the actions: the field moved over them. It moves back once the text is shorter than
  // it was then (and holds no line break), so the wider field does not flip it back and forth.
  const wrapped = signal(false);
  let wrappedAt = 0;
  const stacked = () => wrapped() || !!props.stacked;
  effect(() => {
    const text = props.value;
    if (untracked(wrapped) && !text.includes("\n") && text.length < wrappedAt) wrapped.set(false);
  });
  let field: InputRef | undefined;
  const focused = signal(false);
  effect(() => {
    const offered = props.suggestion;
    if (!focused() || !offered) return;
    // Inserted as the user's edit: the caret lands at its end, and Undo takes it back.
    const take = () => field?.insertText(offered);
    return keymap.bind({ tab: take, right: take, escape: () => props.onDismissSuggestion?.() }, { when: "always", overFocused: true });
  });
  return (
    <View class="gap-1.5">
      <View
        class={`gap-1 border border-input p-1.5 transition-colors duration-120 focus-within:border-ring/50 ${stacked() ? "rounded-(--radius-bubble)" : "rounded-full"} ${glassSurface}`}
      >
        {props.header}
        <Input
          ref={(input) => {
            field = input;
            props.ref?.(input);
          }}
          value={props.value}
          onChange={({ value }) => props.onChange(value)}
          onSubmit={props.onSubmit}
          multiline
          submitBehavior={platform.desktop ? "submit" : "newline"}
          pasteBehavior={props.onPasteFiles ? "report" : "insert"}
          pasteMaxSize={props.pasteMaxSize}
          onPaste={(e) => {
            if (!props.onPasteFiles) return;
            // A Finder copy also leaves the file's name as text: the files win over it.
            if (e.uris.length || e.files.length || e.tooLarge.length) props.onPasteFiles(e);
            else field?.insertText(e.text);
          }}
          placeholder={props.suggestion || props.placeholder}
          accessibilityLabel={props.label}
          onFocus={() => focused.set(true)}
          onBlur={() => focused.set(false)}
          onContentSizeChange={({ size }) => {
            contentHeight.set(Math.min(100, Math.max(20, size.height)));
            if (size.height > 24 && !untracked(wrapped)) {
              wrappedAt = untracked(() => props.value.length);
              wrapped.set(true);
            }
          }}
          style={{
            height: contentHeight() + 20,
            // Beside the actions on one line, under nothing but its own text once stacked.
            paddingLeft: stacked() ? 6 : leadingWidth() + 8,
            paddingRight: stacked() ? 6 : trailingWidth() + 8,
          }}
          class="py-2.5 text-(length:--text-chat) leading-5 text-foreground placeholder:text-muted-foreground"
        />
        {/* Room for the row of actions under a stacked field. */}
        <If when={stacked()}>
          <View class="h-9" />
        </If>
        <View class="absolute bottom-2.5 left-2.5 flex-row items-center gap-1" onLayout={(e) => leadingWidth.set(e.bounds.size.width)}>
          {props.leading}
        </View>
        <View class="absolute bottom-2.5 right-2.5 flex-row items-center gap-1" onLayout={(e) => trailingWidth.set(e.bounds.size.width)}>
          <If when={props.suggestion}>
            <View class="mr-1 rounded-sm border border-input px-1.5" style={{ pointerEvents: "none" }} accessibilityElementsHidden>
              <Text class="text-xs leading-4 text-muted-foreground">Tab</Text>
            </View>
          </If>
          {props.trailing}
        </View>
      </View>
      <If when={props.footer}>
        <View class="flex-row items-center gap-1 px-1">{props.footer}</View>
      </If>
    </View>
  );
}
