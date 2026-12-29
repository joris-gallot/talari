#!/usr/bin/env bash
# Draws the README's pictures in .github/assets: the hero (readme-hero-light.png and -dark.png) and the skins (readme-skins.png).
#
# The hero, for each appearance, plays a scene on a fresh dev/mock-gateway.py (one conversation planning a fix, and in the
# sidebar the Inbox folded, one working, one done and one waiting on an answer) under Ciel, with replies in bubbles: by
# day in light, at night in dark. The skins are three windows on a stored conversation, or a new one: Talari's own look
# with Frosted Glass in light, Rivage by day in light, and Plume in dark. scripts/hero/compose.py lays the captures on
# a background it draws in Ciel's colors, blurring it under Frosted Glass as macOS would.
#
# The hour a skin shows comes from the app's time zone: each capture runs in a zone where it is that hour now.
#
# Needs uv, and the mock's port (19777) free. The captures open real windows on this Mac for about 20 s each.
# The open conversation shows a check (done since last seen): the app under test never comes to the front.
set -euo pipefail
cd "$(dirname "$0")/.."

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

# Ciel by day in light, at night in dark.
for scheme in light dark; do
  # The mock keeps what each run did: every appearance starts from a fresh one.
  start_mock "$scheme"
  scene "$scheme" >"$WORK/hero-$scheme.test.tsx"
  hour=14
  [[ "$scheme" == dark ]] && hour=23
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

uv run scripts/hero/compose.py "$WORK" .github/assets
rm -rf "$WORK"
echo "wrote .github/assets/readme-hero-light.png, readme-hero-dark.png and readme-skins.png"
