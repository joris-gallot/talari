import { expect, test } from "nsh/test";
import { completesCommand, slashChoicesOf, slashCommandOf, slashOutcomeOf, unavailableCommands } from "./slash";

test("a line is a command only when it starts with a slash and a name", () => {
  expect(slashCommandOf("/usage")).toEqual({ name: "usage", arg: "" });
  expect(slashCommandOf("/Title  The backup timer \n")).toEqual({ name: "title", arg: "The backup timer" });
  expect(slashCommandOf("/goal fix the timer\nthen check the logs")).toEqual({ name: "goal", arg: "fix the timer\nthen check the logs" });
  expect(slashCommandOf("/usr/local is full")).toBe(null);
  expect(slashCommandOf("run /usage")).toBe(null);
  expect(slashCommandOf("/")).toBe(null);
  expect(completesCommand("/")).toBe(true);
  expect(completesCommand("/goal one\ntwo")).toBe(false);
});

test("the commands a window cannot run are left out, Talari's own kept", () => {
  const unavailable = unavailableCommands({
    commands: {
      "/clear": { desktop: "terminal", slash_exec: true },
      "/model": { desktop: "hidden", slash_exec: true },
      "/usage": { desktop: null, slash_exec: true },
      "/handoff": { desktop: null, slash_exec: false },
    },
  });
  expect([...unavailable].sort()).toEqual(["clear", "handoff"]);
});

test("completions fill the line from the gateway's column, a command's name ready for its argument", () => {
  const result = {
    replace_from: 1,
    items: [
      { text: "usage", display: "/usage", meta: "Token usage", kind: "command" },
      { text: "/clear", display: "/clear", meta: "Clear the screen", kind: "command" },
      { text: "/backup-check", display: "/backup-check", meta: "Check the backups", kind: "skill" },
    ],
  };
  const choices = slashChoicesOf(result, "/u", new Set(["clear"]));
  expect(choices.map((c) => c.fill)).toEqual(["/usage ", "/backup-check "]);
  expect(choices[1]).toMatchObject({ label: "/backup-check", description: "Check the backups", skill: true });
  const args = slashChoicesOf({ replace_from: 13, items: [{ text: "concise", meta: "" }] }, "/personality ", new Set());
  expect(args.map((c) => c.fill)).toEqual(["/personality concise"]);
});

test("an answer reads as output, a message to send, a draft, or another command", () => {
  expect(slashOutcomeOf({ output: "42 calls", warning: "estimated" }, "usage")).toEqual({ kind: "output", text: "estimated\n42 calls" });
  expect(slashOutcomeOf({ type: "exec", output: "Saved." }, "save")).toEqual({ kind: "output", text: "Saved." });
  expect(slashOutcomeOf({ type: "skill", name: "work", message: "# Skill body", display: "/work fix it" }, "work")).toEqual({
    kind: "send",
    message: "# Skill body",
    shown: "/work fix it",
    notice: null,
    goalResume: null,
  });
  expect(slashOutcomeOf({ type: "send", message: "Fix the timer", notice: "Goal set", goal_resume: "g1" }, "goal")).toMatchObject({ kind: "send", notice: "Goal set", goalResume: "g1" });
  expect(slashOutcomeOf({ type: "prefill", message: "Undo me" }, "undo")).toEqual({ kind: "prefill", message: "Undo me", notice: null });
  expect(slashOutcomeOf({ type: "alias", target: "/usage" }, "u")).toEqual({ kind: "alias", target: "usage" });
  expect(slashOutcomeOf({ type: "skill", name: "work" }, "work")).toEqual({ kind: "output", text: "/work: nothing to send." });
  expect(slashOutcomeOf({}, "save")).toEqual({ kind: "output", text: "Done." });
  expect(slashOutcomeOf(null, "save")).toBe(null);
});
