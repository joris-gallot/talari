// The Settings window's parts: its pages' sidebar rows and the inset-grouped cards of a page.
import { type JSX, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon, type IconName } from "./Icon";
import { rowMotion } from "./motion";

/** A page of the Settings sidebar: its icon in a small square, its name, the current page's fill. */
export function SettingsNavRow(props: { icon: IconName; label: string; selected: boolean; onPress: () => void }) {
  return (
    <Button
      onPress={props.onPress}
      selected={props.selected}
      accessibilityLabel={props.label}
      class={`group h-8 flex-row items-center gap-2 rounded-md px-2 focus-visible:ring-2 focus-visible:ring-ring/60 ${
        props.selected ? "bg-sidebar-accent" : "hover:bg-foreground/5 active:bg-foreground/10"
      } ${rowMotion}`}
    >
      <View class="size-5 items-center justify-center rounded-sm bg-foreground/10">
        <Icon name={props.icon} size="xs" />
      </View>
      <Text
        class={`text-sm ${props.selected ? "text-sidebar-foreground" : "text-sidebar-foreground/85 group-hover:text-sidebar-foreground"}`}
      >
        {props.label}
      </Text>
    </Button>
  );
}

/** A card of related settings, with a muted title above it and a footnote under it. */
export function SettingsGroup(props: { title?: string; footnote?: JSX.Element; children?: JSX.Element; testID?: string }) {
  return (
    <View class="gap-1.5" testID={props.testID}>
      <If when={props.title}>
        <Text role="header" class="px-3 text-xs font-medium text-muted-foreground">
          {props.title}
        </Text>
      </If>
      <View class="overflow-hidden rounded-lg border border-border bg-card">{props.children}</View>
      <If when={props.footnote}>
        <View class="px-3">{props.footnote}</View>
      </If>
    </View>
  );
}

/** A footnote's text: muted, under its card. */
export function SettingsNote(props: { children?: JSX.Element; tone?: "muted" | "destructive" }) {
  return <Text class={`text-xs ${props.tone === "destructive" ? "text-destructive" : "text-muted-foreground"}`}>{props.children}</Text>;
}

/** A row of a card: its label (and what it does) at the start, its value or control at the end. */
export function SettingsRow(props: { label?: string; detail?: string; children?: JSX.Element }) {
  return (
    <View class="min-h-10 flex-row items-center gap-3 px-3 py-2">
      <If when={props.label}>
        <View class="min-w-0 flex-1 gap-0.5">
          <Text class="text-sm text-card-foreground">{props.label}</Text>
          <If when={props.detail}>
            <Text class="text-xs text-muted-foreground">{props.detail}</Text>
          </If>
        </View>
      </If>
      {props.children}
    </View>
  );
}

/** A row of a card holding its own layout (a switch, a field). */
export function SettingsCell(props: { children?: JSX.Element }) {
  return <View class="min-h-10 justify-center px-3 py-2">{props.children}</View>;
}

/** The inset hairline between two rows of a card. */
export function SettingsDivider() {
  return <View class="ml-3 h-px bg-border" />;
}

/** A row of a card picking one of its siblings: what leads it, its label and detail, the picked one checked on the selection fill. */
export function SettingsChoiceRow(props: {
  leading?: JSX.Element;
  label: string;
  detail?: string | null;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Button
      onPress={props.onPress}
      selected={props.selected}
      accessibilityLabel={props.detail ? `${props.label}, ${props.detail}` : props.label}
      testID={props.testID}
      class={`min-h-10 flex-row items-center gap-3 px-3 py-2 focus-visible:ring-2 focus-visible:ring-ring/60 ${
        props.selected ? "bg-foreground/5" : "hover:bg-foreground/5 active:bg-foreground/10"
      } ${rowMotion}`}
    >
      {props.leading}
      <View class="min-w-0 flex-1 gap-0.5">
        <Text class="text-sm text-card-foreground" style={{ numberOfLines: 1 }}>
          {props.label}
        </Text>
        <If when={props.detail}>
          <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
            {props.detail}
          </Text>
        </If>
      </View>
      <If when={props.selected}>
        <Icon name="check" size="sm" tone="primary" />
      </If>
    </Button>
  );
}
