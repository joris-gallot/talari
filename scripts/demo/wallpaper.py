# /// script
# requires-python = ">=3.10"
# dependencies = ["numpy==2.3.2", "pillow==11.3.0"]
# ///
"""A shipped skin's picture drawn as Talari draws a skin's background, through dots over its palette's background
(skins/wgsl.ts's `treatment`): the desktop of scripts/demo-video.sh, at a Retina screen's size, and the ground of the
README's hero (scripts/hero.sh), which fades into the paper as the skin does.

Run as: uv run scripts/demo/wallpaper.py <skin> <output png> [<moment> <appearance> <width> <height> <cell> [<fade from> <fade to>]]
(by default the day picture on the light background, 3024x1964, 8 px cells, no fade)
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent.parent
SIZE = (3024, 1964)
# Each skin's background by moment and appearance (skins/<skin>/index.ts), the paper its dots sit on.
PAPER = {
    ("ciel", "day", "light"): "#fce2d5",
    ("ciel", "evening", "dark"): "#33202a",
    ("rivage", "day", "light"): "#eaf3fb",
    ("plume", "day", "light"): "#f6f1ea",
}
# Talari's 3.5 point dots, at twice the points on a Retina screen.
CELL = 8


def rgb(color: str) -> np.ndarray:
    return np.array([int(color[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255


def main(skin: str, output: Path, moment="day", appearance="light", width=SIZE[0], height=SIZE[1], cell=CELL, fade=(0.0, 0.0)) -> None:
    picture = Image.open(ROOT / "skins" / skin / f"{moment}.webp").convert("RGB")
    scale = max(width / picture.width, height / picture.height)
    shown = picture.resize((round(picture.width * scale), round(picture.height * scale)), Image.LANCZOS)
    left, top = (shown.width - width) // 2, (shown.height - height) // 2
    here = np.asarray(shown.crop((left, top, left + width, top + height)), np.float32) / 255
    paper = rgb(PAPER[(skin, moment, appearance)])

    # The picture at each dot's center, a dot as large as its color stands out from the paper.
    y, x = np.mgrid[0:height, 0:width]
    cy, cx = np.minimum((y // cell) * cell + cell // 2, height - 1), np.minimum((x // cell) * cell + cell // 2, width - 1)
    # Down the picture, from `fade`'s start to its end, the dots shrink into the paper.
    start, end = fade
    faded = np.clip((y / height - start) / (end - start), 0, 1) if end > start else np.zeros((height, width))
    faded = (faded * faded * (3 - 2 * faded))[..., None]
    tame = 0.55 if paper @ np.array([0.299, 0.587, 0.114]) < 0.5 else 0.82
    dotted = paper + (here[cy, cx] - paper) * tame
    wash = paper + (here - paper) * tame * 0.42 * (1 - faded) ** 1.6
    strength = np.clip(np.linalg.norm(dotted - paper, axis=2) * 0.9, 0, 1)
    radius = 0.56 * cell * np.sqrt((1 - faded[..., 0]) * (0.15 + 0.85 * strength))
    distance = np.hypot(y - cy, x - cx)
    mask = (1 - np.clip((distance - radius + 0.7) / 1.4, 0, 1))[..., None]
    image = wash * (1 - mask) + dotted * mask
    Image.fromarray((np.clip(image, 0, 1) * 255).round().astype(np.uint8)).save(output)


if __name__ == "__main__":
    skin, output, *rest = sys.argv[1:]
    if rest:
        moment, appearance, width, height, cell, *fade = rest
        main(skin, Path(output), moment, appearance, int(width), int(height), int(cell), tuple(map(float, fade)) or (0.0, 0.0))
    else:
        main(skin, Path(output))
