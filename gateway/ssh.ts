// A gateway reached over SSH: Talari runs the system's ssh with the user's keys, reads where the server's Webapp
// listens and its session token there, then keeps a tunnel to it open. Kept as `ssh://<destination>`.

/** The ssh Talari runs: the system's, granted by path in nsh.json. */
export const sshProgram = "/usr/bin/ssh";

/** Where a server's Webapp listens when `hermes webapp --status` does not say. */
export const defaultWebappPort = 9120;

/** The local ports a tunnel may take, the first one tried derived from the gateway. */
export const tunnelPorts = { first: 19200, count: 100 };

const scheme = "ssh://";

/** Whether a kept gateway's origin is one reached over SSH. */
export const isSshOrigin = (origin: string) => origin.startsWith(scheme);

/**
 * The origin a gateway reached over SSH is kept under, `ssh://you@server`, which is also what ssh is given: it takes
 * that form, a port after the host included, and a host of ~/.ssh/config in it.
 */
export const sshOrigin = (destination: string) => `${scheme}${destination}`;

export type DestinationReading = { ok: true; origin: string } | { ok: false; error: string };

/** What the user typed, `you@server`, a host of ~/.ssh/config or `ssh://you@server:2222`, as the origin to keep. */
export function readDestination(text: string): DestinationReading {
  const destination = text.trim().replace(/^ssh:\/\//, "");
  if (!destination) return { ok: false, error: "Enter the server, like you@server." };
  // Never an option nor anything a shell would read: ssh gets it as one argument.
  if (destination.startsWith("-") || !/^[A-Za-z0-9._%+@:[\]-]+$/.test(destination)) return { ok: false, error: "Enter the server as ssh takes it, like you@server." };
  return { ok: true, origin: sshOrigin(destination) };
}

// Each connection: never a prompt (a key ssh-agent or the Keychain does not hold fails instead), a host seen for the
// first time trusted as Terminal's first `ssh` would ask to, one whose key changed refused, and a dead link noticed.
const options = [
  "-o", "BatchMode=yes",
  "-o", "StrictHostKeyChecking=accept-new",
  "-o", "ConnectTimeout=10",
  "-o", "ServerAliveInterval=15",
  "-o", "ServerAliveCountMax=3",
];

/** The line between what the server says of its Webapp and its token. */
export const discoveryMarker = "talari:token";
const marker = discoveryMarker;

// Run by the server's own sh, whatever the user's shell: the Webapp's address as Hermes says it, then its token.
const script = [
  'h="${HERMES_HOME:-$HOME/.hermes}"',
  'PATH="$HOME/.local/bin:$PATH"',
  "if command -v hermes >/dev/null 2>&1; then hermes webapp --status 2>&1; else echo talari:no-hermes; fi",
  `echo ${marker}`,
  'cat "$h/webapp/session-token" 2>/dev/null',
].join("; ");

/** The arguments that read the server's Webapp: its status, then its session token. */
export const discoveryArgs = (origin: string) => [...options, "--", origin, `sh -c '${script}'`];

/**
 * The arguments of the tunnel from `localPort` on this Mac to the server's Webapp. Its session reads ssh's stdin until
 * it ends: given a pipe Talari holds, the tunnel ends with Talari, even killed, rather than keeping its port.
 */
export const tunnelArgs = (origin: string, localPort: number, webapp: { host: string; port: number }) => [
  ...options,
  "-o", "ExitOnForwardFailure=yes",
  "-L", `127.0.0.1:${localPort}:${webapp.host}:${webapp.port}`,
  "--", origin,
  "cat >/dev/null",
];

export type Discovery = { ok: true; host: string; port: number; token: string } | { ok: false; error: string };

/** What the server answered: where its Webapp listens and its token, or why Talari cannot connect to it. */
export function readDiscovery(stdout: string): Discovery {
  const at = stdout.lastIndexOf(marker);
  if (at < 0) return { ok: false, error: "The server did not answer as expected." };
  const status = stdout.slice(0, at).trim();
  const token = stdout.slice(at + marker.length).trim();
  // "Serving at http://0.0.0.0:9120 (this machine's own clients use http://127.0.0.1:9120)": the one for this machine.
  const served = /this machine's own clients use (https?:\/\/\S+?)\)/.exec(status)?.[1] ?? /Serving at (https?:\/\/\S+)/.exec(status)?.[1];
  if (!served && status !== "talari:no-hermes") return { ok: false, error: `On the server: ${status.split("\n").filter(Boolean).at(-1) ?? "its Webapp does not answer."}` };
  if (!token) return { ok: false, error: "The server has no Webapp session token: run hermes webapp there." };
  if (!served) return { ok: true, host: "127.0.0.1", port: defaultWebappPort, token };
  let url: URL;
  try {
    url = new URL(served);
  } catch {
    return { ok: false, error: `On the server: ${status}` };
  }
  const port = Number(url.port) || (url.protocol === "https:" ? 443 : 80);
  // A Webapp bound to every interface is reached on the server's own loopback.
  const host = ["0.0.0.0", "[::]", "localhost"].includes(url.hostname) ? "127.0.0.1" : url.hostname;
  return { ok: true, host, port, token };
}

const failures: [RegExp, (destination: string) => string][] = [
  [/Permission denied|Too many authentication failures/i, (destination) => `The server refused your SSH key. Connect once with ssh ${destination} in Terminal, or add your key to ssh-agent.`],
  [/Could not resolve hostname/i, () => "Could not find this server. Check its name."],
  [/Host key verification failed|REMOTE HOST IDENTIFICATION HAS CHANGED/i, (destination) => `The server's host key changed. Check it with ssh ${destination} in Terminal.`],
  // Before the link's own failures: a forward refused on the server says "Connection refused" too.
  [/open failed|connect failed/i, () => "The server's Webapp does not answer: run hermes webapp there."],
  [/Connection refused|timed out|No route to host|Network is unreachable|Connection closed|Connection reset/i, () => "Could not reach the server over SSH."],
  [/Address already in use|cannot listen to port|Could not request local forwarding/i, () => "Another app holds the port the tunnel needs."],
];

/** What a user types in Terminal to reach the server of `origin`: `you@server`, or the URI when it names a port. */
export const terminalDestination = (origin: string) => {
  const bare = origin.replace(/^ssh:\/\//, "");
  return /:\d+$/.test(bare) ? origin : bare;
};

/** Why ssh failed, from what it wrote, said for the user. */
export function sshFailure(stderr: string, origin: string): string {
  const destination = terminalDestination(origin);
  for (const [pattern, say] of failures) if (pattern.test(stderr)) return say(destination);
  const last = stderr.split("\n").map((line) => line.trim()).filter(Boolean).at(-1);
  return last ? `SSH failed: ${last}` : "SSH failed.";
}

/** Whether ssh gave up because the tunnel's local port is taken, so another one is worth trying. */
export const portTaken = (stderr: string) => /Address already in use|cannot listen to port|Could not request local forwarding/i.test(stderr);

/** The local port a gateway's tunnel tries first: the same one each time for the same gateway, while it is free. */
export function firstPort(id: string): number {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return tunnelPorts.first + (hash % tunnelPorts.count);
}
