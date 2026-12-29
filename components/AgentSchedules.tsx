// Agent Settings' Schedules section: the tasks an agent runs on its own (Hermes' cron jobs), each paused or resumed
// with a switch, run now, changed or removed, and new ones made, delivering their runs to the Inbox.
import { cleanup, effect, signal, untracked, View } from "nsh";
import { draftProblems, type Schedule, scheduleLine } from "../gateway/schedules";
import { agentSchedules, deleteSchedule, loadSchedules, runScheduleNow, saveSchedule, scheduleStarting, schedulesNote, setScheduleEnabled } from "../store/schedules";
import {
  Button,
  ConfirmDialog,
  Dialog,
  Field,
  LoadFailed,
  MenuButton,
  MenuItem,
  MenuSeparator,
  SettingsCell,
  SettingsDivider,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SwitchesSkeleton,
  Switch,
} from "../ui";

const intro = "Tasks this agent runs on its own. Each run lands in the Inbox.";

export function AgentSchedules(props: { name: string }) {
  // Next runs are relative to the day: read the clock again every minute.
  const now = signal(Date.now());
  const tick = setInterval(() => now.set(Date.now()), 60_000);
  cleanup(() => clearInterval(tick));
  // The task being edited: `null` for a new one, `undefined` while the editor is closed.
  const editing = signal<Schedule | null | undefined>(undefined);
  const removing = signal<Schedule | null>(null);
  const read = () => agentSchedules(props.name);
  const ready = () => {
    const now = read();
    return now?.state === "ready" ? now : null;
  };
  const schedules = () => ready()?.schedules ?? [];
  const note = () => schedulesNote(props.name);
  void loadSchedules(untracked(() => props.name));
  return (
    <If
      when={ready()}
      else={
        <If when={read()?.state === "failed"} else={<SwitchesSkeleton label="Loading this agent's schedules" />}>
          <View class="py-16">
            <LoadFailed align="center" message="This agent's schedules did not load." onRetry={() => void loadSchedules(props.name, true)} />
          </View>
        </If>
      }
    >
      <View class="gap-3">
        <View class="flex-row items-center gap-3">
          <View class="min-w-0 flex-1">
            <SettingsNote>{intro}</SettingsNote>
          </View>
          <Button label="New Schedule" icon="plus" size="sm" onPress={() => editing.set(null)} />
        </View>
        <SettingsGroup
          footnote={<SettingsNote tone={note()?.tone ?? "muted"}>{note()?.text ?? "You can also ask the agent in a conversation: “every weekday at 8am, summarize my mail”."}</SettingsNote>}
          testID="agent-schedules"
        >
          <If
            when={schedules().length}
            else={
              <SettingsRow>
                <SettingsNote>This agent has no scheduled tasks.</SettingsNote>
              </SettingsRow>
            }
          >
            <Each of={schedules()} key={(schedule) => schedule.id}>
              {(schedule, index) => (
                <>
                  <If when={index() > 0}>
                    <SettingsDivider />
                  </If>
                  <ScheduleRow
                    agent={props.name}
                    schedule={schedule}
                    now={now}
                    onEdit={() => editing.set(schedule())}
                    onRemove={() => removing.set(schedule())}
                  />
                </>
              )}
            </Each>
          </If>
        </SettingsGroup>
        <ScheduleDialog agent={props.name} editing={editing()} onClose={() => editing.set(undefined)} />
        <ConfirmDialog
          open={!!removing()}
          title={`Remove “${removing()?.name ?? ""}”?`}
          description="The agent stops running it. Its past runs stay in the Inbox."
          confirmLabel="Remove"
          onConfirm={() => {
            const schedule = removing();
            if (schedule) void deleteSchedule(props.name, schedule);
          }}
          onClose={() => removing.set(null)}
          testID="schedule-remove-confirm"
        />
      </View>
    </If>
  );
}

function ScheduleRow(props: { agent: string; schedule: () => Schedule; now: () => number; onEdit: () => void; onRemove: () => void }) {
  const starting = () => scheduleStarting(props.agent, props.schedule().id);
  const detail = () => {
    const schedule = props.schedule();
    const line = starting() && schedule.state !== "running" ? scheduleLine({ ...schedule, state: "running" }, props.now()) : scheduleLine(schedule, props.now());
    return schedule.lastFailure ? `${line}\nLast run failed: ${schedule.lastFailure}` : line;
  };
  return (
    <SettingsCell>
      <View class="flex-row items-center gap-2">
        <View class="min-w-0 flex-1">
          <Switch
            label={props.schedule().name}
            detail={detail()}
            checked={props.schedule().state !== "paused" && props.schedule().state !== "done"}
            disabled={props.schedule().state === "done"}
            onChange={(on) => void setScheduleEnabled(props.agent, props.schedule(), on)}
            testID={`schedule-${props.schedule().id}`}
          />
        </View>
        <MenuButton icon="ellipsis" label={`More for “${props.schedule().name}”`}>
          <MenuItem icon="play" label="Run Now" onSelect={() => void runScheduleNow(props.agent, props.schedule())} testID="schedule-run" />
          <MenuItem icon="pencil" label="Edit" onSelect={props.onEdit} testID="schedule-edit" />
          <MenuSeparator />
          <MenuItem icon="trash-2" label="Remove" destructive onSelect={props.onRemove} testID="schedule-remove" />
        </MenuButton>
      </View>
    </SettingsCell>
  );
}

const whenHelp = "Like “every day at 8am”, “weekdays at 9am”, “every 2h”, “in 30m”, or a cron line such as “0 9 * * 1”.";

/** New Schedule, or Edit: a name, what the agent does, and when. */
function ScheduleDialog(props: { agent: string; editing: Schedule | null | undefined; onClose: () => void }) {
  const name = signal("");
  const prompt = signal("");
  const when = signal("");
  const tried = signal(false);
  const saving = signal(false);
  const refusal = signal<{ message: string; field: "when" | null } | null>(null);
  // The fields take the task's values each time the dialog opens on one.
  effect(() => {
    const editing = props.editing;
    if (editing === undefined) return;
    untracked(() => {
      name.set(editing?.name ?? "");
      prompt.set(editing?.prompt ?? "");
      when.set(editing?.whenText ?? "");
      tried.set(false);
      refusal.set(null);
    });
  });
  const problems = () => (tried() ? draftProblems({ name: name(), prompt: prompt(), when: when() }) : {});
  const close = () => {
    if (!saving()) props.onClose();
  };
  const save = async () => {
    tried.set(true);
    const draft = { name: name(), prompt: prompt(), when: when() };
    if (saving() || Object.keys(draftProblems(draft)).length) return;
    saving.set(true);
    refusal.set(null);
    const result = await saveSchedule(props.agent, props.editing ?? null, draft);
    saving.set(false);
    if (result.kind === "failed") refusal.set({ message: result.message, field: result.field });
    else close();
  };
  return (
    <Dialog
      open={props.editing !== undefined}
      title={props.editing ? "Edit Schedule" : "New Schedule"}
      description="The agent does it on its own, in a conversation of its own, at the times you set. Each run lands in the Inbox."
      onClose={close}
      testID="schedule-dialog"
      actions={
        <>
          <Button label="Cancel" variant="ghost" onPress={close} />
          <Button label={props.editing ? "Save" : "Create"} variant="primary" loading={saving()} onPress={() => void save()} />
        </>
      }
    >
      <View class="gap-4">
        <Field label="Name" value={name()} onChange={(value) => name.set(value)} placeholder="Morning brief" help="How the task shows in the Inbox. Optional." returnKeyType="next" maxLength={80} testID="schedule-name" />
        <Field
          label="Instructions"
          value={prompt()}
          onChange={(value) => {
            prompt.set(value);
            if (refusal()?.field === null) refusal.set(null);
          }}
          placeholder="Summarize the mail that came in since yesterday and what needs a reply."
          help="What the agent does on each run."
          error={problems().prompt ?? null}
          multiline
          onSubmit={() => void save()}
          testID="schedule-prompt"
        />
        <Field
          label="When"
          value={when()}
          onChange={(value) => {
            when.set(value);
            if (refusal()?.field === "when") refusal.set(null);
          }}
          placeholder="every weekday at 8am"
          help={whenHelp}
          error={problems().when ?? (refusal()?.field === "when" ? `${refusal()!.message} ${whenHelp}` : null)}
          onSubmit={() => void save()}
          testID="schedule-when"
        />
        <If when={refusal() && refusal()!.field === null}>
          <SettingsNote tone="destructive">{refusal()!.message}</SettingsNote>
        </If>
      </View>
    </Dialog>
  );
}
