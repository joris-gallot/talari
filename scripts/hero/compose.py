# /// script
# requires-python = ">=3.10"
# dependencies = ["numpy==2.3.2", "pillow==11.3.0"]
# ///
"""Lays the window captures of scripts/hero.sh on a background, with a soft shadow: the README's hero and its skins.

The hero's background is Ciel's sky in dots, as the window wears it (scripts/demo/wallpaper.py, run by scripts/hero.sh
into ground-light.png and ground-dark.png): by day in light, at dusk in dark. The skins' is drawn here in Ciel's colors,
a gradient with dots in its corners that fade toward the windows.
A window with Frosted Glass is captured without the system's material: its ground is see-through, and the background
is blurred and tinted under it, as macOS draws the desktop behind the window. A skin's window covers it.

Run by scripts/hero.sh: uv run scripts/hero/compose.py <captures dir> <output dir>
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SIZE = (2200, 1560)
# The skins' background, from Ciel's light palette: the gradient's top and bottom, and the dots' ink and opacity.
GROUND = ((222, 233, 246), (252, 226, 213), (58, 36, 48), 0.11)
CELL = 18
# A darker shadow in dark mode, where a light one would not show against the window.
SHADOW = {"light": 80, "dark": 150}
# The HUD material's own tint over the blurred desktop, measured: light keeps 47% of the desktop, dark 56%.
TINT = {"light": (224, 224, 224, 135), "dark": (59, 59, 59, 112)}
BLUR = 40
# The skins' picture: its windows from left to right with their appearance, a third of the hero's width each.
SKINS = [("talari", "light"), ("rivage", "light"), ("plume", "dark")]
GAP = 56


def lay(ground: Image.Image, window: Image.Image, x: int, y: int, scheme: str, scale: float = 1.0) -> Image.Image:
    """`ground` with `window` at (x, y), its shadow under it, and the blurred ground under its see-through parts."""
    # The window's own shape, without the faint shadow macOS leaves around its rounded corners: its see-through
    # ground stays above that threshold.
    shape = window.getchannel("A").point(lambda a: 255 if a > 60 else 0)
    shadow = Image.new("RGBA", ground.size, (0, 0, 0, 0))
    shadow.paste(Image.new("RGBA", window.size, (0, 0, 0, SHADOW[scheme])), (x, y + round(24 * scale)), shape)
    laid = Image.alpha_composite(ground, shadow.filter(ImageFilter.GaussianBlur(50 * scale)))
    # The ground under the window, blurred past its edges so they do not darken, then the material's tint.
    blur = BLUR * scale
    margin = round(blur * 3)
    around = ground.crop((x - margin, y - margin, x + window.width + margin, y + window.height + margin))
    glass = around.filter(ImageFilter.GaussianBlur(blur)).crop((margin, margin, margin + window.width, margin + window.height))
    glass = Image.alpha_composite(glass, Image.new("RGBA", window.size, TINT[scheme]))
    laid.paste(glass, (x, y), shape)
    laid.alpha_composite(window, (x, y))
    return laid


def ground(size: tuple[int, int]) -> Image.Image:
    """The skins' background: a gradient down the picture, and dots in a halftone that grow toward its corners."""
    top, bottom, ink, opacity = GROUND
    width, height = size
    y, x = np.mgrid[0:height, 0:width].astype(np.float32)
    along = np.clip(y / height * 0.8 + x / width * 0.2, 0, 1)[..., None]
    gradient = Image.fromarray((np.array(top) * (1 - along) + np.array(bottom) * along).astype(np.uint8)).convert("RGBA")
    reach = max(width, height)

    def glow(cx: float, cy: float, radius: float) -> np.ndarray:
        return np.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (radius * reach) ** 2)

    field = np.clip(glow(0, 0, 0.36) + glow(width, height, 0.4) * 0.9 + glow(width, 0, 0.24) * 0.5 + glow(0, height, 0.28) * 0.6, 0, 1)
    dots = Image.new("L", size, 0)
    draw = ImageDraw.Draw(dots)
    for cy in range(CELL // 2, height, CELL):
        for cx in range(CELL // 2, width, CELL):
            radius = 0.34 * CELL * float(np.sqrt(field[cy, cx]))
            if radius > 0.7:
                draw.ellipse((cx - radius, cy - radius, cx + radius, cy + radius), fill=255)
    layer = Image.new("RGBA", size, ink + (0,))
    layer.putalpha(dots.point(lambda v: round(v * opacity)))
    return Image.alpha_composite(gradient, layer)


def main(captures: Path, output: Path) -> None:
    width, height = SIZE
    for scheme in SHADOW:
        window = Image.open(captures / f"hero-{scheme}.png").convert("RGBA")
        x, y = (width - window.width) // 2, (height - window.height) // 2
        sky = Image.open(captures / f"ground-{scheme}.png").convert("RGBA")
        lay(sky, window, x, y, scheme).convert("RGB").save(output / f"readme-hero-{scheme}.png", optimize=True)

    tile_width = (width - GAP * (len(SKINS) + 1)) // len(SKINS)
    windows = []
    for name, scheme in SKINS:
        window = Image.open(captures / f"skin-{name}.png").convert("RGBA")
        scale = tile_width / window.width
        windows.append((window.resize((tile_width, round(window.height * scale)), Image.LANCZOS), scheme, scale))
    band = max(window.height for window, _, _ in windows) + GAP * 2
    picture = ground((width, band))
    for index, (window, scheme, scale) in enumerate(windows):
        x = GAP + index * (tile_width + GAP)
        picture = lay(picture, window, x, (band - window.height) // 2, scheme, scale)
    picture.convert("RGB").save(output / "readme-skins.png", optimize=True)


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
