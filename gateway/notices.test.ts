import { expect, test } from "nsh/test";
import { decodeEvent } from "./events";
import { noticeOf, reviewedSection, reviewLine } from "./notices";

test("a notice is read with its key, level and time; one without text is none", () => {
  expect(noticeOf({ text: " Memory provider down ", level: "warn", kind: "sticky", ttl_ms: null, key: "startup-warning.1", id: "startup-warning.1" })).toEqual({
    key: "startup-warning.1",
    text: "Memory provider down",
    detail: "",
    level: "warn",
    ttlMs: null,
  });
  // A time counts only for a notice that goes on its own; a level Talari does not know reads as info.
  expect(noticeOf({ text: "Credits low", level: "loud", kind: "ttl", ttl_ms: 8000, id: "c1", detail: "Top up soon" })).toEqual({ key: "c1", text: "Credits low", detail: "Top up soon", level: "info", ttlMs: 8000 });
  expect(noticeOf({ text: "Kept", kind: "sticky", ttl_ms: 8000 })?.ttlMs).toBeNull();
  expect(noticeOf({ text: "  " })).toBeNull();
});

test("a notice's withdrawal names its session only when Hermes says so", () => {
  expect(decodeEvent({ type: "notification.clear", session_id: "live", payload: { key: "k", scope: "session" } })).toMatchObject({ type: "notification.clear", key: "k", scope: "session" });
  expect(decodeEvent({ type: "notification.clear", session_id: "live", payload: { key: "k", scope: "account" } })).toMatchObject({ scope: "all" });
  expect(decodeEvent({ type: "notification.clear", payload: { key: "k" } })).toMatchObject({ scope: "all" });
});

test("a review's line drops Hermes' emoji, and says which settings it speaks of", () => {
  expect(reviewLine("💾 Self-improvement review: User profile updated")).toBe("Self-improvement review: User profile updated");
  expect(reviewedSection("Self-improvement review: User profile updated")).toBe("memory");
  expect(reviewedSection("Self-improvement review: Skill 'deploy' created")).toBe("skills");
});
