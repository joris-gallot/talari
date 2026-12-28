#!/usr/bin/env bash
# Draws the README's hero (.github/assets/readme-hero-light.png and -dark.png): for each appearance, a fresh
# dev/mock-gateway.py, then the app on macOS playing a scene against it (one conversation planning a fix, and in the
# sidebar the Inbox folded, one working, one done and one waiting on an answer), with Frosted Glass, its main window captured and laid
# on scripts/hero/background.jpg by scripts/hero/compose.py, which blurs the background under it as macOS would.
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
stop_mock() {
  if [[ -n "$mock" ]]; then kill "$mock" 2>/dev/null || true; wait "$mock" 2>/dev/null || true; fi
  mock=""
}
trap stop_mock EXIT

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
    // Frosted Glass, drawn without the system's material: compose.py lays the blurred background under the window.
    storage: {
      "talari.connection": JSON.stringify({ origin: "$ORIGIN", token: "x" }),
      "talari.preferences": JSON.stringify({ glass: true }),
      "talari.capture": "glass",
      // Folded, the Inbox shows its header and unread count and leaves the room to the conversations.
      "talari.inbox-open": "closed",
    },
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
  await app.waitFor("Watch the next run in the journal", { timeout: 30000 });
  // The composer unfocused, without its focus border (the turn's "Worked for" line takes the focus: pressed twice, it
  // opens and closes), and the pointer off the sidebar, so no row shows its hover. All within 4 s: a finished plan
  // then goes.
  await app.press("text:Worked for 8s");
  await app.wait(400);
  await app.press("text:Worked for 8s");
  await app.hover("text:Connected");
  await app.wait(500);
  await app.window("main").screenshot("$PWD/$WORK/hero-$1.png");
}, 90000);
EOF
}

for scheme in light dark; do
  # The mock keeps what each run did: every appearance starts from a fresh one.
  python3 dev/mock-gateway.py >"$WORK/mock-$scheme.log" 2>&1 &
  mock=$!
  for _ in $(seq 50); do listening && break; sleep 0.1; done
  scene "$scheme" >"$WORK/hero-$scheme.test.tsx"
  nsh test "$WORK/hero-$scheme.test.tsx" --target macos
  stop_mock
done

uv run scripts/hero/compose.py "$WORK" .github/assets
rm -rf "$WORK"
echo "wrote .github/assets/readme-hero-light.png and readme-hero-dark.png"
