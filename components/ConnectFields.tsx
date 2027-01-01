// A gateway to connect to, as the connect page and Add Gateway ask for it: its Webapp's address and session token, or
// its server over SSH.
import type { InputRef } from "nsh";
import { signal, View } from "nsh";
import { parseAddress } from "../gateway/protocol";
import { readDestination } from "../gateway/ssh";
import { addressErrors, connectFailure, connectSsh, type ConnectWay, connectWays, connectWith, missingToken, serverHelp } from "../store/connection";
import { Field, Segmented } from "../ui";

type Failure = ReturnType<typeof connectFailure>;

/** What the fields hold, checked once a connection is tried, and the connection they make. */
export function connectForm(initialAddress = "") {
  const way = signal<ConnectWay>("address");
  const server = signal("");
  const address = signal(initialAddress);
  const token = signal("");
  const tried = signal(false);
  const busy = signal(false);
  const failure = signal<Failure | null>(null);
  const fields: Partial<Record<"server" | "address" | "token", InputRef>> = {};

  const parsed = () => parseAddress(address());
  const destination = () => readDestination(server());
  const ssh = () => way() === "ssh";

  /** Starts over on the address way, `origin` typed in. */
  const reset = (origin: string) => {
    way.set("address");
    address.set(origin);
    server.set("");
    token.set("");
    tried.set(false);
    failure.set(null);
  };

  /** Connects, named `name` when kept; whether it did. A field it refuses shows why and takes the focus. */
  const submit = async (name?: string): Promise<boolean> => {
    if (busy()) return false;
    tried.set(true);
    failure.set(null);
    const origin = ssh() ? destination() : parsed();
    if (!origin.ok) {
      (ssh() ? fields.server : fields.address)?.focus();
      return false;
    }
    if (!ssh() && !token().trim()) {
      fields.token?.focus();
      return false;
    }
    busy.set(true);
    try {
      if (ssh()) await connectSsh(origin.origin, name);
      else await connectWith({ origin: origin.origin, token: token().trim() }, name);
      return true;
    } catch (error) {
      const next = connectFailure(error);
      failure.set(next);
      (ssh() ? fields.server : next.field === "token" ? fields.token : fields.address)?.focus();
      return false;
    } finally {
      busy.set(false);
    }
  };

  /** Another way chosen: its fields not checked until tried. */
  const choose = (next: ConnectWay) => {
    way.set(next);
    tried.set(false);
    failure.set(null);
  };

  /** A kept gateway whose token is gone: its address in, the token asked for again. */
  const askToken = (origin: string, error: unknown) => {
    reset(origin);
    failure.set(connectFailure(error));
    fields.token?.focus();
  };

  return {
    way,
    server,
    address,
    token,
    busy,
    failure,
    fields,
    reset,
    choose,
    submit,
    askToken,
    addressError: () => {
      const result = parsed();
      if (tried() && !result.ok) return addressErrors[result.reason];
      return failure()?.field === "address" ? failure()!.message : null;
    },
    tokenError: () => {
      if (tried() && !token().trim()) return missingToken;
      return failure()?.field === "token" ? failure()!.message : null;
    },
    serverError: () => {
      const result = destination();
      if (tried() && !result.ok) return result.error;
      return failure()?.message ?? null;
    },
  };
}

export type ConnectForm = ReturnType<typeof connectForm>;

/**
 * The way to connect and its fields. With `onDone` the last field submits; without, it leads to what follows.
 * `testID` prefixes the way's (`-way`) and the server's (`-server`).
 */
export function ConnectFields(props: { form: ConnectForm; testID: string; addressPlaceholder?: string; onDone?: () => void }) {
  const { form } = props;
  const last = props.onDone ? "done" : "next";
  return (
    <>
      <View class="flex-row">
        <Segmented
          label="Connect With"
          options={connectWays}
          value={form.way()}
          onChange={form.choose}
          testID={`${props.testID}-way`}
        />
      </View>
      <If when={form.way() === "ssh"}>
        <Field
          label="Server"
          value={form.server()}
          onChange={(value) => {
            form.server.set(value);
            form.failure.set(null);
          }}
          placeholder="you@server"
          error={form.serverError()}
          help={serverHelp}
          keyboardType="url"
          returnKeyType={last}
          onSubmit={props.onDone}
          ref={(input) => (form.fields.server = input)}
          testID={`${props.testID}-server`}
        />
      </If>
      <If when={form.way() === "address"}>
        <View class="gap-4">
          <Field
            label="Gateway address"
            value={form.address()}
            onChange={(value) => {
              form.address.set(value);
              if (form.failure()?.field === "address") form.failure.set(null);
            }}
            placeholder={props.addressPlaceholder}
            error={form.addressError()}
            help="On the machine Hermes runs on: hermes webapp"
            copy={{ text: "hermes webapp", label: "Copy the Webapp command" }}
            keyboardType="url"
            returnKeyType="next"
            onSubmit={() => form.fields.token?.focus()}
            ref={(input) => (form.fields.address = input)}
          />
          <Field
            label="Session token"
            value={form.token()}
            onChange={(value) => {
              form.token.set(value);
              if (form.failure()?.field === "token") form.failure.set(null);
            }}
            error={form.tokenError()}
            help="On the server: cat ~/.hermes/webapp/session-token"
            copy={{ text: "cat ~/.hermes/webapp/session-token", label: "Copy the token command" }}
            masked
            returnKeyType={last}
            onSubmit={props.onDone}
            ref={(input) => (form.fields.token = input)}
          />
        </View>
      </If>
    </>
  );
}
