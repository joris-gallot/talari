// The app shell: one window, the connect page until a gateway accepted us, then the workspace; on the web, the demo.
import { mount, platform, View } from "nsh";
import { Application, Window } from "nsh/desktop";
import { setAppMenu } from "./menu";
import { AgentsWindow } from "./pages/AgentsWindow";
import { ConnectPage } from "./pages/ConnectPage";
import { SettingsWindow } from "./pages/SettingsWindow";
import { WorkspacePage } from "./pages/WorkspacePage";
import { watchActivity } from "./store/activity";
import { watchAppearance } from "./store/appearance";
import { restoreCaptureMode, windowGlass } from "./store/backdrop";
import { watchDesktopTools } from "./store/desktop-ui";
import { bridgeReady, watchBridge } from "./store/bridge";
import { connectionSettings, connectionState, restoreConnection } from "./store/connection";
import { watchInbox } from "./store/inbox";
import { watchAttention } from "./store/notifications";
import { watchQuickAccess } from "./store/quickaccess";
import { restorePreferences } from "./store/settings";
import { restoreShortcuts } from "./store/shortcuts";
import { restoreSkins, watchSkinClock } from "./store/skins";
import { watchReplies } from "./store/speech";
import { watchSubagents } from "./store/subagents";
import { watchEventLog } from "./store/eventlog";
import { watchRequestLog } from "./store/requestlog";
import { watchStir } from "./store/stir";
import { watchForUpdates } from "./store/updates";
import { hideMainWindow, restoreLayout, showMainWindow } from "./store/workspace";
import { LoadingSpinner } from "./ui";

function App() {
  watchAppearance();
  watchSkinClock();
  watchStir();
  void watchEventLog();
  void watchRequestLog();
  watchActivity();
  watchAttention();
  watchReplies();
  watchSubagents();
  watchDesktopTools();
  watchInbox();
  return (
    <View class="flex-1">
      <If when={connectionState().kind !== "loading"} else={<View class="flex-1 items-center justify-center bg-background"><LoadingSpinner label="Loading" /></View>}>
        <If when={connectionSettings()} else={<ConnectPage />}>
          <WorkspacePage />
        </If>
      </If>
      <SettingsWindow />
      <AgentsWindow />
    </View>
  );
}

// On the web, Talari is its own demo: a gateway played in the page, and none of what only a Mac app does.
const web = platform.os === "web";

setAppMenu();
void restoreLayout();
const preferencesRestored = restorePreferences();
if (web) {
  // After the saved preferences, so the theme the page launched the demo with is not overwritten by them.
  void preferencesRestored.then(watchBridge);
  void import("./demo/start").then(({ startDemo }) => startDemo()).then(bridgeReady);
} else void restoreConnection();
void restoreSkins();
void restoreShortcuts();
void restoreCaptureMode();
if (!web) {
  watchForUpdates();
  watchQuickAccess();
}
Application.on("reopen", showMainWindow);

mount(() => (
  <Window id="main" closeOnPress={false} onClosePress={hideMainWindow} transparent={windowGlass()}>
    <App />
  </Window>
));
