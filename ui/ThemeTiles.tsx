import { type JSX, Text, View } from "nsh";
import { Toggle, ToggleGroup } from "nsh/base";
import { focusRing } from "./classes";
import { ContextMenu } from "./Menu";

/**
 * The colors a theme's tile draws its window with, as CSS writes them. They come from that theme's tokens, not
 * the theme shown, so they go in `style` and not in classes.
 */
export interface ThemeSwatch {
  background: string;
  sidebar: string;
  foreground: string;
  muted: string;
  primary: string;
  card: string;
  border: string;
}

/** A theme's swatch from its tokens, as `theme.json` names them. */
export const themeSwatch = (tokens: Record<string, string>): ThemeSwatch => ({
  background: tokens.background,
  sidebar: tokens.sidebar,
  foreground: tokens.foreground,
  muted: tokens["muted-foreground"],
  primary: tokens.primary,
  card: tokens.card,
  border: tokens.border,
});

/** One theme among a few, three to a line filling it, each a small window in its colors over its name; the picked one takes a `primary` border. */
export function ThemeTiles<T extends string>(props: {
  label: string;
  /** `veil`: how much of its background (0 to 1) covers its ground; `menu`: its context menu's items. */
  options: readonly { value: T; label: string; detail: string; swatch: ThemeSwatch; veil?: number; menu?: JSX.Element }[];
  /** What a theme draws behind its conversations, made once for its tile and following its theme from there. */
  ground?: (value: T) => JSX.Element;
  value: T;
  onChange: (value: T) => void;
  testID?: string;
}) {
  return (
    <ToggleGroup axis="horizontal" accessibilityLabel={props.label} testID={props.testID} class="-mx-1.5 flex-row flex-wrap gap-y-3">
      <Each of={props.options} key={(option) => option.value}>
        {(option) => {
          const ground = props.ground?.(option().value);
          const tile = (
            <Toggle
              pressed={props.value === option().value}
              onChange={() => props.onChange(option().value)}
              accessibilityLabel={`${option().label}, ${option().detail}`}
              testID={props.testID ? `${props.testID}-${option().value}` : undefined}
              class={`group w-full gap-2 rounded-lg ${focusRing}`}
            >
              <View
                style={{ aspectRatio: 7 / 4 }}
                class="flex-row overflow-hidden rounded-lg border-2 border-foreground/10 transition-colors duration-120 group-hover:border-foreground/15 group-aria-pressed:border-primary motion-reduce:transition-none"
              >
                <ThemePreview swatch={option().swatch} ground={ground} veil={option().veil} />
              </View>
              <View class="px-0.5">
                <Text class="text-sm text-foreground">{option().label}</Text>
                <Text class="line-clamp-1 text-xs text-muted-foreground">{option().detail}</Text>
              </View>
            </Toggle>
          );
          // Columns of a third, their padding the gap between tiles, so the line is filled edge to edge.
          return (
            <View class="w-1/3 px-1.5">
              <If when={option().menu} else={tile}>
                {(menu) => <ContextMenu trigger={tile}>{menu()}</ContextMenu>}
              </If>
            </View>
          );
        }}
      </Each>
    </ToggleGroup>
  );
}

/** The window in miniature: a sidebar of rows, a message and the composer with its send button, over its ground. It fills its frame. */
export function ThemePreview(props: { swatch: ThemeSwatch; ground?: JSX.Element; veil?: number }) {
  const fill = (color: string) => ({ backgroundColor: color });
  return (
    <View class="flex-1 flex-row" style={fill(props.swatch.background)}>
      <View class="w-[30%] gap-1.5 px-1.5 pt-3" style={fill(props.swatch.sidebar)}>
        <View class="h-1.5 w-[80%] rounded-full opacity-50" style={fill(props.swatch.muted)} />
        <View class="h-1.5 w-[60%] rounded-full opacity-50" style={fill(props.swatch.muted)} />
        <View class="h-1.5 w-[70%] rounded-full opacity-50" style={fill(props.swatch.muted)} />
      </View>
      <View class="flex-1 justify-end gap-1.5 overflow-hidden p-2">
        <If when={props.ground}>
          {(ground) => (
            <View class="absolute inset-0">
              {ground()}
              <View class="absolute inset-0" style={{ ...fill(props.swatch.background), opacity: props.veil ?? 0.6 }} />
            </View>
          )}
        </If>
        <View class="h-3 w-[55%] self-end rounded-full" style={fill(props.swatch.foreground)} />
        <View class="h-1.5 w-[70%] rounded-full opacity-60" style={fill(props.swatch.muted)} />
        <View class="h-5 flex-row items-center justify-end rounded-md border px-1" style={{ ...fill(props.swatch.card), borderColor: props.swatch.border }}>
          <View class="size-3 rounded-full" style={fill(props.swatch.primary)} />
        </View>
      </View>
    </View>
  );
}
