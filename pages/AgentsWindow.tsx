// The Agents window (DESIGN.md, Agent Settings): the gateways' agents in a sidebar, under each gateway's name when there
// are several, the picked one's settings beside it.
import { type Agent, gatewayOf } from "../gateway/agent";
import { effect, type JSX, platform, type ScrollRef, Scroll, signal, Text, View } from "nsh";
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
import { gatewayIds, gatewayLabel, hasGateways } from "../store/connection";
import { agentLabel, gatewayProfiles, profileRow } from "../store/profiles";
import { Button, Icon, PageColumn, ProfileAvatar, SettingsNavRow, SettingsNavSubRow, sidebarSurface, WindowBar, WindowPanel } from "../ui";

type ScrolledSection = Exclude<AgentSection, "personality">;

// The sections shown in the page's column; Personality fills the page with its editor.
const sectionView: Record<ScrolledSection, (agent: Agent) => JSX.Element> = {
  general: (agent) => <AgentGeneral name={agent} />,
  memory: (agent) => <AgentMemory name={agent} />,
  skills: (agent) => <AgentSkills name={agent} />,
  tools: (agent) => <AgentTools name={agent} />,
  mcp: (agent) => <AgentMcp name={agent} />,
  schedules: (agent) => <AgentSchedules name={agent} />,
  usage: (agent) => <AgentUsageSection name={agent} />,
};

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
    const agent = shownAgent();
    return agent && profileRow(agent) ? agentLabel(agent) : "Agent Settings";
  };
  // Built as the window opens, as a Window's content is.
  const body = () => (
    <View class="flex-1 flex-row">
      <View class={`w-55 ${sidebarSurface}`}>
        <WindowBar surface="sidebar" />
        <Scroll class="flex-1" contentClass="gap-0.5 px-2 pb-2 pt-1">
          <Each of={gatewayIds()} key={(id) => id}>
            {(gateway) => (
          <View role="list" class="gap-0.5">
            <If when={gatewayIds().length > 1}>
              <Text role="header" class="px-2.5 pb-1 pt-3 text-xs font-medium text-muted-foreground" style={{ numberOfLines: 1 }}>
                {gatewayLabel(gateway())}
              </Text>
            </If>
            <Each of={gatewayProfiles(gateway())} key={(row) => row.agent}>
              {(row) => (
                <View class="gap-0.5">
                  <SettingsNavRow
                    leading={<ProfileAvatar item={itemOf(row().agent)} size="md" />}
                    label={profileLabel(row())}
                    detail={row().model ? modelName(row().model!) : null}
                    provider={row().provider}
                    selected={row().agent === shownAgent() && !agentUnfolded(row().agent)}
                    expanded={agentUnfolded(row().agent)}
                    onPress={() => pressAgent(row().agent)}
                    testID={`agent-${row().name}`}
                  />
                  <If when={agentUnfolded(row().agent)}>
                    <Each of={sections}>
                      {(section) => (
                        <SettingsNavSubRow
                          label={section().label}
                          selected={row().agent === shownAgent() && agentSection() === section().id}
                          onPress={() => showAgentSection(row().agent, section().id)}
                          testID={`agent-${row().name}-${section().id}`}
                        />
                      )}
                    </Each>
                  </If>
                </View>
              )}
            </Each>
          </View>
            )}
          </Each>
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
              <Text class="text-sm text-muted-foreground">Talari shows the gateways' agents once they are connected.</Text>
            </View>
          }
        >
          {/* Each agent's sections mount anew: nothing of the previous agent's (a search, a dialog, a reply on its way) follows. */}
          {(name) => (
            <Each of={[name()]} key={(agent) => agent}>
              {(agent) => (
                <If when={agentSection() !== "personality"} else={<AgentPersonality name={agent()} />}>
                  <PageColumn ref={(ref) => (scroll = ref)}>
                    <Each of={[agentSection()]} key={(section) => section}>
                      {(section) => sectionView[section() as ScrolledSection](agent())}
                    </Each>
                  </PageColumn>
                </If>
              )}
            </Each>
          )}
        </If>
      </View>
      <NewAgentDialog open={creating()} gateway={shownAgent() ? gatewayOf(shownAgent()!) : null} onClose={() => creating.set(false)} />
    </View>
  );
  if (web) {
    return (
      <WindowPanel open={agentsShown() && !!hasGateways()} title="Agent Settings" size={{ width: 860, height: 640 }} onClose={closeAgents}>
        {body()}
      </WindowPanel>
    );
  }
  return (
    <Window
      id={agentsWindowId}
      open={agentsShown() && !!hasGateways()}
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
