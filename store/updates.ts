// New versions of the app, from its GitHub releases, in NSH's update window.
import { promptForUpdate } from "nsh/updater";

const day = 24 * 60 * 60 * 1000;

/** Check for Updates…: the user hears every outcome, up to date and failures included. */
export function checkForUpdates(): void {
  void promptForUpdate();
}

/** Quiet checks at startup and once a day: the window shows only for a newer version the user did not skip. */
export function watchForUpdates(): void {
  void promptForUpdate({ quiet: true });
  setInterval(() => void promptForUpdate({ quiet: true }), day);
}
