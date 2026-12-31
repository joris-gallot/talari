# Talari's logo

The mark is a wing of three feathers, cut from three lines of a message: round at the start like a line of text, cut at
30 degrees at the end, their tips on one edge. Talari comes from the talaria, the winged sandals of Hermes, the
messenger.

`uv run --with resvg-py python brand/make.py` draws every file here, the website's icons (`website/public`: the
favicons, the iOS and Android icons and the manifest naming them) and the app icon (`Talari.icon`, Icon Composer's
format, which `nsh.json` names for macOS) from the same geometry: change the drawing there, never in the SVGs. It also exports
`talari-icon-macos.png` and `talari-icon-macos-dark.png`, the icon as macOS draws it, glass included, with Xcode's
`ictool`, and the DMG window's background (`scripts/dmg/background.png` and its @2x), which `dmg.swift` draws in the
system font.

The wordmark is "Talari" in [Geist](https://github.com/vercel/geist-font) SemiBold (SIL Open Font License), kerned and
outlined once into `wordmark.path`, so no file needs the font.

## Files

| File | Use |
|---|---|
| `talari-logo.svg` | Icon and wordmark side by side: the default, on light backgrounds |
| `talari-logo-white.svg` | The same on dark backgrounds, with the dark icon |
| `talari-icon.svg` | The icon outside macOS: Windows, Linux, web, avatars, documents |
| `talari-icon-dark.svg` | The icon as macOS shows it in dark mode |
| `talari-icon-small.svg` | Thicker feathers with wider gaps, for 32 px and below (favicons) |
| `talari-symbol.svg` | The wing without the tile, in ink |
| `talari-symbol-black.svg`, `-white.svg` | Pure black and white, for print, stamps and photos |
| `talari-wordmark.svg`, `-white.svg` | The name alone, when the icon already shows nearby |
| `talari-icon-macos.png`, `-dark.png` | The macOS icon at 1024 px, for the README and press |

## Colours

Graphite, no hue, as the app: the wing is ink on paper, and paper on night in dark mode.

| Name | Hex | Use |
|---|---|---|
| Ink | `#241E1A` | The wing and the wordmark on light backgrounds: the app's primary |
| Paper wing | `#EAE7E3` | The wing on dark tiles (the app's dark text) |
| Paper | `#FFFDFA` to `#EEE7DD` | The tile, top to bottom |
| Night | `#2C2621` to `#15120F` | The tile in dark mode |

## Rules

- Clear space around the logo: the height of one feather on every side.
- Smallest sizes: the icon at 16 px (use `talari-icon-small.svg` up to 32 px), the logo at 24 px high.
- The three feathers keep their order and their 30-degree cuts: don't add, remove or round them.
- Don't stretch, rotate, outline or shadow the mark, and don't retype the wordmark: use the files.
