// A small button that copies a text, then says Copied for a moment.
import { cleanup, Clipboard, signal } from "nsh";
import { IconButton } from "./Button";

export function CopyButton(props: { text: string; label: string; class?: string }) {
  const copied = signal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => clearTimeout(timer));
  const copy = async () => {
    await Clipboard.writeText(props.text);
    copied.set(true);
    clearTimeout(timer);
    timer = setTimeout(() => copied.set(false), 1500);
  };
  return (
    <IconButton
      icon={copied() ? "check" : "copy"}
      swap={["copy", "check"]}
      label={copied() ? "Copied" : props.label}
      size="sm"
      class={props.class}
      onPress={() => void copy()}
    />
  );
}
