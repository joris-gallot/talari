import { Text, View } from "nsh";
import { Button } from "./Button";

/** What did not load, and Try again: centered where the content fills the space, at the start in a list or a menu. */
export function LoadFailed(props: { message: string; onRetry: () => void; align?: "center" | "start" }) {
  const center = props.align === "center";
  return (
    <View class={center ? "items-center gap-3" : "items-start gap-2"}>
      <Text class={`text-sm text-muted-foreground ${center ? "text-center" : ""}`}>{props.message}</Text>
      <Button label="Try again" size="sm" variant="outline" onPress={props.onRetry} />
    </View>
  );
}
