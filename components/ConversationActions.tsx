// The commands on one conversation, shared by its row's context menu and the header's menu, and their dialogs.
import type { ListedSession } from "../gateway/sessions";
import { sessionTitle } from "../gateway/sessions";
import { archiveSession, deleteSession, renameSession, setSessionPinned, setSessionRead, unarchiveSession } from "../store/sessions";
import { Button, ConfirmDialog, Dialog, Field, MenuItem, MenuSeparator } from "../ui";

/** A rename being typed: the conversation, and the title so far. */
export interface RenameDraft {
  session: ListedSession;
  title: string;
}

/** What the page hosting the dialogs does when a menu asks to rename or delete a conversation. */
export interface ConversationCommands {
  onRename: (session: ListedSession) => void;
  onDelete: (session: ListedSession) => void;
}

/** `onExport`: the open conversation's header offers Export as Markdown; a sidebar row has not loaded its messages. */
export function ConversationMenuItems(props: { session: () => ListedSession; commands: ConversationCommands; onExport?: () => void }) {
  return (
    <>
      <MenuItem icon="pencil" label="Rename" onSelect={() => props.commands.onRename(props.session())} />
      {/* An archived conversation has no pin: archiving unpins it. */}
      <If when={!props.session().archived}>
        <If when={props.session().pinned} else={<MenuItem icon="pin" label="Pin" onSelect={() => void setSessionPinned(props.session(), true)} />}>
          <MenuItem icon="pin-off" label="Unpin" onSelect={() => void setSessionPinned(props.session(), false)} />
        </If>
      </If>
      <If when={props.session().unread} else={<MenuItem icon="mail" label="Mark as Unread" onSelect={() => void setSessionRead(props.session().id, false, true)} />}>
        <MenuItem icon="mail-open" label="Mark as Read" onSelect={() => void setSessionRead(props.session().id, true, true)} />
      </If>
      <If
        when={props.session().archived}
        else={<MenuItem icon="archive" label="Archive" onSelect={() => void archiveSession(props.session())} />}
      >
        <MenuItem icon="archive-restore" label="Unarchive" onSelect={() => void unarchiveSession(props.session())} />
      </If>
      <If when={props.onExport}>{(onExport) => <MenuItem icon="file-down" label="Export as Markdown" onSelect={() => onExport()()} />}</If>
      <MenuSeparator />
      <MenuItem icon="trash-2" label="Delete" destructive onSelect={() => props.commands.onDelete(props.session())} />
    </>
  );
}

/** Asks before deleting `session`, then deletes it on Delete. */
export function DeleteDialog(props: { session: ListedSession | null; onClose: () => void }) {
  return (
    <ConfirmDialog
      open={!!props.session}
      title={props.session ? `Delete “${sessionTitle(props.session)}”?` : ""}
      description="Its messages are deleted from the gateway. This can't be undone."
      confirmLabel="Delete"
      onConfirm={() => {
        const target = props.session;
        if (target) void deleteSession(target);
      }}
      onClose={props.onClose}
      testID="delete-dialog"
    />
  );
}

export function RenameDialog(props: {
  draft: RenameDraft | null;
  onChange: (title: string) => void;
  onClose: () => void;
}) {
  const valid = () => !!props.draft?.title.trim();
  const save = () => {
    const draft = props.draft;
    if (!draft || !valid()) return;
    props.onClose();
    void renameSession(draft.session, draft.title);
  };
  return (
    <Dialog
      open={!!props.draft}
      title="Rename conversation"
      onClose={props.onClose}
      testID="rename-dialog"
      actions={
        <>
          <Button label="Cancel" variant="ghost" onPress={props.onClose} />
          <Button label="Rename" variant="primary" disabled={!valid()} onPress={save} />
        </>
      }
    >
      <Field
        label="Title"
        value={props.draft?.title ?? ""}
        onChange={props.onChange}
        returnKeyType="done"
        onSubmit={save}
        selectOnFocus
      />
    </Dialog>
  );
}
