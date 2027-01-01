// The SSH tunnels of the gateways reached over SSH (gateway/ssh.ts): the server's Webapp read with the system's ssh,
// then a tunnel from a local port to it, kept while the gateway is, opened again once it ends.
import process, { type ChildProcess } from "process";
import { discoveryArgs, discoveryMarker, firstPort, portTaken, readDiscovery, sshFailure, sshProgram, tunnelArgs, tunnelPorts } from "../gateway/ssh";

/** Why a gateway could not be reached over SSH, said for the user. */
export class SshFailed extends Error {
  override name = "SshFailed";
}

/** Where a gateway reached over SSH answers on this Mac, and the token its server gave. */
export interface Reached {
  address: string;
  token: string;
}

interface Tunnel {
  origin: string;
  child: ChildProcess;
  port: number;
  token: string;
  stderr: string;
  ended: boolean;
  closed?: boolean;
}

const tunnels = new Map<string, Tunnel>();

type Reacher = (id: string, origin: string, fresh: boolean) => Promise<Reached>;
type Closer = (id: string) => void;
let reacher: Reacher = reachOverSsh;
let closer: Closer = endTunnel;

/** Tests reach gateways through `reach` and close their tunnels with `close`, in place of ssh. */
export function scriptTunnels(reach: Reacher, close: Closer) {
  reacher = reach;
  closer = close;
}

/**
 * Where the gateway `id`, kept as `origin` (`ssh://...`), answers: its tunnel while it runs, else a new one to its
 * server's Webapp, with the token read there; `fresh` reads it again and opens a new one.
 */
export const reachGateway = (id: string, origin: string, fresh = false) => reacher(id, origin, fresh);

/** Ends the tunnel of the gateway `id`, if it has one. */
export const closeTunnel = (id: string) => closer(id);

function endTunnel(id: string) {
  const tunnel = tunnels.get(id);
  tunnels.delete(id);
  if (!tunnel) return;
  tunnel.closed = true;
  if (!tunnel.ended) tunnel.child.kill();
}

const addressOf = (port: number) => `http://127.0.0.1:${port}`;

async function reachOverSsh(id: string, origin: string, fresh: boolean): Promise<Reached> {
  const open = tunnels.get(id);
  if (open && !open.ended && open.origin === origin && !fresh) return { address: addressOf(open.port), token: open.token };
  endTunnel(id);
  const webapp = await discover(origin);
  let port = firstPort(id);
  // Every port of the range, from the gateway's own: others may hold some (another app, another copy of Talari).
  for (let tries = 0; tries < tunnelPorts.count; tries++, port = tunnelPorts.first + ((port - tunnelPorts.first + 1) % tunnelPorts.count)) {
    if (await answers(port)) continue;
    const tunnel = await dig(id, origin, port, webapp);
    if (tunnel) return { address: addressOf(port), token: tunnel.token };
  }
  throw new SshFailed("No local port was free for the tunnel.");
}

async function discover(origin: string) {
  let result: Awaited<ReturnType<typeof process.run>>;
  try {
    result = await process.run(sshProgram, discoveryArgs(origin), { timeoutMs: 30_000 });
  } catch (error) {
    const code = (error as { code?: string }).code;
    throw new SshFailed(code === "ETIMEDOUT" ? "The server did not answer over SSH." : "Talari could not run ssh.");
  }
  // 255: ssh's own failure, before the server ran anything.
  if (result.code === 255) throw new SshFailed(sshFailure(result.stderr, origin));
  const read = readDiscovery(result.stdout);
  // Without the marker, the session ended before the script did: what ssh wrote says why.
  if (!read.ok) throw new SshFailed(result.stdout.includes(discoveryMarker) ? read.error : sshFailure(result.stderr, origin));
  return read;
}

// Whether something answers on a local port already, so a tunnel there could not listen.
async function answers(port: number): Promise<boolean> {
  try {
    await fetch(addressOf(port), { signal: AbortSignal.timeout(800) });
    return true;
  } catch {
    return false;
  }
}

const readyWithinMs = 20_000;

// A tunnel on `port`, once it answers: `null` when ssh could not listen there, else why it failed.
async function dig(id: string, origin: string, port: number, webapp: { host: string; port: number; token: string }): Promise<Tunnel | null> {
  let child: ChildProcess;
  try {
    child = process.spawn(sshProgram, tunnelArgs(origin, port, webapp), { stdin: "pipe" });
  } catch {
    throw new SshFailed("Talari could not run ssh.");
  }
  const tunnel: Tunnel = { origin, child, port, token: webapp.token, stderr: "", ended: false };
  child.on("stderr", (text) => {
    tunnel.stderr = (tunnel.stderr + text).slice(-4000);
  });
  child.on("exit", () => {
    tunnel.ended = true;
    if (tunnels.get(id) === tunnel) tunnels.delete(id);
  });
  tunnels.set(id, tunnel);
  const deadline = Date.now() + readyWithinMs;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    if (tunnel.closed) throw new SshFailed("The tunnel was closed.");
    if (tunnel.ended) {
      if (portTaken(tunnel.stderr)) return null;
      throw new SshFailed(sshFailure(tunnel.stderr, origin));
    }
    try {
      await fetch(`${addressOf(port)}/api/status`, { headers: { "X-Hermes-Session-Token": webapp.token }, signal: AbortSignal.timeout(3000) });
      return tunnel;
    } catch {
      // Not listening yet, or the Webapp does not answer behind it (ssh says so).
      if (/open failed|connect failed/i.test(tunnel.stderr)) {
        endTunnel(id);
        throw new SshFailed(sshFailure(tunnel.stderr, origin));
      }
    }
  }
  endTunnel(id);
  throw new SshFailed("The server did not answer over SSH.");
}
