// The Settings window (DESIGN.md, Settings): its pages in a sidebar, each an inset-grouped form.
import { effect, Image, type JSX, keymap, locale, localeSettings, type NotificationPermission, Scroll, signal, Text, untracked, View } from "nsh";
import { Window } from "nsh/desktop";
import { ConnectionStatus } from "../components/ConnectionStatus";
import { openAgents, showAgentSection, showSkillsTab, shownAgent } from "../store/agents";
import { SkinGround } from "../components/Backdrop";
import { agentSkin, shownSkin, skinScheme, talariSkinNow, themeTokens } from "../store/appearance";
import {
  backdropSource,
  backdropUnreadable,
  chooseBackdrop,
  chromePercent,
  glassAvailable,
  refuseSkinGround,
  removeBackdrop,
  setChrome,
  setVeil,
  skinGround,
  skinGroundRefused,
  veilPercent,
  windowGlass,
} from "../store/backdrop";
import { addSkinFromDrop, addSkinFromFile, addSkinFromLink, findSkin, isAddedSkin, removeSkin, skinList } from "../store/skins";
import { connectFailure, connectionSettings, disconnect, missingToken, replaceToken } from "../store/connection";
import { automaticLanguage, dictationAvailable, dictationLanguageChoices, dictationLanguageName } from "../store/dictation";
import { allowNotifications, notifyPermission } from "../store/notifications";
import { openAtLogin, readOpenAtLogin, setOpenAtLogin, shortcutChoices, shortcutLabel, shortcutRefused } from "../store/quickaccess";
import { profileList } from "../store/profiles";
import {
  type Appearance,
  closeSettings,
  currentPreferences,
  type SettingsPage,
  setPreference,
  type ThemeSource,
  settingsPage,
  settingsShown,
  settingsWindowId,
  showSettingsPage,
} from "../store/settings";
import {
  Button,
  ConfirmDialog,
  Dialog,
  Field,
  type FileDrop,
  type IconName,
  MenuItem,
  SettingsCell,
  SettingsDivider,
  SettingsGroup,
  SettingsNavRow,
  SettingsNote,
  SettingsRow,
  Segmented,
  Select,
  sidebarSurface,
  Slider,
  Switch,
  themeSwatch,
  ThemeTiles,
  WindowBar,
} from "../ui";

const pages: { id: SettingsPage; label: string; icon: IconName }[] = [
  { id: "general", label: "General", icon: "settings" },
  { id: "appearance", label: "Appearance", icon: "palette" },
  { id: "notifications", label: "Notifications", icon: "bell" },
  { id: "voice", label: "Voice", icon: "mic" },
  { id: "gateway", label: "Gateway", icon: "server" },
];

const pageLabel: Record<SettingsPage, string> = { general: "General", appearance: "Appearance", notifications: "Notifications", voice: "Voice", gateway: "Gateway" };

const appearances: { value: Appearance; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/** A theme's tile colors, from its tokens. */
const themeOptions = () => [
  { value: "talari" as ThemeSource, label: "Talari", detail: "Talari's own colors", swatch: themeSwatch(themeTokens("talari")) },
  { value: "hermes" as ThemeSource, label: "Hermes Skin", detail: agentSkin() ? `The ${agentSkin()!.name} skin` : "Hermes' stock skin", swatch: themeSwatch(themeTokens("hermes")) },
  ...skinList().map((skin) => {
    const value: ThemeSource = `skin:${skin.id}`;
    const ground = talariSkinNow(skin).background;
    return {
      value,
      label: skin.name,
      detail: skin.description ?? `By ${skin.author ?? "its author"}`,
      swatch: themeSwatch(themeTokens(value)),
      ground: ground ? <SkinGround background={ground} still onRefused={() => refuseSkinGround(skin.id)} /> : undefined,
      veil: ground?.veil ?? undefined,
      menu: isAddedSkin(skin.id) ? <MenuItem label="Remove Skin…" icon="trash-2" destructive onSelect={() => askRemoval(skin.id)} /> : undefined,
    };
  }),
];

/** What the Theme group's footnote says: whom Hermes Skin follows, and what was done to the skin shown. */
function skinNote(): string {
  const follows =
    "Hermes Skin follows the skin of the open conversation's agent; on Hermes' stock skin, Talari shows its own colors. Talari's skins change with the time of day, the season and what the agent is doing.";
  const moved = shownSkin()?.theme.adjusted.length ?? 0;
  if (!moved) return follows;
  return `${follows} ${moved === 1 ? "One of this skin's colors was" : `${moved} of this skin's colors were`} adjusted to stay readable.`;
}

export function SettingsWindow() {
  // Bumped each time the window takes the focus: what the system decides may have changed meanwhile.
  const focused = signal(0);
  return (
    <Window
      id={settingsWindowId}
      open={settingsShown()}
      onOpenChange={({ open }) => {
        if (!open) closeSettings();
      }}
      onFocusChange={({ focused: on }) => {
        if (on) focused.set(focused() + 1);
      }}
      title="Settings"
      parent="main"
      defaultPosition="parentCenter"
      defaultSize={{ width: 800, height: 540 }}
      titleBar={{ style: "hidden", height: 44 }}
      resizable={false}
      minimizable={false}
      maximizable={false}
      closeOnEscape
      backdrop="sidebar"
    >
      <View class="flex-1 flex-row">
        <View class={`w-50 ${sidebarSurface}`}>
          <WindowBar surface="sidebar" />
          <View class="gap-0.5 px-2 pt-1" role="list">
            <Each of={pages}>
              {(page) => (
                <SettingsNavRow
                  icon={page().icon}
                  label={page().label}
                  selected={settingsPage() === page().id}
                  onPress={() => showSettingsPage(page().id)}
                />
              )}
            </Each>
          </View>
          <If when={connectionSettings() && profileList().length}>
            <View class="px-2 pt-4" role="list">
              <SettingsNavRow
                icon="users"
                label="Agents"
                selected={false}
                opensWindow={`Agent Settings  ${keymap.label("shift+mod+a")}`}
                onPress={() => openAgents()}
              />
            </View>
          </If>
        </View>
        <View class="flex-1 border-l border-sidebar-border bg-background">
          <WindowBar>
            <Text role="header" class="px-2 text-sm font-semibold text-foreground">
              {pageLabel[settingsPage()]}
            </Text>
          </WindowBar>
          {/* Each page scrolls on its own, so a page picked opens at its top. */}
          <If when={settingsPage() !== "general"} else={<GeneralPage focused={focused()} />}>
          <If
            when={settingsPage() === "appearance"}
            else={
              <If
                when={settingsPage() === "gateway"}
                else={
                  <If when={settingsPage() === "voice"} else={<NotificationsPage focused={focused()} />}>
                    <VoicePage />
                  </If>
                }
              >
                <GatewayPage />
              </If>
            }
          >
            <AppearancePage />
          </If>
          </If>
        </View>
      </View>
    </Window>
  );
}

function PageColumn(props: { children?: JSX.Element }) {
  return (
    <Scroll class="flex-1" contentClass="items-center px-6 pb-6 pt-2">
      <View class="w-full max-w-140 gap-6">{props.children}</View>
    </Scroll>
  );
}

// The skin added by the user that Remove asks about, `null` while it asks about none.
const removing = signal<string | null>(null);
const askRemoval = (id: string) => removing.set(id);

const shortcutOff = "off";

/** General: Talari from any app (its menu bar icon and shortcut), and opening at login. */
function GeneralPage(props: { focused: number }) {
  // Read again as the window comes back, from System Settings for one.
  effect(() => {
    void props.focused;
    untracked(() => void readOpenAtLogin());
  });
  const shortcut = () => currentPreferences().shortcut;
  const choices = [
    { value: shortcutOff, title: "Off" },
    ...shortcutChoices.map((keys) => ({ value: keys, title: shortcutLabel(keys) })),
  ];
  const login = () => openAtLogin();
  return (
    <PageColumn>
      <SettingsGroup
        title="Quick Access"
        footnote={
          <If when={shortcutRefused()}>
            {(keys) => <SettingsNote tone="destructive">{`Another app uses ${shortcutLabel(keys())}: pick another one.`}</SettingsNote>}
          </If>
        }
        testID="setting-quick-access"
      >
        <SettingsCell>
          <Switch
            label="Show in menu bar"
            detail="Start a conversation, open the Inbox or a conversation waiting on you, from Talari's icon."
            checked={currentPreferences().menuBar}
            onChange={(on) => setPreference("menuBar", on)}
            testID="setting-menu-bar"
          />
        </SettingsCell>
        <SettingsDivider />
        <SettingsRow label="Keyboard shortcut" detail="Brings Talari forward on a new conversation, from any app. Press it again to hide Talari.">
          <Select
            label="Keyboard shortcut"
            value={shortcut() ?? shortcutOff}
            valueTitle={shortcut() && !(shortcutChoices as readonly string[]).includes(shortcut()!) ? shortcutLabel(shortcut()!) : undefined}
            options={choices}
            onChange={(value) => setPreference("shortcut", value === shortcutOff ? null : value)}
            testID="setting-shortcut"
          />
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup
        title="Startup"
        footnote={
          login().error ? (
            <SettingsNote tone="destructive">{login().error!}</SettingsNote>
          ) : login().state === "unavailable" ? (
            <SettingsNote>This build of Talari cannot open at login.</SettingsNote>
          ) : undefined
        }
      >
        <SettingsCell>
          <Switch
            label="Open at login"
            detail="Talari opens when you log in to your Mac."
            checked={login().on}
            disabled={login().state !== "ready"}
            onChange={(on) => void setOpenAtLogin(on)}
            testID="setting-open-at-login"
          />
        </SettingsCell>
      </SettingsGroup>
    </PageColumn>
  );
}

function AppearancePage() {
  return (
    <PageColumn>
      <ThemeGroup />
      <SettingsGroup>
        <SettingsRow
          label="Colors"
          detail={skinScheme() ? `This skin has ${skinScheme()} colors only, so Talari shows it ${skinScheme()}.` : "System follows macOS as it changes, Auto included."}
        >
          <Segmented
            label="Appearance"
            options={appearances}
            value={currentPreferences().appearance}
            onChange={(value) => setPreference("appearance", value)}
            testID="setting-appearance"
          />
        </SettingsRow>
      </SettingsGroup>
      <BackdropGroup />
    </PageColumn>
  );
}

/** Voice: the language dictation hears, and where each agent's voice is picked. */
function VoicePage() {
  const choices = () => dictationLanguageChoices(locale(), localeSettings().languages);
  const chosen = () => currentPreferences().dictationLanguage;
  return (
    <PageColumn>
      <SettingsGroup
        title="Dictation"
        footnote={dictationAvailable() ? undefined : <SettingsNote>Dictation is not available in this build of Talari.</SettingsNote>}
      >
        <SettingsRow label="Language" detail="The language you speak when you dictate a message (⇧⌘D). Automatic is your Mac's.">
          <Select
            label="Dictation language"
            value={chosen() ?? automaticLanguage}
            valueTitle={chosen() ? dictationLanguageName(chosen()!) : undefined}
            options={choices()}
            onChange={(value) => setPreference("dictationLanguage", value === automaticLanguage ? null : value)}
            testID="setting-dictation-language"
          />
        </SettingsRow>
      </SettingsGroup>
      <If when={connectionSettings() && profileList().length}>
        <SettingsGroup title="Reading Aloud">
          <SettingsRow label="Voices" detail="Each agent reads its replies with its own voice, picked in Agent Settings, General.">
            <Button label="Agent Settings" size="sm" onPress={() => openAgentVoice()} />
          </SettingsRow>
        </SettingsGroup>
      </If>
    </PageColumn>
  );
}

// Agent Settings, on the General section of the agent it shows, where its voice is picked.
function openAgentVoice() {
  const agent = shownAgent();
  if (agent) showAgentSection(agent, "general");
  openAgents();
}

// Agent Settings, on the Skills section of the agent it shows, where the talari-skins skill installs.
function installSkill() {
  const agent = shownAgent();
  if (!agent) return;
  showAgentSection(agent, "skills");
  showSkillsTab("installed");
  openAgents();
}

/** Appearance's Theme card: the tiles, then the skins the user adds (a file picked or dropped, a link) and removes. */
function ThemeGroup() {
  const adding = signal(false);
  const error = signal<string | null>(null);
  const linking = signal(false);
  const add = async (reading: () => Promise<string | null>) => {
    adding.set(true);
    error.set(null);
    try {
      error.set(await reading());
    } finally {
      adding.set(false);
    }
  };
  // The skin the user added that is picked, which its own row can remove.
  const picked = () => {
    const theme = currentPreferences().theme;
    return theme.startsWith("skin:") && isAddedSkin(theme.slice(5)) ? findSkin(theme.slice(5)) : null;
  };
  return (
    <>
      <SettingsGroup
        title="Theme"
        footnote={error() ? <SettingsNote tone="destructive">{error()}</SettingsNote> : <SettingsNote>{skinNote()}</SettingsNote>}
        onFileDrop={(drop: FileDrop) => void add(() => addSkinFromDrop(drop))}
        testID="setting-theme-group"
      >
        <View class="p-3">
          <ThemeTiles label="Theme" options={themeOptions()} value={currentPreferences().theme} onChange={(value) => setPreference("theme", value)} testID="setting-theme" />
        </View>
        <If when={picked()}>
          {(skin) => (
            <>
              <SettingsDivider />
              <SettingsRow label={skin().name} detail={`${skin().author ? `By ${skin().author}, added` : "Added"} on this Mac.`}>
                <Button label="Remove" size="sm" variant="ghost" disabled={adding()} onPress={() => askRemoval(skin().id)} />
              </SettingsRow>
            </>
          )}
        </If>
        <SettingsDivider />
        <SettingsRow label="Skins" detail="A .talari-skin file, picked, dropped here or linked.">
          <View class="flex-row items-center gap-2">
            <Button label="Add from Link" size="sm" variant="ghost" disabled={adding()} onPress={() => linking.set(true)} />
            <Button label="Add Skin" size="sm" loading={adding()} onPress={() => void add(addSkinFromFile)} />
          </View>
        </SettingsRow>
        <SettingsDivider />
        <SettingsRow label="Skins by Hermes" detail="An agent with the Talari Skins skill writes skins when asked, in a reply to apply or save.">
          <Button label="Install Skill…" size="sm" variant="ghost" disabled={!shownAgent()} onPress={installSkill} />
        </SettingsRow>
      </SettingsGroup>
      <LinkDialog open={linking()} onClose={() => linking.set(false)} onAdded={() => error.set(null)} />
      <ConfirmDialog
        open={removing() !== null}
        title={`Remove ${findSkin(removing() ?? "")?.name ?? "this skin"}?`}
        description="Its file and pictures leave this Mac. Picked, Talari's colors come back."
        confirmLabel="Remove"
        onConfirm={() => removeSkin(removing()!)}
        onClose={() => removing.set(null)}
        testID="remove-skin"
      />
    </>
  );
}

/** Asks for the https link of a skin and adds it: it stays while the skin downloads, says why one is refused, and closes once it is added. */
function LinkDialog(props: { open: boolean; onClose: () => void; onAdded: () => void }) {
  const link = signal("");
  const busy = signal(false);
  const error = signal<string | null>(null);
  const close = () => {
    error.set(null);
    props.onClose();
  };
  const submit = async () => {
    if (!link().trim() || busy()) return;
    busy.set(true);
    try {
      error.set(await addSkinFromLink(link()));
    } finally {
      busy.set(false);
    }
    if (error()) return;
    link.set("");
    props.onAdded();
    close();
  };
  return (
    <Dialog
      open={props.open}
      title="Add a Skin from a Link"
      description="The https link of a .talari-skin file."
      onClose={close}
      testID="skin-link"
      actions={
        <>
          <Button label="Cancel" variant="ghost" onPress={close} />
          <Button label="Add" loading={busy()} disabled={!link().trim()} onPress={() => void submit()} />
        </>
      }
    >
      <Field
        label="Link"
        value={link()}
        onChange={(value) => {
          link.set(value);
          error.set(null);
        }}
        error={error()}
        placeholder="https://"
        keyboardType="url"
        onSubmit={() => void submit()}
        testID="skin-link-field"
      />
    </Dialog>
  );
}

/** Appearance's Background card: the main window's picture, and the veil over it and the sidebar and bar's wash once there is one. */
function BackdropGroup() {
  const choosing = signal(false);
  const error = signal<string | null>(null);
  const choose = async () => {
    choosing.set(true);
    error.set(null);
    try {
      error.set(await chooseBackdrop());
    } finally {
      choosing.set(false);
    }
  };
  const failure = () =>
    error() ??
    (backdropUnreadable()
      ? "Talari could not read the picture: choose another one."
      : skinGroundRefused()
        ? "This skin cannot draw its background on this Mac: its color shows instead."
        : null);
  return (
    <SettingsGroup title="Background" footnote={failure() ? <SettingsNote tone="destructive">{failure()}</SettingsNote> : undefined} testID="setting-backdrop">
      <SettingsCell>
        <View class="flex-row items-center gap-3 py-1">
          <View class="h-10 w-16 overflow-hidden rounded-md border border-foreground/10 bg-background">
            <If when={backdropSource()}>{(src) => <Image src={src()} class="absolute inset-0" style={{ objectFit: "cover" }} />}</If>
          </View>
          <View class="min-w-0 flex-1 gap-0.5">
            <Text class="text-sm text-popover-foreground">Picture</Text>
            <Text class="text-xs text-muted-foreground">
              {!backdropSource() && skinGround() ? "The skin's background shows; a picture takes its place." : "Behind the conversations. It stays on this Mac."}
            </Text>
          </View>
          <View class="flex-row items-center gap-2">
            <If when={!choosing() && backdropSource()}>
              <Button
                label="Remove"
                size="sm"
                variant="ghost"
                onPress={() => {
                  error.set(null);
                  removeBackdrop();
                }}
              />
            </If>
            <Button label="Choose Image" size="sm" loading={choosing()} onPress={() => void choose()} />
          </View>
        </View>
      </SettingsCell>
      <If when={glassAvailable}>
        <SettingsDivider />
        <SettingsCell>
          <Switch
            label="Frosted Glass"
            detail={backdropSource() || skinGround() ? "The picture or the skin's background covers the window." : "The desktop shows through the window, blurred."}
            checked={currentPreferences().glass}
            disabled={!!(backdropSource() || skinGround())}
            onChange={(on) => setPreference("glass", on)}
            testID="setting-glass"
          />
        </SettingsCell>
      </If>
      <If when={backdropSource() || skinGround() || windowGlass()}>
        <SettingsDivider />
        <SettingsRow label="Veil" detail="How much of the theme's background covers it.">
          <Slider
            label="Veil"
            value={veilPercent()}
            min={0}
            max={90}
            step={5}
            format={(value) => `${value}%`}
            onChange={setVeil}
            testID="setting-veil"
          />
        </SettingsRow>
        <SettingsDivider />
        <SettingsRow label="Sidebar and Bar" detail="How much of the theme's background covers them: at 0% they match the conversation.">
          <Slider
            label="Sidebar and Bar"
            value={chromePercent()}
            min={0}
            max={90}
            step={5}
            format={(value) => `${value}%`}
            onChange={setChrome}
            testID="setting-chrome"
          />
        </SettingsRow>
      </If>
    </SettingsGroup>
  );
}

const permissionNote: Record<NotificationPermission, string> = {
  granted: "Notifications show while Talari is not the active app. How they look is set in System Settings, Notifications.",
  default: "Talari asks macOS whether it may notify after your first message, or now.",
  denied: "macOS does not let Talari notify: allow it in System Settings, Notifications. Chimes still play.",
  unavailable: "This build of Talari cannot show notifications: the installed app can. Chimes still play.",
};

function NotificationsPage(props: { focused: number }) {
  const permission = signal<NotificationPermission | null>(null);
  const read = () => void notifyPermission().then((value) => permission.set(value));
  // Read again as the window comes back, from System Settings for one.
  effect(() => {
    void props.focused;
    untracked(read);
  });
  return (
    <PageColumn>
      <SettingsGroup title="Sounds">
        <SettingsCell>
          <Switch
            label="Play sounds"
            detail="A chime when a conversation you are not looking at needs you or ends a turn."
            checked={currentPreferences().sounds}
            onChange={(on) => setPreference("sounds", on)}
            testID="setting-sounds"
          />
        </SettingsCell>
      </SettingsGroup>
      <SettingsGroup
        title="Notify me"
        footnote={
          <If when={permission()}>
            {(value) => (
              <View class="flex-row items-center gap-3">
                <View class="min-w-0 flex-1">
                  <SettingsNote>{permissionNote[value()]}</SettingsNote>
                </View>
                <If when={value() === "default"}>
                  <Button label="Allow Notifications" size="sm" onPress={() => void allowNotifications().then((next) => permission.set(next))} />
                </If>
              </View>
            )}
          </If>
        }
      >
        <SettingsCell>
          <Switch
            label="When an agent needs you"
            detail="It asks to run a command, or asks you a question."
            checked={currentPreferences().needsYou}
            onChange={(on) => setPreference("needsYou", on)}
            testID="setting-needs-you"
          />
        </SettingsCell>
        <SettingsDivider />
        <SettingsCell>
          <Switch
            label="When a reply is ready"
            detail="A turn ends, or fails."
            checked={currentPreferences().replies}
            onChange={(on) => setPreference("replies", on)}
            testID="setting-replies"
          />
        </SettingsCell>
      </SettingsGroup>
    </PageColumn>
  );
}

function GatewayPage() {
  const token = signal("");
  const disconnecting = signal(false);
  const busy = signal(false);
  const error = signal<string | null>(null);
  const saved = signal(false);

  const save = async () => {
    saved.set(false);
    if (!token().trim()) return error.set(missingToken);
    error.set(null);
    busy.set(true);
    try {
      await replaceToken(token().trim());
      token.set("");
      saved.set(true);
    } catch (failure) {
      error.set(connectFailure(failure).message);
    } finally {
      busy.set(false);
    }
  };

  return (
    <PageColumn>
      <SettingsGroup title="Connection">
        <SettingsRow label="Address">
          <Text class="font-mono text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
            {connectionSettings()?.origin ?? ""}
          </Text>
        </SettingsRow>
        <SettingsDivider />
        <SettingsRow label="Status">
          <View class="flex-row items-center gap-2">
            <ConnectionStatus />
          </View>
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup
        title="Session token"
        footnote={<SettingsNote>Talari keeps it in your keychain. The gateway checks a new one before it replaces the old.</SettingsNote>}
      >
        <SettingsCell>
          <View class="gap-3 py-1">
            <Field
              label="New token"
              value={token()}
              onChange={(value) => {
                token.set(value);
                error.set(null);
                saved.set(false);
              }}
              error={error()}
              help="On the server: cat ~/.hermes/webapp/session-token"
              copy={{ text: "cat ~/.hermes/webapp/session-token", label: "Copy the command" }}
              masked
              returnKeyType="done"
              onSubmit={() => void save()}
            />
            <View class="flex-row items-center justify-end gap-2">
              <If when={saved()}>
                <Text class="text-xs text-muted-foreground" accessibilityLiveRegion="polite">
                  Saved
                </Text>
              </If>
              <Button label={busy() ? "Checking" : "Save Token"} loading={busy()} onPress={() => void save()} />
            </View>
          </View>
        </SettingsCell>
      </SettingsGroup>
      <SettingsGroup>
        <SettingsRow label="Disconnect" detail="Forgets this gateway and its token, and goes back to the connect screen.">
          <Button
            label="Disconnect"
            variant="danger"
            onPress={() => disconnecting.set(true)}
          />
        </SettingsRow>
      </SettingsGroup>
      <ConfirmDialog
        open={disconnecting()}
        title="Disconnect from this gateway?"
        description="Talari forgets its address and its token. To connect again, you will need the session token from the gateway."
        confirmLabel="Disconnect"
        onConfirm={() => {
          closeSettings();
          void disconnect();
        }}
        onClose={() => disconnecting.set(false)}
        testID="disconnect-dialog"
      />
    </PageColumn>
  );
}
