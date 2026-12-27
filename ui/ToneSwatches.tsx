import { View } from "nsh";
import { Toggle, ToggleGroup } from "nsh/base";
import { TooltipLabel } from "./Button";
import { focusRing } from "./classes";
import { Icon } from "./Icon";
import { toneFill } from "./ProfileMenu";

// What each profile color (`profile-1` to `profile-6`: their hues in the theme) is called, in tooltips and for screen readers.
const toneNames = ["Blue", "Teal", "Violet", "Orange", "Green", "Pink"];

/**
 * A pick among the profiles' colors: Automatic (`null`), drawn in the color it gives (`automatic`) under a sparkles
 * icon, then each color as a disc; the picked one is ringed, and each names itself under the pointer.
 */
export function ToneSwatches(props: {
  label: string;
  value: number | null;
  /** The color Automatic gives, 1 to 6. */
  automatic: number;
  /** Why Automatic gives that color, after its name in its tooltip. */
  automaticReason: string;
  onChange: (tone: number | null) => void;
  testID?: string;
}) {
  const options: readonly (number | null)[] = [null, ...toneFill.map((_, index) => index + 1)];
  const name = (tone: number | null) =>
    tone === null ? `Automatic: ${toneNames[props.automatic - 1]}, ${props.automaticReason}` : toneNames[tone - 1];
  return (
    <ToggleGroup axis="horizontal" accessibilityLabel={props.label} testID={props.testID} class="flex-row gap-1">
      <Each of={options}>
        {(tone) => (
          <Toggle
            pressed={props.value === tone()}
            onChange={() => props.onChange(tone())}
            accessibilityLabel={name(tone())}
            tooltip={<TooltipLabel text={name(tone())} />}
            testID={props.testID ? `${props.testID}-${tone() ?? "auto"}` : undefined}
            class={`size-6 items-center justify-center rounded-full border-2 border-transparent transition-colors duration-120 hover:border-foreground/15 aria-pressed:border-primary motion-reduce:transition-none ${focusRing}`}
          >
            <View class={`size-4 items-center justify-center rounded-full ${toneFill[(tone() ?? props.automatic) - 1]}`}>
              <If when={tone() === null}>
                <Icon name="sparkles" size="xs" tone="on-profile" />
              </If>
            </View>
          </Toggle>
        )}
      </Each>
    </ToggleGroup>
  );
}
