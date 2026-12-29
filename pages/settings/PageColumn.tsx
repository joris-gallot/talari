// What a Settings page sits in: a column of its groups, scrolled on its own so a page picked opens at its top.
import { type JSX, Scroll, View } from "nsh";

export function PageColumn(props: { children?: JSX.Element }) {
  return (
    <Scroll class="flex-1" contentClass="items-center px-6 pb-6 pt-2">
      <View class="w-full max-w-140 gap-6">{props.children}</View>
    </Scroll>
  );
}
