"""Draws Talari's logo: three lines of a message, cut like feathers into a wing (the talaria, Hermes' winged sandals).

Run from the repo root: python3 brand/make.py
Writes the SVG masters in brand/, the Icon Composer layer in brand/Talari.icon/Assets and the DMG window's background
in scripts/dmg (drawn by brand/dmg.swift, in the system font Finder uses).
The mark is three bars on a 256 grid, round at the start like a line of text and cut at 30 degrees at the end, their
tips on one 30-degree edge; the wordmark is Geist SemiBold, outlined once into brand/wordmark.path.
"""

import json
import math
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BRAND = ROOT / "brand"
ICON = BRAND / "Talari.icon/Assets"

# Graphite, as the app's primary (theme.json): ink on paper, and paper on night in dark mode.
INK = "#241E1A"
PAPER = "#EAE7E3"
PAPER_TOP = "#FFFDFA"
PAPER_BOTTOM = "#EEE7DD"
NIGHT_TOP = "#2C2621"
NIGHT_BOTTOM = "#15120F"

SLANT = math.tan(math.radians(30))


def feather(left, top, tip, height):
    """A bar with a round start and an end cut at 30 degrees, its tip at the top right."""
    r = height / 2
    cut = height * SLANT
    return (
        f"M{left + r:g} {top:g}H{tip:.2f}L{tip - cut:.2f} {top + height:g}H{left + r:g}"
        f"A{r:g} {r:g} 0 0 1 {left + r:g} {top:g}Z"
    )


def wing(height, gap, top, left, length, stagger):
    """Three feathers, each shorter: starts step right by `stagger`, tips step back along the 30-degree edge."""
    pitch = height + gap
    return "".join(
        feather(left + i * stagger, top + i * pitch, left + length - i * pitch * SLANT, height) for i in range(3)
    )


# The mark on its 256 grid, set 2 units above centre (optical centre).
WING = wing(36, 22, 50, 36, 186, 20)
# Up to 32 px: thicker feathers and wider gaps, so the gaps stay open.
SMALL_WING = wing(46, 26, 32, 26, 206, 22)


def svg(view, body, title):
    w, h = view
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:g} {h:g}" width="{w:g}" height="{h:g}" '
        f'role="img" aria-labelledby="title"><title id="title">{title}</title>{body}</svg>\n'
    )


def symbol(fill, small=False):
    return f'<path fill="{fill}" d="{SMALL_WING if small else WING}"/>'


def tile(top, bottom, inner, scale=0.74, name="tile"):
    """The mark on a rounded square, as the app icon reads outside macOS (web, README, Linux, Windows)."""
    t = f"translate(128 128) scale({scale}) translate(-128 -128)"
    gradient = (
        f'<defs><linearGradient id="{name}" x1="0" y1="0" x2="0" y2="1">'
        f'<stop offset="0" stop-color="{top}"/><stop offset="1" stop-color="{bottom}"/></linearGradient></defs>'
    )
    return f'{gradient}<rect x="8" y="8" width="240" height="240" rx="56" fill="url(#{name})"/><g transform="{t}">{inner}</g>'


def light_tile(small=False):
    edge = f'<rect x="8.5" y="8.5" width="239" height="239" rx="55.5" fill="none" stroke="{INK}" stroke-opacity="0.08"/>'
    return tile(PAPER_TOP, PAPER_BOTTOM, symbol(INK, small), 0.86 if small else 0.74) + edge


def dark_tile(small=False):
    return tile(NIGHT_TOP, NIGHT_BOTTOM, symbol(PAPER, small), 0.86 if small else 0.74, "night")


# Wordmark: "Talari" in Geist SemiBold, outlined into brand/wordmark.path (font units, baseline 0).
WORD = (BRAND / "wordmark.path").read_text().splitlines()[-1]
WORD_LEFT, WORD_RIGHT, WORD_TOP, WORD_BOTTOM = 11.2, 2490.8, -718.6, 12
WORD_XH = 534


def word(fill, scale, x, baseline):
    """The wordmark scaled from font units, its left edge at x and its baseline at `baseline`."""
    t = f"translate({x - WORD_LEFT * scale:.2f} {baseline:g}) scale({scale:g})"
    return f'<path fill="{fill}" transform="{t}" d="{WORD}"/>'


WORDMARK_SCALE = 0.2
WORDMARK_PAD = 8
WORDMARK_SIZE = (
    (WORD_RIGHT - WORD_LEFT) * WORDMARK_SCALE + 2 * WORDMARK_PAD,
    (WORD_BOTTOM - WORD_TOP) * WORDMARK_SCALE + 2 * WORDMARK_PAD,
)


def wordmark(fill):
    return word(fill, WORDMARK_SCALE, WORDMARK_PAD, WORDMARK_PAD - WORD_TOP * WORDMARK_SCALE)


# In the lockup, the x-height is a third of the tile, and the word's middle sits on the tile's.
LOCKUP_SCALE = 84 / WORD_XH
LOCKUP_X = 284
LOCKUP_WIDTH = LOCKUP_X + (WORD_RIGHT - WORD_LEFT) * LOCKUP_SCALE + 8
LOCKUP_BASELINE = 128 + 42


def lockup(ink, tile_body):
    return tile_body + word(ink, LOCKUP_SCALE, LOCKUP_X, LOCKUP_BASELINE)


def icon_layer(body):
    """An Icon Composer layer: the 256 mark scaled onto the 1024 canvas, about 62% of its width."""
    s = 3.45
    t = f"translate(512 512) scale({s}) translate(-128 -128)"
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">'
        f'<g transform="{t}">{body}</g></svg>\n'
    )


def srgb(hex_color, alpha=1):
    r, g, b = (int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5))
    return f"srgb:{r:.5f},{g:.5f},{b:.5f},{alpha:.5f}"


def icon_json():
    """Icon Composer's description: an ink wing of glass on a paper tile, a paper wing on a night tile in dark mode."""
    down = {"start": {"x": 0.5, "y": 0}, "stop": {"x": 0.5, "y": 1}}
    return {
        "fill-specializations": [
            {"value": {"linear-gradient": [srgb(PAPER_TOP), srgb(PAPER_BOTTOM)], "orientation": down}},
            {"appearance": "dark", "value": {"linear-gradient": [srgb(NIGHT_TOP), srgb(NIGHT_BOTTOM)], "orientation": down}},
        ],
        "groups": [
            {
                "layers": [
                    {
                        "fill-specializations": [
                            {"value": {"solid": srgb(INK)}},
                            {"appearance": "dark", "value": {"solid": srgb(PAPER)}},
                        ],
                        "glass": True,
                        "image-name": "wing.svg",
                        "name": "wing",
                    }
                ],
                "shadow": {"kind": "neutral", "opacity": 0.5},
                "translucency": {"enabled": True, "value": 0.1},
            }
        ],
        "supported-platforms": {"squares": ["macOS"]},
    }


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)
    print(path.relative_to(ROOT))


def main():
    write(BRAND / "talari-symbol.svg", svg((256, 256), symbol(INK), "Talari"))
    write(BRAND / "talari-symbol-black.svg", svg((256, 256), symbol("#000"), "Talari"))
    write(BRAND / "talari-symbol-white.svg", svg((256, 256), symbol("#fff"), "Talari"))
    write(BRAND / "talari-icon.svg", svg((256, 256), light_tile(), "Talari"))
    write(BRAND / "talari-icon-dark.svg", svg((256, 256), dark_tile(), "Talari"))
    write(BRAND / "talari-icon-small.svg", svg((256, 256), light_tile(small=True), "Talari"))
    write(BRAND / "talari-wordmark.svg", svg(WORDMARK_SIZE, wordmark(INK), "Talari"))
    write(BRAND / "talari-wordmark-white.svg", svg(WORDMARK_SIZE, wordmark("#fff"), "Talari"))
    write(BRAND / "talari-logo.svg", svg((LOCKUP_WIDTH, 256), lockup(INK, light_tile()), "Talari"))
    write(BRAND / "talari-logo-white.svg", svg((LOCKUP_WIDTH, 256), lockup("#fff", dark_tile()), "Talari"))
    write(ICON / "wing.svg", icon_layer(symbol("#000")))
    write(ICON.parent / "icon.json", json.dumps(icon_json(), indent=2) + "\n")
    # The icon as macOS draws it, glass included, for the README and press.
    developer = subprocess.run(["xcode-select", "-p"], capture_output=True, text=True).stdout.strip()
    ictool = Path(developer).parent / "Applications/Icon Composer.app/Contents/Executables/ictool"
    for rendition, name in (("Default", "talari-icon-macos.png"), ("Dark", "talari-icon-macos-dark.png")):
        png = BRAND / name
        subprocess.run(
            [ictool, ICON.parent, "--export-image", "--output-file", png, "--platform", "macOS", "--rendition",
             rendition, "--width", "1024", "--height", "1024", "--scale", "1"],
            check=True, capture_output=True,
        )
        print(png.relative_to(ROOT))
    subprocess.run(["swift", BRAND / "dmg.swift", ROOT / "scripts/dmg", INK, PAPER_TOP, PAPER_BOTTOM], check=True)


if __name__ == "__main__":
    main()
