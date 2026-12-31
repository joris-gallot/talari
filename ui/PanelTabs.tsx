import { Scroll, Text, View } from "nsh";
import { Button as BaseButton, Tab, Tabs } from "nsh/base";
import { IconButton } from "./Button";
import { focusRing } from "./classes";
import { Icon, type IconName } from "./Icon";

/** A tab of the panel: what it shows, by its icon and label. */
export interface PanelTabLabel {
  id: string;
  icon: IconName;
  label: string;
}

/**
 * The panel's row of tabs, 36 high: each its icon and label, the selected one on a fill, a close button at its end on
 * the selected tab and under the pointer; a plus after them opens a new one, while one is selected. It scrolls sideways
 * when they overflow.
 */
export function PanelTabs(props: {
  tabs: readonly PanelTabLabel[];
  /** null: none, the launcher shows. */
  selected: string | null;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onAdd: () => void;
}) {
  return (
    <View class="h-9 flex-row items-center gap-1 px-1.5">
      <Scroll horizontal scrollbar={false} class="min-w-0 shrink">
        <Tabs orientation="horizontal" accessibilityLabel="Panel tabs" class="flex-row items-center gap-0.5">
          <Each of={props.tabs} key={(tab) => tab.id}>
            {(tab) => (
              <View class="group flex-row items-center">
                <Tab
                  selected={tab().id === props.selected}
                  onPress={() => props.onSelect(tab().id)}
                  accessibilityDescription="Close it with its button"
                  class={`h-7 max-w-44 flex-row items-center gap-1.5 rounded-sm pl-2 pr-6 transition-colors duration-120 hover:bg-foreground/5 selected:bg-foreground/8 motion-reduce:transition-none ${focusRing}`}
                >
                  <Icon name={tab().icon} size="sm" tone="muted" />
                  <Text
                    style={{ numberOfLines: 1, textOverflow: "ellipsis-middle" }}
                    class={`shrink text-xs ${tab().id === props.selected ? "text-foreground" : "text-foreground/70 group-hover:text-foreground"}`}
                  >
                    {tab().label}
                  </Text>
                </Tab>
                <BaseButton
                  onPress={() => props.onClose(tab().id)}
                  accessibilityLabel={`Close ${tab().label}`}
                  class={`absolute right-1 size-5 items-center justify-center rounded-sm transition-opacity duration-120 hover:bg-foreground/10 motion-reduce:transition-none ${focusRing} ${
                    tab().id === props.selected ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                  }`}
                >
                  <Icon name="x" size="xs" tone="muted" />
                </BaseButton>
              </View>
            )}
          </Each>
        </Tabs>
      </Scroll>
      {/* With none selected the launcher shows already: a new tab would be what is there. */}
      <If when={props.selected !== null}>
        <IconButton icon="plus" label="New tab" size="sm" onPress={props.onAdd} />
      </If>
    </View>
  );
}
