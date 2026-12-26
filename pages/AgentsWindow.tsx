// The Agents window (DESIGN.md, Agent Settings): the gateway's agents in a sidebar, the picked one's settings beside it.
import { effect, type ScrollRef, Scroll, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { AgentGeneral } from "../components/AgentSettings";
import { itemOf } from "../components/ProfilePickers";
import { modelName } from "../gateway/models";
import { profileLabel } from "../gateway/profiles";
import { agentsShown, agentsWindowId, closeAgents, pickAgent, shownAgent } from "../store/agents";
import { connectionSettings } from "../store/connection";
import { profileList, profileRow } from "../store/profiles";
import { ProfileAvatar, SettingsNavRow, sidebarSurface, WindowBar } from "../ui";

export function AgentsWindow() {
  let scroll: ScrollRef | undefined;
  // Another agent opens at its top.
  effect(() => {
    shownAgent();
    scroll?.scrollTo({ y: 0, animated: false });
  });
  const title = () => {
    const row = profileRow(shownAgent());
    return row ? profileLabel(row) : "Agent Settings";
  };
  return (
    <Window
      id={agentsWindowId}
      open={agentsShown() && !!connectionSettings()}
      onOpenChange={({ open }) => {
        if (!open) closeAgents();
      }}
      title="Agent Settings"
      parent="main"
      defaultPosition="parentCenter"
      defaultSize={{ width: 860, height: 640 }}
      minSize={{ width: 720, height: 520 }}
      restoreBounds
      titleBar={{ style: "hidden", height: 44 }}
      minimizable={false}
      backdrop="sidebar"
    >
      <View class="flex-1 flex-row">
        <View class={`w-55 ${sidebarSurface}`}>
          <WindowBar surface="sidebar" />
          <Scroll class="flex-1" contentClass="gap-0.5 px-2 pb-2 pt-1">
            <View role="list" class="gap-0.5">
              <Each of={profileList()} key={(row) => row.name}>
                {(row) => (
                  <SettingsNavRow
                    leading={<ProfileAvatar item={itemOf(row().name)} size="md" />}
                    label={profileLabel(row())}
                    detail={row().model ? modelName(row().model!) : null}
                    selected={row().name === shownAgent()}
                    onPress={() => pickAgent(row().name)}
                    testID={`agent-${row().name}`}
                  />
                )}
              </Each>
            </View>
          </Scroll>
        </View>
        <View class="flex-1 border-l border-sidebar-border bg-background">
          <WindowBar>
            <Text role="header" class="px-2 text-sm font-semibold text-foreground" style={{ numberOfLines: 1 }}>
              {title()}
            </Text>
          </WindowBar>
          <Scroll ref={(ref) => (scroll = ref)} class="flex-1" contentClass="items-center px-6 pb-6 pt-2">
            <View class="w-full max-w-140 gap-6">
              <If
                when={shownAgent()}
                else={<Text class="text-sm text-muted-foreground">Talari shows the gateway's agents once it is connected.</Text>}
              >
                {(name) => <AgentGeneral name={name()} />}
              </If>
            </View>
          </Scroll>
        </View>
      </View>
    </Window>
  );
}
