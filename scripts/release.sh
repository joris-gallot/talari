#!/usr/bin/env bash
# Builds a release of the version in nsh.json: packages the app under its release id, universal and signed with
# Developer ID, notarizes and staples it and its DMG, then writes the signed update feed installed apps read (the
# stapled app's archives, latest.json and its signature, and patches from the previous release). Everything lands in
# .nsh/release/<version>. With --publish, also creates the GitHub release v<version>; --notes <file> gives its notes,
# shown in the update window and followed on GitHub by the changelog link.
#
# Needs a Rust toolchain with both macOS targets, the Developer ID certificate and the notarytool profile
# $NOTARY_PROFILE (default talari-notary) in the keychain, the update key $UPDATE_KEY (default
# ~/.nsh/keys/talari-update.secret, whose public half is nsh.json's updater.publicKey), and uv for dmgbuild.
set -euo pipefail
cd "$(dirname "$0")/.."

readonly APP_ID=dev.jorisgallot.talari
readonly NOTARY_PROFILE="${NOTARY_PROFILE:-talari-notary}"
readonly REPO=joris-gallot/talari
readonly UPDATE_KEY="${UPDATE_KEY:-$HOME/.nsh/keys/talari-update.secret}"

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
[[ -f "$UPDATE_KEY" ]] || { echo "error: no update key at $UPDATE_KEY" >&2; exit 1; }

version=$(plutil -extract version raw nsh.json)
name=$(plutil -extract name raw nsh.json)
tag="v$version"
out=".nsh/release/$version"
app="$out/$name.app"
# No version in its name: talari.dev links to releases/latest/download/Talari.dmg.
dmg="$out/$name.dmg"
feed="$out/feed"

if $publish; then
  [[ -n "$notes" ]] || { echo "error: a release needs its notes (--notes <file>)" >&2; exit 1; }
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

echo "==> Update feed"
# nsh package archived the app before notarization: archive the stapled one again, under the same names (one per
# processor, the same universal app in each).
mkdir -p "$feed"
for archive in "$out/package/$name-$version-macos-"*.tar.gz; do
  COPYFILE_DISABLE=1 tar -czf "$feed/$(basename "$archive")" -C "$out" "$name.app"
done
# Its signature, not its id (nsh.json's development one), binds the manifest to the app.
manifest_args=("$feed/"*.tar.gz --key "$UPDATE_KEY" --base-url "https://github.com/$REPO/releases/download/$tag" -o "$feed")
[[ -z "$notes" ]] || manifest_args+=(--notes "$notes")
# Apps on the previous release download a patch from it instead of the whole archive.
previous=$(gh release list --repo "$REPO" --exclude-drafts --exclude-pre-releases --limit 1 --json tagName -q '.[0].tagName')
if [[ -n "$previous" && "$previous" != "$tag" ]] &&
  gh release download "$previous" --repo "$REPO" -p "$name-*-macos-*.tar.gz" -D "$out/previous" 2>/dev/null; then
  for archive in "$out/previous/"*.tar.gz; do manifest_args+=(--previous "$archive"); done
fi
nsh update-manifest "${manifest_args[@]}"

# The release page: our notes, then the link to the commits since the previous release; nothing GitHub generates.
page="$out/release-page.md"
{
  [[ -z "$notes" ]] || cat "$notes"
  if [[ -n "$previous" && "$previous" != "$tag" ]]; then
    printf '\n**Full Changelog**: https://github.com/%s/compare/%s...%s\n' "$REPO" "$previous" "$tag"
  fi
} > "$page"
publish_command=(gh release create "$tag" "$dmg" "$feed/"* --repo "$REPO" --target "$(git rev-parse HEAD)"
  --title "$name $version" --notes-file "$page")
if $publish; then
  "${publish_command[@]}"
else
  echo "==> Built $dmg"
  echo "Publish it with: ${publish_command[*]}"
fi
