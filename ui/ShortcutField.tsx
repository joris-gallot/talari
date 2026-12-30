// A command's keyboard shortcut, recorded by pressing it: the field shows the keys as the menus do, and while it
// records it takes every key pressed, before the menus' and the app's.
import { type KeyEvent, type ViewRef, Text, View } from "nsh";
import { TooltipLabel } from "./Button";
import { focusRing, wash } from "./classes";
import { keystrokeOf } from "./keystroke";

/**
 * `label` is the shortcut as the menus show it (`⇧⌘E`), `null` for none. Pressing the field starts recording
 * (`onStart`); the next key pressed with its modifiers is `onRecord`'s, Delete or Backspace alone `onClear`'s, and
 * Escape alone or the focus leaving ends it (`onStop`).
 */
export function ShortcutField(props: {
  name: string;
  label: string | null;
  recording: boolean;
  onStart: () => void;
  onRecord: (keystroke: string) => void;
  onClear: () => void;
  onStop: () => void;
  testID?: string;
}) {
  let field: ViewRef | undefined;
  const keyDown = (event: KeyEvent) => {
    if (!props.recording || event.repeat) return;
    const { control, alt, shift, platform } = event.modifiers;
    const bare = !control && !alt && !shift && !platform;
    if (bare && event.key === "Escape") return props.onStop();
    if (bare && (event.key === "Backspace" || event.key === "Delete")) return props.onClear();
    const keystroke = keystrokeOf(event);
    if (keystroke) props.onRecord(keystroke);
  };
  return (
    <View
      ref={(view) => (field = view)}
      role="button"
      accessibilityLabel={props.recording ? `${props.name}: type a shortcut` : `${props.name}: ${props.label ?? "no shortcut"}`}
      accessibilityState={{ selected: props.recording }}
      focusable
      captureKeys={props.recording ? "all" : "none"}
      onKeyDown={keyDown}
      onBlur={() => props.recording && props.onStop()}
      onPress={() => {
        if (props.recording) return;
        props.onStart();
        field?.focus();
      }}
      tooltip={props.recording ? undefined : <TooltipLabel text="Press to record a shortcut" />}
      testID={props.testID}
      class={`h-7 w-30 items-center justify-center rounded-md border px-2 transition duration-120 motion-reduce:transition-none ${focusRing} ${
        props.recording ? "border-primary ring-2 ring-primary/40" : `border-input ${wash}`
      }`}
    >
      <Text class={`text-sm ${props.recording || !props.label ? "text-muted-foreground" : "font-medium text-card-foreground"}`} style={{ numberOfLines: 1 }}>
        {props.recording ? "Type a shortcut" : (props.label ?? "None")}
      </Text>
    </View>
  );
}
