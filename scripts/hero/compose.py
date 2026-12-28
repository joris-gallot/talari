# /// script
# requires-python = ">=3.10"
# dependencies = ["pillow==11.3.0"]
# ///
"""Lays the window captures of scripts/hero.sh on the background, with a soft shadow, as the README's hero.

The window shows Frosted Glass, captured without the system's material: its ground is see-through, and the background
is blurred and tinted under it, as macOS draws the desktop behind the window.

Run by scripts/hero.sh: uv run scripts/hero/compose.py <captures dir> <output dir>
The background is a gradient by Logan Voss on Unsplash (unsplash.com/photos/ADlIZa4mdHQ), cropped to the hero's size.
"""

import sys
from pathlib import Path

from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
# A darker shadow in dark mode, where a light one would not show against the window.
SHADOW = {"light": 80, "dark": 150}
# The material's own tint over the blurred desktop, as macOS's under-window material lightens or darkens it.
TINT = {"light": (246, 246, 246, 90), "dark": (28, 28, 30, 110)}
BLUR = 40


def main(captures: Path, output: Path) -> None:
    background = Image.open(HERE / "background.jpg").convert("RGBA")
    width, height = background.size
    for scheme, alpha in SHADOW.items():
        window = Image.open(captures / f"hero-{scheme}.png").convert("RGBA")
        x, y = (width - window.width) // 2, (height - window.height) // 2
        # The window's own shape, without the faint shadow macOS leaves around its rounded corners: its see-through
        # ground stays above that threshold.
        shape = window.getchannel("A").point(lambda a: 255 if a > 60 else 0)
        shadow = Image.new("RGBA", (width, height), (0, 0, 0, 0))
        shadow.paste(Image.new("RGBA", window.size, (0, 0, 0, alpha)), (x, y + 24), shape)
        hero = Image.alpha_composite(background, shadow.filter(ImageFilter.GaussianBlur(50)))
        # The desktop under the window, blurred past its edges so they do not darken, then the material's tint.
        margin = BLUR * 3
        around = background.crop((x - margin, y - margin, x + window.width + margin, y + window.height + margin))
        glass = around.filter(ImageFilter.GaussianBlur(BLUR)).crop((margin, margin, margin + window.width, margin + window.height))
        glass = Image.alpha_composite(glass, Image.new("RGBA", window.size, TINT[scheme]))
        hero.paste(glass, (x, y), shape)
        hero.alpha_composite(window, (x, y))
        hero.convert("RGB").save(output / f"readme-hero-{scheme}.png", optimize=True)


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
