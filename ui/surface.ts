import { platform } from "nsh";

/** A sidebar's ground: on macOS, a wash over the window's material (its `backdrop`), so the desktop shows through. */
export const sidebarSurface = platform.os === "macos" ? "bg-sidebar/10 dark:bg-sidebar/70" : "bg-sidebar";

/** What floats over the conversation: glass (Liquid Glass from macOS 26, a blur before), washed to keep its text legible. */
export const glassSurface = "glass backdrop-blur-xl bg-background/40 dark:bg-background/70";
