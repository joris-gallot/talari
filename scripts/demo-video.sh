#!/usr/bin/env bash
# Films the app for a demo video, against dev/mock-gateway.py: scripts/demo-video.sh [--skin-first] [output.mp4]
#
# The real app plays a scene on this Mac, by day: under Ciel, the Inbox open on its two unread runs, a new conversation
# asks Atlas what it can do, then for a skin by the sea; Atlas writes Rivage, and Apply puts the window under it.
# --skin-first asks for the skin at once, from the empty conversation's Ask Atlas for a Skin (which installs the Talari
# Skins skill the mock's Atlas lacks, then writes the start of the message), for a shorter film.
# The desktop follows: scripts/demo/backdrop.swift covers every screen with Ciel's day picture in dots
# (scripts/demo/wallpaper.py), under the app and without touching the desktop itself, and fades to Rivage's as the skin
# is applied. scripts/demo/record.py films the window's screen while the scene plays, and scripts/demo/cut.py frames
# the window with the desktop around it, 16:9, typing sped up, then ends on the logo (scripts/demo/endcard.swift), in
# a 1920x1080 MP4 with no sound.
#
# Needs uv, ffmpeg, swiftc, the mock's port (19777) free, and the terminal allowed to record the screen. The window
# opens on the screen in front (a Retina one gives the sharpest film). Turn on Do Not Disturb first, and leave the
# Mac alone for the minute it takes.
set -euo pipefail
cd "$(dirname "$0")/.."

skin_first=false
if [[ "${1:-}" == "--skin-first" ]]; then
  skin_first=true
  shift
fi
readonly OUT=${1:-.nsh/demo-video/talari-demo.mp4}
readonly PORT=19777
readonly WORK=.nsh/demo-video

listening() { nc -z 127.0.0.1 "$PORT" 2>/dev/null; }
if listening; then
  echo "error: something already listens on 127.0.0.1:$PORT; stop it first (a mock left running?)" >&2
  exit 1
fi

rm -rf "$WORK"
mkdir -p "$WORK"

uv run scripts/demo/wallpaper.py ciel "$WORK/desktop-start.png"
uv run scripts/demo/wallpaper.py rivage "$WORK/desktop-end.png"
swiftc -O scripts/demo/backdrop.swift -o "$WORK/backdrop"
swift scripts/demo/endcard.swift brand/talari-logo.svg "$WORK/endcard.png"

mock=""
backdrop=""
stop() {
  [[ -n "$backdrop" ]] && kill "$backdrop" 2>/dev/null || true
  [[ -n "$mock" ]] && kill "$mock" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap stop EXIT

python3 dev/mock-gateway.py --unread-inbox >"$WORK/mock.log" 2>&1 &
mock=$!
for _ in $(seq 50); do listening && break; sleep 0.1; done

"$WORK/backdrop" "$WORK/desktop-start.png" "$WORK/desktop-end.png" >"$WORK/screens.txt" &
backdrop=$!
echo "$backdrop" >"$WORK/backdrop.pid"
for _ in $(seq 50); do [[ -s "$WORK/screens.txt" ]] && break; sleep 0.1; done
sleep 0.5

# A time zone where it is now about the given hour (as scripts/hero.sh's): the skins show their day.
zone_at() {
  local ahead=$(( ($1 - 10#$(date -u +%H) + 24) % 24 ))
  (( ahead > 14 )) && ahead=$(( ahead - 24 ))
  if (( ahead >= 0 )); then echo "Etc/GMT-$ahead"; else echo "Etc/GMT+$(( -ahead ))"; fi
}

if $skin_first; then
  intro='await app.wait(600);
  await app.press("role:button[Ask Atlas for a Skin]");
  await app.waitUntil(() => app.value("label:Message") === "Make me a Talari skin: ", { timeout: 10000 });
  await app.wait(400);'
  ask="a lighthouse by the sea"
else
  intro='await write("What can you do?");
  await app.waitFor("I can also change how Talari looks: describe a place or a mood, and I will make you a skin for it.", { timeout: 30000 });
  await app.hover("text:Connected");
  await app.wait(300);'
  ask="Make me one with a lighthouse by the sea"
fi

# The scene, written under .nsh so that `nsh test` and CI never find it. It prints the window's state once the window
# is laid out (record.py starts filming then), the moments the scene starts and ends, the speeds the video plays it
# at, and when the desktop changes.
cat >"$WORK/scene.test.tsx" <<EOF
import { open, test } from "nsh/test";

test("demo video", async () => {
  const app = await open("../../App.tsx", {
    platform: "macos",
    network: "live",
    colorScheme: "light",
    width: 1040,
    height: 640,
    storage: {
      "talari.connection": JSON.stringify({ origin: "http://127.0.0.1:$PORT", token: "x" }),
      "talari.preferences": JSON.stringify({ theme: "skin:ciel" }),
    },
  });
  await app.waitFor("id:session-s2", { timeout: 20000 });
  await app.press("label:New conversation");
  await app.hover("text:Connected");
  console.log("STATE " + JSON.stringify(app.window("main").state()));
  // ffmpeg's start.
  await app.wait(3000);
  console.log("SCENE " + Date.now());
  await app.wait(1000);

  // A key at a time, as a person types: each key takes the driver a moment, so the video plays this part faster, and
  // the driver's own delay before the message goes too.
  const write = async (text: string) => {
    console.log("SPEED 12 " + Date.now());
    for (const key of text) await app.type("label:Message", key);
    console.log("SPEED 3 " + Date.now());
    await app.wait(400);
    await app.keyboard.press("enter");
    console.log("SPEED 1 " + Date.now());
  };

  $intro
  await write("$ask");
  // Applied as soon as the card is written: the driver's delay before the press and the skin's pictures being kept
  // sped up. The desktop changes as the window goes under the skin.
  await app.waitFor("label:Apply", { timeout: 30000 });
  console.log("SPEED 3 " + Date.now());
  await app.press("label:Apply");
  await app.waitFor("text:Applied", { timeout: 20000 });
  console.log("SPEED 1 " + Date.now());
  console.log("WALLPAPER " + Date.now());
  await app.hover("text:Connected");
  await app.wait(3000);
  console.log("END " + Date.now());
}, 120000);
EOF

TZ=$(zone_at 14) nsh test "$WORK/scene.test.tsx" --target macos 2>&1 | python3 scripts/demo/record.py "$WORK"
stop
trap - EXIT

python3 scripts/demo/cut.py "$WORK" "$OUT"
echo "wrote $OUT"
