import { Icon } from "./Icon";

/** A disclosure's chevron: pointing right, turned 90° down while `open`, `fast`. */
export function Chevron(props: { open: boolean }) {
  return (
    <Icon
      name="chevron-right"
      size="xs"
      tone="muted"
      class={`transition-transform duration-180 ease-out motion-reduce:transition-none ${props.open ? "rotate-90" : ""}`}
    />
  );
}
