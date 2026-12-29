// Agent Settings' Skills, Tools and MCP Servers sections (DESIGN.md, Agent Settings): what an agent can use, each a
// switch, a toolset's with the provider it uses under it.
import { computed, effect, type JSX, signal, untracked, View } from "nsh";
import { profileLabel } from "../gateway/profiles";
import { essentialSkills, matchingMcpServers, matchingSkills, matchingToolsets, mcpReach, toolsetLabel } from "../gateway/tools";
import {
  agentTools,
  checkSkinSkill,
  installSkinSkill,
  loadToolsetProviders,
  loadTools,
  resetToolsets,
  skinSkill,
  switchMcpServer,
  switchSkill,
  switchToolset,
} from "../store/tools";
import { profileRow } from "../store/profiles";
import { type SkillsTab, showSkillsTab, shownSkillsTab } from "../store/agents";
import { SkillsHub } from "./SkillsHub";
import { ProviderDialog, ProviderLine } from "./ToolProviders";
import {
  Button,
  ConfirmDialog,
  type IconName,
  LoadState,
  SearchField,
  Segmented,
  SettingsCell,
  SettingsDivider,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  Switch,
} from "../ui";

const count = new Intl.NumberFormat("en-US");
const newConversationsNote = "New conversations with this agent use these; the open ones keep theirs.";

// Hermes' toolsets (`hermes tools`), by id; one Talari does not know takes the wrench.
const toolsetIcons: Record<string, IconName> = {
  web: "globe",
  browser: "app-window",
  terminal: "square-terminal",
  file: "folder",
  code_execution: "code",
  vision: "eye",
  image_gen: "image",
  tts: "volume-2",
  stt: "mic",
  skills: "book-open",
  todo: "list-checks",
  memory: "brain",
  session_search: "history",
  connections: "plug",
  clarify: "message-circle-question-mark",
  delegation: "users",
  cronjob: "clock",
  computer_use: "mouse-pointer",
  mobile_device: "smartphone",
};

/** The agent's Skills section: Installed (the talari-skins skill, then its skills, each switched on or off at once) or Hermes' hub. */
export function AgentSkills(props: { name: string }) {
  return (
    <>
      <View class="items-center">
        <Segmented
          label="Skills"
          options={skillsTabs}
          value={shownSkillsTab()}
          onChange={showSkillsTab}
          testID="skills-tabs"
        />
      </View>
      <If when={shownSkillsTab() === "hub"} else={<><SkinSkillCard name={props.name} /><InstalledSkills name={props.name} /></>}>
        <SkillsHub name={props.name} />
      </If>
    </>
  );
}

const skillsTabs: readonly { value: SkillsTab; label: string }[] = [
  { value: "installed", label: "Installed" },
  { value: "hub", label: "Hub" },
];

/** The talari-skins skill the app ships: Install when the agent lacks it, Update when its copy is older. */
function SkinSkillCard(props: { name: string }) {
  const skill = () => skinSkill(props.name);
  void checkSkinSkill(untracked(() => props.name));
  const detail = () => {
    const standing = skill()?.standing;
    if (standing === "outdated") return "This agent has an older version than the one this Talari comes with.";
    if (standing === "unread") return "Talari could not read whether this agent has it.";
    return "Teaches this agent to theme Talari: ask it for colors, or a moving background.";
  };
  return (
    <SettingsGroup
      footnote={skill()?.error ? <SettingsNote tone="destructive">{skill()!.error!}</SettingsNote> : undefined}
      testID="skin-skill"
    >
      <SettingsRow label="Talari Skins" detail={detail()}>
        <If when={skill()?.standing === "current"}>
          <SettingsNote>Installed</SettingsNote>
        </If>
        <If when={skill()?.standing === "missing" || skill()?.standing === "outdated"}>
          <Button
            label={skill()?.standing === "outdated" ? "Update" : "Install"}
            size="sm"
            loading={skill()?.installing}
            onPress={() => void installSkinSkill(props.name)}
          />
        </If>
        <If when={skill()?.standing === "unread"}>
          <Button label="Check Again" size="sm" variant="ghost" onPress={() => void checkSkinSkill(props.name, true)} />
        </If>
      </SettingsRow>
    </SettingsGroup>
  );
}

/** The skills installed for the agent, found by name and each switched on or off at once. */
function InstalledSkills(props: { name: string }) {
  const tools = () => agentTools(props.name);
  const skillsToolOff = () => tools()?.toolsets.find((toolset) => toolset.name === "skills")?.enabled === false;
  const note = () => {
    const error = tools()?.error;
    if (error?.at === "skills") return { text: error.message, tone: "destructive" as const };
    if (skillsToolOff()) return { text: "This agent's Skills tool is off: it cannot use these until it is on, in Tools.", tone: "muted" as const };
    return { text: newConversationsNote, tone: "muted" as const };
  };
  return (
    <SwitchSection
      agent={props.name}
      what="skills"
      one="skill"
      items={tools()?.skills ?? []}
      match={matchingSkills}
      row={(skill) => {
        const kept = essentialSkills.has(skill.name);
        return { label: skill.name, detail: kept ? "Hermes always keeps it on." : undefined, checked: skill.enabled || kept, disabled: kept };
      }}
      onSwitch={(skill, on) => switchSkill(props.name, skill.name, on)}
      empty="No skills are installed for this agent."
      footnote={<SettingsNote tone={note().tone}>{note().text}</SettingsNote>}
      testID="agent-skills"
      rowID="skill"
    />
  );
}

/** The agent's Tools section: its toolsets, found by name or tool and each switched on or off at once. */
export function AgentTools(props: { name: string }) {
  const tools = () => agentTools(props.name);
  const resetting = signal(false);
  // The toolset whose provider dialog is open.
  const opened = signal<string | null>(null);
  effect(() => {
    const read = tools();
    if (read?.state === "ready") untracked(() => loadToolsetProviders(props.name, read.toolsets.map((toolset) => toolset.name)));
  });
  const openedToolset = () => tools()?.toolsets.find((toolset) => toolset.name === opened()) ?? null;
  const onCount = computed(() => (tools()?.toolsets ?? []).filter((t) => t.enabled).length);
  const agentName = () => {
    const row = profileRow(props.name);
    return row ? profileLabel(row) : props.name;
  };
  return (
    <SwitchSection
      agent={props.name}
      what="tools"
      one="tool"
      items={tools()?.toolsets ?? []}
      match={matchingToolsets}
      row={(toolset) => ({
        icon: toolsetIcons[toolset.name] ?? "wrench",
        label: toolsetLabel(toolset),
        detail: toolset.description || undefined,
        checked: toolset.enabled,
        // The last one on stays: none would bring Hermes' defaults back.
        disabled: toolset.enabled && onCount() === 1,
      })}
      below={(toolset) => <ProviderLine agent={props.name} toolset={toolset()} onOpen={() => opened.set(toolset().name)} />}
      onSwitch={(toolset, on) => switchToolset(props.name, toolset.name, on)}
      empty="This agent has no tools."
      footnote={
        <View class="flex-row items-center gap-3">
          <View class="min-w-0 flex-1">
            <SettingsNote tone={tools()?.error?.at === "toolsets" ? "destructive" : "muted"}>
              {tools()?.error?.at === "toolsets" ? tools()!.error!.message : newConversationsNote}
            </SettingsNote>
          </View>
          <If when={tools()?.pinned}>
            <View class="-my-1 -mr-2">
              <Button label="Reset to Defaults" variant="ghost" size="sm" onPress={() => resetting.set(true)} />
            </View>
          </If>
        </View>
      }
      testID="agent-toolsets"
      rowID="toolset"
    >
      <ConfirmDialog
        open={resetting()}
        title={`Reset ${agentName()}'s tools?`}
        description={`${agentName()} goes back to Hermes' default tools, and the ones picked for it are forgotten. New conversations use the defaults; the open ones keep theirs.`}
        confirmLabel="Reset"
        onConfirm={() => resetToolsets(props.name)}
        onClose={() => resetting.set(false)}
        testID="toolsets-reset-confirm"
      />
      <ProviderDialog agent={props.name} toolset={openedToolset()} onClose={() => opened.set(null)} />
    </SwitchSection>
  );
}

/** The agent's MCP Servers section: the servers in its config, found by name and each switched on or off at once. */
export function AgentMcp(props: { name: string }) {
  const tools = () => agentTools(props.name);
  return (
    <SwitchSection
      agent={props.name}
      what="MCP servers"
      one="MCP server"
      items={tools()?.mcp ?? []}
      match={matchingMcpServers}
      row={(server) => ({ icon: "server", label: server.name, detail: mcpReach(server), checked: server.enabled })}
      onSwitch={(server, on) => switchMcpServer(props.name, server.name, on)}
      empty="This agent has no MCP servers."
      footnote={
        <SettingsNote tone={tools()?.error?.at === "mcp" ? "destructive" : "muted"}>
          {tools()?.error?.at === "mcp" ? tools()!.error!.message : newConversationsNote}
        </SettingsNote>
      }
      testID="agent-mcp"
      rowID="mcp"
    />
  );
}

/**
 * A section of an agent's switches, read as it shows the agent: a search and how many are on, then a card of
 * switches with its note; a skeleton while they load, Retry when they could not be read.
 */
function SwitchSection<T extends { name: string; enabled: boolean }>(props: {
  agent: string;
  /** What the section lists, as its search and its states say it ("MCP servers"), and one of them ("MCP server"). */
  what: string;
  one: string;
  items: readonly T[];
  match: (items: readonly T[], query: string) => T[];
  row: (item: T) => { label: string; detail?: string; icon?: IconName; checked: boolean; disabled?: boolean };
  /** What a row shows under its switch. */
  below?: (item: () => T) => JSX.Element;
  onSwitch: (item: T, on: boolean) => void;
  /** What the card says when the agent has none. */
  empty: string;
  footnote: JSX.Element;
  testID: string;
  /** Each switch's test id is this, a dash, then the item's name. */
  rowID: string;
  children?: JSX.Element;
}) {
  const query = signal("");
  const state = () => agentTools(props.agent)?.state;
  void loadTools(untracked(() => props.agent));
  const shown = computed(() => props.match(props.items, query()));
  const on = () => props.items.filter((item) => item.enabled).length;
  return (
    <LoadState
      state={state()}
      loading={`Loading this agent's ${props.what}`}
      failed={`This agent's ${props.what} did not load.`}
      onRetry={() => void loadTools(props.agent, true)}
    >
      <View class="gap-3">
        <If when={props.items.length > 0}>
          <View class="flex-row items-center gap-3">
            <View class="min-w-0 flex-1">
              <SearchField value={query()} onChange={(value) => query.set(value)} label={`Search ${props.what}`} placeholder={`Search ${props.what}`} />
            </View>
            <SettingsNote>{`${count.format(on())} of ${count.format(props.items.length)} on`}</SettingsNote>
          </View>
        </If>
        <SettingsGroup footnote={props.footnote} testID={props.testID}>
          <If
            when={shown().length}
            else={
              <SettingsRow>
                <SettingsNote>{props.items.length ? `No ${props.one} matches “${query().trim()}”.` : props.empty}</SettingsNote>
              </SettingsRow>
            }
          >
            <Each of={shown()} key={(item) => item.name}>
              {(item, index) => {
                // Each row is keyed, not reused: one computed reads its descriptor for the five props.
                const described = computed(() => props.row(item()));
                return (
                  <>
                    <If when={index() > 0}>
                      <SettingsDivider />
                    </If>
                    <SettingsCell>
                      <Switch
                        icon={described().icon}
                        label={described().label}
                        detail={described().detail}
                        checked={described().checked}
                        disabled={described().disabled}
                        onChange={(value) => props.onSwitch(item(), value)}
                        testID={`${props.rowID}-${item().name}`}
                      />
                      {props.below?.(item)}
                    </SettingsCell>
                  </>
                );
              }}
            </Each>
          </If>
        </SettingsGroup>
      </View>
      {props.children}
    </LoadState>
  );
}
