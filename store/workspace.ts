// The workspace's layout commands, shared by its buttons, its shortcuts and the menu bar.
import { LayoutAnimation, signal } from "nsh";

const sidebar = signal(true);
let focusSearch: (() => void) | null = null;
let searchWanted = false;

export function sidebarShown(): boolean {
  return sidebar();
}

export function toggleSidebar() {
  LayoutAnimation.configureNext({ duration: 240 });
  sidebar.update((shown) => !shown);
}

/** Focuses the sidebar's search, showing the sidebar first when it is hidden. */
export function searchConversations() {
  if (focusSearch) return focusSearch();
  searchWanted = true;
  if (!sidebar()) toggleSidebar();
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
