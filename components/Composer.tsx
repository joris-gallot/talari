// The composer under the open conversation: what the agent asks for, its plan, the last error, and the message being
// written with its attachments, completions and controls.
import type { InputRef } from "nsh";
import { cleanup, computed, effect, keymap, linkedSignal, Scroll, signal, Text, untracked, View } from "nsh";
import { attachmentReadMaxBytes, fileSize } from "../gateway/attachments";
import { completesCommand, slashCommandOf } from "../gateway/slash";
import { currentTask, planProgress } from "../gateway/tasks";
import { openAsks } from "../store/asks";
import {
  chatError,
  chatLostTurn,
  chatProfile,
  chatProfileOpen,
  chatQueue,
  chatSuggestion,
  createdHere,
  currentSessionId,
  discardLostTurn,
  dismissChatSuggestion,
  editQueued,
  onDraftReturned,
  onQueuedEdit,
  queueMessage,
  removeQueued,
  resumeQueue,
  retryLostTurn,
  sendMessage,
  sendQueuedNow,
  steerQueued,
  stopTurn,
  takesMessages,
  turnRunning,
} from "../store/chat";
import { runSlashLine, slashChoices } from "../store/commands";
import { bringBackNewer, bringBackOlder, canBringBackNewer, canBringBackOlder, forgetRecall, readHistory, rememberSent } from "../store/history";
import {
  attachDropped,
  attachmentError,
  composerFocusAsked,
  draftAttachments,
  draftText,
  pickAttachments,
  refuseTooLarge,
  removeAttachment,
  restoreDraft,
  setDraftText,
  showDraftOf,
  takeDraft,
} from "../store/composer";
import { connectionState } from "../store/connection";
import { watchControls } from "../store/controls";
import { dictating, dictationAvailable, dictationError, forgetDictationError, stopDictation, toggleDictation } from "../store/dictation";
import { exportError } from "../store/export";
import { inboxRunGoing } from "../store/inbox";
import { allowNotifications } from "../store/notifications";
import { chatPlan, chatPlanOpen, setChatPlanOpen } from "../store/plan";
import { watchSignIns } from "../store/provider-auth";
import { profilesShown } from "../store/profiles";
import { forgetReadingError, readingError, stopReading } from "../store/speech";
import { typed } from "../store/stir";
import { earlyState, forgetEarly } from "../store/uploads";
import { dropQuoteOffer } from "../store/thread";
import { provideComposer } from "../store/workspace";
import { shortcutLabelOf } from "../store/shortcuts";
import { queuedLine } from "../gateway/queue";
import { AttachmentTile, Button, IconButton, type PromptCompletion, PromptInput, QueueCard, RequestCard, TaskCard, TaskRow } from "../ui";
import { AskCard } from "./AskCard";
import { Notices } from "./Notices";
import { SessionControls } from "./SessionControls";
import { SignIns } from "./SignIns";
import { ModelPicker, ModelSwitchDialog, UsageButton, Workdir } from "./ComposerControls";
import { chatAgentName, ComposerProfilePicker } from "./ProfilePickers";

/** `onSend`: a message or command leaves the composer, and the conversation goes to its end. */
export function Composer(props: { onSend: () => void }) {
  let composer: InputRef | undefined;
  const online = () => connectionState().kind === "ready";
  // A scheduled task's run takes no message, and cannot be stopped from here, until it ends.
  const readOnly = () => inboxRunGoing(currentSessionId());
  const working = () => turnRunning() && !readOnly();
  // During a turn too: Hermes reads it in that turn. Not while the conversation loads: the draft waits.
  const canSend = () => online() && !readOnly() && takesMessages() && (!!draftText().trim() || draftAttachments().length > 0);

  cleanup(provideComposer(() => composer?.focus()));

  const toDraftEnd = () => {
    composer?.focus();
    composer?.setSelection(draftText().length);
  };

  // The completions of a `/` line, while it is one and Escape has not closed them.
  const asking = computed(() => online() && completesCommand(draftText()));
  // Escape closes them until the line stops being a command.
  const completionsClosed = linkedSignal(() => (void asking(), false));
  const found = signal<PromptCompletion[]>([]);
  const completions = () => (asking() && !completionsClosed() ? found() : []);
  watchControls();
  watchSignIns();
  let asked = 0;
  effect(() => {
    const line = draftText();
    const mine = ++asked;
    if (!asking() || completionsClosed()) return;
    const timer = setTimeout(() => {
      slashChoices(line)
        .then((choices) => {
          if (mine !== asked) return;
          found.set(choices.map((c) => ({ id: c.id, fill: c.fill, label: c.label, detail: c.description, tag: c.skill ? "Skill" : null })));
        })
        .catch(() => mine === asked && found.set([]));
    }, 80);
    return () => clearTimeout(timer);
  });

  const send = async () => {
    if (!canSend()) return;
    stopDictation();
    const command = draftAttachments().length ? null : slashCommandOf(draftText().trim());
    if (command) {
      const line = takeDraft().text.trim();
      found.set([]);
      props.onSend();
      void rememberSent(chatProfile(), line);
      await runSlashLine(line);
      return;
    }
    const draft = takeDraft();
    props.onSend();
    if (!(await sendMessage(draft.text, draft.attachments))) {
      restoreDraft(draft);
      return;
    }
    forgetEarly(draft.attachments.map((a) => a.id));
    void rememberSent(chatProfile(), draft.text);
    // The first message is when the user waits on the agent: the system asks once whether Talari may notify.
    void allowNotifications();
  };

  // Option-Return while a turn runs: Hermes runs it after this turn, as its own.
  const queueDraft = async () => {
    if (!canSend() || (!draftAttachments().length && slashCommandOf(draftText().trim()))) return;
    stopDictation();
    const draft = takeDraft();
    if (!(await queueMessage(draft.text, draft.attachments))) {
      restoreDraft(draft);
      return;
    }
    forgetEarly(draft.attachments.map((a) => a.id));
    void rememberSent(chatProfile(), draft.text);
  };

  // A queued message taken out to be edited joins what is written.
  cleanup(
    onQueuedEdit((text) => {
      const now = draftText().trimEnd();
      setDraftText(now ? `${now}\n\n${text}` : text);
      toDraftEnd();
    }),
  );

  // What a stopped turn had not read yet comes back to be sent again.
  cleanup(
    onDraftReturned((text) => {
      restoreDraft({ text, attachments: [] });
      toDraftEnd();
    }),
  );

  // A conversation that opens shows its draft, ready to be written to.
  effect(() => {
    const id = currentSessionId();
    untracked(() => {
      stopDictation();
      stopReading();
      forgetReadingError();
      showDraftOf(id, createdHere(id));
      dropQuoteOffer();
      forgetRecall();
      toDraftEnd();
    });
  });

  // The agent's messages sent before, for Up: read as its conversations open, and as a new one changes agent.
  effect(() => {
    void currentSessionId();
    const profile = chatProfile();
    if (online()) untracked(() => void readHistory(profile));
  });

  const bringBack = (text: string | null) => {
    if (text === null) return;
    setDraftText(text);
    queueMicrotask(() => composer?.setSelection(text.length));
  };

  // A quote joined the draft: the composer takes it up.
  effect(() => {
    if (composerFocusAsked()) untracked(toDraftEnd);
  });

  return (
    <>
    <Notices />
    <SignIns />
    <Each of={openAsks()} key={(ask) => ask.id}>
      {(ask) => <AskCard ask={ask} />}
    </Each>
    <If when={chatLostTurn()}>
      {(lost) => (
        <RequestCard icon="circle-alert" title="A message was lost as the gateway restarted">
          <If when={lost().text}>
            <Text class="text-sm text-muted-foreground" style={{ numberOfLines: 3 }}>
              {lost().text}
            </Text>
          </If>
          <View class="flex-row gap-2">
            <Button label="Retry" size="sm" variant="primary" onPress={() => void retryLostTurn()} />
            <Button label="Discard" size="sm" variant="outline" onPress={() => void discardLostTurn()} />
          </View>
        </RequestCard>
      )}
    </If>
    <If when={chatQueue().messages.length}>
      <Queued />
    </If>
    <SessionControls />
    <If when={chatPlan().length}>
      <Plan />
    </If>
    <If when={chatError() ?? exportError() ?? attachmentError() ?? dictationError() ?? readingError()}>
      {(error) => <Text class="self-start rounded-md bg-background px-2 py-0.5 text-xs text-destructive">{error()}</Text>}
    </If>
    <PromptInput
      ref={(input) => (composer = input)}
      value={draftText()}
      onChange={(value) => {
        setDraftText(value);
        typed();
        forgetDictationError();
        forgetReadingError();
      }}
      onSubmit={() => void send()}
      onAltSubmit={working() ? () => void queueDraft() : undefined}
      placeholder={
        !online()
          ? "Waiting for the gateway"
          : readOnly()
            ? "This scheduled task is still running: reply once it ends"
            : turnRunning()
              ? `Message ${chatAgentName()} while it works, ${keymap.label("alt+enter")} to queue`
              : `Message ${chatAgentName()}`
      }
      label="Message"
      suggestion={online() ? chatSuggestion(!!draftText().trim() || draftAttachments().length > 0) : null}
      onDismissSuggestion={dismissChatSuggestion}
      completions={completions()}
      onDismissCompletions={() => completionsClosed.set(true)}
      recall={{
        older: !draftAttachments().length && canBringBackOlder(draftText()),
        newer: canBringBackNewer(draftText()),
        onOlder: () => bringBack(bringBackOlder(draftText())),
        onNewer: () => bringBack(bringBackNewer(draftText())),
      }}
      pasteMaxSize={attachmentReadMaxBytes}
      onPasteFiles={(e) => {
        refuseTooLarge(e.tooLarge.map((file) => file.name));
        if (e.uris.length || e.files.length) void attachDropped(e.uris, e.files.map((file) => ({ file, name: file.name, type: file.type, size: file.size })));
      }}
      header={
        <If when={draftAttachments().length}>
          <Scroll horizontal scrollbar={false} class="-mb-1 shrink-0">
            <View class="flex-row gap-1 px-0.5 pt-0.5">
              <Each of={draftAttachments()} key={(a) => a.id}>
                {(attachment) => (
                  <AttachmentTile
                    kind={attachment().kind}
                    name={attachment().name}
                    detail={fileSize(attachment().size)}
                    src={attachment().preview}
                    upload={earlyState(attachment().id)}
                    onRemove={() => {
                      removeAttachment(attachment().id);
                      composer?.focus();
                    }}
                    appear
                  />
                )}
              </Each>
            </View>
          </Scroll>
        </If>
      }
      stacked={draftAttachments().length > 0}
      leading={<IconButton icon="plus" label="Attach files" variant="secondary" round tooltipPlacement="top" onPress={() => void pickAttachments()} />}
      trailing={
        <>
          <If when={dictationAvailable()}>
            <IconButton
              icon="mic"
              label={dictating() ? "Stop Dictation" : "Dictate"}
              shortcut={shortcutLabelOf("dictate") ?? undefined}
              selected={dictating()}
              round
              tooltipPlacement="top"
              onPress={() => {
                toggleDictation();
                composer?.focus();
              }}
            />
          </If>
          <If when={working() && canSend()}>
            <IconButton icon="arrow-up" label="Send" variant="primary" round tooltipPlacement="top" onPress={() => void send()} appear />
          </If>
          <IconButton
            icon={working() ? "square" : "arrow-up"}
            swap={["arrow-up", "square"]}
            label={working() ? "Stop" : "Send"}
            variant={working() ? "secondary" : "primary"}
            round
            tooltipPlacement="top"
            disabled={!working() && !canSend()}
            onPress={() => void (working() ? stopTurn() : send())}
          />
        </>
      }
      footer={
        <>
          <If when={profilesShown() && chatProfileOpen()}>
            <ComposerProfilePicker />
          </If>
          <Workdir />
          <View class="flex-1" />
          <ModelPicker />
          <UsageButton />
        </>
      }
    />
      <ModelSwitchDialog />
    </>
  );
}

/** The messages queued to run after the running turn, above the composer. */
function Queued() {
  return (
    <QueueCard
      testID="queue"
      lines={chatQueue().messages.map((message) => ({
        id: message.admission,
        text: queuedLine(message),
        steering: message.steering,
        ...(message.steer ? { onSteer: () => void steerQueued(message.admission) } : {}),
        ...(message.sendNow ? { onSendNow: () => void sendQueuedNow(message.admission) } : {}),
        ...(message.edit ? { onEdit: () => void editQueued(message.admission) } : {}),
        onRemove: () => void removeQueued(message.admission),
      }))}
      onResume={chatQueue().held ? () => void resumeQueue() : undefined}
    />
  );
}

/** Hermes' plan for the running turn, above the composer. */
function Plan() {
  const progress = computed(() => planProgress(chatPlan()));
  return (
    <TaskCard
      done={progress().done}
      total={progress().total}
      current={currentTask(chatPlan())?.content ?? null}
      open={chatPlanOpen()}
      onToggle={() => setChatPlanOpen(!chatPlanOpen())}
    >
      <Each of={chatPlan()} key={(task) => task.id}>
        {(task) => <TaskRow content={task().content} state={task().status} depth={task().depth} />}
      </Each>
    </TaskCard>
  );
}
