# /// script
# requires-python = ">=3.10"
# dependencies = ["pillow==11.3.0"]
# ///
"""Lays the window captures of scripts/hero.sh on the background, with a soft shadow: the README's hero and its skins.

A window with Frosted Glass is captured without the system's material: its ground is see-through, and the background
is blurred and tinted under it, as macOS draws the desktop behind the window. A skin's window covers it.

Run by scripts/hero.sh: uv run scripts/hero/compose.py <captures dir> <output dir>
The background is a gradient by Logan Voss on Unsplash (unsplash.com/photos/ADlIZa4mdHQ), cropped to the hero's size.
"""

import sys
from pathlib import Path

from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
# A darker shadow in dark mode, where a light one would not show against the window.
SHADOW = {"light": 80, "dark": 150}
# The HUD material's own tint over the blurred desktop, measured: light keeps 47% of the desktop, dark 56%.
TINT = {"light": (224, 224, 224, 135), "dark": (59, 59, 59, 112)}
BLUR = 40
# Black laid over the background in dark mode: the photo is light, and light text reads better on a dimmer desktop.
DIM = {"light": 0, "dark": 90}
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


def dimmed(photo: Image.Image, scheme: str) -> Image.Image:
    return Image.alpha_composite(photo, Image.new("RGBA", photo.size, (0, 0, 0, DIM[scheme])))


def main(captures: Path, output: Path) -> None:
    photo = Image.open(HERE / "background.jpg").convert("RGBA")
    width, height = photo.size
    for scheme in SHADOW:
        window = Image.open(captures / f"hero-{scheme}.png").convert("RGBA")
        x, y = (width - window.width) // 2, (height - window.height) // 2
        lay(dimmed(photo, scheme), window, x, y, scheme).convert("RGB").save(output / f"readme-hero-{scheme}.png", optimize=True)

    tile_width = (width - GAP * (len(SKINS) + 1)) // len(SKINS)
    windows = []
    for name, scheme in SKINS:
        window = Image.open(captures / f"skin-{name}.png").convert("RGBA")
        scale = tile_width / window.width
        windows.append((window.resize((tile_width, round(window.height * scale)), Image.LANCZOS), scheme, scale))
    band = max(window.height for window, _, _ in windows) + GAP * 2
    top = (height - band) // 2
    ground = photo.crop((0, top, width, top + band))
    for index, (window, scheme, scale) in enumerate(windows):
        x = GAP + index * (tile_width + GAP)
        ground = lay(ground, window, x, (band - window.height) // 2, scheme, scale)
    ground.convert("RGB").save(output / "readme-skins.png", optimize=True)


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
