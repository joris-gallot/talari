// The Settings window's parts: its pages' sidebar rows and the inset-grouped cards of a page.
import { cleanup, type JSX, signal, Text, View, type ViewProps } from "nsh";
import { Button } from "nsh/base";
import { TooltipLabel } from "./Button";
import { Icon, type IconName } from "./Icon";
import { rowMotion } from "./motion";
import { ProviderLogo } from "./ProviderLogo";
import { Chevron } from "./Chevron";
import { focusRing, wash } from "./classes";

/**
 * A row of a Settings-like window's sidebar: a page (its icon in a small square) or an item (`leading`, an avatar,
 * and a muted `detail` under its name, after its model provider's logo with `provider`), the current one's fill. With `expanded`, it heads a tree's branch: a chevron
 * at its end turns as its rows (`SettingsNavSubRow`) show under it. With `opensWindow`, it opens another window: an arrow at
 * its end, and that text (the window's name and shortcut) in its tooltip.
 */
export function SettingsNavRow(props: {
  icon?: IconName;
  leading?: JSX.Element;
  label: string;
  detail?: string | null;
  provider?: string | null;
  selected: boolean;
  expanded?: boolean;
  opensWindow?: string;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Button
      onPress={props.onPress}
      selected={props.selected}
      expanded={props.expanded}
      accessibilityLabel={props.detail ? `${props.label}, ${props.detail}` : props.label}
      tooltip={props.opensWindow ? <TooltipLabel text={props.opensWindow} /> : undefined}
      testID={props.testID}
      class={`group flex-row items-center gap-2 rounded-md px-2 ${focusRing} ${props.detail ? "h-11" : "h-8"} ${
        props.selected ? "bg-sidebar-accent" : `${wash}`
      } ${rowMotion}`}
    >
      <If when={props.icon} else={props.leading}>
        {(icon) => (
          <View class="size-5 items-center justify-center rounded-sm bg-foreground/10">
            <Icon name={icon()} size="xs" />
          </View>
        )}
      </If>
      <View class="min-w-0 flex-1 gap-0.5">
        <Text
          class={`text-sm ${props.selected ? "text-sidebar-foreground" : "text-sidebar-foreground/85 group-hover:text-sidebar-foreground"}`}
          style={{ numberOfLines: 1 }}
        >
          {props.label}
        </Text>
        <If when={props.detail}>
          <View class="flex-row items-center gap-1">
            <If when={props.provider}>{(provider) => <ProviderLogo provider={provider()} size="xs" />}</If>
            <Text class="shrink text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
              {props.detail}
            </Text>
          </View>
        </If>
      </View>
      <If when={props.expanded !== undefined}>
        <Chevron open={!!props.expanded} />
      </If>
      <If when={props.opensWindow}>
        <Icon name="arrow-up-right" size="xs" tone="muted" />
      </If>
    </Button>
  );
}

/** A row of a tree's branch in a Settings-like sidebar, lined up with its head's name (after a 28 avatar). */
export function SettingsNavSubRow(props: { label: string; selected: boolean; onPress: () => void; testID?: string }) {
  return (
    <Button
      onPress={props.onPress}
      selected={props.selected}
      accessibilityLabel={props.label}
      testID={props.testID}
      class={`group h-7 flex-row items-center rounded-md pl-11 pr-2 ${focusRing} ${
        props.selected ? "bg-sidebar-accent" : `${wash}`
      } ${rowMotion}`}
    >
      <Text
        class={`text-sm ${props.selected ? "text-sidebar-foreground" : "text-sidebar-foreground/85 group-hover:text-sidebar-foreground"}`}
        style={{ numberOfLines: 1 }}
      >
        {props.label}
      </Text>
    </Button>
  );
}

/** A card of related settings, with a muted title above it (and a command at its end) and a footnote under it. */
export function SettingsGroup(props: {
  title?: string;
  action?: JSX.Element;
  footnote?: JSX.Element;
  children?: JSX.Element;
  testID?: string;
  /** Files dropped on the card; while one is over it, the card takes a `primary` ring. */
  onFileDrop?: (drop: FileDrop) => void;
}) {
  const over = signal(false);
  return (
    <View
      class="gap-1.5"
      testID={props.testID}
      onFileDragEnter={props.onFileDrop ? () => over.set(true) : undefined}
      onFileDragLeave={props.onFileDrop ? () => over.set(false) : undefined}
      onFileDrop={
        props.onFileDrop
          ? (drop) => {
              over.set(false);
              props.onFileDrop?.(drop);
            }
          : undefined
      }
    >
      <If when={props.title}>
        <View class={`flex-row items-center justify-between gap-3 pl-3 ${props.action ? "-my-1 h-6" : "pr-3"}`}>
          <Text role="header" class="text-xs font-medium text-muted-foreground">
            {props.title}
          </Text>
          {props.action}
        </View>
      </If>
      <View class={`rounded-lg border border-border bg-card ${over() ? "ring-2 ring-primary" : ""}`}>{props.children}</View>
      <If when={props.footnote}>
        <View class="px-3">{props.footnote}</View>
      </If>
    </View>
  );
}

/** What a card hears dropped on it: local files' URLs, files given with their bytes (the Web), web links. */
export type FileDrop = Parameters<NonNullable<ViewProps["onFileDrop"]>>[0];

/** A footnote's text, which can be selected: muted, under its card; with `saved`, the check and Saved in its place. */
/** A section's line: `error` in destructive when there is one, else `note` in its tone, else the children. */
export function SettingsNote(props: {
  children?: JSX.Element;
  tone?: "muted" | "destructive";
  saved?: boolean;
  error?: string | null;
  note?: { text: string; tone: "muted" | "destructive" } | null;
}) {
  const tone = () => (props.error ? "destructive" : (props.note?.tone ?? props.tone));
  return (
    <If
      when={props.saved}
      else={
        <View selectable>
          <Text class={`text-xs ${tone() === "destructive" ? "text-destructive" : "text-muted-foreground"}`}>
            {props.error || props.note?.text || props.children}
          </Text>
        </View>
      }
    >
      <SavedNote />
    </If>
  );
}

/** What a help line says for a moment once a change is saved: a check and Saved, read out by screen readers. */
export function SavedNote() {
  return (
    <View class="flex-row items-center gap-1" accessibilityLiveRegion="polite" accessibilityLabel="Saved">
      <Icon name="check" size="xs" tone="success" />
      <Text class="text-xs text-muted-foreground">Saved</Text>
    </View>
  );
}

/** Whether a Saved note shows: `flash()` once a change is saved shows it for `ms`, `clear()` hides it. */
export function savedFlash(ms = 2000) {
  const shown = signal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const clear = () => {
    clearTimeout(timer);
    shown.set(false);
  };
  cleanup(() => clearTimeout(timer));
  return {
    shown: () => shown(),
    flash() {
      clearTimeout(timer);
      shown.set(true);
      timer = setTimeout(() => shown.set(false), ms);
    },
    clear,
  };
}

/** A row of a card: its label (and what it does) at the start, its value or control at the end. */
export function SettingsRow(props: {
  label?: string;
  detail?: string;
  /** The most lines `detail` takes; all it needs by default. */
  detailLines?: number;
  /** A second muted line, after `detail` (where an item comes from). */
  meta?: string | null;
  /** An address the row stands for (a gateway's), after `detail`, in monospace as identifiers are. */
  address?: string | null;
  /** Why the row's action failed, under the rest, in `destructive`. */
  error?: string | null;
  children?: JSX.Element;
}) {
  return (
    <View class="min-h-10 flex-row items-center gap-3 px-3 py-2">
      <If when={props.label}>
        <View class="min-w-0 flex-1 gap-0.5">
          <Text class="text-sm text-card-foreground">{props.label}</Text>
          <If when={props.detail}>
            <Text class="text-xs text-muted-foreground" style={{ numberOfLines: props.detailLines ?? 0 }}>
              {props.detail}
            </Text>
          </If>
          <If when={props.meta}>
            <Text class="text-xs text-muted-foreground">{props.meta}</Text>
          </If>
          <If when={props.address}>
            <Text class="font-mono text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
              {props.address}
            </Text>
          </If>
          <If when={props.error}>
            <View selectable>
              <Text class="text-xs text-destructive">{props.error}</Text>
            </View>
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

/** A group's rows, one per item with a divider between them; `empty` says why there are none. */
export function SettingsList<T>(props: {
  of: readonly T[];
  key: (item: T) => unknown;
  empty?: string;
  children: (item: () => T, index: () => number) => JSX.Element;
}) {
  return (
    <If
      when={props.of.length}
      else={
        <If when={props.empty}>
          <SettingsRow>
            <SettingsNote>{props.empty}</SettingsNote>
          </SettingsRow>
        </If>
      }
    >
      <Each of={props.of} key={props.key}>
        {(item, index) => (
          <>
            <If when={index() > 0}>
              <SettingsDivider />
            </If>
            {props.children(item, index)}
          </>
        )}
      </Each>
    </If>
  );
}
