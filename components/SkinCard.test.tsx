// The skin cards of a reply: Talari keeps a skin only on a press, and a refused one asks Hermes for a fix.
import { expect, open, test } from "nsh/test";

// What keeping a skin writes in the app's data folder, held in memory by the path under it.
function dataFolder() {
  const files = new Map<string, string>();
  const under = (path: string) => path.slice(path.indexOf("/skins/"));
  return {
    files,
    modules: {
      "fs/promises": {
        mkdir: async () => {},
        writeFile: async (path: string, data: string) => void files.set(under(path), data),
        readdir: async () => [],
        unlink: async (path: string) => void files.delete(under(path)),
        rmdir: async () => {},
      },
      // nsh-core's WGSL check, as it says an identifier is missing.
      "talari-native": {
        "Wgsl.check": (source: string) => {
          const at = source.split("\n").findIndex((line) => line.includes("gust"));
          return at < 0 ? null : `${at + 1}:${source.split("\n")[at].indexOf("gust") + 1}: no definition in scope for identifier: \`gust\``;
        },
        // A sprite's picture made clear where its key was.
        "Picture.key": (_bytes: Uint8Array, key: string) => (key === "#ff00ff" ? new Uint8Array([7]) : null),
      },
    },
  };
}

test("a skin's card keeps it on Save, picks it on Apply, and shows its JSON", async () => {
  const data = dataFolder();
  const app = await open("./SkinCard.fixture.tsx", { platform: "macos", width: 900, height: 900, modules: data.modules });
  await app.waitFor("Writing a Skin");
  await app.waitFor("Tide");
  await app.waitFor("By Hermes");
  expect(app.texts("id:theme")[0]).toBe("talari");
  expect(data.files.size).toBe(0);

  await app.press("id:tide >> role:button[Save]");
  await app.waitFor("id:tide >> role:button[Saved]");
  expect(app.texts("id:theme")[0]).toBe("talari");
  const kept = [...data.files.keys()];
  expect(kept.length).toBe(1);
  expect(kept[0]).toMatch(/^\/skins\/tide-\d+\/skin\.json$/);

  await app.press("id:tide >> role:button[Apply]");
  await app.waitFor("id:tide >> role:button[Applied]");
  expect(app.texts("id:theme")[0]).toBe("skin:tide");
  // Already kept as it is: Apply picks it without writing it again.
  expect([...data.files.keys()]).toEqual(kept);

  await app.press("id:tide >> role:button[View JSON]");
  await app.waitUntil(() => app.texts("id:tide").join("").includes('"id": "tide"'));
  await app.press("id:tide >> role:button[Hide JSON]");
  await app.waitFor("id:tide >> role:button[View JSON]");
});

test("a skin that carries a file is refused, and Ask for a Fix puts the reason in the draft", async () => {
  const data = dataFolder();
  const app = await open("./SkinCard.fixture.tsx", { platform: "macos", width: 900, height: 900, modules: data.modules });
  await app.waitFor("id:carrying >> text:This skin cannot be used");
  const why = "A skin in a reply cannot carry files: its pictures and videos must be https links, or pictures on the agent's machine by their absolute path.";
  await app.waitFor(why);
  await app.press("id:carrying >> role:button[Ask for a Fix]");
  expect(app.texts("id:draft")[0]).toBe(`The talari-skin block in your reply was refused: ${why} Please fix it and send the whole block again.`);
});

test("a skin showing pictures on the agent's machine keeps a copy of them, its sprite's keyed, and still reads as applied", async () => {
  const data = dataFolder();
  const app = await open("./SkinCard.fixture.tsx", { platform: "macos", width: 900, height: 900, modules: data.modules });
  await app.waitFor("id:painted >> text:Painted");
  await app.press("id:painted >> role:button[Apply]");
  await app.waitFor("id:painted >> role:button[Applied]");
  expect(app.texts("id:theme")[0]).toBe("skin:painted");
  const kept = [...data.files.keys()].map((path) => path.replace(/painted-\d+/, "painted")).sort();
  expect(kept).toEqual([
    "/skins/painted/assets/file-1.png",
    "/skins/painted/assets/keyed-1.png",
    "/skins/painted/skin.json",
    "/skins/painted/source.json",
  ]);
  const json = JSON.parse([...data.files.entries()].find(([path]) => path.endsWith("/skin.json"))![1]);
  expect(json.background.src).toBe("assets/file-1.png");
  expect(json.background.sprites).toEqual([{ src: "assets/keyed-1.png", at: [0.3, 0.9] }]);
});

test("a skin whose variant's shader does not compile is refused, saying where, before it can be kept", async () => {
  const data = dataFolder();
  const app = await open("./SkinCard.fixture.tsx", { platform: "macos", width: 900, height: 900, modules: data.modules });
  const why = "Variant 1's effect does not compile, at line 3, column 24 of its WGSL: no definition in scope for identifier: `gust`.";
  await app.waitFor("id:stormy >> text:This skin cannot be used");
  await app.waitFor(why);
  expect(app.shows("id:stormy >> role:button[Apply]")).toBe(false);
  await app.press("id:stormy >> role:button[Ask for a Fix]");
  expect(app.texts("id:draft")[0]).toBe(`The talari-skin block in your reply was refused: ${why} Please fix it and send the whole block again.`);
  // The skins without one keep their cards.
  expect(app.shows("id:tide >> role:button[Apply]")).toBe(true);
});
