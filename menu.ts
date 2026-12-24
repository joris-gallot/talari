// The menu bar, laid out as a Mac app's (DESIGN.md, App menu and updates).
import { openUrl } from "nsh";
import { Menu, type MenuItem } from "nsh/desktop";
import { checkForUpdates } from "./store/updates";

const repository = "https://github.com/joris-gallot/talari";
const separator: MenuItem = { type: "separator" };

export function setAppMenu(): void {
  Menu.setApplicationMenu([
    {
      label: "Talari",
      submenu: [
        { role: "about" },
        { label: "Check for Updates…", onSelect: checkForUpdates },
        separator,
        { role: "hide" },
        { role: "hideOthers" },
        { role: "showAll" },
        separator,
        { role: "quit" },
      ],
    },
    {
      label: "Edit",
      submenu: [{ role: "undo" }, { role: "redo" }, separator, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }],
    },
    { label: "View", submenu: [{ role: "toggleFullScreen" }] },
    { label: "Window", submenu: [{ role: "minimize" }, { role: "zoom" }, separator, { role: "close" }] },
    {
      label: "Help",
      submenu: [
        { label: "Talari on GitHub", onSelect: () => void openUrl(repository) },
        { label: "Report an Issue", onSelect: () => void openUrl(`${repository}/issues/new`) },
      ],
    },
  ]);
}
