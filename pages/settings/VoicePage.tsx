// Settings, Voice: the language dictation hears, replies read aloud as they end, and where each agent's voice is picked.
import { locale, localeSettings, platform } from "nsh";
import { openAgents, showAgentSection, shownAgent } from "../../store/agents";
import { connectionSettings } from "../../store/connection";
import { automaticLanguage, dictationAvailable, dictationLanguageChoices, dictationLanguageName } from "../../store/dictation";
import { profileList } from "../../store/profiles";
import { currentPreferences, setPreference } from "../../store/settings";
import { shortcutLabelOf } from "../../store/shortcuts";
import { Button, PageColumn, Select, SettingsCell, SettingsDivider, SettingsGroup, SettingsNote, SettingsRow, Switch } from "../../ui";

export function VoicePage() {
  const choices = () => dictationLanguageChoices(locale(), localeSettings().languages);
  const chosen = () => currentPreferences().dictationLanguage;
  return (
    <PageColumn>
      <SettingsGroup
        title="Dictation"
        footnote={dictationAvailable() ? undefined : <SettingsNote>{platform.os === "web" ? "Dictation is in the Mac app." : "Dictation is not available in this build of Talari."}</SettingsNote>}
      >
        <SettingsRow label="Language" detail={`The language you speak when you dictate a message${shortcutLabelOf("dictate") ? ` (${shortcutLabelOf("dictate")})` : ""}. Automatic is your Mac's.`}>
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
          {/* The web demo's agents have no voice. */}
          <If when={platform.os !== "web"}>
            <SettingsCell>
              <Switch
                label="Read replies aloud"
                detail="Each reply in the open conversation is read by its agent's voice as it ends."
                checked={currentPreferences().readReplies}
                onChange={(on) => setPreference("readReplies", on)}
                testID="setting-read-replies"
              />
            </SettingsCell>
            <SettingsDivider />
          </If>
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
