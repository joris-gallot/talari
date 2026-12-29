// The app's flows, with the steps a user takes. The gateway itself is covered by gateway/*.test.ts.
import { expect, open, test } from "nsh/test";
import { gzipSync } from "zlib";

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
  await app.waitFor("Show in menu bar");
  expect(app.windowIds()).toEqual(["main", "settings"]);
  // General first: the menu bar icon on and ⌥Space by default.
  expect(app.accessibility("id:setting-menu-bar")?.checked).toBe("true");
  await app.press("id:setting-menu-bar");
  // Offline, the gateway has listed no agents, so there is no Agents row to open.
  expect(app.count("label:Agents")).toBe(0);
  await app.press("label:Appearance");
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
  await app.press("role:button[Bubble]");
  await app.press("label:Notifications");
  await app.waitFor("Play sounds");
  expect(app.accessibility("id:setting-replies")?.checked).toBe("false");
  await app.press("id:setting-sounds");
  expect(JSON.parse(app.storage()["talari.preferences"]!)).toEqual({ appearance: "dark", theme: "talari", backdrop: null, backdropDots: false, veil: null, chrome: null, glass: false, replyStyle: "bubble", sounds: false, needsYou: true, replies: false, dictationLanguage: null, menuBar: false, shortcut: "alt+space" });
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
  await next.press("label:Appearance");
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
  await app.press("label:Appearance");
  await app.waitFor("Picture");
  expect(app.count("label:Veil")).toBe(0);
  await app.press("role:button[Choose Image]");
  await app.waitFor("Veil");
  expect(app.picks().at(-1)?.maxDimension).toBe(2560);
  const kept = () => JSON.parse(app.storage()["talari.preferences"]!) as { backdrop: string | null; veil: number | null };
  expect(kept().backdrop).toMatch(/^backdrop-\d+\.png$/);
  expect(kept().veil).toBe(null);
  await app.waitFor("60%");
  // In dots, the picture takes a lighter veil, kept with it.
  expect(app.count("id:setting-backdrop-dots")).toBe(1);
  await app.press("id:setting-backdrop-dots");
  await app.waitFor("5%");
  expect((JSON.parse(app.storage()["talari.preferences"]!) as { backdropDots: boolean }).backdropDots).toBe(true);
  const written = files[0]?.[1];
  expect(written).toBe(`/data/${kept().backdrop}`);
  await app.press("role:button[Remove]");
  await app.waitFor("Veil", { state: "gone" });
  expect(app.count("id:setting-backdrop-dots")).toBe(0);
  expect(kept().backdrop).toBe(null);
  expect(files).toEqual([["write", written], ["unlink", written]]);
});

test("Frosted Glass is kept between launches, brings the veil, and waits while a picture covers the window", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const app = await open("./App.tsx", {
    platform: "macos",
    storage: { "talari.connection": JSON.stringify({ origin }), "talari.preferences": JSON.stringify({ backdrop: "backdrop-1.png" }) },
    modules: { ...store.modules, process: { "default.dataDir": "/data" } },
  });
  await app.waitFor("Reconnecting");
  await app.keyboard.press("mod+,");
  await app.press("label:Appearance");
  await app.waitFor("The picture or the skin's background covers the window.");
  await app.press("role:button[Remove]");
  await app.waitFor("The desktop shows through the window, blurred.");
  expect(app.count("label:Veil")).toBe(0);
  await app.press("id:setting-glass");
  await app.waitFor("40%");
  const kept = () => JSON.parse(app.storage()["talari.preferences"]!) as { glass: boolean };
  expect(kept().glass).toBe(true);
});

// The app's data folder, in memory: what the skins store keeps and removes there.
function dataFolder(files: Map<string, Uint8Array | string> = new Map()) {
  const folders = new Set(["/data"]);
  const missing = (path: string) => Object.assign(new Error(`ENOENT ${path}`), { code: "ENOENT" });
  return {
    files,
    folders,
    modules: {
      process: { "default.dataDir": "/data" },
      "fs/promises": {
        mkdir: async (path: string) => {
          for (let at = path; at.length > 1; at = at.slice(0, at.lastIndexOf("/"))) folders.add(at);
        },
        writeFile: async (path: string, data: Uint8Array | string) => void files.set(path, data),
        readFile: async (path: string) => {
          const value = files.get(path);
          if (value === undefined) throw missing(path);
          // A typed array does not cross into the app as one: its bytes do, as a list.
          return typeof value === "string" ? value : Array.from(value);
        },
        readdir: async (path: string) => {
          if (!folders.has(path)) throw missing(path);
          const names = [...files.keys(), ...folders].filter((p) => p.startsWith(`${path}/`) && !p.slice(path.length + 1).includes("/"));
          return names.map((p) => p.slice(path.length + 1)).sort();
        },
        unlink: async (path: string) => {
          if (!files.delete(path)) throw missing(path);
        },
        rmdir: async (path: string) => void folders.delete(path),
      },
    },
  };
}

const pixel = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const dunesSkin = {
  format: "talari-skin/1",
  id: "dunes",
  name: "Dunes",
  description: "Sand under the hour's light",
  palette: { light: { background: "#f6efe4", primary: "#b4592f" }, dark: { background: "#17130f", primary: "#e8955f" } },
  background: { kind: "image", src: "assets/dunes.png", veil: 0.5 },
};

test("a skin file picked in Appearance is kept with its picture and picked, and Remove takes it away", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const data = dataFolder();
  const app = await open("./App.tsx", {
    platform: "macos",
    storage: { "talari.connection": JSON.stringify({ origin }) },
    modules: { ...store.modules, ...data.modules },
  });
  await app.waitFor("Reconnecting");
  const packed = new Uint8Array(gzipSync(JSON.stringify({ ...dunesSkin, assets: { "assets/dunes.png": pixel } })));
  app.onPick(() => [{ name: "dunes.talari-skin", data: packed }]);
  await app.keyboard.press("mod+,");
  await app.press("label:Appearance");
  await app.press("role:button[Add Skin]");
  await app.waitFor("Dunes");
  expect(app.picks().at(-1)?.filters.map((filter) => filter.extensions)).toEqual([["talari-skin", "json"]]);
  const theme = () => (JSON.parse(app.storage()["talari.preferences"]!) as { theme: string }).theme;
  expect(theme()).toBe("skin:dunes");
  const kept = [...data.files.keys()].sort();
  expect(kept.length).toBe(2);
  expect(kept[0]).toMatch(/^\/data\/skins\/dunes-\d+\/assets\/dunes\.png$/);
  expect(kept[1]).toMatch(/^\/data\/skins\/dunes-\d+\/skin\.json$/);
  expect(JSON.parse(data.files.get(kept[1]) as string)).toEqual(dunesSkin);

  // A file that is not a skin says why, and changes nothing.
  app.onPick(() => [{ name: "notes.json", data: new TextEncoder().encode('{"hello": 1}') }]);
  await app.press("role:button[Add Skin]");
  await app.waitFor("This is not a Talari skin (talari-skin/1).");
  expect(theme()).toBe("skin:dunes");

  await app.press("role:button[Remove]");
  await app.waitFor("Remove Dunes?");
  await app.press("id:remove-skin >> role:button[Remove]");
  await app.waitFor("Dunes", { state: "gone" });
  expect(theme()).toBe("talari");
  await app.waitUntil(() => data.files.size === 0);
  expect([...data.folders]).toEqual(["/data", "/data/skins"]);
});

test("a skin is added from a file dropped on the Theme card, or from its link", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const packed = new Uint8Array(gzipSync(JSON.stringify({ ...dunesSkin, assets: { "assets/dunes.png": pixel } })));
  const data = dataFolder(new Map<string, Uint8Array | string>([["/Users/me/Downloads/dunes.talari-skin", packed]]));
  const pond = { ...dunesSkin, id: "pond", name: "Pond", background: { kind: "color", color: "#0f1a2b" } };
  const app = await open("./App.tsx", {
    platform: "macos",
    storage: { "talari.connection": JSON.stringify({ origin }) },
    network: { "https://skins.example/pond.json": { body: pond }, "https://skins.example/missing.json": { status: 404 } },
    modules: { ...store.modules, ...data.modules },
  });
  await app.waitFor("Reconnecting");
  await app.keyboard.press("mod+,");
  await app.press("label:Appearance");
  await app.dropFiles("id:setting-theme-group", ["file:///Users/me/Downloads/dunes.talari-skin"]);
  await app.waitFor("Dunes");
  const theme = () => (JSON.parse(app.storage()["talari.preferences"]!) as { theme: string }).theme;
  expect(theme()).toBe("skin:dunes");

  await app.press("role:button[Add from Link]");
  await app.type("label:Link", "https://skins.example/missing.json");
  await app.press("id:skin-link >> role:button[Add]");
  await app.waitFor("The link answered 404.");
  await app.clear("label:Link");
  await app.type("label:Link", "https://skins.example/pond.json");
  await app.press("id:skin-link >> role:button[Add]");
  await app.waitFor("Pond");
  await app.waitFor("id:skin-link", { state: "gone" });
  expect(theme()).toBe("skin:pond");
});

test("the skins added before are read back at launch, a picked one shown", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const data = dataFolder(
    new Map<string, Uint8Array | string>([
      ["/data/skins/dunes-1/skin.json", JSON.stringify(dunesSkin)],
      ["/data/skins/dunes-1/assets/dunes.png", new Uint8Array(Buffer.from(pixel, "base64"))],
    ]),
  );
  await data.modules["fs/promises"].mkdir("/data/skins/dunes-1/assets");
  const app = await open("./App.tsx", {
    platform: "macos",
    storage: { "talari.connection": JSON.stringify({ origin }), "talari.preferences": JSON.stringify({ theme: "skin:dunes" }) },
    modules: { ...store.modules, ...data.modules },
  });
  await app.waitFor("Reconnecting");
  await app.keyboard.press("mod+,");
  await app.press("label:Appearance");
  await app.waitFor("Dunes");
  await app.waitFor("role:button[Remove]");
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

test("dictation writes what is said after the draft, and stops when the user types", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  // A packaged app: `nsh run`'s bare macOS host has no version, and no dictation.
  const packaged = { version: "1.0.0", build: 1, nshVersion: "0.0.0", packages: false };
  const app = await open("./App.tsx", {
    storage: { "talari.connection": JSON.stringify({ origin }) },
    modules: { ...store.modules, "nsh/updater": { shellInfo: packaged } },
  });
  await app.waitFor("label:Dictate");
  await app.type("label:Message", "Check the logs");
  await app.press("label:Dictate");
  await app.waitFor("label:Stop Dictation");
  await app.fake("nsh-extra/speech", "hear", ["and the timer"]);
  await app.waitUntil(() => app.value("label:Message") === "Check the logs and the timer");
  await app.fake("nsh-extra/speech", "end");
  await app.waitFor("label:Dictate");
  expect(app.value("label:Message")).toBe("Check the logs and the timer");
  // Typing while it listens: the typed text wins, and the dictation ends.
  await app.press("label:Dictate");
  await app.waitFor("label:Stop Dictation");
  await app.type("label:Message", ".");
  await app.fake("nsh-extra/speech", "hear", ["ignored"]);
  await app.waitFor("label:Dictate");
  expect(app.value("label:Message")).toBe("Check the logs and the timer.");
});
