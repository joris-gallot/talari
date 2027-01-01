import { Text, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { focusRing, wash } from "./classes";
import { controlMotion } from "./motion";

/**
 * A version of a file, one of a list where one is compared: a row of 32, when it was kept, why in muted text, and
 * "Current" at its end for the file as it is; the one compared on the foreground at 8%.
 */
export function VersionRow(props: { when: string; reason: string; current: boolean; picked: boolean; onPress: () => void }) {
  const spoken = () => [props.when, props.reason, props.current ? "current" : ""].filter(Boolean).join(", ");
  return (
    <BaseButton
      onPress={props.onPress}
      role="radio"
      accessibilityState={{ checked: props.picked }}
      accessibilityLabel={spoken()}
      class={`h-8 flex-row items-center gap-2 rounded-md px-2 ${props.picked ? "bg-foreground/8" : wash} ${focusRing} ${controlMotion}`}
    >
      <Text style={{ numberOfLines: 1 }} class="shrink-0 text-xs tabular-nums text-foreground">
        {props.when}
      </Text>
      <Text style={{ numberOfLines: 1 }} class="min-w-0 shrink text-xs text-muted-foreground">
        {props.reason}
      </Text>
      <View class="flex-1" />
      <If when={props.current}>
        <View class="shrink-0 rounded-sm bg-foreground/8 px-1.5 py-0.5">
          <Text class="text-xs text-muted-foreground">Current</Text>
        </View>
      </If>
    </BaseButton>
  );
}
