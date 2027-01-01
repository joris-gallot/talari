#!/usr/bin/env bash
# Draws the pictures of the app captured against dev/mock-gateway.py:
#
#   scripts/hero.sh readme   the README's, in .github/assets: the hero (readme-hero-light.png and -dark.png) and the
#                            skins (readme-skins.png)
#   scripts/hero.sh site     talari.dev's: the window under each theme (website/src/assets/posters/<theme>-light.webp
#                            and -dark.webp, resized at build), then the link preview (website/public/og.png, by
#                            website/scripts/og.sh, from Ciel's)
#   scripts/hero.sh gallery  talari.dev's Skins page: the window under each skin of skins/gallery, added as a user adds
#                            it (website/src/assets/gallery/<id>-light.webp and -dark.webp)
#   scripts/hero.sh          all three
#
# The hero, for each appearance, plays a scene on a fresh mock (one conversation planning a fix, and in the sidebar the
# Inbox folded, one working, one done and one waiting on an answer) under Ciel, with replies in bubbles: by day in
# light, at dusk in dark. The skins are three windows on a stored conversation, or a new one: Talari's own look with
# Frosted Glass in light, Rivage by day in light, and Plume in dark. scripts/hero/compose.py lays the hero on Ciel's
# sky in dots (scripts/demo/wallpaper.py), and the skins on a background it draws in Ciel's colors, blurring it under
# Frosted Glass as macOS would.
#
# The posters show the stored conversation the demo opens, replies in bubbles, under Talari's own look and each shipped
# skin, by day in light and at dusk in dark; scripts/hero/posters.py clears the shadow macOS bakes into their corners.
# The gallery's are the same window under each .talari-skin of skins/gallery (run skins/gallery/make.py first).
#
# The hour a skin shows comes from the app's time zone: each capture runs in a zone where it is that hour now.
#
# Needs uv, the mock's port (19777) free, and website/node_modules for og.png's font. The captures open real windows
# on this Mac for about 20 s each. In the hero, the open conversation shows a check (done since last seen): the app
# under test never comes to the front.
set -euo pipefail
cd "$(dirname "$0")/.."

readonly WHAT=${1:-all}
case "$WHAT" in
  readme | site | gallery | all) ;;
  *) echo "usage: scripts/hero.sh [readme|site|gallery]" >&2; exit 2 ;;
esac

readonly PORT=19777
readonly ORIGIN="http://127.0.0.1:$PORT"
readonly WORK=.nsh/hero

listening() { nc -z 127.0.0.1 "$PORT" 2>/dev/null; }

if listening; then
  echo "error: something already listens on $ORIGIN; stop it first (a mock left running?)" >&2
  exit 1
fi

mock=""
start_mock() {
  python3 dev/mock-gateway.py >"$WORK/mock-$1.log" 2>&1 &
  mock=$!
  for _ in $(seq 50); do listening && break; sleep 0.1; done
}
stop_mock() {
  if [[ -n "$mock" ]]; then kill "$mock" 2>/dev/null || true; wait "$mock" 2>/dev/null || true; fi
  mock=""
}
trap stop_mock EXIT

# A time zone where it is now about the given hour (Etc/GMT-3 is three hours ahead of UTC).
zone_at() {
  local ahead=$(( ($1 - 10#$(date -u +%H) + 24) % 24 ))
  (( ahead > 14 )) && ahead=$(( ahead - 24 ))
  if (( ahead >= 0 )); then echo "Etc/GMT-$ahead"; else echo "Etc/GMT+$(( -ahead ))"; fi
}

# The storage a capture opens with: the mock's connection, the Inbox folded, the preferences given, and the flag that
# draws the window as a packaged app does without the system's material (compose.py lays the blurred background under
# Frosted Glass) and shows the dictation microphone, which this host hides.
storage() {
  cat <<EOF
    storage: {
      "talari.connection": JSON.stringify({ origin: "$ORIGIN", token: "x" }),
      "talari.preferences": JSON.stringify($1),
      "talari.capture": "glass",
      "talari.inbox-open": "closed",
    },
EOF
}

rm -rf "$WORK"
mkdir -p "$WORK"

# The scene, one test per appearance, written under .nsh so that `nsh test` and CI never find it. The order matters: the side conversations' turns start before the open one's,
# and the long one (18 s) is still running when the plan's suggestion shows.
scene() {
  cat <<EOF
import { open, test } from "nsh/test";

test("hero $1", async () => {
  const app = await open("../../App.tsx", {
    platform: "macos",
    network: "live",
    colorScheme: "$1",
    width: 960,
    height: 680,
$(storage '{ theme: "skin:ciel", replyStyle: "bubble" }')
  });
  await app.waitFor("id:session-s2", { timeout: 20000 });
  // Waits on an answer.
  await app.press("id:session-s5");
  await app.wait(600);
  // Done while the window shows another.
  await app.press("id:session-s3");
  await app.wait(600);
  await app.type("label:Message", "Plan a short summary for the team");
  await app.keyboard.press("enter");
  // Still working.
  await app.press("id:session-s1");
  await app.wait(600);
  await app.type("label:Message", "slow stop: run the release checklist");
  await app.keyboard.press("enter");
  // The open conversation: a plan checked off, and the next message offered.
  await app.press("id:session-s2");
  await app.wait(600);
  await app.type("label:Message", "The timer still fails at night. Plan the fix and run it.");
  await app.keyboard.press("enter");
  // The composer unfocused, without its focus border, while the turn runs: the plan's header takes the focus, pressed
  // twice to fold and open it. Once the turn ends the finished plan goes after 4 s, so only the capture comes then.
  await app.waitFor("text:Tasks", { timeout: 10000 });
  await app.press("text:Tasks");
  await app.wait(300);
  await app.press("text:Tasks");
  await app.waitFor("Watch the next run in the journal", { timeout: 30000 });
  // The pointer off the sidebar and the turn's rows, so nothing shows its hover.
  await app.hover("text:Connected");
  await app.wait(400);
  await app.window("main").screenshot("$PWD/$WORK/hero-$1.png");
}, 90000);
EOF
}

# A window of the skins' picture ($1): its appearance and preferences, on a stored conversation ($4) or a new one.
tile() {
  local press=""
  [[ -n "${4:-}" ]] && press="await app.press(\"id:$4\");"
  cat <<EOF
import { open, test } from "nsh/test";

test("skin $1", async () => {
  const app = await open("../../App.tsx", {
    platform: "macos",
    network: "live",
    colorScheme: "$2",
    width: 960,
    height: 680,
$(storage "$3")
  });
  await app.waitFor("id:session-s2", { timeout: 20000 });
  $press
  await app.hover("text:Connected");
  await app.wait(2500);
  await app.window("main").screenshot("$PWD/$WORK/skin-$1.png");
}, 60000);
EOF
}

readme() {
  # Ciel by day in light, at dusk in dark.
  for scheme in light dark; do
    # The mock keeps what each run did: every appearance starts from a fresh one.
    start_mock "$scheme"
    scene "$scheme" >"$WORK/hero-$scheme.test.tsx"
    hour=14
    [[ "$scheme" == dark ]] && hour=19
    TZ=$(zone_at "$hour") nsh test "$WORK/hero-$scheme.test.tsx" --target macos
    stop_mock
  done

  start_mock skins
  tile talari light '{ glass: true }' session-s2 >"$WORK/skin-talari.test.tsx"
  tile rivage light '{ theme: "skin:rivage", replyStyle: "bubble" }' session-s2 >"$WORK/skin-rivage.test.tsx"
  tile plume dark '{ theme: "skin:plume" }' >"$WORK/skin-plume.test.tsx"
  for name in talari rivage plume; do
    TZ=$(zone_at 14) nsh test "$WORK/skin-$name.test.tsx" --target macos
  done
  stop_mock

  # The hero's ground: Ciel's sky in dots, fading into its background as the window wears it.
  uv run scripts/demo/wallpaper.py ciel "$WORK/ground-light.png" day light 2200 1560 14 0.3 0.88
  uv run scripts/demo/wallpaper.py ciel "$WORK/ground-dark.png" evening dark 2200 1560 14 0.3 0.88
  uv run scripts/hero/compose.py "$WORK" .github/assets
  echo "wrote .github/assets/readme-hero-light.png, readme-hero-dark.png and readme-skins.png"
}

# A poster per theme in an appearance ($1): the stored conversation the demo opens, replies in bubbles.
posters() {
  cat <<EOF
import { open, test } from "nsh/test";

for (const [id, theme] of [["talari", "talari"], ["ciel", "skin:ciel"], ["rivage", "skin:rivage"], ["plume", "skin:plume"]]) {
  test(\`poster \${id} $1\`, async () => {
    const app = await open("../../App.tsx", {
      platform: "macos",
      network: "live",
      colorScheme: "$1",
      width: 960,
      height: 680,
$(storage '{ theme, replyStyle: "bubble" }' | sed 's/^/  /')
    });
    await app.waitFor("id:session-s2", { timeout: 20000 });
    await app.press("id:session-s2");
    await app.hover("text:Connected");
    await app.wait(2500);
    await app.window("main").screenshot(\`$PWD/$WORK/poster-\${id}-$1.png\`);
  }, 60000);
}
EOF
}

site() {
  start_mock site
  for scheme in light dark; do
    posters "$scheme" >"$WORK/posters-$scheme.test.tsx"
    hour=14
    [[ "$scheme" == dark ]] && hour=19
    TZ=$(zone_at "$hour") nsh test "$WORK/posters-$scheme.test.tsx" --target macos
  done
  stop_mock
  uv run scripts/hero/posters.py "$WORK" website/src/assets/posters
  website/scripts/og.sh
  echo "wrote website/src/assets/posters/*.webp and website/public/og.png"
}

# The gallery's skins in an appearance ($1), each added from its file in Settings, Appearance, as a user adds it. The
# files go in the test in base64: it cannot read the repository.
gallery_posters() {
  cat <<EOF
import { open, test } from "nsh/test";

const files: Record<string, string> = {
EOF
  for file in skins/gallery/*.talari-skin; do
    echo "  \"$(basename "$file" .talari-skin)\": \"$(base64 -i "$file" | tr -d '\n')\","
  done
  cat <<EOF
};

for (const [id, data] of Object.entries(files)) {
  test(\`gallery \${id} $1\`, async () => {
    const app = await open("../../App.tsx", {
      platform: "macos",
      network: "live",
      colorScheme: "$1",
      width: 960,
      height: 680,
$(storage '{ replyStyle: "bubble" }' | sed 's/^/  /')
    });
    await app.waitFor("id:session-s2", { timeout: 20000 });
    app.onPick(() => [{ name: \`\${id}.talari-skin\`, data: Uint8Array.from(atob(data), (c) => c.charCodeAt(0)) }]);
    await app.keyboard.press("mod+,");
    await app.press("label:Appearance");
    await app.press("role:button[Add Skin]");
    await app.waitUntil(() => (app.storage()["talari.preferences"] ?? "").includes(\`skin:\${id}\`), { timeout: 10000 });
    await app.press("id:session-s2");
    await app.hover("text:Connected");
    await app.wait(2500);
    await app.window("main").screenshot(\`$PWD/$WORK/gallery/poster-\${id}-$1.png\`);
  }, 60000);
}
EOF
}

gallery() {
  mkdir -p "$WORK/gallery"
  start_mock gallery
  for scheme in light dark; do
    gallery_posters "$scheme" >"$WORK/gallery-$scheme.test.tsx"
    hour=14
    [[ "$scheme" == dark ]] && hour=19
    TZ=$(zone_at "$hour") nsh test "$WORK/gallery-$scheme.test.tsx" --target macos
  done
  stop_mock
  rm -f website/src/assets/gallery/*.webp
  uv run scripts/hero/posters.py "$WORK/gallery" website/src/assets/gallery
  echo "wrote website/src/assets/gallery/*.webp"
}

[[ "$WHAT" == site || "$WHAT" == gallery ]] || readme
[[ "$WHAT" == readme || "$WHAT" == gallery ]] || site
[[ "$WHAT" == readme || "$WHAT" == site ]] || gallery
rm -rf "$WORK"

