import { type InputRef, keymap, View } from "nsh";
import { Input } from "nsh/base";
import { IconButton } from "./Button";
import { Icon } from "./Icon";
import { Spinner } from "./Spinner";

/** Where it sits: on an opaque surface, or on the chrome, which the window's ground shows through (a wash of the text's color). */
export type SearchFieldSurface = "solid" | "chrome";

const surfaceClass: Record<SearchFieldSurface, string> = { solid: "bg-background", chrome: "bg-foreground/5" };

/** A compact search field: a search icon (a spinner while `busy`), and a clear button once there is text. Escape clears it. */
export function SearchField(props: {
  surface?: SearchFieldSurface;
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
  busy?: boolean;
  ref?: (input: InputRef) => void;
}) {
  let unbindEscape: (() => void) | undefined;
  return (
    <View class={`h-7 flex-row items-center gap-1.5 rounded-md border border-input ${surfaceClass[props.surface ?? "solid"]} pl-2 transition-colors duration-120 focus-within:border-ring/50 motion-reduce:transition-none`}>
      <If when={props.busy} else={<Icon name="search" size="sm" tone="muted" />}>
        <Spinner size="sm" />
      </If>
      <Input
        ref={props.ref}
        value={props.value}
        onChange={({ value }) => props.onChange(value)}
        placeholder={props.placeholder}
        accessibilityLabel={props.label}
        autoCorrect={false}
        autoCapitalize="none"
        submitBehavior="submit"
        onFocus={() => {
          unbindEscape = keymap.bind("escape", () => props.onChange(""), { when: "always", overFocused: true });
        }}
        onBlur={() => unbindEscape?.()}
        class="min-w-0 flex-1 self-stretch text-sm text-foreground placeholder:text-muted-foreground"
      />
      <View class={`transition-opacity duration-180 motion-reduce:transition-none ${props.value ? "opacity-100" : "opacity-0"}`}>
        <IconButton icon="x" label="Clear search" size="sm" tooltip={false} disabled={!props.value} onPress={() => props.onChange("")} />
      </View>
    </View>
  );
}
