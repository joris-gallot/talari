import { expect, test } from "nsh/test";
import { signInDetail, signInOf, signInsOf, signInTitle } from "./provider-auth";

const codex = { provider: "openai-codex", provider_label: "ChatGPT or Codex Subscription", status: "stale", cli_command: "hermes auth add openai-codex --type oauth", checked_at: 1 };

test("a sign-in reads its provider, where it stands, the command that signs in again, and whose it is", () => {
  const stale = signInOf({ ...codex, reason: "refresh_rejected", detail: "Codex OAuth session expired. Sign in again." })!;
  expect([stale.status, stale.owner, stale.command]).toEqual(["stale", "default", "hermes auth add openai-codex --type oauth"]);
  expect(signInTitle(stale)).toBe("ChatGPT or Codex Subscription sign-in expired");
  expect(signInDetail(stale)).toBe("Codex OAuth session expired. Sign in again.");
  const unreachable = signInOf({ ...codex, reason: "probe_unreachable", profile: "work" })!;
  expect(unreachable.owner).toBe("work");
  expect(signInTitle(unreachable)).toBe("Could not check the ChatGPT or Codex Subscription sign-in");
  expect(signInOf({ ...codex, status: "weird" })).toBe(null);
  expect(signInsOf({ providers: [codex, { status: "stale" }] }).map((s) => s.provider)).toEqual(["openai-codex"]);
});
