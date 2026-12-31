"""A slow link to the gateway (stdlib only): relays TCP from LISTEN to TARGET on 127.0.0.1, what the client sends
held to RATE bytes a second, as a slow uplink holds it: one uplink for every connection (the socket and each HTTP
request share it, chunk by chunk as they come), and no credit saved while it is idle. What the gateway sends comes
back at once.

    python3 dev/hermes/throttle.py LISTEN TARGET RATE [CUT UNANSWERED DROPPED]

RATE 0 relays at full speed. The three words drop the link, as a network that drops, each once:

- CUT: once the gateway starts a turn on a message holding it (`message.start`'s `user_text`), every connection relayed
  then is reset a second and a half later.
- UNANSWERED: the gateway takes the first `prompt.submit` holding it, but its answer never comes back: the link drops a
  second later.
- DROPPED: the second `prompt.submit` holding it never reaches the gateway: the link drops instead.
"""

import asyncio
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
# How many `prompt.submit` frames held each of UNANSWERED and DROPPED.
submits_seen: dict[bytes, int] = {}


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


async def pipe(reader: asyncio.StreamReader, writer: asyncio.StreamWriter, rate: float | None, conn: Connection,
               cut: bytes | None = None, uplink: Uplink | None = None, unanswered: bytes | None = None,
               dropped: bytes | None = None) -> None:
    global free_at, cut_done
    try:
        while data := await reader.read(16384):
            if rate:
                now = time.monotonic()
                free_at = max(now, free_at) + len(data) / rate
                await asyncio.sleep(free_at - now)
            for text in uplink.texts(data) if uplink else []:
                if b'"prompt.submit"' not in text:
                    continue
                for word in (unanswered, dropped):
                    if word and word in text:
                        submits_seen[word] = submits_seen.get(word, 0) + 1
                if unanswered and unanswered in text and submits_seen[unanswered] == 1:
                    conn.deaf = True
                    asyncio.get_running_loop().call_later(1.0, cut_all)
                if dropped and dropped in text and submits_seen[dropped] == 2:
                    cut_all()
                    return
            if conn.deaf and not uplink:
                continue
            if cut and not cut_done and cut in data and b'"user_text"' in data:
                cut_done = True
                asyncio.get_running_loop().call_later(cut_after_s, cut_all)
            writer.write(data)
            await writer.drain()
    except ConnectionError:
        pass
    finally:
        writer.close()


async def main(listen: int, target: int, rate: float, cut: bytes | None, unanswered: bytes | None, dropped: bytes | None) -> None:
    async def serve(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            upstream_reader, upstream_writer = await asyncio.open_connection("127.0.0.1", target)
        except OSError:
            writer.close()
            return
        live.update((writer, upstream_writer))
        conn = Connection()
        uplink = Uplink() if unanswered or dropped else None
        try:
            await asyncio.gather(
                pipe(reader, upstream_writer, rate, conn, uplink=uplink, unanswered=unanswered, dropped=dropped),
                pipe(upstream_reader, writer, None, conn, cut=cut),
            )
        finally:
            live.difference_update((writer, upstream_writer))

    server = await asyncio.start_server(serve, "127.0.0.1", listen)
    async with server:
        await server.serve_forever()


words: list[bytes | None] = [word.encode() for word in sys.argv[4:7]]
words += [None] * (3 - len(words))
asyncio.run(main(int(sys.argv[1]), int(sys.argv[2]), float(sys.argv[3]), *words))
