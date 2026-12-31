"""A slow link to the gateway (stdlib only): relays TCP from LISTEN to TARGET on 127.0.0.1, what the client sends
held to RATE bytes a second, as a slow uplink holds it: one uplink for every connection (the socket and each HTTP
request share it, chunk by chunk as they come), and no credit saved while it is idle. What the gateway sends comes
back at once.

    python3 dev/hermes/throttle.py LISTEN TARGET RATE [CUT]

RATE 0 relays at full speed. With CUT, a word: once the gateway starts a turn on a message holding it (`message.start`'s
`user_text`), every connection relayed then is reset a second and a half later, as a network that drops, once: a test
cuts the link that way.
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


async def pipe(reader: asyncio.StreamReader, writer: asyncio.StreamWriter, rate: float | None, cut: bytes | None) -> None:
    global free_at, cut_done
    try:
        while data := await reader.read(16384):
            if rate:
                now = time.monotonic()
                free_at = max(now, free_at) + len(data) / rate
                await asyncio.sleep(free_at - now)
            if cut and not cut_done and cut in data and b'"user_text"' in data:
                cut_done = True
                asyncio.get_running_loop().call_later(cut_after_s, cut_all)
            writer.write(data)
            await writer.drain()
    except ConnectionError:
        pass
    finally:
        writer.close()


async def main(listen: int, target: int, rate: float, cut: bytes | None) -> None:
    async def serve(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            upstream_reader, upstream_writer = await asyncio.open_connection("127.0.0.1", target)
        except OSError:
            writer.close()
            return
        live.update((writer, upstream_writer))
        try:
            await asyncio.gather(pipe(reader, upstream_writer, rate, None), pipe(upstream_reader, writer, None, cut))
        finally:
            live.difference_update((writer, upstream_writer))

    server = await asyncio.start_server(serve, "127.0.0.1", listen)
    async with server:
        await server.serve_forever()


asyncio.run(main(int(sys.argv[1]), int(sys.argv[2]), float(sys.argv[3]), sys.argv[4].encode() if len(sys.argv) > 4 else None))
