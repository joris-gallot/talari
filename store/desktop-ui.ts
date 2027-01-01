// Hermes Desktop's own tools, which Hermes offers Talari's conversations too, played where Talari has their like, in
// the open conversation only, as Desktop does: focus_pane shows the panel's Files, Changes or Processes or the sidebar,
// desktop_preview opens or closes a file's tab, and set_theme picks the light or dark appearance. A web address
// previewed has nowhere to show, and the other tools' requests are declined.
import type { ServerRequest } from "../gateway/client";
import { type DesktopPane, previewPath, themeAskOf, themeOutcome } from "../gateway/desktop-ui";
import type { GatewayEvent } from "../gateway/events";
import { skinScheme } from "./appearance";
import { chatLiveId } from "./chat";
import { gateway, onGatewayEvent, onGatewayReady } from "./connection";
import { panelFolder } from "./files";
import { closeFileTabs, openChanges, openFile, openProcesses, revealFiles } from "./panel";
import { setPreference } from "./settings";
import { panelOffered, showPanel, showSidebar } from "./workspace";

const inPanel = (open: () => void) => () => {
  if (!panelOffered()) return;
  open();
  showPanel();
};

const reveal: Record<DesktopPane, () => void> = {
  // The conversation always shows.
  chat: () => {},
  files: inPanel(revealFiles),
  review: inPanel(openChanges),
  terminal: inPanel(openProcesses),
  sessions: showSidebar,
};

function previewed(url: string): string | null {
  const folder = panelFolder();
  return previewPath(url, folder?.state === "ready" ? folder.cwd : null);
}

/** Plays the desktop tools' events and answers set_theme, for as long as the app runs. */
export function watchDesktopTools(): void {
  onGatewayEvent(played);
  onGatewayReady(() => gateway()?.onServerRequest(answered));
}

function played(event: GatewayEvent) {
  if (!event.sessionId || event.sessionId !== chatLiveId()) return;
  if (event.type === "pane.reveal") reveal[event.pane]();
  else if (event.type === "preview.open") {
    const path = previewed(event.url);
    if (path) inPanel(() => openFile(path))();
  } else if (event.type === "preview.close") {
    const path = event.url ? previewed(event.url) : null;
    if (path || !event.url) closeFileTabs(path);
  }
}

function answered({ method, params }: ServerRequest): Promise<unknown> | null {
  const ask = themeAskOf(method, params);
  if (!ask) return null;
  const { mode, answer } = themeOutcome(ask, ask.sessionId === chatLiveId(), skinScheme());
  if (mode) setPreference("appearance", mode);
  return Promise.resolve({ value: JSON.stringify(answer) });
}
