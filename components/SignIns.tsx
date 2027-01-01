// The open conversation's agent's expired sign-ins, above the composer: what Hermes says of each, the command that
// signs in again on the gateway's machine, and Check Again once it is done.
import { Text, View } from "nsh";
import { signInDetail, signInTitle } from "../gateway/provider-auth";
import { checkSignIn, dismissSignIn, openSignIns, signInChecking, signInFailure } from "../store/provider-auth";
import { Button, CodeBlock, CopyButton, IconButton, RequestCard } from "../ui";

export function SignIns() {
  return (
    <Each of={openSignIns()} key={(signIn) => `${signIn.provider}\n${signIn.reason}`}>
      {(signIn) => (
        <RequestCard
          icon="circle-alert"
          title={signInTitle(signIn())}
          aside={<IconButton icon="x" label="Dismiss Sign-In" size="sm" tooltipPlacement="top" onPress={() => dismissSignIn(signIn())} />}
        >
          <Text class="text-sm text-muted-foreground">{signInDetail(signIn())}</Text>
          <If when={signIn().command}>
            {(command) => (
              <View class="gap-1.5">
                <Text class="text-xs text-muted-foreground">On the gateway's machine, run:</Text>
                <View class="flex-row items-center gap-1">
                  <View class="flex-1">
                    <CodeBlock text={command()} />
                  </View>
                  <CopyButton text={command()} label="Copy Command" />
                </View>
              </View>
            )}
          </If>
          <View class="flex-row items-center gap-3">
            <Button
              label="Check Again"
              size="sm"
              variant="outline"
              loading={signInChecking() === signIn().provider}
              onPress={() => void checkSignIn(signIn().provider)}
            />
            <If when={signInFailure()}>
              <Text class="flex-1 text-xs text-destructive">{signInFailure()}</Text>
            </If>
          </View>
        </RequestCard>
      )}
    </Each>
  );
}
