"""A slow link to the gateway (stdlib only): relays TCP from LISTEN to TARGET on 127.0.0.1, what the client sends
held to RATE bytes a second, as a slow uplink holds it: one uplink for every connection (the socket and each HTTP
request share it, chunk by chunk as they come), and no credit saved while it is idle. What the gateway sends comes
back at once.

    python3 dev/hermes/throttle.py LISTEN TARGET RATE
"""

import asyncio
import sys
import time

# When the uplink is next free to carry a chunk.
free_at = 0.0


async def pipe(reader: asyncio.StreamReader, writer: asyncio.StreamWriter, rate: float | None) -> None:
    global free_at
    try:
        while data := await reader.read(16384):
            if rate:
                now = time.monotonic()
                free_at = max(now, free_at) + len(data) / rate
                await asyncio.sleep(free_at - now)
            writer.write(data)
            await writer.drain()
    except ConnectionError:
        pass
    finally:
        writer.close()


async def main(listen: int, target: int, rate: float) -> None:
    async def serve(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            upstream_reader, upstream_writer = await asyncio.open_connection("127.0.0.1", target)
        except OSError:
            writer.close()
            return
        await asyncio.gather(pipe(reader, upstream_writer, rate), pipe(upstream_reader, writer, None))

    server = await asyncio.start_server(serve, "127.0.0.1", listen)
    async with server:
        await server.serve_forever()


asyncio.run(main(int(sys.argv[1]), int(sys.argv[2]), float(sys.argv[3])))
