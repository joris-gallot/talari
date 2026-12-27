// The app's flows, with the steps a user takes. The gateway itself is covered by gateway/*.test.ts.
import { expect, open, test } from "nsh/test";

test("a first run asks for the gateway and checks the form before connecting", async () => {
  const app = await open("./App.tsx");
  await app.waitFor("Connect to Hermes");
  await app.clear("label:Gateway address");
  await app.type("label:Gateway address", "ftp://somewhere");
  await app.press("role:button[Connect]");
  await app.waitFor("Use an http:// or https:// address.");
  await app.waitFor("Paste the gateway's session token.");
});

test("an unreachable gateway is explained under the address, and the token is kept", async () => {
  // No network route is listed: the socket's handshake fails as an unreachable host does.
  const app = await open("./App.tsx");
  await app.waitFor("Connect to Hermes");
  await app.type("label:Session token", "secret-token");
  await app.press("role:button[Connect]");
  await app.waitFor("Could not reach the gateway. Check the address and your tunnel or network.");
  expect(app.value("label:Session token")).toBe("secret-token");
});

// The system's credential store, kept in the test: never the machine's own.
function keychain(saved: Record<string, string> = {}) {
  const calls: string[][] = [];
  const key = (service: string, account: string) => `${service} ${account}`;
  return {
    saved,
    calls,
    modules: {
      "talari-native": {
        "Secrets.get": (service: string, account: string) => {
          calls.push(["get", service, account]);
          return saved[key(service, account)] ?? null;
        },
        "Secrets.set": (service: string, account: string, secret: string) => {
          calls.push(["set", service, account]);
          saved[key(service, account)] = secret;
        },
        "Secrets.remove": (service: string, account: string) => {
          calls.push(["remove", service, account]);
          delete saved[key(service, account)];
        },
      },
    },
  };
}

const origin = "http://127.0.0.1:9120";

test("a token an earlier version saved in the app's storage moves to the keychain", async () => {
  const store = keychain();
  const app = await open("./App.tsx", {
    storage: { "talari.connection": JSON.stringify({ origin, token: "old-token" }) },
    modules: store.modules,
  });
  await app.waitUntil(() => !app.storage()["talari.connection"]?.includes("token"));
  expect(JSON.parse(app.storage()["talari.connection"]!)).toEqual({ origin });
  expect(Object.entries(store.saved)).toEqual([[`dev.jorisgallot.talari.dev ${origin}`, "old-token"]]);
  // It still connects with it: the workspace shows, reconnecting to the unreachable gateway.
  await app.waitFor("Reconnecting");
});

test("the token comes back from the keychain at start, under the saved gateway", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const app = await open("./App.tsx", {
    storage: { "talari.connection": JSON.stringify({ origin }) },
    modules: store.modules,
  });
  await app.waitFor("Reconnecting");
  expect(store.calls).toEqual([["get", "dev.jorisgallot.talari.dev", origin]]);
});

test("a gateway whose token is gone from the keychain is asked for again", async () => {
  const store = keychain();
  const app = await open("./App.tsx", {
    storage: { "talari.connection": JSON.stringify({ origin }) },
    modules: store.modules,
  });
  await app.waitFor("Connect to Hermes");
});

test("disconnecting asks first, then forgets the token in the keychain and the address", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const app = await open("./App.tsx", {
    platform: "macos",
    storage: { "talari.connection": JSON.stringify({ origin }) },
    modules: store.modules,
  });
  await app.waitFor("Reconnecting");
  await app.press("role:button[Settings]");
  await app.press("label:Gateway");
  await app.waitFor(`text:${origin}`);
  await app.press("role:button[Disconnect]");
  await app.waitFor("Disconnect from this gateway?");
  await app.press("role:button[Cancel]");
  expect(store.saved).not.toEqual({});
  await app.press("role:button[Disconnect]");
  await app.press("id:disconnect-dialog >> role:button[Disconnect]");
  await app.waitFor("Connect to Hermes");
  expect(store.saved).toEqual({});
  expect(app.storage()["talari.connection"]).toBe(undefined);
  expect(app.windowIds()).toEqual(["main"]);
});

test("Settings opens once, on the page it was left on, and keeps the preferences between launches", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const app = await open("./App.tsx", {
    platform: "macos",
    storage: { "talari.connection": JSON.stringify({ origin }), "talari.preferences": JSON.stringify({ replies: false }) },
    modules: store.modules,
  });
  await app.waitFor("Reconnecting");
  await app.keyboard.press("mod+,");
  await app.waitFor("Appearance");
  expect(app.windowIds()).toEqual(["main", "settings"]);
  // Offline, the gateway has listed no agents, so there is no Agents row to open.
  expect(app.count("label:Agents")).toBe(0);
  // The segmented control's track is the foreground at 5%: dark text on light, light text on dark.
  const track = () => app.viewStyle("id:setting-appearance")!.backgroundColor;
  const light = track();
  await app.press("role:button[Dark]");
  expect(track()).not.toBe(light);
  // Offline before any handshake, no agent has a skin yet: Hermes Skin is picked, Talari's colors still show.
  await app.waitFor("Hermes' stock skin");
  await app.press("id:setting-theme-hermes");
  expect(app.accessibility("id:setting-theme-hermes")?.pressed).toBe("true");
  expect(app.accessibility("id:setting-theme-talari")?.pressed).toBe("false");
  await app.press("id:setting-theme-talari");
  await app.press("label:Notifications");
  await app.waitFor("Play sounds");
  expect(app.accessibility("id:setting-replies")?.checked).toBe("false");
  await app.press("id:setting-sounds");
  expect(JSON.parse(app.storage()["talari.preferences"]!)).toEqual({ appearance: "dark", theme: "talari", backdrop: null, veil: null, sounds: false, needsYou: true, replies: false });
  await app.press("label:Gateway");
  await app.waitFor("Session token");
  await app.press("role:button[Save Token]");
  await app.waitFor("Paste the gateway's session token.");
  await app.keyboard.press("mod+,");
  expect(app.windowIds()).toEqual(["main", "settings"]);
  await app.waitFor("Session token");
  await app.window("settings").pressClose();
  expect(app.windowIds()).toEqual(["main"]);

  // The next launch keeps the appearance picked over the system's.
  const next = await open("./App.tsx", {
    platform: "macos",
    colorScheme: "light",
    storage: { "talari.connection": JSON.stringify({ origin }), "talari.preferences": app.storage()["talari.preferences"]! },
    modules: store.modules,
  });
  await next.waitFor("Reconnecting");
  await next.keyboard.press("mod+,");
  await next.waitFor("Appearance");
  expect(next.viewStyle("id:setting-appearance")!.backgroundColor).not.toBe(light);
});

test("a background picture shows behind the conversations under its veil, and goes with Remove", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  // Headless runs have no data folder: the files written and removed are counted instead.
  const files: string[][] = [];
  const app = await open("./App.tsx", {
    platform: "macos",
    storage: { "talari.connection": JSON.stringify({ origin }) },
    modules: {
      ...store.modules,
      process: { "default.dataDir": "/data" },
      "fs/promises": {
        writeFile: (path: string) => void files.push(["write", path]),
        unlink: (path: string) => void files.push(["unlink", path]),
      },
    },
  });
  await app.waitFor("Reconnecting");
  // A PNG of one pixel.
  const picture = new Uint8Array(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64"));
  app.onPick(() => [{ name: "dune.png", type: "image/png", data: picture }]);
  await app.keyboard.press("mod+,");
  await app.waitFor("Picture");
  expect(app.count("label:Veil")).toBe(0);
  await app.press("role:button[Choose Image]");
  await app.waitFor("Veil");
  expect(app.picks().at(-1)?.maxDimension).toBe(2560);
  const kept = () => JSON.parse(app.storage()["talari.preferences"]!) as { backdrop: string | null; veil: number | null };
  expect(kept().backdrop).toMatch(/^backdrop-\d+\.png$/);
  expect(kept().veil).toBe(null);
  await app.waitFor("60%");
  const written = files[0]?.[1];
  expect(written).toBe(`/data/${kept().backdrop}`);
  await app.press("role:button[Remove]");
  await app.waitFor("Veil", { state: "gone" });
  expect(kept().backdrop).toBe(null);
  expect(files).toEqual([["write", written], ["unlink", written]]);
});

test("searching with the sidebar hidden shows it and puts the typing in its search", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const app = await open("./App.tsx", {
    storage: { "talari.connection": JSON.stringify({ origin }) },
    modules: store.modules,
  });
  await app.waitFor("Reconnecting");
  await app.keyboard.press("mod+b");
  await app.waitFor("label:Show sidebar");
  await app.keyboard.press("mod+k");
  await app.waitFor("label:Hide sidebar");
  await app.keyboard.press("a");
  expect(app.value("label:Search conversations")).toBe("a");
});

test("the sidebar comes back hidden or at the width it was left at", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const hidden = await open("./App.tsx", {
    storage: { "talari.connection": JSON.stringify({ origin }), "talari.workspace": JSON.stringify({ sidebar: false, width: 300 }) },
    modules: store.modules,
  });
  await hidden.waitFor("label:Show sidebar");
  await hidden.keyboard.press("mod+b");
  await hidden.waitFor("label:Hide sidebar");
  expect(JSON.parse(hidden.storage()["talari.workspace"]!)).toEqual({ sidebar: true, width: 300 });

  const shown = await open("./App.tsx", {
    storage: { "talari.connection": JSON.stringify({ origin }), "talari.workspace": JSON.stringify({ sidebar: true, width: 900 }) },
    modules: store.modules,
  });
  await shown.waitFor("label:Hide sidebar");
  await shown.wait(100);
  expect(shown.layout("label:Search conversations")!.width).toBeLessThan(420);
});

test("files dropped on the conversation wait in the composer until removed", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const app = await open("./App.tsx", {
    storage: { "talari.connection": JSON.stringify({ origin }) },
    modules: store.modules,
    platform: "macos",
  });
  await app.waitFor("Reconnecting");
  const here = (path: string) => new URL(path, import.meta.url).href;
  await app.dropFiles("text:What should Hermes do?", [here("./brand/talari-icon-macos.png"), here("./LICENSE")]);
  await app.waitFor("label:Remove talari-icon-macos.png");
  await app.waitFor("text:LICENSE");
  await app.press("label:Remove LICENSE");
  await app.waitUntil(() => app.count("text:LICENSE") === 0);
  expect(app.count("label:Remove talari-icon-macos.png")).toBe(1);
});

test("closing the window hides it, and the Dock or a command brings it back as it was", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const app = await open("./App.tsx", {
    platform: "macos",
    storage: { "talari.connection": JSON.stringify({ origin }) },
    modules: store.modules,
  });
  await app.waitFor("Reconnecting");
  await app.type("label:Message", "a draft");
  await app.window("main").pressClose();
  expect(app.quit()).toBe(false);
  expect(app.windowIds()).toEqual(["main"]);
  expect(app.window("main").state()?.visible).toBe(false);
  await app.reopen();
  expect(app.window("main").state()?.visible).toBe(true);
  expect(app.value("label:Message")).toBe("a draft");
  // ⌘W is the system's own close (the menu's role), which only a real target runs.
  await app.window("main").pressClose();
  expect(app.window("main").state()?.visible).toBe(false);
  await app.keyboard.press("mod+n");
  expect(app.window("main").state()?.visible).toBe(true);
});
