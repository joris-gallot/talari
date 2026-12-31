import { Text, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { focusRing, wash } from "./classes";
import { Icon, type IconName } from "./Icon";
import { controlMotion } from "./motion";

/** A command in a list, as the panel's launcher offers them: its icon, its name, and its key in a muted key cap at the end. */
export function CommandRow(props: { icon: IconName; label: string; keyCap?: string; onPress: () => void }) {
  return (
    <BaseButton
      onPress={props.onPress}
      accessibilityLabel={props.label}
      class={`h-8 flex-row items-center gap-2.5 rounded-md px-2 ${wash} ${focusRing} ${controlMotion}`}
    >
      <Icon name={props.icon} size="md" tone="muted" />
      <Text class="flex-1 text-sm text-foreground">{props.label}</Text>
      <If when={props.keyCap}>
        {(key) => (
          <View class="h-5 min-w-5 items-center justify-center rounded-sm bg-foreground/8 px-1">
            <Text class="text-xs text-muted-foreground">{key()}</Text>
          </View>
        )}
      </If>
    </BaseButton>
  );
}
