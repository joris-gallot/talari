#!/usr/bin/env python3
"""Draws the gallery skins' pictures and packs each skin's folder into a .talari-skin beside it, the files talari.dev's
Skins page offers. Horizon, the skin the web demo's agent writes, is packed from demo/horizon.ts (through node).

    python3 skins/gallery/make.py

A folder holds skin.json, its pictures and videos under assets/, and optionally background.wgsl and effect.wgsl,
which go in as its background's source and effect. The .talari-skin is that JSON, its assets in base64 under their
assets/ paths, gzipped: the file Settings, Appearance, Add Skin reads.
"""
import base64
import gzip
import json
import math
import random
import struct
import subprocess
import zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent


def png(path: Path, width: int, height: int, pixel) -> None:
    rows = bytearray()
    for y in range(height):
        rows.append(0)
        for x in range(width):
            rows.extend(pixel(x, y))

    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(bytes(rows), 9)) + chunk(b"IEND", b""))


def mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def dunes(width: int = 1280, height: int = 800) -> None:
    """Ridges of sand in rows under a pale sky, each lit on one flank: drawn by hand, no source picture."""
    rng = random.Random(7)
    layers = []
    for k in range(6):
        depth = k / 5
        layers.append({
            "base": 0.42 + depth * 0.48,
            "waves": [(rng.uniform(1.2, 3.4) * (1 + depth), rng.uniform(0, math.tau), rng.uniform(0.02, 0.05) * (1 - depth * 0.4)) for _ in range(3)],
            "lit": mix((236, 205, 160), (222, 168, 112), depth),
            "shade": mix((190, 150, 118), (150, 96, 62), depth),
        })

    def ridge(layer, u):
        return layer["base"] - sum(a * math.sin(f * u * math.tau + p) for f, p, a in layer["waves"])

    def slope(layer, u):
        return ridge(layer, u + 0.002) - ridge(layer, u - 0.002)

    tops = [[ridge(layer, x / width) for x in range(width)] for layer in layers]
    slopes = [[slope(layer, x / width) for x in range(width)] for layer in layers]

    def pixel(x, y):
        v = y / height
        color = mix((168, 196, 222), (246, 226, 196), min(1.0, v / 0.5))
        for k, layer in enumerate(layers):
            top = tops[k][x]
            if v < top:
                continue
            # Lit on one flank near the crest, flatter further down.
            light = 0.5 + 0.5 * math.tanh(slopes[k][x] * 60) * math.exp(-(v - top) * 9)
            color = mix(layer["shade"], layer["lit"], light)
        grain = rng.uniform(-2.5, 2.5)
        return bytes(max(0, min(255, round(c + grain))) for c in color)

    png(HERE / "dunes" / "assets" / "dunes.png", width, height, pixel)


def pack(folder: Path) -> None:
    skin = json.loads((folder / "skin.json").read_text())
    for name, field in (("background.wgsl", "source"), ("effect.wgsl", "effect")):
        if (folder / name).exists():
            skin["background"][field] = (folder / name).read_text()
    assets = sorted((folder / "assets").glob("*")) if (folder / "assets").exists() else []
    skin["assets"] = {f"assets/{asset.name}": base64.b64encode(asset.read_bytes()).decode() for asset in assets}
    write(folder.with_suffix(".talari-skin"), skin)


def write(out: Path, skin: dict) -> None:
    out.write_bytes(gzip.compress(json.dumps(skin).encode(), mtime=0))
    print(f"{out.relative_to(HERE.parent.parent)}: {out.stat().st_size // 1024} KB")


def horizon() -> None:
    root = HERE.parent.parent
    script = 'import("./demo/horizon.ts").then(m => process.stdout.write(JSON.stringify(m.horizon)))'
    skin = json.loads(subprocess.run(["node", "-e", script], cwd=root, check=True, capture_output=True, text=True).stdout)
    write(HERE / "horizon.talari-skin", {**skin, "assets": {}})


if __name__ == "__main__":
    dunes()
    for folder in sorted(path for path in HERE.iterdir() if (path / "skin.json").exists()):
        pack(folder)
    horizon()
