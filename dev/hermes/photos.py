"""Writes COUNT PNG photos of noise, SIDE pixels square, into DIR (stdlib only): heavy, as a camera's are, since noise
does not compress, and drawn as Talari sends PNGs, as they are.

    python3 dev/hermes/photos.py DIR COUNT SIDE
"""

import os
import struct
import sys
import zlib


def png(side: int) -> bytes:
    def part(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    rows = b"".join(b"\x00" + os.urandom(side * 3) for _ in range(side))
    header = struct.pack(">IIBBBBB", side, side, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + part(b"IHDR", header) + part(b"IDAT", zlib.compress(rows, 1)) + part(b"IEND", b"")


folder, count, side = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
os.makedirs(folder, exist_ok=True)
for n in range(1, count + 1):
    with open(os.path.join(folder, f"photo{n}.png"), "wb") as out:
        out.write(png(side))
