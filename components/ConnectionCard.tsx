// A manage_connections card in the conversation: what the agent asks to install or connect, one row per target,
// each approved (with the credentials it asks for, typed masked) or skipped, until its turn goes on.
import { openUrl, Text, View } from "nsh";
import {
  approveLabel,
  awaitsUser,
  connectionAsk,
  type ConnectionKind,
  type ConnectionOperation,
  type ConnectionTarget,
  missingField,
  settledLine,
  targetStatus,
} from "../gateway/connections";
import { answerTarget, connectionRefusal, connectionValues, continueConnection, isAnswering, typeConnectionValue } from "../store/connections";
import { Button, CodeBlock, Field, Icon, type IconName, RequestCard, Spinner } from "../ui";
import { chatAgentName } from "./ProfilePickers";

const kindIcons: Record<ConnectionKind, IconName> = { connector: "plug", mcp: "server", plugin: "layers", skill: "sparkles" };

export function ConnectionCard(props: { operation: () => ConnectionOperation }) {
  const operation = props.operation;
  const open = () => !operation().settled;
  // Continue once nothing waits on a first answer: a row failed, or a sign-in is out of the window's hands.
  const continues = () => open() && !!operation().targets.length && operation().targets.every((target) => target.state !== "pending");
  return (
    <RequestCard icon="plug" title={connectionAsk(chatAgentName(), operation())}>
      <Each of={operation().targets}>{(target) => <TargetRow operation={operation} target={target} />}</Each>
      <If when={!operation().targets.length && open()}>
        <Text class="text-sm text-muted-foreground">Nothing here to approve.</Text>
      </If>
      <If when={connectionRefusal(operation())}>
        <Text class="text-sm text-destructive">{connectionRefusal(operation()) ?? ""}</Text>
      </If>
      <If when={continues() || (open() && !operation().targets.length)}>
        <View class="flex-row">
          <Button label="Continue" size="sm" variant="outline" loading={isAnswering(operation(), null)} onPress={() => void continueConnection(operation())} />
        </View>
      </If>
      <If when={!open() && operation().settledBy && settledLine[operation().settledBy!]}>
        <Text class="text-sm text-muted-foreground">{operation().settledBy ? settledLine[operation().settledBy!] : ""}</Text>
      </If>
    </RequestCard>
  );
}

function TargetRow(props: { operation: () => ConnectionOperation; target: () => ConnectionTarget }) {
  const target = props.target;
  const open = () => !props.operation().settled;
  const values = () => connectionValues(props.operation(), target());
  const answering = () => isAnswering(props.operation(), target());
  const failed = () => target().state === "failed" || target().state === "expired";
  return (
    <View class="gap-2 border-t border-border pt-3">
      <View class="flex-row items-start gap-2">
        <Icon name={kindIcons[target().kind]} size="sm" tone="muted" class="mt-0.5" />
        <View selectable class="flex-1 gap-0.5">
          <Text class="text-sm font-medium leading-5 text-foreground">{target().title}</Text>
          <If when={target().description}>
            <Text class="text-sm text-muted-foreground">{target().description}</Text>
          </If>
        </View>
        <If when={targetStatus(target())}>
          <View class="flex-row items-center gap-1.5">
            <If when={target().state === "initiated" && open()}>
              <Spinner size="xs" tone="muted" />
            </If>
            <Text class={`text-xs leading-5 ${failed() ? "text-destructive" : "text-muted-foreground"}`}>{targetStatus(target())}</Text>
          </View>
        </If>
      </View>
      <If when={target().launch}>
        <CodeBlock text={target().launch} />
      </If>
      <If when={(target().instructions && open()) || target().detail}>
        <View selectable class="gap-1">
          <If when={target().instructions && open()}>
            <Text class="text-sm text-muted-foreground">{target().instructions}</Text>
          </If>
          <If when={target().detail}>
            <Text class={`text-sm ${failed() ? "text-destructive" : "text-muted-foreground"}`}>{target().detail}</Text>
          </If>
        </View>
      </If>
      <If when={open() && target().state === "pending" && target().fields.length}>
        <Each of={target().fields}>
          {(field) => (
            <Field
              label={field().name}
              value={values()[field().name] ?? ""}
              placeholder={field().fallback}
              help={field().prompt && field().prompt !== `Enter ${field().name}` ? field().prompt : field().secret ? "Saved in the agent's settings on the gateway, never shown to the model." : undefined}
              masked={field().secret}
              onChange={(value) => typeConnectionValue(props.operation(), target(), field().name, value)}
              onSubmit={() => !missingField(target(), values()) && void answerTarget(props.operation(), target(), true)}
              returnKeyType="done"
            />
          )}
        </Each>
      </If>
      <If when={open() && (awaitsUser(target()) || (target().state === "initiated" && target().connectUrl))}>
        <View class="flex-row flex-wrap gap-2">
          <If
            when={target().state === "initiated"}
            else={
              <Button
                label={approveLabel(target())}
                name={`${approveLabel(target())} ${target().name}`}
                size="sm"
                variant="primary"
                loading={answering()}
                disabled={missingField(target(), values())}
                onPress={() => void answerTarget(props.operation(), target(), true)}
              />
            }
          >
            <Button label="Open sign-in page" size="sm" variant="primary" icon="arrow-up-right" onPress={() => void openUrl(target().connectUrl)} />
          </If>
          <Button label="Skip" name={`Skip ${target().name}`} size="sm" variant="outline" disabled={answering()} onPress={() => void answerTarget(props.operation(), target(), false)} />
        </View>
      </If>
    </View>
  );
}
