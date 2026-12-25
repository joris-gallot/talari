# dmgbuild settings for Talari's disk image, run from the repository's root by scripts/release.sh
# with -D app=<path to Talari.app>. Icon locations are icon centers, in points from the window's top left corner:
# they match the arc brand/dmg.swift draws in background.png (640x380, and its @2x), which brand/make.py writes.
import os.path

app = defines["app"]  # noqa: F821, set by dmgbuild
name = os.path.basename(app)

files = [app]
symlinks = {"Applications": "/Applications"}
background = "scripts/dmg/background.png"

format = "UDZO"
filesystem = "HFS+"
window_rect = ((200, 140), (640, 380))
icon_size = 128
text_size = 13
icon_locations = {name: (160, 160), "Applications": (480, 160)}
