import type { InputRef, ViewRef } from "nsh";
import { signal, Text, View } from "nsh";
import { Input, type ScrollbarTheme } from "nsh/base";
import { CopyButton } from "./CopyButton";
import { SavedNote } from "./Settings";

// The platform's indicator sits inside the padding; this bar lies on the editor's frame, against its border, as an overlay scroller.
const editorScrollbar: ScrollbarTheme = {
  mode: "hover",
  motion: { idle: 1200, enter: 120, exit: 240, entrance: "fade", thumbHoverEntrance: "fade" },
  vertical: {
    class: "absolute inset-y-0 right-0 w-3 items-end py-1.5 pr-1",
    thumbClass: "w-1.5 rounded-full bg-foreground/25 transition-all duration-180 hover:w-2 hover:bg-foreground/40 active:w-2 active:bg-foreground/40 motion-reduce:transition-none",
  },
};

/** A labelled text field with its help or error line under it, which can be selected and copied. */
export function Field(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Shown once the app has checked the value. */
  error?: string | null;
  help?: string;
  /** A text the help names that the user runs elsewhere (a command): a button at the help line's end copies it. */
  copy?: { text: string; label: string };
  /** The value was just saved: the help line says so (`savedFlash`). */
  saved?: boolean;
  placeholder?: string;
  masked?: boolean;
  keyboardType?: "default" | "url";
  returnKeyType?: "next" | "done";
  /** The whole text is selected when the field takes the focus (a rename). */
  selectOnFocus?: boolean;
  onSubmit?: () => void;
  /** The focus left the field (a value saved as it is left). */
  onBlur?: () => void;
  /** Three lines high, wrapping: Return still submits, Shift-Return breaks a line. */
  multiline?: boolean;
  /** With `multiline`: filling the room it is given (a large dialog), for a long text (a memory). */
  tall?: boolean;
  maxLength?: number;
  testID?: string;
  ref?: (input: InputRef) => void;
}) {
  const line = signal<ViewRef>();
  const message = () => props.error ?? props.help;
  return (
    <View class={`gap-1.5 ${props.multiline && props.tall ? "flex-1" : ""}`}>
      <Text class="text-sm font-medium text-foreground">{props.label}</Text>
      <Input
        ref={props.ref}
        value={props.value}
        onChange={({ value }) => props.onChange(value)}
        onSubmit={() => props.onSubmit?.()}
        onBlur={() => props.onBlur?.()}
        multiline={props.multiline}
        scrollbar={props.multiline && props.tall ? editorScrollbar : undefined}
        submitBehavior={props.multiline ? "blurAndSubmit" : undefined}
        maxLength={props.maxLength}
        testID={props.testID}
        placeholder={props.placeholder}
        accessibilityLabel={props.label}
        accessibilityState={{ invalid: !!props.error }}
        accessibilityDescribedBy={message() ? line() ?? null : null}
        masked={props.masked}
        autoComplete={props.masked ? "current-password" : undefined}
        keyboardType={props.keyboardType}
        returnKeyType={props.returnKeyType}
        selectTextOnFocus={props.selectOnFocus}
        class={`${props.multiline ? `${props.tall ? "min-h-18 flex-1" : "h-18"} py-1.5 leading-5` : "h-8"} rounded-md border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground transition-colors duration-120 ${
          props.error ? "border-destructive" : "border-input focus:border-ring"
        }`}
      />
      <If when={props.saved && !props.error} else={
        <If when={message()}>
          <View class="flex-row items-start gap-1">
            <View selectable class={`min-w-0 ${props.copy && !props.error ? "shrink" : "flex-1"}`}>
              <Text ref={line} class={`text-xs ${props.error ? "text-destructive" : "text-muted-foreground"}`}>
                {message()}
              </Text>
            </View>
            <If when={props.error ? null : props.copy}>
              {(copy) => <CopyButton text={copy().text} label={copy().label} class="-mt-1 -mb-1" />}
            </If>
          </View>
        </If>
      }>
        <SavedNote />
      </If>
    </View>
  );
}

/** A one-line field whose context names it (an answer in a card): no visible label, its name is for screen readers. */
export function InlineField(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Input
      value={props.value}
      onChange={({ value }) => props.onChange(value)}
      onSubmit={() => props.onSubmit?.()}
      placeholder={props.placeholder}
      accessibilityLabel={props.label}
      readonly={props.disabled}
      returnKeyType="done"
      testID={props.testID}
      class="h-8 flex-1 rounded-md border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground transition-colors duration-120 focus:border-ring"
    />
  );
}

/** A long text to edit, filling the room it is given and scrolling inside (an agent's personality). */
export function TextEditor(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  readonly?: boolean;
  testID?: string;
}) {
  return (
    <Input
      value={props.value}
      onChange={({ value }) => props.onChange(value)}
      multiline
      placeholder={props.placeholder}
      accessibilityLabel={props.label}
      readonly={props.readonly}
      testID={props.testID}
      scrollbar={editorScrollbar}
      class="flex-1 rounded-lg border border-border bg-card px-4 py-3 text-sm leading-6 text-card-foreground placeholder:text-muted-foreground transition-colors duration-120 focus:border-ring"
    />
  );
}
