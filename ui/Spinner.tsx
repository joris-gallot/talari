import { Icon, type IconSize, type IconTone } from "./Icon";

/** Work in progress with no known length; rests under reduced motion. */
export function Spinner(props: { size?: IconSize; tone?: IconTone; class?: string }) {
  return (
    <Icon
      name="loader-circle"
      size={props.size ?? "md"}
      tone={props.tone ?? "muted"}
      class={`animate-spin motion-reduce:animate-none ${props.class ?? ""}`}
    />
  );
}
