// The Agent Settings window's sections (DESIGN.md, Agent Settings): an agent's name, picture, description and default model, its personality, its skills and its tools.
import { computed, effect, keymap, signal, untracked, View } from "nsh";
import { findChoice, type ModelChoice, modelName, tokens } from "../gateway/models";
import { profileLabel, profileTitle, soulCharLimit } from "../gateway/profiles";
import { essentialSkills, matchingMcpServers, matchingSkills, matchingToolsets, mcpReach, toolsetLabel } from "../gateway/tools";
import { agentSoul, dismissTheirs, editSoul, keepTheirs, loadSoul, removeAgent, revertSoul, saveSoul, soulEdited } from "../store/agents";
import { loadProfileModels, profileModelList, profileModelListState } from "../store/models";
import { agentTools, loadTools, resetToolsets, switchMcpServer, switchSkill, switchToolset } from "../store/tools";
import {
  type AgentChange,
  chooseAgentAvatar,
  describeAgent,
  profileAvatar,
  profileRow,
  renameAgent,
  setAgentAvatar,
  setAgentModel,
} from "../store/profiles";
import {
  Button,
  ConfirmDialog,
  Dialog,
  Field,
  LoadingSpinner,
  ModelMenu,
  ProfileAvatar,
  SettingsCell,
  SettingsDivider,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  savedFlash,
  SearchField,
  Switch,
  SwitchesSkeleton,
  TextEditor,
  type IconName,
} from "../ui";
import { itemOf } from "./ProfilePickers";

const failure = (change: AgentChange | null) => (change?.kind === "failed" ? change.message : null);

/** The agent's General tab: its picture, name, description and default model, each saved as it changes. */
export function AgentGeneral(props: { name: string }) {
  const row = () => profileRow(props.name);
  const title = signal("");
  const description = signal("");
  const titleError = signal<string | null>(null);
  const descriptionError = signal<string | null>(null);
  const avatarError = signal<string | null>(null);
  const modelError = signal<string | null>(null);
  const sendingAvatar = signal(false);
  const titleSaved = savedFlash();
  const descriptionSaved = savedFlash();
  // What was last sent, so Return then leaving the field saves once.
  let sentTitle: string | null = null;
  let sentDescription: string | null = null;

  // Another agent picked: its values, and no refusal of the previous one.
  effect(() => {
    const name = props.name;
    untracked(() => {
      const now = profileRow(name);
      title.set(now ? profileTitle(now) : "");
      description.set(now?.description ?? "");
      sentTitle = sentDescription = null;
      for (const error of [titleError, descriptionError, avatarError, modelError]) error.set(null);
      titleSaved.clear();
      descriptionSaved.clear();
    });
  });

  const saveTitle = async () => {
    const now = row();
    const next = title().trim();
    if (!now || next === profileTitle(now) || next === sentTitle) return;
    sentTitle = next;
    const change = await renameAgent(props.name, next);
    titleError.set(failure(change));
    if (change.kind === "saved") titleSaved.flash();
    else sentTitle = null;
  };
  const saveDescription = async () => {
    const now = row();
    const next = description().trim();
    if (!now || next === (now.description ?? "").trim() || next === sentDescription) return;
    sentDescription = next;
    const change = await describeAgent(props.name, next);
    descriptionError.set(failure(change));
    if (change.kind === "saved") descriptionSaved.flash();
    else sentDescription = null;
  };
  const sendAvatar = async (pick: () => Promise<AgentChange | null>) => {
    sendingAvatar.set(true);
    avatarError.set(null);
    try {
      avatarError.set(failure(await pick()));
    } finally {
      sendingAvatar.set(false);
    }
  };

  return (
    <>
    <SettingsGroup
      testID="agent-card"
      footnote={modelError() ? <SettingsNote tone="destructive">{modelError()}</SettingsNote> : undefined}
    >
      <SettingsCell>
        <View class="flex-row items-center gap-4 py-1">
          <ProfileAvatar item={itemOf(props.name)} size="lg" />
          <View class="min-w-0 flex-1 gap-2">
            <View class="flex-row items-center gap-2">
              <Button
                label="Choose Image"
                size="sm"
                loading={sendingAvatar()}
                onPress={() => void sendAvatar(() => chooseAgentAvatar(props.name))}
              />
              <If when={!sendingAvatar() && (row()?.has_avatar || profileAvatar(props.name))}>
                <Button label="Remove" size="sm" variant="ghost" onPress={() => void sendAvatar(() => setAgentAvatar(props.name, null))} />
              </If>
            </View>
            <SettingsNote tone={avatarError() ? "destructive" : "muted"}>{avatarError() ?? "PNG, JPEG or WebP, shown in a circle."}</SettingsNote>
          </View>
        </View>
      </SettingsCell>
      <SettingsDivider />
      <SettingsCell>
        <View class="gap-3 py-1">
          <Field
            label="Name"
            value={title()}
            onChange={(value) => {
              title.set(value);
              titleError.set(null);
              titleSaved.clear();
            }}
            placeholder={row()?.display_name?.trim() || props.name}
            help="Empty, the agent goes by its profile's name."
            error={titleError()}
            saved={titleSaved.shown()}
            maxLength={64}
            returnKeyType="done"
            onSubmit={() => void saveTitle()}
            onBlur={() => void saveTitle()}
            testID="agent-name"
          />
          <Field
            label="Description"
            value={description()}
            onChange={(value) => {
              description.set(value);
              descriptionError.set(null);
              descriptionSaved.clear();
            }}
            placeholder="What this agent is for, in a sentence or two"
            help="Hermes reads it to pick this agent for a task."
            error={descriptionError()}
            saved={descriptionSaved.shown()}
            multiline
            maxLength={500}
            onSubmit={() => void saveDescription()}
            onBlur={() => void saveDescription()}
            testID="agent-description"
          />
        </View>
      </SettingsCell>
      <SettingsDivider />
      <SettingsRow label="Default model" detail="New conversations with this agent start on it.">
        <DefaultModelMenu name={props.name} onError={(message) => modelError.set(message)} />
      </SettingsRow>
    </SettingsGroup>
    <If when={!row()?.is_default && props.name !== "default"}>
      <DeleteAgent name={props.name} />
    </If>
    </>
  );
}

/** Delete Agent, at the end of General: asks first, then deletes the agent and all it holds on the gateway. */
function DeleteAgent(props: { name: string }) {
  const asking = signal(false);
  const deleting = signal(false);
  const error = signal<string | null>(null);
  effect(() => {
    void props.name;
    untracked(() => {
      asking.set(false);
      error.set(null);
    });
  });
  const label = () => {
    const row = profileRow(props.name);
    return row ? profileLabel(row) : props.name;
  };
  const remove = async () => {
    deleting.set(true);
    error.set(null);
    const done = await removeAgent(props.name);
    deleting.set(false);
    if (done.kind === "failed") error.set(done.message);
  };
  return (
    <>
    <SettingsGroup footnote={error() ? <SettingsNote tone="destructive">{error()}</SettingsNote> : undefined} testID="agent-delete">
      <SettingsRow label="Delete Agent" detail="Its conversations, personality and settings are deleted from the gateway with it.">
        <Button label="Delete Agent" variant="danger" loading={deleting()} onPress={() => !deleting() && asking.set(true)} />
      </SettingsRow>
    </SettingsGroup>
      <ConfirmDialog
        open={asking()}
        title={`Delete ${label()}?`}
        description={`${label()}'s conversations, personality and settings are deleted from the gateway. This can't be undone.`}
        confirmLabel="Delete"
        onConfirm={() => void remove()}
        onClose={() => asking.set(false)}
        testID="agent-delete-confirm"
      />
    </>
  );
}

/** The model an agent's new conversations start on: the composer's menu, opening downward, without the effort. */
function DefaultModelMenu(props: { name: string; onError: (message: string | null) => void }) {
  const choices = () => profileModelList(props.name);
  const row = () => profileRow(props.name);
  // Shown while the gateway writes it, so the button follows the pick at once.
  const picking = signal<ModelChoice | null>(null);
  const ask = signal<{ choice: ModelChoice; message: string } | null>(null);
  const current = () => picking() ?? findChoice(choices(), row()?.model ?? null, row()?.provider ?? null);
  const items = computed(() =>
    choices().map((choice) => ({
      id: choice.id,
      label: choice.name,
      tag: choice.tag,
      provider: choice.provider,
      detail: choice.contextWindow ? tokens(choice.contextWindow) : "",
      keywords: [choice.model, choice.providerName, choice.provider],
    })),
  );
  const tabs = computed(() => {
    const seen = new Map<string, string>();
    for (const choice of choices()) if (!seen.has(choice.provider)) seen.set(choice.provider, choice.providerName);
    return [...seen].map(([id, name]) => ({ id, name }));
  });
  const label = () => {
    const model = current()?.model ?? row()?.model;
    return model ? modelName(model) : "Default model";
  };
  const state = () => {
    const now = profileModelListState(props.name);
    return now === "idle" ? "loading" : now;
  };
  const apply = async (choice: ModelChoice, confirmed: boolean) => {
    const name = props.name;
    picking.set(choice);
    props.onError(null);
    const change = await setAgentModel(name, choice.model, choice.provider, confirmed);
    picking.set(null);
    if (change.kind === "confirm") ask.set({ choice, message: change.message });
    else if (change.kind === "failed") props.onError(change.message);
    else void loadProfileModels(name);
  };
  const confirm = () => {
    const pending = ask();
    ask.set(null);
    if (pending) void apply(pending.choice, true);
  };
  return (
    <>
      <ModelMenu
        label={label()}
        provider={current()?.provider ?? row()?.provider ?? null}
        tabs={tabs()}
        items={items()}
        value={current()?.id ?? null}
        onSelect={(id) => {
          const choice = choices().find((c) => c.id === id);
          if (choice && choice.id !== current()?.id) void apply(choice, false);
        }}
        placeholder="Find a model"
        state={state()}
        onRetry={() => void loadProfileModels(props.name)}
        placement="bottom"
        align="end"
        testID="agent-model"
      />
      <Dialog
        open={!!ask()}
        title={ask() ? `Start on ${modelName(ask()!.choice.model)}?` : ""}
        description={ask()?.message || "The gateway asks to confirm this model."}
        onClose={() => ask.set(null)}
        testID="agent-model-confirm"
        actions={
          <>
            <Button label="Cancel" variant="ghost" onPress={() => ask.set(null)} />
            <Button label="Use Model" variant="primary" onPress={confirm} />
          </>
        }
      />
    </>
  );
}

const count = new Intl.NumberFormat("en-US");

/** The agent's Personality tab: its SOUL.md in an editor, saved with Save or ⌘S once the gateway's text is checked. */
export function AgentPersonality(props: { name: string }) {
  const edit = () => agentSoul(props.name);
  const edited = () => {
    const now = edit();
    return !!now && soulEdited(now);
  };
  const saved = savedFlash();
  const reverting = signal(false);
  const save = async (replace = false) => {
    const name = props.name;
    if ((await saveSoul(name, replace)) && name === props.name) saved.flash();
  };
  // Read as the tab shows an agent; an edit in progress is kept.
  effect(() => {
    const name = props.name;
    untracked(() => {
      saved.clear();
      reverting.set(false);
      void loadSoul(name);
    });
  });
  keymap.bind("mod+s", () => void save(), { scope: "window", when: "always" });
  const length = () => Array.from(edit()?.draft ?? "").length;
  // What Hermes reads on the agent's default model; a conversation on another model reads its own share.
  const limit = () => {
    const row = profileRow(props.name);
    return soulCharLimit(findChoice(profileModelList(props.name), row?.model ?? null, row?.provider ?? null)?.contextWindow ?? null);
  };
  const line = () => {
    const now = edit();
    if (now?.error) return { text: now.error, tone: "destructive" as const };
    const max = limit();
    const counted = max ? `${count.format(length())} of about ${count.format(max)} characters` : `${count.format(length())} characters`;
    if (max && length() > max) return { text: `${counted}: Hermes keeps the start and the end, and leaves out the middle.`, tone: "destructive" as const };
    return { text: `${counted}. New conversations start with it; the ongoing ones keep theirs.`, tone: "muted" as const };
  };
  const agentName = () => {
    const row = profileRow(props.name);
    return row ? profileLabel(row) : props.name;
  };
  return (
    <View class="flex-1 items-center px-6 pb-6 pt-2">
      <View class="w-full max-w-180 flex-1 gap-3">
        <If
          when={edit()?.state === "ready"}
          else={
            <View class="flex-1 items-center justify-center gap-3">
              <If when={edit()?.state === "failed"} else={<LoadingSpinner label="Loading the personality" />}>
                <SettingsNote>Could not read this agent's personality from the gateway.</SettingsNote>
                <Button label="Retry" size="sm" onPress={() => void loadSoul(props.name, true)} />
              </If>
            </View>
          }
        >
          <TextEditor
            label={`${agentName()}'s personality`}
            value={edit()?.draft ?? ""}
            onChange={(value) => editSoul(props.name, value)}
            placeholder="Who this agent is and how it speaks, in Markdown. Empty, Hermes speaks as its default self."
            testID="agent-soul"
          />
          <View class="flex-row items-center gap-3">
            <View class="min-w-0 flex-1">
              <SettingsNote tone={line().tone} saved={saved.shown() && !edited() && !edit()?.error}>
                {line().text}
              </SettingsNote>
            </View>
            <Button label="Revert" variant="ghost" size="sm" disabled={!edited() || edit()?.saving} onPress={() => reverting.set(true)} />
            <Button label="Save" variant="primary" size="sm" disabled={!edited()} loading={edit()?.saving} onPress={() => void save()} />
          </View>
        </If>
      </View>
      <ConfirmDialog
        open={reverting()}
        title={`Revert ${agentName()}'s personality?`}
        description="Your changes since it was last saved are thrown away. This can't be undone."
        confirmLabel="Revert"
        onConfirm={() => revertSoul(props.name)}
        onClose={() => reverting.set(false)}
        testID="agent-soul-revert"
      />
      <Dialog
        open={edit()?.theirs != null}
        title="Personality changed elsewhere"
        description={`${agentName()}'s personality changed on the gateway since you opened it. Keep theirs, or replace it with yours?`}
        onClose={() => dismissTheirs(props.name)}
        testID="agent-soul-conflict"
        actions={
          <>
            <Button label="Keep Theirs" variant="ghost" onPress={() => keepTheirs(props.name)} />
            <Button label="Replace" variant="primary" onPress={() => void save(true)} />
          </>
        }
      />
    </View>
  );
}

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

/** The agent's Tools section: its toolsets, found by name or tool and each switched on or off at once. */
export function AgentTools(props: { name: string }) {
  const tools = () => agentTools(props.name);
  const query = signal("");
  const resetting = signal(false);
  // Read as the section shows an agent.
  effect(() => {
    const name = props.name;
    untracked(() => {
      query.set("");
      resetting.set(false);
      void loadTools(name);
    });
  });
  const all = () => tools()?.toolsets ?? [];
  const toolsets = computed(() => matchingToolsets(all(), query()));
  const onCount = () => all().filter((t) => t.enabled).length;
  const agentName = () => {
    const row = profileRow(props.name);
    return row ? profileLabel(row) : props.name;
  };
  return (
    <If when={tools()?.state === "ready"} else={<ToolsPending name={props.name} failed={tools()?.state === "failed"} what="tools" />}>
      <View class="gap-3">
        <SearchCount query={query()} onQuery={(value) => query.set(value)} label="Search tools" on={onCount()} of={all().length} />
        <SettingsGroup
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
        >
          <If
            when={toolsets().length}
            else={
              <SettingsRow>
                <SettingsNote>{all().length ? `No tool matches “${query().trim()}”.` : "This agent has no tools."}</SettingsNote>
              </SettingsRow>
            }
          >
            <Each of={toolsets()} key={(toolset) => toolset.name}>
              {(toolset, index) => (
                <>
                  <If when={index() > 0}>
                    <SettingsDivider />
                  </If>
                  <SettingsCell>
                    <Switch
                      icon={toolsetIcons[toolset().name] ?? "wrench"}
                      label={toolsetLabel(toolset())}
                      detail={toolset().description || undefined}
                      checked={toolset().enabled}
                      disabled={toolset().enabled && onCount() === 1}
                      onChange={(on) => switchToolset(props.name, toolset().name, on)}
                      testID={`toolset-${toolset().name}`}
                    />
                  </SettingsCell>
                </>
              )}
            </Each>
          </If>
        </SettingsGroup>
      </View>
      <ConfirmDialog
        open={resetting()}
        title={`Reset ${agentName()}'s tools?`}
        description={`${agentName()} goes back to Hermes' default tools, and the ones picked for it are forgotten. New conversations use the defaults; the open ones keep theirs.`}
        confirmLabel="Reset"
        onConfirm={() => resetToolsets(props.name)}
        onClose={() => resetting.set(false)}
        testID="toolsets-reset-confirm"
      />
    </If>
  );
}

/** The agent's MCP Servers section: the servers in its config, found by name and each switched on or off at once. */
export function AgentMcp(props: { name: string }) {
  const tools = () => agentTools(props.name);
  const query = signal("");
  effect(() => {
    const name = props.name;
    untracked(() => {
      query.set("");
      void loadTools(name);
    });
  });
  const all = () => tools()?.mcp ?? [];
  const servers = computed(() => matchingMcpServers(all(), query()));
  return (
    <If when={tools()?.state === "ready"} else={<ToolsPending name={props.name} failed={tools()?.state === "failed"} what="MCP servers" />}>
      <View class="gap-3">
        <SearchCount
          query={query()}
          onQuery={(value) => query.set(value)}
          label="Search MCP servers"
          on={all().filter((server) => server.enabled).length}
          of={all().length}
        />
        <SettingsGroup
          footnote={
            <SettingsNote tone={tools()?.error?.at === "mcp" ? "destructive" : "muted"}>
              {tools()?.error?.at === "mcp" ? tools()!.error!.message : newConversationsNote}
            </SettingsNote>
          }
          testID="agent-mcp"
        >
          <If
            when={servers().length}
            else={
              <SettingsRow>
                <SettingsNote>{all().length ? `No MCP server matches “${query().trim()}”.` : "This agent has no MCP servers."}</SettingsNote>
              </SettingsRow>
            }
          >
            <Each of={servers()} key={(server) => server.name}>
              {(server, index) => (
                <>
                  <If when={index() > 0}>
                    <SettingsDivider />
                  </If>
                  <SettingsCell>
                    <Switch
                      icon="server"
                      label={server().name}
                      detail={mcpReach(server())}
                      checked={server().enabled}
                      onChange={(on) => switchMcpServer(props.name, server().name, on)}
                      testID={`mcp-${server().name}`}
                    />
                  </SettingsCell>
                </>
              )}
            </Each>
          </If>
        </SettingsGroup>
      </View>
    </If>
  );
}

const newConversationsNote = "New conversations with this agent use these; the open ones keep theirs.";

/** A section's search field and, at its end, how many of its entries are on; nothing while it has none. */
function SearchCount(props: { query: string; onQuery: (value: string) => void; label: string; on: number; of: number }) {
  return (
    <If when={props.of > 0}>
      <View class="flex-row items-center gap-3">
        <View class="min-w-0 flex-1">
          <SearchField value={props.query} onChange={props.onQuery} label={props.label} placeholder={props.label} />
        </View>
        <SettingsNote>{`${count.format(props.on)} of ${count.format(props.of)} on`}</SettingsNote>
      </View>
    </If>
  );
}

/** The tools or skills of an agent while they load, or when they could not be read. */
function ToolsPending(props: { name: string; failed: boolean; what: string }) {
  return (
    <If when={props.failed} else={<SwitchesSkeleton label={`Loading this agent's ${props.what}`} />}>
      <View class="items-center gap-3 py-16">
        <SettingsNote>{`Could not read this agent's ${props.what} from the gateway.`}</SettingsNote>
        <Button label="Retry" size="sm" onPress={() => void loadTools(props.name, true)} />
      </View>
    </If>
  );
}

/** The agent's Skills section: its installed skills, found by name and each switched on or off at once. */
export function AgentSkills(props: { name: string }) {
  const tools = () => agentTools(props.name);
  const query = signal("");
  effect(() => {
    const name = props.name;
    untracked(() => {
      query.set("");
      void loadTools(name);
    });
  });
  const skills = () => tools()?.skills ?? [];
  const shown = computed(() => matchingSkills(skills(), query()));
  const onCount = () => skills().filter((skill) => skill.enabled).length;
  const skillsToolOff = () => tools()?.toolsets.find((toolset) => toolset.name === "skills")?.enabled === false;
  const note = () => {
    const error = tools()?.error;
    if (error?.at === "skills") return { text: error.message, tone: "destructive" as const };
    if (skillsToolOff()) return { text: "This agent's Skills tool is off: it cannot use these until it is on, in Tools.", tone: "muted" as const };
    return { text: newConversationsNote, tone: "muted" as const };
  };
  return (
    <If when={tools()?.state === "ready"} else={<ToolsPending name={props.name} failed={tools()?.state === "failed"} what="skills" />}>
      <View class="gap-3">
        <SearchCount query={query()} onQuery={(value) => query.set(value)} label="Search skills" on={onCount()} of={skills().length} />
        <SettingsGroup footnote={<SettingsNote tone={note().tone}>{note().text}</SettingsNote>} testID="agent-skills">
          <If
            when={shown().length}
            else={
              <SettingsRow>
                <SettingsNote>{skills().length ? `No skill matches “${query().trim()}”.` : "No skills are installed for this agent."}</SettingsNote>
              </SettingsRow>
            }
          >
            <Each of={shown()} key={(skill) => skill.name}>
              {(skill, index) => (
                <>
                  <If when={index() > 0}>
                    <SettingsDivider />
                  </If>
                  <SettingsCell>
                    <Switch
                      label={skill().name}
                      detail={essentialSkills.has(skill().name) ? "Hermes always keeps it on." : undefined}
                      checked={skill().enabled || essentialSkills.has(skill().name)}
                      disabled={essentialSkills.has(skill().name)}
                      onChange={(on) => switchSkill(props.name, skill().name, on)}
                      testID={`skill-${skill().name}`}
                    />
                  </SettingsCell>
                </>
              )}
            </Each>
          </If>
        </SettingsGroup>
      </View>
    </If>
  );
}
