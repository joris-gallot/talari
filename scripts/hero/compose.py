# /// script
# requires-python = ">=3.10"
# dependencies = ["pillow==11.3.0"]
# ///
"""Lays the window captures of scripts/hero.sh on the background, with a soft shadow, as the README's hero.

Run by scripts/hero.sh: uv run scripts/hero/compose.py <captures dir> <output dir>
The background is a gradient by Logan Voss on Unsplash (unsplash.com/photos/ADlIZa4mdHQ), cropped to the hero's size.
"""

import sys
from pathlib import Path

from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
# A darker shadow in dark mode, where a light one would not show against the window.
SHADOW = {"light": 80, "dark": 150}


def main(captures: Path, output: Path) -> None:
    background = Image.open(HERE / "background.jpg").convert("RGBA")
    width, height = background.size
    for scheme, alpha in SHADOW.items():
        window = Image.open(captures / f"hero-{scheme}.png").convert("RGBA")
        x, y = (width - window.width) // 2, (height - window.height) // 2
        # The window's own shape, without the faint shadow macOS leaves around its rounded corners.
        shape = window.getchannel("A").point(lambda a: 255 if a > 200 else 0)
        shadow = Image.new("RGBA", (width, height), (0, 0, 0, 0))
        shadow.paste(Image.new("RGBA", window.size, (0, 0, 0, alpha)), (x, y + 24), shape)
        hero = Image.alpha_composite(background, shadow.filter(ImageFilter.GaussianBlur(50)))
        hero.alpha_composite(window, (x, y))
        hero.convert("RGB").save(output / f"readme-hero-{scheme}.png", optimize=True)


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
