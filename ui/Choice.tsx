import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { rowMotion } from "./motion";

/**
 * One option of a question: a letter badge and its text, with an optional muted note after it. A single choice is a
 * radio, a multiple one a checkbox; `picked` fills the badge.
 */
export function ChoiceRow(props: {
  label: string;
  badge: string;
  picked: boolean;
  multiple: boolean;
  note?: string;
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Button
      onPress={props.onPress}
      disabled={props.disabled}
      role={props.multiple ? "checkbox" : "radio"}
      accessibilityState={{ checked: props.picked }}
      accessibilityLabel={props.note ? `${props.label} ${props.note}` : props.label}
      testID={props.testID}
      class={`flex-row items-start gap-2 rounded-sm px-1.5 py-1 hover:bg-foreground/5 active:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-50 ${rowMotion}`}
    >
      <View
        class={`size-5 items-center justify-center rounded-sm border transition-colors duration-120 motion-reduce:transition-none ${
          props.picked ? "border-primary bg-primary" : "border-input bg-background"
        }`}
      >
        <Text class={`font-mono text-xs font-medium ${props.picked ? "text-primary-foreground" : "text-muted-foreground"}`}>{props.badge}</Text>
      </View>
      <Text class="flex-1 text-sm leading-5 text-foreground">
        {props.label}
        <Text class="text-muted-foreground">{props.note ? ` ${props.note}` : ""}</Text>
      </Text>
    </Button>
  );
}
