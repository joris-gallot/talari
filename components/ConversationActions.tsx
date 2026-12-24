// The commands on one conversation, shared by its row's context menu and the header's menu, and the rename dialog.
import { AlertDialog } from "nsh/base";
import type { SessionSummary } from "../gateway/protocol";
import { archiveSession, deleteSession, renameSession, sessionTitle, unarchiveSession } from "../store/sessions";
import { Button, Dialog, Field, MenuItem, MenuSeparator } from "../ui";

/** A rename being typed: the conversation, and the title so far. */
export interface RenameDraft {
  session: SessionSummary;
  title: string;
}

export function ConversationMenuItems(props: { session: () => SessionSummary; onRename: (session: SessionSummary) => void }) {
  return (
    <>
      <MenuItem icon="pencil" label="Rename…" onSelect={() => props.onRename(props.session())} />
      <If
        when={props.session().archived}
        else={<MenuItem icon="archive" label="Archive" onSelect={() => void archiveSession(props.session())} />}
      >
        <MenuItem icon="archive-restore" label="Unarchive" onSelect={() => void unarchiveSession(props.session())} />
      </If>
      <MenuSeparator />
      <MenuItem icon="trash-2" label="Delete…" destructive onSelect={() => void confirmDelete(props.session())} />
    </>
  );
}

/** Deletes after the user confirmed in the system's alert. */
export async function confirmDelete(session: SessionSummary) {
  const { action } = await AlertDialog.show({
    title: `Delete “${sessionTitle(session)}”?`,
    description: "Its messages are deleted from the gateway. This can't be undone.",
    actions: [
      { id: "cancel", label: "Cancel", role: "cancel" },
      { id: "delete", label: "Delete", role: "destructive" },
    ],
    closeOnEscape: true,
  });
  if (action === "delete") await deleteSession(session);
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
