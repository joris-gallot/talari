// The Agents window (DESIGN.md, Agent Settings): the gateway's agents in a sidebar, the picked one's settings beside it.
import { effect, type ScrollRef, Scroll, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { AgentGeneral, AgentPersonality } from "../components/AgentSettings";
import { itemOf } from "../components/ProfilePickers";
import { modelName } from "../gateway/models";
import { profileLabel } from "../gateway/profiles";
import { type AgentTab, agentsShown, agentsWindowId, agentTab, closeAgents, pickAgent, showAgentTab, shownAgent } from "../store/agents";
import { connectionSettings } from "../store/connection";
import { profileList, profileRow } from "../store/profiles";
import { PageTabs, ProfileAvatar, SettingsNavRow, sidebarSurface, WindowBar } from "../ui";

const tabs: { value: AgentTab; label: string }[] = [
  { value: "general", label: "General" },
  { value: "personality", label: "Personality" },
];

export function AgentsWindow() {
  let scroll: ScrollRef | undefined;
  // Another agent opens at its top; General mounts its scroll anew, at its top, each time it shows.
  effect(() => {
    shownAgent();
    if (agentTab() === "general") scroll?.scrollTo({ y: 0, animated: false });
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
            <Text role="header" class="flex-1 px-2 text-sm font-semibold text-foreground" style={{ numberOfLines: 1 }}>
              {title()}
            </Text>
            <If when={shownAgent()}>
              <View class="pr-2">
                <PageTabs label="Agent settings" options={tabs} value={agentTab()} onChange={showAgentTab} testID="agent-tabs" />
              </View>
            </If>
          </WindowBar>
          <If
            when={shownAgent()}
            else={
              <View class="flex-1 items-center justify-center">
                <Text class="text-sm text-muted-foreground">Talari shows the gateway's agents once it is connected.</Text>
              </View>
            }
          >
            {(name) => (
              <If
                when={agentTab() === "general"}
                else={<AgentPersonality name={name()} />}
              >
                <Scroll ref={(ref) => (scroll = ref)} class="flex-1" contentClass="items-center px-6 pb-6 pt-2">
                  <View class="w-full max-w-140 gap-6">
                    <AgentGeneral name={name()} />
                  </View>
                </Scroll>
              </If>
            )}
          </If>
        </View>
      </View>
    </Window>
  );
}
