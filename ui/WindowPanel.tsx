import { type JSX, View, windowSize } from "nsh";
import { Dialog as BaseDialog } from "nsh/base";

/**
 * A window of the app on the web, which has one surface: a panel over the main window, at the window's size or as much
 * of it as fits. Escape and a press outside close it.
 */
export function WindowPanel(props: {
  open: boolean;
  title: string;
  size: { width: number; height: number };
  onClose: () => void;
  children: JSX.Element;
}) {
  // Clear of the page's edges by 24 on each side.
  const width = () => Math.min(props.size.width, windowSize().width - 48);
  const height = () => Math.min(props.size.height, windowSize().height - 48);
  return (
    <BaseDialog
      open={props.open}
      animation="fade"
      accessibilityLabel={props.title}
      onOpenChange={({ open }) => !open && props.onClose()}
      backdropClass="bg-overlay"
      class="m-auto"
    >
      <View class="overflow-hidden rounded-lg border border-border bg-background shadow-lg" style={{ width: width(), height: height() }}>
        <If when={props.open}>{props.children}</If>
      </View>
    </BaseDialog>
  );
}
