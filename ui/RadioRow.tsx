import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { focusRing, wash } from "./classes";
import { Icon } from "./Icon";
import { rowMotion } from "./motion";
import { Spinner } from "./Spinner";

/**
 * One choice of a list where one is in use (a toolset's providers): a ring, filled when picked, its label with a muted
 * note after it, a muted line of what it is, and its state at the end (`ready` with a check in `success`).
 */
export function RadioRow(props: {
  label: string;
  note?: string | null;
  detail?: string;
  state?: { text: string; ready: boolean } | null;
  picked: boolean;
  /** Being picked: a spinner in the ring. */
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const spoken = () => [props.label, props.note, props.state?.text].filter(Boolean).join(", ");
  return (
    <Button
      onPress={props.onPress}
      disabled={props.disabled}
      role="radio"
      accessibilityState={{ checked: props.picked, busy: !!props.busy }}
      accessibilityLabel={spoken()}
      accessibilityHint={props.detail}
      testID={props.testID}
      class={`flex-row items-start gap-3 rounded-md px-2 py-2 ${wash} ${focusRing} disabled:opacity-50 ${rowMotion}`}
    >
      <View class="h-5 w-4 items-center justify-center">
        <If
          when={props.busy}
          else={
            <View
              class={`size-4 items-center justify-center rounded-full border-2 transition-colors duration-180 motion-reduce:transition-none ${
                props.picked ? "border-primary" : "border-input"
              }`}
            >
              <If when={props.picked}>
                <View class="size-1.5 rounded-full bg-primary" />
              </If>
            </View>
          }
        >
          <Spinner size="sm" />
        </If>
      </View>
      <View class="min-w-0 flex-1 gap-0.5">
        <Text class="text-sm leading-5 text-popover-foreground">
          {props.label}
          <Text class="text-muted-foreground">{props.note ? `  ${props.note}` : ""}</Text>
        </Text>
        <If when={props.detail}>
          <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 2 }}>
            {props.detail}
          </Text>
        </If>
      </View>
      <If when={props.state}>
        {(state) => (
          <View class="h-5 flex-row items-center gap-1">
            <If when={state().ready}>
              <Icon name="circle-check" size="xs" tone="success" />
            </If>
            <Text class="text-xs text-muted-foreground">{state().text}</Text>
          </View>
        )}
      </If>
    </Button>
  );
}
