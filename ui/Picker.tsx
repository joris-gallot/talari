import { computed, effect, type JSX, Scroll, signal, Text, untracked, View } from "nsh";
import { Button, Command, type CommandRef, Popover, Tab, Tabs } from "nsh/base";
import { TooltipLabel } from "./Button";
import { LoadFailed } from "./LoadFailed";
import { Icon } from "./Icon";
import { rowMotion } from "./motion";
import { ProviderLogo } from "./ProviderLogo";
import { LoadingSpinner } from "./Skeleton";
import { focusRing, popupSurface, wash } from "./classes";

// Popups above the composer grow from 0.97 and slide 4pt up from it (`fast`), and fade out faster (`instant`).
const popup = {
  popupClass: `${popupSurface}`,
  popupStartingClass: "opacity-0 scale-97 translate-y-1",
  popupEndingClass: "opacity-0 duration-120 ease-in",
} as const;

/** A model of a `ModelMenu`: `provider` is its tab's id, `tag` shows muted after its label, `detail` at the row's end. */
export interface ModelMenuItem {
  id: string;
  label: string;
  tag?: string;
  provider: string;
  detail?: string;
  keywords?: string[];
}

/** A provider tab of a `ModelMenu`: its logo, and its name for screen readers and the tooltip. */
export interface ModelMenuTab {
  id: string;
  name: string;
}

/**
 * The model of a conversation, from one popup above its button (under it with `placement` "bottom", in a form):
 * provider tabs, a search over every provider, the tab's models, then `footer` (the reasoning effort).
 */
export function ModelMenu(props: {
  /** The model as the button shows it, and what follows it muted (the effort). */
  label: string;
  suffix?: string | null;
  /** The current model's provider: its logo on the button, its tab selected on opening. */
  provider: string | null;
  tabs: readonly ModelMenuTab[];
  items: readonly ModelMenuItem[];
  value: string | null;
  onSelect: (id: string) => void;
  placeholder: string;
  /** The list is loading, or did not load (`onRetry` tries again). */
  state: "loading" | "ready" | "failed";
  onRetry: () => void;
  footer?: JSX.Element;
  footerShown?: boolean;
  placement?: "top" | "bottom";
  /** Which of the button's edges the popup lines up with: its start (the default), or its end, at a form's trailing edge. */
  align?: "start" | "end";
  /** Without the up-down chevrons: a quiet button in a line of others (under the composer). */
  quiet?: boolean;
  /** Opens the popup each time it moves past 0 (a command asked for it). */
  openAsks?: number;
  testID?: string;
}) {
  const open = signal(false);
  const tab = signal<string | null>(null);
  const query = signal("");
  // Asks made before this menu was shown are not its own.
  let asked = untracked(() => props.openAsks ?? 0);
  effect(() => {
    const asks = props.openAsks ?? 0;
    if (asks === asked) return;
    asked = asks;
    tab.set(null);
    query.set("");
    open.set(true);
  });
  const shownTab = () => tab() ?? props.provider ?? props.tabs[0]?.id ?? null;
  const names = computed(() => new Map(props.tabs.map((t) => [t.id, t.name])));
  const byId = computed(() => new Map(props.items.map((item) => [item.id, item])));
  // A query searches every provider, in sections; without one the list is the tab's.
  const entries = computed(() => {
    const searching = query().trim() !== "";
    return props.items
      .filter((item) => searching || item.provider === shownTab())
      .map((item) => ({
        id: item.id,
        label: item.label,
        group: searching ? names().get(item.provider) ?? item.provider : undefined,
        keywords: item.keywords,
        checked: item.id === props.value,
      }));
  });
  // The highlight starts on the current model rather than the list's first row.
  const command = signal<CommandRef | null>(null);
  effect(() => {
    const current = entries().find((entry) => entry.checked);
    if (open() && current && !query().trim()) command()?.highlight(current.id);
  });
  const name = () => `Model: ${props.label}${props.suffix ? `, reasoning effort ${props.suffix}` : ""}`;
  return (
    <Popover
      {...popup}
      popupClass={`w-80 ${popup.popupClass} p-0`}
      popupStartingClass={props.placement === "bottom" ? "opacity-0 scale-97 -translate-y-1" : popup.popupStartingClass}
      open={open()}
      onOpenChange={(event) => {
        if (event.open) {
          tab.set(null);
          query.set("");
        }
        open.set(event.open);
      }}
      placement={props.placement ?? "top"}
      align={props.align ?? "start"}
      offset={6}
      trigger={
        <Button
          hasPopup
          expanded={open()}
          selected={open()}
          accessibilityLabel={name()}
          testID={props.testID}
          class={`h-7 max-w-72 flex-row items-center gap-1.5 rounded-md px-2 ${wash} selected:bg-foreground/10 ${focusRing} ${rowMotion}`}
        >
          <If when={props.provider} else={<Icon name="sparkles" size="sm" tone="muted" />}>
            {(provider) => <ProviderLogo provider={provider()} size="sm" />}
          </If>
          <Text class="shrink text-xs font-medium text-foreground" style={{ numberOfLines: 1 }}>
            {props.label}
          </Text>
          <If when={props.suffix}>
            <Text class="text-xs text-muted-foreground">{props.suffix}</Text>
          </If>
          <If when={!props.quiet}>
            <Icon name="chevrons-up-down" size="xs" tone="muted" />
          </If>
        </Button>
      }
    >
      <If when={props.state === "ready"} else={<View class="p-1"><PickerStatus failed={props.state === "failed"} onRetry={props.onRetry} /></View>}>
        <Scroll horizontal class="border-b border-border">
          <Tabs
            orientation="horizontal"
            accessibilityLabel="Providers"
            class="flex-row gap-0.5 px-1.5 pt-1.5"
            indicatorClass="bottom-0 mx-1.5 h-0.5 rounded-full bg-primary"
          >
            <Each of={props.tabs as ModelMenuTab[]}>
              {(provider) => (
                <Tab
                  selected={provider().id === shownTab()}
                  onPress={() => {
                    tab.set(provider().id);
                    query.set("");
                  }}
                  accessibilityLabel={provider().name}
                  tooltip={<TooltipLabel text={provider().name} placement="top" />}
                  testID={`provider-${provider().id}`}
                  class={`mb-1.5 size-8 items-center justify-center rounded-md transition-colors duration-120 hover:bg-foreground/5 selected:bg-foreground/5 ${focusRing} motion-reduce:transition-none`}
                >
                  <ProviderLogo provider={provider().id} size="md" />
                </Tab>
              )}
            </Each>
          </Tabs>
        </Scroll>
        <Command
          ref={(ref) => command.set(ref)}
          items={entries()}
          query={query()}
          onQueryChange={(event) => query.set(event.query)}
          placeholder={props.placeholder}
          accessibilityLabel="Models"
          searchAccessibilityLabel={props.placeholder}
          autoFocus
          onSelect={({ id }) => {
            open.set(false);
            props.onSelect(id);
          }}
          onCancel={() => open.set(false)}
          class="p-1"
          searchPrefix={<Icon name="search" size="sm" tone="muted" />}
          searchBarClass="h-8 flex-row items-center gap-2 border-b border-border px-2 mb-1"
          searchClass="flex-1 text-sm text-popover-foreground placeholder:text-muted-foreground"
          // One height whatever the tab holds, so the tabs above never move.
          listClass="h-52"
          groupClass="px-2 pb-1 pt-2 text-xs font-medium text-muted-foreground"
          itemClass="h-7 flex-row items-center gap-2 rounded-sm px-2 focus:bg-foreground/5 checked:bg-foreground/5 transition-colors duration-120 motion-reduce:transition-none"
          renderItem={(entry) => (
            <View class="flex-1 flex-row items-center gap-2">
              <If when={query().trim()}>
                <ProviderLogo provider={byId().get(entry.id)?.provider ?? ""} size="sm" />
              </If>
              <View class="flex-1 flex-row items-center gap-1.5">
                <Text class="shrink text-sm text-popover-foreground" style={{ numberOfLines: 1 }}>
                  {entry.label}
                </Text>
                <If when={byId().get(entry.id)?.tag}>
                  <Text class="text-xs text-muted-foreground">{byId().get(entry.id)?.tag ?? ""}</Text>
                </If>
              </View>
              <Text class="font-mono text-xs text-muted-foreground tabular-nums">{byId().get(entry.id)?.detail ?? ""}</Text>
              <View class="w-3.5">
                <If when={entry.checked}>
                  <Icon name="check" size="sm" tone="primary" />
                </If>
              </View>
            </View>
          )}
          empty={<Text class="px-2 py-3 text-sm text-muted-foreground">Nothing matches.</Text>}
        />
        <If when={props.footerShown}>
          <View class="border-t border-border p-3">{props.footer}</View>
        </If>
      </If>
    </Popover>
  );
}

function PickerStatus(props: { failed: boolean; onRetry: () => void }) {
  return (
    <If when={props.failed} else={<View class="items-center p-4"><LoadingSpinner label="Loading" size="sm" /></View>}>
      <View class="p-2">
        <LoadFailed message="The models did not load." onRetry={props.onRetry} />
      </View>
    </If>
  );
}

/** A small button that opens details above it (the usage): `children` is its face, `content` the popup's. */
export function DetailsButton(props: { name: string; children: JSX.Element; content: JSX.Element; onOpen?: () => void; testID?: string }) {
  const open = signal(false);
  return (
    <Popover
      {...popup}
      popupClass={`w-64 ${popup.popupClass} p-3`}
      open={open()}
      onOpenChange={(event) => {
        open.set(event.open);
        if (event.open) props.onOpen?.();
      }}
      placement="top"
      align="end"
      offset={6}
      trigger={
        <Button
          hasPopup
          expanded={open()}
          selected={open()}
          accessibilityLabel={props.name}
          testID={props.testID}
          class={`h-7 flex-row items-center gap-1.5 rounded-md px-2 ${wash} selected:bg-foreground/10 ${focusRing} ${rowMotion}`}
        >
          {props.children}
        </Button>
      }
    >
      {props.content}
    </Popover>
  );
}
