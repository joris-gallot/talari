import { Button } from "./Button";
import { Dialog } from "./Dialog";

/** Asks before an action that cannot be undone: the question, what is lost, then Cancel and the action in `danger`. */
export function ConfirmDialog(props: {
  open: boolean;
  title: string;
  description: string;
  /** The action, named again on its button: Delete, Reset, Revert. */
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  testID?: string;
}) {
  const confirm = () => {
    props.onConfirm();
    props.onClose();
  };
  return (
    <Dialog
      open={props.open}
      title={props.title}
      description={props.description}
      onClose={props.onClose}
      testID={props.testID}
      actions={
        <>
          <Button label="Cancel" variant="ghost" onPress={props.onClose} />
          <Button label={props.confirmLabel} variant="danger" onPress={confirm} />
        </>
      }
    />
  );
}
