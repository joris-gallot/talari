import type { InputRef, ViewRef } from "nsh";
import { signal, Text, View } from "nsh";
import { Input } from "nsh/base";

/** A labelled text field with its help or error line under it. */
export function Field(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Shown once the app has checked the value. */
  error?: string | null;
  help?: string;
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
  maxLength?: number;
  testID?: string;
  ref?: (input: InputRef) => void;
}) {
  const line = signal<ViewRef>();
  const message = () => props.error ?? props.help;
  return (
    <View class="gap-1.5">
      <Text class="text-sm font-medium text-foreground">{props.label}</Text>
      <Input
        ref={props.ref}
        value={props.value}
        onChange={({ value }) => props.onChange(value)}
        onSubmit={() => props.onSubmit?.()}
        onBlur={() => props.onBlur?.()}
        multiline={props.multiline}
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
        class={`${props.multiline ? "h-18 py-1.5 leading-5" : "h-8"} rounded-md border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground transition-colors duration-120 ${
          props.error ? "border-destructive" : "border-input focus:border-ring"
        }`}
      />
      <If when={message()}>
        <Text ref={line} class={`text-xs ${props.error ? "text-destructive" : "text-muted-foreground"}`}>
          {message()}
        </Text>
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
      class="flex-1 rounded-lg border border-border bg-card px-4 py-3 text-sm leading-6 text-card-foreground placeholder:text-muted-foreground transition-colors duration-120 focus:border-ring"
    />
  );
}
