import { expect, test } from "nsh/test";
import { dictatedDraft, dictationLanguageChoices, dictationLanguageName, dictationLanguages } from "./dictation";

test("dictated words go after the draft, on its line, or alone in an empty one", () => {
  expect(dictatedDraft("", " hello there ")).toBe("hello there");
  expect(dictatedDraft("Check the logs", "and the timer")).toBe("Check the logs and the timer");
  expect(dictatedDraft("First line\n", "second")).toBe("First line\nsecond");
  expect(dictatedDraft("Ends with a space ", "more")).toBe("Ends with a space more");
  expect(dictatedDraft("Unchanged", "  ")).toBe("Unchanged");
});

test("dictation offers Automatic, then the Mac's languages, then the others", () => {
  const choices = dictationLanguageChoices("en-FR", ["en-FR", "fr-FR", "fr-CA", "xx-YY"]);
  expect(choices[0]).toEqual({ value: "auto", title: "Automatic (English)", keywords: ["system"] });
  expect(choices.slice(1, 4).map((choice) => [choice.value, choice.group])).toEqual([
    ["en-US", "Your Mac's Languages"],
    ["fr-FR", "Your Mac's Languages"],
    ["fr-CA", "Your Mac's Languages"],
  ]);
  expect(choices.filter((choice) => choice.value === "fr-FR").length).toBe(1);
  expect(choices.length).toBe(dictationLanguages.length + 1);
});

test("a language tag reads as its name, else as itself", () => {
  expect(dictationLanguageName("fr-FR")).toBe("French (France)");
  expect(dictationLanguageName("fr-LU")).toBe("French (France)");
  expect(dictationLanguageName("xx-YY")).toBe("xx-YY");
});
