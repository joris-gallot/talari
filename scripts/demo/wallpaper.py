# /// script
# requires-python = ">=3.10"
# dependencies = ["numpy==2.3.2", "pillow==11.3.0"]
# ///
"""A desktop for scripts/demo-video.sh, at a Retina screen's size: a shipped skin's day picture drawn as Talari draws
a skin's background, through dots over its light palette's background (website/src/lib/ground.ts, without its fade).

Run by scripts/demo-video.sh: uv run scripts/demo/wallpaper.py <skin> <output png>
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent.parent
SIZE = (3024, 1964)
# Each skin's light background (skins/<skin>/index.ts), the paper its dots sit on.
PAPER = {"ciel": "#fce2d5", "rivage": "#eaf3fb", "plume": "#f6f1ea"}
# Talari's 3.5 point dots, at twice the points on a Retina screen.
CELL = 8


def rgb(color: str) -> np.ndarray:
    return np.array([int(color[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255


def main(skin: str, output: Path) -> None:
    width, height = SIZE
    picture = Image.open(ROOT / "skins" / skin / "day.webp").convert("RGB")
    scale = max(width / picture.width, height / picture.height)
    shown = picture.resize((round(picture.width * scale), round(picture.height * scale)), Image.LANCZOS)
    left, top = (shown.width - width) // 2, (shown.height - height) // 2
    here = np.asarray(shown.crop((left, top, left + width, top + height)), np.float32) / 255
    paper = rgb(PAPER[skin])

    # The picture at each dot's center, a dot as large as its color stands out from the paper.
    y, x = np.mgrid[0:height, 0:width]
    cy, cx = np.minimum((y // CELL) * CELL + CELL // 2, height - 1), np.minimum((x // CELL) * CELL + CELL // 2, width - 1)
    tame = 0.82
    dotted = paper + (here[cy, cx] - paper) * tame
    wash = paper + (paper + (here - paper) * tame - paper) * 0.42
    strength = np.clip(np.linalg.norm(dotted - paper, axis=2) * 0.9, 0, 1)
    radius = 0.56 * CELL * np.sqrt(0.15 + 0.85 * strength)
    distance = np.hypot(y - cy, x - cx)
    mask = (1 - np.clip((distance - radius + 0.7) / 1.4, 0, 1))[..., None]
    image = wash * (1 - mask) + dotted * mask
    Image.fromarray((np.clip(image, 0, 1) * 255).round().astype(np.uint8)).save(output)


if __name__ == "__main__":
    main(sys.argv[1], Path(sys.argv[2]))
