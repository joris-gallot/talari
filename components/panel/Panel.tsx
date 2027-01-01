// The panel beside the open conversation: its tabs, and the view the selected one shows, or the launcher while none is.
import { computed, effect, type JSX, untracked, View } from "nsh";
import { nameOf } from "../../gateway/files";
import { createdHere, currentSessionId } from "../../store/chat";
import { addTab, closeTab, type PanelTab, panelTabs, selectedTab, selectTab, showPanelOf } from "../../store/panel";
import { type IconName, PanelTabs } from "../../ui";
import { Changes, DiffTab } from "./Changes";
import { Files, FileView } from "./Files";
import { Launcher } from "./Launcher";
import { Processes } from "./Processes";
import { VersionsTab } from "./Versions";

type TabLabel = { icon: IconName; label: string };
const tabLabels: { [K in PanelTab["kind"]]: (tab: Extract<PanelTab, { kind: K }>) => TabLabel } = {
  files: () => ({ icon: "folder", label: "Files" }),
  file: (tab) => ({ icon: "file", label: nameOf(tab.path) }),
  changes: () => ({ icon: "git-compare", label: "Changes" }),
  diff: (tab) => ({ icon: "file-diff", label: nameOf(tab.path) }),
  processes: () => ({ icon: "square-terminal", label: "Processes" }),
  versions: (tab) => ({ icon: "history", label: `${nameOf(tab.path)} history` }),
};
const tabLabel = (tab: PanelTab): TabLabel => (tabLabels[tab.kind] as (tab: PanelTab) => TabLabel)(tab);

// What shows while no tab is selected.
const launcher = { id: "launcher", kind: "launcher" } as const;
type Shown = PanelTab | typeof launcher;

// Each view, made once for its tab: a tab's kind and what it shows stay those it opened with.
const views: { [K in Shown["kind"]]: (tab: Extract<Shown, { kind: K }>) => JSX.Element } = {
  launcher: () => <Launcher />,
  files: (tab) => <Files tab={tab.id} />,
  file: (tab) => <FileView path={tab.path} />,
  changes: (tab) => <Changes tab={tab.id} />,
  diff: (tab) => <DiffTab scope={tab.scope} root={tab.root} path={tab.path} />,
  processes: () => <Processes />,
  versions: (tab) => <VersionsTab tab={tab.id} path={tab.path} />,
};
const viewOf = (tab: Shown): JSX.Element => (views[tab.kind] as (tab: Shown) => JSX.Element)(tab);

export function Panel() {
  // The tabs follow the open conversation, as its draft does.
  effect(() => {
    const id = currentSessionId();
    untracked(() => showPanelOf(id, createdHere(id)));
  });
  const shown = computed((): Shown => selectedTab() ?? launcher);
  return (
    <View class="flex-1">
      <PanelTabs
        tabs={panelTabs().map((tab) => ({ id: tab.id, ...tabLabel(tab) }))}
        selected={selectedTab()?.id ?? null}
        onSelect={selectTab}
        onClose={closeTab}
        onAdd={addTab}
      />
      {/* Made again for each tab: a file's tab reads its own file. */}
      <Each of={[shown()]} key={(tab) => tab.id}>
        {(tab) => <View class="min-h-0 flex-1">{untracked(() => viewOf(tab()))}</View>}
      </Each>
    </View>
  );
}
