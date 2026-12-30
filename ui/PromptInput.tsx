import type { InputRef, JSX, PasteEvent, ViewRef } from "nsh";
import { effect, keymap, linkedSignal, platform, Scroll, signal, Text, untracked, View } from "nsh";
import { Button, Input } from "nsh/base";
import { popupSurface } from "./classes";
import { glassSurface } from "./surface";

/** A completion offered over the composer: the line it leaves (`fill`), how it reads, and a tag after it (Skill). */
export interface PromptCompletion {
  id: string;
  fill: string;
  label: string;
  detail: string;
  tag?: string | null;
}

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
  /**
   * Completions of the line (a slash command), over the card: Up and Down move, Tab takes one, Return too unless the
   * line already is it (then it sends), Escape closes them.
   */
  completions?: readonly PromptCompletion[];
  onDismissCompletions?: () => void;
  /** The messages sent before: Up brings back an older one while `older`, Down a newer one while `newer`. */
  recall?: { older: boolean; newer: boolean; onOlder: () => void; onNewer: () => void };
  /** Option-Return's send, when it has one (a queued message while a turn runs); otherwise it breaks the line. */
  onAltSubmit?: () => void;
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
  // A new list starts on its first completion.
  const highlighted = linkedSignal(() => (void props.completions, 0));
  const offered = () => (focused() ? (props.completions ?? []) : []);
  // Up and Down bring back the messages sent before, unless the completions take them or the caret has a draft to move in.
  effect(() => {
    const recall = props.recall;
    if (!focused() || offered().length || !recall || !(recall.older || recall.newer)) return;
    const keys: Record<string, () => void> = {};
    if (recall.older) keys.up = () => recall.onOlder();
    if (recall.newer) keys.down = () => recall.onNewer();
    return keymap.bind(keys, { when: "always", overFocused: true });
  });
  effect(() => {
    const send = props.onAltSubmit;
    if (!focused() || offered().length || !send) return;
    return keymap.bind("alt+enter", () => send(), { when: "always", overFocused: true });
  });
  // The rows by completion id, so the highlighted one scrolls into view as the keys move it.
  const rows = new Map<string, ViewRef>();
  effect(() => {
    const choice = offered()[highlighted()];
    if (choice) untracked(() => rows.get(choice.id))?.reveal({ vertical: "nearest", animated: false });
  });
  const take = (choice: PromptCompletion) => {
    props.onChange(choice.fill);
    queueMicrotask(() => field?.setSelection(choice.fill.length));
  };
  effect(() => {
    const choices = offered();
    if (!choices.length) return;
    const current = () => choices[Math.min(untracked(highlighted), choices.length - 1)]!;
    const move = (by: number) => highlighted.update((at) => (at + by + choices.length) % choices.length);
    const keys: Record<string, () => void> = {
      up: () => move(-1),
      down: () => move(1),
      tab: () => take(current()),
      escape: () => props.onDismissCompletions?.(),
    };
    // Return sends a line that already is the completion.
    if (choices[Math.min(highlighted(), choices.length - 1)]!.fill.trim() !== props.value.trim()) keys.enter = () => take(current());
    return keymap.bind(keys, { when: "always", overFocused: true });
  });
  return (
    <View class="gap-1.5">
      <If when={offered().length}>
        <View class={`absolute bottom-full left-0 right-0 mb-2 ${popupSurface}`}>
          <Scroll class="max-h-64">
            <Each of={offered() as PromptCompletion[]} key={(choice) => choice.id}>
              {(choice, index) => (
                <View ref={(row) => rows.set(choice().id, row)}>
                  <Button
                    onPress={() => take(choice())}
                    selected={index() === highlighted()}
                    accessibilityLabel={`${choice().label}${choice().detail ? `, ${choice().detail}` : ""}`}
                    class="h-8 flex-row items-center gap-3 rounded-sm px-2 hover:bg-foreground/5 selected:bg-foreground/5"
                  >
                    <Text class="font-mono text-sm text-popover-foreground">{choice().label}</Text>
                    <Text class="flex-1 text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
                      {choice().detail}
                    </Text>
                    <If when={choice().tag}>
                      <Text class="text-xs text-muted-foreground">{choice().tag ?? ""}</Text>
                    </If>
                  </Button>
                </View>
              )}
            </Each>
          </Scroll>
        </View>
      </If>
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
