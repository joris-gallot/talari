// A settings window's body: what it offers in a sidebar, and beside it the page shown under its title.
import { type JSX, View } from "nsh";
import { sidebarSurface } from "./surface";
import { WindowBar } from "./WindowBar";

const sidebarWidths = { narrow: "w-50", wide: "w-55" } as const;

export function SettingsFrame(props: { sidebarWidth?: keyof typeof sidebarWidths; sidebar: JSX.Element; title: JSX.Element; children: JSX.Element }) {
  return (
    <View class="flex-1 flex-row">
      <View class={`${sidebarWidths[props.sidebarWidth ?? "narrow"]} ${sidebarSurface}`}>
        <WindowBar surface="sidebar" />
        {props.sidebar}
      </View>
      <View class="flex-1 border-l border-sidebar-border bg-background">
        <WindowBar>{props.title}</WindowBar>
        {props.children}
      </View>
    </View>
  );
}
