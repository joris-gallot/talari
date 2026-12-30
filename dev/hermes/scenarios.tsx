// Talari against a real Hermes gateway (dev/hermes/gateway.sh, a scripted model behind it). Not a test file, so
// `nsh test` never runs it on its own: `dev/hermes/gateway.sh test` writes one under .nsh/hermes that calls
// `scenarios` with the gateway's address and token.
import { open, test } from "nsh/test";

const app = "../../App.tsx";

/** Where the scenarios find the gateway: its address, the same through a slow link, its token, and photos to send. */
export interface GatewayUnderTest {
  origin: string;
  slowOrigin: string;
  token: string;
  photos: string;
}

// The keychain, kept in the test: the token never reaches the machine's own.
function opened(gateway: GatewayUnderTest, origin = gateway.origin) {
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
    },
  });
}

export function scenarios(gateway: GatewayUnderTest) {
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

  test("on a slow link, a new conversation left while its photos go shows them going when opened again, then its reply", async () => {
    const talari = await opened(gateway, gateway.slowOrigin);
    const stamp = Date.now();
    await talari.waitFor("text:Connected", { timeout: 20000 });
    await talari.press("label:New conversation");
    await talari.type("label:Message", `Before the photos ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitFor(`text:You said: Before the photos ${stamp}`, { timeout: 30000 });

    await talari.press("label:New conversation");
    await talari.waitFor("text:What should Hermes do?");
    const photos = [1, 2, 3].map((n) => `file://${gateway.photos}/photo${n}.png`);
    await talari.dropFiles("text:What should Hermes do?", photos);
    await talari.waitFor("label:Remove photo3.png");
    await talari.type("label:Message", `Look at these ${stamp}`);
    await talari.keyboard.press("enter");
    await talari.waitFor("text:/Sending [12] of 3 attachments/", { timeout: 10000 });

    // To the other conversation and back while the photos go: the message and its count show again at once.
    let started = Date.now();
    await talari.press(`text:Before the photos ${stamp}`);
    await talari.waitFor(`text:You said: Before the photos ${stamp}`, { timeout: 30000 });
    console.log(`another conversation opened in ${Date.now() - started} ms while the photos went`);
    started = Date.now();
    await talari.press(`text:Look at these ${stamp}`);
    await talari.waitFor("text:/Sending [123] of 3 attachments/", { timeout: 1000 });
    console.log(`the conversation came back in ${Date.now() - started} ms`);
    await talari.waitFor("text:/I see 3 images\./", { timeout: 60000 });
  }, 120000);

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
}
