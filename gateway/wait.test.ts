import { expect, test } from "nsh/test";
import { waitLine } from "./wait";

test("a status line that explains a wait reads as the working line says it; the spinner's words and an empty line read as none", () => {
  expect(waitLine("\u23f3 waiting on fake-model \u2014 60s waiting for the first stream chunk (auto-reconnect: stream stale watchdog in 840s)")).toBe(
    "Waiting on fake-model: 60s waiting for the first stream chunk",
  );
  expect(waitLine("\u2699 processing prompt \u2014 31%")).toBe("Processing prompt: 31%");
  expect(waitLine("\u26a0 no output from provider for 180s \u2014 reconnecting...")).toBe("No output from provider for 180s: reconnecting...");
  expect(waitLine("\u{1f310} Waiting for network \u2014 can't reach api.anthropic.com. Check your connection; Hermes retries.")).toBe(
    "Waiting for network: can't reach api.anthropic.com.",
  );
  expect(waitLine("\u0ca0_\u0ca0 brainstorming...")).toBe(null);
  expect(waitLine("")).toBe(null);
});
