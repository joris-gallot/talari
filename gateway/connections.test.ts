import { expect, test } from "nsh/test";
import { approveLabel, connectionAnswer, connectionAsk, connectionOf, missingField, targetStatus } from "./connections";

// As Hermes v1.1.2 sends it for a stdio MCP server asking for one secret.
const install = {
  op_id: "5ea0dddf0df9",
  seq: 0,
  deadline_at: 1_798_799_291.16,
  timeout_seconds: 600,
  tool_call_id: "call_2",
  targets: [
    {
      name: "echo-server",
      kind: "mcp",
      action: "install",
      state: "pending",
      resolved: false,
      required_env: [{ name: "ECHO_TOKEN", required: true, secret: true, default: "", prompt: "Enter ECHO_TOKEN" }],
      launch: { kind: "stdio", target: "echo hello", env: ["ECHO_TOKEN"] },
    },
  ],
};

test("an operation is read with its targets, their fields and what they run; one without its id is none", () => {
  expect(connectionOf(install)).toEqual({
    opId: "5ea0dddf0df9",
    seq: 0,
    deadlineAt: 1_798_799_291.16,
    settled: false,
    settledBy: null,
    targets: [
      {
        name: "echo-server",
        title: "echo-server",
        kind: "mcp",
        action: "install",
        state: "pending",
        description: "",
        detail: "",
        instructions: "",
        connectUrl: "",
        launch: "echo hello",
        fields: [{ name: "ECHO_TOKEN", required: true, secret: true, fallback: "", prompt: "Enter ECHO_TOKEN" }],
        tools: null,
      },
    ],
  });
  expect(connectionOf({ ...install, op_id: "" })).toBeNull();
  // A target of a kind or action Talari does not know is left out; a link that is no web address is not offered.
  const odd = connectionOf({ ...install, targets: [{ name: "x", kind: "robot", action: "install" }, { name: "gh", kind: "connector", action: "connect", state: "initiated", connect_url: "javascript:alert(1)", display: "GitHub", tools: ["a", "b"] }] });
  expect(odd?.targets.map((target) => [target.title, target.connectUrl, target.tools])).toEqual([["GitHub", "", 2]]);
});

test("an approval carries the credentials typed, else their defaults, and a skip none", () => {
  const target = connectionOf({
    ...install,
    targets: [{ ...install.targets[0], required_env: [...install.targets[0]!.required_env, { name: "REGION", required: false, secret: false, default: "eu", prompt: "" }] }],
  })!.targets[0]!;
  expect(missingField(target, {})).toBe(true);
  expect(missingField(target, { ECHO_TOKEN: "  " })).toBe(true);
  expect(missingField(target, { ECHO_TOKEN: "s3cret" })).toBe(false);
  expect(connectionAnswer(target, true, { ECHO_TOKEN: "s3cret" })).toEqual({ name: "echo-server", status: "approved", env: { ECHO_TOKEN: "s3cret", REGION: "eu" } });
  expect(connectionAnswer(target, false, { ECHO_TOKEN: "s3cret" })).toEqual({ name: "echo-server", status: "skipped" });
  // Tried again once failed, Hermes keeps what was sent: nothing is missing.
  expect(missingField({ ...target, state: "failed" }, {})).toBe(false);
  expect(connectionAnswer({ ...target, fields: [] }, true)).toEqual({ name: "echo-server", status: "approved" });
});

test("a card says what it asks, and each row where it stands", () => {
  const operation = connectionOf(install)!;
  expect(connectionAsk("Atlas", operation)).toBe("Atlas asks to install an MCP server");
  const [target] = operation.targets;
  expect(connectionAsk("Atlas", { ...operation, targets: [target!, { ...target!, name: "two" }] })).toBe("Atlas asks to install 2 MCP servers");
  expect(connectionAsk("Atlas", { ...operation, targets: [target!, { ...target!, kind: "connector", action: "connect" }] })).toBe("Atlas asks to change its connections");
  expect(approveLabel(target!)).toBe("Install");
  expect(approveLabel({ ...target!, state: "failed" })).toBe("Try again");
  expect(targetStatus(target!)).toBe("");
  expect(targetStatus({ ...target!, state: "connected", tools: 3 })).toBe("Installed, 3 tools");
  expect(targetStatus({ ...target!, state: "initiated", connectUrl: "https://example.com/auth" })).toBe("Waiting for the sign-in");
  expect(targetStatus({ ...target!, state: "not_connected" })).toBe("Not done");
});
