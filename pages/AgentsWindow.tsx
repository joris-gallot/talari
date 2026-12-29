// The Agents window (DESIGN.md, Agent Settings): the gateway's agents in a sidebar, the picked one's settings beside it.
import { effect, platform, type ScrollRef, Scroll, signal, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { AgentGeneral } from "../components/AgentGeneral";
import { AgentMemory } from "../components/AgentMemory";
import { AgentPersonality } from "../components/AgentPersonality";
import { AgentSchedules } from "../components/AgentSchedules";
import { AgentMcp, AgentSkills, AgentTools } from "../components/AgentTools";
import { AgentUsageSection } from "../components/AgentUsage";
import { NewAgentDialog } from "../components/NewAgentDialog";
import { itemOf } from "../components/ProfilePickers";
import { modelName } from "../gateway/models";
import { profileLabel } from "../gateway/profiles";
import {
  type AgentSection,
  agentSection,
  agentsShown,
  agentsWindowId,
  agentUnfolded,
  closeAgents,
  pressAgent,
  showAgentSection,
  shownAgent,
} from "../store/agents";
import { connectionSettings } from "../store/connection";
import { profileList, profileRow } from "../store/profiles";
import { Button, Icon, ProfileAvatar, SettingsNavRow, SettingsNavSubRow, sidebarSurface, WindowBar, WindowPanel } from "../ui";

// In the tree's order.
const sectionLabel: Record<AgentSection, string> = {
  general: "General",
  personality: "Personality",
  memory: "Memory",
  skills: "Skills",
  tools: "Tools",
  mcp: "MCP Servers",
  schedules: "Schedules",
  usage: "Usage",
};

const sections = (Object.keys(sectionLabel) as AgentSection[]).map((id) => ({ id, label: sectionLabel[id] }));

// The web has one surface: the window shows as a panel over the main one.
const web = platform.os === "web";

export function AgentsWindow() {
  let scroll: ScrollRef | undefined;
  const creating = signal(false);
  // Another agent or section opens at its top; the scroll mounts anew, at its top, after Personality. The roster
  // reloading after a change re-runs this with the same agent: the scroll stays.
  let place = "";
  effect(() => {
    const now = `${shownAgent()}/${agentSection()}`;
    if (now === place) return;
    place = now;
    if (agentSection() !== "personality") scroll?.scrollTo({ y: 0, animated: false });
  });
  const title = () => {
    const row = profileRow(shownAgent());
    return row ? profileLabel(row) : "Agent Settings";
  };
  // Built as the window opens, as a Window's content is.
  const body = () => (
    <View class="flex-1 flex-row">
      <View class={`w-55 ${sidebarSurface}`}>
        <WindowBar surface="sidebar" />
        <Scroll class="flex-1" contentClass="gap-0.5 px-2 pb-2 pt-1">
          <View role="list" class="gap-0.5">
            <Each of={profileList()} key={(row) => row.name}>
              {(row) => (
                <View class="gap-0.5">
                  <SettingsNavRow
                    leading={<ProfileAvatar item={itemOf(row().name)} size="md" />}
                    label={profileLabel(row())}
                    detail={row().model ? modelName(row().model!) : null}
                    provider={row().provider}
                    selected={row().name === shownAgent() && !agentUnfolded(row().name)}
                    expanded={agentUnfolded(row().name)}
                    onPress={() => pressAgent(row().name)}
                    testID={`agent-${row().name}`}
                  />
                  <If when={agentUnfolded(row().name)}>
                    <Each of={sections}>
                      {(section) => (
                        <SettingsNavSubRow
                          label={section().label}
                          selected={row().name === shownAgent() && agentSection() === section().id}
                          onPress={() => showAgentSection(row().name, section().id)}
                          testID={`agent-${row().name}-${section().id}`}
                        />
                      )}
                    </Each>
                  </If>
                </View>
              )}
            </Each>
          </View>
        </Scroll>
        <View class="flex-row items-center border-t border-sidebar-border p-2">
          <Button label="New Agent" icon="plus" variant="ghost" size="sm" block onPress={() => creating.set(true)} />
        </View>
      </View>
      <View class="flex-1 border-l border-sidebar-border bg-background">
        <WindowBar>
          <View role="header" accessibilityLabel={shownAgent() ? `${title()}, ${sectionLabel[agentSection()]}` : title()} class="min-w-0 flex-1 flex-row items-center gap-1.5 px-2">
            <Text class="shrink text-sm font-semibold text-foreground" style={{ numberOfLines: 1 }}>
              {title()}
            </Text>
            <If when={shownAgent()}>
              <Icon name="chevron-right" size="xs" tone="muted" />
              <Text class="text-sm text-muted-foreground">{sectionLabel[agentSection()]}</Text>
            </If>
          </View>
        </WindowBar>
        <If
          when={shownAgent()}
          else={
            <View class="flex-1 items-center justify-center">
              <Text class="text-sm text-muted-foreground">Talari shows the gateway's agents once it is connected.</Text>
            </View>
          }
        >
          {/* Each agent's sections mount anew: nothing of the previous agent's (a search, a dialog, a reply on its way) follows. */}
          {(name) => (
            <Each of={[name()]} key={(agent) => agent}>
              {(agent) => (
                <If when={agentSection() !== "personality"} else={<AgentPersonality name={agent()} />}>
                  <Scroll ref={(ref) => (scroll = ref)} class="flex-1" contentClass="items-center px-6 pb-6 pt-2">
                    <View class="w-full max-w-140 gap-6">
                      <If when={agentSection() === "general"}>
                        <AgentGeneral name={agent()} />
                      </If>
                      <If when={agentSection() === "memory"}>
                        <AgentMemory name={agent()} />
                      </If>
                      <If when={agentSection() === "skills"}>
                        <AgentSkills name={agent()} />
                      </If>
                      <If when={agentSection() === "tools"}>
                        <AgentTools name={agent()} />
                      </If>
                      <If when={agentSection() === "mcp"}>
                        <AgentMcp name={agent()} />
                      </If>
                      <If when={agentSection() === "schedules"}>
                        <AgentSchedules name={agent()} />
                      </If>
                      <If when={agentSection() === "usage"}>
                        <AgentUsageSection name={agent()} />
                      </If>
                    </View>
                  </Scroll>
                </If>
              )}
            </Each>
          )}
        </If>
      </View>
      <NewAgentDialog open={creating()} onClose={() => creating.set(false)} />
    </View>
  );
  if (web) {
    return (
      <WindowPanel open={agentsShown() && !!connectionSettings()} title="Agent Settings" size={{ width: 860, height: 640 }} onClose={closeAgents}>
        {body()}
      </WindowPanel>
    );
  }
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
      {body()}
    </Window>
  );
}
