import { expect, test } from "nsh/test";
import { discoveryArgs, firstPort, isSshOrigin, portTaken, readDestination, readDiscovery, sshFailure, terminalDestination, tunnelArgs, tunnelPorts } from "./ssh";

test("a server is typed as ssh takes it, and kept as an ssh:// origin", () => {
  expect(readDestination(" you@server ")).toEqual({ ok: true, origin: "ssh://you@server" });
  expect(readDestination("ssh://you@server:2222")).toEqual({ ok: true, origin: "ssh://you@server:2222" });
  expect(readDestination("lab")).toEqual({ ok: true, origin: "ssh://lab" });
  expect(readDestination("  ")).toEqual({ ok: false, error: "Enter the server, like you@server." });
  for (const typed of ["-oProxyCommand=x", "you@server; rm -rf ~", "you@server x", "$(id)@server"])
    expect(readDestination(typed)).toEqual({ ok: false, error: "Enter the server as ssh takes it, like you@server." });
  expect(isSshOrigin("ssh://lab")).toBe(true);
  expect(isSshOrigin("http://127.0.0.1:9120")).toBe(false);
});

test("ssh never prompts, and gets the server after its options", () => {
  const args = discoveryArgs("ssh://you@server");
  expect(args).toContain("BatchMode=yes");
  expect(args.at(-3)).toBe("--");
  expect(args.at(-2)).toBe("ssh://you@server");
  expect(args.at(-1)!.startsWith("sh -c '")).toBe(true);
  const tunnel = tunnelArgs("ssh://you@server", 19205, { host: "127.0.0.1", port: 9120 });
  expect(tunnel.slice(-5)).toEqual(["-L", "127.0.0.1:19205:127.0.0.1:9120", "--", "ssh://you@server", "cat >/dev/null"]);
  expect(tunnel).toContain("ExitOnForwardFailure=yes");
});

test("the server's answer gives its Webapp's address for its own clients, and its token", () => {
  expect(readDiscovery("Serving at http://127.0.0.1:9130\ntalari:token\nsecret\n")).toEqual({ ok: true, host: "127.0.0.1", port: 9130, token: "secret" });
  expect(readDiscovery("Serving at http://0.0.0.0:9120 (this machine's own clients use http://127.0.0.1:9121)\ntalari:token\nsecret")).toEqual({
    ok: true,
    host: "127.0.0.1",
    port: 9121,
    token: "secret",
  });
  expect(readDiscovery("Serving at http://0.0.0.0:9120\ntalari:token\nsecret")).toMatchObject({ host: "127.0.0.1", port: 9120 });
  // Without hermes on the PATH, the Webapp's default address.
  expect(readDiscovery("talari:no-hermes\ntalari:token\nsecret")).toEqual({ ok: true, host: "127.0.0.1", port: 9120, token: "secret" });
  expect(readDiscovery("The gateway is not running. Run hermes webapp to start it.\ntalari:token\n")).toEqual({
    ok: false,
    error: "On the server: The gateway is not running. Run hermes webapp to start it.",
  });
  expect(readDiscovery("Serving at http://127.0.0.1:9120\ntalari:token\n")).toEqual({ ok: false, error: "The server has no Webapp session token: run hermes webapp there." });
  expect(readDiscovery("motd")).toEqual({ ok: false, error: "The server did not answer as expected." });
});

test("what ssh wrote is said for the user", () => {
  expect(sshFailure("you@server: Permission denied (publickey).", "ssh://you@server")).toBe(
    "The server refused your SSH key. Connect once with ssh you@server in Terminal, or add your key to ssh-agent.",
  );
  expect(sshFailure("ssh: Could not resolve hostname nope: nodename nor servname provided", "ssh://nope")).toBe("Could not find this server. Check its name.");
  expect(sshFailure("ssh: connect to host lab port 22: Connection refused", "ssh://lab")).toBe("Could not reach the server over SSH.");
  expect(sshFailure("channel 2: open failed: connect failed: Connection refused", "ssh://lab")).toBe("The server's Webapp does not answer: run hermes webapp there.");
  expect(sshFailure("weird\nsomething else\n", "ssh://lab")).toBe("SSH failed: something else");
  expect(terminalDestination("ssh://you@server")).toBe("you@server");
  expect(terminalDestination("ssh://you@server:2222")).toBe("ssh://you@server:2222");
  expect(portTaken("bind [127.0.0.1]:19200: Address already in use")).toBe(true);
});

test("a gateway's tunnel tries the same local port each time, in Talari's range", () => {
  expect(firstPort("abc")).toBe(firstPort("abc"));
  for (const id of ["a", "b", "some-uuid-1234"]) {
    expect(firstPort(id)).toBeGreaterThanOrEqual(tunnelPorts.first);
    expect(firstPort(id)).toBeLessThan(tunnelPorts.first + tunnelPorts.count);
  }
});
