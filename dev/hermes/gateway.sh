#!/bin/sh
# A real Hermes gateway in Docker for Talari's tests: a throwaway home in .nsh/hermes, a scripted model
# (fake-model.py), the Webapp on http://127.0.0.1:19130, and an SSH server in front of it, as a user's server (sshd.sh).
# Needs Docker with host networking (OrbStack on a Mac, Linux's own in CI). Its ports (19130, 19131 for the model,
# 19133 for the slow link, 19134 for one that drops, 19135 for SSH) stay clear of the mock's (19777) and of 19120,
# which a tunnel to a real gateway may hold.
#
#   dev/hermes/gateway.sh up       start it (a fresh home the first time), and wait until it answers
#   dev/hermes/gateway.sh token    print the session token Talari connects with
#   dev/hermes/gateway.sh test     run dev/hermes's tests against it (more `nsh test` arguments after, `--target macos`...)
#   dev/hermes/gateway.sh logs     follow the gateway's output
#   dev/hermes/gateway.sh down     stop it, its home kept
#   dev/hermes/gateway.sh reset    stop it and drop its home: conversations, profiles, everything
#
# HERMES_IMAGE picks another image (nousresearch/hermes-agent:canary...); compose.yml's tag by default, the Hermes
# version tested, which .github/workflows/hermes-update.yml moves.
set -eu
cd "$(dirname "$0")"
data="$(cd ../.. && pwd)/.nsh/hermes"
# The key the scenarios sign in to the SSH server with, kept apart from the user's own (and from `reset`).
keys="$data-ssh"
export HERMES_DATA="$data" HERMES_SSH="$keys" HERMES_UID="$(id -u)" HERMES_GID="$(id -g)"
origin=http://127.0.0.1:19130
ssh=ssh://talari@127.0.0.1:19135
slow=http://127.0.0.1:19133
# A link the scenarios cut, relayed on 19134 (throttle.py's words): as a message holding cut-the-link starts its turn,
# as one holding lose-the-answer is taken, as one holding drop-the-message goes a second time, and as a queued message's
# control is taken after one holding lose-the-control.
cuttable=http://127.0.0.1:19134
cuts='{ "streaming": "cut-the-link", "unanswered": "lose-the-answer", "dropped": "drop-the-message", "control": "lose-the-control" }'

home() {
  mkdir -p "$data"
  [ -f "$data/config.yaml" ] && return
  cat >"$data/config.yaml" <<YAML
model:
  provider: custom
  base_url: http://127.0.0.1:19131/v1
  default: fake-model
  context_length: 128000
  # The scripted model reads the images it is sent: no description by an auxiliary model in their place.
  supports_vision: true
  # Every switch of a conversation's model asks to confirm, as one with a large context does: the scenarios see it.
  switch_context_confirm_tokens: 1
agent:
  api_max_retries: 1
# A background review after every turn: the scripted model saves a memory when asked to remember.
memory:
  nudge_interval: 1
telemetry:
  shared_metrics:
    enabled: false
    send: false
    offer_version: 2
webapp:
  enabled: true
  host: 127.0.0.1
  port: 19130
YAML
  printf 'OPENAI_API_KEY=sk-fake\n' >"$data/.env"
}

key() {
  mkdir -p "$keys"
  [ -f "$keys/id_ed25519" ] || ssh-keygen -q -t ed25519 -N "" -C talari-tests -f "$keys/id_ed25519"
}

case "${1:-up}" in
  up)
    home
    key
    docker compose up -d --build
    printf 'Waiting for %s' "$origin"
    for _ in $(seq 1 90); do
      if [ -s "$data/webapp/session-token" ] && curl -sf -o /dev/null "$origin/api/status" -H "X-Hermes-Session-Token: $(cat "$data/webapp/session-token")"; then
        printf '\nReady: %s\n' "$origin"
        exit 0
      fi
      printf .
      sleep 2
    done
    printf '\nNot answering after 3 min: dev/hermes/gateway.sh logs\n' >&2
    exit 1
    ;;
  token) cat "$data/webapp/session-token" ;;
  test)
    shift
    # The scenarios with this gateway's address and token, in a test file git and the usual `nsh test` leave out; a
    # slow link to it (throttle.py, 300 KB/s up), a link they cut, heavy photos and a 10 MB file, and a git repository.
    tests="$data-tests"
    mkdir -p "$tests"
    [ -f "$tests/photos/photo3.png" ] || python3 photos.py "$tests/photos" 3 700
    [ -f "$tests/photos/many/photo20.png" ] || python3 photos.py "$tests/photos/many" 20 400
    [ -f "$tests/photos/report.bin" ] || head -c 10000000 /dev/urandom >"$tests/photos/report.bin"
    # A repository for the panel's Changes, made again at each run: a commit, then a file changed, one removed, one added.
    project="$data/project"
    rm -rf "$project" && mkdir -p "$project/src"
    git -C "$project" init -q -b main
    printf 'line one\nline two\nline three\n' >"$project/src/app.py"
    printf 'gone\n' >"$project/old.txt"
    git -C "$project" add . && git -C "$project" -c user.name=Talari -c user.email=talari@localhost commit -q -m base
    printf 'line one\nline 2\nline three\nline four\n' >"$project/src/app.py"
    rm "$project/old.txt"
    printf 'new\nfile\n' >"$project/notes.md"
    printf 'import { scenarios } from "../../dev/hermes/scenarios";\n\nscenarios({ origin: "%s", slowOrigin: "%s", cuttableOrigin: "%s", cuts: %s, token: "%s", photos: "%s", ssh: "%s" });\n' \
      "$origin" "$slow" "$cuttable" "$cuts" "$(cat "$data/webapp/session-token")" "$tests/photos" "$ssh" >"$tests/gateway.test.tsx"
    python3 throttle.py 19133 19130 300000 &
    throttle=$!
    python3 throttle.py 19134 19130 0 cut-the-link lose-the-answer drop-the-message lose-the-control &
    cutter=$!
    # Talari's ssh signs in with the test key through an agent of its own; the SSH server's host key, made with its image,
    # is trusted again as a first connection would (ssh writes it in ~/.ssh/known_hosts, under [127.0.0.1]:19135).
    key
    eval "$(ssh-agent -s)" >/dev/null
    ssh-add -q "$keys/id_ed25519"
    ssh-keygen -q -R "[127.0.0.1]:19135" >/dev/null 2>&1 || true
    trap 'kill $throttle $cutter 2>/dev/null; kill $SSH_AGENT_PID 2>/dev/null' EXIT
    cd ../..
    nsh test .nsh/hermes-tests "$@"
    ;;
  logs) docker compose logs -f gateway ;;
  down) docker compose down ;;
  reset) docker compose down && rm -rf "$data" ;;
  *) sed -n '2,12p' "$0" >&2; exit 2 ;;
esac
