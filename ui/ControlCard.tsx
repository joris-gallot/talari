// Hermes' session controls above the composer: a card holding a row for each (the goal, the loop, the heartbeat),
// its name, where it stands, and its actions.
import type { JSX } from "nsh";
import { Text, View } from "nsh";
import { IconButton } from "./Button";
import { Icon, type IconName, type IconTone } from "./Icon";
import { glassSurface } from "./surface";

export interface ControlButton {
  label: string;
  icon: IconName;
  onPress: () => void;
  /** Its action is on its way. */
  loading?: boolean;
  disabled?: boolean;
}

/** The card, its rows as children, and `failure`, why the last action failed, under them. */
export function ControlCard(props: { children: JSX.Element; failure?: string | null; testID?: string }) {
  return (
    <View testID={props.testID} class={`rounded-lg border border-input p-1 ${glassSurface}`}>
      {props.children}
      <If when={props.failure}>
        <Text class="px-2 pb-1 text-xs text-destructive">{props.failure}</Text>
      </If>
    </View>
  );
}

/** One control: its icon in the tone of where it stands, its name, a line under it, `meta` and its actions at its end. */
export function ControlRow(props: {
  icon: IconName;
  tone: IconTone;
  title: string;
  line?: string | null;
  meta?: string | null;
  actions: readonly ControlButton[];
  testID?: string;
  children?: JSX.Element;
}) {
  return (
    <View testID={props.testID} class="flex-row items-start gap-2 py-1 pl-2 pr-1">
      <View class="h-7 justify-center">
        <Icon name={props.icon} size="sm" tone={props.tone} />
      </View>
      <View selectable class="min-w-0 flex-1 gap-0.5 py-1">
        <Text class="text-sm leading-5 text-foreground" style={{ numberOfLines: 2 }}>
          {props.title}
        </Text>
        <If when={props.line}>
          <Text class="text-xs leading-4 text-muted-foreground">{props.line}</Text>
        </If>
        {props.children}
      </View>
      <View class="h-7 flex-row items-center gap-1">
        <If when={props.meta}>
          <Text class="pr-1 text-xs tabular-nums text-muted-foreground">{props.meta}</Text>
        </If>
        <Each of={[...props.actions]} key={(action) => action.label}>
          {(action) => (
            <IconButton
              icon={action().icon}
              label={action().label}
              size="sm"
              tooltipPlacement="top"
              loading={action().loading}
              disabled={action().disabled}
              onPress={action().onPress}
            />
          )}
        </Each>
      </View>
    </View>
  );
}

/** A goal's subgoal, under its line. */
export function ControlSubrow(props: { text: string }) {
  return (
    <View class="flex-row items-start gap-1.5">
      <View class="h-4 justify-center">
        <Icon name="circle" size="xs" tone="muted" />
      </View>
      <Text class="flex-1 text-xs leading-4 text-muted-foreground">{props.text}</Text>
    </View>
  );
}
