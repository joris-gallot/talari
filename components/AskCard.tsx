// What the open conversation's agent asks for outside its messages, above the composer: a skill's secret or a sudo
// password, typed masked and sent once, or skipped.
import { Text, View } from "nsh";
import type { Ask } from "../gateway/asks";
import { answerAsk, askValue, typeAskValue } from "../store/asks";
import { Button, CodeBlock, Field, RequestCard } from "../ui";
import { chatAgentName } from "./ProfilePickers";

export function AskCard(props: { ask: () => Ask }) {
  const value = () => askValue(props.ask().id);
  const send = () => value() && answerAsk(props.ask().id, value());
  const sudo = () => props.ask().kind === "sudo";
  return (
    <RequestCard
      icon={sudo() ? "square-terminal" : "shield-check"}
      title={sudo() ? `${chatAgentName()} needs your sudo password` : `${chatAgentName()} needs ${props.ask().name}`}
    >
      <If when={props.ask().detail}>
        <If when={sudo()} else={<Text class="text-sm text-muted-foreground">{props.ask().detail}</Text>}>
          <CodeBlock text={props.ask().detail} />
        </If>
      </If>
      <Field
        label={sudo() ? "Password" : props.ask().name}
        value={value()}
        onChange={(next) => typeAskValue(props.ask().id, next)}
        onSubmit={send}
        masked
        returnKeyType="done"
        help={sudo() ? `${chatAgentName()} keeps it for this conversation's next sudo commands.` : "Saved in the agent's settings on the gateway, never shown to the model."}
      />
      <View class="flex-row gap-2">
        <Button label="Send" size="sm" variant="primary" disabled={!value()} onPress={send} />
        <Button label="Skip" size="sm" variant="outline" onPress={() => answerAsk(props.ask().id, "")} />
      </View>
    </RequestCard>
  );
}
