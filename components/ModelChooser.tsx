// The gateway's models in a ModelMenu, and the dialog for a pick the gateway asks to confirm: the composer's and an agent's.
import { computed, type JSX } from "nsh";
import { type ModelChoice, modelName, tokens } from "../gateway/models";
import type { CatalogState } from "../store/models";
import { Button, Dialog, ModelMenu } from "../ui";

/** A menu of `choices`, one tab per provider in the gateway's order; `onPick` hears the choice picked. */
export function ModelChooser(props: {
  choices: readonly ModelChoice[];
  current: ModelChoice | null;
  label: string;
  /** The provider whose logo and tab show when no current choice says it. */
  provider?: string | null;
  onPick: (choice: ModelChoice) => void;
  state: CatalogState;
  onRetry: () => void;
  suffix?: string | null;
  footer?: JSX.Element;
  footerShown?: boolean;
  placement?: "top" | "bottom";
  align?: "start" | "end";
  /** Without chevrons, under the composer. */
  quiet?: boolean;
  openAsks?: number;
  testID?: string;
}) {
  const items = computed(() =>
    props.choices.map((choice) => ({
      id: choice.id,
      label: choice.name,
      tag: choice.tag,
      provider: choice.provider,
      detail: choice.contextWindow ? tokens(choice.contextWindow) : "",
      keywords: [choice.model, choice.providerName, choice.provider],
    })),
  );
  const tabs = computed(() => {
    const seen = new Map<string, string>();
    for (const choice of props.choices) if (!seen.has(choice.provider)) seen.set(choice.provider, choice.providerName);
    return [...seen].map(([id, name]) => ({ id, name }));
  });
  return (
    <ModelMenu
      label={props.label}
      suffix={props.suffix}
      provider={props.current?.provider ?? props.provider ?? null}
      tabs={tabs()}
      items={items()}
      value={props.current?.id ?? null}
      onSelect={(id) => {
        const choice = props.choices.find((c) => c.id === id);
        if (choice) props.onPick(choice);
      }}
      placeholder="Find a model"
      state={props.state === "idle" ? "loading" : props.state}
      onRetry={props.onRetry}
      footer={props.footer}
      footerShown={props.footerShown}
      placement={props.placement}
      align={props.align}
      quiet={props.quiet}
      openAsks={props.openAsks}
      testID={props.testID}
    />
  );
}

/** The gateway asked before a model (a costly one, a smaller context): why, and the pick or Cancel. */
export function ModelConfirmDialog(props: {
  ask: { choice: ModelChoice; message: string } | null;
  /** The question, before the model's name: "Switch to", "Start on". */
  question: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  testID?: string;
}) {
  return (
    <Dialog
      open={!!props.ask}
      title={props.ask ? `${props.question} ${modelName(props.ask.choice.model)}?` : ""}
      description={props.ask?.message || "The gateway asks to confirm this model."}
      onClose={props.onClose}
      testID={props.testID}
      actions={
        <>
          <Button label="Cancel" variant="ghost" onPress={props.onClose} />
          <Button label={props.confirmLabel} variant="primary" onPress={props.onConfirm} />
        </>
      }
    />
  );
}
