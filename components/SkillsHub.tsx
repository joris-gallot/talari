// Agent Settings' Skills, Hub tab (DESIGN.md, Agent Settings): Hermes' skills hub for the agent shown, browsed,
// searched, a skill's details and scan, installed and removed.
import { computed, Scroll, signal, Text, untracked, View } from "nsh";
import { byCategory, categoryTitle, hubOrigin, type HubScan, type HubSkill, matchingHubSkills } from "../gateway/hub";
import {
  hubDetail,
  hubJob,
  hubQuery,
  hubSearch,
  hubShelf,
  installHubSkill,
  loadHub,
  loadHubDetail,
  removeHubSkill,
  scanHubSkill,
  searchHub,
  typeHubQuery,
} from "../store/hub";
import {
  Button,
  ConfirmDialog,
  Dialog,
  Icon,
  type IconName,
  IconButton,
  type IconTone,
  LoadFailed,
  Markdown,
  SearchField,
  SettingsCell,
  SettingsDivider,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  Spinner,
  SwitchesSkeleton,
} from "../ui";

const verdicts: Record<HubScan["verdict"], { label: string; icon: IconName; tone: IconTone }> = {
  safe: { label: "No issue found", icon: "circle-check", tone: "success" },
  caution: { label: "Caution", icon: "circle-alert", tone: "warning" },
  dangerous: { label: "Dangerous", icon: "circle-x", tone: "destructive" },
};

const policies: Record<HubScan["policy"], string> = {
  allow: "Hermes will install it.",
  ask: "Hermes asks before it installs it.",
  block: "Hermes will not install it.",
};

/** The Hub tab: a search, then the hub's skills for the agent, by category, or those matching the search. */
export function SkillsHub(props: { name: string }) {
  const shelf = () => hubShelf(props.name);
  const query = () => hubQuery(props.name);
  const searching = () => !!query().trim();
  const shown = signal<HubSkill | null>(null);
  const removing = signal<string | null>(null);
  void loadHub(untracked(() => props.name));
  const open = (skill: HubSkill) => {
    shown.set(skill);
    void loadHubDetail(props.name, skill.identifier);
    if (hubJob(props.name, skill.identifier)?.blocked && hubDetail(props.name, skill.identifier)?.scan.state !== "done") {
      void scanHubSkill(props.name, skill.identifier);
    }
  };
  const named = (identifier: string) => shelf()?.installed[identifier] ?? identifier;
  return (
    <View class="gap-6">
      <View class="gap-1.5">
        <SearchField
          value={query()}
          onChange={(value) => typeHubQuery(props.name, value)}
          busy={hubSearch(props.name)?.state === "searching"}
          label="Search the hub"
          placeholder="Search the hub"
        />
        <View class="px-1">
          <SettingsNote>Hermes scans each skill before it installs it.</SettingsNote>
        </View>
      </View>
      <If
        when={shelf()?.state === "ready"}
        else={
          <If when={shelf()?.state === "failed"} else={<SwitchesSkeleton label="Loading the hub" />}>
            <View class="py-16">
              <LoadFailed align="center" message="The hub did not load." onRetry={() => void loadHub(props.name, true)} />
            </View>
          </If>
        }
      >
        <If when={searching()} else={<Shelf agent={props.name} onOpen={open} onRemove={(identifier) => removing.set(identifier)} />}>
          <Found agent={props.name} onOpen={open} />
        </If>
      </If>
      <SkillDetails agent={props.name} skill={shown()} onClose={() => shown.set(null)} />
      <ConfirmDialog
        open={removing() !== null}
        title={`Remove ${named(removing() ?? "")}?`}
        description="The agent can no longer use it. Install it again from the hub to have it back."
        confirmLabel="Remove"
        onConfirm={() => {
          const identifier = removing();
          if (identifier) void removeHubSkill(props.name, identifier);
        }}
        onClose={() => removing.set(null)}
        testID="hub-remove-confirm"
      />
    </View>
  );
}

/** The hub before a search: what the agent took from it, the Hermes Index's picks, then the official catalog by category. */
function Shelf(props: { agent: string; onOpen: (skill: HubSkill) => void; onRemove: (identifier: string) => void }) {
  const shelf = () => hubShelf(props.agent);
  const installed = () => Object.entries(shelf()?.installed ?? {}).sort(([, a], [, b]) => a.localeCompare(b, "en", { sensitivity: "base" }));
  const categories = computed(() => byCategory(shelf()?.official ?? []));
  return (
    <>
      <If when={installed().length}>
        <SettingsGroup title="Installed from the Hub" testID="hub-installed">
          <Each of={installed()} key={([identifier]) => identifier}>
            {(entry, index) => (
              <>
                <If when={index() > 0}>
                  <SettingsDivider />
                </If>
                <SettingsRow
                  label={entry()[1]}
                  detail={entry()[0]}
                  error={hubJob(props.agent, entry()[0])?.kind === "remove" ? hubJob(props.agent, entry()[0])?.error : null}
                >
                  <Button
                    label="Remove"
                    variant="ghost"
                    size="sm"
                    loading={hubJob(props.agent, entry()[0])?.running}
                    onPress={() => props.onRemove(entry()[0])}
                  />
                </SettingsRow>
              </>
            )}
          </Each>
        </SettingsGroup>
      </If>
      <If when={shelf()?.featured.length}>
        <SettingsGroup title="Featured" testID="hub-featured">
          <SkillRows agent={props.agent} skills={shelf()?.featured ?? []} onOpen={props.onOpen} />
        </SettingsGroup>
      </If>
      <Each of={categories()} key={(group) => group.category}>
        {(group) => (
          <SettingsGroup title={categoryTitle(group().category)} testID={`hub-category-${group().category}`}>
            <SkillRows agent={props.agent} skills={group().skills} onOpen={props.onOpen} />
          </SettingsGroup>
        )}
      </Each>
    </>
  );
}

/** The hub searched: the official skills matching at once, then what the other sources found once the typing paused. */
function Found(props: { agent: string; onOpen: (skill: HubSkill) => void }) {
  const query = () => hubQuery(props.agent).trim();
  const official = computed(() => matchingHubSkills(hubShelf(props.agent)?.official ?? [], query()));
  const search = () => hubSearch(props.agent);
  const timedOut = () => search()?.timedOut ?? [];
  return (
    <>
      <If when={official().length}>
        <SettingsGroup title="Official" testID="hub-official">
          <SkillRows agent={props.agent} skills={official()} onOpen={props.onOpen} />
        </SettingsGroup>
      </If>
      <If when={query().length >= 2}>
        <SettingsGroup
          title="Other Sources"
          footnote={timedOut().length ? <SettingsNote>{`${joined(timedOut())} did not answer in time.`}</SettingsNote> : undefined}
          testID="hub-found"
        >
          <If
            when={search()?.state === "done" || search()?.state === "failed"}
            else={
              <SettingsRow>
                <Spinner size="sm" tone="muted" />
                <View class="min-w-0 flex-1">
                  <SettingsNote>Searching the hub's sources</SettingsNote>
                </View>
              </SettingsRow>
            }
          >
            <If
              when={search()?.state === "done"}
              else={
                <SettingsRow>
                  <View class="min-w-0 flex-1">
                    <SettingsNote tone="destructive">The hub could not be searched.</SettingsNote>
                  </View>
                  <Button label="Try Again" variant="ghost" size="sm" onPress={() => void searchHub(props.agent)} />
                </SettingsRow>
              }
            >
              <If
                when={search()?.results.length}
                else={
                  <SettingsRow>
                    <SettingsNote>{`No other source has a skill matching “${search()?.query ?? query()}”.`}</SettingsNote>
                  </SettingsRow>
                }
              >
                <SkillRows agent={props.agent} skills={search()?.results ?? []} onOpen={props.onOpen} />
              </If>
            </If>
          </If>
        </SettingsGroup>
      </If>
    </>
  );
}

/** A card's rows of hub skills: each its name, description and origin, Details, and Install or Installed. */
function SkillRows(props: { agent: string; skills: readonly HubSkill[]; onOpen: (skill: HubSkill) => void }) {
  return (
    <Each of={props.skills} key={(skill) => skill.identifier}>
      {(skill, index) => (
        <>
          <If when={index() > 0}>
            <SettingsDivider />
          </If>
          <SettingsRow
            label={skill().name}
            detail={skill().description}
            detailLines={2}
            meta={hubOrigin(skill())}
            error={hubJob(props.agent, skill().identifier)?.kind === "install" ? hubJob(props.agent, skill().identifier)?.error : null}
          >
            <IconButton icon="info" label="Details" variant="ghost" size="sm" onPress={() => props.onOpen(skill())} />
            <InstallButton agent={props.agent} skill={skill()} />
          </SettingsRow>
        </>
      )}
    </Each>
  );
}

/** Install, a spinner while Hermes installs it, or Installed once the agent has it. */
function InstallButton(props: { agent: string; skill: HubSkill; primary?: boolean }) {
  const installed = () => !!hubShelf(props.agent)?.installed[props.skill.identifier];
  const job = () => hubJob(props.agent, props.skill.identifier);
  // Hermes refuses it again: its scan blocked it.
  const blocked = () => !!job()?.blocked || hubDetail(props.agent, props.skill.identifier)?.scan.value?.policy === "block";
  return (
    <If
      when={installed() && job()?.kind !== "remove"}
      else={
        <Button
          label="Install"
          variant={props.primary ? "primary" : "secondary"}
          size={props.primary ? "md" : "sm"}
          loading={job()?.kind === "install" && job()?.running}
          disabled={(job()?.kind === "remove" && job()?.running) || blocked()}
          onPress={() => void installHubSkill(props.agent, props.skill.identifier, props.skill.name)}
        />
      }
    >
      <If when={props.primary} else={<SettingsNote>Installed</SettingsNote>}>
        <Button label="Installed" variant="primary" disabled />
      </If>
    </If>
  );
}

/** A hub skill's details: where it comes from, Hermes' scan on demand, and its SKILL.md. */
function SkillDetails(props: { agent: string; skill: HubSkill | null; onClose: () => void }) {
  const detail = () => (props.skill ? hubDetail(props.agent, props.skill.identifier) : null);
  const origin = () => (props.skill ? (hubOrigin(props.skill) ?? "Official, Official catalog") : "");
  return (
    <Dialog
      open={props.skill !== null}
      title={props.skill?.name ?? ""}
      description={props.skill?.description || undefined}
      onClose={props.onClose}
      large
      testID="hub-details"
      actions={
        <>
          <Button label="Close" variant="ghost" onPress={props.onClose} />
          <If when={props.skill}>{(skill) => <InstallButton agent={props.agent} skill={skill()} primary />}</If>
        </>
      }
    >
      <View class="flex-1 gap-3">
        <View selectable>
          <Text class="text-xs text-muted-foreground">{`${origin()} · ${props.skill?.identifier ?? ""}`}</Text>
        </View>
        <Scroll class="-mx-5 flex-1 border-y border-border" contentClass="gap-5 px-5 py-4">
          <If when={props.skill}>{(skill) => <Safety agent={props.agent} skill={skill()} />}</If>
          <If
            when={detail()?.preview.state === "ready"}
            else={
              <If when={detail()?.preview.state === "failed"} else={<View class="h-24 items-center justify-center"><Spinner tone="muted" /></View>}>
                <SettingsNote tone="destructive">{detail()?.preview.error ?? ""}</SettingsNote>
              </If>
            }
          >
            <Markdown markdown={detail()?.preview.value?.markdown || "This skill has no instructions."} tone="muted" />
          </If>
        </Scroll>
      </View>
    </Dialog>
  );
}

/** Hermes' security scan of a hub skill: Check Safety, then its verdict, whether Hermes installs it, and its findings. */
function Safety(props: { agent: string; skill: HubSkill }) {
  const scan = () => hubDetail(props.agent, props.skill.identifier)?.scan;
  const findings = () => scan()?.value?.findings.slice(0, 8) ?? [];
  const policy = (value: HubScan): string => (value.policy === "block" && value.reason ? `${policies.block} ${value.reason}` : policies[value.policy]);
  return (
    <SettingsGroup title="Safety" testID="hub-safety">
      <If
        when={scan()?.value}
        else={
          <SettingsRow
            label="Security scan"
            detail={scan()?.state === "failed" ? undefined : "Hermes' scan, run now without installing it."}
            error={scan()?.state === "failed" ? scan()?.error : null}
          >
            <Button
              label={scan()?.state === "failed" ? "Check Again" : "Check Safety"}
              icon="shield-check"
              variant="ghost"
              size="sm"
              loading={scan()?.state === "scanning"}
              onPress={() => void scanHubSkill(props.agent, props.skill.identifier)}
            />
          </SettingsRow>
        }
      >
        {(value) => (
          <>
            <SettingsCell>
              <View class="flex-row items-center gap-2">
                <Icon name={verdicts[value().verdict].icon} size="md" tone={verdicts[value().verdict].tone} />
                <View class="min-w-0 flex-1 gap-0.5">
                  <Text class="text-sm text-card-foreground">{verdicts[value().verdict].label}</Text>
                  <Text class="text-xs text-muted-foreground">{policy(value())}</Text>
                </View>
              </View>
            </SettingsCell>
            <Each of={findings()}>
              {(finding) => (
                <>
                  <SettingsDivider />
                  <SettingsRow label={finding().description} detail={[capital(finding().severity), finding().at].filter(Boolean).join(", ")} />
                </>
              )}
            </Each>
          </>
        )}
      </If>
    </SettingsGroup>
  );
}

const capital = (word: string) => (word ? word[0].toUpperCase() + word.slice(1) : word);

const joined = (names: string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
