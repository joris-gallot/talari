import type { InputRef, JSX } from "nsh";
import { platform, signal, View } from "nsh";
import { Input } from "nsh/base";

/** The composer's frame: a growing multiline field over a row of actions. Return sends on the desktops. */
export function PromptInput(props: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  placeholder: string;
  label: string;
  /** The buttons under the field, start to end. */
  actions: JSX.Element;
  ref?: (input: InputRef) => void;
}) {
  // 20pt is one line at the composer's 15/20 type; it grows to five lines, then scrolls.
  const contentHeight = signal(20);
  return (
    <View class="gap-1 rounded-lg border border-input bg-background p-1.5 transition-colors duration-120 focus-within:border-ring/50">
      <Input
        ref={props.ref}
        value={props.value}
        onChange={({ value }) => props.onChange(value)}
        onSubmit={props.onSubmit}
        multiline
        submitBehavior={platform.desktop ? "submit" : "newline"}
        placeholder={props.placeholder}
        accessibilityLabel={props.label}
        onContentSizeChange={({ size }) => contentHeight.set(Math.min(100, Math.max(20, size.height)))}
        style={{ height: contentHeight() + 20 }}
        class="px-2.5 py-2.5 text-(length:--text-chat) leading-5 text-foreground placeholder:text-muted-foreground"
      />
      <View class="flex-row items-center gap-2">{props.actions}</View>
    </View>
  );
}
