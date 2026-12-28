import { createMotion, effect, type JSX, Text, View } from "nsh";
import { Dialog as BaseDialog } from "nsh/base";
import { duration } from "./motion";

/** A short form over the window: a title, its fields, then its actions at the end. Escape and a press outside close it. */
export function Dialog(props: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  actions: JSX.Element;
  children?: JSX.Element;
  /** Wider, for a long text to edit. */
  wide?: boolean;
  /** Most of the window (clear of its buttons), up to 800 by 720, for a document to read: the children fill its height. */
  large?: boolean;
  testID?: string;
}) {
  // The scrim fades with the dialog; the panel also rises 8pt from 0.97 as it opens.
  const panel = createMotion();
  effect(() => {
    if (props.open) {
      void panel.play({
        duration: duration.base,
        keyframes: [
          { opacity: 0, translateY: 8, scale: 0.97, easing: "easeOut" },
          { opacity: 1, translateY: 0, scale: 1 },
        ],
      });
    }
  });
  return (
    <BaseDialog
      open={props.open}
      animation="fade"
      accessibilityLabel={props.title}
      accessibilityDescription={props.description}
      onOpenChange={({ open }) => !open && props.onClose()}
      backdropClass="bg-overlay"
      class={props.large ? "m-auto h-full max-h-180 w-full max-w-200 px-6 pb-6 pt-12" : `m-auto ${props.wide ? "w-140" : "w-96"}`}
      testID={props.testID}
    >
      <View style={panel.style} class={`gap-4 rounded-lg border border-border bg-popover p-5 shadow-lg ${props.large ? "flex-1" : ""}`}>
        <View class="gap-1">
          <Text role="header" class="text-base font-semibold text-popover-foreground">
            {props.title}
          </Text>
          <If when={props.description}>
            <Text class="text-sm text-muted-foreground">{props.description}</Text>
          </If>
        </View>
        {props.large ? <View class="min-h-0 flex-1">{props.children}</View> : props.children}
        <View class="flex-row justify-end gap-2">{props.actions}</View>
      </View>
    </BaseDialog>
  );
}
