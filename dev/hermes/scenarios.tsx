// Talari against a real Hermes gateway (dev/hermes/gateway.sh, a scripted model behind it). Not a test file, so
// `nsh test` never runs it on its own: `dev/hermes/gateway.sh test` writes one under .nsh/hermes that calls
// `scenarios` with the gateway's address and token.
import { expect, open, test } from "nsh/test";

const app = "../../App.tsx";

/** Where the scenarios find the gateway: its address, the same through a slow link and a link they cut, its token, and photos to send. */
export interface GatewayUnderTest {
  origin: string;
  slowOrigin: string;
  cuttableOrigin: string;
  /**
   * Words that drop the link `cuttableOrigin` relays: `streaming` a moment after the turn of a message holding it starts
   * (once); `unanswered` as the gateway takes a message holding it (sent, or steered into a turn) the first time its text
   * comes, before its answer comes back; `dropped` as one holding it goes the second time its text comes, before the gateway sees it; `control`
   * as the gateway takes the first control of a queued message sent after one holding it, before its answer comes back.
   */
  cuts: { streaming: string; unanswered: string; dropped: string; control: string };
  token: string;
  /** A folder of three heavy photos, report.bin (10 MB, more than the socket carries), and in many/ twenty lighter photos. */
  photos: string;
  /** The gateway's server over SSH, `ssh://user@host:port`, signing in with a key the agent of the test's shell holds. */
  ssh: string;
}

// The keychain, kept in the test: the token never reaches the machine's own.
function opened(gateway: GatewayUnderTest, origin = gateway.origin, modules: Record<string, Record<string, unknown>> = {}) {
  const saved: Record<string, string> = { [`dev.jorisgallot.talari.dev ${origin}`]: gateway.token };
  return open(app, {
    platform: "macos",
    network: "live",
    storage: { "talari.connection": JSON.stringify({ origin }), "talari.inbox-open": "closed" },
    modules: {
      "talari-native": {
        "Secrets.get": (service: string, account: string) => saved[`${service} ${account}`] ?? null,
        "Secrets.set": (service: string, account: string, secret: string) => void (saved[`${service} ${account}`] = secret),
        "Secrets.remove": (service: string, account: string) => void delete saved[`${service} ${account}`],
      },
      ...modules,
    },
  });
}

/** Brings the window back after a while away, as the user does coming back from another device. */
async function comeBack(talari: Awaited<ReturnType<typeof opened>>) {
  await talari.setLifecycle("background");
  await talari.wait(5500);
  await talari.setLifecycle("active");
}

/** Sends `words` in a new conversation, and waits for its turn to run. */
async function started(talari: Awaited<ReturnType<typeof opened>>, words: string) {
  await talari.waitFor("text:Connected", { timeout: 20000 });
  await talari.press("label:New conversation");
  await talari.type("label:Message", words);
  await talari.keyboard.press("enter");
  await talari.waitFor("label:Stop", { timeout: 15000 });
}

export function scenarios(gateway: GatewayUnderTest) {
  test("every gateway kept is connected and listed together, and one removed leaves the other's conversations", async () => {
    // Two addresses of the same Hermes: each lists the conversation sent before, shown once.
    const saved: Record<string, string> = {
      [`dev.jorisgallot.talari.dev ${gateway.origin}`]: gateway.token,
      [`dev.jorisgallot.talari.dev ${gateway.slowOrigin}`]: gateway.token,
    };
    const talari = await open(app, {
      platform: "macos",
      network: "live",
      storage: {
        "talari.gateways": JSON.stringify([
          { id: "direct", name: "Direct", origin: gateway.origin },
          { id: "slow", name: "Slow Link", origin: gateway.slowOrigin },
        ]),
        "talari.inbox-open": "closed",
      },
      modules: {
        "talari-native": {
          "Secrets.get": (service: string, account: string) => saved[`${service} ${account}`] ?? null,
          "Secrets.set": (service: string, account: string, secret: string) => void (saved[`${service} ${account}`] = secret),
          "Secrets.remove": (service: string, account: string) => void delete saved[`${service} ${account}`],
        },
      },
    });
    const words = `Across gateways ${Date.now()}`;
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.press("label:New conversation");
    await talari.type("label:Message", words);
    await talari.keyboard.press("enter");
    await talari.waitFor(`text:You said: ${words}`, { timeout: 30000 });
    // The agents' menu lists each gateway's under its name.
    await talari.press("id:profile-filter");
    await talari.waitFor("label:Direct");
    expect(talari.count("label:Slow Link")).toBe(1);
    await talari.keyboard.press("escape");
    await talari.press("role:button[Settings]");
    await talari.press("label:Gateway");
    await talari.waitUntil(() => talari.count("id:gateways >> text:Connected") === 2, { timeout: 20000 });
    await talari.press("role:button[More for “Direct”]");
    await talari.press("id:gateway-remove");
    await talari.press("id:remove-gateway-dialog >> role:button[Remove]");
    await talari.waitUntil(() => !(talari.storage()["talari.gateways"]?.includes("direct") ?? true), { timeout: 5000 });
    expect(saved[`dev.jorisgallot.talari.dev ${gateway.origin}`]).toBe(undefined);
    // The workspace stays; the address still kept lists the conversation once it reads its list again.
    await talari.window("settings").pressClose();
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await comeBack(talari);
    await talari.waitFor(`text:${words}`, { timeout: 20000 });
  }, 90000);

  test("over SSH, Talari reads the server's Webapp and its token, opens its tunnel, and a message gets its reply through it", async () => {
    const saved: Record<string, string> = {};
    const talari = await open(app, {
      platform: "macos",
      network: "live",
      storage: { "talari.inbox-open": "closed" },
      modules: {
        "talari-native": {
          "Secrets.get": (service: string, account: string) => saved[`${service} ${account}`] ?? null,
          "Secrets.set": (service: string, account: string, secret: string) => void (saved[`${service} ${account}`] = secret),
          "Secrets.remove": (service: string, account: string) => void delete saved[`${service} ${account}`],
        },
      },
    });
    await talari.waitFor("Connect to Hermes");
    await talari.press("id:connect-way >> text:SSH");
    await talari.type("label:Server", gateway.ssh.replace("ssh://", ""));
    await talari.press("role:button[Connect]");
    await talari.waitFor("text:Connected", { timeout: 30000 });
    // The token was read on the server: none is kept.
    expect(saved).toEqual({});
    const kept = JSON.parse(talari.storage()["talari.gateways"]!) as { origin: string }[];
    expect(kept.map((gateway) => gateway.origin)).toEqual([gateway.ssh]);
    await talari.press("label:New conversation");
    const words = `Hello over SSH ${Date.now()}`;
    await talari.type("label:Message", words);
    await talari.keyboard.press("enter");
    await talari.waitFor(`text:You said: ${words}`, { timeout: 30000 });
  }, 90000);

  test("the same Hermes reached over SSH as well as at its address is refused in Add Gateway, and kept once", async () => {
    const talari = await opened(gateway);
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.press("role:button[Settings]");
    await talari.press("label:Gateway");
    await talari.press("role:button[Add Gateway]");
    await talari.press("id:add-gateway-way >> text:SSH");
    await talari.type("label:Server", gateway.ssh.replace("ssh://", ""));
    await talari.press("id:add-gateway-dialog >> role:button[Connect]");
    // Both sockets reach one Hermes process: its handshake names the same replay epoch.
    await talari.waitFor(`text:This is the Hermes of “${new URL(gateway.origin).host}”, which Talari already keeps.`, { timeout: 30000 });
    const kept = JSON.parse(talari.storage()["talari.gateways"]!) as { origin: string }[];
    expect(kept.map((one) => one.origin)).toEqual([gateway.origin]);
  }, 90000);

  test("a message in a new conversation gets its reply, and the conversation is listed", async () => {
    const talari = await opened(gateway);
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.press("label:New conversation");
    const words = `Hello from the test ${Date.now()}`;
    await talari.type("label:Message", words);
    await talari.keyboard.press("enter");
    await talari.waitFor(`text:You said: ${words}`, { timeout: 30000 });
    await talari.waitFor(`text:${words}`);
  }, 60000);

  test("on a slow link, photos go beside the socket: another conversation opens as quickly as without them, and the one left shows them going", async () => {
    const talari = await opened(gateway, gateway.slowOrigin);
    const stamp = Date.now();
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.press("label:New conversation");
    await talari.type("label:Message", `Before the photos ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitFor(`text:You said: Before the photos ${stamp}`, { timeout: 30000 });

    // Opened once without photos on their way: what that takes, the gateway holding it loaded since.
    await talari.press("label:New conversation");
    await talari.waitFor("text:What should Hermes do?");
    let started = Date.now();
    await talari.press(`text:Before the photos ${stamp}`);
    await talari.waitFor(`text:You said: Before the photos ${stamp}`, { timeout: 30000 });
    const idle = Date.now() - started;

    await talari.press("label:New conversation");
    await talari.waitFor("text:What should Hermes do?");
    const photos = [1, 2, 3].map((n) => `file://${gateway.photos}/photo${n}.png`);
    await talari.dropFiles("text:What should Hermes do?", photos);
    await talari.waitFor("label:Remove photo3.png");
    await talari.type("label:Message", `Look at these ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitFor("text:/Sending [12] of 3 attachments/", { timeout: 10000 });

    // Opened again while the photos go: on the socket, it waited behind the photo on its way (6.6 s on this link); now
    // within a second or so of the idle open (what is left is the headless host's).
    started = Date.now();
    await talari.press(`text:Before the photos ${stamp}`);
    await talari.waitFor(`text:You said: Before the photos ${stamp}`, { timeout: 30000 });
    const during = Date.now() - started;
    console.log(`another conversation opened in ${idle} ms, and in ${during} ms while the photos went`);
    expect(during).toBeLessThan(idle + 2500);
    // Back: the message and its count show again at once.
    await talari.press(`text:Look at these ${stamp}`);
    await talari.waitFor("text:/Sending [123] of 3 attachments/", { timeout: 1000 });
    await talari.waitFor("text:/I see 3 images\\./", { timeout: 60000 });
  }, 120000);

  test("twenty photos dropped keep the ten a message carries, and on a slow link, left twice as they go, the message is answered", async () => {
    const talari = await opened(gateway, gateway.slowOrigin);
    const stamp = Date.now();
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.press("label:New conversation");
    await talari.type("label:Message", `Elsewhere ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitFor(`text:You said: Elsewhere ${stamp}`, { timeout: 30000 });

    await talari.press("label:New conversation");
    await talari.waitFor("text:What should Hermes do?");
    // Hermes refuses a message of more than ten images, once they have all gone.
    const photos = Array.from({ length: 20 }, (_, n) => `file://${gateway.photos}/many/photo${n + 1}.png`);
    await talari.dropFiles("text:What should Hermes do?", photos);
    await talari.waitFor("text:photo11.png and 9 other files were not attached: a message takes 10 images at most.");
    await talari.waitFor("label:Remove photo10.png");
    await talari.type("label:Message", `Ten ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitFor("text:/Sending \\d+ of 10 attachments/", { timeout: 10000 });
    for (const pause of [2000, 6000]) {
      await talari.press(`text:Elsewhere ${stamp}`);
      await talari.waitFor(`text:You said: Elsewhere ${stamp}`, { timeout: 30000 });
      await talari.press(`text:Ten ${stamp}`);
      await talari.waitFor("text:/Sending \\d+ of 10 attachments/", { timeout: 1000 });
      await new Promise((resolve) => setTimeout(resolve, pause));
    }
    await talari.waitFor("text:/I see 10 images\\./", { timeout: 90000 });
  }, 180000);

  test("on a slow link, photos go up while the message is written: sent once they are, it is answered at once", async () => {
    const talari = await opened(gateway, gateway.slowOrigin);
    const stamp = Date.now();
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.press("label:New conversation");
    await talari.waitFor("text:What should Hermes do?");
    // Ten photos of about 480 KB: some 16 s at 300 KB/s, which go while the message is written.
    const photos = Array.from({ length: 10 }, (_, n) => `file://${gateway.photos}/many/photo${n + 1}.png`);
    await talari.dropFiles("text:What should Hermes do?", photos);
    await talari.waitFor("label:Remove photo10.png");
    await talari.type("label:Message", `Written slowly ${stamp}`);
    await new Promise((resolve) => setTimeout(resolve, 20000));
    const started = Date.now();
    await talari.keyboard.press("enter");
    await talari.waitFor("text:/I see 10 images\\./", { timeout: 30000 });
    const answered = Date.now() - started;
    console.log(`answered ${answered} ms after the send, the photos having gone while it was written`);
    expect(answered).toBeLessThan(5000);
  }, 120000);

  test("a file larger than the socket carries goes over HTTP, is staged in the conversation, and keeps its name", async () => {
    const talari = await opened(gateway);
    const stamp = Date.now();
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.press("label:New conversation");
    await talari.waitFor("text:What should Hermes do?");
    await talari.dropFiles("text:What should Hermes do?", [`file://${gateway.photos}/report.bin`]);
    await talari.waitFor("label:Remove report.bin");
    await talari.type("label:Message", `Read the report ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitFor("text:/You said: @file:attachments\\/web-[0-9a-f]{16}-report\\.bin/", { timeout: 60000 });
    await talari.waitFor("text:report.bin");
    expect(talari.count("text:The message was not sent.")).toBe(0);
  }, 120000);

  test("the panel's Files shows the conversation's folder, a file's text, and puts a reference to it in the message", async () => {
    const talari = await opened(gateway);
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.press("label:New conversation");
    await talari.press("label:Show panel");
    await talari.press("label:Files");
    // Far down the folder's rows: the tree's typeahead finds it, and Return opens it.
    await talari.waitFor("text:attachments", { timeout: 15000 });
    await talari.press("text:attachments");
    for (const key of ["s", "o", "u", "l", "enter"]) await talari.keyboard.press(key);
    await talari.waitFor("label:Add to message", { timeout: 15000 });
    await talari.waitUntil(() => talari.count("text:Reading the file") === 0 && talari.count("text:The file could not be read.") === 0, { timeout: 15000 });
    await talari.press("label:Add to message");
    await talari.type("label:Message", "What does it say?");
    await talari.keyboard.press("enter");
    await talari.waitFor("text:/You said: @file:SOUL\\.md/", { timeout: 30000 });
  }, 90000);

  test("the panel's Changes lists what the conversation's repository changed, and a file's diff", async () => {
    const talari = await opened(gateway);
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.press("label:New conversation");
    // gateway.sh makes /opt/data/project: src/app.py changed, old.txt removed, notes.md added.
    await talari.press("id:workdir");
    await talari.clear("label:Folder path");
    await talari.type("label:Folder path", "/opt/data/project");
    await talari.waitFor("text:Use", { timeout: 15000 });
    await talari.press("text:Use");
    await talari.waitFor("label:/^Working folder: .*project, on main$/", { timeout: 15000 });
    await talari.press("label:Show panel");
    await talari.press("label:Changes");
    await talari.waitFor("label:notes.md, new, 2 added", { timeout: 15000 });
    await talari.waitFor("label:old.txt, deleted, 1 removed");
    await talari.press("label:app.py, modified, 2 added, 1 removed");
    await talari.waitFor("label:Changes to app.py", { timeout: 15000 });
    expect(talari.count("text:The changes could not be read.")).toBe(0);
    expect(talari.count("text:This file has no changes since the last commit anymore.")).toBe(0);
    expect(talari.count("text:A binary file: there are no lines to compare.")).toBe(0);
  }, 90000);

  test("checkpoints turned on from Changes in a new conversation, before its first message, show what its agent wrote", async () => {
    const talari = await opened(gateway);
    const stamp = Date.now();
    await talari.waitFor("text:Connected", { timeout: 20000 });
    // Off first, in Agent Settings: an earlier run left them on.
    await talari.keyboard.press("shift+mod+a");
    await talari.waitFor("id:agent-checkpoints-switch", { timeout: 15000 });
    if (talari.accessibility("id:agent-checkpoints-switch")?.checked === "true") await talari.press("id:agent-checkpoints-switch");
    await talari.waitUntil(() => talari.accessibility("id:agent-checkpoints-switch")?.checked === "false");
    await talari.window("agents").pressClose();
    await talari.press("label:New conversation");
    // Hermes takes no checkpoint of a home folder (/opt/data here): the agent writes in the project.
    await talari.press("id:workdir");
    await talari.clear("label:Folder path");
    await talari.type("label:Folder path", "/opt/data/project");
    await talari.waitFor("text:Use", { timeout: 15000 });
    await talari.press("text:Use");
    await talari.waitFor("label:/^Working folder: .*project, on main$/", { timeout: 15000 });
    await talari.press("label:Show panel");
    await talari.press("label:Changes");
    await talari.press("role:button[Conversation]");
    await talari.press("role:button[Turn On Checkpoints]");
    await talari.waitFor("text:The agent has not changed any file in this conversation yet.");
    expect(talari.count("text:/^Checkpoints were not/")).toBe(0);
    await talari.type("label:Message", `Write a file ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitFor(`text:/^Done\\. You said: Write a file ${stamp}/`, { timeout: 30000 });
    const row = `label:written-${stamp}.md, added, 1 added`;
    await talari.waitFor(row, { timeout: 15000 });
    await talari.press(row);
    await talari.waitFor(`label:Changes to written-${stamp}.md`, { timeout: 15000 });
  }, 90000);

  test("a file the agent wrote twice shows its first version in its history, which Restore puts back, keeping the second", async () => {
    const talari = await opened(gateway);
    const stamp = Date.now();
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.keyboard.press("shift+mod+a");
    await talari.waitFor("id:agent-checkpoints-switch", { timeout: 15000 });
    if (talari.accessibility("id:agent-checkpoints-switch")?.checked === "false") await talari.press("id:agent-checkpoints-switch");
    await talari.waitUntil(() => talari.accessibility("id:agent-checkpoints-switch")?.checked === "true");
    await talari.window("agents").pressClose();
    await talari.press("label:New conversation");
    await talari.press("id:workdir");
    await talari.clear("label:Folder path");
    await talari.type("label:Folder path", "/opt/data/project");
    await talari.waitFor("text:Use", { timeout: 15000 });
    await talari.press("text:Use");
    await talari.waitFor("label:/^Working folder: .*project, on main$/", { timeout: 15000 });
    for (const words of [`Write a file ${stamp}`, `Write it again ${stamp}`]) {
      await talari.type("label:Message", words);
      await talari.keyboard.press("enter");
      await talari.waitFor(`text:/^Done\\. You said: ${words}/`, { timeout: 30000 });
    }
    await talari.press("label:Show panel");
    await talari.press("label:Changes");
    await talari.press("role:button[Conversation]");
    const row = `label:/^written-${stamp}\\.md, added/`;
    await talari.waitFor(row, { timeout: 15000 });
    await talari.rightClick(row);
    await talari.press("text:Version History");
    // The second write's checkpoint kept the first: compared with the file, restoring it takes the second's line out.
    await talari.waitFor("label:/, Before an edit$/", { timeout: 15000 });
    await talari.waitFor(`label:What restoring this version of written-${stamp}.md changes`, { timeout: 15000 });
    await talari.press("label:Restore This Version");
    await talari.waitFor("text:/^Restored the version from /", { timeout: 15000 });
    await talari.waitFor("label:/, Before a restore$/", { timeout: 15000 });
    await talari.waitFor("label:/, Before an edit, current$/");
    expect(talari.count("text:/^The file was not restored/")).toBe(0);
    await talari.press("label:Open file");
    await talari.waitFor(`text:Written by the agent: Write a file ${stamp}`, { timeout: 15000 });
  }, 120000);

  test("the panel's Processes follows what the agent started in the background, its output, and stops it", async () => {
    const talari = await opened(gateway);
    const stamp = Date.now();
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.press("label:New conversation");
    await talari.type("label:Message", `Run it in the background ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitFor(`text:/^Done\\. You said: Run it in the background ${stamp}/`, { timeout: 30000 });
    await talari.press("label:Show panel");
    await talari.press("label:Processes");
    const row = "label:/^for i in .*tick.*, Running/";
    await talari.waitFor(row, { timeout: 15000 });
    await talari.press(row);
    // Its output comes in as it runs, read every 2 s.
    await talari.waitFor("text:/^tick [0-9]+$/", { timeout: 15000 });
    await talari.press("label:Stop");
    await talari.waitFor("label:/^for i in .*tick.*, Stopped$/", { timeout: 15000 });
    expect(talari.count("label:Stop")).toBe(0);
  }, 90000);

  test("Hermes Desktop's focus_pane and desktop_preview show the panel's Processes and a file's tab beside the conversation", async () => {
    const talari = await opened(gateway);
    const stamp = Date.now();
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.press("label:New conversation");
    await talari.type("label:Message", `Show the pane terminal ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitFor(`text:/^Done\\. You said: Show the pane terminal ${stamp}/`, { timeout: 30000 });
    await talari.waitFor("label:Hide panel", { timeout: 5000 });
    await talari.waitFor("label:Close Processes");
    await talari.type("label:Message", `Open a preview ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitFor(`text:/^Done\\. You said: Open a preview ${stamp}/`, { timeout: 30000 });
    await talari.waitFor("label:Close hostname", { timeout: 5000 });
  }, 90000);

  test("Hermes Desktop's set_theme picks Talari's appearance, and an accent is refused as Talari has none", async () => {
    const talari = await opened(gateway);
    const stamp = Date.now();
    const appearance = () => JSON.parse(talari.storage()["talari.preferences"] ?? "{}").appearance;
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.press("label:New conversation");
    await talari.type("label:Message", `Go dark theme ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitFor('text:/^The theme tool said: .*"success": true/', { timeout: 30000 });
    expect(appearance()).toBe("dark");
    await talari.type("label:Message", `Light theme with an accent ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitFor("text:/^The theme tool said: .*Talari has no accent colors/", { timeout: 30000 });
    expect(appearance()).toBe("dark");
  }, 90000);

  test("a turn with a tool call shows its card, then the reply written once its output is back", async () => {
    const talari = await opened(gateway);
    const stamp = Date.now();
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.press("label:New conversation");
    await talari.type("label:Message", `Use the tool ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitFor(`text:/^Done\\. You said: Use the tool ${stamp}/`, { timeout: 30000 });
    // Its steps fold under the turn's line as it ends.
    await talari.waitFor("text:/^Worked for/");
  }, 60000);

  test("a turn that failed says why, as it ends and once its conversation is opened again", async () => {
    const talari = await opened(gateway);
    const stamp = Date.now();
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.press("label:New conversation");
    await talari.type("label:Message", `Please refuse ${stamp}`);
    await talari.keyboard.press("enter");
    // The session authority puts why in the turn's text, with no `error`: its words are Hermes', the notice is Talari's.
    await talari.waitFor("id:notice", { timeout: 30000 });
    // Hermes' waiting faces (thinking.delta) are no thoughts of the model's.
    expect(talari.count("text:Reasoning")).toBe(0);
    await talari.press("label:New conversation");
    await talari.waitFor("text:What should Hermes do?");
    await talari.press(`text:Please refuse ${stamp}`);
    // Reopened, the failure is the row Hermes stored for it (`failed_turn`), why in its metadata.
    await talari.waitFor("text:/scripted refusal/", { timeout: 15000 });
  }, 90000);

  test("a command the agent asks to run waits for the user: allowed, it runs; denied, it does not", async () => {
    const talari = await opened(gateway);
    const stamp = Date.now();
    await started(talari, `Danger zone ${stamp}`);
    await talari.waitFor("text:/asks to run a command$/", { timeout: 30000 });
    await talari.press("label:Allow once");
    await talari.waitFor(`text:/^Done\\. You said: Danger zone ${stamp}/`, { timeout: 30000 });
    await talari.type("label:Message", `Danger again ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitFor("text:/asks to run a command$/", { timeout: 30000 });
    await talari.press("label:Deny");
    await talari.waitUntil(() => !talari.count("label:Stop"), { timeout: 30000 });
    expect(talari.count("text:/asks to run a command$/")).toBe(0);
  }, 90000);

  test("an MCP server the agent asks to install waits on its card: its secret typed there, installed, and Continue ends the wait", async () => {
    const talari = await opened(gateway);
    const stamp = Date.now();
    await started(talari, `Please install the echo server ${stamp}`);
    await talari.waitFor("text:/asks to install an MCP server$/", { timeout: 30000 });
    await talari.type("label:ECHO_TOKEN", `token-${stamp}`);
    await talari.press("label:Install echo-server");
    // echo speaks no MCP: the install fails, and the card keeps it to try again until Continue lets the turn go on.
    await talari.waitFor("label:Try again echo-server", { timeout: 30000 });
    await talari.press("label:Continue");
    await talari.waitFor("text:/^The install said:/", { timeout: 30000 });
    // The secret reached Hermes, and is never shown.
    expect(talari.count("text:/Missing required credential/")).toBe(0);
    expect(talari.count(`text:/token-${stamp}/`)).toBe(0);
  }, 90000);

  test("what Hermes' background review of a turn saved shows under it, and opens the agent's memory", async () => {
    const talari = await opened(gateway);
    const stamp = Date.now();
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.press("label:New conversation");
    await talari.type("label:Message", `Please remember I drink green tea ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitFor(`text:/^You said: Please remember I drink green tea ${stamp}/`, { timeout: 30000 });
    await talari.waitFor("text:/^Self-improvement review: /", { timeout: 30000 });
    await talari.press("label:View memory");
    await talari.waitFor(`text:/green tea ${stamp}/`, { timeout: 15000 });
  }, 90000);

  test("a scheduled task made in Agent Settings is paused, resumed and removed on its agent's own store", async () => {
    const talari = await opened(gateway);
    const name = `Digest ${Date.now()}`;
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.keyboard.press("mod+k");
    await talari.type("label:Search conversations and commands", "schedules");
    await talari.waitFor("id:command-palette >> text:Schedules");
    await talari.keyboard.press("enter");
    await talari.waitFor("id:agent-schedules", { timeout: 15000 });
    await talari.press("label:New Schedule");
    await talari.type("id:schedule-name", name);
    await talari.type("id:schedule-prompt", "Sum up the day");
    await talari.type("id:schedule-when", "0 7 * * *");
    await talari.press("id:schedule-dialog >> role:button[Create]");
    await talari.waitFor(`text:${name}`, { timeout: 15000 });
    // A press on its name switches it; earlier runs may have left tasks of their own, none paused.
    await talari.press(`text:${name}`);
    await talari.waitFor("text:0 7 * * * · Paused", { timeout: 15000 });
    await talari.press(`text:${name}`);
    await talari.waitUntil(() => !talari.shows("text:0 7 * * * · Paused"), { timeout: 15000 });
    await talari.press(`label:More for “${name}”`);
    await talari.press("id:schedule-remove");
    await talari.press("id:schedule-remove-confirm >> role:button[Remove]");
    await talari.waitUntil(() => !talari.shows(`text:${name}`), { timeout: 15000 });
  }, 60000);

  test("a notice Hermes kept shows above the composer on the next turn, until it is dismissed", async () => {
    const talari = await opened(gateway);
    const stamp = Date.now();
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.press("label:New conversation");
    await talari.type("label:Message", `Keep a notice ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitFor(`text:/^You said: Keep a notice ${stamp}/`, { timeout: 30000 });
    await talari.type("label:Message", `And after it ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitFor(`text:A notice kept for the next turn: Keep a notice ${stamp}`, { timeout: 30000 });
    // One left by an earlier run that stopped before its next turn may show with it.
    while (talari.count("id:hermes-notice")) await talari.press("label:Dismiss");
  }, 90000);

  test("a model silent for a minute shows what Hermes says it waits on, until its reply comes", async () => {
    const talari = await opened(gateway);
    const stamp = Date.now();
    await started(talari, `Take your time ${stamp}`);
    await talari.waitFor("text:/^Waiting on fake-model: \\d+s waiting for the first stream chunk$/", { timeout: 80000 });
    await talari.waitFor(`text:Here it is. You said: Take your time ${stamp}`, { timeout: 40000 });
    expect(talari.count("text:/^Waiting on fake-model/")).toBe(0);
  }, 150000);

  test("an agent's sign-in that expires shows above the composer with the command that signs in again, and goes once it is back", async () => {
    const talari = await opened(gateway);
    const stamp = Date.now();
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.press("label:New conversation");
    await talari.type("label:Message", `Expire the Codex sign-in ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitFor("text:ChatGPT or Codex Subscription sign-in expired", { timeout: 30000 });
    await talari.waitFor("text:hermes auth add openai-codex --type oauth");
    // Hermes checks it again, and it is still expired.
    await talari.press("label:Check Again");
    await talari.waitUntil(() => talari.accessibility("label:Check Again")?.busy === false, { timeout: 15000 });
    expect(talari.count("text:ChatGPT or Codex Subscription sign-in expired")).toBe(1);
    await talari.type("label:Message", `Sign in to Codex again ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitUntil(() => talari.count("text:ChatGPT or Codex Subscription sign-in expired") === 0, { timeout: 30000 });
  }, 90000);

  test("a goal set with /goal shows above the composer, waiting on what its judge said, then paused, resumed and cleared there", async () => {
    const talari = await opened(gateway);
    const stamp = Date.now();
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.press("label:New conversation");
    await talari.type("label:Message", `/goal Ship the release ${stamp} once the build is green, wait for it`);
    await talari.keyboard.press("enter");
    await talari.waitFor(`text:Ship the release ${stamp} once the build is green, wait for it`, { timeout: 30000 });
    await talari.waitFor("text:/^Waiting until .+: The build takes ten minutes\\.$/", { timeout: 30000 });
    expect(talari.count("text:1 of 250 turns")).toBe(1);
    await talari.press("label:Pause Goal");
    await talari.waitFor("text:Paused by you", { timeout: 15000 });
    await talari.press("label:Resume Goal");
    await talari.waitFor("label:Pause Goal", { timeout: 15000 });
    await talari.press("label:Clear Goal");
    await talari.waitUntil(() => talari.count("id:session-controls") === 0, { timeout: 15000 });
  }, 90000);

  test("Stop ends the turn as its reply streams, and the conversation takes the next message", async () => {
    const talari = await opened(gateway);
    const stamp = Date.now();
    await started(talari, `Slow story ${stamp}`);
    await talari.wait(1500);
    await talari.press("label:Stop");
    await talari.waitUntil(() => !talari.count("label:Stop"), { timeout: 15000 });
    expect(talari.count(`text:You said: Slow story ${stamp}`)).toBe(0);
    await talari.type("label:Message", `After the stop ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitFor(`text:You said: After the stop ${stamp}`, { timeout: 30000 });
  }, 60000);

  test("a message sent during a turn is read with its tool's output, and answered once", async () => {
    const talari = await opened(gateway);
    const stamp = Date.now();
    await started(talari, `Wait for it ${stamp}`);
    await talari.wait(1000);
    await talari.type("label:Message", `Also check the logs ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitFor(`text:You said: Also check the logs ${stamp}`, { timeout: 40000 });
    expect(talari.count(`text:Also check the logs ${stamp}`)).toBe(1);
    expect(talari.count("id:notice")).toBe(0);
  }, 90000);

  test("a message queued with Option-Return during a turn runs as its own turn after it", async () => {
    const talari = await opened(gateway);
    const stamp = Date.now();
    await started(talari, `Slow first ${stamp}`);
    await talari.type("label:Message", `Queued next ${stamp}`);
    await talari.keyboard.press("alt+enter");
    await talari.waitFor(`text:You said: Slow first ${stamp}`, { timeout: 30000 });
    await talari.waitFor(`text:You said: Queued next ${stamp}`, { timeout: 30000 });
    expect(talari.count(`text:You said: Slow first ${stamp}`)).toBe(1);
  }, 90000);

  test("a model Hermes guards, picked while a turn runs, is asked to confirm once the turn ends, the model kept showing until it is", async () => {
    const talari = await opened(gateway);
    const stamp = Date.now();
    await started(talari, `Slow guarded pick ${stamp}`);
    await talari.press("id:model-picker");
    await talari.type("label:Find a model", "6.1-sol-pro");
    await talari.keyboard.press("enter");
    await talari.waitFor(`text:You said: Slow guarded pick ${stamp}`, { timeout: 30000 });
    // Hermes takes the pick at the turn's end, and asks before a costly model rather than switching.
    await talari.waitFor("id:model-switch", { timeout: 15000 });
    expect(talari.count("text:/LARGE CONTEXT MODEL SWITCH/")).toBe(1);
    expect(talari.count("text:Fake Model")).toBe(1);
    // Confirmed, Hermes applies it with its token.
    await talari.press("text:Switch");
    await talari.waitFor("text:GPT-6.1-sol-pro", { timeout: 10000 });
    await talari.waitUntil(() => !talari.count("id:model-switch"), { timeout: 5000 });
  }, 60000);

  test("a conversation left while its reply streams, opened again, shows the reply going on and ending once", async () => {
    const talari = await opened(gateway);
    const stamp = Date.now();
    await started(talari, `Slow reopen ${stamp}`);
    await talari.wait(1500);
    await talari.press("label:New conversation");
    await talari.waitFor("text:What should Hermes do?");
    await talari.press(`text:Slow reopen ${stamp}`);
    await talari.waitFor(`text:You said: Slow reopen ${stamp}`, { timeout: 30000 });
    await talari.waitUntil(() => !talari.count("label:Stop"), { timeout: 15000 });
    expect(talari.count(`text:You said: Slow reopen ${stamp}`)).toBe(1);
  }, 60000);

  test("the network dropping as a reply streams: Talari connects again, the words shown stay, and the reply ends once, in place", async () => {
    let log = "";
    const talari = await opened(gateway, gateway.cuttableOrigin, {
      "fs/promises": {
        stat: async (path: string) => {
          if (!path.endsWith("/request-log")) throw new Error("ENOENT");
          return { isFile: () => true };
        },
        mkdir: async () => undefined,
        writeFile: async (path: string, data: string) => {
          if (path.endsWith("/logs/requests.jsonl")) log = data;
        },
      },
    });
    const stamp = Date.now();
    const words = `Slow ${gateway.cuts.streaming} ${stamp}`;
    await started(talari, words);
    // Once shown, the reply's first words stay: read whole again, the turn's snapshot holds none of a reply being
    // written, so what the socket missed is read back onto it instead.
    const reply = () => talari.texts().some((shown) => shown.startsWith("You said"));
    let shown = false;
    const lost: number[] = [];
    for (let at = 0; talari.count("label:Stop") && at < 30000; at += 200) {
      if (reply()) shown = true;
      else if (shown) lost.push(at);
      await talari.wait(200);
    }
    expect(shown).toBe(true);
    expect(lost).toEqual([]);
    await talari.waitFor(`text:You said: ${words}`, { timeout: 40000 });
    await talari.waitUntil(() => !talari.count("label:Stop"), { timeout: 15000 });
    expect(talari.count(`text:You said: ${words}`)).toBe(1);
    expect(talari.count("id:notice")).toBe(0);
    // The link did drop: a new conversation is only resumed when its socket comes back.
    const methods = log.trim().split("\n").map((line) => (JSON.parse(line) as { method: string }).method);
    expect(methods.indexOf("session.resume")).toBeGreaterThan(methods.indexOf("prompt.submit"));
  }, 90000);

  test("a message the gateway took as the network dropped, before its answer came back, is answered once and never said unsent", async () => {
    const talari = await opened(gateway, gateway.cuttableOrigin);
    const words = `Hello ${gateway.cuts.unanswered} ${Date.now()}`;
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.press("label:New conversation");
    await talari.type("label:Message", words);
    await talari.keyboard.press("enter");
    await talari.waitFor(`text:You said: ${words}`, { timeout: 40000 });
    await talari.waitUntil(() => !talari.count("label:Stop"), { timeout: 15000 });
    await talari.wait(2000);
    expect(talari.count(`text:You said: ${words}`)).toBe(1);
    expect(talari.count("text:/not sent|check that it arrived/")).toBe(0);
  }, 90000);

  test("a message the network dropped before the gateway saw it goes once Talari is connected again, even said twice in a row", async () => {
    const talari = await opened(gateway, gateway.cuttableOrigin);
    const words = `Again ${gateway.cuts.dropped} ${Date.now()}`;
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.press("label:New conversation");
    await talari.type("label:Message", words);
    await talari.keyboard.press("enter");
    await talari.waitFor(`text:You said: ${words}`, { timeout: 30000 });
    await talari.waitUntil(() => !talari.count("label:Stop"), { timeout: 15000 });
    await talari.type("label:Message", words);
    await talari.keyboard.press("enter");
    await talari.waitUntil(() => talari.count(`text:You said: ${words}`) === 2, { timeout: 40000 });
    await talari.waitUntil(() => !talari.count("label:Stop"), { timeout: 15000 });
    expect(talari.count("text:/not sent|check that it arrived/")).toBe(0);
  }, 90000);

  test("a message queued with Option-Return as the network dropped, before its answer came back, is queued once and never said unqueued", async () => {
    const talari = await opened(gateway, gateway.cuttableOrigin);
    const stamp = Date.now();
    await started(talari, `Slow before the queue ${stamp}`);
    const queued = `Queued ${gateway.cuts.unanswered} ${stamp}`;
    await talari.type("label:Message", queued);
    await talari.keyboard.press("alt+enter");
    // Once Talari is connected again, the message waits in the queue, with nothing said of the link.
    await talari.wait(4000);
    expect(talari.count(`text:${queued}`)).toBe(1);
    expect(talari.count("text:/connection closed|connection dropped|not queued/")).toBe(0);
    await talari.waitFor(`text:You said: ${queued}`, { timeout: 60000 });
    await talari.waitUntil(() => !talari.count("label:Stop"), { timeout: 15000 });
    await talari.wait(2000);
    expect(talari.count(`text:You said: ${queued}`)).toBe(1);
  }, 120000);

  for (const cut of ["unanswered", "control"] as const) {
    test(`a message sent during a turn, the network dropping before its ${cut === "unanswered" ? "admission" : "hand over to the turn"} is answered, is read in that turn once, never said maybe read`, async () => {
      const talari = await opened(gateway, gateway.cuttableOrigin);
      const stamp = Date.now();
      await started(talari, `Wait for it ${stamp}`);
      const said = `Also ${gateway.cuts[cut]} ${stamp}`;
      await talari.type("label:Message", said);
      await talari.keyboard.press("enter");
      await talari.waitFor(`text:You said: ${said}`, { timeout: 60000 });
      await talari.waitUntil(() => !talari.count("label:Stop"), { timeout: 15000 });
      await talari.wait(2000);
      expect(talari.count(`text:You said: ${said}`)).toBe(1);
      expect(talari.count(`text:${said}`)).toBe(1);
      expect(talari.count("text:/may have read|not sent in this turn|connection dropped/")).toBe(0);
    }, 120000);
  }

  test("a queued message handed to the running turn as the network dropped is read in that turn, and never said unsent", async () => {
    const talari = await opened(gateway, gateway.cuttableOrigin);
    const stamp = Date.now();
    await started(talari, `Wait for it ${stamp}`);
    const queued = `Also ${gateway.cuts.control} ${stamp}`;
    await talari.type("label:Message", queued);
    await talari.keyboard.press("alt+enter");
    await talari.waitFor("label:Send in This Turn", { timeout: 10000 });
    await talari.press("label:Send in This Turn");
    await talari.waitFor(`text:You said: ${queued}`, { timeout: 60000 });
    await talari.waitUntil(() => !talari.count("label:Stop"), { timeout: 15000 });
    await talari.wait(2000);
    expect(talari.count(`text:You said: ${queued}`)).toBe(1);
    expect(talari.count("text:/not sent in this turn|connection closed|connection dropped/")).toBe(0);
  }, 120000);

  test("a conversation read here is read on another device too, and one marked unread there shows so here as the window comes back", async () => {
    const here = await opened(gateway);
    const words = `Read here ${Date.now()}`;
    await here.waitFor("text:Connected", { timeout: 20000 });
    await here.press("label:New conversation");
    await here.type("label:Message", words);
    await here.keyboard.press("enter");
    await here.waitFor(`text:You said: ${words}`, { timeout: 30000 });
    // The user moves on, and the reply seen is read for every device.
    await here.press("label:New conversation");
    await here.wait(1000);
    const there = await opened(gateway);
    await there.waitFor(`label:/^${words}/`, { timeout: 20000 });
    expect(there.count(`label:/^${words}.*, unread$/`)).toBe(0);
    await there.rightClick(`label:/^${words}/`);
    await there.press("text:Mark as Unread");
    await comeBack(here);
    await here.waitFor(`label:/^${words}.*, unread$/`, { timeout: 10000 });
    // Opened here, it is read there too once that window comes back.
    await here.press(`label:/^${words}/`);
    await here.wait(1000);
    await comeBack(there);
    await there.waitUntil(() => !there.count(`label:/^${words}.*, unread$/`), { timeout: 10000 });
  }, 120000);

  test("a conversation pinned here is pinned on another device too, under Pinned, and unpinned there leaves it here", async () => {
    const here = await opened(gateway);
    const words = `Pinned here ${Date.now()}`;
    await here.waitFor("text:Connected", { timeout: 20000 });
    await here.press("label:New conversation");
    await here.type("label:Message", words);
    await here.keyboard.press("enter");
    await here.waitFor(`text:You said: ${words}`, { timeout: 30000 });
    await here.rightClick(`label:/^${words}/`);
    await here.press("text:Pin");
    await here.waitFor("text:Pinned");
    const there = await opened(gateway);
    await there.waitFor(`label:/^${words}/`, { timeout: 20000 });
    await there.waitFor("text:Pinned");
    await there.rightClick(`label:/^${words}/`);
    await there.press("text:Unpin");
    await there.waitUntil(() => !there.count("text:Pinned"));
    await here.press("label:New conversation");
    await comeBack(here);
    await here.waitUntil(() => !here.count("text:Pinned"), { timeout: 10000 });
  }, 120000);

  test("a reply that came while the user was elsewhere, read on another device, no longer shows as new here", async () => {
    const here = await opened(gateway);
    const words = `Slow read elsewhere ${Date.now()}`;
    await started(here, words);
    await here.press("label:New conversation");
    await here.waitFor(`label:/^${words}.*, replied$/`, { timeout: 30000 });
    const there = await opened(gateway);
    await there.waitFor(`label:/^${words}/`, { timeout: 20000 });
    await there.press(`label:/^${words}/`);
    await there.waitFor(`text:You said: ${words}`, { timeout: 10000 });
    await there.wait(1000);
    await comeBack(here);
    await here.waitUntil(() => !here.count(`label:/^${words}.*, (replied|unread)$/`), { timeout: 10000 });
  }, 120000);

  test("with a request-log file in the app's data, each request is logged with its timing, never its words", async () => {
    let written = "";
    const talari = await opened(gateway, gateway.origin, {
      "fs/promises": {
        stat: async (path: string) => {
          if (!path.endsWith("/request-log")) throw new Error("ENOENT");
          return { isFile: () => true };
        },
        mkdir: async () => undefined,
        writeFile: async (path: string, data: string) => {
          if (path.endsWith("/logs/requests.jsonl")) written = data;
        },
      },
    });
    const stamp = Date.now();
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.press("label:New conversation");
    await talari.type("label:Message", `Logged ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitFor(`text:You said: Logged ${stamp}`, { timeout: 30000 });
    await talari.waitUntil(() => written.includes("prompt.submit"), { timeout: 3000 });
    const lines = written.trim().split("\n").map((line) => JSON.parse(line) as { via: string; method: string; ms: number; outcome: string });
    expect(lines.some((line) => line.via === "socket" && line.method === "session.create" && line.outcome === "ok")).toBe(true);
    expect(lines.some((line) => line.via === "http" && line.method.startsWith("GET /api/"))).toBe(true);
    expect(written).not.toContain(`Logged ${stamp}`);
  }, 60000);
}
