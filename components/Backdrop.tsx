// The main window's background picture under the veil of the theme's background (DESIGN.md, Foundations, Material).
import { Image, View } from "nsh";
import { backdropFailed, backdropSource, veilPercent } from "../store/backdrop";

/** The picture the user picked, covering the window behind everything; nothing without one. */
export function Backdrop() {
  return (
    <If when={backdropSource()}>
      {(src) => (
        <View class="absolute inset-0" style={{ pointerEvents: "none" }} accessibilityElementsHidden>
          <Image src={src()} class="absolute inset-0" style={{ objectFit: "cover" }} fadeDuration={240} onError={backdropFailed} />
          <View class="absolute inset-0 bg-background" style={{ opacity: veilPercent() / 100 }} />
        </View>
      )}
    </If>
  );
}
