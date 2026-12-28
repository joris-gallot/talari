import { platform } from "nsh";

/** A sidebar's ground: on macOS, a wash over the window's material (its `backdrop`), so the desktop shows through. */
export const sidebarSurface = platform.os === "macos" ? "bg-sidebar/10 dark:bg-sidebar/70" : "bg-sidebar";

/** What floats over the conversation: glass (Liquid Glass from macOS 26, a blur before), washed to keep its text legible. */
export const glassSurface = "glass backdrop-blur-xl bg-background/40 dark:bg-background/70";

/**
 * The window's chrome (its bar, the sidebar) over the window's ground: a plain blur, washed like glass. Liquid Glass
 * would draw rims along the panels' edges and go flat while the window is inactive.
 */
export const chromeSurface = "backdrop-blur-xl bg-background/40 dark:bg-background/70";

/** The chrome over the system's blur of the desktop: the wash alone, as a blur of its own would draw it opaque. */
export const clearChromeSurface = "bg-background/40 dark:bg-background/70";
