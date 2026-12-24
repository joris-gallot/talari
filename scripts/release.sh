#!/usr/bin/env bash
# Builds a release of the version in nsh.json: packages the app under its release id, universal and signed with
# Developer ID, notarizes and staples it and its DMG. Everything lands in .nsh/release/<version>. With --publish, also
# creates the GitHub release v<version>; --notes <file> gives its notes, which GitHub follows with the changelog link.
#
# Needs a Rust toolchain with both macOS targets, the Developer ID certificate and the notarytool profile
# $NOTARY_PROFILE (default talari-notary) in the keychain, and uv for dmgbuild.
set -euo pipefail
cd "$(dirname "$0")/.."

readonly APP_ID=dev.jorisgallot.talari
readonly NOTARY_PROFILE="${NOTARY_PROFILE:-talari-notary}"
readonly REPO=joris-gallot/talari

publish=false
notes=""
usage() { echo "usage: scripts/release.sh [--publish] [--notes <file>]" >&2; exit 2; }
while (($#)); do
  case "$1" in
    --publish) publish=true ;;
    --notes) [[ -n "${2:-}" ]] || usage; notes="$2"; shift ;;
    *) usage ;;
  esac
  shift
done
[[ -z "$notes" || -f "$notes" ]] || { echo "error: no notes file at $notes" >&2; exit 1; }

version=$(plutil -extract version raw nsh.json)
name=$(plutil -extract name raw nsh.json)
tag="v$version"
out=".nsh/release/$version"
app="$out/$name.app"
dmg="$out/$name-$version.dmg"

if $publish; then
  [[ -z "$(git status --porcelain)" ]] || { echo "error: commit your changes first" >&2; exit 1; }
  ! gh release view "$tag" --repo "$REPO" >/dev/null 2>&1 || { echo "error: $tag is already released" >&2; exit 1; }
  git fetch --quiet origin
  git merge-base --is-ancestor HEAD origin/main || { echo "error: push $(git rev-parse --short HEAD) first" >&2; exit 1; }
fi

echo "==> $name $version"
rm -rf "$out"
mkdir -p "$out"

echo "==> Check"
nsh check
nsh test

echo "==> Package"
# nsh.json keeps the development id, so `nsh run` never shares its data with the installed app.
nsh package --target macos --id "$APP_ID" --arch universal --sign "Developer ID Application" -o "$out/package"
mv "$out/package/$name.app" "$app"
lipo -archs "$app/Contents/MacOS/"*
codesign --verify --deep --strict "$app"

notarize() {
  xcrun notarytool submit "$1" --keychain-profile "$NOTARY_PROFILE" --wait | tee "$out/notary.log"
  grep -q "status: Accepted" "$out/notary.log"
}

# The app itself first, so a copy dragged out of the DMG also opens offline.
echo "==> Notarize the app"
ditto -c -k --keepParent "$app" "$out/$name.zip"
notarize "$out/$name.zip"
xcrun stapler staple "$app"

echo "==> DMG"
uvx --from dmgbuild==2.0.0 dmgbuild -s scripts/dmg/settings.py -D app="$app" "$name" "$dmg"
codesign --sign "Developer ID Application" --timestamp "$dmg"
notarize "$dmg"
xcrun stapler staple "$dmg"
spctl --assess --type open --context context:primary-signature --verbose "$dmg"
spctl --assess --type execute --verbose "$app"

publish_command=(gh release create "$tag" "$dmg" --repo "$REPO" --target "$(git rev-parse HEAD)" --title "$name $version"
  --generate-notes)
[[ -z "$notes" ]] || publish_command+=(--notes-file "$notes")
if $publish; then
  "${publish_command[@]}"
else
  echo "==> Built $dmg"
  echo "Publish it with: ${publish_command[*]}"
fi
