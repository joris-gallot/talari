import { Text, View } from "nsh";
import { TooltipLabel } from "./Button";
import { Icon, type IconName } from "./Icon";

/** A quiet path of names after an icon, chevrons between them (a folder and its branch); `tooltip` says it whole. */
export function Crumbs(props: { icon: IconName; parts: readonly string[]; tooltip?: string; label: string; testID?: string }) {
  return (
    <View
      class="h-7 min-w-0 shrink flex-row items-center gap-1.5 px-2"
      accessible
      accessibilityLabel={props.label}
      tooltip={props.tooltip ? <TooltipLabel placement="top" text={props.tooltip} /> : undefined}
      testID={props.testID}
    >
      <Icon name={props.icon} size="sm" tone="muted" />
      <Each of={props.parts as string[]}>
        {(part, index) => (
          <>
            <If when={index() > 0}>
              <Icon name="chevron-right" size="xs" tone="muted" />
            </If>
            <Text class="shrink text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
              {part()}
            </Text>
          </>
        )}
      </Each>
    </View>
  );
}
