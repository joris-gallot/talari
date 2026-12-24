# dmgbuild settings for Talari's disk image, run from the repository's root by scripts/release.sh
# with -D app=<path to Talari.app>. Icon locations are icon centers, in points from the window's top left corner.
import os.path

app = defines["app"]  # noqa: F821, set by dmgbuild
name = os.path.basename(app)

files = [app]
symlinks = {"Applications": "/Applications"}

format = "UDZO"
filesystem = "HFS+"
window_rect = ((200, 140), (540, 320))
icon_size = 112
text_size = 13
icon_locations = {name: (140, 140), "Applications": (400, 140)}
