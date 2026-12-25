// The app shell: one window, the connect page until a gateway accepted us, then the workspace.
import { mount, View } from "nsh";
import { Window } from "nsh/desktop";
import { setAppMenu } from "./menu";
import { ConnectPage } from "./pages/ConnectPage";
import { SettingsWindow } from "./pages/SettingsWindow";
import { WorkspacePage } from "./pages/WorkspacePage";
import { watchActivity } from "./store/activity";
import { connectionSettings, connectionState, restoreConnection } from "./store/connection";
import { watchAttention } from "./store/notifications";
import { restorePreferences } from "./store/settings";
import { watchForUpdates } from "./store/updates";
import { restoreLayout } from "./store/workspace";
import { Spinner } from "./ui";

function App() {
  watchActivity();
  watchAttention();
  return (
    <View class="flex-1 bg-background">
      <If when={connectionState().kind !== "loading"} else={<View class="flex-1 items-center justify-center"><Spinner /></View>}>
        <If when={connectionSettings()} else={<ConnectPage />}>
          <WorkspacePage />
        </If>
      </If>
      <SettingsWindow />
    </View>
  );
}

setAppMenu();
void restoreLayout();
void restorePreferences();
void restoreConnection();
watchForUpdates();

mount(() => (
  <Window id="main">
    <App />
  </Window>
));
