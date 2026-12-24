// First run (or after Disconnect): the gateway's address and its session token.
import type { InputRef } from "nsh";
import { signal, Text, View } from "nsh";
import { RpcError } from "../gateway/client";
import { parseAddress } from "../gateway/protocol";
import { connectWith, TokenNotSaved } from "../store/connection";
import { Button, Field, WindowBar } from "../ui";

const addressErrors = {
  empty: "Enter the gateway's address, like http://127.0.0.1:9120.",
  invalid: "Enter an address like http://127.0.0.1:9120.",
  scheme: "Use an http:// or https:// address.",
} as const;

/** What a failed connection means for the person typing. */
function connectError(error: unknown): { field: "address" | "token"; message: string } {
  if (error instanceof TokenNotSaved)
    return { field: "token", message: "Could not save the token in your keychain. Allow Talari to use it, then try again." };
  const code = error instanceof RpcError ? error.code : null;
  switch (code) {
    case "unauthorized":
      return { field: "token", message: "The gateway refused this token. Copy it again from the server." };
    case "refused":
      return { field: "address", message: "The gateway refused the connection: chat may be disabled on it." };
    case "not-ready":
      return { field: "address", message: "The gateway is starting. Try again in a moment." };
    case "timeout":
      return { field: "address", message: "The gateway did not answer. Check the address and that it is running." };
    default:
      return { field: "address", message: "Could not reach the gateway. Check the address and your tunnel or network." };
  }
}

export function ConnectPage() {
  const address = signal("http://127.0.0.1:9120");
  const token = signal("");
  const tried = signal(false);
  const busy = signal(false);
  const failure = signal<{ field: "address" | "token"; message: string } | null>(null);
  let addressField: InputRef | undefined;
  let tokenField: InputRef | undefined;

  const parsed = () => parseAddress(address());
  const addressError = () => {
    const result = parsed();
    if (tried() && !result.ok) return addressErrors[result.reason];
    return failure()?.field === "address" ? failure()!.message : null;
  };
  const tokenError = () => {
    if (tried() && !token().trim()) return "Paste the gateway's session token.";
    return failure()?.field === "token" ? failure()!.message : null;
  };

  const submit = async () => {
    tried.set(true);
    failure.set(null);
    const result = parsed();
    if (!result.ok) return addressField?.focus();
    if (!token().trim()) return tokenField?.focus();
    busy.set(true);
    try {
      await connectWith({ origin: result.origin, token: token().trim() });
    } catch (error) {
      const next = connectError(error);
      failure.set(next);
      (next.field === "token" ? tokenField : addressField)?.focus();
    } finally {
      busy.set(false);
    }
  };

  return (
    <View class="flex-1 bg-background">
      <WindowBar />
      <View class="flex-1 items-center justify-center px-6 pb-11">
        <View class="w-full max-w-sm gap-6">
          <View class="gap-1.5">
            <Text role="header" class="text-xl font-semibold text-foreground">
              Connect to Hermes
            </Text>
            <Text class="text-sm text-muted-foreground">
              Talari talks to a running Hermes gateway. Use its Webapp address, through your tunnel if it runs on a server.
            </Text>
          </View>
          <View class="gap-4">
            <Field
              label="Gateway address"
              value={address()}
              onChange={(value) => {
                address.set(value);
                if (failure()?.field === "address") failure.set(null);
              }}
              error={addressError()}
              keyboardType="url"
              returnKeyType="next"
              onSubmit={() => tokenField?.focus()}
              ref={(input) => (addressField = input)}
            />
            <Field
              label="Session token"
              value={token()}
              onChange={(value) => {
                token.set(value);
                if (failure()?.field === "token") failure.set(null);
              }}
              error={tokenError()}
              help="On the server: cat ~/.hermes/webapp/session-token"
              masked
              returnKeyType="done"
              onSubmit={() => void submit()}
              ref={(input) => (tokenField = input)}
            />
          </View>
          <Button label={busy() ? "Connecting" : "Connect"} variant="primary" loading={busy()} onPress={() => void submit()} />
        </View>
      </View>
    </View>
  );
}
