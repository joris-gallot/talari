// The command palette against the web demo's gateway: its agents, conversations and themes.
import { expect, open, test } from "nsh/test";

const field = "label:Search conversations and commands";

test("⌘K opens the palette on recent conversations and commands, and what is chosen there runs", async () => {
  const app = await open("../App.tsx", { platform: "web", width: 1180, height: 780, host: { params: { conversation: "new" } } });
  await app.waitFor("Release checklist for the web app");
  await app.keyboard.press("mod+k");
  await app.waitFor(field);
  await app.waitFor("text:Recent Conversations");
  expect(app.shows("text:Commands")).toBe(true);
  expect(app.shows("text:Themes")).toBe(false);

  // A stored conversation, found by its title, opens.
  await app.type(field, "backup timer");
  await app.waitFor("id:command-palette >> text:Why is the backup timer failing?");
  await app.keyboard.press("enter");
  await app.waitUntil(() => !app.shows(field));
  await app.waitFor("text:Why is the backup timer failing on the server?");

  // A theme is put on.
  await app.keyboard.press("mod+k");
  await app.type(field, "rivage");
  await app.waitFor("text:Themes");
  // The footer names what Return does to the entry highlighted.
  await app.waitFor("id:command-palette >> text:Apply Theme");
  expect(app.shows("id:command-palette >> text:Navigate")).toBe(true);
  await app.keyboard.press("enter");
  await app.waitUntil(() => JSON.parse(app.storage()["talari.preferences"] ?? "{}").theme === "skin:rivage");

  // A new conversation starts with the agent named.
  await app.keyboard.press("mod+k");
  await app.type(field, "new conversation with juniper");
  await app.waitFor("text:New Conversation with Juniper");
  await app.keyboard.press("enter");
  await app.waitFor("label:Agent: Juniper");
});

test("the palette opens an agent's section of Agent Settings, and Escape clears the query before it closes", async () => {
  const app = await open("../App.tsx", { platform: "web", width: 1180, height: 780 });
  await app.waitFor("Release checklist for the web app");
  await app.keyboard.press("mod+k");
  await app.type(field, "memory scout");
  await app.waitFor("text:Agent Settings");
  expect(app.count("id:command-palette >> text:Memory")).toBe(1);
  await app.keyboard.press("escape");
  await app.waitUntil(() => app.value(field) === "");
  expect(app.shows(field)).toBe(true);
  await app.keyboard.press("escape");
  await app.waitUntil(() => !app.shows(field));
  // A press beside it closes it too.
  await app.keyboard.press("mod+k");
  await app.waitFor(field);
  await app.press("id:command-palette-backdrop", { position: { x: 40, y: 700 } });
  await app.waitUntil(() => !app.shows(field));

  await app.keyboard.press("mod+k");
  await app.type(field, "memory scout");
  await app.waitFor("id:command-palette >> text:Memory");
  await app.keyboard.press("enter");
  await app.waitFor("text:What this agent remembers between conversations. It writes these itself: change or remove one that is wrong.");
  expect(app.shows("text:Scout")).toBe(true);
});

test("the keys keep the row after the highlight in view, the pointer over the last row in view scrolls nothing", async () => {
  const app = await open("../App.tsx", { platform: "web", width: 1180, height: 780 });
  await app.waitFor("Release checklist for the web app");
  await app.keyboard.press("mod+k");
  await app.waitFor("text:Recent Conversations");
  const top = app.layout("id:command-palette >> text:Recent Conversations")!.y;
  const bottom = app.layout("id:command-palette >> text:Navigate")!.y;
  // The rows fully in view: the texts in the palette's list, between its first heading and the footer.
  const rows = () =>
    [...new Set(app.texts())]
      .map((label) => ({ label, at: app.count(`id:command-palette >> text:${label}`) === 1 ? app.layout(`id:command-palette >> text:${label}`) : null }))
      .filter((row): row is { label: string; at: NonNullable<typeof row.at> } => !!row.at && row.at.y > top && row.at.y + row.at.height < bottom - 12);
  const first = rows()[0]!;
  const lastShown = rows().reduce((low, row) => (row.at.y > low.at.y ? row : low));
  await app.hover(`id:command-palette >> text:${lastShown.label}`);
  await app.wait(100);
  expect(app.layout(`id:command-palette >> text:${first.label}`)?.y).toBe(first.at.y);
  // Down from there brings the next row into view.
  await app.keyboard.press("down");
  await app.wait(100);
  expect(app.layout(`id:command-palette >> text:${first.label}`)?.y ?? -Infinity).toBeLessThan(first.at.y);
});
