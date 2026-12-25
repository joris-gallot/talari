import type { InputRef, JSX, PasteEvent } from "nsh";
import { effect, keymap, platform, signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import { glassSurface } from "./surface";

/** The composer's frame: a growing multiline field over a row of actions. Return sends on the desktops. */
export function PromptInput(props: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  placeholder: string;
  label: string;
  /** The buttons under the field, start to end. */
  actions: JSX.Element;
  /** What waits above the field (the attachments). */
  header?: JSX.Element;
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
    <View class={`gap-1 rounded-lg border border-input p-1.5 transition-colors duration-120 focus-within:border-ring/50 ${glassSurface}`}>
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
        onContentSizeChange={({ size }) => contentHeight.set(Math.min(100, Math.max(20, size.height)))}
        style={{ height: contentHeight() + 20 }}
        class={`py-2.5 pl-2.5 text-(length:--text-chat) leading-5 text-foreground placeholder:text-muted-foreground ${props.suggestion ? "pr-14" : "pr-2.5"}`}
      />
      <View
        class={`absolute right-3 top-3.5 rounded-sm border border-input px-1.5 transition-opacity duration-180 motion-reduce:transition-none ${props.suggestion ? "opacity-100" : "opacity-0"}`}
        style={{ pointerEvents: "none" }}
        accessibilityElementsHidden
      >
        <Text class="text-xs leading-4 text-muted-foreground">Tab</Text>
      </View>
      <View class="flex-row items-center gap-2">{props.actions}</View>
    </View>
  );
}
