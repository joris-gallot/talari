import { Text } from "nsh";
import { Tab, Tabs } from "nsh/base";

/** A window's tabs, side by side on a track: the picked one sits on a pill that slides to the next. */
export function PageTabs<T extends string>(props: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  testID?: string;
}) {
  return (
    <Tabs
      orientation="horizontal"
      accessibilityLabel={props.label}
      testID={props.testID}
      class="flex-row gap-0.5 rounded-md bg-foreground/5 p-0.5"
      indicatorClass="inset-y-0.5 rounded-sm bg-tab shadow-sm"
    >
      <Each of={props.options}>
        {(option) => (
          <Tab
            selected={props.value === option().value}
            onPress={() => props.onChange(option().value)}
            testID={props.testID ? `${props.testID}-${option().value}` : undefined}
            class="h-6 items-center justify-center rounded-sm px-3 focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            <Text
              class={`text-sm transition-colors duration-120 motion-reduce:transition-none ${
                props.value === option().value ? "font-medium text-foreground" : "text-muted-foreground"
              }`}
            >
              {option().label}
            </Text>
          </Tab>
        )}
      </Each>
    </Tabs>
  );
}
