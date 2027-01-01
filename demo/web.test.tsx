// Talari in a browser: its own demo, and the page around it through `host` (AGENTS.md, The web demo).
import { expect, open, test } from "nsh/test";

type Posted = { theme: string; name: string; appearance: string; light: Record<string, string>; dark: Record<string, string> };

const lastTheme = (posts: readonly { name: string; data: unknown }[]) => posts.filter((post) => post.name === "talari.theme").at(-1)?.data as Posted | undefined;

test("on the web Talari opens on its demo, posts its theme, and shows and sends what the page asks", async () => {
  const app = await open("../App.tsx", { platform: "web", width: 1180, height: 780, host: { handlers: { "talari.theme": null } } });
  await app.waitFor("Why is the backup timer failing?");
  await app.waitUntil(() => lastTheme(app.host.posts())?.theme === "talari");
  const talari = lastTheme(app.host.posts())!.light.background;
  expect(talari).toBeTruthy();
  expect(app.shows("Connect to Hermes")).toBe(false);

  await app.host.send("talari.showTheme", { theme: "plume" });
  await app.waitUntil(() => lastTheme(app.host.posts())?.theme === "plume");
  expect(lastTheme(app.host.posts())!.name).toBe("Plume");
  expect(lastTheme(app.host.posts())!.light.background).not.toBe(talari);
  // A theme Talari does not have leaves the one shown.
  await app.host.send("talari.showTheme", { theme: "nowhere" });
  expect(lastTheme(app.host.posts())!.theme).toBe("plume");

  await app.host.send("talari.sendMessage", { text: "Make me a theme for the evening" });
  await app.waitFor("role:button[Apply]", { timeout: 30_000 });
  await app.press("role:button[Apply]");
  await app.waitUntil(() => lastTheme(app.host.posts())?.theme === "horizon");
  expect(lastTheme(app.host.posts())!.name).toBe("Horizon");
});

test("on the web Talari opens on the theme the page launched it with", async () => {
  const app = await open("../App.tsx", { platform: "web", width: 1180, height: 780, host: { params: { theme: "rivage" }, handlers: { "talari.theme": null } } });
  await app.waitUntil(() => lastTheme(app.host.posts())?.theme === "rivage");
  expect(app.host.posts().filter((post) => post.name === "talari.theme").map((post) => (post.data as Posted).theme)).toEqual(["rivage"]);
});

test("on the web Settings leaves out what only the Mac app does", async () => {
  const app = await open("../App.tsx", { platform: "web", width: 1180, height: 780 });
  await app.waitFor("Why is the backup timer failing?");
  await app.press("Settings");
  await app.waitFor("Appearance");
  expect(app.shows("Show in menu bar")).toBe(false);
  await app.press("Notifications");
  await app.waitFor("Play sounds");
  expect(app.shows("When an agent needs you")).toBe(false);
  await app.press("Gateway");
  await app.waitFor("text:This demo talks to a scripted gateway running in your browser. The Mac app connects to your own Hermes gateway.");
  expect(app.shows("text:In your browser")).toBe(true);
  expect(app.shows("text:https://demo.talari.invalid")).toBe(false);
  expect(app.shows("Disconnect")).toBe(false);
  expect(app.shows("Save Token")).toBe(false);
});

test("an empty conversation offers to ask its agent for a skin, installing the Talari Skins skill first, until a reply's skin is applied", async () => {
  const app = await open("../App.tsx", { platform: "web", width: 1180, height: 780, host: { params: { conversation: "new" } } });
  await app.waitFor("role:button[Ask Atlas for a Skin]");
  await app.waitFor("text:Installs the Talari Skins skill on Atlas first.");
  await app.press("role:button[Ask Atlas for a Skin]");
  await app.waitUntil(() => app.value("label:Message") === "Make me a Talari skin: ");
  expect(app.shows("text:Installs the Talari Skins skill on Atlas first.")).toBe(false);

  // Installed, Appearance says so for the open conversation's agent.
  await app.press("Settings");
  await app.waitFor("text:Installed on Atlas");
  await app.keyboard.press("escape");

  await app.type("label:Message", "the evening");
  await app.keyboard.press("enter");
  await app.waitFor("role:button[Apply]", { timeout: 30_000 });
  await app.press("role:button[Apply]");
  await app.waitFor("text:Applied");
  await app.press("label:New conversation");
  await app.waitFor("What should Atlas do?");
  await app.wait(100);
  expect(app.shows("role:button[Ask Atlas for a Skin]")).toBe(false);
});
