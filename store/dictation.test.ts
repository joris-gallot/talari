import { expect, test } from "nsh/test";
import { dictatedDraft } from "./dictation";

test("dictated words go after the draft, on its line, or alone in an empty one", () => {
  expect(dictatedDraft("", " hello there ")).toBe("hello there");
  expect(dictatedDraft("Check the logs", "and the timer")).toBe("Check the logs and the timer");
  expect(dictatedDraft("First line\n", "second")).toBe("First line\nsecond");
  expect(dictatedDraft("Ends with a space ", "more")).toBe("Ends with a space more");
  expect(dictatedDraft("Unchanged", "  ")).toBe("Unchanged");
});
