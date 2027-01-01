import { expect, test } from "nsh/test";
import { previewPath, themeAskOf, themeOutcome } from "./desktop-ui";

test("a file previewed is placed on the gateway's machine, a relative one in the conversation's folder; a web address is not", () => {
  expect(previewPath("/srv/app/./src/../index.html", "/home/me")).toBe("/srv/app/index.html");
  expect(previewPath("file:///srv/My%20App/notes.md", null)).toBe("/srv/My App/notes.md");
  expect(previewPath("file://localhost/srv/notes.md", null)).toBe("/srv/notes.md");
  expect(previewPath("file://other-host/srv/notes.md", null)).toBe(null);
  expect(previewPath("./docs/plan.md", "/work/project/")).toBe("/work/project/docs/plan.md");
  expect(previewPath("src/app.ts", "/work/project")).toBe("/work/project/src/app.ts");
  expect(previewPath("src/app.ts", null)).toBe(null);
  expect(previewPath("~/notes.md", "/work/project")).toBe(null);
  expect(previewPath("http://localhost:3000", "/work/project")).toBe(null);
  expect(previewPath("  ", "/work/project")).toBe(null);
});

test("set_theme's request names its session and values; another request is not one", () => {
  expect(themeAskOf("theme.apply", { session_id: "live-1", mode: "dark", accent: " ", layout: null })).toEqual({ sessionId: "live-1", mode: "dark", accent: null, layout: null });
  expect(themeAskOf("theme.pick", { session_id: "live-1", picker: "accent" })).toBe(null);
  expect(themeAskOf("theme.apply", { mode: "dark" })).toBe(null);
});

test("set_theme applies a mode in the conversation shown, all or nothing, and says why it refuses the rest", () => {
  const ask = { sessionId: "live-1", mode: null, accent: null, layout: null };
  expect(themeOutcome({ ...ask, mode: "dark" }, true)).toEqual({ mode: "dark", answer: { success: true, applied: { mode: "dark" } } });
  expect(themeOutcome({ ...ask, mode: "system", accent: "theme" }, true)).toEqual({ mode: "system", answer: { success: true, applied: { mode: "system", accent: null } } });
  expect(themeOutcome({ ...ask, mode: "dark" }, false)).toMatchObject({ mode: null, answer: { success: false } });
  const accent = themeOutcome({ ...ask, mode: "dark", accent: "violet" }, true);
  expect(accent).toMatchObject({ mode: null, answer: { success: false } });
  expect(String(accent.answer.error)).toContain("talari-skin");
  expect(themeOutcome({ ...ask, layout: "focus" }, true)).toMatchObject({ mode: null, answer: { success: false } });
  expect(themeOutcome({ ...ask, mode: "sepia" }, true)).toMatchObject({ mode: null, answer: { success: false, available: ["light", "dark", "system"] } });
  expect(themeOutcome(ask, true)).toMatchObject({ mode: null, answer: { success: false } });
  // A skin with one palette keeps it: the model is told.
  const kept = themeOutcome({ ...ask, mode: "light" }, true, "dark").answer;
  expect(kept).toMatchObject({ success: true, applied: { mode: "light" } });
  expect(String(kept.note)).toContain("stays dark");
  expect("note" in themeOutcome({ ...ask, mode: "dark" }, true, "dark").answer).toBe(false);
});
