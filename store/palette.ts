// The command palette (⌘K): what it offers for the query typed, the gateways' search of their stored conversations, and
// what choosing an entry does.
import { computed, platform, signal, untracked } from "nsh";
import { type Agent, gatewayOf } from "../gateway/agent";
import { gatewayScope, type ListScope, mergeSearchResults, type SearchResult, sessionTitle } from "../gateway/sessions";
import { agentSectionLabel, type AgentSection, openAgents, showAgentSection } from "./agents";
import { agentSkin } from "./appearance";
import { chatLastTurn, currentSessionId, newConversation, openConversation, retryLastTurn, setChatAgent, undoLastTurn } from "./chat";
import { gatewayIds, gatewayLabel } from "./connection";
import { dictating, dictationAvailable, toggleDictation } from "./dictation";
import { exportable, exportConversation } from "./export";
import { agentLabel, gatewayAgents, profileList } from "./profiles";
import { allSessions, listScope, pinnableSession, searchStored, setListScope, setSessionPinned } from "./sessions";
import { currentPreferences, openSettings, setPreference, settingsPageLabel, settingsPages, type ThemeSource } from "./settings";
import { type Command, commands, shortcutOf } from "./shortcuts";
import { skinList } from "./skins";
import { checkForUpdates } from "./updates";
import { panelOffered, panelShown, sidebarShown, togglePanel, toggleSidebar } from "./workspace";

/** What an entry is, each kind a section of the palette, in this order. */
export type PaletteKind = "recent" | "conversation" | "command" | "agent" | "filter" | "theme" | "settings" | "agentSettings";

/** Each section's heading. */
export const paletteGroup: Record<PaletteKind, string> = {
  recent: "Recent Conversations",
  conversation: "Conversations",
  command: "Commands",
  agent: "Agents",
  filter: "Sidebar",
  theme: "Themes",
  settings: "Settings",
  agentSettings: "Agent Settings",
};

const kinds = Object.keys(paletteGroup) as PaletteKind[];

/** An entry of the palette. */
export interface PaletteEntry {
  id: string;
  kind: PaletteKind;
  /** What it is among its kind's: a command, a theme, a page... */
  key: string;
  label: string;
  /** Muted after the label: whose it is, a snippet of what matched. */
  detail: string | null;
  /** The agent whose avatar leads it, else none. */
  agent: Agent | null;
  shortcut: string | null;
  /** The one in effect (a theme, the filter). */
  checked: boolean;
  run: () => void;
}

// Sections capped while a query shows them, so each keeps a place on screen.
const shownPerKind = 6;
const shownConversations = 8;
const recentShown = 6;
const searchDelayMs = 200;

const open = signal(false);
const query = signal("");
const hits = signal<SearchResult[] | null>(null);
const searching = signal(false);
let searchTimer: ReturnType<typeof setTimeout> | undefined;
let revision = 0;

/** Whether the palette shows (tracked where it is read). */
export const paletteOpen = () => open();

/** The query typed (tracked where it is read). */
export const paletteQuery = () => query();

/** Whether the gateways are searching their conversations for the query (tracked where it is read). */
export const paletteSearching = () => searching();

/** Opens the palette on an empty query. */
export function openPalette() {
  reset();
  open.set(true);
}

export function closePalette() {
  open.set(false);
  reset();
}

function reset() {
  clearTimeout(searchTimer);
  revision++;
  query.set("");
  hits.set(null);
  searching.set(false);
}

/** Follows the query: the entries at once, the gateways' search of every agent's conversations a moment later. */
export function setPaletteQuery(text: string) {
  clearTimeout(searchTimer);
  const mine = ++revision;
  query.set(text);
  hits.set(null);
  const trimmed = text.trim();
  searching.set(!!trimmed);
  if (!trimmed) return;
  searchTimer = setTimeout(async () => {
    const agents = untracked(gatewayIds).flatMap(gatewayAgents);
    const found = await searchStored(trimmed, agents);
    if (mine !== revision) return;
    hits.set(found ?? []);
    searching.set(false);
  }, searchDelayMs);
}

/** Runs the entry chosen, the palette closed first. */
export function runPaletteEntry(id: string) {
  const entry = untracked(entries).find((each) => each.id === id);
  closePalette();
  entry?.run();
}

const entry = (kind: PaletteKind, id: string, label: string, run: () => void, more: Partial<PaletteEntry> = {}): PaletteEntry => ({
  id: `${kind}:${id}`,
  kind,
  key: id,
  label,
  detail: null,
  agent: null,
  shortcut: null,
  checked: false,
  run,
  ...more,
});

// What each command does from the palette, and whether it can now; `null` for those it leaves out (itself, search, which
// it does, and the main window, which it is in).
const commandRuns: Record<Command, { run: () => void; offered?: () => boolean; label?: () => string } | null> = {
  settings: { run: () => openSettings() },
  checkForUpdates: { run: checkForUpdates, offered: () => platform.os !== "web" },
  newConversation: { run: newConversation },
  exportConversation: { run: () => void exportConversation(), offered: exportable },
  pinConversation: {
    run: () => {
      const session = pinnableSession(currentSessionId());
      if (session) void setSessionPinned(session, !session.pinned);
    },
    offered: () => !!pinnableSession(currentSessionId()),
    label: () => (pinnableSession(currentSessionId())?.pinned ? "Unpin Conversation" : "Pin Conversation"),
  },
  searchConversations: null,
  retryLastMessage: { run: () => void retryLastTurn(), offered: () => !!chatLastTurn()?.resendable },
  undoLastMessage: { run: () => void undoLastTurn(), offered: () => !!chatLastTurn() },
  dictate: { run: toggleDictation, offered: dictationAvailable, label: () => (dictating() ? "Stop Dictation" : "Dictate") },
  agentSettings: { run: () => openAgents() },
  commandPalette: null,
  toggleSidebar: { run: toggleSidebar, label: () => (sidebarShown() ? "Hide Sidebar" : "Show Sidebar") },
  togglePanel: { run: togglePanel, offered: panelOffered, label: () => (panelShown() ? "Hide Panel" : "Show Panel") },
  mainWindow: null,
};

function commandEntries(): PaletteEntry[] {
  return (Object.keys(commandRuns) as Command[]).flatMap((command) => {
    const runs = commandRuns[command];
    if (!runs || (runs.offered && !runs.offered())) return [];
    return [entry("command", command, runs.label?.() ?? commands[command].label, runs.run, { shortcut: shortcutOf(command) })];
  });
}

const conversationEntry = (kind: PaletteKind, result: SearchResult, severalAgents: boolean): PaletteEntry => {
  const { session } = result;
  return entry(kind, `${session.agent}:${session.id}`, sessionTitle(session), () => void openConversation({ id: session.id, agent: session.agent }), {
    detail: result.snippet,
    agent: severalAgents ? session.agent : null,
  });
};

function agentEntries(agents: readonly Agent[], scope: ListScope): PaletteEntry[] {
  if (agents.length < 2) return [];
  const gateways = [...new Set(agents.map(gatewayOf))];
  const startWith = agents.map((agent) =>
    entry("agent", agent, `New Conversation with ${agentLabel(agent)}`, () => {
      newConversation();
      setChatAgent(agent);
    }, { agent }),
  );
  const filters = [
    entry("filter", "all", "Show All Agents", () => setListScope(null), { checked: scope === null }),
    ...(gateways.length > 1
      ? gateways.map((gateway) => entry("filter", gatewayScope(gateway), `Show All Agents on ${gatewayLabel(gateway)}`, () => setListScope(gatewayScope(gateway)), { checked: scope === gatewayScope(gateway) }))
      : []),
    ...agents.map((agent) => entry("filter", agent, `Show ${agentLabel(agent)}`, () => setListScope(agent), { agent, checked: scope === agent })),
  ];
  return [...startWith, ...filters];
}

function themeEntries(current: ThemeSource): PaletteEntry[] {
  const themes: { value: ThemeSource; label: string }[] = [
    { value: "talari", label: "Talari" },
    { value: "hermes", label: agentSkin() ? `Hermes Skin (${agentSkin()!.name})` : "Hermes Skin" },
    ...skinList().map((skin) => ({ value: `skin:${skin.id}` as ThemeSource, label: skin.name })),
  ];
  return themes.map(({ value, label }) => entry("theme", value, label, () => setPreference("theme", value), { checked: value === current, detail: "Theme" }));
}

function settingsEntries(agents: readonly Agent[]): PaletteEntry[] {
  const pages = settingsPages.map((page) => entry("settings", page, settingsPageLabel[page], () => openSettings(page), { detail: "Settings" }));
  const sections = agents.flatMap((agent) =>
    (Object.keys(agentSectionLabel) as AgentSection[]).map((section) =>
      entry("agentSettings", `${section}:${agent}`, agentSectionLabel[section], () => {
        showAgentSection(agent, section);
        openAgents(agent);
      }, { detail: agents.length > 1 ? agentLabel(agent) : "Agent Settings", agent: agents.length > 1 ? agent : null }),
    ),
  );
  return [...pages, ...sections];
}

/** How well an entry matches the query's words: `null` for no match, else lower first. */
export function paletteRank(label: string, detail: string | null, words: readonly string[]): number | null {
  const name = label.toLowerCase();
  const haystack = `${name} ${detail?.toLowerCase() ?? ""}`;
  if (!words.every((word) => haystack.includes(word))) return null;
  const first = words[0] ?? "";
  if (name.startsWith(first)) return 0;
  if (name.split(/[\s·:()]+/).some((part) => part.startsWith(first))) return 1;
  return 2;
}

/** The entries for `text`, each section's matches best first and capped; with no text, recent conversations and the commands. */
export function paletteEntries(text: string, all: readonly PaletteEntry[]): PaletteEntry[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return all.filter((each) => each.kind === "recent" || each.kind === "command");
  return kinds.flatMap((kind) => {
    if (kind === "recent") return [];
    const ofKind = all.filter((each) => each.kind === kind);
    if (kind === "conversation") return ofKind.slice(0, shownConversations);
    return ofKind
      .map((each, index) => ({ each, index, rank: paletteRank(each.label, each.detail, words) }))
      .filter((scored) => scored.rank !== null)
      .sort((a, b) => a.rank! - b.rank! || a.index - b.index)
      .slice(0, shownPerKind)
      .map((scored) => scored.each);
  });
}

const entries = computed((): PaletteEntry[] => {
  if (!open()) return [];
  const text = query().trim();
  const agents = profileList().map((row) => row.agent);
  const several = agents.length > 1;
  const openId = currentSessionId();
  const listed = allSessions();
  const conversations = text
    ? mergeSearchResults(listed, text, hits()).map((result) => conversationEntry("conversation", result, several))
    : listed
        .filter((session) => session.id !== openId)
        .slice(0, recentShown)
        .map((session) => conversationEntry("recent", { session, snippet: null }, several));
  return [...conversations, ...commandEntries(), ...agentEntries(agents, listScope()), ...themeEntries(currentPreferences().theme), ...settingsEntries(agents)];
});

/** What the palette lists for the query (tracked where it is read). */
export const paletteShown = computed(() => paletteEntries(query(), entries()));
