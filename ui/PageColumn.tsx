// What a settings page sits in (Settings, Agent Settings): a column of its groups, scrolled on its own so a page picked
// opens at its top.
import { type JSX, Scroll, type ScrollRef, View } from "nsh";

export function PageColumn(props: { children?: JSX.Element; ref?: (ref: ScrollRef) => void }) {
  return (
    <Scroll ref={props.ref} class="flex-1" contentClass="items-center px-6 pb-6 pt-2">
      <View class="w-full max-w-140 gap-6">{props.children}</View>
    </Scroll>
  );
}
