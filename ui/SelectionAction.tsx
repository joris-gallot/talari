import { type Bounds, createMotion, Overlay, reduceMotion, View } from "nsh";
import { Button } from "./Button";
import type { IconName } from "./Icon";
import { duration } from "./motion";

/**
 * A command floating above selected text (Quote), fading in. A press elsewhere or Escape asks the owner to take it
 * away (`onDismiss`).
 */
export function SelectionAction(props: { anchor: Bounds; label: string; icon: IconName; onPress: () => void; onDismiss: () => void }) {
  const appear = createMotion();
  if (!reduceMotion()) {
    void appear.play({
      duration: duration.fast,
      keyframes: [
        { opacity: 0, translateY: 2, easing: "easeOut" },
        { opacity: 1, translateY: 0 },
      ],
    });
  }
  return (
    <Overlay anchor={props.anchor} placement="top" offset={6} margin={8} onPressOutside={props.onDismiss} onCancel={props.onDismiss}>
      <View style={appear.style} class="rounded-md border border-border bg-popover p-0.5 shadow-md">
        <Button label={props.label} icon={props.icon} size="sm" variant="ghost" onPress={props.onPress} />
      </View>
    </Overlay>
  );
}
