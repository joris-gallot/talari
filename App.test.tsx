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
