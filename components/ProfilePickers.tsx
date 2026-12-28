// The gateway's profiles in the window, called agents there: the sidebar's filter, the new conversation's pick, a row's avatar, and the window bar's.
import { computed } from "nsh";
import { modelName } from "../gateway/models";
import { profileInitial, profileLabel, profileTitle } from "../gateway/profiles";
import { openAgents } from "../store/agents";
import { chatProfile, chatProfileOpen, setChatProfile } from "../store/chat";
import { loadProfiles, profileAvatar, profileList, profileRow, profilesShown, profileTone } from "../store/profiles";
import { profileFilter, setProfileFilter } from "../store/sessions";
import { Icon, ProfileAvatar, ProfileChip, ProfileMenu, type ProfileMenuItem } from "../ui";

/** The roster as the menus show it (tracked where it is read). */
const menuItems = computed<ProfileMenuItem[]>(() => profileList().map((row) => itemOf(row.name)!));

/** A profile as the menus and avatars show it, `null` when the gateway does not list it (tracked where it is read). */
export function itemOf(name: string | null): ProfileMenuItem | null {
  const row = profileRow(name);
  if (!row) return null;
  return {
    id: row.name,
    label: profileLabel(row),
    initial: profileInitial(row),
    avatar: profileAvatar(row.name),
    tone: profileTone(row.name),
    model: row.model ? modelName(row.model) : null,
    provider: row.provider ?? null,
  };
}

/** Which profiles the sidebar lists: all of them, or one. */
export function ProfileFilter() {
  return (
    <ProfileMenu
      items={menuItems()}
      value={profileRow(profileFilter()) ? profileFilter() : null}
      allLabel="All agents"
      onSelect={setProfileFilter}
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
      value={chatProfile()}
      place="composer"
      onSelect={(name) => name && setChatProfile(name)}
      onOpen={() => void loadProfiles()}
      testID="composer-profile"
    />
  );
}

/** The avatar leading a conversation's row: its profile's, when the gateway has several and lists it. */
export function RowAvatar(props: { profile: string | null | undefined }) {
  return <If when={profileList().length > 1 ? itemOf(props.profile ?? null) : null}>{(item) => <ProfileAvatar item={item()} size="xs" />}</If>;
}

/** The open conversation's agent once its first message fixed it, when the gateway has several (tracked where it is read). */
export const conversationAgent = () => (profilesShown() && !chatProfileOpen() ? itemOf(chatProfile()) : null);

/**
 * Whom the conversation talks to, as the composer and the empty conversation name it: its agent, when the gateway has
 * several or the Hermes app named it, else Hermes (an untitled lone default reads as the machine's name) (tracked where it is read).
 */
export function chatAgentName(): string {
  const row = profileRow(chatProfile());
  return row && (profilesShown() || profileTitle(row)) ? profileLabel(row) : "Hermes";
}

/** The window bar's path to the open conversation: its agent (pressed, it opens Agent Settings on it), then a chevron, before the title. */
export function ConversationAgent(props: { item: ProfileMenuItem }) {
  return (
    <>
      <ProfileChip item={props.item} tooltip={`Settings for ${props.item.label}`} onPress={() => openAgents(props.item.id)} testID="conversation-agent" />
      <Icon name="chevron-right" size="xs" tone="muted" />
    </>
  );
}
