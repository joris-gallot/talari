import { expect, test } from "nsh/test";
import { askOf } from "./asks";

test("a sudo or secret request is an ask of its session; anything else is left to other windows", () => {
  expect(askOf("r1", "sudo", { session_id: "live-1", command: "systemctl restart backup" })).toEqual({
    id: "r1",
    sessionId: "live-1",
    kind: "sudo",
    name: "",
    detail: "systemctl restart backup",
  });
  expect(askOf("r2", "secret", { session_id: "live-1", env_var: "GITHUB_TOKEN", prompt: "A token with repo scope" })).toMatchObject({
    kind: "secret",
    name: "GITHUB_TOKEN",
    detail: "A token with repo scope",
  });
  expect(askOf("r3", "secret", { session_id: "live-1" })).toBe(null);
  expect(askOf("r4", "clarify", { session_id: "live-1", questions: [] })).toBe(null);
  expect(askOf("r5", "sudo", {})).toBe(null);
});
