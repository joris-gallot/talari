// Talari from any app (DESIGN.md, Menu bar icon and shortcut): its icon and menu in the menu bar, the keyboard
// shortcut that brings it forward on a new conversation, and opening at login.
import { effect, keymap, signal, untracked } from "nsh";
import { Application, GlobalShortcut, Menu, type MenuItem, Tray, Window } from "nsh/desktop";
import symbol from "../brand/talari-symbol-black.svg";
import { sessionTitle } from "../gateway/sessions";
import { waitingConversations } from "./activity";
import { currentSessionId, newConversation, openConversation } from "./chat";
import { followedConversation } from "./following";
import { draftText } from "./composer";
import { connectionSettings } from "./connection";
import { inboxUnread, showInbox } from "./inbox";
import { findSession } from "./sessions";
import { currentPreferences, openSettings } from "./settings";
import { focusTheComposer, showMainWindow, sidebarShown, toggleSidebar } from "./workspace";

/** The keystrokes offered for the shortcut, in the picker's order. */
export const shortcutChoices = ["alt+space", "ctrl+alt+space", "shift+alt+space", "shift+mod+space"] as const;

/** A shortcut as the picker and the menu write it: "⌥Space". */
export const shortcutLabel = (shortcut: string) => keymap.label(shortcut);

const separator: MenuItem = { type: "separator" };
// The menu lists this many of the conversations waiting on the user.
const waitingShown = 5;

const refused = signal<string | null>(null);
const atLogin = signal<{ state: "unread" | "unavailable" | "ready"; on: boolean; error: string | null }>({ state: "unread", on: false, error: null });

/** The shortcut another app holds, `null` while the picked one is Talari's (tracked where it is read). */
export const shortcutRefused = () => refused();

/** Whether Talari opens at login, as the system said when last read (tracked where it is read). */
export const openAtLogin = () => atLogin();

const mainShowing = () => {
  const state = Window.get("main")?.state();
  return !!state?.visible && !state.minimized && !!state.focused;
};

/**
 * The shortcut: Talari forward on a new conversation, the composer focused; pressed again while Talari shows that empty
 * new conversation, Talari hides.
 */
function quickAsk() {
  const connected = !!connectionSettings();
  const empty = currentSessionId() === null && !draftText().trim();
  if (connected && empty && mainShowing()) return Menu.perform("hide");
  showMainWindow();
  if (!connected) return;
  if (currentSessionId() !== null) newConversation();
  focusTheComposer();
}

/** Shows the icon and keeps its menu in step with the app, and registers the shortcut picked. Call it once. */
export function watchQuickAccess(): void {
  effect(() => {
    if (!currentPreferences().menuBar) return Tray.set(null);
    const waiting = waitingConversations();
    Tray.set({
      icon: symbol,
      tooltip: "Talari",
      title: waiting.length ? [{ text: String(waiting.length) }] : undefined,
      menu: trayMenu(!!connectionSettings(), waiting),
    });
  });

  let registered: string | null = null;
  effect(() => {
    const wanted = currentPreferences().shortcut;
    untracked(() => {
      if (registered && registered !== wanted) GlobalShortcut.unregister(registered);
      registered = null;
      refused.set(null);
      if (!wanted) return;
      void GlobalShortcut.register(wanted, quickAsk).then((taken) => {
        // Changed while the system answered: give it back.
        if (currentPreferences().shortcut !== wanted) return taken && GlobalShortcut.unregister(wanted);
        if (taken) registered = wanted;
        else refused.set(wanted);
      });
    });
  });
}

function trayMenu(connected: boolean, waiting: readonly string[]): MenuItem[] {
  const show: MenuItem = { label: "Show Talari", onSelect: showMainWindow };
  const quit: MenuItem = { label: "Quit Talari", onSelect: () => Application.quit() };
  if (!connected) return [show, separator, quit];
  const shortcut = currentPreferences().shortcut;
  const unread = inboxUnread();
  const titled = waiting.slice(0, waitingShown).map((id): MenuItem => {
    const session = findSession(id);
    return {
      label: session ? sessionTitle(session) : "Conversation",
      onSelect: () => {
        showMainWindow();
        // Waiting on the user, it is followed.
        const conversation = followedConversation(id);
        if (conversation) void openConversation(conversation);
      },
    };
  });
  return [
    { label: "New Conversation", shortcut: shortcut && !refused() ? shortcut : undefined, onSelect: quickAskFromMenu },
    { label: unread ? `Inbox (${unread})` : "Inbox", onSelect: openInbox },
    ...(titled.length ? [separator, { label: "Waiting on You", disabled: true }, ...titled] : []),
    separator,
    show,
    { label: "Settings", onSelect: () => openSettings() },
    separator,
    quit,
  ];
}

// From the menu, Talari is never the one to hide: the user asked for a new conversation.
function quickAskFromMenu() {
  showMainWindow();
  if (currentSessionId() !== null) newConversation();
  focusTheComposer();
}

function openInbox() {
  showMainWindow();
  if (!sidebarShown()) toggleSidebar();
  showInbox();
}

/** Reads from the system whether Talari opens at login: the user may have changed it in System Settings. */
export async function readOpenAtLogin() {
  try {
    const on = await Application.launchAtLogin();
    atLogin.set({ state: "ready", on, error: null });
  } catch {
    atLogin.set({ state: "unavailable", on: false, error: null });
  }
}

/** Turns opening at login on or off, then reads what the system kept. */
export async function setOpenAtLogin(on: boolean) {
  atLogin.update((now) => ({ ...now, on, error: null }));
  let error: string | null = null;
  try {
    await Application.setLaunchAtLogin(on);
  } catch (refusal) {
    if ((refusal as { code?: unknown } | null)?.code === "ERR_FEATURE_UNAVAILABLE_ON_PLATFORM") {
      return atLogin.set({ state: "unavailable", on: false, error: null });
    }
    error = "macOS did not change it. Try again, or in System Settings, General, Login Items.";
  }
  await readOpenAtLogin();
  if (error) atLogin.update((now) => ({ ...now, error }));
}
