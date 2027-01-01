// Settings, Appearance: the theme (Talari's, the Hermes skin, or a Talari skin, added and removed here), light or dark,
// and the main window's background with its veil.
import { computed, effect, Image, platform, signal, Text, untracked, View } from "nsh";
import { SkinGround } from "../../components/Backdrop";
import { MoreSkinsDialog } from "../../components/MoreSkins";
import { chatAgentName } from "../../components/ProfilePickers";
import { agentSkin, shownSkin, skinScheme, talariSkinNow, themeTokens } from "../../store/appearance";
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
} from "../../store/backdrop";
import { chatAgent, chatOnline } from "../../store/chat";
import { type Appearance, currentPreferences, type ReplyStyle, setPreference, type ThemeSource } from "../../store/settings";
import { addSkinFromDrop, addSkinFromFile, addSkinFromLink, exportSkin, findSkin, isAddedSkin, removeSkin, skinList } from "../../store/skins";
import { checkSkinSkill, installSkinSkill, skinSkill } from "../../store/tools";
import { Button, ConfirmDialog, Dialog, Field, type FileDrop, MenuItem, PageColumn, Segmented, SettingsCell, SettingsDivider, SettingsGroup, SettingsNote, SettingsRow, Slider, Switch, themeSwatch, ThemeTiles } from "../../ui";

// The web keeps no files: a skin added lasts the visit, and no picture is kept.
const web = platform.os === "web";

const appearances: { value: Appearance; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const replyStyles: { value: ReplyStyle; label: string }[] = [
  { value: "plain", label: "Plain" },
  { value: "bubble", label: "Bubble" },
];

/** A theme's tile colors, from its tokens; a skin the user added is exported with `share` and removed with `askRemoval`. */
const themeOptions = (share: (id: string) => Promise<void>, askRemoval: (id: string) => void) => [
  { value: "talari" as ThemeSource, label: "Talari", detail: "Talari's own colors", swatch: themeSwatch(themeTokens("talari")) },
  { value: "hermes" as ThemeSource, label: "Hermes Skin", detail: agentSkin() ? `The ${agentSkin()!.name} skin` : "Hermes' stock skin", swatch: themeSwatch(themeTokens("hermes")) },
  ...skinList().map((skin) => {
    const value: ThemeSource = `skin:${skin.id}`;
    const ground = talariSkinNow(skin).background;
    const tokens = themeTokens(value);
    return {
      value,
      label: skin.name,
      detail: skin.description ?? `By ${skin.author ?? "its author"}`,
      swatch: themeSwatch(tokens),
      veil: ground?.veil ?? undefined,
      menu: isAddedSkin(skin.id) ? (
        <>
          <If when={!web}>
            <MenuItem label="Export Skin…" icon="file-down" onSelect={() => void share(skin.id)} />
          </If>
          <MenuItem label="Remove Skin…" icon="trash-2" destructive onSelect={() => askRemoval(skin.id)} />
        </>
      ) : undefined,
    };
  }),
];

/** A Talari skin's ground on its tile: kept while the skin has one, its moment followed (Talari's and Hermes' have none). */
function skinTileGround(value: ThemeSource) {
  if (!value.startsWith("skin:")) return undefined;
  const id = value.slice("skin:".length);
  const ground = computed(() => {
    const skin = findSkin(id);
    return skin ? talariSkinNow(skin).background : null;
  });
  return <If when={ground()}>{(background) => <SkinGround background={background()} paper={themeTokens(value).background} still onRefused={() => refuseSkinGround(id)} />}</If>;
}

/** What the Theme group's footnote says: whom Hermes Skin follows, and what was done to the skin shown. */
function skinNote(): string {
  const follows =
    "Hermes Skin follows the skin of the open conversation's agent; on Hermes' stock skin, Talari shows its own colors. Talari's skins change with the time of day, the season and what the agent is doing.";
  const moved = shownSkin()?.theme.adjusted.length ?? 0;
  if (!moved) return follows;
  return `${follows} ${moved === 1 ? "One of this skin's colors was" : `${moved} of this skin's colors were`} adjusted to stay readable.`;
}

export function AppearancePage() {
  return (
    <PageColumn>
      <ThemeGroup />
      <SettingsGroup>
        <SettingsRow
          label="Colors"
          detail={skinScheme() ? `This skin has ${skinScheme()} colors only, so Talari shows it ${skinScheme()}.` : web ? "System follows your computer's setting as it changes." : "System follows macOS as it changes, Auto included."}
        >
          <Segmented
            label="Appearance"
            options={appearances}
            value={currentPreferences().appearance}
            onChange={(value) => setPreference("appearance", value)}
            testID="setting-appearance"
          />
        </SettingsRow>
        <SettingsDivider />
        <SettingsRow label="Replies" detail="In a bubble, a reply stays readable over a busy background.">
          <Segmented
            label="Replies"
            options={replyStyles}
            value={currentPreferences().replyStyle}
            onChange={(value) => setPreference("replyStyle", value)}
            testID="setting-reply-style"
          />
        </SettingsRow>
      </SettingsGroup>
      {/* On the web the card only holds the veil over a skin's background. */}
      <If when={!web || skinGround()}>
        <BackdropGroup />
      </If>
    </PageColumn>
  );
}

/** The Talari Skins skill on the open conversation's agent: installed or updated from here, else said to be there. */
function SkinSkillAction() {
  effect(() => {
    const agent = chatAgent();
    if (chatOnline()) untracked(() => void checkSkinSkill(agent));
  });
  const skill = () => skinSkill(chatAgent());
  const offered = () => skill()?.standing === "missing" || skill()?.standing === "outdated";
  return (
    <>
      <If when={offered()}>
        <Button
          label={`${skill()?.standing === "outdated" ? "Update" : "Install"} on ${chatAgentName()}`}
          size="sm"
          variant="ghost"
          loading={!!skill()?.installing}
          onPress={() => void installSkinSkill(chatAgent())}
        />
      </If>
      <If when={skill()?.standing === "current"}>
        <Text class="text-sm text-muted-foreground">{`Installed on ${chatAgentName()}`}</Text>
      </If>
    </>
  );
}

/** Appearance's Theme card: the tiles, then the skins the user adds (a file picked or dropped, a link) and removes. */
function ThemeGroup() {
  // The skin added by the user that Remove asks about, `null` while it asks about none.
  const removing = signal<string | null>(null);
  const askRemoval = (id: string) => removing.set(id);
  const adding = signal(false);
  const error = signal<string | null>(null);
  const linking = signal(false);
  const browsing = signal(false);
  const add = async (reading: () => Promise<string | null>) => {
    adding.set(true);
    error.set(null);
    try {
      error.set(await reading());
    } finally {
      adding.set(false);
    }
  };
  const share = async (id: string) => {
    error.set(null);
    error.set(await exportSkin(id));
  };
  // The skin the user added that is picked, which its own row can export or remove.
  const picked = () => {
    const theme = currentPreferences().theme;
    return theme.startsWith("skin:") && isAddedSkin(theme.slice(5)) ? findSkin(theme.slice(5)) : null;
  };
  return (
    <>
      <SettingsGroup
        title="Theme"
        footnote={<SettingsNote error={error()}>{skinNote()}</SettingsNote>}
        onFileDrop={(drop: FileDrop) => void add(() => addSkinFromDrop(drop))}
        testID="setting-theme-group"
      >
        <View class="p-3">
          <ThemeTiles label="Theme" options={themeOptions(share, askRemoval)} ground={skinTileGround} value={currentPreferences().theme} onChange={(value) => setPreference("theme", value)} testID="setting-theme" />
        </View>
        <If when={picked()}>
          {(skin) => (
            <>
              <SettingsDivider />
              <SettingsRow label={skin().name} detail={`${skin().author ? `By ${skin().author}, added` : "Added"} ${web ? "for this visit" : "on this Mac"}.`}>
                <View class="flex-row items-center gap-2">
                  <If when={!web}>
                    <Button label="Export…" name={`Export ${skin().name}`} size="sm" variant="ghost" disabled={adding()} onPress={() => void share(skin().id)} />
                  </If>
                  <Button label="Remove" size="sm" variant="ghost" disabled={adding()} onPress={() => askRemoval(skin().id)} />
                </View>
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
        <If when={!web}>
          <SettingsDivider />
          <SettingsRow label="Shared skins" detail="Skins people share on talari.dev, each added in one press.">
            <Button label="More Skins…" size="sm" variant="ghost" onPress={() => browsing.set(true)} />
          </SettingsRow>
        </If>
        <SettingsDivider />
        <SettingsRow label="Skins by Hermes" detail="An agent with the Talari Skins skill writes skins when asked, in a reply to apply or save." error={skinSkill(chatAgent())?.error ?? null}>
          <SkinSkillAction />
        </SettingsRow>
      </SettingsGroup>
      <LinkDialog open={linking()} onClose={() => linking.set(false)} onAdded={() => error.set(null)} />
      <MoreSkinsDialog open={browsing()} onClose={() => browsing.set(false)} />
      <ConfirmDialog
        open={removing() !== null}
        title={`Remove ${findSkin(removing() ?? "")?.name ?? "this skin"}?`}
        description={`${web ? "" : "Its file and pictures leave this Mac. "}Picked, Talari's colors come back.`}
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
        ? `This skin cannot draw its background ${web ? "in this browser" : "on this Mac"}: its color shows instead.`
        : null);
  return (
    <SettingsGroup title="Background" footnote={failure() ? <SettingsNote tone="destructive">{failure()}</SettingsNote> : undefined} testID="setting-backdrop">
      <If when={!web}>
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
        <If when={backdropSource()}>
          <SettingsDivider />
          <SettingsCell>
            <Switch
              label="Dots"
              detail="The picture drawn as dots, fading into the theme's background under the conversation."
              checked={currentPreferences().backdropDots}
              onChange={(on) => setPreference("backdropDots", on)}
              testID="setting-backdrop-dots"
            />
          </SettingsCell>
        </If>
      </If>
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
        <If when={!web}>
          <SettingsDivider />
        </If>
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
