import { signal, Text, View } from "nsh";
import { Button, Select as BaseSelect } from "nsh/base";
import { Icon } from "./Icon";
import { focusRing, menuRow, popupSurface, wash } from "./classes";
import { rowMotion } from "./motion";

/** A choice of a `Select`: adjacent ones of one `group` show under its header. */
export type SelectOption = { value: string; title: string; group?: string; keywords?: string[] };

/** One value among many, behind a button that names it: a list at the button, filtered as the user types. */
export function Select(props: {
  label: string;
  value: string | null;
  options: SelectOption[];
  /** What the button says, when not the chosen option's title (a fuller one, or a value not among the options). */
  valueTitle?: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  testID?: string;
}) {
  const open = signal(false);
  const title = () => props.valueTitle ?? props.options.find((option) => option.value === props.value)?.title ?? props.value ?? "";
  return (
    <BaseSelect
      items={props.options}
      value={props.value}
      onChange={({ value }) => value !== null && value !== props.value && props.onChange(value)}
      onOpenChange={(event) => open.set(event.open)}
      searchable
      searchPlaceholder="Search"
      searchAccessibilityLabel={`Search ${props.label.toLowerCase()}`}
      accessibilityLabel={props.label}
      disabled={props.disabled}
      placement="bottom"
      align="end"
      offset={4}
      cover={false}
      popupClass={`w-64 max-h-80 ${popupSurface}`}
      popupStartingClass="opacity-0 scale-97 -translate-y-1"
      popupEndingClass="opacity-0 duration-120 ease-in"
      searchClass="mb-1 h-7 rounded-sm bg-foreground/5 px-2 text-sm text-foreground"
      itemClass={`h-7 flex-row items-center rounded-sm px-2 text-sm text-popover-foreground ${menuRow} selected:font-medium`}
      groupClass="px-2 pb-0.5 pt-2 text-xs font-medium text-muted-foreground"
      testID={props.testID}
      searchTestID={props.testID ? `${props.testID}-search` : undefined}
      trigger={
        <Button
          selected={open()}
          disabled={props.disabled}
          class={`h-7 max-w-64 flex-row items-center gap-1.5 rounded-md px-2 ${wash} selected:bg-foreground/10 disabled:opacity-50 ${focusRing} ${rowMotion}`}
        >
          <View class="min-w-0 shrink">
            <Text class="text-xs font-medium text-foreground" style={{ numberOfLines: 1 }}>
              {title()}
            </Text>
          </View>
          <Icon name="chevrons-up-down" size="xs" tone="muted" />
        </Button>
      }
    />
  );
}
