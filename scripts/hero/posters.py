# /// script
# requires-python = ">=3.10"
# dependencies = ["pillow==11.3.0"]
# ///
"""Turns the window captures of scripts/hero.sh into talari.dev's posters: <theme>-<appearance>.webp.

macOS bakes the window's shadow into its captures, which shows as a dark box around the bottom corners on the page.
The top-left corner, where that shadow barely reaches, gives the shape every corner takes.

Run by scripts/hero.sh: uv run scripts/hero/posters.py <captures dir> <output dir>
"""

import sys
from pathlib import Path

from PIL import Image

# Wider than the corner's rounding (about 32 px at 2x).
CORNER = 48
# Below this, a corner pixel is the shadow's, not the window's edge.
FAINT = 20


def clear_corners(window: Image.Image) -> Image.Image:
    window = window.convert("RGBA")
    w, h = window.size
    px = window.load()
    shape = [[0 if px[x, y][3] < FAINT else px[x, y][3] for x in range(CORNER)] for y in range(CORNER)]
    for flip_x in (False, True):
        for flip_y in (False, True):
            for y in range(CORNER):
                for x in range(CORNER):
                    tx = w - 1 - x if flip_x else x
                    ty = h - 1 - y if flip_y else y
                    r, g, b, a = px[tx, ty]
                    if a < 255 or shape[y][x] < 255:
                        px[tx, ty] = (r, g, b, shape[y][x]) if shape[y][x] else (0, 0, 0, 0)
    return window


def main() -> None:
    captures, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    for capture in sorted(captures.glob("poster-*.png")):
        name = capture.stem.removeprefix("poster-")
        clear_corners(Image.open(capture)).save(out / f"{name}.webp", "WEBP", quality=90, method=6)
        print(f"{out}/{name}.webp")


if __name__ == "__main__":
    main()
