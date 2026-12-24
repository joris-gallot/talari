import { Text, View } from "nsh";

export type StatusTone = "ok" | "busy" | "off" | "error";

const dot: Record<StatusTone, string> = {
  ok: "bg-success",
  busy: "bg-primary animate-pulse motion-reduce:animate-none",
  off: "bg-muted-foreground/50",
  error: "bg-destructive",
};

/** A state named in words, with a dot beside it (never the color alone). */
export function StatusDot(props: { tone: StatusTone; label: string }) {
  return (
    <View class="flex-row items-center gap-1.5" accessibilityLabel={props.label} accessible>
      <View class={`size-2 rounded-full transition-colors duration-120 ${dot[props.tone]}`} />
      <Text class="text-xs text-muted-foreground">{props.label}</Text>
    </View>
  );
}
