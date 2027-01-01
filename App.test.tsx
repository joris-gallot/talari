// The app's flows, with the steps a user takes. The gateway itself is covered by gateway/*.test.ts.
import { expect, open, test } from "nsh/test";
import { gzipSync } from "zlib";
import { readSkinPackage } from "./gateway/skin-package";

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

test("the Hermes on this Mac is offered with the token its Webapp wrote, and says when the Webapp is not running", async () => {
  const store = keychain();
  const tokenFile = "/Users/me/.hermes/webapp/session-token";
  const read: string[] = [];
  const app = await open("./App.tsx", {
    platform: "macos",
    modules: {
      ...store.modules,
      os: { homedir: () => "/Users/me" },
      "fs/promises": {
        stat: (path: string) => {
          if (path !== tokenFile) throw missing(path);
          return { size: 44 };
        },
        readFile: (path: string) => {
          if (path !== tokenFile) throw missing(path);
          read.push(path);
          return "local-token\n";
        },
      },
    },
  });
  await app.waitFor("On This Mac");
  await app.waitFor("text:http://127.0.0.1:9120");
  // No network route is listed: the Webapp does not answer, as when it is not running.
  await app.press("role:button[Connect to the Hermes on this Mac]");
  await app.waitFor("Hermes' Webapp is not running on this Mac. Start it with hermes webapp.");
  expect(read).toEqual([tokenFile]);
  expect(store.calls.filter(([call]) => call === "set")).toEqual([]);
});

test("Settings' Gateway offers the Hermes on this Mac beside the gateways kept, until one of them is it", async () => {
  const home = "http://10.0.0.5:9120";
  const store = keychain({ [`dev.jorisgallot.talari.dev ${home}`]: "kept-token" });
  const tokenFile = "/Users/me/.hermes/webapp/session-token";
  const app = await open("./App.tsx", {
    platform: "macos",
    storage: {
      "talari.connection": JSON.stringify({ origin: home }),
      "talari.gateways": JSON.stringify([{ id: "home", name: "Home", origin: home }]),
    },
    modules: {
      ...store.modules,
      os: { homedir: () => "/Users/me" },
      "fs/promises": {
        stat: (path: string) => {
          if (path !== tokenFile) throw missing(path);
          return { size: 44 };
        },
        readFile: (path: string) => {
          if (path !== tokenFile) throw missing(path);
          return "local-token\n";
        },
      },
    },
  });
  await app.waitFor("Reconnecting");
  await app.press("role:button[Settings]");
  await app.press("label:Gateway");
  await app.waitFor("id:local-hermes >> text:http://127.0.0.1:9120");
  await app.press("role:button[Connect to the Hermes on this Mac]");
  await app.waitFor("Hermes' Webapp is not running on this Mac. Start it with hermes webapp.");
  // Nothing kept for it while it does not answer.
  expect(JSON.parse(app.storage()["talari.gateways"]!).map((gateway: { id: string }) => gateway.id)).toEqual(["home"]);
});

test("Settings' Gateway leaves out On This Mac once a gateway kept is at its address", async () => {
  const local = "http://127.0.0.1:9120";
  const store = keychain({ [`dev.jorisgallot.talari.dev ${local}`]: "kept-token" });
  const app = await open("./App.tsx", {
    platform: "macos",
    storage: {
      "talari.connection": JSON.stringify({ origin: local }),
      "talari.gateways": JSON.stringify([{ id: "mac", name: "This Mac", origin: local }]),
    },
    modules: {
      ...store.modules,
      os: { homedir: () => "/Users/me" },
      "fs/promises": { stat: () => ({ size: 44 }) },
    },
  });
  await app.waitFor("Reconnecting");
  await app.press("role:button[Settings]");
  await app.press("label:Gateway");
  await app.waitFor("id:gateways >> text:This Mac");
  await app.wait(100);
  expect(app.count("id:local-hermes")).toBe(0);
});

test("without the Webapp's token on this Mac, only the form shows", async () => {
  const app = await open("./App.tsx", {
    platform: "macos",
    modules: { os: { homedir: () => "/Users/me" }, "fs/promises": { stat: (path: string) => { throw missing(path); } } },
  });
  await app.waitFor("Connect to Hermes");
  await app.wait(100);
  expect(app.count("text:On This Mac")).toBe(0);
});

test("a server reached over SSH is checked, and ssh's refusal said under it", async () => {
  const store = keychain();
  const ran: string[][] = [];
  const app = await open("./App.tsx", {
    platform: "macos",
    modules: {
      ...store.modules,
      process: {
        run: (command: string, args: string[]) => {
          ran.push([command, ...args]);
          return { code: 255, signal: null, stdout: "", stderr: "you@lab: Permission denied (publickey).\n" };
        },
      },
    },
  });
  await app.waitFor("Connect to Hermes");
  await app.press("id:connect-way >> text:SSH");
  await app.press("role:button[Connect]");
  await app.waitFor("Enter the server, like you@server.");
  await app.type("label:Server", "you@lab; reboot");
  await app.press("role:button[Connect]");
  await app.waitFor("Enter the server as ssh takes it, like you@server.");
  expect(ran).toEqual([]);
  await app.clear("label:Server");
  await app.type("label:Server", "you@lab");
  await app.press("role:button[Connect]");
  await app.waitFor("The server refused your SSH key. Connect once with ssh you@lab in Terminal, or add your key to ssh-agent.");
  expect(ran.map((call) => call[0])).toEqual(["/usr/bin/ssh"]);
  expect(ran[0]!.slice(-3, -1)).toEqual(["--", "ssh://you@lab"]);
  expect(store.calls.filter(([call]) => call === "set")).toEqual([]);
  expect(app.storage()["talari.gateways"] ?? "[]").toBe("[]");
});

test("a gateway kept over SSH says why its server is out of reach, and has no token to update", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const app = await open("./App.tsx", {
    platform: "macos",
    storage: {
      "talari.connection": JSON.stringify({ origin }),
      "talari.gateways": JSON.stringify([
        { id: "home", name: "Home", origin },
        { id: "lab", name: "Lab", origin: "ssh://you@lab" },
      ]),
    },
    modules: {
      ...store.modules,
      process: { run: () => ({ code: 255, signal: null, stdout: "", stderr: "ssh: connect to host lab port 22: Connection refused\n" }) },
    },
  });
  await app.waitFor("Home: Reconnecting");
  await app.press("role:button[Settings]");
  await app.press("label:Gateway");
  await app.waitFor("id:gateways >> text:ssh://you@lab");
  await app.waitFor("id:gateways >> text:Could not reach the server over SSH.");
  await app.press("role:button[More for “Lab”]");
  await app.waitFor("id:gateway-rename");
  expect(app.count("id:gateway-token")).toBe(0);
  expect(store.calls.some(([, , account]) => account === "ssh://you@lab")).toBe(false);
});

test("Add Gateway checks its fields, says why a server refused, and keeps nothing until it connects", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const app = await open("./App.tsx", {
    platform: "macos",
    storage: {
      "talari.connection": JSON.stringify({ origin }),
      "talari.gateways": JSON.stringify([{ id: "home", name: "Home", origin }]),
    },
    modules: {
      ...store.modules,
      process: { run: () => ({ code: 255, signal: null, stdout: "", stderr: "you@lab: Permission denied (publickey).\n" }) },
    },
  });
  await app.waitFor("Reconnecting");
  await app.press("role:button[Settings]");
  await app.press("label:Gateway");
  await app.press("role:button[Add Gateway]");
  await app.waitFor("id:add-gateway-dialog");
  await app.press("id:add-gateway-dialog >> role:button[Connect]");
  await app.waitFor("Enter the gateway's address, like http://127.0.0.1:9120.");
  await app.waitFor("Paste the gateway's session token.");
  // Another way starts unchecked.
  await app.press("id:add-gateway-way >> text:SSH");
  expect(app.count("text:Enter the server, like you@server.")).toBe(0);
  await app.type("label:Server", "you@lab");
  await app.press("id:add-gateway-dialog >> role:button[Connect]");
  await app.waitFor("The server refused your SSH key. Connect once with ssh you@lab in Terminal, or add your key to ssh-agent.");
  await app.waitFor("id:add-gateway-dialog");
  expect(JSON.parse(app.storage()["talari.gateways"]!).map((gateway: { id: string }) => gateway.id)).toEqual(["home"]);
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
  await app.waitUntil(() => app.storage()["talari.connection"] === undefined);
  expect(app.storage()["talari.gateways"]).toContain(origin);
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

test("while the gateway does not answer, the sidebar says it is not connected rather than empty", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const app = await open("./App.tsx", {
    storage: { "talari.connection": JSON.stringify({ origin }) },
    modules: store.modules,
  });
  await app.waitFor("Reconnecting");
  await app.waitFor("Not connected: the conversations show once the gateway answers.");
  expect(app.shows("No conversations yet.")).toBe(false);
});

test("a gateway whose token is gone from the keychain is asked for again", async () => {
  const store = keychain();
  const app = await open("./App.tsx", {
    storage: { "talari.connection": JSON.stringify({ origin }) },
    modules: store.modules,
  });
  await app.waitFor("Connect to Hermes");
});

test("removing the last gateway asks first, then forgets its token in the keychain and its address", async () => {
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
  await app.press("role:button[More for “127.0.0.1:9120”]");
  await app.press("id:gateway-remove");
  await app.waitFor("Remove “127.0.0.1:9120”?");
  await app.press("id:remove-gateway-dialog >> role:button[Cancel]");
  expect(store.saved).not.toEqual({});
  await app.press("role:button[More for “127.0.0.1:9120”]");
  await app.press("id:gateway-remove");
  await app.press("id:remove-gateway-dialog >> role:button[Remove]");
  await app.waitFor("Connect to Hermes");
  expect(store.saved).toEqual({});
  expect(app.storage()["talari.gateways"]).not.toContain(origin);
  expect(app.windowIds()).toEqual(["main"]);
});

test("the gateway an earlier version connected to becomes the first one kept, named by its address", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const app = await open("./App.tsx", {
    storage: { "talari.connection": JSON.stringify({ origin }) },
    modules: store.modules,
  });
  await app.waitFor("Reconnecting");
  const kept = JSON.parse(app.storage()["talari.gateways"]!) as { id: string; name: string; origin: string }[];
  expect(kept.map(({ name, origin }) => ({ name, origin }))).toEqual([{ name: "127.0.0.1:9120", origin }]);
});

const lab = "https://lab.example";
const keptGateways = JSON.stringify([
  { id: "home", name: "Home", origin },
  { id: "lab", name: "Lab", origin: lab },
]);

test("Settings lists the gateways kept, each with its connection, and removes one with its token", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token", [`dev.jorisgallot.talari.dev ${lab}`]: "lab-token" });
  const app = await open("./App.tsx", {
    platform: "macos",
    storage: { "talari.connection": JSON.stringify({ origin }), "talari.gateways": keptGateways },
    modules: store.modules,
  });
  // With several, the window bar names the gateway its status is about.
  await app.waitFor("Home: Reconnecting");
  await app.press("role:button[Settings]");
  await app.press("label:Gateway");
  await app.waitFor("id:gateways >> text:Home");
  await app.waitFor(`text:${lab}`);
  // Each row says how its own connection stands; Lab is already connected to, or trying to be.
  expect(app.count("id:gateways >> text:Reconnecting")).toBe(2);
  await app.press("role:button[More for “Home”]");
  await app.press("id:gateway-remove");
  await app.waitFor("Remove “Home”?");
  await app.press("id:remove-gateway-dialog >> role:button[Remove]");
  await app.waitUntil(() => !app.storage()["talari.gateways"]?.includes(origin));
  expect(Object.keys(store.saved)).toEqual([`dev.jorisgallot.talari.dev ${lab}`]);
  expect(app.count("text:Home")).toBe(0);
});

test("a kept gateway whose token the keychain lost offers Connect, which asks for its token", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const app = await open("./App.tsx", {
    platform: "macos",
    storage: { "talari.connection": JSON.stringify({ origin }), "talari.gateways": keptGateways },
    modules: store.modules,
  });
  await app.waitFor("Reconnecting");
  await app.press("role:button[Settings]");
  await app.press("label:Gateway");
  await app.press("role:button[Connect to “Lab”]");
  await app.waitFor("id:update-token-dialog >> text:Talari no longer has this gateway's token. Paste it again.");
  await app.waitFor("id:update-token-dialog >> text:Session token of “Lab”");
});

test("once no gateway is connected, the connect page lists the gateways still kept", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const app = await open("./App.tsx", {
    platform: "macos",
    storage: { "talari.connection": JSON.stringify({ origin }), "talari.gateways": keptGateways },
    modules: store.modules,
  });
  await app.waitFor("Reconnecting");
  await app.press("role:button[Settings]");
  await app.press("label:Gateway");
  await app.press("role:button[More for “Home”]");
  await app.press("id:gateway-remove");
  await app.press("id:remove-gateway-dialog >> role:button[Remove]");
  await app.waitFor("Connect to Hermes");
  await app.waitFor("id:saved-gateways >> text:Lab");
  expect(app.count("id:saved-gateways >> text:Home")).toBe(0);
  // Its token is gone from the keychain: the form takes its address and asks for it.
  await app.press("role:button[Connect to “Lab”]");
  await app.waitFor("Talari no longer has this gateway's token. Paste it again.");
  expect(app.value("label:Gateway address")).toBe(lab);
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
  expect(JSON.parse(app.storage()["talari.preferences"]!)).toEqual({ appearance: "dark", theme: "talari", backdrop: null, backdropDots: false, veil: null, chrome: null, glass: false, replyStyle: "bubble", sounds: false, needsYou: true, replies: false, readReplies: false, dictationLanguage: null, menuBar: false, shortcut: "alt+space", skinFromReply: false });
  await app.press("label:Gateway");
  await app.press("role:button[More for “127.0.0.1:9120”]");
  await app.press("id:gateway-token");
  await app.press("id:update-token-dialog >> role:button[Save Token]");
  await app.waitFor("Paste the gateway's session token.");
  await app.press("id:update-token-dialog >> role:button[Cancel]");
  await app.keyboard.press("mod+,");
  expect(app.windowIds()).toEqual(["main", "settings"]);
  await app.waitFor("id:gateways");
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
  // The picture is written to the app's data folder; what Remove deletes is counted.
  const removed: string[] = [];
  const app = await open("./App.tsx", {
    platform: "macos",
    storage: { "talari.connection": JSON.stringify({ origin }) },
    modules: { ...store.modules, "fs/promises": { unlink: (path: string) => void removed.push(path) } },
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
  const written = kept().backdrop!;
  await app.press("role:button[Remove]");
  await app.waitFor("Veil", { state: "gone" });
  expect(app.count("id:setting-backdrop-dots")).toBe(0);
  expect(kept().backdrop).toBe(null);
  expect(removed.length).toBe(1);
  expect(removed[0]).toMatch(new RegExp(`/${written}$`));
});

test("Frosted Glass is kept between launches, brings the veil, and waits while a picture covers the window", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const app = await open("./App.tsx", {
    platform: "macos",
    storage: { "talari.connection": JSON.stringify({ origin }), "talari.preferences": JSON.stringify({ backdrop: "backdrop-1.png" }) },
    modules: store.modules,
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

const missing = (path: string) => Object.assign(new Error(`ENOENT ${path}`), { code: "ENOENT" });

// What a skin's Remove deletes in the app's data folder, counted instead.
function removals() {
  const removed: string[] = [];
  return {
    removed,
    modules: {
      "fs/promises": {
        unlink: (path: string) => void removed.push(path),
        rmdir: (path: string) => void removed.push(`${path}/`),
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
  const data = removals();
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
  // Its folder goes, with what it holds.
  await app.waitUntil(() => data.removed.some((path) => path.endsWith("/")));
  const removed = data.removed.map((path) => path.replace(/.*\/skins\/dunes-\d+/, "dunes"));
  for (const path of ["dunes/assets/dunes.png", "dunes/assets/", "dunes/skin.json", "dunes/"]) expect(removed).toContain(path);
});

test("More Skins lists the skins shared on talari.dev, adds one and picks it, and says why one is refused", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const pond = { ...dunesSkin, id: "pond", name: "Pond", author: "Someone", background: { kind: "color", color: "#0f1a2b" } };
  const entry = (id: string, name: string) => ({ id, name, author: "Someone", description: `The ${name} skin`, link: `https://talari.dev/skins/${id}.talari-skin`, size: 2048 });
  let reads = 0;
  const app = await open("./App.tsx", {
    platform: "macos",
    storage: { "talari.connection": JSON.stringify({ origin }) },
    network: {
      // The first read fails, as offline.
      "https://talari.dev/skins/index.json": () =>
        ++reads === 1 ? { error: "offline" } : { body: { format: "talari-gallery/1", page: "https://talari.dev/skins", skins: [entry("pond", "Pond"), entry("gone", "Gone")] } },
      "https://talari.dev/skins/pond.talari-skin": { body: pond },
      "https://talari.dev/skins/gone.talari-skin": { status: 404 },
    },
    modules: store.modules,
  });
  await app.waitFor("Reconnecting");
  await app.keyboard.press("mod+,");
  await app.press("label:Appearance");
  await app.press("role:button[More Skins…]");
  await app.waitFor("Talari could not reach talari.dev.");
  await app.press("id:more-skins >> role:button[Try again]");
  await app.waitFor("The Pond skin");
  await app.waitFor("By Someone · 2 KB");

  await app.press("role:button[Add Gone]");
  await app.waitFor("The link answered 404.");
  await app.press("role:button[Add Pond]");
  await app.waitFor("role:button[In Use Pond]");
  const theme = () => (JSON.parse(app.storage()["talari.preferences"]!) as { theme: string }).theme;
  expect(theme()).toBe("skin:pond");

  // Added, it is picked again from the list once another theme shows.
  await app.press("role:button[Done]");
  await app.press("id:setting-theme-talari");
  await app.press("role:button[More Skins…]");
  await app.waitFor("The Pond skin");
  await app.press("role:button[Use Pond]");
  await app.waitFor("role:button[In Use Pond]");
  expect(theme()).toBe("skin:pond");
});

test("a skin added is exported as a .talari-skin file with its picture, to share", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const asked: unknown[] = [];
  const saved = new Map<string, Uint8Array>();
  const app = await open("./App.tsx", {
    platform: "macos",
    storage: { "talari.connection": JSON.stringify({ origin }) },
    modules: {
      ...store.modules,
      "nsh/desktop": {
        "FileDialog.saveFile": (options: unknown) => {
          asked.push(options);
          return "/Users/someone/Desktop/dunes.talari-skin";
        },
      },
      // Every file the app writes, the skin it keeps and the one it exports, stays here.
      "fs/promises": {
        // Bytes cross into the stub as a plain object of their indexes, and go back as an array.
        writeFile: (path: string, data: string | Record<number, number>) =>
          void saved.set(path, typeof data === "string" ? new TextEncoder().encode(data) : Uint8Array.from(Object.values(data))),
        readFile: async (path: string, encoding?: unknown) => {
          const data = saved.get(path);
          if (!data) throw new Error("ENOENT");
          return encoding ? new TextDecoder().decode(data) : Array.from(data);
        },
      },
    },
  });
  await app.waitFor("Reconnecting");
  app.onPick(() => [{ name: "dunes.talari-skin", data: new Uint8Array(gzipSync(JSON.stringify({ ...dunesSkin, assets: { "assets/dunes.png": pixel } }))) }]);
  await app.keyboard.press("mod+,");
  await app.press("label:Appearance");
  await app.press("role:button[Add Skin]");
  await app.press("role:button[Export Dunes]");
  await app.waitUntil(() => saved.has("/Users/someone/Desktop/dunes.talari-skin"));
  expect(asked).toEqual([{ fileName: "dunes.talari-skin", filters: [{ name: "Talari Skin", extensions: ["talari-skin"] }], buttonLabel: "Export" }]);
  const reading = readSkinPackage(saved.get("/Users/someone/Desktop/dunes.talari-skin")!);
  if ("error" in reading) throw new Error(reading.error);
  expect(reading.skin.name).toBe("Dunes");
  expect(reading.assets.map((asset) => Buffer.from(asset.bytes).toString("base64"))).toEqual([pixel]);
});

test("a skin is added from a file dropped on the Theme card, or from its link", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const packed = new Uint8Array(gzipSync(JSON.stringify({ ...dunesSkin, assets: { "assets/dunes.png": pixel } })));
  const dropped = "/Users/me/Downloads/dunes.talari-skin";
  // The dropped file is read from the stand-in, what the skin keeps from the app's data folder.
  const readFile = (path: string) => {
    if (path !== dropped) throw missing(path);
    // A typed array does not cross into the app as one: its bytes do, as a list.
    return Array.from(packed);
  };
  const pond = { ...dunesSkin, id: "pond", name: "Pond", background: { kind: "color", color: "#0f1a2b" } };
  const app = await open("./App.tsx", {
    platform: "macos",
    storage: { "talari.connection": JSON.stringify({ origin }) },
    network: { "https://skins.example/pond.json": { body: pond }, "https://skins.example/missing.json": { status: 404 } },
    modules: { ...store.modules, "fs/promises": { readFile } },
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
  // A skin kept by an earlier launch, read where the app's data folder keeps it.
  const pond = { ...dunesSkin, id: "pond", name: "Pond", background: { kind: "color", color: "#0f1a2b" } };
  const app = await open("./App.tsx", {
    platform: "macos",
    storage: { "talari.connection": JSON.stringify({ origin }), "talari.preferences": JSON.stringify({ theme: "skin:pond" }) },
    modules: {
      ...store.modules,
      "fs/promises": {
        readdir: (path: string) => (path.endsWith("/skins") ? ["pond-1"] : []),
        readFile: (path: string) => {
          if (!path.endsWith("/skins/pond-1/skin.json")) throw missing(path);
          return JSON.stringify(pond);
        },
      },
    },
  });
  await app.waitFor("Reconnecting");
  await app.keyboard.press("mod+,");
  await app.press("label:Appearance");
  await app.waitFor("Pond");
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
  await app.keyboard.press("shift+mod+f");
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
  expect(JSON.parse(hidden.storage()["talari.workspace"]!)).toMatchObject({ sidebar: true, width: 300 });

  const shown = await open("./App.tsx", {
    storage: { "talari.connection": JSON.stringify({ origin }), "talari.workspace": JSON.stringify({ sidebar: true, width: 900 }) },
    modules: store.modules,
  });
  await shown.waitFor("label:Hide sidebar");
  await shown.wait(100);
  expect(shown.layout("label:Search conversations")!.width).toBeLessThan(420);
});

test("the panel opens on its launcher, its tabs open and close, and it comes back as it was left", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const app = await open("./App.tsx", {
    storage: { "talari.connection": JSON.stringify({ origin }) },
    modules: store.modules,
    platform: "macos",
  });
  await app.waitFor("Reconnecting");
  await app.keyboard.press("alt+mod+b");
  await app.waitFor("label:Hide panel");
  await app.waitFor("text:Open");
  // The launcher is no tab, and offers no new one.
  expect(app.count("role:tab")).toBe(0);
  expect(app.count("label:New tab")).toBe(0);
  await app.press("role:button[Files]");
  await app.waitFor("label:Close Files");
  await app.waitUntil(() => app.count("text:Open") === 0);
  // A new tab shows the launcher again; Files from it opens a second Files.
  await app.press("label:New tab");
  await app.waitFor("text:Open");
  expect(app.count("role:tab")).toBe(1);
  expect(app.count("label:New tab")).toBe(0);
  await app.press("role:button[Files]");
  await app.waitUntil(() => app.count("label:Close Files") === 2);
  await app.press("label:Close Files >> nth=1");
  await app.waitUntil(() => app.count("label:Close Files") === 1);
  // The last tab closed hides the panel.
  await app.press("label:Close Files");
  await app.waitFor("label:Show panel");
  expect(JSON.parse(app.storage()["talari.workspace"]!)).toMatchObject({ panel: false, panelWidth: 400 });

  const again = await open("./App.tsx", {
    storage: { "talari.connection": JSON.stringify({ origin }), "talari.workspace": JSON.stringify({ sidebar: true, width: 264, panel: true, panelWidth: 2000 }) },
    modules: store.modules,
    platform: "macos",
  });
  await again.waitFor("label:Hide panel");
  await again.waitFor("text:Open");
  expect(JSON.parse(again.storage()["talari.workspace"]!)).toMatchObject({ panel: true });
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

test("Settings, Shortcuts records a command's shortcut by pressing it, refuses one taken, and keeps it between launches", async () => {
  const store = keychain({ [`dev.jorisgallot.talari.dev ${origin}`]: "kept-token" });
  const app = await open("./App.tsx", { platform: "macos", storage: { "talari.connection": JSON.stringify({ origin }) }, modules: store.modules });
  await app.waitFor("Reconnecting");
  await app.keyboard.press("mod+,");
  await app.press("label:Shortcuts");
  await app.waitFor("Show or Hide Sidebar");
  const field = "id:shortcut-toggleSidebar";
  expect(app.accessibility(field)?.label).toBe("Show or Hide Sidebar: ⌘B");

  // Recording takes the next keys before the menus: ⌘K is the Command Palette's, so it is refused and recording goes on.
  await app.press(field);
  await app.waitFor("Type a shortcut");
  await app.keyboard.press("mod+k");
  await app.waitFor("⌘K is taken by Command Palette.");
  await app.keyboard.press("alt+s");
  await app.waitFor("Hold ⌘ or ⌃ with the key, or use a function key, so it types nothing in a field.");
  await app.keyboard.press("Escape");
  expect(app.count("text:Hold ⌘ or ⌃ with the key, or use a function key, so it types nothing in a field.")).toBe(0);
  await app.press(field);
  await app.keyboard.press("ctrl+mod+s");
  expect(app.accessibility(field)?.label).toBe("Show or Hide Sidebar: ⌃⌘S");
  expect(app.count("text:⌘K is taken by Command Palette.")).toBe(0);
  expect(JSON.parse(app.storage()["talari.shortcuts"]!)).toEqual({ toggleSidebar: "ctrl+mod+s" });

  // Escape stops without a change; Delete leaves the command without one; Reset brings the default back.
  await app.press(field);
  await app.keyboard.press("Escape");
  expect(app.accessibility(field)?.label).toBe("Show or Hide Sidebar: ⌃⌘S");
  await app.press("id:shortcut-dictate");
  await app.keyboard.press("Backspace");
  expect(app.accessibility("id:shortcut-dictate")?.label).toBe("Dictate: no shortcut");
  await app.press("role:button[Reset to ⇧⌘D]");
  expect(app.accessibility("id:shortcut-dictate")?.label).toBe("Dictate: ⇧⌘D");

  const next = await open("./App.tsx", { platform: "macos", storage: { "talari.connection": JSON.stringify({ origin }), "talari.shortcuts": app.storage()["talari.shortcuts"]! }, modules: store.modules });
  await next.waitFor("label:Hide sidebar");
  // The workspace's keys follow: ⌘B no longer hides the sidebar, ⌃⌘S does.
  await next.keyboard.press("mod+b");
  await next.wait(50);
  expect(next.count("label:Hide sidebar")).toBe(1);
  await next.keyboard.press("ctrl+mod+s");
  await next.waitFor("label:Show sidebar");
  await next.keyboard.press("mod+,");
  await next.press("label:Shortcuts");
  expect(next.accessibility(field)?.label).toBe("Show or Hide Sidebar: ⌃⌘S");
  await next.press("role:button[Reset All to Defaults]");
  expect(next.accessibility(field)?.label).toBe("Show or Hide Sidebar: ⌘B");
  expect(JSON.parse(next.storage()["talari.shortcuts"]!)).toEqual({});
});
