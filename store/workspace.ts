// The workspace's layout: the sidebar's width and whether it shows, kept between launches, and the commands its
// buttons, its shortcuts and the menu bar share.
import { batch, LayoutAnimation, lifecycle, platform, reduceMotion, signal, Storage, token } from "nsh";
import { Window } from "nsh/desktop";
import { duration } from "../ui/motion";

const storageKey = "talari.workspace";
const mainWindowId = "main";

/** The sidebar's width bounds, in points; it opens at theme.json's `sidebar-width`. */
export const sidebarWidths = { min: 200, ideal: token("sidebar-width"), max: 420 } as const;

const sidebar = signal(true);
const width = signal<number>(sidebarWidths.ideal);
// While it slides in or out: it is laid out (at 0 when hidden) though `sidebar` says otherwise.
const sliding = signal(false);
let slide = 0;
let focusSearch: (() => void) | null = null;
let focusComposer: (() => void) | null = null;
let searchWanted = false;

/**
 * Whether Talari is in front of the user (tracked where it is read): the active app on the desktops; on the web, a page
 * in sight, focused or not, as a page embedding it keeps the focus.
 */
export const inFront = () => (platform.os === "web" ? lifecycle() !== "background" : lifecycle() === "active");

/**
 * The user closed the main window: it hides as a Mac app's does, the app staying in the Dock and the conversations it
 * follows still followed, until the Dock, a notification or a command brings it back as it was.
 */
export function hideMainWindow() {
  const main = Window.get(mainWindowId);
  if (!main) return;
  // A window hidden in full screen leaves its empty space behind: out of it first.
  if (main.state()?.mode !== "fullScreen") return main.hide();
  const stop = main.on("modeChange", ({ mode }) => {
    if (mode === "fullScreen") return;
    stop();
    main.hide();
  });
  main.setMode("normal");
}

/** Brings the main window back to the front, shown again if the user closed it. */
export function showMainWindow() {
  Window.get(mainWindowId)?.focus();
}

/** Reads the layout the last launch left. */
export async function restoreLayout() {
  const saved = await Storage.getItem(storageKey).catch(() => null);
  const parsed = saved ? (JSON.parse(saved) as { sidebar?: boolean; width?: number }) : null;
  if (!parsed) return;
  batch(() => {
    if (typeof parsed.sidebar === "boolean") sidebar.set(parsed.sidebar);
    if (typeof parsed.width === "number") width.set(clampWidth(parsed.width));
  });
}

function saveLayout(shown = sidebar()) {
  void Storage.setItem(storageKey, JSON.stringify({ sidebar: shown, width: width() })).catch(() => {});
}

function clampWidth(value: number): number {
  return Math.round(Math.min(sidebarWidths.max, Math.max(sidebarWidths.min, value)));
}

export function sidebarShown(): boolean {
  return sidebar();
}

/** The sidebar takes part in the layout: shown, or sliding in or out. */
export function sidebarLaidOut(): boolean {
  return sidebar() || sliding();
}

/** The width the sidebar takes: the user's, or 0 while it is hidden. */
export function sidebarWidth(): number {
  return sidebar() ? width() : 0;
}

/** The width the sidebar's content keeps while it slides; null the rest of the time, when it follows the edge. */
export function sidebarSlidingWidth(): number | null {
  return sliding() ? width() : null;
}

/** The user dragged the sidebar's edge. */
export function resizeSidebar(next: number) {
  if (!sidebar()) return;
  width.set(clampWidth(next));
  saveLayout();
}

export function toggleSidebar() {
  const showing = !sidebar();
  const token = ++slide;
  const settle = () => {
    if (token === slide) sliding.set(false);
  };
  // The buttons the other pane's bar gains fade in once the title has mostly moved out of their way.
  const animate = () =>
    LayoutAnimation.configureNext(
      {
        // A spring with no bounce, as macOS moves its panes: most of the way in the first third, then it settles.
        duration: duration.slow,
        update: { type: "spring", springDamping: 1 },
        create: { type: "easeOut", property: "opacity", delay: duration.base / 2, duration: duration.base / 2 },
      },
      settle,
    );
  if (reduceMotion()) {
    batch(() => {
      sliding.set(false);
      sidebar.set(showing);
    });
  } else if (showing) {
    // Laid out at 0 first, then widened: the slide starts from the window's edge.
    sliding.set(true);
    requestAnimationFrame(() => {
      if (token !== slide) return;
      animate();
      sidebar.set(true);
    });
  } else {
    animate();
    batch(() => {
      sliding.set(true);
      sidebar.set(false);
    });
  }
  saveLayout(showing);
}

/** Focuses the sidebar's search, showing the sidebar first when it is hidden. */
export function searchConversations() {
  if (sidebar() && focusSearch) return focusSearch();
  if (!sidebar()) toggleSidebar();
  // After the frame that lays the sidebar out: a hidden field takes no focus.
  requestAnimationFrame(() => {
    if (focusSearch) focusSearch();
    else searchWanted = true;
  });
}

/** The sidebar's search field, while it shows: it takes a search asked for while the sidebar was hidden. */
export function provideSearchField(focus: () => void): () => void {
  focusSearch = focus;
  if (searchWanted) {
    searchWanted = false;
    focus();
  }
  return () => {
    if (focusSearch === focus) focusSearch = null;
  };
}

/** The composer, while the conversation shows: the shortcut and the menu bar's New Conversation focus it. */
export function provideComposer(focus: () => void): () => void {
  focusComposer = focus;
  return () => {
    if (focusComposer === focus) focusComposer = null;
  };
}

/** Puts the focus in the composer, once the window it is in shows. */
export function focusTheComposer() {
  requestAnimationFrame(() => focusComposer?.());
}
