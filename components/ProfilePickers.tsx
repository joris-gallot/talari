// The gateways' profiles in the window, called agents there: the sidebar's filter, the new conversation's pick, a row's avatar, and the window bar's.
import { type Agent, gatewayOf } from "../gateway/agent";
import { computed } from "nsh";
import { modelName } from "../gateway/models";
import { profileInitial } from "../gateway/profiles";
import { openAgents } from "../store/agents";
import { chatAgent, chatAgentOpen, setChatAgent } from "../store/chat";
import { gatewayLabel } from "../store/connection";
import { agentLabel, agentName, loadProfiles, profileAvatar, profileList, profileRow, profilesShown, profileTone } from "../store/profiles";
import { gatewayScope, type ListScope } from "../gateway/sessions";
import { listScope, profileFilter, setListScope } from "../store/sessions";
import { Icon, ProfileAvatar, ProfileChip, ProfileMenu, type ProfileMenuItem } from "../ui";

/** The roster as the menus show it (tracked where it is read). */
// Each gateway's agents under its name, without it in theirs, once the list holds more than one gateway's.
const menuItems = computed<ProfileMenuItem[]>(() => {
  const rows = profileList();
  const several = new Set(rows.map((row) => gatewayOf(row.agent))).size > 1;
  return rows.map((row, index) => {
    const gateway = gatewayOf(row.agent);
    const starts = several && (index === 0 || gatewayOf(rows[index - 1]!.agent) !== gateway);
    const section = starts ? { id: gatewayScope(gateway), label: gatewayLabel(gateway) } : null;
    return { ...itemOf(row.agent)!, rowLabel: several ? agentLabel(row.agent, true) : null, section };
  });
});

/** An agent as the menus and avatars show it, `null` when its gateway does not list it (tracked where it is read). */
export function itemOf(agent: Agent | null): ProfileMenuItem | null {
  const row = profileRow(agent);
  if (!row) return null;
  return {
    id: row.agent,
    label: agentLabel(row.agent),
    initial: profileInitial(row),
    avatar: profileAvatar(row.agent),
    tone: profileTone(row.agent),
    model: row.model ? modelName(row.model) : null,
    provider: row.provider ?? null,
  };
}

// The filter as the menu shows it: an agent it lists, a gateway it heads, else all of them.
const shownScope = computed((): ListScope => {
  const scope = listScope();
  if (profileFilter()) return profileRow(profileFilter()) ? scope : null;
  return menuItems().some((item) => item.section?.id === scope) ? scope : null;
});

/** Which profiles the sidebar lists: all of them, one gateway's, or one. */
export function ProfileFilter() {
  return (
    <ProfileMenu
      items={menuItems()}
      value={shownScope()}
      allLabel="All agents"
      onSelect={(id) => setListScope(id as ListScope)}
      onOpen={() => void loadProfiles()}
      onEdit={() => openAgents(profileFilter())}
      testID="profile-filter"
    />
  );
}

/** The profile a new conversation starts on, until its first message. */
export function ComposerProfilePicker() {
  return (
    <ProfileMenu
      items={menuItems()}
      value={chatAgent()}
      place="composer"
      onSelect={(id) => id && setChatAgent(id as Agent)}
      onOpen={() => void loadProfiles()}
      testID="composer-profile"
    />
  );
}

/** The avatar leading a conversation's row: its agent's, when the gateways have several and list it. */
export function RowAvatar(props: { agent: Agent }) {
  return <If when={profileList().length > 1 ? itemOf(props.agent) : null}>{(item) => <ProfileAvatar item={item()} size="xs" />}</If>;
}

/** The open conversation's agent once its first message fixed it, when the gateways have several (tracked where it is read). */
export const conversationAgent = () => (profilesShown() && !chatAgentOpen() ? itemOf(chatAgent()) : null);

/** Whom the open conversation talks to, as the composer, the empty conversation and the thread name it (tracked where it is read). */
export const chatAgentName = (): string => agentName(chatAgent());

/** The window bar's path to the open conversation: its agent (pressed, it opens Agent Settings on it), then a chevron, before the title. */
export function ConversationAgent(props: { item: ProfileMenuItem }) {
  return (
    <>
      <ProfileChip item={props.item} tooltip={`Settings for ${props.item.label}`} onPress={() => openAgents(props.item.id as Agent)} testID="conversation-agent" />
      <Icon name="chevron-right" size="xs" tone="muted" />
    </>
  );
}
