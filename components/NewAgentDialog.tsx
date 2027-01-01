// New Agent in Agent Settings: a name, the id Hermes will know the agent by, what it is for, and with several gateways
// the one it lives on.
import { computed, signal, Text, View } from "nsh";
import { newAgentId, type NewAgentProblem } from "../gateway/profiles";
import { newAgent } from "../store/agents";
import { gatewayIds, gatewayLabel } from "../store/connection";
import { gatewayProfiles } from "../store/profiles";
import { Button, Dialog, Field, Select, SettingsNote } from "../ui";

const problemText: Record<NewAgentProblem, (id: string) => string> = {
  empty: () => "Use at least one letter or digit.",
  taken: (id) => `Another agent is already known as ${id}.`,
  reserved: (id) => `Hermes keeps ${id} for itself: pick another name.`,
};

/** `gateway`: the one it is made on, until the user picks another; `null` for the first. */
export function NewAgentDialog(props: { open: boolean; gateway: string | null; onClose: () => void }) {
  const name = signal("");
  const description = signal("");
  const making = signal(false);
  const error = signal<string | null>(null);
  const picked = signal<string | null>(null);
  const on = () => {
    const ids = gatewayIds();
    const chosen = picked() ?? props.gateway;
    return chosen && ids.includes(chosen) ? chosen : (ids[0] ?? null);
  };
  const made = computed(() => newAgentId(name(), gatewayProfiles(on() ?? "").map((row) => row.name)));
  const typed = () => name().trim() !== "";
  const help = () => {
    if (!typed()) return "The name the agent goes by in Talari and the Hermes app.";
    const { id, problem } = made();
    return problem ? problemText[problem](id) : `Hermes knows it as ${id}.`;
  };
  const close = () => {
    if (making()) return;
    name.set("");
    description.set("");
    error.set(null);
    picked.set(null);
    props.onClose();
  };
  const create = async () => {
    const { id, problem } = made();
    const gateway = on();
    if (making() || !typed() || problem || !gateway) return;
    making.set(true);
    error.set(null);
    const result = await newAgent(gateway, id, name(), description());
    making.set(false);
    if (result.kind === "failed") error.set(result.message);
    else close();
  };
  return (
    <Dialog
      open={props.open}
      title="New Agent"
      description="It starts with Hermes' skills and default tools, and the keys and model of the gateway's own agent."
      onClose={close}
      testID="new-agent-dialog"
      actions={
        <>
          <Button label="Cancel" variant="ghost" onPress={close} />
          <Button label="Create" variant="primary" disabled={!typed() || !!made().problem} loading={making()} onPress={() => void create()} />
        </>
      }
    >
      <View class="gap-4">
        <Field
          label="Name"
          value={name()}
          onChange={(value) => {
            name.set(value);
            error.set(null);
          }}
          placeholder="Work Assistant"
          help={help()}
          error={typed() && made().problem ? help() : null}
          returnKeyType="next"
          onSubmit={() => void create()}
          maxLength={64}
          testID="new-agent-name"
        />
        <Field
          label="Description"
          value={description()}
          onChange={(value) => description.set(value)}
          placeholder="What this agent is for, in a sentence or two"
          help="Hermes reads it to pick this agent for a task. Optional."
          multiline
          onSubmit={() => void create()}
          testID="new-agent-description"
        />
        <If when={gatewayIds().length > 1}>
          <View class="flex-row items-center justify-between gap-3">
            <Text class="text-sm font-medium text-foreground">Gateway</Text>
            <Select
              label="Gateway"
              value={on()}
              options={gatewayIds().map((id) => ({ value: id, title: gatewayLabel(id) }))}
              onChange={(value) => picked.set(value)}
              testID="new-agent-gateway"
            />
          </View>
        </If>
        <If when={error()}>
          <SettingsNote tone="destructive">{error()}</SettingsNote>
        </If>
      </View>
    </Dialog>
  );
}
