"""A slow link to the gateway (stdlib only): relays TCP from LISTEN to TARGET on 127.0.0.1, what the client sends
held to RATE bytes a second, as a slow uplink holds it: one uplink for every connection (the socket and each HTTP
request share it, chunk by chunk as they come), and no credit saved while it is idle. What the gateway sends comes
back at once.

    python3 dev/hermes/throttle.py LISTEN TARGET RATE [CUT UNANSWERED DROPPED CONTROL]

RATE 0 relays at full speed. The words drop the link, as a network that drops:

- CUT: once the gateway starts a turn on a message holding it (`message.start`'s `user_text`), every connection relayed
  then is reset a second and a half later, once.
- UNANSWERED: the gateway takes a message holding it (`prompt.submit`, or `session.steer` into a running turn) the
  first time its text comes, but its answer never comes back: the link drops a second later.
- DROPPED: a message holding it, the second time its text comes, never reaches the gateway: the link drops instead.
- CONTROL: the first control of a queued message (`prompt.steer_queued`, `prompt.send_queued_next`, `prompt.cancel`)
  sent on the connection that sent a message holding it is taken, but its answer never comes back, as UNANSWERED.
"""

import asyncio
import json
import socket
import struct
import sys
import time

# When the uplink is next free to carry a chunk.
free_at = 0.0
# The ends of the connections relayed now, reset by a cut.
live: set[asyncio.StreamWriter] = set()
cut_after_s = 1.5
cut_done = False
# How many times each message's text was sent.
said: dict[str, int] = {}
queue_controls = {"prompt.steer_queued", "prompt.send_queued_next", "prompt.cancel"}
messages = {"prompt.submit", "session.steer"}


def cut_all() -> None:
    ends = list(live)
    live.clear()
    for end in ends:
        # Reset, as a network that drops: a plain close would read as the other end leaving. One already closing must
        # not spare the others.
        try:
            sock = end.get_extra_info("socket")
            if sock is not None:
                sock.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))
            end.transport.abort()
        except Exception:
            pass
    print(f"throttle: cut {len(ends) // 2} connections", flush=True)


class Uplink:
    """The text frames a client sends over a WebSocket: masked, a word in them only shows once they are decoded."""

    def __init__(self) -> None:
        self.buffer = b""
        self.upgraded: bool | None = None

    def texts(self, data: bytes) -> list[bytes]:
        if self.upgraded is False:
            return []
        self.buffer += data
        if self.upgraded is None:
            end = self.buffer.find(b"\r\n\r\n")
            if end < 0:
                return []
            self.upgraded = b"upgrade: websocket" in self.buffer[:end].lower()
            self.buffer = self.buffer[end + 4 :] if self.upgraded else b""
        texts = []
        while len(self.buffer) >= 2:
            masked, length, at = self.buffer[1] & 0x80, self.buffer[1] & 0x7F, 2
            if length == 126:
                if len(self.buffer) < 4:
                    break
                length, at = struct.unpack(">H", self.buffer[2:4])[0], 4
            elif length == 127:
                if len(self.buffer) < 10:
                    break
                length, at = struct.unpack(">Q", self.buffer[2:10])[0], 10
            mask = self.buffer[at : at + 4] if masked else b"\0\0\0\0"
            at += 4 if masked else 0
            if len(self.buffer) < at + length:
                break
            if self.buffer[0] & 0x0F == 1:
                texts.append(bytes(b ^ mask[i % 4] for i, b in enumerate(self.buffer[at : at + length])))
            self.buffer = self.buffer[at + length :]
        return texts


class Connection:
    def __init__(self) -> None:
        # Once set, nothing the gateway sends on this connection comes through.
        self.deaf = False
        # Whether its next queue control goes unanswered (CONTROL).
        self.armed = False

    def unanswered(self) -> None:
        self.deaf = True
        asyncio.get_running_loop().call_later(1.0, cut_all)


async def pipe(reader: asyncio.StreamReader, writer: asyncio.StreamWriter, rate: float | None, conn: Connection,
               cut: str | None = None, uplink: Uplink | None = None, words: dict[str, str] | None = None) -> None:
    global free_at, cut_done
    try:
        while data := await reader.read(16384):
            if rate:
                now = time.monotonic()
                free_at = max(now, free_at) + len(data) / rate
                await asyncio.sleep(free_at - now)
            for frame in uplink.texts(data) if uplink else []:
                try:
                    request = json.loads(frame)
                except ValueError:
                    continue
                method = request.get("method") if isinstance(request, dict) else None
                if method in queue_controls and conn.armed:
                    conn.armed = False
                    conn.unanswered()
                if method not in messages or not words:
                    continue
                text = str((request.get("params") or {}).get("text") or "")
                said[text] = said.get(text, 0) + 1
                if words.get("control") and words["control"] in text:
                    conn.armed = True
                if words.get("unanswered") and words["unanswered"] in text and said[text] == 1:
                    conn.unanswered()
                if words.get("dropped") and words["dropped"] in text and said[text] == 2:
                    cut_all()
                    return
            if conn.deaf and not uplink:
                continue
            if cut and not cut_done and cut.encode() in data and b'"user_text"' in data:
                cut_done = True
                asyncio.get_running_loop().call_later(cut_after_s, cut_all)
            writer.write(data)
            await writer.drain()
    except ConnectionError:
        pass
    finally:
        writer.close()


async def main(listen: int, target: int, rate: float, cut: str | None, words: dict[str, str]) -> None:
    async def serve(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            upstream_reader, upstream_writer = await asyncio.open_connection("127.0.0.1", target)
        except OSError:
            writer.close()
            return
        live.update((writer, upstream_writer))
        conn = Connection()
        uplink = Uplink() if words else None
        try:
            await asyncio.gather(
                pipe(reader, upstream_writer, rate, conn, uplink=uplink, words=words),
                pipe(upstream_reader, writer, None, conn, cut=cut),
            )
        finally:
            live.difference_update((writer, upstream_writer))

    server = await asyncio.start_server(serve, "127.0.0.1", listen)
    async with server:
        await server.serve_forever()


asyncio.run(main(int(sys.argv[1]), int(sys.argv[2]), float(sys.argv[3]), sys.argv[4] if len(sys.argv) > 4 else None,
                 dict(zip(("unanswered", "dropped", "control"), sys.argv[5:8]))))
