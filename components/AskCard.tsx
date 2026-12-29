// What the open conversation's agent asks for outside its messages, above the composer: a skill's secret or a sudo
// password, typed masked and sent once, or skipped.
import { signal, Text, View } from "nsh";
import type { Ask } from "../gateway/asks";
import { answerAsk } from "../store/asks";
import { Button, Field, Icon } from "../ui";
import { chatAgentName } from "./ProfilePickers";

// The value typed in each card, by ask: let go of as it is sent or skipped.
const typed = signal<Record<string, string>>({});

function settle(id: string, value: string) {
  typed.update(({ [id]: _gone, ...rest }) => rest);
  answerAsk(id, value);
}

export function AskCard(props: { ask: () => Ask }) {
  const value = () => typed()[props.ask().id] ?? "";
  const send = () => value() && settle(props.ask().id, value());
  const sudo = () => props.ask().kind === "sudo";
  return (
    <View class="gap-3 rounded-lg border border-input bg-card p-3">
      <View class="flex-row items-center gap-2">
        <Icon name={sudo() ? "square-terminal" : "shield-check"} size="sm" tone="primary" />
        <Text role="header" class="text-sm font-medium text-card-foreground">
          {sudo() ? `${chatAgentName()} needs your sudo password` : `${chatAgentName()} needs ${props.ask().name}`}
        </Text>
      </View>
      <If when={props.ask().detail}>
        <If when={sudo()} else={<Text class="text-sm text-muted-foreground">{props.ask().detail}</Text>}>
          <View selectable class="rounded-md bg-foreground/5 px-2.5 py-2">
            <Text class="font-mono text-(length:--text-code) leading-5 text-foreground">{props.ask().detail}</Text>
          </View>
        </If>
      </If>
      <Field
        label={sudo() ? "Password" : props.ask().name}
        value={value()}
        onChange={(next) => typed.update((all) => ({ ...all, [props.ask().id]: next }))}
        onSubmit={send}
        masked
        returnKeyType="done"
        help={sudo() ? `${chatAgentName()} keeps it for this conversation's next sudo commands.` : "Saved in the agent's settings on the gateway, never shown to the model."}
      />
      <View class="flex-row gap-2">
        <Button label="Send" size="sm" variant="primary" disabled={!value()} onPress={send} />
        <Button label="Skip" size="sm" variant="outline" onPress={() => settle(props.ask().id, "")} />
      </View>
    </View>
  );
}
