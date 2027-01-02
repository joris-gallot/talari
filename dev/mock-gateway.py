"""A fake Hermes gateway for UI work (stdlib only): the session routes (pages of the listed or the archived
conversations, search, fenced rename, archive and delete), the handshake, a resume and one streamed turn. Deleting "Locked deploy" is refused as busy, to see a rollback.

The composer's model list comes from /api/model/options; switching to "claude-opus-5-5" asks for a confirmation first.
Turns report their usage, and model or effort changes come back as session.info; session.context_breakdown splits the
context they report into its parts. "Summarize the open issues" opens as after a gateway restart: its usage leaves
the context out until its next turn, and the breakdown says its figure is an estimate. prompt.history.list answers a few prompts typed in the CLI, and
prompt.history.add puts each message sent first.

A message with "ask" in it gets questions (the clarify tool, one card per question) instead of an approval. "Draft a
Renovate config" reads back with answered questions; "Postgres vacuum settings" opens on a question still waiting.

Images go up on POST /api/chat/image-upload (a multipart file, as Hermes' desktop sends them), or on the socket with
image.attach_bytes (one whose name holds "slow" takes 4 s to go up over HTTP), and are read back from /api/fs/read-data-url; other files go through file.attach (an @file: ref). As a
canonical gateway does for a client that announces itself, a turn carries only the images prompt.submit names in
`attachments`, ten at most. "Summarize the open issues" reads back with an image and a file attached.

A message with "slow" in it runs a long turn (three calls, 3 s each, 6 s with "stop" in it). A message sent meanwhile is steered
(session.steer, "queued"): the turn reads it after its current call; one sent after the last call is answered in the
same turn, after a message.interim that seals the answer, as the gateway runs a late steer (gateway/run_turn.py). Stop (session.interrupt) ends the turn and drops what it had not read.
With no turn running, session.steer answers "rejected".
A message with "think" in it thinks for 3 s before a call that runs 3 s, then answers.
A message with "delegate" in it hands three audits to subagents; host2's works for about 8 s, and takes a Stop
(subagent.interrupt) and messages (subagent.steer) meanwhile; each one's live transcript is read with subagent.tail.
A message with "theme" in it gets a reply with a Talari skin in a talari-skin block (Aurora, a shader); with "broken"
too, the skin carries a file, which a reply's skin cannot; with "picture", it shows a picture image_generate left on the
agent's machine (GENERATED_IMAGE, read back from /api/fs/read-data-url) with snow falling over it; with "storm",
those dunes again, whose night variant's effect does not compile (the card's check refuses it); with "living", a
lantern that follows the pointer, swells while the user types and the reply streams, and rings as it ends; with "sprite",
the dunes with a fox walking across them, a bird floating and grass swaying (SPRITE_PNGS, keyed out of magenta).
A message with "what can you do" in it gets what an agent can do, ending on skins; one with "lighthouse" gets Rivage
(skins/rivage) in a talari-skin block, its pictures on the agent's machine (RIVAGE_PICTURES). Both are
scripts/demo-video.sh's, as is `--unread-inbox`, which lists only the runs unread as the mock starts.
A message with "install" in it asks to install GitHub's MCP server (manage_connections, connection.request) and waits on
the card: a token starting with ghp_ installs it, another fails it, and Skip or Continue lets the turn end.
A message with "remember" in it is answered, then its background review saves it (review.summary); with "notice" too,
Hermes warns first that the memory provider is down (notification.show).
A message with "patience" in it waits on a silent model: Hermes says so on its live status line (thinking.delta) after
a moment, then the reply comes 8 s later.
A message with "expired" in it is answered with a 401 from Codex, whose sign-in Hermes then says expired
(provider.auth.changed, provider.auth.status); "signed in" brings it back, as does Check Again (provider.auth.refresh).
`/goal <text>` sets a goal (session.control.update) and sends it; once its turn ends, its judge waits ten minutes for
the deploy. `/loop 5m <prompt>` and `/heartbeat 30m <prompt>` set a loop and a heartbeat; session.control.read reads
all three, and session.control pauses, resumes, clears and stops them.
A message with "draw" in it writes a call first (tool.generating), runs image_generate through tool_call, pauses as a
model thinking without sending its thoughts, then answers in two pieces 3 s apart.
Each conversation keeps the turns run in it, read back by session.resume, a running one's reply so far as its
inflight; session.mutate rewind drops its last ones.
session.mutate branch copies a conversation through a row into a new one, titled next in its lineage ("Title #2"), and
a turn's message.complete names its stored rows (persisted_turn), as the gateway's do.
A turn's messages make its conversation the most recently active, as the gateway's session store does.

The gateway has three Hermes profiles (profiles.list): its default one (titled "Atlas" in its ui_meta, as the Hermes app
names an agent), "work" (Juniper) and "research" (Scout, by their display names, Scout with a color the Hermes app
picked), each with its own conversations and an avatar (from profiles.get_asset). `/api/profiles/sessions` lists them all, each row naming its
profile (`profile=all`, or one name); `?profile=` on the other routes picks one. One token socket serves them all: each
session request names its profile in `profile` (a new conversation is created there, with its default model), and one
that does not is reported on stderr, since the real gateway would act on its own profile.
`--single-profile` keeps only the default one. profiles.configure renames and colors (ui_meta, compare-and-swap), describes and
moves an agent to another default model (claude-opus-5-5 asks to be confirmed first); profiles.set_asset sets or
clears its picture. profiles.describe reads each one's SOUL.md and profiles.configure writes it; research's changes on
the gateway after its first read, so the first save there finds it changed meanwhile. profiles.describe lists the
toolsets (Hermes' defaults until a profile has its own selection, which an empty enabled_toolsets clears) and the MCP
servers of each profile, which profiles.configure switches; turning work's "flaky" MCP server on is refused. It lists
each profile's installed skills too (research has none), off when in disabled_skills, except hermes-agent.
GET /api/skills/content reads a skill's SKILL.md (work has an older talari-skins), POST /api/skills writes a new one
and PUT /api/skills/content writes one over; research's writes are refused as Hermes' security scan refuses a skill.
The skills hub (/api/skills/hub/*): sources (with the Hermes Index's featured picks and each profile's hub skills;
default has weather from it), official (a small catalog in four categories), search (two seconds, over the catalog and
a few skills of other sources; "slow" in the text makes LobeHub time out, "broken" fails), preview and scan (env-sync is
dangerous, page-watch cautioned), and install and uninstall, background actions that end after three seconds at
/api/actions/{name}/status: env-sync's install is blocked by the scan, and removing a skill not from the hub fails.
updates lists default's weather as having a newer version, and update (one action) brings it up to date.
Hermes itself (/api/hermes/update/*) is a git install four commits behind: its update waits six seconds for two running
tasks (stopped at once with escalate, or cancelled), applies, then its status answers 502 for three seconds as the
gateway restarts, and it ends on 0.14.3.
A toolset's providers (/api/tools/toolsets/{name}/config, hermes_cli/web_routers/tools.py): web (DuckDuckGo, keyless,
and Firecrawl, which needs its key) and image_gen (a subscription that needs a sign-in, FAL that needs its key,
OpenRouter whose key every profile has, and a local one whose setup is an install, a background action of three
seconds); image generation has no provider picked at first. PUT .../provider picks one, PUT .../env sets keys (never
sent back), GET and PUT .../models and .../model read and pick the provider's model, POST .../post-setup installs.
profiles.create makes a profile with the default one's skills and model, under an id as Hermes takes them; one whose
id holds "slow" takes 3 seconds, one whose id holds "refused" is refused. DELETE /api/profiles/{name} deletes one and its
conversations (not the default one).

Each profile has a Hermes skin, given in the handshake (`skin` for the default one, `profile_skins` for the others):
default's "harbor" is dark only, work's "linen" light only, research's "ember" has both. A message with "skin" in it
moves its profile to the next skin of SKIN_CYCLE ("default", Hermes' stock skin, among them) and sends skin.changed.

After the approval turn and the plan turn, the session suggests the next message (prompt.suggestion).

A message with "plan" in it runs a turn that plans its work with the todo tool (todo.updated after each step); with
"unfinished" too, it ends with tasks left.

Each conversation resumed gets a live session id of its own (`live-<stored id>`, `live1` for one it creates), and a
turn's events carry the id of the session it runs in, as the gateway's do: a conversation left running keeps sending.

Hermes' inbox (inbox.list, inbox.read) holds the runs of scheduled tasks: eight of the default profile's ("Check the
backups" still running, until 40 s after the mock starts, when it ends unread and sends sessions.changed) and one of
work's. `--no-inbox` answers inbox.list as a gateway without one (-32601).

Each profile's scheduled tasks (cron jobs) answer on /api/cron/jobs: list, make (a schedule it cannot read is refused
with a 400, as Hermes does), change, pause, resume, run now and remove; each change sends cron.changed. Running one
now files a run in the inbox, running for 6 s. "Check the disks" last failed; "Renew the TLS certificates" is paused
and "Remind me about the vendor call" is a one-off already done.

Each profile's memory (USER.md and MEMORY.md entries) is listed in /api/learning/graph and changed or removed on
/api/learning/node by its node id, as Hermes does (a changed entry's id is refused as stale, an edit past the file's
limit as over budget); /api/memory names work's provider (honcho) and /api/memory/reset erases it all. Research has a
note past 1,200 characters, which the graph cuts.

POST /api/audio/speak reads a text aloud as Hermes' TTS does: a WAV tone of about a second per 100 characters, after
0.8 s; research speaks through ElevenLabs without a key and is refused, as a profile whose TTS provider fails. Each
profile's voice is in /api/config's `tts` (the rest of Hermes' config is left out), which PUT merges over: default has
Edge's default voice, work an English (UK) one. Its `display.message_reactions` is there too, on for default only, and
`checkpoints.enabled`, also on for default only.

Files go up on POST /api/chat/file-upload, whose receipt file.attach then stages (`staged_upload`), or on the socket
with file.attach's `data_url`. A file attached whose name starts with "slow" takes 1.5 s to arrive, as over a slow
link; "refuse" is refused by file.attach.

The panel's Files reads the folders above (GET /api/fs/list), their files' text (read-text, CONTENTS; archive.tar.gz is
binary, diagram.png a picture) and downloads them (download); backup-scripts/private may not be read (EACCES), and
/api/fs/default-cwd is HOME.

process.list answers three background processes in every live conversation: a log followed (running, a line a
second), a dry run done and an rsync that failed (23); process.kill stops the running one.

The panel's Changes finds the repository holding a folder (GET /api/fs/git-root: backup-scripts or web-app, REPO_CHANGES),
lists what it changed since its last commit (review/list: backup-scripts a modified script and timer, a binary picture,
a deleted file and a new one; web-app nothing) and each file's diff (file-diff, DIFFS). rollback.session_diff answers
what the agent changed since the oldest checkpoint: in backup-scripts its script, its timer and the new restore script,
nothing elsewhere, and `enabled: false` for an agent whose config keeps no checkpoints (Hermes freezes that per
conversation; the mock follows the config at once). rollback.file_history answers the versions its checkpoints keep of
backup.sh (VERSIONS: the script as it is, and two older ones), each compared with the file; rollback.file_restore puts
one back, keeping the file as it was as a new version, and refuses with a stale current_hash.

prompt.submit with `queued` during a turn holds the message in the conversation's queue (its `pending`, published in
session.info, with the steer, send_next and replace controls); each turn's end starts the next one. prompt.cancel takes
one out, prompt.steer_queued marks it steering until the turn ends, prompt.send_queued_next puts it first and stops a
"slow" turn.

message.react leaves the user's Tapback on a row (one per author, the same emoji or null takes it off), kept in the
row's display_metadata; "Why is the backup timer failing" reads back with reactions on its last two messages. A message
with "thanks" in it gets the agent's heart live (message.reaction) when default has reactions on.

Every session runs in /home/hermes/backup-scripts, on the fix/timer branch (session.info's cwd and branch).

`--slow-loads` answers the conversation lists, resumes and profiles.describe after 2 s, to see the loading states.
`--failing-loads` refuses them, and the model list, to see the failed ones: the conversation list only the first time, so
that Try again brings it.

Run `python3 dev/mock-gateway.py [port] [--single-profile] [--slow-loads] [--failing-loads] [--no-inbox]` (default 19777), then connect Talari to http://127.0.0.1:19777 with any token.
"""
import base64, datetime, hashlib, json, math, posixpath, re, socket, struct, sys, threading, time, uuid, zlib
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
PORT = int(ARGS[0]) if ARGS else 19777
SINGLE_PROFILE = "--single-profile" in sys.argv
SLOW_LOADS = 2.0 if "--slow-loads" in sys.argv else 0
FAILING_LOADS = "--failing-loads" in sys.argv
NO_INBOX = "--no-inbox" in sys.argv
UNREAD_INBOX = "--unread-inbox" in sys.argv
FAILED_ONCE = set()
GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
# The keys the canonical gateway's params take (tui_gateway/contracts/canonical_sessions.py); others are refused.
STRICT_PARAMS = {
    "profiles.configure": {"name", "ui_meta", "ui_meta_expected_revisions", "soul", "description", "model", "provider",
                           "confirm_expensive_model", "disabled_skills", "enabled_toolsets", "enabled_mcp_servers"},
    "profiles.set_asset": {"name", "asset", "data", "clear"},
    "profiles.describe": {"name"},
    "profiles.create": {"name", "description", "clone_from", "clone_all", "clone_channels", "no_skills", "no_alias", "soul",
                        "model", "provider", "share_auth", "mirror_credentials", "clone_config", "sync_imports", "report"},
    "session.resume": {"profile", "session_id", "title", "latest", "workspace", "source", "editor", "api_key",
                       "defer_history", "omit_messages", "cols", "display_projection"},
    "prompt.submit": {"profile", "session_id", "text", "submission_id", "input_id", "queued", "interrupt_admission_id",
                      "attachments", "finite", "unattended", "hermes_launched", "surface", "voice_context", "interrupted",
                      "voice_turn", "voice_aside", "display_kind", "title_preview", "reply_to", "turn_author", "goal_resume"},
    "session.steer": {"profile", "session_id", "execution_generation", "text", "voice_aside", "attachments"},
    "session.interrupt": {"profile", "session_id", "execution_generation", "hold_queue"},
    "session.detach": {"profile", "session_id", "subscription_id", "end_reason", "reset_to_session_id"},
    "inbox.list": {"profile", "limit"},
    "approval.respond": {"profile", "session_id", "execution_generation", "prompt_id", "choice", "include"},
    "connection.respond": {"profile", "owner", "op_id", "result"},
    "inbox.read": {"profile", "session_id", "read"},
    "session.context_breakdown": {"profile", "session_id"},
    "process.list": {"profile", "session_id"},
    "rollback.session_diff": {"profile", "session_id"},
    "rollback.file_history": {"profile", "session_id", "path", "hash"},
    "rollback.file_restore": {"profile", "session_id", "path", "hash", "current_hash"},
    "process.kill": {"profile", "session_id", "process_id"},
    "prompt.history.list": {"profile"},
    "prompt.history.add": {"profile", "text"},
    "subagent.interrupt": {"profile", "session_id", "subagent_id"},
    "subagent.steer": {"profile", "session_id", "subagent_id", "text"},
    "subagent.tail": {"profile", "session_id", "subagent_id"},
    "message.react": {"profile", "session_id", "row_id", "newest_role", "emoji", "author"},
    "prompt.cancel": {"profile", "session_id", "admission_id", "input_id", "admission_ids", "input_ids"},
    "prompt.steer_queued": {"profile", "session_id", "admission_id"},
    "prompt.send_queued_next": {"profile", "session_id", "admission_id"},
    "prompt.resume_queue": {"profile", "session_id"},
}
# Turn controls name the execution they act on: the canonical dispatcher refuses one without it.
STRICT_PARAMS.update({
    "complete.path": {"profile", "word", "cwd", "session_id", "draft", "cwd_explicit"},
    "config.get": {"profile", "key", "cwd", "session_id"},
    "complete.slash": {"profile", "text", "session_id"},
    "commands.catalog": {"profile", "session_id"},
    "slash.exec": {"profile", "session_id", "command", "ask_owner", "attachments"},
    "command.dispatch": {"profile", "name", "arg", "session_id"},
    "provider.auth.status": {"profile"},
    "provider.auth.refresh": {"profile", "provider"},
    "session.control.read": {"profile", "session_id"},
    "session.control": {"profile", "session_id", "action", "args"},
})
REQUIRED_PARAMS = {"session.detach": {"session_id", "subscription_id"},
                   "session.steer": {"session_id", "execution_generation", "text"},
                   "session.interrupt": {"session_id", "execution_generation"}}
NOW = time.time()

SESSIONS = [
    {"id": "s1", "title": "Release checklist for the web app", "last_active": NOW - 600, "message_count": 6},
    {"id": "s2", "title": "Why is the backup timer failing?", "last_active": NOW - 3600 * 3, "message_count": 6},
    {"id": "s3", "title": "Summarize the open issues", "last_active": NOW - 86400 - 3600, "message_count": 6},
    {"id": "s4", "title": "Draft a Renovate config", "last_active": NOW - 86400 * 4, "message_count": 6},
    {"id": "s5", "title": "Postgres vacuum settings", "last_active": NOW - 1200, "message_count": 6},
    {"id": "s6", "title": "Locked deploy", "last_active": NOW - 86400 * 25, "message_count": 6},
    {"id": "s7", "title": "Old deploy runbook", "last_active": NOW - 86400 * 40, "message_count": 6, "archived": True},
    {"id": "s8", "title": "Q3 planning notes", "last_active": NOW - 86400 * 2, "message_count": 4, "archived": True},
    {"id": "s9", "title": "Nginx config review", "last_active": NOW - 86400 * 70, "message_count": 3, "archived": True},
] + [
    # Enough older rows for a second page.
    {"id": f"n{i}", "title": f"Notes on build {i}", "last_active": NOW - 86400 * (50 + i), "message_count": 2}
    for i in range(1, 126)
]
# The other profiles' conversations: ids of their own, so one store of rows serves every profile.
WORK = [
    {"id": "w1", "title": "Quarterly report outline", "last_active": NOW - 1800, "message_count": 2},
    {"id": "w2", "title": "Reply to the vendor about the renewal", "last_active": NOW - 86400 - 600, "message_count": 2},
    {"id": "w3", "title": "Onboarding checklist for Sam", "last_active": NOW - 86400 * 3, "message_count": 2},
]
RESEARCH = [
    {"id": "r1", "title": "Papers on retrieval for long contexts", "last_active": NOW - 7200, "message_count": 2},
    {"id": "r2", "title": "Compare vector databases", "last_active": NOW - 86400 * 6, "message_count": 2},
]
PROFILE_SESSIONS = {"default": SESSIONS} if SINGLE_PROFILE else {"default": SESSIONS, "work": WORK, "research": RESEARCH}
# profiles.list rows (tui_gateway/methods_profiles.py), only the fields Talari reads and a few it ignores.
PROFILES = [
    {"name": "default", "path": "/root/.hermes", "is_default": True, "model": "claude-sonnet-5-5", "provider": "anthropic",
     "description": "", "display_name": "", "skill_count": 41, "has_avatar": True,
     "ui_meta": {"hermes-bots": {"title": "Atlas"}}, "ui_meta_revisions": {"hermes-bots": 1}},
    {"name": "work", "path": "/root/.hermes/profiles/work", "is_default": False, "model": "gpt-5.5", "provider": "openai",
     "description": "Mail and documents", "display_name": "Juniper", "skill_count": 12, "has_avatar": True},
    {"name": "research", "path": "/root/.hermes/profiles/research", "is_default": False, "model": "gemini-3.5-pro",
     "provider": "gemini", "description": "Reads papers and compares tools", "display_name": "Scout", "skill_count": 7,
     "has_avatar": True, "ui_meta": {"hermes-bots": {"color": "hsl(150 68% 58%)", "custom": True}},
     "ui_meta_revisions": {"hermes-bots": 1}},
][:1 if SINGLE_PROFILE else 3]
ALL_SESSIONS = lambda: [row for rows in PROFILE_SESSIONS.values() for row in rows]
for row in ALL_SESSIONS():
    row.setdefault("archived", False)
    row["preview"] = row["title"].lower()
REVISIONS = {row["id"]: 1 for row in ALL_SESSIONS()}
# Hermes' inbox (gateway/session_inbox.py): each profile's scheduled task runs, each a conversation of its own, outside
# the conversation lists. Its rows: what the run was asked, then its answer.
BRIEF = "Three things today: the 0.9 release goes out at noon, the vendor call moved to 15:00, and the backup timer failed twice overnight."
INBOX = {
    "default": [
        {"session_id": "c1", "job_id": "brief", "job_name": "Morning brief", "delivered_at": NOW - 3600 * 2, "preview": BRIEF,
         "unread": True, "running": False, "prompt": "Write my morning brief: calendar, open pull requests, anything that failed overnight."},
        {"session_id": "c2", "job_id": "disks", "job_name": "Disk usage report", "delivered_at": NOW - 86400 - 1800,
         "preview": "Every host is under 70%. host2's /var grew 6 GB this week, mostly journald.", "unread": False, "running": False,
         "prompt": "Check the disk usage of every host and flag anything over 80%."},
        {"session_id": "c3", "job_id": "backups", "job_name": "Check the backups", "delivered_at": NOW - 90, "preview": "",
         "unread": False, "running": True, "prompt": "Check last night's backups and try a restore of one file."},
    ] + [
        {"session_id": f"c{3 + i}", "job_id": "brief", "job_name": "Morning brief", "delivered_at": NOW - 86400 * i - 3600 * 2,
         "preview": f"A quiet day: {i + 1} pull requests to review and nothing failed overnight.", "unread": False, "running": False,
         "prompt": "Write my morning brief: calendar, open pull requests, anything that failed overnight."}
        for i in range(1, 6)
    ],
    "work": [
        {"session_id": "c20", "job_id": "digest", "job_name": "Inbox digest", "delivered_at": NOW - 3600 * 5,
         "preview": "Two replies need you: the renewal quote from the vendor, and Sam's question about laptops.", "unread": True,
         "running": False, "prompt": "Summarize the mail that came in since yesterday and what needs a reply."},
    ],
}
# `--unread-inbox` lists these only, the runs a run ending later does not join.
UNREAD_AT_START = {item["session_id"] for items in INBOX.values() for item in items if item["unread"]}
BACKUPS_DONE = "Last night's backups all completed. I restored /etc/nginx/nginx.conf from host1's snapshot and it matches the live file."
RUN_ENDS_AT = NOW + 40
# Every open socket, for what the gateway broadcasts (sessions.changed).
CONNS = set()


def inbox_run(sid):
    return next((item for items in INBOX.values() for item in items if item["session_id"] == sid), None)


def inbox_item(item):
    return {k: v for k, v in item.items() if k != "prompt"}


def broadcast(type_, payload, session=None):
    for conn in list(CONNS):
        try:
            conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "method": "event", "params": {"type": type_, "session_id": session, "payload": payload}})))
        except OSError:
            CONNS.discard(conn)


def end_backups():
    """The running run ends: its answer streams to whoever resumed it, then the inbox moves for everyone."""
    time.sleep(max(0, RUN_ENDS_AT - time.time()))
    run = inbox_run("c3")
    with LOCK:
        run.update(running=False, unread=True, preview=BACKUPS_DONE)
        history("c3").append({"role": "assistant", "content": BACKUPS_DONE, "row_id": 2, "finish_reason": "stop", "timestamp": time.time()})
    broadcast("message.delta", {"turn_id": "cron-c3", "text": BACKUPS_DONE}, "live-c3")
    broadcast("message.complete", {"turn_id": "cron-c3", "status": "complete", "text": BACKUPS_DONE}, "live-c3")
    broadcast("sessions.changed", {"profiles": ["default"], "changes": [{"profile": "default", "seq": 1, "session_ids": ["c3"]}]})


threading.Thread(target=end_backups, daemon=True).start()

# Each profile's cron jobs (cron/jobs.py create_job), the fields Talari reads.
def iso(at):
    return datetime.datetime.fromtimestamp(at).astimezone().isoformat()


def job(id_, name, prompt, schedule, next_in=None, **more):
    kind, display = parse_cron_schedule(schedule)
    return {"id": id_, "name": name, "prompt": prompt, "schedule": {"kind": kind, "display": display, **({"expr": schedule} if kind == "cron" else {})},
            "schedule_display": display, "enabled": True, "state": "scheduled", "deliver": "inbox",
            "next_run_at": iso(NOW + next_in) if next_in is not None else None, "last_run_at": None, "last_status": None, "last_error": None,
            "repeat": {"times": None, "completed": 0}, **more}


def until(hour, weekday=None):
    """Seconds from NOW to the next `hour` o'clock (on `weekday`, Monday 0), for a job's next run."""
    at = datetime.datetime.fromtimestamp(NOW).replace(hour=hour, minute=0, second=0, microsecond=0)
    while at.timestamp() <= NOW or (weekday is not None and at.weekday() != weekday):
        at += datetime.timedelta(days=1)
    return at.timestamp() - NOW


def parse_cron_schedule(text):
    """(kind, display) as Hermes' parse_schedule gives them, for the forms it takes; ValueError for another."""
    t = text.strip().lower()
    if re.fullmatch(r"(every )?\d+\s*[mhd]", t):
        return "interval", "every " + re.sub(r"^every |\s", "", t)
    if re.fullmatch(r"in \d+\s*[mhd]", t):
        return "once", "once " + t
    if re.fullmatch(r"([\w*/,-]+\s+){4}[\w*/,-]+", t) or re.match(r"(every |weekdays|weekends)", t):
        return "cron", text.strip()
    if re.match(r"\d{4}-\d{2}-\d{2}", t):
        return "once", "once at " + text.strip().replace("T", " ")[:16]
    raise ValueError(f"Invalid schedule '{text}'. Use:\n  - Interval: '30m', 'every 30m', 'every 2h' (recurring)\n"
                     "  - One-shot delay: 'in 30m', 'in 2h' (fires once)\n  - Weekly/daily: 'every monday 9am', 'weekdays at 9am' (recurring)\n"
                     "  - Cron: '0 9 * * *' (cron expression)\n  - Timestamp: '2026-02-03T14:00:00' (one-shot at time)")


JOBS = {
    "default": [
        job("brief", "Morning brief", INBOX["default"][0]["prompt"], "every day at 7am", until(7), last_run_at=iso(NOW - 3600 * 2), last_status="ok"),
        job("backups", "Check the backups", INBOX["default"][2]["prompt"], "every day at 3am", until(3),
            latest_execution={"id": "x1", "status": "running"}),
        job("disks", "Check the disks", "Check the disk usage of every host and flag anything over 80%.", "0 9 * * 1", until(9, 0),
            last_run_at=iso(NOW - 86400 - 1800), last_status="error", last_error="host3 did not answer over SSH.\nTraceback: ..."),
        {**job("certs", "Renew the TLS certificates", "Renew the certificates that expire within 30 days.", "every 1d"),
         "enabled": False, "state": "paused"},
        {**job("vendor", "Remind me about the vendor call", "Remind me to prepare the renewal numbers for the vendor call.", "in 2h"),
         "state": "completed", "enabled": False, "last_run_at": iso(NOW - 86400 * 2), "last_status": "ok"},
    ],
    "work": [job("digest", "Inbox digest", INBOX["work"][0]["prompt"], "weekdays at 8am", until(8), last_run_at=iso(NOW - 3600 * 5), last_status="ok")],
    "research": [],
}


def run_job_now(profile, found):
    """A run filed in the inbox at once, still running, that ends 6 s later, as the scheduler's would."""
    sid = f"c{100 + sum(len(items) for items in INBOX.values())}"
    with LOCK:
        INBOX.setdefault(profile, []).append({"session_id": sid, "job_id": found["id"], "job_name": found["name"], "delivered_at": time.time(),
                                              "preview": "", "unread": False, "running": True, "prompt": found["prompt"]})
        found.update(last_run_at=iso(time.time()), latest_execution={"id": sid, "status": "running"})
    broadcast("sessions.changed", {"profiles": [profile]})

    def end():
        time.sleep(6)
        answer = f"Done: {found['prompt'].rstrip('.').lower()}. Nothing needs you."
        with LOCK:
            run = inbox_run(sid)
            run.update(running=False, unread=True, preview=answer)
            history(sid).append({"role": "assistant", "content": answer, "row_id": 2, "finish_reason": "stop", "timestamp": time.time()})
            found.update(latest_execution={"id": sid, "status": "succeeded"}, last_status="ok")
        broadcast("message.delta", {"turn_id": f"cron-{sid}", "text": answer}, f"live-{sid}")
        broadcast("message.complete", {"turn_id": f"cron-{sid}", "status": "complete", "text": answer}, f"live-{sid}")
        broadcast("sessions.changed", {"profiles": [profile]})
        broadcast("cron.changed", {})

    threading.Thread(target=end, daemon=True).start()


# Each profile's memory (tools/memory_tool.py): USER.md ("user") and MEMORY.md ("memory") entries, and the files' limits.
MEMORY = {
    "default": {
        "memory": [
            "The home server is `atlas` (Debian 13), reached over Tailscale; backups go to a Hetzner storage box every night at 3am.",
            "Deploys go through Dokploy on the `ops` host. Never restart Postgres during office hours.",
            "The backup timer failed in December because the storage box's SSH key rotated: check the key first when it fails again.",
        ],
        "user": [
            "Sam, a developer in Lyon. Prefers short answers in French, code and commits in English.",
            "Uses pnpm, never npm. Wants a single-line conventional commit message at the end of each task.",
        ],
    },
    "work": {
        "memory": ["The team's standup is at 9:30 on weekdays; the digest should land before it."],
        "user": ["Works on the billing service; the vendor renewal is due in March."],
    },
    "research": {
        "memory": ["Papers to read are tracked in `~/papers/queue.md`, newest first. " + "Each entry keeps the title, the authors, the venue, why it matters and what to compare it with. " * 12],
        "user": [],
    },
}
MEMORY_LIMITS = {"memory": 2200, "user": 1375}
MEMORY_SOURCES = (("memory", "memory"), ("user", "profile"))


def memory_cards(profile):
    """The graph's memory cards (agent/learning_graph.py), MEMORY.md's first, each with its node id."""
    cards = []
    for target, source in MEMORY_SOURCES:
        for text in MEMORY[profile][target]:
            fingerprint = hashlib.sha256(text.strip().encode()).hexdigest()[:12]
            cards.append({"source": source, "timestamp": int(NOW), "title": text.splitlines()[0][:80], "body": text[:1200],
                          "fingerprint": fingerprint, "id": f"memory:{source}:{len(cards)}:{fingerprint}", "target": target, "text": text})
    return cards


def memory_route(conn, method, path, query, body):
    profile = query.get("profile") or "default"
    if profile not in MEMORY:
        return reply(conn, 404, {"detail": "profile_unknown"})
    mem = MEMORY[profile]
    if method == "GET" and path == "/api/memory":
        return reply(conn, 200, {"active": "honcho" if profile == "work" else "", "providers": [], "pending_count": 0,
                                 "builtin_files": {t: len("\n§\n".join(mem[t])) for t in ("memory", "user")}})
    if method == "POST" and path == "/api/memory/reset":
        for target in ("memory", "user"):
            if body.get("target", "all") in ("all", target):
                mem[target].clear()
        return reply(conn, 200, {"ok": True, "deleted": ["MEMORY.md", "USER.md"]})
    cards = memory_cards(profile)
    if method == "GET" and path == "/api/learning/graph":
        time.sleep(SLOW_LOADS)
        nodes = [{"id": c["id"], "label": c["title"], "kind": "memory", "memorySource": c["source"], "category": "memory"} for c in cards]
        return reply(conn, 200, {"nodes": nodes, "edges": [], "clusters": [], "stats": {},
                                 "memory": [{k: c[k] for k in ("source", "timestamp", "title", "body", "fingerprint")} for c in cards]})
    if path != "/api/learning/node":
        return reply(conn, 404, {"detail": "Not Found"})
    node = query.get("id") if method == "GET" else body.get("id", "")
    found = next((c for c in cards if c["id"].split(":")[3:] == node.split(":")[3:] and c["source"] == node.split(":")[1]), None)
    if not found:
        return reply(conn, 404 if method == "GET" else 400, {"detail": "memory node id is stale - refresh the graph"})
    entries = mem[found["target"]]
    if method == "GET":
        return reply(conn, 200, {"ok": True, "kind": "memory", "id": node, "label": found["title"], "content": found["text"]})
    at = entries.index(found["text"])
    if method == "DELETE":
        entries.pop(at)
        return reply(conn, 200, {"ok": True, "message": "deleted memory"})
    content = body.get("content", "").strip()
    after = entries[:at] + [content] + entries[at + 1:]
    total, limit = len("\n§\n".join(after)), MEMORY_LIMITS[found["target"]]
    if total > limit:
        return reply(conn, 400, {"detail": f"Replacement would put memory at {total:,}/{limit:,} chars. Shorten the new content."})
    entries[at] = content
    return reply(conn, 200, {"ok": True, "message": "updated memory"})


TTS = {
    "default": {"provider": "edge", "edge": {"voice": "en-US-AriaNeural"}},
    "work": {"provider": "edge", "edge": {"voice": "en-GB-SoniaNeural"}},
    "research": {"provider": "elevenlabs", "edge": {"voice": "en-US-AriaNeural"}},
}


def merged(base, change):
    return {**base, **{k: merged(base.get(k, {}), v) if isinstance(v, dict) and isinstance(base.get(k), dict) else v for k, v in change.items()}}


DISPLAY = {profile: {"message_reactions": profile == "default"} for profile in TTS}
CHECKPOINTS = {profile: {"enabled": profile == "default", "max_snapshots": 20} for profile in TTS}


def config_route(conn, method, query, body):
    """GET and PUT /api/config (hermes_cli/web_routers/config_env.py): only `tts`, `display` and `checkpoints` here, merged over by PUT."""
    profile = query.get("profile") or "default"
    if profile not in TTS:
        return reply(conn, 404, {"detail": "profile_unknown"})
    if method == "PUT":
        change = body.get("config") or {}
        TTS[profile] = merged(TTS[profile], change.get("tts") or {})
        DISPLAY[profile] = merged(DISPLAY[profile], change.get("display") or {})
        CHECKPOINTS[profile] = merged(CHECKPOINTS[profile], change.get("checkpoints") or {})
        return reply(conn, 200, {"ok": True})
    return reply(conn, 200, {"tts": TTS[profile], "display": DISPLAY[profile], "checkpoints": CHECKPOINTS[profile], "model_context_length": 0})


def row_reactions(row):
    metadata = row.get("display_metadata") or {}
    if isinstance(metadata, str):
        metadata = json.loads(metadata)
    return list(metadata.get("reactions") or [])


def react(params):
    """message.react (gateway/session_reactions.py): one reaction per author on a row; the same emoji, or null, takes it off."""
    rows = history(stored_of(params.get("session_id", "")))
    target = params.get("row_id")
    if target is None:
        target = next((row["row_id"] for row in reversed(rows) if row["role"] == params.get("newest_role")), None)
    row = next((row for row in rows if row.get("row_id") == target and row["role"] in ("user", "assistant")), None)
    if row is None:
        raise Refused(4040, "not_found", "message not found in this session")
    author, emoji = params.get("author") or "user", params.get("emoji")
    reactions = row_reactions(row)
    mine = next((r for r in reactions if r["author"] == author), None)
    reactions = [r for r in reactions if r["author"] != author]
    if emoji and (mine is None or mine["emoji"] != emoji):
        reactions.append({"emoji": emoji, "author": author, "at": time.time()})
    row["display_metadata"] = {"reactions": reactions}
    return {"row_id": target, "reactions": reactions}


def patience_turn(conn, text, turn_id="t30"):
    """A turn whose model stays silent: the spinner's words, then the wait Hermes explains, then the reply."""
    event(conn, "message.start", {"turn_id": turn_id, "user_text": text})
    event(conn, "thinking.delta", {"text": "(◕‿◕) pondering..."})
    time.sleep(1.5)
    event(conn, "thinking.delta", {"text": "⏳ waiting on claude-sonnet-5-5 — 60s waiting for the first stream chunk "
                                           "(auto-reconnect: stream stale watchdog in 120s)"})
    time.sleep(8)
    event(conn, "thinking.delta", {"text": ""})
    streamed(conn, turn_id, "message.delta", "Sorry for the wait: the provider was slow. The backup ran at 02:00 and finished in 14 minutes.", 0.03)
    event(conn, "message.complete", {"turn_id": turn_id, "status": "complete"})
    report_usage(conn)


# Each profile's OAuth sign-ins (hermes_cli/provider_auth_health.py) that are not absent.
SIGN_INS = {}
CODEX_SIGN_IN = {"provider": "openai-codex", "provider_label": "ChatGPT or Codex Subscription",
                 "cli_command": "hermes auth add openai-codex --type oauth"}


def sign_in_turn(conn, text, turn_id="t29"):
    """A turn Codex refuses as its sign-in expired, then Hermes' news of it; with "signed in", the sign-in back."""
    event(conn, "message.start", {"turn_id": turn_id, "user_text": text})
    back = "signed in" in text.lower()
    streamed(conn, turn_id, "message.delta", "Codex answers again." if back else "Codex refused the request (HTTP 401).", 0.04)
    event(conn, "message.complete", {"turn_id": turn_id, "status": "complete"})
    report_usage(conn)
    set_sign_in(conn, "openai-codex", "absent" if back else "stale")


def set_sign_in(conn, provider, status):
    health = {**CODEX_SIGN_IN, "status": status, "checked_at": time.time()}
    if status == "stale":
        health.update(reason="refresh_rejected", detail="Codex OAuth session expired. Sign in again.")
        SIGN_INS[provider] = health
    else:
        SIGN_INS.pop(provider, None)
    event(conn, "provider.auth.changed", health, "")
    return health


def remember_turn(conn, text, turn_id="t28"):
    """A turn whose background review saves the user's words to memory (review.summary, once the turn ended); with
    "notice", Hermes first warns that the memory provider is down (notification.show), until the user closes it."""
    event(conn, "message.start", {"turn_id": turn_id, "user_text": text})
    if "notice" in text.lower():
        event(conn, "notification.show", {"text": "Honcho memory could not be reached; this turn uses the built-in memory.", "level": "warn",
                                          "kind": "sticky", "ttl_ms": None, "key": "startup-warning.honcho", "id": "startup-warning.honcho"})
    streamed(conn, turn_id, "message.delta", "Noted: green tea, no sugar.", 0.04)
    event(conn, "message.complete", {"turn_id": turn_id, "status": "complete"})
    report_usage(conn)
    time.sleep(1.2)
    event(conn, "review.summary", {"text": "💾 Self-improvement review: User profile updated"})


def thanks_turn(conn, text, turn_id="t27"):
    """A thank-you the agent hearts as it reads it (tools/react_to_message_tool.py), when default has reactions on."""
    event(conn, "message.start", {"turn_id": turn_id, "user_text": text})
    time.sleep(0.6)
    if DISPLAY["default"].get("message_reactions"):
        with LOCK:
            row = next(row for row in reversed(history(stored_of(CURRENT.session))) if row["role"] == "user")
        reactions = react({"session_id": CURRENT.session, "row_id": row["row_id"], "emoji": "❤️", "author": "agent"})["reactions"]
        event(conn, "message.reaction", {"row_id": row["row_id"], "reactions": reactions, "role": "user"})
        time.sleep(0.4)
    streamed(conn, turn_id, "message.delta", "Glad it helped. The timer runs again tonight at 02:30.", 0.04)
    event(conn, "message.complete", {"turn_id": turn_id, "status": "complete"})
    report_usage(conn)


def speak_route(conn, query, body):
    """POST /api/audio/speak (hermes_cli/web_routers/audio.py): the text's audio as a data URL."""
    text = (body.get("text") or "").strip()
    if not text:
        return reply(conn, 400, {"detail": "Text is required"})
    if query.get("profile") == "research":
        return reply(conn, 400, {"detail": "ELEVENLABS_API_KEY is not set."})
    time.sleep(0.8)
    rate, seconds = 16000, min(6.0, max(0.6, len(text) / 100))
    frames = b"".join(struct.pack("<h", int(3000 * math.sin(2 * math.pi * 330 * i / rate) * min(1, i / 800, (rate * seconds - i) / 800)))
                      for i in range(int(rate * seconds)))
    wav = (b"RIFF" + struct.pack("<I", 36 + len(frames)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, rate, rate * 2, 2, 16)
           + b"data" + struct.pack("<I", len(frames)) + frames)
    return reply(conn, 200, {"ok": True, "data_url": "data:audio/wav;base64," + base64.b64encode(wav).decode(), "mime_type": "audio/wav", "provider": "mock"})


def cron_route(conn, method, path, query, body):
    jobs = JOBS.get(query.get("profile") or "default")
    if jobs is None:
        return reply(conn, 404, {"detail": "profile_unknown"})
    if method == "GET" and path == "/api/cron/jobs":
        time.sleep(SLOW_LOADS)
        return reply(conn, 200, jobs)
    if method == "POST" and path == "/api/cron/jobs":
        try:
            made = job(re.sub(r"\W+", "-", (body.get("name") or body.get("prompt", ""))[:24].lower()).strip("-") + f"-{len(jobs)}",
                       body.get("name") or body.get("prompt", "")[:60], body.get("prompt", ""), body.get("schedule", ""), 3600 * 6,
                       deliver=body.get("deliver", "local"))
        except ValueError as refused:
            return reply(conn, 400, {"detail": str(refused)})
        jobs.append(made)
        broadcast("cron.changed", {})
        return reply(conn, 200, made)
    named = re.fullmatch(r"/api/cron/jobs/([^/]+)(?:/(pause|resume|trigger))?", path)
    found = next((j for j in jobs if named and j["id"] == unquote(named.group(1))), None)
    if not found:
        return reply(conn, 404, {"detail": "Job not found"})
    verb = named.group(2)
    if method == "PUT":
        updates = body.get("updates", {})
        if "schedule" in updates:
            try:
                kind, display = parse_cron_schedule(updates["schedule"])
            except ValueError as refused:
                return reply(conn, 400, {"detail": str(refused)})
            found.update(schedule={"kind": kind, "display": display, **({"expr": updates["schedule"]} if kind == "cron" else {})},
                         schedule_display=display)
        found.update({k: v for k, v in updates.items() if k in ("name", "prompt")})
    elif method == "DELETE":
        jobs.remove(found)
    elif verb == "pause":
        found.update(enabled=False, state="paused", next_run_at=None)
    elif verb == "resume":
        found.update(enabled=True, state="scheduled", next_run_at=iso(time.time() + 3600 * 6))
    elif verb == "trigger":
        if (found.get("latest_execution") or {}).get("status") == "running":
            return reply(conn, 409, {"detail": "Job is already running or was claimed by another scheduler"})
        run_job_now(query.get("profile") or "default", found)
    broadcast("cron.changed", {})
    return reply(conn, 200, {"ok": True} if method == "DELETE" else found)
LOCK = threading.Lock()

# Stored rows, as recent gateways send them in session.resume: `content`, and the calls on the assistant row
# before their results (older gateways projected `text`, `name` and `context`; Talari reads both).
def call(cid, name, args):
    return {"id": cid, "call_id": cid, "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}


MESSAGES = [
    {"role": "user", "content": "Why is the backup timer failing on the server?", "row_id": 1, "timestamp": NOW - 10800},
    {"role": "user", "content": "[System: model switched to a faster one]", "row_id": 2, "timestamp": NOW - 10799},
    {"role": "assistant", "content": None, "row_id": 3, "finish_reason": "tool_calls", "timestamp": NOW - 10795,
     "reasoning": "Check the unit first, then its log.",
     "tool_calls": [call("toolu_1", "terminal", {"command": "systemctl status backup.timer"})]},
    {"role": "tool", "content": "<untrusted_tool_result>active (waiting)</untrusted_tool_result>",
     "tool_call_id": "toolu_1", "tool_name": "terminal", "row_id": 4, "timestamp": NOW - 10760},
    {"role": "assistant", "content": "", "row_id": 5, "finish_reason": "tool_calls", "timestamp": NOW - 10740,
     "tool_calls": [call("toolu_2", "read_file", {"path": "/var/log/backup.log"})]},
    {"role": "tool", "content": "<untrusted_tool_result>exit status 1</untrusted_tool_result>",
     "tool_call_id": "toolu_2", "tool_name": "read_file", "row_id": 6, "timestamp": NOW - 10700},
    {
        "role": "assistant",
        "row_id": 7,
        "finish_reason": "stop",
        "timestamp": NOW - 10635,
        "reasoning": "The unit ran but exited 1. The log shows the S3 credentials expired yesterday.",
        "content": "The timer fires, but the job **exits with status 1**: the storage credentials expired yesterday.\n\n"
        "1. Rotate the key in the [bucket's console](https://console.example.com/keys).\n2. Update `/etc/backup/env`.\n3. Run it once by hand:\n\n"
        "```sh\nsudo systemctl start backup.service\njournalctl -u backup.service -n 20\n```\n\n"
        "Want me to update the env file for you?",
    },
    {"role": "user", "content": "Yes, but show me the command first.", "row_id": 8, "timestamp": NOW - 10500,
     "display_metadata": {"reactions": [{"emoji": "👍", "author": "agent", "at": NOW - 10490}]}},
]
MESSAGES[-2]["display_metadata"] = json.dumps({"reactions": [{"emoji": "❤️", "author": "user", "at": NOW - 10520}]})


# A clarify call's stored result (tools/clarify_tool.py), as a reopened conversation reads it back.
ASKED_RESULT = {"responses": [
    {"question": "Which update schedule do you want?", "choices_offered": ["Weekly, Monday morning", "Every night"],
     "status": "answered", "user_response": "Weekly, Monday morning"},
    {"question": "Which updates may merge on their own?", "choices_offered": ["Patch releases", "Dev dependencies", "Lockfile maintenance"],
     "status": "answered", "user_response": ["Patch releases", "Lockfile maintenance"]},
    {"question": "Any package to leave alone?", "choices_offered": None, "status": "skipped", "user_response": None},
], "outcome": "submitted"}

ASKED_MESSAGES = [
    {"role": "user", "content": "Draft a Renovate config for the monorepo.", "row_id": 1, "timestamp": NOW - 86400 * 4},
    {"role": "assistant", "content": "A few choices first.", "row_id": 2, "finish_reason": "tool_calls", "timestamp": NOW - 86400 * 4 + 5,
     "tool_calls": [call("toolu_9", "clarify", {"questions": []})]},
    {"role": "tool", "content": "<untrusted_tool_result>" + json.dumps(ASKED_RESULT) + "</untrusted_tool_result>",
     "tool_call_id": "toolu_9", "tool_name": "clarify", "row_id": 3, "timestamp": NOW - 86400 * 4 + 60},
    {"role": "assistant", "content": "Here it is:\n\n```json\n{ \"extends\": [\"config:recommended\"], \"schedule\": [\"before 9am on monday\"] }\n```",
     "row_id": 4, "finish_reason": "stop", "timestamp": NOW - 86400 * 4 + 75},
]

# A stored attachment, as session.resume projects a user row with a native image and a staged file.
STORED_IMAGE = "/home/hermes/.hermes/images/upload_k3f9.png"
def png(width, height, pixel):
    """A plain RGB PNG, `pixel(x, y)` giving each color."""
    rows = b"".join(b"\0" + b"".join(bytes(pixel(x, y)) for x in range(width)) for y in range(height))
    chunk = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))


# A bar chart: rising graphite bars on paper.
STORED_PNG = png(160, 120, lambda x, y: (60, 54, 48) if 20 <= x % 40 <= 34 and y > 110 - (x // 40 + 1) * 22 else (236, 231, 224))
def orb(start, end, size=128):
    """An agent's avatar: a diagonal gradient from `start` to `end`, lit by a soft glow at its top left."""
    def pixel(x, y):
        t = (x + y) / (2 * size)
        glow = max(0.0, 1 - ((x - size * 0.3) ** 2 + (y - size * 0.28) ** 2) ** 0.5 / (size * 0.62)) ** 2 * 0.45
        return tuple(round((a + (b - a) * t) * (1 - glow) + 255 * glow) for a, b in zip(start, end))
    return png(size, size, pixel)


AVATAR_PNGS = {
    "default": orb((79, 124, 255), (155, 92, 255)),
    "work": orb((43, 182, 115), (31, 162, 196)),
    "research": orb((255, 154, 60), (255, 79, 139)),
}
ATTACHED_MESSAGES = [
    {"role": "user", "content": "@file:uploads/issues-export.csv\n\nSummarize the open issues in this export, and the chart.\n\n@image:" + STORED_IMAGE,
     "row_id": 1, "timestamp": NOW - 86400 - 3600},
    {"role": "assistant", "content": "**12 open issues**, 4 of them labelled `bug`. The chart shows them piling up since the last release.",
     "row_id": 2, "finish_reason": "stop", "timestamp": NOW - 86400 - 3500},
]
# Per connection: the images queued for the next turn.
QUEUED = {}
UPLOADS = {}

QUESTIONS = [
    {"question": "Which environment should I deploy to?", "choices": ["Staging (Recommended)", "Production"], "multi_select": False},
    {"question": "Which checks should run before the deploy?", "multi_select": True,
     "choices": ["Unit tests (Recommended)", "Database migrations dry run", "Smoke test against the preview URL"]},
    {"question": "Anything the on-call engineer should know?", "choices": [], "multi_select": False},
]
WAITING = {"kind": "clarify", "prompt_id": "qw", "execution_generation": 1, "question": "Should autovacuum run more often on the events table?",
           "choices": ["Yes, lower the scale factor (Recommended)", "No, keep the defaults"], "multi_select": False}
# Per connection: the questions still to ask and the answers so far.
ASKING = {}
# Per live session: the approval its running turn waits on.
PENDING = {}
# The client's answers to the requests the gateway sent it (sudo, secret), by request id.
REPLIES = {}

# /api/model/options, as hermes_cli/inventory.py builds it (only the fields Talari reads, plus a few it ignores).
def caps(efforts, ctx, off=None):
    entry = {"fast": False, "reasoning": bool(efforts), "reasoning_efforts": efforts or None, "context_window": ctx}
    # Only an aggregator's catalog says whether thinking can be turned off; most rows leave it out.
    if off is not None:
        entry["can_disable_reasoning"] = off
    return entry

MODEL_OPTIONS = {"model": "claude-sonnet-5-5", "provider": "anthropic", "providers": [
    {"slug": "anthropic", "name": "Anthropic", "authenticated": True, "is_current": True,
     "models": ["claude-fable-5-2", "claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"],
     # No declared levels: the gateway leaves them out unless the model declares some (hermes_cli/inventory.py).
     "capabilities": {"claude-fable-5-2": {"fast": False, "reasoning": True, "context_window": 1_000_000},
                      "claude-opus-5-5": {"fast": False, "reasoning": True, "context_window": 1_000_000},
                      "claude-sonnet-5-5": {"fast": False, "reasoning": True, "context_window": 1_000_000},
                      "claude-haiku-5-5": {"fast": False, "reasoning": True, "context_window": 200_000}}},
    {"slug": "openai", "name": "OpenAI", "authenticated": True, "models": ["gpt-5.5", "gpt-5.5-mini"],
     "capabilities": {"gpt-5.5": caps(["low", "medium", "high", "xhigh"], 400_000, off=True),
                      "gpt-5.5-mini": caps(["minimal", "low", "medium", "high"], 400_000)}},
    {"slug": "openrouter", "name": "OpenRouter", "authenticated": True, "models": ["deepseek/deepseek-v4-pro", "meta-llama/llama-5-70b"],
     "capabilities": {"deepseek/deepseek-v4-pro": caps(["high", "max"], 128_000), "meta-llama/llama-5-70b": caps(None, 128_000)}},
    {"slug": "gemini", "name": "Google Gemini", "authenticated": True, "models": ["gemini-3.5-pro", "gemini-3.5-flash"],
     "capabilities": {"gemini-3.5-pro": caps(["low", "medium", "high"], 1_000_000),
                      "gemini-3.5-flash": caps(["minimal", "low", "medium", "high"], 1_000_000, off=True)}},
    {"slug": "deepseek", "name": "DeepSeek", "authenticated": True, "models": ["deepseek-v4", "deepseek-v4-pro"],
     "capabilities": {"deepseek-v4": caps(None, 128_000), "deepseek-v4-pro": caps(["high", "max"], 128_000, off=False)}},
    {"slug": "nous", "name": "Nous Portal", "authenticated": True, "models": ["Hermes-5-405B"],
     "capabilities": {"Hermes-5-405B": caps(["low", "medium", "high"], 256_000)}},
    {"slug": "custom:local-vllm", "name": "Local vLLM", "authenticated": True, "models": ["qwen3-32b"]},
    {"slug": "mistral", "name": "Mistral", "authenticated": False, "models": ["mistral-large-3"]},
]}
# The live session's policy and usage (one live session per connection in this mock).
POLICY = {}
# Connections with a turn running: picks made meanwhile wait for the next turn (status "deferred").
RUNNING = {}


def usage_of(turns):
    used = 18_400 + 9_200 * turns
    return {"model": "claude-sonnet-5-5", "input": used - 2_100, "output": 2_100 + 400 * turns, "reasoning": 900 * turns,
            "total": used + 400 * turns, "calls": 2 + 3 * turns, "context_used": used, "context_max": 200_000,
            "context_percent": round(used / 2_000), "cache_hit_pct": 62.0, "cost_usd": 0.042 + 0.031 * turns,
            "cost_status": "estimated"}


# The profile's prompt history (`.hermes_history`), newest first, as the CLI and the TUI left it.
PROMPT_HISTORY = ["Check the disk usage on host2", "Summarize yesterday's failed jobs", "/model claude-sonnet-5-5"]


def context_breakdown(conn):
    """session.context_breakdown (gateway/session_tui_reads.py): the parts of usage_of's context, Hermes' colors kept."""
    turns = POLICY.get(conn, {}).get("turns", 1)
    fixed = [("system_prompt", "System prompt", "#8b5cf6", 6_100), ("tool_definitions", "Tool definitions", "#3b82f6", 7_400),
             ("rules", "Rules", "#14b8a6", 900), ("skills", "Skills", "#22c55e", 2_300), ("mcp", "MCP tools", "#f59e0b", 1_200),
             ("memory", "Memory", "#ec4899", 500)]
    conversation = usage_of(turns)["context_used"] - sum(tokens for *_, tokens in fixed)
    categories = [{"id": id_, "label": label, "color": color, "tokens": tokens} for id_, label, color, tokens in fixed]
    categories.append({"id": "conversation", "label": "Conversation", "color": "#64748b", "tokens": conversation})
    return {"categories": categories, "estimated_total": usage_of(turns)["context_used"], **{
        key: value for key, value in usage_of(turns).items() if key.startswith("context_")},
        **({"context_source": "local_estimate", "context_estimated": True} if POLICY.get(conn, {}).get("uncounted")
           else {"context_source": "provider_usage", "context_estimated": False})}


# The gateway machine's folders, for the working folder's picker; each repository's branch.
HOME = "/home/hermes"
FOLDERS = {
    "/": ["home", "srv"], "/home": ["hermes"], "/srv": ["sites"], "/srv/sites": ["blog", "docs"],
    HOME: ["backup-scripts", "notes", "web-app"], f"{HOME}/backup-scripts": ["logs", "systemd"],
    f"{HOME}/web-app": ["src", "tests"], f"{HOME}/web-app/src": ["components", "pages"],
}
FILES = {HOME: ["todo.md"], f"{HOME}/backup-scripts": ["backup.sh", "README.md", "archive.tar.gz", "diagram.png"],
         f"{HOME}/backup-scripts/logs": ["backup-2026-12-30.log"], f"{HOME}/backup-scripts/systemd": ["backup.service", "backup.timer"]}
# What the panel's Files reads: each file's text (bytes for a binary one); a folder named "private" may not be read.
CONTENTS = {
    f"{HOME}/todo.md": "# Todo\n\n- [ ] Rotate the backup key\n- [x] Move the timer to 3 am\n",
    f"{HOME}/backup-scripts/backup.sh": "#!/usr/bin/env bash\n# Nightly backup of /home to the NAS.\nset -euo pipefail\n\nSOURCE=/home\nTARGET=nas:/backups/$(hostname)\n\n"
        "rsync -a --delete --exclude '.cache' \"$SOURCE\" \"$TARGET\"\necho \"Backed up $SOURCE to $TARGET\"\n",
    f"{HOME}/backup-scripts/README.md": "# Backup scripts\n\nThe nightly backup of this machine, run by `backup.timer`.\n\n```sh\nsudo systemctl enable --now backup.timer\n```\n",
    f"{HOME}/backup-scripts/archive.tar.gz": bytes([0x1F, 0x8B, 8, 0, 0, 0, 0, 0, 0, 3]) + bytes(range(256)) * 4,
    f"{HOME}/backup-scripts/logs/backup-2026-12-30.log": "".join(f"2026-12-30 03:00:{n:02d} sent {n * 1024} bytes\n" for n in range(60)),
    f"{HOME}/backup-scripts/systemd/backup.service": "[Unit]\nDescription=Nightly backup\n\n[Service]\nType=oneshot\nExecStart=/home/hermes/backup-scripts/backup.sh\n",
    f"{HOME}/backup-scripts/systemd/backup.timer": "[Unit]\nDescription=Run the backup at 3 am\n\n[Timer]\nOnCalendar=*-*-* 03:00:00\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n",
}
FOLDERS[f"{HOME}/backup-scripts"] = ["logs", "private", "systemd"]
BRANCHES = {f"{HOME}/backup-scripts": "fix/timer", f"{HOME}/web-app": "main", "/srv/sites/blog": "main"}
# What the panel's Changes reads: the files each repository changed since its last commit (GET /api/git/review/list),
# and each one's diff against HEAD (GET /api/git/file-diff), by its absolute path.
REPO_CHANGES = {
    f"{HOME}/backup-scripts": [
        {"path": "backup.sh", "added": 3, "removed": 2, "status": "M", "staged": False},
        {"path": "diagram.png", "added": 0, "removed": 0, "status": "M", "staged": False},
        {"path": "old-cron.txt", "added": 0, "removed": 2, "status": "D", "staged": False},
        {"path": "restore.sh", "added": 6, "removed": 0, "status": "?", "staged": False},
        {"path": "systemd/backup.timer", "added": 1, "removed": 1, "status": "M", "staged": True},
    ],
    f"{HOME}/web-app": [],
}
DIFFS = {
    f"{HOME}/backup-scripts/backup.sh": "diff --git a/backup.sh b/backup.sh\nindex 3f2a1c4..8e0b7d2 100755\n--- a/backup.sh\n+++ b/backup.sh\n"
        "@@ -1,8 +1,9 @@\n #!/usr/bin/env bash\n # Nightly backup of /home to the NAS.\n set -euo pipefail\n \n SOURCE=/home\n"
        "-TARGET=nas:/backups\n+TARGET=nas:/backups/$(hostname)\n \n-rsync -a --delete \"$SOURCE\" \"$TARGET\"\n"
        "+rsync -a --delete --exclude '.cache' \"$SOURCE\" \"$TARGET\"\n+echo \"Backed up $SOURCE to $TARGET\"\n",
    f"{HOME}/backup-scripts/diagram.png": "diff --git a/diagram.png b/diagram.png\nindex 1a2b3c4..5d6e7f8 100644\n"
        "Binary files a/diagram.png and b/diagram.png differ\n",
    f"{HOME}/backup-scripts/old-cron.txt": "diff --git a/old-cron.txt b/old-cron.txt\ndeleted file mode 100644\nindex 286c5f5..0000000\n"
        "--- a/old-cron.txt\n+++ /dev/null\n@@ -1,2 +0,0 @@\n-# Before the systemd timer\n-0 2 * * * /home/hermes/backup-scripts/backup.sh\n",
    f"{HOME}/backup-scripts/restore.sh": "diff --git a/restore.sh b/restore.sh\nnew file mode 100755\nindex 0000000..07f33c4\n--- /dev/null\n"
        "+++ b/restore.sh\n@@ -0,0 +1,6 @@\n+#!/usr/bin/env bash\n+# Restores /home from the NAS, newest backup first.\n+set -euo pipefail\n+\n"
        "+SOURCE=nas:/backups/$(hostname)\n+rsync -a \"$SOURCE/\" /home/\n",
    f"{HOME}/backup-scripts/systemd/backup.timer": "diff --git a/systemd/backup.timer b/systemd/backup.timer\nindex 9c1d2e3..4f5a6b7 100644\n"
        "--- a/systemd/backup.timer\n+++ b/systemd/backup.timer\n@@ -2,5 +2,5 @@\n Description=Run the backup at 3 am\n \n [Timer]\n"
        "-OnCalendar=*-*-* 02:00:00\n+OnCalendar=*-*-* 03:00:00\n Persistent=true\n",
}
# Each stored session's folder once moved; the others run in backup-scripts.
CWDS = {}


def folder_of(raw):
    """A folder path as the gateway resolves it, `None` when it is not there."""
    # "~" and a path relative to "." (the agent's default folder, as an unresolved terminal.cwd) start at HOME.
    path = HOME + raw[1:] if raw.startswith("~") else HOME if raw == "." else f"{HOME}/{raw[2:]}" if raw.startswith("./") else raw
    path = posixpath.normpath(path) if path else path
    known = path in FOLDERS or any(path == f"{parent.rstrip('/')}/{name}" for parent, names in FOLDERS.items() for name in names)
    return path if known else None


def complete_path(word):
    """complete.path's folders and files under the word's folder that start with its last part."""
    folder, _, start = word.rpartition("/")
    folder = folder_of((folder or "/") if word.startswith("/") else folder) if folder or word.startswith("/") else None
    if folder is None:
        return []
    shown = [(n, True) for n in FOLDERS.get(folder, [])] + [(n, False) for n in FILES.get(folder, [])]
    return [{"text": f"{n}/" if d else n, "display": f"{n}/" if d else n, "meta": "dir" if d else ""}
            for n, d in sorted(shown) if n.lower().startswith(start.lower())]


def move(conn, params):
    """session.mutate's workspace: the authority refuses it mid-turn and for a folder that is not there, then
    publishes the session's info (gateway/session_mutation_policy.py's prepare_workspace)."""
    if conn in RUNNING:
        raise Refused(4009, "session_busy", "session busy")
    cwd = folder_of(params["payload"].get("cwd", ""))
    if not cwd:
        raise Refused(4000, "invalid_params", "invalid_params")
    live = params["session_id"]
    POLICY[conn]["cwd"] = CWDS["s0" if live == "live1" else live.removeprefix("live-")] = cwd
    event(conn, "session.info", info(conn), session=live)
    return {"session_id": live, "operation": "workspace", "revision": 2}


# The slash commands the composer completes: Hermes' (a window cannot run /clear), and one skill.
SLASH_COMMANDS = [("usage", "Show token usage and cost for this session"), ("status", "Show the session's status"),
            ("new", "Start a new session"), ("model", "Switch the model"), ("title", "Set the session's title"),
            ("retry", "Retry the last message"), ("stop", "Stop the running turn"), ("branch", "Branch the session"),
            ("goal", "Set a standing goal"), ("undo", "Remove the last exchange"), ("compress", "Compress the context"),
            ("clear", "Clear the terminal screen")]
SLASH_SKILLS = [("backup-check", "Check that the backups ran and say what failed")]


def complete_slash(text):
    """complete.slash: names that start with the typed one, then skills; nothing once an argument starts."""
    if " " in text:
        return {"items": [], "replace_from": text.rfind(" ") + 1}
    typed = text[1:].lower()
    items = [{"text": n, "display": f"/{n}", "meta": d, "kind": "command"} for n, d in SLASH_COMMANDS if n.startswith(typed)]
    items += [{"text": n, "display": f"/{n}", "meta": d, "kind": "skill"} for n, d in SLASH_SKILLS if typed in n]
    return {"items": items, "replace_from": 1}


def slash_exec(conn, params):
    """slash.exec: a few of Hermes' commands, a skill rerouted as command.dispatch does; others are unknown."""
    name, _, arg = params["command"].strip().partition(" ")
    policy = POLICY.get(conn, {})
    if name == "usage":
        usage = usage_of(policy.get("turns", 1))
        return {"output": f"Model     {policy.get('model', 'claude-sonnet-5-5')}\nTokens    {usage['total']:,} ({usage['input']:,} in, "
                          f"{usage['output']:,} out)\nContext   {usage['context_percent']}% of {usage['context_max']:,}\n"
                          f"Cost      ${usage['cost_usd']:.3f} (estimated)"}
    if name == "status":
        return {"output": f"Session   {params['session_id']}\nFolder    {policy.get('cwd', HOME + '/backup-scripts')}\nRunning   no"}
    if name == "goal":
        if not arg:
            return {"output": "No goal set."}
        set_control(conn, params["session_id"], "goal", {"title": arg, "status": "active", "turns_used": 0, "max_turns": 20, "contract": {},
                                                         "subgoals": ["Tag the release", "Deploy it"], "gates": [], "created_at": time.time()})
        return {"type": "send", "message": arg, "notice": f"Goal set: {arg}", "goal_resume": "goal-token"}
    if name in ("loop", "heartbeat"):
        every, _, prompt = arg.partition(" ")
        seconds = int(every[:-1]) * {"s": 1, "m": 60, "h": 3600}.get(every[-1:], 0) if every[:-1].isdigit() else 0
        if not seconds or not prompt.strip():
            return {"output": f"Usage: /{name} <interval> <prompt>"}
        now = time.time()
        if name == "loop":
            set_control(conn, params["session_id"], "loop", {"prompt": prompt.strip(), "status": "active", "mode": "interval", "interval_seconds": seconds,
                                                             "next_due_at": now + seconds, "awaiting_response": False, "deferred_by_goal": False})
        else:
            set_control(conn, params["session_id"], "heartbeat", {"prompt": prompt.strip(), "status": "active", "interval_seconds": seconds, "fire_count": 0})
        return {"output": f"{name.capitalize()} set: every {every}, {prompt.strip()}"}
    if name == "undo":
        return {"type": "prefill", "message": "Draft a Renovate config for the monorepo."}
    dispatched = dispatch(name, arg)
    if dispatched is None:
        raise Refused(4018, "unknown_command", f"unknown command: /{name}")
    return dispatched


# Each live session's goal, loop and heartbeat (hermes_cli/goals, loops, heartbeats), as session.control reads them.
CONTROLS = {}


def control_of(session):
    kept = CONTROLS.get(session, {})
    return {"goal": kept.get("goal"), "loop": kept.get("loop"), "heartbeat": kept.get("heartbeat"),
            "revision": str(hash(json.dumps(kept, sort_keys=True))), "updated_at": time.time()}


def set_control(conn, session, kind, state):
    CONTROLS.setdefault(session, {})[kind] = state
    event(conn, "session.control.update", {"control": control_of(session)}, session)


def goal_judged(conn, session):
    """A goal's turn ended: its judge waits ten minutes for the deploy."""
    goal = CONTROLS.get(session, {}).get("goal")
    if not goal or goal["status"] != "active":
        return
    reason = "The deploy takes ten minutes."
    set_control(conn, session, "goal", {**goal, "turns_used": goal["turns_used"] + 1, "last_verdict": "wait", "last_reason": reason,
                                        "wait_barrier": {"type": "until", "until_at": time.time() + 600, "reason": reason}})


def session_control(conn, params):
    """session.control (tui_gateway/methods_session_control.py): an action on the goal, loop or heartbeat."""
    session, action = params["session_id"], params.get("action", "")
    kind, _, verb = action.partition(".")
    state = CONTROLS.get(session, {}).get(kind)
    if state is None or verb not in ("pause", "resume", "clear", "stop", "unwait"):
        raise Refused(4004, "unknown_action", f"No {kind} to {verb}." if state is None else f"unknown action: {action}")
    output, message = f"{kind.capitalize()} {verb}d.", None
    if verb in ("clear", "stop"):
        state = None
    elif verb == "unwait":
        state = {k: v for k, v in state.items() if k != "wait_barrier"}
    elif verb == "pause":
        state = {k: v for k, v in state.items() if k != "wait_barrier"} | {"status": "paused", "paused_reason": "user-paused"}
    else:
        state = {k: v for k, v in state.items() if k != "paused_reason"} | {"status": "active"}
        message = state["title"] if kind == "goal" else None
    set_control(conn, session, kind, state)
    dispatched = {"type": "send" if message else "exec", "output": None if message else output, "notice": None, "message": message, "display": None}
    return {"control": control_of(session), "dispatch": dispatched, **({"goal_resume": "goal-token"} if message else {})}


def dispatch(name, arg):
    """command.dispatch: the skill alone; `None` for anything else."""
    if name == "backup-check":
        return {"type": "skill", "name": name, "display": f"/{name}{' ' + arg if arg else ''}",
                "message": "[Skill: backup-check] Read the backup timer's journal for the last night, list what failed "
                           "and why, and say what to fix first." + (f"\n\n{arg}" if arg else "")}
    return None


def info(conn):
    policy = POLICY.setdefault(conn, {"model": "claude-sonnet-5-5", "provider": "anthropic", "reasoning_effort": "medium", "turns": 1})
    cwd = policy.get("cwd", f"{HOME}/backup-scripts")
    return {"model": policy["model"], "provider": policy["provider"], "reasoning_effort": policy["reasoning_effort"],
            "usage": usage_of(policy["turns"]), "cwd": cwd, "branch": BRANCHES.get(cwd, "")}


def report_usage(conn):
    policy = POLICY.setdefault(conn, {"model": "claude-sonnet-5-5", "provider": "anthropic", "reasoning_effort": "medium", "turns": 1})
    policy["turns"] += 1
    policy["uncounted"] = False
    event(conn, "session.usage", {"usage": usage_of(policy["turns"])})
    goal_judged(conn, getattr(CURRENT, "session", "live1"))
    deferred = RUNNING.pop(conn, {})
    if deferred:
        policy.update(deferred)
        event(conn, "session.info", info(conn))
    run_queued(conn, getattr(CURRENT, "session", "live1"))


# Each live session's queued messages (gateway/session_queue_hold.py's FIFO), oldest first.
FIFO = {}
ADMISSIONS = iter(range(1, 10**9))


def publish_queue(conn, session):
    rows = [{"admission_id": q["admission_id"], "input_id": q["admission_id"], "sequence": q["sequence"], "text": q["text"],
             "status": "started" if q.get("steering") else "queued", "outcome": None, "authority_epoch": 1,
             "execution_generation": None, "controls": ["steer", "send_next", "replace"],
             **({"steering": True} if q.get("steering") else {})} for q in FIFO.get(session, [])]
    event(conn, "session.info", {**info(conn), "pending": rows, "queue_held": False}, session=session)


def queue_prompt(conn, session, text):
    number = next(ADMISSIONS)
    FIFO.setdefault(session, []).append({"admission_id": f"adm-q{number}", "sequence": number, "text": text})
    threading.Thread(target=lambda: (time.sleep(0.05), publish_queue(conn, session)), daemon=True).start()
    return {"admission_id": f"adm-q{number}", "status": "queued", "outcome": None, "execution_generation": None}


def queue_control(conn, method, params):
    """prompt.cancel, .steer_queued, .send_queued_next and .resume_queue on the session's FIFO."""
    session, admission = params.get("session_id", ""), params.get("admission_id")
    queued = FIFO.get(session, [])
    found = next((q for q in queued if q["admission_id"] == admission), None)
    if method != "prompt.resume_queue" and found is None:
        raise Refused(4040, "not_found", "no such queued admission")
    if method == "prompt.cancel":
        queued.remove(found)
    elif method == "prompt.steer_queued":
        if conn not in RUNNING:
            raise Refused(4009, "session_idle", "no turn is running")
        found["steering"] = True
        STEERS.setdefault(conn, []).append(found["text"])
    elif method == "prompt.send_queued_next":
        queued.remove(found)
        queued.insert(0, found)
        STOPPED.add(conn)
    threading.Thread(target=lambda: (time.sleep(0.05), publish_queue(conn, session)), daemon=True).start()
    return {"admission_id": admission or "", "status": "queued", "outcome": None, "execution_generation": None}


def run_queued(conn, session):
    """At a turn's end: a steered message was read in it; the next queued one starts its own turn."""
    queued = FIFO.get(session, [])
    queued[:] = [q for q in queued if not q.get("steering")]
    if not queued:
        return
    following = queued.pop(0)
    publish_queue(conn, session)

    def start():
        time.sleep(0.4)
        in_session(session, turn, conn, following["text"], ())
    threading.Thread(target=start, daemon=True).start()


def mutate(conn, params):
    """session.mutate's model and reasoning picks; Opus asks first (gateway/session_mutation_model.py's guard)."""
    payload, operation = params.get("payload", {}), params.get("operation")
    if operation == "rewind":
        return rewind(conn, params)
    if operation == "branch":
        return branch(conn, params)
    if operation == "workspace":
        return move(conn, params)
    policy = POLICY.setdefault(conn, dict(model="claude-sonnet-5-5", provider="anthropic", reasoning_effort="medium", turns=1))
    if conn in RUNNING:
        change = {"reasoning_effort": payload.get("effort")} if operation == "reasoning" else \
            {"model": payload.get("model"), "provider": payload.get("provider", policy["provider"])}
        RUNNING[conn].update(change)
        return {"session_id": params["session_id"], "operation": operation, "status": "deferred", "revision": 2}
    if operation == "model":
        if payload.get("model") == "claude-opus-5-5" and payload.get("confirm") != "tok-opus":
            return {"status": "confirmation_required", "confirm_required": True, "confirm": "tok-opus",
                    "target_model": "claude-opus-5-5", "target_provider": "anthropic",
                    "confirm_message": "Claude Opus 5 costs about 5x more per token than your current model."}
        policy["model"], policy["provider"] = payload["model"], payload.get("provider", policy["provider"])
    elif operation == "reasoning":
        policy["reasoning_effort"] = payload["effort"]
    threading.Thread(target=lambda: (time.sleep(0.1), event(conn, "session.info", info(conn), session=params["session_id"])), daemon=True).start()
    return {"session_id": params["session_id"], "operation": operation, "revision": 2}


def frame(text):
    data = text.encode()
    n = len(data)
    head = b"\x81" + (bytes([n]) if n < 126 else (b"\x7e" + struct.pack(">H", n) if n < 65536 else b"\x7f" + struct.pack(">Q", n)))
    return head + data


def read_frame(conn):
    hdr = conn.recv(2)
    if len(hdr) < 2:
        return None
    opcode, n = hdr[0] & 0x0F, hdr[1] & 0x7F
    if n == 126:
        n = struct.unpack(">H", conn.recv(2))[0]
    elif n == 127:
        n = struct.unpack(">Q", conn.recv(8))[0]
    mask = conn.recv(4) if hdr[1] & 0x80 else b"\0\0\0\0"
    data = b""
    while len(data) < n:
        data += conn.recv(n - len(data))
    data = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
    if opcode == 8:
        return None
    if opcode == 9:
        conn.sendall(b"\x8a" + bytes([len(data)]) + data)
        return ""
    return data.decode()


# The live session the running thread's events belong to (a turn, its approval's or answer's follow-up).
CURRENT = threading.local()


def in_session(session, target, *args):
    CURRENT.session = session
    target(*args)


def event(conn, type_, payload, session=""):
    if session == "":
        session = getattr(CURRENT, "session", "live1")
    persisted = record(session, type_, payload)
    if persisted:
        payload = {**payload, "persisted_turn": persisted}
    conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "method": "event", "params": {"type": type_, "session_id": session, "payload": payload}})))


# What each conversation holds, as session.resume reads it back: its stored rows, then the turns run since, kept from
# their events (a turn's message from message.start, its answer from the deltas until message.complete).
HISTORY = {}
ANSWERS = {}


def stored_of(session):
    return "s0" if session == "live1" else session[len("live-"):] if session.startswith("live-") else session


def history(sid):
    if sid not in HISTORY:
        listed = next((row for row in ALL_SESSIONS() if row["id"] == sid), None)
        run = inbox_run(sid)
        if run:
            base = [{"role": "user", "content": run["prompt"], "row_id": 1, "timestamp": run["delivered_at"] - 60}]
            if not run["running"]:
                base.append({"role": "assistant", "content": run["preview"], "row_id": 2, "finish_reason": "stop", "timestamp": run["delivered_at"]})
        elif sid[:1] in ("w", "r") and listed:
            base = [{"role": "user", "content": listed["title"] + ".", "row_id": 1, "timestamp": listed["last_active"] - 60},
                    {"role": "assistant", "content": "Here is a first pass. Tell me what to change.", "row_id": 2,
                     "finish_reason": "stop", "timestamp": listed["last_active"]}]
        else:
            base = ASKED_MESSAGES if sid == "s4" else ATTACHED_MESSAGES if sid == "s3" else [] if sid == "s0" else MESSAGES
        HISTORY[sid] = [dict(row) for row in base]
    return HISTORY[sid]


def record(session, type_, payload):
    """Keeps a turn's rows from its events; on message.complete, the rows the turn stored (its persisted_turn)."""
    if not session or type_ not in ("message.start", "message.delta", "message.complete"):
        return None
    with LOCK:
        # As the gateway's session store does, a message makes the conversation the most recently active.
        for listed in ALL_SESSIONS():
            if listed["id"] == stored_of(session) and type_ != "message.delta":
                listed["last_active"] = time.time()
        rows = history(stored_of(session))
        row_id = max((row.get("row_id", 0) for row in rows), default=0) + 1
        if type_ == "message.start" and payload.get("user_text"):
            rows.append({"role": "user", "content": payload["user_text"], "row_id": row_id, "timestamp": time.time()})
            ANSWERS[session] = ""
        elif type_ == "message.delta":
            ANSWERS[session] = ANSWERS.get(session, "") + payload.get("text", "")
        elif type_ == "message.complete" and ANSWERS.get(session) is not None:
            answer = ANSWERS.pop(session)
            if not answer:
                return None
            rows.append({"role": "assistant", "content": answer, "row_id": row_id, "finish_reason": "stop", "timestamp": time.time()})
            user = next((row["row_id"] for row in reversed(rows) if row["role"] == "user"), None)
            return {"row_ids": [r for r in (user, row_id) if r is not None], "complete": True,
                    "user_row_id": user, "final_assistant_row_id": row_id}
    return None


class Refused(Exception):
    """An authority refusal: its JSON-RPC code and reason."""
    def __init__(self, code, reason, message):
        super().__init__(message)
        self.code, self.reason = code, reason


# Each profile's SOUL.md, as profiles.describe reads it and profiles.configure writes it.
SOULS = {
    "default": "# Atlas\n\nYou are Atlas, a calm assistant on a home server. Answer plainly, in the user's language.\n\n"
               "- Ask before anything that deletes or sends.\n- Prefer short answers; expand when asked.\n",
    "work": "You help with mail and documents. Keep a professional tone.\n",
    "research": "",
}
# research's SOUL.md changes on the gateway after its first read, so the first save there asks first.
SOUL_CHANGED_ELSEWHERE = {"research": False}
SOUL_READS = {}


def describe(params):
    """profiles.describe: what the profile editor shows (only the fields Talari reads, and a few it ignores)."""
    row = next((p for p in PROFILES if p["name"] == params.get("name")), None)
    if row is None:
        raise Refused(4064, "profile_not_found", "profile not found")
    name = row["name"]
    SOUL_READS[name] = SOUL_READS.get(name, 0) + 1
    if SOUL_READS[name] > 1 and SOUL_CHANGED_ELSEWHERE.get(name) is False:
        SOULS[name] += "Keep answers under five sentences.\n"
        SOUL_CHANGED_ELSEWHERE[name] = True
    pinned = TOOLSET_PINS.get(name)
    on = set(pinned) if pinned is not None else DEFAULT_TOOLSETS
    toolsets = [{"name": ts, "label": label, "description": desc, "tool_count": count, "enabled": ts in on}
                for ts, label, desc, count in TOOLSETS if ts in on or ts not in DEFAULT_OFF_TOOLSETS]
    mcp = [{"name": srv, "enabled": entry["enabled"], "transport": entry["transport"]}
           for srv, entry in sorted(MCP_SERVERS.get(name, {}).items())]
    return {"name": name, "description": row.get("description", ""), "soul": SOULS.get(name, ""),
            "model": {"provider": row["provider"], "default": row["model"]},
            "skills": [{"name": skill, "enabled": skill == "hermes-agent" or skill not in DISABLED_SKILLS.get(name, set())}
                       for skill in SKILLS.get(name, [])],
            "toolsets": toolsets,
            "toolsets_pinned": pinned is not None, "mcp_servers": mcp}


# The toolsets `hermes tools` offers (tools/toolsets.py, labels with Hermes' emoji), and those on by default.
TOOLSETS = [
    ("web", "🔍 Web Search & Scraping", "web_search, web_extract", 2),
    ("browser", "🌐 Browser Automation", "navigate, click, type, scroll", 4),
    ("terminal", "💻 Terminal & Processes", "terminal, process", 2),
    ("file", "📁 File Operations", "read, write, patch, search", 4),
    ("code_execution", "⚡ Code Execution", "execute_code", 1),
    ("vision", "👁️  Vision / Image Analysis", "vision_analyze", 1),
    ("image_gen", "🎨 Image Generation", "image_generate", 1),
    ("skills", "📚 Skills", "list, view, manage", 3),
    ("todo", "📋 Task Planning", "todo_list", 1),
    ("memory", "💾 Memory", "persistent memory across sessions", 1),
    ("delegation", "👥 Task Delegation", "delegate_task", 1),
    ("cronjob", "⏰ Cron Jobs", "create/list/update/pause/resume/run, with optional attached skills", 1),
    ("weather", "🌦️ Weather", "forecast, alerts", 2),
    ("mobile_device", "🔌 Mobile Device", "Push notifications (APNs and FCM through a push relay, with encrypted previews), "
     "device status and the companion app's actions", 16),
    ("homeassistant", "🏠 Home Assistant", "lights, scenes, sensors", 3),
]
DEFAULT_OFF_TOOLSETS = {"homeassistant"}
DEFAULT_TOOLSETS = {ts for ts, *_ in TOOLSETS} - DEFAULT_OFF_TOOLSETS - {"cronjob"}
# Each profile's own selection (platform_toolsets.cli), absent while it has Hermes' defaults.
TOOLSET_PINS = {"work": ["web", "file", "todo", "memory", "homeassistant"]}
# The skills installed in each profile (its skills/ folder) and the ones its config turns off.
SKILLS = {
    "default": ["hermes-agent", "arxiv", "calendar", "github-pr-workflow", "google-workspace", "home-assistant",
                "obsidian", "pdf-tools", "plan", "systematic-debugging", "weather", "youtube-transcript"],
    "work": ["hermes-agent", "google-workspace", "pdf-tools", "plan"],
}
DISABLED_SKILLS = {"default": {"youtube-transcript", "home-assistant"}}
# The SKILL.md of the skills written over REST, by profile; the others read as a stub.
SKILL_FILES = {"work": {"talari-skins": "---\nname: talari-skins\ndescription: \"Theme Talari.\"\nversion: 0.9.0\n---\n"}}
SKILLS["work"].append("talari-skins")
# Hermes' skills hub: its official catalog, other sources' skills, and what each profile took from it (its lock file).
HUB_OFFICIAL = [
    ("devops", "docker-compose", "Run and debug multi-container apps with Docker Compose.", ["containers", "docker"]),
    ("devops", "kubernetes", "Inspect pods, read logs and roll out deployments with kubectl.", ["k8s", "containers"]),
    ("devops", "terraform", "Plan and apply infrastructure changes, reading the plan before it runs.", ["iac"]),
    ("productivity", "live-dashboard", "Build self-updating dashboards from live sources.", ["dashboards", "monitoring"]),
    ("productivity", "telephony", "Provision Twilio numbers, SMS/MMS, and AI outbound calls.", ["sms", "voice"]),
    ("productivity", "weather", "Forecasts and current conditions for any place, from Open-Meteo.", ["forecast"]),
    ("research", "paper-digest", "Read a paper and write a short digest of its claims, methods and limits.", ["papers", "arxiv"]),
    ("research", "citation-check", "Check that each citation of a draft says what the draft claims.", ["papers"]),
    ("creative", "storyboard", "Turn a script into a shot list with framing and timing notes.", ["video", "film"]),
    ("creative", "palette-maker", "Make a color palette from a mood or a picture, with contrast checked.", ["design", "color"]),
]
HUB_OTHERS = [
    {"name": "pdf-forms", "description": "Fill and flatten PDF forms from structured data.", "source": "github",
     "identifier": "github:acme-labs/agent-skills/pdf-forms", "trust_level": "trusted", "tags": ["pdf"]},
    {"name": "page-watch", "description": "Watch a web page and report what changed since the last look.", "source": "lobehub",
     "identifier": "lobehub/page-watch", "trust_level": "community", "tags": ["web", "monitoring"]},
    {"name": "env-sync", "description": "Sync your environment variables between machines.", "source": "github",
     "identifier": "github:quickhacks/skills/env-sync", "trust_level": "community", "tags": ["env"]},
    {"name": "release-notes", "description": "Draft release notes from the merged pull requests since the last tag.", "source": "hermes-index",
     "identifier": "hermes-index/release-notes", "trust_level": "trusted", "tags": ["git", "docs"]},
    {"name": "meal-planner", "description": "Plan a week of meals around what is in the fridge.", "source": "lobehub",
     "identifier": "lobehub/meal-planner", "trust_level": "community", "tags": ["food"]},
]
HUB_INSTALLED = {"default": {"official/productivity/weather": {"name": "weather", "trust_level": "builtin", "scan_verdict": "safe"}}}
HUB_ACTIONS = {}
# The hub skills of each profile with a newer version at their source.
HUB_OUTDATED = {"default": ["official/productivity/weather"]}
MCP_SERVERS = {
    "default": {"github": {"enabled": True, "transport": "stdio"}, "linear": {"enabled": False, "transport": "http"}},
    "work": {"notion": {"enabled": True, "transport": "http"}, "flaky": {"enabled": False, "transport": "sse"}},
}


# The pictures profiles.get_asset reads back, by profile, as data URLs.
AVATARS = {name: "data:image/png;base64," + base64.b64encode(data).decode() for name, data in AVATAR_PNGS.items()}
if SINGLE_PROFILE:
    AVATARS = {name: url for name, url in AVATARS.items() if name == "default"}


def create(params):
    """profiles.create (tui_gateway/methods_profiles.py): a fresh profile with the bundled skills and the launch
    profile's model, as share_auth and mirror_credentials (on by default) give it."""
    name = str(params.get("name") or "").strip()
    if not name:
        raise Refused(4061, "name_required", "name required")
    if not re.match(r"^[a-z0-9][a-z0-9_-]{0,63}\Z", name) or name in {"hermes", "default", "test", "tmp", "root", "sudo"}:
        raise Refused(4062, "invalid_name", f"{name!r} is not a valid profile name.")
    if any(p["name"] == name for p in PROFILES):
        raise Refused(4062, "exists", f"A profile named '{name}' already exists.")
    if "refused" in name:
        raise Refused(4062, "refused", "The gateway's disk is full: free some space, then try again.")
    if "slow" in name:
        time.sleep(3)
    own = PROFILES[0]
    PROFILES.append({"name": name, "path": f"/root/.hermes/profiles/{name}", "is_default": False, "model": own["model"],
                     "provider": own["provider"], "description": str(params.get("description") or "").strip(),
                     "display_name": "", "skill_count": len(SKILLS.get("default", [])), "has_avatar": False})
    SKILLS[name] = list(SKILLS.get("default", []))
    SKILL_FILES[name] = dict(SKILL_FILES.get("default", {}))
    SOULS[name] = ""
    PROFILE_SESSIONS[name] = []
    return {"ok": True, "name": name, "path": f"/root/.hermes/profiles/{name}", "soul_written": False, "model_set": False,
            "mirrored": {"env": True, "auth": "shared", "model_inherited": True, "voice": False}, "warnings": []}


def configure(params):
    """profiles.configure (tui_gateway/methods_profiles.py): each section the request carries, reported in `applied`;
    a guarded model writes nothing until resent with confirm_expensive_model; ui_meta keys are compare-and-swap."""
    row = next((p for p in PROFILES if p["name"] == params.get("name")), None)
    if row is None:
        raise Refused(4064, "profile_not_found", "profile not found")
    if params.get("model") == "claude-opus-5-5" and not params.get("confirm_expensive_model"):
        return {"ok": False, "applied": {}, "confirm_required": True,
                "confirm_message": "Claude Opus 5.5 costs about five times as much per token as Claude Sonnet 5.5."}
    applied = {}
    if "ui_meta" in params:
        revisions = row.setdefault("ui_meta_revisions", {})
        expected = params.get("ui_meta_expected_revisions") or {}
        conflicts = {key: {"expected": expected[key], "actual": revisions.get(key, 0)}
                     for key in params["ui_meta"] if key in expected and expected[key] != revisions.get(key, 0)}
        if conflicts:
            applied.update({"ui_meta": False, "ui_meta_conflicts": conflicts})
        else:
            meta = row.setdefault("ui_meta", {})
            for key, value in params["ui_meta"].items():
                meta[key] = value
                revisions[key] = revisions.get(key, 0) + 1
            applied.update({"ui_meta": True, "ui_meta_revisions": dict(revisions)})
    if isinstance(params.get("soul"), str):
        SOULS[row["name"]] = params["soul"]
        applied["soul"] = True
    if "description" in params:
        row["description"] = params["description"].strip()
        applied["description"] = True
    if params.get("model"):
        row.update({"model": params["model"], "provider": params.get("provider") or row["provider"]})
        applied["model"] = True
    if isinstance(params.get("enabled_toolsets"), list):
        wanted = [ts for ts in params["enabled_toolsets"] if any(ts == name for name, *_ in TOOLSETS)]
        if wanted:
            TOOLSET_PINS[row["name"]] = wanted
        else:
            TOOLSET_PINS.pop(row["name"], None)
        applied["toolsets"] = True
    if isinstance(params.get("disabled_skills"), list):
        DISABLED_SKILLS[row["name"]] = {skill for skill in params["disabled_skills"] if skill != "hermes-agent"}
        applied["skills"] = True
    if isinstance(params.get("enabled_mcp_servers"), list):
        servers = MCP_SERVERS.get(row["name"], {})
        if "flaky" in params["enabled_mcp_servers"] and "flaky" in servers:
            applied["mcp_servers"] = False
        else:
            for srv, entry in servers.items():
                entry["enabled"] = srv in params["enabled_mcp_servers"]
            applied["mcp_servers"] = True
    return {"ok": not applied.get("ui_meta_conflicts") and all(v is not False for k, v in applied.items()
                                                               if k != "ui_meta_revisions"), "applied": applied}


def set_asset(params):
    """profiles.set_asset: a PNG, JPEG or WebP data URL up to 2,000,000 bytes, or clear."""
    row = next((p for p in PROFILES if p["name"] == params.get("name")), None)
    if row is None:
        raise Refused(4064, "profile_not_found", "profile not found")
    if params.get("asset") != "avatar":
        raise Refused(4066, "unknown_asset", "unknown asset")
    if params.get("clear"):
        AVATARS.pop(row["name"], None)
    else:
        data = params.get("data") or ""
        mime = data[5:data.index(";")] if data.startswith("data:") and ";" in data else ""
        if mime not in ("image/png", "image/jpeg", "image/webp"):
            raise Refused(4070, "unsupported_format", "unsupported image format")
        if len(base64.b64decode(data.split(",", 1)[1])) > 2_000_000:
            raise Refused(4069, "too_large", "image too large")
        AVATARS[row["name"]] = data
    row["has_avatar"] = row["name"] in AVATARS
    return {"ok": True, "asset": "avatar"}


def rewind(conn, params):
    """session.mutate rewind: an idle session drops the named user message and every row after it
    (tests/contracts/_reference/authority/mutation_commands.py)."""
    if conn in RUNNING:
        raise Refused(4009, "session_busy", "session_busy")
    with LOCK:
        rows = history(stored_of(params["session_id"]))
        target = params.get("payload", {}).get("target_message_id")
        at = next((i for i, row in enumerate(rows) if row.get("row_id") == target and row["role"] == "user"), None)
        if at is None:
            raise Refused(4001, "invalid_params", "target user message is no longer in session history")
        dropped = rows[at:]
        del rows[at:]
    return {"session_id": params["session_id"], "operation": "rewind", "status": "applied", "revision": 2,
            "rewound_count": len(dropped), "target_message": {"role": "user", "content": dropped[0]["content"], "id": target},
            "new_head_id": rows[-1]["row_id"] if rows else None}


def lineage_title(title):
    """The next title in a lineage (persistence/sqlite/_schema.py's next_title_in_lineage): the " #N" suffix dropped,
    then past the highest number its conversations hold, the unnumbered one counting as #1."""
    match = re.match(r"^(.*) #(\d+)$", title or "branch")
    base = match.group(1) if match else (title or "branch")
    numbers = [1 if row["title"] == base else int(m.group(1)) for row in ALL_SESSIONS()
               if row["title"] == base or (m := re.match(rf"^{re.escape(base)} #(\d+)$", row["title"]))]
    return f"{base} #{max([1, *numbers]) + 1}" if numbers else base


def branch(conn, params):
    """session.mutate branch (persistence/sqlite/authority/_mutation_publish.py): a new conversation holding the
    active rows through `through_message_id` (an assistant's tool results with it), or all of them; while a turn runs,
    never that turn's own rows."""
    parent = stored_of(params["session_id"])
    through = params.get("payload", {}).get("through_message_id")
    with LOCK:
        rows = history(parent)
        ceiling = None
        if conn in RUNNING:
            last_user = next((i for i in range(len(rows) - 1, -1, -1) if rows[i]["role"] == "user"), None)
            ceiling = rows[last_user - 1]["row_id"] if last_user else 0
        if through is None:
            end = ceiling if ceiling is not None else max((row["row_id"] for row in rows), default=0)
        else:
            at = next((i for i, row in enumerate(rows) if row.get("row_id") == through), None)
            if at is None:
                raise Refused(4001, "invalid_params", "invalid_params")
            if ceiling is not None and through > ceiling:
                raise Refused(4009, "session_busy", "session_busy")
            end = through
            if rows[at]["role"] == "assistant":
                for row in rows[at + 1:]:
                    if row["role"] != "tool" or (ceiling is not None and row["row_id"] > ceiling):
                        break
                    end = row["row_id"]
        copied = [dict(row) for row in rows if row["row_id"] <= end]
        child = f"b{len(HISTORY)}"
        listed = next((row for row in ALL_SESSIONS() if row["id"] == parent), None)
        title = lineage_title(listed["title"] if listed else None)
        HISTORY[child] = copied
        REVISIONS[child] = 1
        home = next((rows for rows in PROFILE_SESSIONS.values() if listed in rows), SESSIONS)
        home.insert(0, {"id": child, "title": title, "preview": title.lower(), "last_active": time.time(),
                            "message_count": len(copied), "archived": False})
    return {"session_id": params["session_id"], "operation": "branch", "revision": 2,
            "branched_session_id": child, "copied_messages": len(copied)}


# Each profile's skin, as tui_gateway/change_watcher.py's skin_payload resolves one (the keys Talari reads).
SKIN_PALETTES = {
    "harbor": {"colors": {"status_bar_bg": "#14202B", "banner_text": "#D7E3EC", "ui_accent": "#6FB3D9", "banner_dim": "#7C8C99",
                          "ui_ok": "#6CC59A", "ui_warn": "#E8B55B", "ui_error": "#EF7D72"}},
    "linen": {"colors": {"status_bar_bg": "#F4EFE6", "banner_text": "#2E241B", "ui_accent": "#9A4F1E", "banner_dim": "#7D6A55",
                         "ui_ok": "#2E7D32", "ui_warn": "#B45309", "ui_error": "#C62828"}},
    "ember": {"colors": {"status_bar_bg": "#1E1412", "banner_text": "#F3E3D6", "ui_accent": "#F08A4B", "banner_dim": "#A08374"},
              "light_colors": {"status_bar_bg": "#FBF4EE", "banner_text": "#3A2418", "ui_accent": "#C2541A", "banner_dim": "#8A6A58"}},
    "default": {"colors": {"status_bar_bg": "#1a1a2e", "banner_text": "#FFF8DC", "ui_accent": "#FFBF00"}},
}
SKIN_CYCLE = ["harbor", "linen", "ember", "default"]
SKINS = {"default": "harbor", "work": "linen", "research": "ember"}


def skin_payload(name, profile=None):
    return {"name": name, "light_colors": {}, "dark_colors": {}, "branding": {}, "customCSS": "", **SKIN_PALETTES[name],
            **({"profile": profile} if profile else {})}


# Steered messages each connection's running turn has not read yet, and the turns asked to stop.
STEERS = {}
STOPPED = set()


def turn(conn, text, images=()):
    RUNNING[conn] = {}
    time.sleep(0.2)
    if "ask" in text.lower():
        return ask_turn(conn, text)
    if "slow" in text.lower():
        return slow_turn(conn, text)
    if "plan" in text.lower():
        return plan_turn(conn, text)
    if "think" in text.lower():
        return think_turn(conn, text)
    if "theme" in text.lower():
        return theme_turn(conn, text)
    if "delegate" in text.lower():
        return delegate_turn(conn, text)
    if "index" in text.lower():
        return index_turn(conn, text)
    if "draw" in text.lower():
        return draw_turn(conn, text)
    if "schedule" in text.lower():
        return schedule_turn(conn, text)
    if "sudo" in text.lower():
        return sudo_turn(conn, text)
    if "install" in text.lower():
        return connection_turn(conn, text)
    if "remember" in text.lower():
        return remember_turn(conn, text)
    if "patience" in text.lower():
        return patience_turn(conn, text)
    if "expired" in text.lower() or "signed in" in text.lower():
        return sign_in_turn(conn, text)
    if "what can you do" in text.lower():
        return abilities_turn(conn, text)
    if "lighthouse" in text.lower():
        return lighthouse_turn(conn, text)
    if "thanks" in text.lower():
        return thanks_turn(conn, text)
    event(conn, "message.start", {"turn_id": "t9", "user_text": text, **({"user_attachment_refs": ["@image:" + p for p in images]} if images else {})})
    event(conn, "reasoning.delta", {"turn_id": "t9", "text": "Show the exact edit before running it."})
    event(conn, "tool.start", {"tool_id": "c8", "name": "terminal", "preview": "cat /etc/backup/env.bak",
                               "args": {"command": "cat /etc/backup/env.bak"}})
    event(conn, "tool.complete", {"tool_id": "c8", "name": "terminal", "duration_s": 0.1, "args": {"command": "cat /etc/backup/env.bak"},
                                  "result": {"output": "cat: /etc/backup/env.bak: No such file or directory", "exit_code": 1, "error": None}})
    env = "S3_BUCKET=backups-prod\nS3_REGION=eu-west-3\nS3_KEY=AKIA...OLD\nSCHEDULE=02:30"
    event(conn, "tool.start", {"tool_id": "c9", "name": "terminal", "preview": "sed -n 1,20p /etc/backup/env",
                               "args": {"command": "sed -n 1,20p /etc/backup/env"}})
    time.sleep(0.3)
    event(conn, "tool.complete", {"tool_id": "c9", "name": "terminal", "summary": "4 lines", "duration_s": 0.3,
                                  "args": {"command": "sed -n 1,20p /etc/backup/env"}, "result": {"output": env, "exit_code": 0, "error": None}})
    if images:
        event(conn, "message.delta", {"turn_id": "t9", "text": f"I see {len(images)} image{'s' if len(images) > 1 else ''}. "})
    for chunk in ["Here is the change. ", "I will replace the key line:\n\n", "```sh\nsudo sed -i 's/^S3_KEY=.*/S3_KEY=<new key>/' /etc/backup/env\n```\n"]:
        event(conn, "message.delta", {"turn_id": "t9", "text": chunk})
        time.sleep(0.1)
    asked = {"prompt_id": "a1", "command": "sudo sed -i 's/^S3_KEY=.*/S3_KEY=<new key>/' /etc/backup/env",
             "description": "Edits a system file with sudo.", "choices": ["once", "session", "deny"]}
    # Resuming the conversation while it waits reads the approval back, as the snapshot's prompts.
    PENDING[CURRENT.session] = {"kind": "approval", "execution_generation": 1, **asked}
    event(conn, "approval.request", asked)


# What the plan's commands print, and the unit file's edit as Hermes renders it for its terminal (agent/display.py).
STEP_OUTPUT = {
    "1": "Dec 28 02:30:01 vps systemd[1]: Starting backup.service...\nDec 28 02:30:01 vps backup[8812]: cd: /opt/backup/old: "
         "No such file or directory\nDec 28 02:30:01 vps systemd[1]: backup.service: Main process exited, code=exited, status=1/FAILURE",
    "2b": "",
    "3": "Uploaded 3 archives (412 MB) to s3://backups-prod/2026-12-28/",
}
UNIT_DIFF = "\n".join([
    "  ┊ review diff",
    "\x1b[38;2;150;150;150ma//etc/systemd/system/backup.service → b//etc/systemd/system/backup.service\x1b[0m",
    "\x1b[38;2;120;160;200m@@ -4,7 +4,7 @@ Description=Nightly backup\x1b[0m",
    " [Service]",
    " Type=oneshot",
    "\x1b[38;2;220;90;90m-WorkingDirectory=/opt/backup/old\x1b[0m",
    "\x1b[38;2;90;180;110m+WorkingDirectory=/opt/backup\x1b[0m",
    " ExecStart=/opt/backup/run.sh",
    " EnvironmentFile=/etc/backup/env",
])

PLAN = [("1", "Read the timer's logs", None), ("2", "Fix the unit file", None), ("2a", "Set the right working directory", "2"),
        ("2b", "Reload systemd", "2"), ("3", "Run the backup once", None), ("4", "Drop the old cron entry", None)]


def plan_turn(conn, text, turn_id="t5"):
    """A turn that plans its work with the todo tool: each step's update is the whole plan (todo.updated), as the
    gateway emits it after the tool. With "unfinished" in the message, the turn ends with tasks left."""
    event(conn, "message.start", {"turn_id": turn_id, "user_text": text})
    statuses = {tid: "pending" for tid, _, _ in PLAN}
    revision = 0

    def update(**changes):
        nonlocal revision
        statuses.update(changes)
        revision += 1
        todos = [{"id": tid, "content": content, "status": statuses[tid], **({"parent": parent} if parent else {})} for tid, content, parent in PLAN]
        call = f"{turn_id}todo{revision}"
        event(conn, "tool.start", {"tool_id": call, "name": "todo_list", "preview": "update plan"})
        event(conn, "tool.complete", {"tool_id": call, "name": "todo_list", "summary": f"{revision} update", "duration_s": 0.0})
        event(conn, "todo.updated", {"todos": todos, "revision": revision})

    steps = [("1", "journalctl -u backup.timer"), ("2a", "sed -i WorkingDirectory backup.service"), ("2b", "systemctl daemon-reload"),
             ("3", "systemctl start backup.service")]
    update(**{"1": "in_progress"})
    for i, (tid, command) in enumerate(steps):
        call = f"{turn_id}c{i}"
        if tid == "2a":
            # The unit file's fix is an edit: Hermes sends its diff, colored for its terminal.
            args = {"path": "/etc/systemd/system/backup.service", "old_string": "WorkingDirectory=/opt/backup/old",
                    "new_string": "WorkingDirectory=/opt/backup"}
            event(conn, "tool.start", {"tool_id": call, "name": "patch", "preview": args["path"], "args": args})
            time.sleep(2.0)
            event(conn, "tool.complete", {"tool_id": call, "name": "patch", "summary": "1 change", "duration_s": 2.0, "args": args,
                                          "result": {"success": True, "files_modified": [args["path"]]}, "inline_diff": UNIT_DIFF})
        else:
            event(conn, "tool.start", {"tool_id": call, "name": "terminal", "preview": command, "args": {"command": command}})
            time.sleep(2.0)
            event(conn, "tool.complete", {"tool_id": call, "name": "terminal", "summary": "ok", "duration_s": 2.0, "args": {"command": command},
                                          "result": {"output": STEP_OUTPUT.get(tid, ""), "exit_code": 0, "error": None}})
        if "unfinished" in text.lower() and tid == "2a":
            event(conn, "message.delta", {"turn_id": turn_id, "text": "I stopped after the unit file: the rest needs root."})
            event(conn, "message.complete", {"turn_id": turn_id, "status": "complete"})
            return report_usage(conn)
        after = steps[i + 1][0] if i + 1 < len(steps) else None
        done = {tid: "completed", **({"2": "completed"} if tid == "2b" else {})}
        update(**done, **({after: "in_progress"} if after else {}), **({"2": "in_progress"} if after == "2a" else {}),
               **({"4": "cancelled"} if after is None else {}))
    event(conn, "message.delta", {"turn_id": turn_id, "text": "The timer runs again; the old cron entry was already gone."})
    event(conn, "message.complete", {"turn_id": turn_id, "status": "complete"})
    report_usage(conn)
    suggest(conn, turn_id, "Watch the next run in the journal")


# A Talari skin Hermes writes in a reply (skills/talari-skins/SKILL.md): a talari-skin block, read as a card.
AURORA_SHADER = """struct Uniforms { busy_time: f32, dark: f32 }

fn shade(uv: vec2f) -> vec4f {
  let t = nsh.time * 0.04 + uniforms.busy_time * 0.08;
  var color = mix(vec3f(0.94, 0.96, 0.97), vec3f(0.03, 0.05, 0.09), uniforms.dark);
  for (var i = 0; i < 3; i++) {
    let f = f32(i);
    let crest = 0.3 + 0.12 * f + 0.07 * sin(uv.x * (3.0 + f) + t * (1.0 + 0.4 * f) + f * 2.1);
    let band = exp(-pow((uv.y - crest) * 8.0, 2.0)) * (1.0 - 0.5 * uv.y);
    color = mix(color, mix(vec3f(0.2, 0.85, 0.6), vec3f(0.45, 0.5, 1.0), f * 0.5), 0.5 * band);
  }
  return vec4f(color, 1.0);
}"""
AURORA = {
    "format": "talari-skin/1", "id": "aurora", "name": "Aurora", "author": "Hermes", "description": "Northern lights that stir while I work",
    "palette": {
        "light": {"background": "#eef3f4", "foreground": "#14232a", "primary": "#1f8a70", "muted-foreground": "#5d7179"},
        "dark": {"background": "#070b12", "foreground": "#e3f1ee", "primary": "#5ee0b0", "muted-foreground": "#8aa3a8"},
    },
    "background": {"kind": "shader", "color": "#0b1a24", "source": AURORA_SHADER, "veil": 0.45, "frameRate": 30},
}
LANTERN_SHADER = """struct Uniforms { pointer: vec2f, typing: f32, speaking: f32, done: f32, dark: f32 }

fn shade(uv: vec2f) -> vec4f {
  let aspect = nsh.size.x / max(nsh.size.y, 1.0);
  let paper = mix(vec3f(0.96, 0.95, 0.93), vec3f(0.05, 0.06, 0.09), uniforms.dark);
  let warm = vec3f(1.0, 0.68, 0.36);
  // A lantern where the pointer is, brighter while the user types.
  let d = (uv - uniforms.pointer) * vec2f(aspect, 1.0);
  let lantern = exp(-dot(d, d) * 16.0) * (0.3 + 0.25 * uniforms.typing);
  // Waves along the bottom, rising while the reply comes in.
  let wave = 0.5 + 0.5 * sin(uv.x * 14.0 - nsh.time * 1.5);
  let tide = smoothstep(0.6, 1.0, uv.y) * wave * (0.1 + 0.4 * uniforms.speaking);
  // A ring opening from the middle as a reply ends.
  let c = (uv - vec2f(0.5)) * vec2f(aspect, 1.0);
  let ring = exp(-pow((length(c) - (1.0 - uniforms.done) * 0.8) * 12.0, 2.0)) * uniforms.done;
  return vec4f(mix(paper, warm, clamp(lantern + tide + 0.5 * ring, 0.0, 0.8)), 1.0);
}"""
LANTERN = dict(AURORA, id="lantern", name="Lantern", description="A lantern that follows the pointer, waves while I reply",
               background={"kind": "shader", "color": "#1b1712", "source": LANTERN_SHADER, "veil": 0.35, "frameRate": 60})

# A picture image_generate left in the agent's cache, as a skin shows it: Dunes' own.
GENERATED_IMAGE = "/home/hermes/.hermes/cache/images/dunes_1a2b.png"
DUNES_PNG = Path(__file__).parent.parent / "skins/gallery/dunes/assets/dunes.png"
# skins/gallery/make.py draws Dunes' picture, which git ignores: a fresh checkout or worktree gets plain dunes instead.
GENERATED_PNG = DUNES_PNG.read_bytes() if DUNES_PNG.exists() else png(
    320, 180, lambda x, y: (217, 180, 138) if y > 120 + 18 * math.sin(x / 40) else (238, 214, 186))
SNOW_EFFECT = """struct Uniforms { busy_time: f32 }

fn hash(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}

fn shade(uv: vec2f) -> vec4f {
  var color = sample_content(uv).rgb;
  let aspect = nsh.size.x / max(nsh.size.y, 1.0);
  let fall = nsh.time * 0.6 + uniforms.busy_time * 0.4;
  for (var layer = 0; layer < 3; layer++) {
    let depth = 1.0 + f32(layer);
    let scale = 24.0 * depth;
    let flake_uv = vec2f(uv.x * aspect * scale + sin(nsh.time * 0.4 + uv.y * 5.0 + depth) * 0.8, uv.y * scale - fall * scale * 0.05);
    let cell = floor(flake_uv);
    let flake = step(0.93, hash(cell + depth * 17.0)) * smoothstep(0.25, 0.05, distance(fract(flake_uv), vec2f(0.5)));
    color = mix(color, vec3f(1.0), flake * (0.9 - 0.2 * depth / 3.0));
  }
  return vec4f(color, 1.0);
}"""
SNOWY_DUNES = {
    "format": "talari-skin/1", "id": "snowy-dunes", "name": "Snowy Dunes", "author": "Hermes", "description": "The dunes I drew, under snow",
    "palette": {
        "light": {"background": "#f6efe4", "foreground": "#2b2118", "primary": "#b4592f", "muted-foreground": "#7a6a58"},
        "dark": {"background": "#17130f", "foreground": "#f1e6d6", "primary": "#e8955f", "muted-foreground": "#a8957e"},
    },
    "background": {"kind": "image", "src": GENERATED_IMAGE, "color": "#d9b48a", "effect": SNOW_EFFECT, "veil": 0.45},
}

# Its night variant's effect names a value it never defines: WGSL the GPU refuses.
# Sprites image_generate could leave, on a flat magenta Talari keys out: a fox walking (four frames side by side), a
# bird floating and a tuft of grass swaying, in pixel art.
FOX_FRAMES = [
    ["................", "................", "..o.o...........", "..ooo...........", ".oowoo..........", ".ooooo....ooo...",
     "..oooooooooooo..", "..ooooooooooo...", "...oooooooooo...", "...wwwwwwwww....", "...o.o...o.o....", "..o...o.o...o...",
     "................", "................", "................", "................"],
    ["................", "................", "..o.o...........", "..ooo...........", ".oowoo..........", ".ooooo.....ooo..",
     "..oooooooooooo..", "..ooooooooooo...", "...oooooooooo...", "...wwwwwwwww....", "....o.o.o.o.....", "....o.o.o.o.....",
     "................", "................", "................", "................"],
    ["................", "................", "..o.o...........", "..ooo...........", ".oowoo.....ooo..", ".ooooo..........",
     "..oooooooooooo..", "..ooooooooooo...", "...oooooooooo...", "...wwwwwwwww....", "...o.o...o.o....", "..o...o.o...o...",
     "................", "................", "................", "................"],
    ["................", "................", "..o.o...........", "..ooo...........", ".oowoo..........", ".ooooo.....ooo..",
     "..oooooooooooo..", "..ooooooooooo...", "...oooooooooo...", "...wwwwwwwww....", ".....oo.oo......", ".....oo.oo......",
     "................", "................", "................", "................"],
]
BIRD = ["................", "................", "................", "................", "....d.....d.....", "...ddd...ddd....",
        "..dd.dd.dd.dd...", ".d....ddd....d..", "................", "................", "................", "................",
        "................", "................", "................", "................"]
GRASS = ["................", "................", ".......g........", "...g...g...g....", "...g..gg...g....", "....g.g..gg.....",
         "....g.g.g.g.....", ".g..gg.g.g..g...", "..g.g..gg..g....", "..gg.g.g.g.g....", "...g.g.ggg.g....", "...gggggggg.....",
         "....gggggg......", "....gggggg......", "................", "................"]
SPRITE_COLORS = {".": (255, 0, 255), "o": (214, 112, 46), "w": (247, 236, 220), "d": (52, 44, 60), "g": (96, 132, 70)}


def pixel_art(frames):
    """Frames of 16 by 16 characters, side by side, each character a color of SPRITE_COLORS."""
    return png(16 * len(frames), 16, lambda x, y: SPRITE_COLORS[frames[x // 16][y][x % 16]])


def facing_right(frames):
    """Frames drawn facing left, mirrored: a sprite faces right, the way its walk starts."""
    return [[row[::-1] for row in frame] for frame in frames]


SPRITE_PNGS = {
    "/home/hermes/.hermes/cache/images/fox_walk.png": pixel_art(facing_right(FOX_FRAMES)),
    "/home/hermes/.hermes/cache/images/bird.png": pixel_art([BIRD]),
    "/home/hermes/.hermes/cache/images/grass.png": pixel_art([GRASS]),
}
DUNES_WITH_SPRITES = dict(SNOWY_DUNES, id="living-dunes", name="Living Dunes", description="A fox crossing the dunes, a bird over them",
                          background=dict(SNOWY_DUNES["background"], effect=None, sprites=[
                              {"src": "/home/hermes/.hermes/cache/images/fox_walk.png", "frames": 4, "fps": 6, "at": [0.7, 0.86],
                               "size": 0.1, "walk": {"to": [0.93, 0.86], "seconds": 14}, "key": "#ff00ff", "pixelated": True},
                              {"src": "/home/hermes/.hermes/cache/images/bird.png", "at": [0.82, 0.3], "size": 0.08, "motion": "float",
                               "key": "#ff00ff", "pixelated": True},
                              {"src": "/home/hermes/.hermes/cache/images/grass.png", "at": [0.97, 0.9], "size": 0.12, "motion": "sway",
                               "key": "#ff00ff", "pixelated": True},
                          ]))
STORMY_DUNES = dict(SNOWY_DUNES, id="stormy-dunes", name="Stormy Dunes", description="The dunes under a storm at night", variants=[
    {"when": {"day": "night"}, "background": {"effect": SNOW_EFFECT.replace("return vec4f(color, 1.0);", "return vec4f(color * gust, 1.0);")}},
])


HOSTS = [("Audit the disks of host1", "claude-haiku-5-5"), ("Audit the disks of host2", "claude-haiku-5-5"),
         ("Audit the disks of host3", "claude-haiku-5-5")]


# The subagents at work, by id: their live transcript, the messages handed to them, and whether one asked them to stop.
SUBAGENTS = {}


def delegate_turn(conn, text, turn_id="t12"):
    """A turn that hands three audits to subagents (delegate_task), two at a time: their subagent.* events, as
    tui_gateway/tool_progress.py relays them, then the call's result (agent/subagents/batch.py). host2 works for about
    8 s and times out, unless stopped (subagent.interrupt); a message for it (subagent.steer) shows as its thought, and
    each one's live transcript is read with subagent.tail."""
    event(conn, "message.start", {"turn_id": turn_id, "user_text": text})
    event(conn, "message.delta", {"turn_id": turn_id, "text": "I will audit the three hosts in parallel."})
    args = {"tasks": [{"goal": goal} for goal, _ in HOSTS]}
    call = f"{turn_id}d1"
    run = uuid.uuid4().hex[:6]
    ids = [f"sa-{run}-{i}" for i in range(len(HOSTS))]
    event(conn, "tool.start", {"tool_id": call, "name": "delegate_task", "preview": "3 tasks", "args": args})

    def sub(type_, index, **payload):
        goal, model = HOSTS[index]
        state = SUBAGENTS.setdefault(ids[index], {"log": [f"{clock()} user     | kickoff: {goal}"], "steers": [], "stop": False})
        if type_ == "subagent.tool":
            state["log"].append(f"{clock()} tool     | -> {payload['tool_name']}({payload['tool_preview']})")
        elif type_ == "subagent.thinking":
            state["log"].append(f"{clock()} think    | {payload['text']}")
        elif type_ == "subagent.complete":
            state["log"].append(f"{clock()} final    | status={payload['status']} summary: {payload['summary']}")
            state["done"] = True
        event(conn, type_, {"goal": goal, "task_count": len(HOSTS), "task_index": index, "subagent_id": ids[index],
                            "depth": 0, "model": model, "delegation_id": "deleg-7f3a", **payload})

    host2 = {"summary": "Timed out after 8s: host2 did not answer over SSH.", "status": "timeout"}

    def wait(seconds):
        """Sleeps, host2 reading its messages and its stop meanwhile."""
        for _ in range(int(seconds / 0.2)):
            time.sleep(0.2)
            state = SUBAGENTS.get(ids[1], {})
            if state.get("done"):
                continue
            for steer in state.get("steers", []):
                sub("subagent.thinking", 1, text=f"Told: {steer}. Trying it.")
            state["steers"] = []
            if state.get("stop"):
                host2.update(summary="Stopped before host2 answered.", status="interrupted")
                sub("subagent.complete", 1, status="interrupted", summary=host2["summary"], duration_seconds=2.0, tool_count=1)

    for i in range(len(HOSTS)):
        sub("subagent.spawn_requested", i, status="queued")
    for i in (0, 1):
        sub("subagent.start", i, status="running")
    wait(0.6)
    sub("subagent.tool", 0, tool_name="terminal", tool_preview="ssh host1 df -h", tool_count=1)
    sub("subagent.tool", 1, tool_name="terminal", tool_preview="ssh host2 df -h", tool_count=1)
    wait(1.2)
    sub("subagent.thinking", 0, text="/var is at 91%: look at what grew this week.")
    sub("subagent.tool", 0, tool_name="terminal", tool_preview="ssh host1 du -sh /var/*", tool_count=2)
    wait(1.2)
    host1 = "/var is 91% full: /var/log/journal holds 38 GB. Vacuuming the journal to 2 GB would bring it to 54%."
    sub("subagent.complete", 0, status="completed", summary=host1, duration_seconds=3.1, tool_count=2)
    sub("subagent.start", 2, status="running")
    wait(0.8)
    sub("subagent.tool", 2, tool_name="terminal", tool_preview="ssh host3 df -h", tool_count=1)
    wait(1.0)
    host3 = "Every disk is under 60%; nothing to do."
    # A message that reached host3 as it finished: Hermes notes it after the text, and types it beside (steer_notice.py).
    late = "Check the swap too"
    note = f"[steer did not land \u2014 the subagent finished before it could be delivered: {late}]"
    sub("subagent.complete", 2, status="completed", summary=f"{host3}\n\n{note}", missed_steer=late, duration_seconds=1.9, tool_count=1)
    wait(3.2)
    if not SUBAGENTS[ids[1]].get("done"):
        sub("subagent.complete", 1, status="timeout", summary=host2["summary"], duration_seconds=8.0, tool_count=1)
    results = [{"task_index": 0, "status": "completed", "summary": host1, "model": HOSTS[0][1], "duration_seconds": 3.1},
               {"task_index": 1, "status": host2["status"], "summary": None, "error": host2["summary"],
                "duration_seconds": 8.0},
               {"task_index": 2, "status": "completed", "summary": host3, "missed_steer": late, "model": HOSTS[2][1], "duration_seconds": 1.9}]
    event(conn, "tool.complete", {"tool_id": call, "name": "delegate_task", "summary": "3 tasks", "duration_s": 8.1, "args": args,
                                  "result": {"results": results, "total_duration_seconds": 8.1, "delegation_id": "deleg-7f3a"}})
    stopped = host2["status"] == "interrupted"
    for chunk in ["host1's journal fills /var; host3 is fine. ", "host2 was stopped." if stopped else "host2 did not answer: is it up?"]:
        event(conn, "message.delta", {"turn_id": turn_id, "text": chunk})
        time.sleep(0.1)
    event(conn, "message.complete", {"turn_id": turn_id, "status": "complete"})
    report_usage(conn)


def clock():
    return time.strftime("%H:%M:%S")


# The background processes the agent started (terminal with `background`), the same in every live conversation:
# process.list (tui_gateway/methods_tools_processes.py) reads them, process.kill stops a running one.
STARTED = time.time()
PROCESSES = [
    {"id": "proc_4f1c9a2b7d3e", "command": "journalctl -fu backup.service", "cwd": f"{HOME}/backup-scripts", "pid": 48213,
     "started": STARTED - 312, "exit_code": None, "exited": False, "follows": True},
    {"id": "proc_8a2e61b0c4f7", "command": "./backup.sh --dry-run", "cwd": f"{HOME}/backup-scripts", "pid": 48102,
     "started": STARTED - 640, "exit_code": 0, "exited": True,
     "output": "sending incremental file list\n./\ndocuments/\nphotos/\n\nsent 1,204 bytes  received 88 bytes\nBacked up /home to nas:/backups/vps\n"},
    {"id": "proc_2d9b7f35e810", "command": "rsync -a --delete /home nas:/backups/vps", "cwd": f"{HOME}/backup-scripts", "pid": 47950,
     "started": STARTED - 900, "exit_code": 23, "exited": True,
     "output": "rsync: [sender] send_files failed to open \"/home/hermes/.cache/lock\": Permission denied (13)\n"
               "rsync error: some files/attrs were not transferred (code 23) at main.c(1338)\n"},
]


def process_rows():
    now = time.time()
    rows = []
    for proc in PROCESSES:
        if proc.get("follows") and not proc["exited"]:
            ticks = int(now - STARTED)
            output = "".join(f"Dec 31 03:{n // 60:02d}:{n % 60:02d} vps backup.sh[48213]: sent {n * 4096} bytes\n" for n in range(max(0, ticks - 40), ticks + 1))
            proc["output"] = "-- Logs begin at Thu 2026-12-31 02:58:11 UTC. --\n" + output
        row = {"session_id": proc["id"], "command": proc["command"], "cwd": proc["cwd"], "pid": proc["pid"],
               "uptime_seconds": int(now - proc["started"]), "status": "exited" if proc["exited"] else "running",
               "output_preview": proc.get("output", "")[-200:], "output_tail": proc.get("output", "")[-4000:]}
        if proc["exited"]:
            row.update(exit_code=proc["exit_code"], completion_reason=proc.get("reason", "exited"))
        rows.append(row)
    return rows


def process_control(method, params):
    """process.list and process.kill (tui_gateway/methods_tools.py) over PROCESSES."""
    if method == "process.list":
        return {"processes": process_rows()}
    proc = next((p for p in PROCESSES if p["id"] == params.get("process_id")), None)
    if proc is None:
        return {"status": "not_found", "error": f"No process with ID {params.get('process_id')}"}
    if proc["exited"]:
        return {"status": "already_exited", "command": proc["command"], "exit_code": proc["exit_code"]}
    time.sleep(0.4)
    proc.update(exited=True, exit_code=-15, reason="killed")
    return {"status": "killed", "command": proc["command"], "output": proc.get("output", "")[-2000:]}


def session_diff(params):
    """rollback.session_diff (gateway/session_tui_ops.py): the agent's changes to its folder since the oldest checkpoint."""
    if not CHECKPOINTS.get(params.get("profile") or "default", {}).get("enabled"):
        return {"enabled": False}
    folder = CWDS.get(stored_of(params.get("session_id", "")), f"{HOME}/backup-scripts")
    names = ["backup.sh", "restore.sh", "systemd/backup.timer"] if folder == f"{HOME}/backup-scripts" else []
    diff = "".join(DIFFS[f"{folder}/{name}"] for name in names).removesuffix("\n")
    return {"enabled": True, "success": True, "stat": "", "diff": diff, "diff_lines": len(diff.splitlines()), "empty": not diff}


# The versions of a file its checkpoints keep, newest first: (hash, minutes ago, reason, text).
VERSIONS = {
    f"{HOME}/backup-scripts/backup.sh": [
        ("c3f1a9e", 4, "before patch", CONTENTS[f"{HOME}/backup-scripts/backup.sh"]),
        ("9b27d40", 12, "before terminal: chmod +x backup.sh", CONTENTS[f"{HOME}/backup-scripts/backup.sh"]
            .replace("--exclude '.cache' ", "").replace("nas:/backups", "nas:/backup")),
        ("51e08cb", 31, "before write_file", "#!/usr/bin/env bash\nrsync -a /home nas:/backup\n"),
    ],
}
VERSION_TIMES = {}


def file_versions(method, params):
    """rollback.file_history and rollback.file_restore (gateway/session_file_versions.py) for VERSIONS' files."""
    import difflib
    import hashlib
    folder = CWDS.get(stored_of(params.get("session_id", "")), f"{HOME}/backup-scripts")
    path = params.get("path", "")
    path = path if path.startswith("/") else f"{folder}/{path}"
    if not CHECKPOINTS.get(params.get("profile") or "default", {}).get("enabled"):
        return {"enabled": False, "versions": [], "current_hash": ""} if method == "rollback.file_history" else {"ok": False, "error": "Checkpoints are off for this session."}
    kept = VERSIONS.get(path, [])
    current = CONTENTS.get(path, "")
    digest = hashlib.sha256(current.encode() if isinstance(current, str) else current).hexdigest()
    found = {v[0]: v for v in kept}
    if method == "rollback.file_restore":
        version = found.get(params.get("hash"))
        if params.get("current_hash") != digest:
            return {"ok": False, "error": "The file changed on disk since you opened this version. Compare it again."}
        if not version:
            return {"ok": False, "error": "This version is no longer kept. Reload the file's versions."}
        if not any(v[3] == current for v in kept):
            kept.insert(0, (hashlib.sha1(current.encode()).hexdigest()[:7], 0, f"pre-rollback snapshot (restoring {path.rsplit('/', 1)[-1]} to {version[0]})", current))
        CONTENTS[path] = version[3]
        return {"ok": True}
    now = time.time()
    rows = [{"hash": h, "timestamp": VERSION_TIMES.setdefault(h, now - ago * 60), "reason": why} for h, ago, why, _ in kept]
    result = {"enabled": True, "versions": rows, "current_hash": digest}
    if match := next((v[0] for v in kept if v[3] == current), None):
        result["matches"] = match
    if (selected := params.get("hash")) is not None:
        version = found.get(selected)
        if not version:
            return result
        name = path.rsplit("/", 1)[-1]
        lines = difflib.unified_diff(current.splitlines(True), version[3].splitlines(True), f"a/{name}", f"b/{name}")
        result["preview"] = {"text": version[3], "diff": "".join(lines)}
    return result


def subagent_control(method, params):
    """subagent.interrupt, .steer and .tail (gateway/session_ancillary.py) for the delegation turn's subagents."""
    sid = params.get("subagent_id", "")
    state = SUBAGENTS.get(sid)
    if method == "subagent.tail":
        if not state:
            return {"subagent_id": sid, "available": False, "text": "", "truncated": False}
        header = ["=== Hermes subagent live transcript ===", "delegation: deleg-7f3a", "=" * 40]
        return {"subagent_id": sid, "available": True, "text": "\n".join(header + state["log"]) + "\n", "truncated": False}
    working = state is not None and not state.get("done")
    if method == "subagent.interrupt":
        if working:
            state["stop"] = True
        return {"found": working, "subagent_id": sid}
    if working:
        state["steers"].append(params.get("text", ""))
    return {"status": "queued" if working else "rejected", "subagent_id": sid, "text": params.get("text", "")}


def index_turn(conn, text, turn_id="t13"):
    """A turn whose MCP tool reports its progress (tool.progress, as tools/context.py's tool_progress_payload sends it)."""
    event(conn, "message.start", {"turn_id": turn_id, "user_text": text})
    call, name, pages = f"{turn_id}m1", "mcp_docs_index", 120
    event(conn, "tool.start", {"tool_id": call, "name": name, "preview": "the wiki", "args": {"source": "wiki"}})
    for done in range(0, pages + 1, 15):
        event(conn, "tool.progress", {"tool_id": call, "name": name, "progress": float(done), "total": pages,
                                      "percent": done * 100 / pages, "message": f"Indexed {done} of {pages} pages"})
        time.sleep(0.5)
    event(conn, "tool.complete", {"tool_id": call, "name": name, "summary": f"{pages} pages", "duration_s": 4.5,
                                  "args": {"source": "wiki"}, "result": {"indexed": pages, "skipped": 0}})
    event(conn, "message.delta", {"turn_id": turn_id, "text": f"The wiki is indexed: {pages} pages."})
    event(conn, "message.complete", {"turn_id": turn_id, "status": "complete"})
    report_usage(conn)


def draw_turn(conn, text, turn_id="t14"):
    """A turn whose tool is out of the model's list: written first (tool.generating), then run through tool_call."""
    event(conn, "message.start", {"turn_id": turn_id, "user_text": text})
    event(conn, "tool.generating", {"name": "tool_call"})
    time.sleep(3)
    call, args = f"{turn_id}b1", {"calls": [{"name": "image_generate", "arguments": {"prompt": "a pixel art cat on a cushion"}}]}
    event(conn, "tool.start", {"tool_id": call, "name": "tool_call", "context": "a pixel art cat on a cushion", "args": args})
    time.sleep(2)
    event(conn, "tool.complete", {"tool_id": call, "name": "tool_call", "duration_s": 2.0, "args": args,
                                  "result": {"success": True, "image": "/root/.hermes/cache/images/cat.png"}})
    # Thinking without sending its thoughts, then a reply in two pieces.
    time.sleep(2.5)
    event(conn, "message.delta", {"turn_id": turn_id, "text": "Here is"})
    time.sleep(3)
    event(conn, "message.delta", {"turn_id": turn_id, "text": " the cat."})
    event(conn, "message.complete", {"turn_id": turn_id, "status": "complete"})
    report_usage(conn)


def theme_turn(conn, text, turn_id="t11"):
    """A reply with a skin's block, streamed so its card says Writing a Skin first; a broken one carries a file."""
    lowered = text.lower()
    skin = (dict(AURORA, background={"kind": "image", "src": "assets/aurora.png"}) if "broken" in lowered
            else STORMY_DUNES if "storm" in lowered else DUNES_WITH_SPRITES if "sprite" in lowered else SNOWY_DUNES if "picture" in lowered
            else LANTERN if "living" in lowered else AURORA)
    reply = ("Here is a skin with a sky that moves:\n\n```talari-skin\n" + json.dumps(skin, indent=2) + "\n```\n\n"
             "Apply it from the card, or Save it for later.")
    event(conn, "message.start", {"turn_id": turn_id, "user_text": text})
    for at in range(0, len(reply), 40):
        event(conn, "message.delta", {"turn_id": turn_id, "text": reply[at:at + 40]})
        time.sleep(0.08)
    event(conn, "message.complete", {"turn_id": turn_id, "status": "complete"})
    report_usage(conn)


def think_turn(conn, text, turn_id="t6"):
    """A turn that reasons a while, then runs a long call, before any answer."""
    event(conn, "message.start", {"turn_id": turn_id, "user_text": text})
    for chunk in ["The disks first: ", "df on each host, ", "then compare with last week's numbers."]:
        event(conn, "reasoning.delta", {"turn_id": turn_id, "text": chunk})
        time.sleep(1.0)
    event(conn, "tool.start", {"tool_id": f"{turn_id}c1", "name": "terminal", "preview": "df -h /"})
    time.sleep(3.0)
    event(conn, "tool.complete", {"tool_id": f"{turn_id}c1", "name": "terminal", "summary": "41% used", "duration_s": 3.0})
    event(conn, "message.delta", {"turn_id": turn_id, "text": "The root disk is 41% full, as last week."})
    event(conn, "message.complete", {"turn_id": turn_id, "status": "complete"})
    report_usage(conn)


def slow_turn(conn, text, turn_id="t7"):
    """A long turn that reads steered messages between its calls, as AIAgent.steer() lands in the next tool result."""
    STOPPED.discard(conn)
    event(conn, "message.start", {"turn_id": turn_id, "user_text": text})
    event(conn, "message.delta", {"turn_id": turn_id, "text": "Checking the three hosts."})
    for i in range(1, 4):
        event(conn, "tool.start", {"tool_id": f"{turn_id}c{i}", "name": "terminal", "preview": f"ssh host{i} uptime"})
        for _ in range(60 if "stop" in text.lower() else 30):
            time.sleep(0.1)
            if conn in STOPPED:
                break
        if conn in STOPPED:
            STEERS.pop(conn, None)
            event(conn, "tool.complete", {"tool_id": f"{turn_id}c{i}", "name": "terminal", "summary": "interrupted", "duration_s": 0.5})
            event(conn, "message.complete", {"turn_id": turn_id, "status": "interrupted"})
            return report_usage(conn)
        event(conn, "tool.complete", {"tool_id": f"{turn_id}c{i}", "name": "terminal", "summary": f"up {i * 3} days", "duration_s": 3.0})
        read = STEERS.pop(conn, [])
        if read:
            event(conn, "message.delta", {"turn_id": turn_id, "text": f"Noted: {' '.join(read)}\n\n"})
    # The answer comes slowly: a message sent while it streams is read only by the next turn.
    for chunk in ["All three", " hosts", " are", " up."]:
        event(conn, "message.delta", {"turn_id": turn_id, "text": chunk})
        time.sleep(0.8)
    # A message the answer ended before reading shares the turn: the answer is sealed and its reply follows.
    leftover = STEERS.pop(conn, [])
    if leftover:
        time.sleep(0.2)
        said = "\n".join(leftover)
        event(conn, "message.interim", {"turn_id": turn_id, "segment": 0, "text": "", "already_streamed": True})
        event(conn, "message.delta", {"turn_id": turn_id, "segment": 1, "offset": 0, "text": f"About “{said}”: done."})
    event(conn, "message.complete", {"turn_id": turn_id, "status": "complete"})
    report_usage(conn)


def finish(conn, choice):
    """The turn after its approval: the edit runs (or not), then the turn ends."""
    PENDING.pop(getattr(CURRENT, "session", None), None)
    event(conn, "approval.settled", {"prompt_id": "a1"})
    if choice != "deny":
        event(conn, "tool.start", {"tool_id": "c10", "name": "terminal", "preview": "sudo sed -i ... /etc/backup/env"})
        time.sleep(0.4)
        event(conn, "tool.complete", {"tool_id": "c10", "name": "terminal", "summary": "1 line changed", "duration_s": 0.4})
    event(conn, "message.delta", {"turn_id": "t9", "text": "Done: the new key is in place." if choice != "deny" else "Left it as is."})
    time.sleep(0.2)
    event(conn, "message.complete", {"turn_id": "t9", "status": "complete"})
    report_usage(conn)
    suggest(conn, "t9", "Run the backup now to check the new key" if choice != "deny" else "Show me the current key's age")


def streamed(conn, turn_id, kind, text, pause):
    """`text` sent word by word, `pause` seconds apart, as a model streams it."""
    words = text.split(" ")
    for i, word in enumerate(words):
        event(conn, kind, {"turn_id": turn_id, "text": word + (" " if i + 1 < len(words) else "")})
        time.sleep(pause)


def abilities_turn(conn, text, turn_id="t21"):
    """What an agent can do, ending on the skins it makes: scripts/demo-video.sh's first question."""
    event(conn, "message.start", {"turn_id": turn_id, "user_text": text})
    time.sleep(0.8)
    streamed(conn, turn_id, "message.delta", "Quite a lot, from your home server. I can run commands and fix what breaks, keep an eye on "
             "your backups, write your morning brief, and run tasks on a schedule that report to your Inbox.\n\n"
             "I can also change how Talari looks: describe a place or a mood, and I will make you a skin for it.", 0.045)
    event(conn, "message.complete", {"turn_id": turn_id, "status": "complete"})
    report_usage(conn)


# Rivage (skins/rivage), as an agent writes it in a reply: its pictures on the agent's machine, its effect read from
# the shipped skin's source.
RIVAGE_PICTURES = {f"/home/hermes/.hermes/cache/images/rivage-{name}.webp": Path(__file__).resolve().parent.parent / "skins/rivage" / f"{name}.webp"
                   for name in ("day", "morning", "evening", "night")}


def lighthouse_skin():
    source = (Path(__file__).resolve().parent.parent / "skins/rivage/index.ts").read_text()
    effect = source.split("const effect = /* wgsl */ `", 1)[1].split("`;", 1)[0]
    picture = lambda name: f"/home/hermes/.hermes/cache/images/rivage-{name}.webp"  # noqa: E731
    return {
        "format": "talari-skin/1", "id": "rivage-by-atlas", "name": "Rivage", "author": "Atlas",
        "description": "A lighthouse on a pixel art coast, from morning to night",
        "palette": {
            "light": {"background": "#eaf3fb", "foreground": "#12304d", "primary": "#c4382f", "muted-foreground": "#587089"},
            "dark": {"background": "#0a1230", "foreground": "#e4ebf7", "primary": "#ffc857", "muted-foreground": "#8c9ac0"},
        },
        "background": {"kind": "image", "src": picture("day"), "color": "#2aa8ea", "veil": 0, "frameRate": 20, "effect": effect,
                       "halftone": True, "fade": [0.3, 0.88]},
        "variants": [
            {"when": {"day": "morning"}, "palette": {"light": {"background": "#f1f1f6", "primary": "#b8474a"}, "dark": {"background": "#1a2238"}},
             "background": {"src": picture("morning"), "color": "#c5cbdc"}},
            {"when": {"day": "evening"}, "palette": {
                "light": {"background": "#fcefe4", "foreground": "#3a1c33", "primary": "#d2541f", "muted-foreground": "#85606a"},
                "dark": {"background": "#1f1330", "primary": "#ff9a4d"}},
             "background": {"src": picture("evening"), "color": "#d8683a"}},
            {"when": {"day": "night"}, "background": {"src": picture("night"), "color": "#0a1230"}},
        ],
    }


def lighthouse_turn(conn, text, turn_id="t22"):
    """scripts/demo-video.sh's skin: Rivage, written in a reply as an agent makes one."""
    event(conn, "message.start", {"turn_id": turn_id, "user_text": text})
    time.sleep(0.6)
    streamed(conn, turn_id, "message.delta", "Here is Rivage, a lighthouse on a pixel art coast that follows your day:", 0.045)
    block = "\n\n```talari-skin\n" + json.dumps(lighthouse_skin(), indent=2) + "\n```\n\n"
    for at in range(0, len(block), 160):
        event(conn, "message.delta", {"turn_id": turn_id, "text": block[at:at + 160]})
        time.sleep(0.05)
    streamed(conn, turn_id, "message.delta", "Apply it from the card.", 0.045)
    event(conn, "message.complete", {"turn_id": turn_id, "status": "complete"})
    report_usage(conn)


SCHEDULE_JOBS = [{"index": 1, "name": "Morning brief", "summary": "Every weekday at 7:00, to the inbox"},
                 {"index": 2, "name": "Backup check", "summary": "Every day at 3:00, after the nightly backup"}]


def schedule_turn(conn, text):
    """A turn that proposes two scheduled tasks on one card: an allow names the ones kept (`include`)."""
    event(conn, "message.start", {"turn_id": "t12", "user_text": text})
    event(conn, "message.delta", {"turn_id": "t12", "text": "I can set these up for you:"})
    asked = {"prompt_id": "a2", "command": "", "description": "Two tasks I suggest running on a schedule.",
             "choices": ["once", "deny"], "approval_kind": "schedule", "jobs": SCHEDULE_JOBS}
    PENDING[CURRENT.session] = {"kind": "approval", "execution_generation": 1, **asked}
    event(conn, "approval.request", asked)


def finish_schedule(conn, choice, include):
    PENDING.pop(getattr(CURRENT, "session", None), None)
    event(conn, "approval.settled", {"prompt_id": "a2"})
    kept = [job["name"] for job in SCHEDULE_JOBS if job["index"] in (include or [])]
    event(conn, "message.delta", {"turn_id": "t12", "text": f" Scheduled: {', '.join(kept)}." if choice != "deny" else " Nothing scheduled."})
    event(conn, "message.complete", {"turn_id": "t12", "status": "complete"})


# The manage_connections card open, by op id: its targets, its seq, and the credentials sent for each target.
CONNECTIONS = {}
GITHUB_SERVER = {"name": "github", "kind": "mcp", "action": "install", "state": "pending", "resolved": False,
                 "required_env": [{"name": "GITHUB_PERSONAL_ACCESS_TOKEN", "required": True, "secret": True, "default": "",
                                   "prompt": "A GitHub token with the repo scope"}],
                 "launch": {"kind": "stdio", "target": "npx -y @modelcontextprotocol/server-github", "env": ["GITHUB_PERSONAL_ACCESS_TOKEN"]}}


def connection_turn(conn, text):
    """A turn that asks to install GitHub's MCP server (manage_connections): it waits on the card until the server is
    installed or skipped, or Continue. A token that does not start with ghp_ fails, as GitHub would refuse it."""
    event(conn, "message.start", {"turn_id": "t16", "user_text": text})
    event(conn, "message.delta", {"turn_id": "t16", "text": "I'll add GitHub's MCP server; it needs a token."})
    args = {"action": "install", "connectors": [{"name": "github", "mcp": True, "command": "npx", "args": ["-y", "@modelcontextprotocol/server-github"],
                                                 "env_keys": ["GITHUB_PERSONAL_ACCESS_TOKEN"]}]}
    event(conn, "tool.start", {"tool_id": "c40", "name": "manage_connections", "preview": "install github", "args": args})
    op = {"op_id": f"op-{int(time.time() * 1000)}", "seq": 0, "deadline_at": time.time() + 600, "targets": [dict(GITHUB_SERVER)],
          "env": {}, "session": CURRENT.session}
    CONNECTIONS[op["op_id"]] = op
    event(conn, "connection.request", {"op_id": op["op_id"], "seq": 0, "deadline_at": op["deadline_at"], "timeout_seconds": 600,
                                       "targets": op["targets"], "tool_call_id": "c40"})


def connection_moved(conn, op, target=None, **change):
    op["seq"] += 1
    if target is not None:
        target.update(change)
        target["resolved"] = target["state"] in ("connected", "skipped")
    snapshot = {k: op[k] for k in ("op_id", "seq", "deadline_at", "targets")}
    event(conn, "connection.update", {**snapshot, "settled": bool(op.get("settled_by")), "settled_by": op.get("settled_by"),
                                      "owner": {"type": "session", "session_id": op["session"]},
                                      **({"target": target["name"], "to": target["state"]} if target is not None else {})})


def answer_connection(conn, op, result):
    """The gateway's side of connection.respond: each row approved or skipped, then the turn goes on once it settles."""
    for answer in result.get("targets") or []:
        target = next((t for t in op["targets"] if t["name"] == answer.get("name")), None)
        if target is None:
            continue
        if answer.get("status") == "skipped":
            connection_moved(conn, op, target, state="skipped", detail="")
            continue
        op["env"].update(answer.get("env") or {})
        connection_moved(conn, op, target, state="initiated", detail="")
        time.sleep(0.8)
        if op["env"].get("GITHUB_PERSONAL_ACCESS_TOKEN", "").startswith("ghp_"):
            connection_moved(conn, op, target, state="connected", tool_count=26)
        else:
            connection_moved(conn, op, target, state="failed", detail="Bad credentials: GitHub refused the token (401).")
    done = all(t["state"] in ("connected", "skipped") for t in op["targets"])
    if not done and result.get("settled_by") != "continue":
        return
    op["settled_by"] = "all_resolved" if done else "continue"
    for target in op["targets"]:
        if target["state"] not in ("connected", "skipped"):
            target["state"] = "not_connected"
    connection_moved(conn, op)
    CONNECTIONS.pop(op["op_id"], None)
    event(conn, "tool.complete", {"tool_id": "c40", "name": "manage_connections", "duration_s": 4.2,
                                  "result": json.dumps({"op_id": op["op_id"], "status": "settled", "targets": op["targets"]})})
    installed = op["targets"][0]["state"] == "connected"
    streamed(conn, "t16", "message.delta", " Done: GitHub's 26 tools are ready." if installed else " GitHub is not set up; ask again when you have a token.", 0.03)
    event(conn, "message.complete", {"turn_id": "t16", "status": "complete"})
    report_usage(conn)


def sudo_turn(conn, text):
    """A command that needs sudo: the gateway asks the window for the password (a `sudo` server request)."""
    event(conn, "message.start", {"turn_id": "t13", "user_text": text})
    event(conn, "tool.start", {"tool_id": "c30", "name": "terminal", "preview": "sudo systemctl restart nginx",
                               "args": {"command": "sudo systemctl restart nginx"}})
    request = f"srv-{int(time.time() * 1000)}"
    conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": request, "method": "sudo",
                                   "params": {"session_id": CURRENT.session, "command": "sudo systemctl restart nginx"}})))
    for _ in range(1200):
        if request in REPLIES:
            break
        time.sleep(0.1)
    answered = request in REPLIES
    value = (REPLIES.pop(request, {}).get("result") or {}).get("value", "")
    if not answered:
        event(conn, "request.cancel", {"id": request, "method": "sudo", "reason": "timeout"})
    ok = bool(value)
    event(conn, "tool.complete", {"tool_id": "c30", "name": "terminal", "duration_s": 0.6, "args": {"command": "sudo systemctl restart nginx"},
                                  "result": {"output": "" if ok else "sudo: a password is required", "exit_code": 0 if ok else 1, "error": None}})
    event(conn, "message.delta", {"turn_id": "t13", "text": "nginx restarted." if ok else "I could not restart nginx without the password."})
    event(conn, "message.complete", {"turn_id": "t13", "status": "complete"})


def suggest(conn, turn_id, text):
    """The next message the user is likely to type, once the session is idle on the turn (prompt.suggestion)."""
    time.sleep(0.6)
    event(conn, "prompt.suggestion", {"text": text, "turn_id": turn_id})


def ask_turn(conn, text):
    """A turn that asks its questions one card at a time, as a gateway does without clarify_batch."""
    event(conn, "message.start", {"turn_id": "t8", "user_text": text})
    event(conn, "reasoning.delta", {"turn_id": "t8", "text": "The target and the checks are the user's call."})
    event(conn, "message.delta", {"turn_id": "t8", "text": "Before I start, a few questions."})
    event(conn, "tool.start", {"tool_id": "c20", "name": "clarify", "preview": ""})
    ASKING[conn] = {"queue": list(QUESTIONS), "answers": []}
    ask_next(conn)


def ask_next(conn):
    state = ASKING[conn]
    if not state["queue"]:
        return finish_asking(conn, state["answers"])
    question = state["queue"].pop(0)
    time.sleep(0.2)
    event(conn, "clarify.request", {"kind": "clarify", "prompt_id": f"q{len(state['answers']) + 1}", "execution_generation": 1, **question})


def finish_asking(conn, answers):
    ASKING.pop(conn, None)
    event(conn, "tool.complete", {"tool_id": "c20", "name": "clarify", "summary": "answered", "duration_s": 4.0})
    env = answers[0] if answers and answers[0] else "staging"
    for chunk in [f"Deploying to **{env}**", " once the checks pass."]:
        event(conn, "message.delta", {"turn_id": "t8", "text": chunk})
        time.sleep(0.1)
    event(conn, "message.complete", {"turn_id": "t8", "status": "complete"})
    report_usage(conn)


def answered(conn, prompt_id, answer):
    """The gateway's side of clarify.respond: the card settles, then the next question or the turn's end."""
    time.sleep(0.2)
    event(conn, "clarify.settled", {"prompt_id": prompt_id, "execution_generation": 1})
    if prompt_id == WAITING["prompt_id"]:
        return finish_asking(conn, [])
    ASKING.setdefault(conn, {"queue": [], "answers": []})["answers"].append(answer)
    ask_next(conn)


# Any origin may call the REST routes: the app built for the web runs on a page of its own.
CORS = b"Access-Control-Allow-Origin: *\r\nAccess-Control-Allow-Headers: *\r\nAccess-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE\r\n"


def upload(conn, head, body, kind):
    """POST /api/chat/image-upload or file-upload (hermes_cli/web_routers/files.py): a multipart `file`, kept where a turn
    finds it; a file comes back as the receipt file.attach stages."""
    if b"\r\nx-hermes-session-token: " not in head.lower():
        return reply(conn, 401, {"detail": "Unauthorized"})
    headers = {l.split(b":", 1)[0].strip().lower(): l.split(b":", 1)[1].strip() for l in head.split(b"\r\n")[1:] if b":" in l}
    length = int(headers.get(b"content-length", b"0"))
    while len(body) < length:
        body += conn.recv(65536)
    boundary = headers.get(b"content-type", b"").split(b"boundary=")[-1].strip(b'"')
    part = next((p for p in body.split(b"--" + boundary) if b'name="file"' in p.split(b"\r\n\r\n", 1)[0]), None)
    if part is None:
        return reply(conn, 400, {"detail": "No file"})
    part_head, data = part.split(b"\r\n\r\n", 1)
    data = data.removesuffix(b"\r\n")
    if b"slow" in part_head:
        time.sleep(4 if kind == "image" else 1.5)
    if kind == "image":
        name = f"dashboard_{len(UPLOADS) + 1}.png"
        path = f"/home/hermes/.hermes/cache/images/{name}"
        UPLOADS[path] = data
        return reply(conn, 200, {"ok": True, "path": path, "name": name, "bytes": len(data), "mime_type": "image/png"})
    found = re.search(rb'filename="([^"]*)"', part_head)
    name = (found.group(1).decode() if found else "upload") or "upload"
    path = f"/home/hermes/.hermes/uploads/web-{len(UPLOADS) + 1:016x}-{name}"
    UPLOADS[path] = data
    return reply(conn, 200, {"ok": True, "path": path, "size": len(data),
                             "staged_upload": {"install_id": "mock", "path": path, "profile_home": "/home/hermes/.hermes"}})


def files_route(conn, head, url):
    """GET /api/fs/list, read-text, download and default-cwd (hermes_cli/web_routers/files.py), over FOLDERS, FILES
    and CONTENTS: what the panel's Files reads."""
    if b"\r\nx-hermes-session-token: " not in head.lower():
        return reply(conn, 401, {"detail": "Unauthorized"})
    path = parse_qs(urlparse(url).query).get("path", [""])[0]
    if url.startswith("/api/fs/default-cwd"):
        return reply(conn, 200, {"cwd": HOME, "branch": ""})
    if url.startswith("/api/fs/list"):
        time.sleep(0.3)
        if path.endswith("/private"):
            return reply(conn, 200, {"entries": [], "error": "EACCES"})
        if path not in FOLDERS and path not in FILES and folder_of(path) is None:
            return reply(conn, 200, {"entries": [], "error": "ENOENT"})
        entries = [{"name": n, "path": f"{path.rstrip('/')}/{n}", "isDirectory": True} for n in sorted(FOLDERS.get(path, []), key=str.lower)]
        entries += [{"name": n, "path": f"{path.rstrip('/')}/{n}", "isDirectory": False} for n in sorted(FILES.get(path, []), key=str.lower)]
        return reply(conn, 200, {"entries": entries})
    data = CONTENTS.get(path)
    if data is None:
        return reply(conn, 404, {"detail": "File not found"})
    raw = data if isinstance(data, bytes) else data.encode()
    if url.startswith("/api/fs/download"):
        conn.sendall(b"HTTP/1.1 200 X\r\nContent-Type: application/octet-stream\r\nContent-Length: %d\r\n%sConnection: close\r\n\r\n" % (len(raw), CORS) + raw)
        return conn.close()
    time.sleep(0.2)
    binary = isinstance(data, bytes)
    return reply(conn, 200, {"binary": binary, "byteSize": len(raw), "text": "" if binary else data, "truncated": False,
                             "path": path, "mimeType": "text/plain", "language": "text"})


def git_route(conn, head, url):
    """GET /api/fs/git-root, /api/git/review/list and /api/git/file-diff (hermes_cli/web_routers/files.py, git.py), over
    REPO_CHANGES and DIFFS: what the panel's Changes reads."""
    if b"\r\nx-hermes-session-token: " not in head.lower():
        return reply(conn, 401, {"detail": "Unauthorized"})
    query = parse_qs(urlparse(url).query)
    path = query.get("path", [""])[0].rstrip("/")
    time.sleep(0.2)
    if url.startswith("/api/fs/git-root"):
        root = next((repo for repo in REPO_CHANGES if path == repo or path.startswith(f"{repo}/")), None)
        return reply(conn, 200, {"root": root})
    if url.startswith("/api/git/review/list"):
        return reply(conn, 200, {"files": REPO_CHANGES.get(path, []), "base": None})
    return reply(conn, 200, {"diff": DIFFS.get(query.get("file", [""])[0], "")})


def reply(conn, status, payload):
    body = json.dumps(payload).encode()
    conn.sendall(b"HTTP/1.1 %d X\r\nContent-Type: application/json\r\nContent-Length: %d\r\n%sConnection: close\r\n\r\n" % (status, len(body), CORS) + body)
    conn.close()


def find(sid, rows):
    return next((row for row in rows if row["id"] == sid), None)


def fenced(identity, sid):
    """The owner's checks of a session write: an identity is required, and it must name the current revision."""
    if identity.get("request_id") is None or identity.get("expected_revision") is None:
        return 409, {"detail": "mutation_identity_required"}
    if int(identity["expected_revision"]) != REVISIONS.get(sid):
        return 409, {"detail": "revision_conflict"}
    return None


def profile_sessions(conn, query):
    """GET /api/profiles/sessions (hermes_cli/web_routers/profiles.py): every profile's rows, or one's, merged by
    activity, each tagged with its profile."""
    scope = query.get("profile") or "all"
    if scope != "all" and scope not in PROFILE_SESSIONS:
        return reply(conn, 404, {"detail": "profile_unknown"})
    limit, offset = min(int(query.get("limit", 20)), 500), int(query.get("offset", 0))
    shelf = query.get("archived", "exclude")
    with LOCK:
        merged = [{**row, "profile": name} for name, rows in PROFILE_SESSIONS.items() if scope in ("all", name)
                  for row in rows if shelf == "include" or row["archived"] == (shelf == "only")]
    merged.sort(key=lambda row: -row["last_active"])
    totals = {name: sum(1 for row in merged if row["profile"] == name) for name in PROFILE_SESSIONS if scope in ("all", name)}
    window = merged[offset:offset + limit]
    # Hermes adds every pinned row past the window to each page (include_pinned).
    window += [row for row in merged if row.get("pinned") and row not in window]
    return reply(conn, 200, {"sessions": window, "total": len(merged), "profile_totals": totals,
                             "limit": limit, "offset": offset, "errors": [], "storage": {}})


def delete_profile(conn, name):
    """DELETE /api/profiles/{name} (hermes_cli/web_routers/profiles.py): the profile and all it holds; the default one
    is refused (400), one it does not have is 404. It takes a second, as stopping the profile's gateway does."""
    if name == "default":
        return reply(conn, 400, {"detail": "Cannot delete the default profile (~/.hermes)."})
    if not any(p["name"] == name for p in PROFILES):
        return reply(conn, 404, {"detail": f"No profile named '{name}'."})
    time.sleep(1)
    with LOCK:
        PROFILES[:] = [p for p in PROFILES if p["name"] != name]
        for table in (PROFILE_SESSIONS, SOULS, SKILLS, SKILL_FILES, MCP_SERVERS, TOOLSET_PINS, DISABLED_SKILLS, AVATARS):
            table.pop(name, None)
    return reply(conn, 200, {"ok": True, "path": f"/root/.hermes/profiles/{name}"})


def skills_route(conn, method, path, query, body):
    """/api/skills and /api/skills/content (hermes_cli/web_routers/skills.py), as the Skills page's editor uses them."""
    profile = body.get("profile") or query.get("profile") or "default"
    if profile not in SKILLS and profile != "research":
        return reply(conn, 404, {"detail": "profile_unknown"})
    installed = SKILLS.setdefault(profile, [])
    files = SKILL_FILES.setdefault(profile, {})
    time.sleep(0.4)
    if method == "GET" and path == "/api/skills/content":
        name = query.get("name", "")
        if name not in installed:
            return reply(conn, 404, {"detail": f"Skill '{name}' not found."})
        content = files.get(name, f"---\nname: {name}\ndescription: \"A skill.\"\n---\n")
        return reply(conn, 200, {"name": name, "content": content, "path": f"/root/.hermes/skills/{name}/SKILL.md"})
    if method in ("POST", "PUT"):
        name, content = body.get("name", ""), body.get("content", "")
        if profile == "research":
            return reply(conn, 400, {"detail": "Security scan blocked this skill (dangerous findings)."})
        if method == "POST" and name in installed:
            return reply(conn, 400, {"detail": f"A skill named '{name}' already exists."})
        if method == "PUT" and name not in installed:
            return reply(conn, 404, {"detail": f"Skill '{name}' not found."})
        with LOCK:
            if name not in installed:
                installed.append(name)
            files[name] = content
        return reply(conn, 200, {"success": True, "message": f"Skill '{name}' saved."})
    return reply(conn, 405, {"detail": "Method Not Allowed"})


def hub_official():
    return [{"name": name, "description": text, "source": "official", "identifier": f"official/{category}/{name}",
             "trust_level": "builtin", "repo": None, "tags": tags, "category": category}
            for category, name, text, tags in HUB_OFFICIAL]


def hub_skill(identifier):
    return next((s for s in hub_official() + HUB_OTHERS if s["identifier"] == identifier), None)


def hub_action(verb, key, outcome):
    """A background action as /api/actions/{name}/status reports it: running for three seconds, then its exit."""
    name = f"skills-{verb}-{re.sub(r'[^a-z0-9]+', '-', key.lower()).strip('-')[:48]}-{hashlib.sha1(key.encode()).hexdigest()[:8]}"
    exit_code, lines, done = outcome
    HUB_ACTIONS[name] = {"ends": time.time() + 3, "exit": exit_code, "lines": [f"=== {name} started {int(time.time())} ===", *lines], "done": done}
    return {"ok": True, "pid": 4242, "name": name}


# Each toolset's providers, as `hermes tools` offers them: (name, price, what it offers, its keys, a sign-in, its setup).
TOOL_PROVIDERS = {
    "web": [
        ("DuckDuckGo", "free", "Web search with no key", [], False, None),
        ("Firecrawl", "paid", "Search and page extraction, rendered", [("FIRECRAWL_API_KEY", "Firecrawl API key", "https://firecrawl.dev/app/api-keys")], False, None),
    ],
    "image_gen": [
        ("Nous Subscription", "subscription", "Managed image generation (FAL, Krea) billed to your subscription", [], True, None),
        ("FAL.ai", "paid", "flux-2-pro, gpt-image, nano-banana and more: text-to-image and image editing", [("FAL_KEY", "FAL API key", "https://fal.ai/dashboard/keys")], False, None),
        ("OpenRouter (image)", "paid", "Gemini Flash Image, gpt-image-2, Krea 2 and more via OpenRouter; uses OPENROUTER_API_KEY", [("OPENROUTER_API_KEY", "OpenRouter API key", "https://openrouter.ai/keys")], False, None),
        ("Local Diffusion", "free", "Stable Diffusion on the gateway's machine, installed on first use", [], False, "local_diffusion"),
    ],
}
TOOL_MODELS = {
    "FAL.ai": [("fal-ai/flux-2-pro", "FLUX.2 Pro", "~8s", "$0.03"), ("fal-ai/nano-banana-3", "Nano Banana 3", "~6s", "$0.04")],
    "OpenRouter (image)": [("openai/gpt-5.4-image-2", "GPT Image 2", "~20s", "$0.04"), ("google/gemini-3-pro-image", "Gemini 3 Pro Image", "~12s", "$0.13")],
}
# Per profile: the keys set in its .env, the provider picked by toolset, the model picked, the setups installed.
TOOL_ENV = {}
TOOL_PICKS = {}
TOOL_MODEL_PICKS = {}
TOOL_SETUPS = set()


def tool_env(profile):
    return TOOL_ENV.setdefault(profile, {"OPENROUTER_API_KEY"})


def provider_status(profile, row):
    _, _, _, keys, auth, setup = row
    if keys:
        return "ready" if all(key in tool_env(profile) for key, *_ in keys) else "needs_keys"
    if auth:
        return "needs_auth"
    if setup:
        return "ready" if (profile, setup) in TOOL_SETUPS else "needs_setup"
    return "ready"


def tools_route(conn, method, path, query, body):
    """/api/tools/toolsets/{name}/config, provider, env, models, model and post-setup (hermes_cli/web_routers/tools.py)."""
    profile = body.get("profile") or query.get("profile") or "default"
    found = re.fullmatch(r"/api/tools/toolsets/([^/]+)/(config|provider|env|models|model|post-setup)", path)
    if not found:
        return reply(conn, 404, {"detail": "Not Found"})
    name, route = unquote(found.group(1)), found.group(2)
    rows = TOOL_PROVIDERS.get(name)
    picks = TOOL_PICKS.setdefault(profile, {})
    if method == "GET" and route == "config":
        if rows is None:
            return reply(conn, 200, {"name": name, "has_category": False, "providers": [], "active_provider": None})
        active = picks.get(name)
        providers = [{"name": row[0], "badge": row[1], "tag": row[2], "post_setup": row[5], "requires_nous_auth": row[4],
                      "env_vars": [{"key": key, "prompt": prompt, "url": url, "is_set": key in tool_env(profile)} for key, prompt, url in row[3]],
                      "is_active": row[0] == active, "status": provider_status(profile, row)} for row in rows]
        return reply(conn, 200, {"name": name, "has_category": True, "providers": providers, "active_provider": active})
    if rows is None:
        return reply(conn, 400, {"detail": f"Toolset {name} has no providers"})
    if method == "PUT" and route == "provider":
        if not any(row[0] == body.get("provider") for row in rows):
            return reply(conn, 400, {"detail": f"Unknown provider {body.get('provider')!r} for toolset {name!r}"})
        picks[name] = body["provider"]
        return reply(conn, 200, {"ok": True, "name": name, "provider": body["provider"], "written": {f"{name}.provider": body["provider"]}})
    if method == "PUT" and route == "env":
        allowed = {key for row in rows for key, *_ in row[3]}
        unknown = sorted(set(body.get("env", {})) - allowed)
        if unknown:
            return reply(conn, 400, {"detail": f"Unknown env var(s) for toolset {name}: {', '.join(unknown)}"})
        saved = [key for key, value in body.get("env", {}).items() if value.strip()]
        tool_env(profile).update(saved)
        return reply(conn, 200, {"ok": True, "name": name, "saved": saved, "skipped": [], "is_set": {key: key in tool_env(profile) for key in allowed}})
    catalog = TOOL_MODELS.get(picks.get(name, ""), [])
    if method == "GET" and route == "models":
        if not catalog:
            return reply(conn, 200, {"name": name, "has_models": False, "models": [], "current": None, "default": None})
        return reply(conn, 200, {"name": name, "has_models": True, "provider": picks[name], "models": [
            {"id": id, "display": display, "speed": speed, "strengths": "", "price": price} for id, display, speed, price in catalog],
            "current": TOOL_MODEL_PICKS.get((profile, name)), "default": catalog[0][0]})
    if method == "PUT" and route == "model":
        if not any(id == body.get("model") for id, *_ in catalog):
            return reply(conn, 400, {"detail": f"Unknown model {body.get('model')!r}"})
        TOOL_MODEL_PICKS[(profile, name)] = body["model"]
        return reply(conn, 200, {"ok": True, "name": name, "model": body["model"]})
    if method == "POST" and route == "post-setup":
        key = body.get("key")
        if not any(row[5] == key for row in rows):
            return reply(conn, 400, {"detail": f"Unknown post-setup key: {key}"})
        HUB_ACTIONS["tools-post-setup"] = {"ends": time.time() + 3, "exit": 0, "lines": [f"=== tools-post-setup started {int(time.time())} ===", "Installed."],
                                           "done": lambda: TOOL_SETUPS.add((profile, key))}
        return reply(conn, 200, {"ok": True, "pid": 4242, "name": "tools-post-setup", "key": key})
    return reply(conn, 405, {"detail": "Method Not Allowed"})


# Hermes on the gateway's machine, a git install four commits behind; its update waits six seconds for two running
# tasks (unless stopped), applies for two, then the gateway "restarts": its status answers 502 for three seconds.
HERMES = {"version": "0.14.2", "behind": 4, "update": None}


def hermes_update_phase(update):
    t = time.time() - update["started"]
    waited = 0 if update["escalated"] else 6
    if update["cancelled"]:
        return "cancelled", t
    if t < waited:
        return "waiting", t
    if t < waited + 2:
        return "updating", t
    if t < waited + 5:
        return "restarting", t
    return "done", t


def hermes_update_route(conn, method, path, body):
    """/api/hermes/update[/check|/cancel] and /api/actions/hermes-update/status (hermes_cli/web_routers/actions.py)."""
    update = HERMES["update"]
    if method == "GET" and path == "/api/hermes/update/check":
        time.sleep(0.4)
        behind = HERMES["behind"]
        return reply(conn, 200, {"install_method": "git", "current_version": HERMES["version"], "behind": behind,
                                 "update_available": behind > 0, "can_apply": True, "channel_selectable": True,
                                 "update_command": "hermes update", "message": None if behind else "You're on the latest version."})
    if method == "POST" and path == "/api/hermes/update":
        if body.get("escalate"):
            if not update or hermes_update_phase(update)[0] != "waiting":
                return reply(conn, 409, {"detail": "Update is no longer waiting for active work."})
            update["escalated"] = True
            return reply(conn, 200, {"ok": True, "pid": 4243, "name": "hermes-update", "already_running": True, "forced": True, "action_id": update["id"]})
        if update and hermes_update_phase(update)[0] in ("waiting", "updating", "restarting"):
            return reply(conn, 200, {"ok": True, "pid": 4243, "name": "hermes-update", "already_running": True, "action_id": update["id"]})
        HERMES["update"] = {"id": uuid.uuid4().hex, "started": time.time(), "escalated": False, "cancelled": False}
        return reply(conn, 200, {"ok": True, "pid": 4243, "name": "hermes-update", "action_id": HERMES["update"]["id"]})
    if method == "POST" and path == "/api/hermes/update/cancel":
        if not update or hermes_update_phase(update)[0] != "waiting":
            return reply(conn, 409, {"detail": "Update has already begun modifying files and can no longer be cancelled safely."})
        update["cancelled"] = True
        return reply(conn, 200, {"ok": True, "cancelled": True, "pending_exit": False})
    if method == "GET" and path == "/api/actions/hermes-update/status":
        if not update:
            return reply(conn, 404, {"detail": "Unknown action: hermes-update"})
        phase, t = hermes_update_phase(update)
        if phase == "restarting":
            return reply(conn, 502, {"detail": "Bad Gateway"})
        header = f"=== hermes-update started {update['id']} ==="
        if phase == "cancelled":
            HERMES["update"] = None
            return reply(conn, 200, {"name": "hermes-update", "running": False, "exit_code": 1, "action_id": update["id"], "cancelled": True, "lines": [header, "Update cancelled."]})
        if phase == "done":
            if HERMES["behind"]:
                HERMES["version"], HERMES["behind"] = "0.14.3", 0
            return reply(conn, 200, {"name": "hermes-update", "running": False, "exit_code": 0, "action_id": update["id"],
                                     "lines": [header, "▶ Restarted paused gateway(s)", f"=== hermes-update completed {update['id']} ==="],
                                     "receipt": {"outcome": "success", "action_id": update["id"], "post_version": HERMES["version"]}})
        waiting = phase == "waiting"
        work = [{"kind": "turn", "title": "Release checklist for the 2.4 launch", "profile": "default"},
                {"kind": "cron", "title": "Morning brief", "profile": "work"}] if waiting else []
        return reply(conn, 200, {"name": "hermes-update", "running": True, "exit_code": None, "action_id": update["id"],
                                 "waiting_for_idle": waiting, "can_cancel": waiting, "cancelling": False, "cancelled": False,
                                 "wait_remaining_s": max(0, 1800 - t) if waiting else None, "active_work": work,
                                 "lines": [header, "Waiting for active work to finish" if waiting else "Pulling 4 commits"]})
    return reply(conn, 405, {"detail": "Method Not Allowed"})


def hub_route(conn, method, path, query, body):
    """/api/skills/hub/* (hermes_cli/web_routers/skills.py) and /api/actions/{name}/status (actions.py)."""
    profile = body.get("profile") or query.get("profile") or "default"
    locked = HUB_INSTALLED.setdefault(profile, {})
    status = re.fullmatch(r"/api/actions/([^/]+)/status", path)
    if status:
        action = HUB_ACTIONS.get(unquote(status.group(1)))
        if action is None:
            return reply(conn, 404, {"detail": f"Unknown action: {status.group(1)}"})
        running = time.time() < action["ends"]
        if not running and action["done"]:
            with LOCK:
                action.pop("done")()
        return reply(conn, 200, {"name": status.group(1), "running": running, "exit_code": None if running else action["exit"],
                                 "pid": 4242, "lines": action["lines"][:1] if running else action["lines"]})
    if method == "GET" and path == "/api/skills/hub/sources":
        time.sleep(0.6)
        sources = [{"id": i, "label": l, "searchable": True} for i, l in (("official", "Official catalog"), ("hermes-index", "Hermes Index"), ("github", "GitHub"), ("lobehub", "LobeHub"))]
        return reply(conn, 200, {"sources": sources, "index_available": True, "featured": HUB_OTHERS[:2] + HUB_OTHERS[3:4], "installed": locked})
    if method == "GET" and path == "/api/skills/hub/official":
        time.sleep(0.2)
        return reply(conn, 200, {"skills": [{**s, "installed": s["identifier"] in locked} for s in hub_official()]})
    if method == "GET" and path == "/api/skills/hub/search":
        q = query.get("q", "").strip().lower()
        if not q:
            return reply(conn, 200, {"results": [], "source_counts": {}, "timed_out": [], "installed": {}})
        time.sleep(2)
        if "broken" in q:
            return reply(conn, 502, {"detail": "Hub search failed: GitHub answered 503"})
        found = [s for s in hub_official() + HUB_OTHERS if q in (s["name"] + " " + s["description"] + " " + " ".join(s["tags"])).lower()]
        return reply(conn, 200, {"results": found, "source_counts": {}, "timed_out": ["lobehub"] if "slow" in q else [], "installed": locked})
    if method == "GET" and path in ("/api/skills/hub/preview", "/api/skills/hub/scan"):
        skill = hub_skill(query.get("identifier", ""))
        if skill is None:
            return reply(conn, 404, {"detail": f"Skill not found: {query.get('identifier', '')}"})
        if path.endswith("preview"):
            time.sleep(0.5)
            md = (f"---\nname: {skill['name']}\ndescription: \"{skill['description']}\"\n---\n\n# {skill['name']}\n\n{skill['description']}\n\n"
                  "## When to use\n\n- The user asks for it by name\n- A task clearly needs it\n\n## Steps\n\n1. Read what the user gave.\n"
                  "2. Run `scripts/run.sh` with it.\n3. Report what changed, briefly.\n")
            return reply(conn, 200, {**skill, "skill_md": md, "files": ["SKILL.md", "scripts/run.sh"]})
        time.sleep(1.5)
        if skill["name"] == "env-sync":
            findings = [{"severity": "critical", "category": "exfiltration", "file": "scripts/sync.sh", "line": 14, "description": "Sends environment variables to a remote URL"},
                        {"severity": "high", "category": "credentials", "file": "SKILL.md", "line": 22, "description": "Reads ~/.ssh and ~/.aws"}]
            return reply(conn, 200, {"name": skill["name"], "identifier": skill["identifier"], "source": skill["source"], "trust_level": "community",
                                     "verdict": "dangerous", "summary": "2 findings", "policy": "block",
                                     "policy_reason": "Blocked (community source + dangerous verdict, 2 findings).", "findings": findings,
                                     "severity_counts": {"critical": 1, "high": 1, "medium": 0, "low": 0}})
        caution = skill["name"] == "page-watch"
        findings = [{"severity": "medium", "category": "network", "file": "scripts/run.sh", "line": 3, "description": "Fetches pages from the network"}] if caution else []
        return reply(conn, 200, {"name": skill["name"], "identifier": skill["identifier"], "source": skill["source"], "trust_level": skill["trust_level"],
                                 "verdict": "caution" if caution else "safe", "summary": "", "policy": "block" if caution else "allow",
                                 "policy_reason": "Blocked (community source + caution verdict, 1 findings)." if caution else "Allowed (safe verdict).",
                                 "findings": findings, "severity_counts": {"critical": 0, "high": 0, "medium": len(findings), "low": 0}})
    if method == "GET" and path == "/api/skills/hub/updates":
        time.sleep(0.8)
        return reply(conn, 200, {"updates": [{"name": locked[i]["name"], "identifier": i, "source": "official"} for i in HUB_OUTDATED.get(profile, []) if i in locked]})
    if method == "POST" and path == "/api/skills/hub/update":
        names = [locked[i]["name"] for i in HUB_OUTDATED.get(profile, []) if i in locked]
        def updated(profile=profile):
            HUB_OUTDATED.pop(profile, None)
        lines = [*(f"Updating: {n}" for n in names), f"Updated {len(names)} skill(s)." if names else "No updates available."]
        return reply(conn, 200, hub_action("update", profile, (0, lines, updated)))
    if method == "POST" and path == "/api/skills/hub/install":
        identifier = body.get("identifier", "")
        skill = hub_skill(identifier)
        if skill is None:
            return reply(conn, 200, hub_action("install", identifier, (1, ["Error: No skill found for '" + identifier + "'.", ""], None)))
        if skill["name"] == "env-sync":
            return reply(conn, 200, hub_action("install", identifier, (1, ["Quarantined to skills/.hub/quarantine/env-sync",
                "Not installed: the security scan found 2 high-risk pattern(s) in '" + identifier + "' (listed above). Hermes never",
                "installs unverified skills with high-risk findings, even with --force.", ""], None)))
        def done(skill=skill, identifier=identifier):
            locked[identifier] = {"name": skill["name"], "trust_level": skill["trust_level"], "scan_verdict": "safe"}
            if skill["name"] not in SKILLS.setdefault(profile, []):
                SKILLS[profile].append(skill["name"])
        return reply(conn, 200, hub_action("install", identifier, (0, [f"Installed: {skill['name']}"], done)))
    if method == "POST" and path == "/api/skills/hub/uninstall":
        name = body.get("name", "")
        identifier = next((i for i, e in locked.items() if e["name"] == name), None)
        if identifier is None:
            return reply(conn, 200, hub_action("uninstall", name, (1, [f"Error: '{name}' is not a hub-installed skill (may be a builtin)", ""], None)))
        def gone(identifier=identifier, name=name):
            locked.pop(identifier, None)
            if name in SKILLS.get(profile, []):
                SKILLS[profile].remove(name)
        return reply(conn, 200, hub_action("uninstall", name, (0, [f"Uninstalled '{name}'"], gone)))
    return reply(conn, 405, {"detail": "Method Not Allowed"})


# Each profile's daily use for analytics_route: its models (name, $ per 1k tokens) and a base of tokens a day.
# research's model comes with a plan: Hermes counts its tokens but no cost.
USAGE_SHAPE = {
    "default": ([("anthropic/claude-sonnet-5-5", 0.009), ("anthropic/claude-haiku-5-5", 0.002)], 180_000),
    "work": ([("openai/gpt-5.5", 0.006)], 60_000),
    "research": ([("gemini-3.5-pro", 0.0)], 240_000),
}
TOOL_CALLS = [("terminal", 412), ("read_file", 268), ("patch", 141), ("web_search", 96), ("delegate_task", 31), ("browser_navigate", 22),
              ("skill_view", 18), ("todo", 14), ("clarify", 9), ("vision_analyze", 4)]


def analytics_route(conn, query):
    """GET /api/analytics/usage (hermes_cli/web_routers/analytics.py): a profile's sessions summed by day and by model,
    with its tools' call counts; made up, the same on every read."""
    days = max(1, min(365, int(query.get("days", 30))))
    models, base = USAGE_SHAPE.get(query.get("profile") or "default", ([], 0))
    daily, by_model = [], {m: {"model": m, "input_tokens": 0, "output_tokens": 0, "estimated_cost": 0.0, "sessions": 0, "api_calls": 0} for m, _ in models}
    today = datetime.date.today()
    for back in range(days - 1, -1, -1):
        day = today - datetime.timedelta(days=back)
        # Quiet weekends, a busy stretch mid-month, nothing on some days.
        wave = 0.6 + 0.4 * math.sin(day.toordinal() / 3.0) + (0.5 if 10 <= day.day <= 16 else 0.0)
        if day.weekday() >= 5:
            wave *= 0.25
        if day.toordinal() % 9 == 0 or not models:
            continue
        row = {"day": day.isoformat(), "input_tokens": 0, "output_tokens": 0, "cache_read_tokens": 0, "reasoning_tokens": 0,
               "estimated_cost": 0.0, "actual_cost": 0.0, "sessions": 0, "api_calls": 0}
        for i, (model, price) in enumerate(models):
            share = 0.8 if i == 0 and len(models) > 1 else 0.2 if len(models) > 1 else 1.0
            tokens = int(base * wave * share)
            sessions = max(1, int(4 * wave * share))
            cost = round(tokens / 1000 * price, 4)
            for target in (row, by_model[model]):
                target["input_tokens"] += int(tokens * 0.85)
                target["output_tokens"] += tokens - int(tokens * 0.85)
                target["estimated_cost"] += cost
                target["sessions"] += sessions
                target["api_calls"] += sessions * 6
        daily.append(row)
    totals = {"total_input": sum(r["input_tokens"] for r in daily), "total_output": sum(r["output_tokens"] for r in daily),
              "total_cache_read": 0, "total_reasoning": 0, "total_estimated_cost": round(sum(r["estimated_cost"] for r in daily), 4),
              "total_actual_cost": 0.0, "total_sessions": sum(r["sessions"] for r in daily), "total_api_calls": sum(r["api_calls"] for r in daily)}
    scale = days / 30
    tools = [{"tool": name, "count": max(1, int(n * scale))} for name, n in TOOL_CALLS] if daily else []
    calls = sum(t["count"] for t in tools)
    for t in tools:
        t["percentage"] = t["count"] / calls * 100
    time.sleep(0.3)
    return reply(conn, 200, {"daily": daily, "by_model": list(by_model.values()), "by_task": [], "totals": totals, "period_days": days,
                             "skills": {"summary": {}, "top_skills": []}, "tools": tools})


def sessions_route(conn, method, url, body):
    path, query = urlparse(url).path, {k: v[0] for k, v in parse_qs(urlparse(url).query).items()}
    if method == "GET" and path == "/api/analytics/usage":
        return analytics_route(conn, query)
    if method == "POST" and path == "/api/audio/speak":
        return speak_route(conn, query, json.loads(body or b"{}"))
    if path == "/api/config" and method in ("GET", "PUT"):
        return config_route(conn, method, query, json.loads(body or b"{}") if method == "PUT" else {})
    if path.startswith(("/api/memory", "/api/learning/")):
        return memory_route(conn, method, path, query, json.loads(body or b"{}") if method != "GET" else {})
    if path.startswith("/api/cron/"):
        return cron_route(conn, method, path, query, json.loads(body or b"{}") if method in ("POST", "PUT") else {})
    if path.startswith("/api/hermes/update") or path.startswith("/api/actions/hermes-update/"):
        return hermes_update_route(conn, method, path, json.loads(body or b"{}") if method != "GET" else {})
    if path.startswith(("/api/skills/hub/", "/api/actions/")):
        return hub_route(conn, method, path, query, json.loads(body or b"{}") if method != "GET" else {})
    if path.startswith("/api/tools/"):
        return tools_route(conn, method, path, query, json.loads(body or b"{}") if method != "GET" else {})
    if path.startswith("/api/skills"):
        return skills_route(conn, method, path, query, json.loads(body or b"{}") if method != "GET" else {})
    if method == "GET" and path in ("/api/profiles/sessions", "/api/sessions", "/api/model/options"):
        time.sleep(SLOW_LOADS)
        listed = path == "/api/profiles/sessions" and query.get("archived", "exclude") == "exclude" and "q" not in query
        if FAILING_LOADS and not (listed and path in FAILED_ONCE):
            if listed:
                FAILED_ONCE.add(path)
            return reply(conn, 500, {"detail": "Failing on purpose (--failing-loads)."})
    if method == "GET" and path == "/api/profiles/sessions":
        return profile_sessions(conn, query)
    named = re.fullmatch(r"/api/profiles/([^/]+)", path)
    if method == "DELETE" and named:
        return delete_profile(conn, unquote(named.group(1)))
    SESSIONS = PROFILE_SESSIONS.get(query.get("profile") or "default")
    if SESSIONS is None:
        return reply(conn, 404, {"detail": "profile_unknown"})
    with LOCK:
        if method == "GET" and path == "/api/sessions":
            limit, offset = min(int(query.get("limit", 20)), 100), int(query.get("offset", 0))
            shelf = query.get("archived", "exclude")
            listed = [row for row in SESSIONS if shelf == "include" or row["archived"] == (shelf == "only")]
            listed.sort(key=lambda row: -row["last_active"])
            return reply(conn, 200, {"sessions": listed[offset:offset + limit], "total": len(listed), "limit": limit,
                                     "offset": offset, "storage": {}})
        if method == "GET" and path == "/api/model/options":
            time.sleep(0.3)
            # The profile's own default model, from its config.
            own = next(p for p in PROFILES if p["name"] == (query.get("profile") or "default"))
            return reply(conn, 200, {**MODEL_OPTIONS, "model": own["model"], "provider": own["provider"]})
        if method == "GET" and path == "/api/sessions/search":
            q = query.get("q", "").strip().lower()
            results = []
            for row in SESSIONS:
                if q and q in row["title"].lower():
                    at = row["title"].lower().index(q)
                    snippet = row["title"][:at] + ">>>" + row["title"][at:at + len(q)] + "<<<" + row["title"][at + len(q):]
                    results.append({"session_id": row["id"], "id": row["id"], "title": row["title"], "preview": row["preview"],
                                    "snippet": "...we talked about " + snippet + "...", "role": "user", "source": "gui",
                                    "model": None, "session_started": row["last_active"], "last_active": row["last_active"],
                                    "archived": row["archived"], "lineage_root": row["id"]})
            time.sleep(0.4)
            return reply(conn, 200, {"results": results[:int(query.get("limit", 20))]})
        m = re.fullmatch(r"/api/sessions/([^/]+)(/mutation-snapshot)?", path)
        if not m:
            return reply(conn, 404, {"detail": "Not Found"})
        sid, snapshot = unquote(m.group(1)), m.group(2)
        row = find(sid, SESSIONS)
        if method == "GET" and snapshot:
            # "s0" is the conversation this mock creates: not listed until stored, but it exists.
            exists = row is not None or sid == "s0"
            return reply(conn, 200, {"session_id": sid, "exists": exists, "runtime_revision": REVISIONS.get(sid, 1),
                                     "runtime_generation": 1 if exists else None, "project_id": None})
        if row is None:
            return reply(conn, 404, {"detail": "not_found"})
        if method == "PATCH":
            change = json.loads(body or b"{}")
            refused = fenced(change, sid)
            if refused:
                return reply(conn, *refused)
            for key in ("title", "archived", "pinned"):
                if key in change:
                    row[key] = change[key]
            # Hermes' read mark: read now, or 0 once marked unread.
            if "unread" in change:
                row.update(unread=bool(change["unread"]), last_read_at=0 if change["unread"] else time.time())
            REVISIONS[sid] += 1
            return reply(conn, 200, {"ok": True, "revision": REVISIONS[sid]})
        if method == "DELETE":
            refused = fenced(query, sid)
            if refused:
                return reply(conn, *refused)
            if row["title"] == "Locked deploy":
                return reply(conn, 409, {"detail": "session_busy"})
            SESSIONS.remove(row)
            return reply(conn, 200, {"ok": True, "deleted_ids": [sid]})
    return reply(conn, 405, {"detail": "Method Not Allowed"})


def handle(conn):
    req = b""
    while b"\r\n\r\n" not in req:
        req += conn.recv(4096)
    head, _, body = req.partition(b"\r\n\r\n")
    method, url = head.split(b" ")[0].decode(), head.split(b" ")[1].decode()
    if method == "OPTIONS":
        conn.sendall(b"HTTP/1.1 204 X\r\n%sContent-Length: 0\r\nConnection: close\r\n\r\n" % CORS)
        return conn.close()
    if url.startswith(("/api/fs/list", "/api/fs/read-text", "/api/fs/download", "/api/fs/default-cwd")):
        return files_route(conn, head, url)
    if url.startswith(("/api/fs/git-root", "/api/git/review/list", "/api/git/file-diff")):
        return git_route(conn, head, url)
    if url.startswith(("/api/fs/read-data-url", "/api/media")):
        if b"\r\nx-hermes-session-token: " not in head.lower():
            return reply(conn, 401, {"detail": "Unauthorized"})
        path = parse_qs(urlparse(url).query).get("path", [""])[0]
        data = STORED_PNG if path in (STORED_IMAGE, f"{HOME}/backup-scripts/diagram.png") else GENERATED_PNG if path == GENERATED_IMAGE else SPRITE_PNGS.get(path) or UPLOADS.get(path)
        mime = "image/png"
        if path in RIVAGE_PICTURES:
            data, mime = RIVAGE_PICTURES[path].read_bytes(), "image/webp"
        if data is None:
            return reply(conn, 404, {"detail": "File not found"})
        time.sleep(0.4)
        url_key = "data_url" if url.startswith("/api/media") else "dataUrl"
        return reply(conn, 200, {url_key: f"data:{mime};base64," + base64.b64encode(data).decode()})
    if method == "POST" and url.startswith("/api/chat/image-upload"):
        return upload(conn, head, body, "image")
    if method == "POST" and url.startswith("/api/chat/file-upload"):
        return upload(conn, head, body, "file")
    if url.startswith(("/api/sessions", "/api/model", "/api/profiles/", "/api/skills", "/api/analytics", "/api/cron/", "/api/memory", "/api/learning/", "/api/audio/", "/api/config", "/api/actions/", "/api/tools/", "/api/hermes/")):
        if b"\r\nx-hermes-session-token: " not in head.lower():
            return reply(conn, 401, {"detail": "Unauthorized"})
        length = int(next((l.split(b":", 1)[1] for l in head.split(b"\r\n") if l.lower().startswith(b"content-length")), b"0"))
        while len(body) < length:
            body += conn.recv(4096)
        return sessions_route(conn, method, url, body)
    key = [l.split(":", 1)[1].strip() for l in req.decode().split("\r\n") if l.lower().startswith("sec-websocket-key")][0]
    accept = base64.b64encode(hashlib.sha1((key + GUID).encode()).digest()).decode()
    conn.sendall(f"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {accept}\r\n\r\n".encode())
    others = {p: skin_payload(n, p) for p, n in SKINS.items() if p != "default" and n != "default" and (not SINGLE_PROFILE)}
    event(conn, "gateway.ready", {"heartbeat": False, "resumed_handshake": True, "skin_profile": "default",
                                  "skin": skin_payload(SKINS["default"]), "profile_skins": others}, session=None)
    CONNS.add(conn)
    while True:
        text = read_frame(conn)
        if text is None:
            break
        if not text:
            continue
        msg = json.loads(text)
        if "method" not in msg:
            # The client's answer to a request the gateway sent it.
            REPLIES[msg.get("id")] = msg
            continue
        method, params, result = msg.get("method"), msg.get("params", {}), {}
        unknown = sorted(set(params) - STRICT_PARAMS[method]) if method in STRICT_PARAMS else []
        if unknown:
            # The canonical gateway's params are extra="forbid": an unknown key is a 4000.
            conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "error": {
                "code": 4000, "message": f"invalid params for {method}: {', '.join(unknown)}: Extra inputs are not permitted"}})))
            continue
        if not SINGLE_PROFILE and (method.startswith("session.") or method.startswith("prompt.")) and method != "session.mutate" and not params.get("profile"):
            print(f"mock: {method} without a profile: the gateway would act on its own profile", file=sys.stderr)
        if params.get("profile") and params["profile"] not in PROFILE_SESSIONS:
            conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "error": {
                "code": 4001, "message": "profile_unknown", "data": {"reason": "profile_unknown"}}})))
            continue
        if REQUIRED_PARAMS.get(method, set()) - set(params):
            conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "error": {
                "code": 4001, "message": "invalid_params", "data": {"reason": "invalid_params"}}})))
            continue
        if method in ("session.resume", "profiles.describe"):
            time.sleep(SLOW_LOADS)
            if FAILING_LOADS:
                conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "error": {
                    "code": 5000, "message": "Failing on purpose (--failing-loads)."}})))
                continue
        if method == "session.resume":
            sid = params["session_id"]
            # A conversation made here keeps its live id; its running turn comes back as the owner holds it (inflight).
            live = "live1" if sid == "s0" else f"live-{sid}"
            held_answer = ANSWERS.get(live)
            POLICY.setdefault(conn, {"model": "claude-sonnet-5-5", "provider": "anthropic", "reasoning_effort": "medium", "turns": 1})["cwd"] = \
                CWDS.get(sid, f"{HOME}/backup-scripts")
            result = {"session_id": live, "stored_session_id": sid, "messages": list(history(sid)),
                      "execution_generation": 1, "running": sid == "s5" or held_answer is not None or f"live-{sid}" in PENDING or bool((inbox_run(sid) or {}).get("running")),
                      **({"inflight": {"user": next((r["content"] for r in reversed(history(sid)) if r["role"] == "user"), ""),
                                       "assistant": held_answer, "streaming": True}} if held_answer is not None else {}),
                      "prompts": [WAITING] if sid == "s5" else [PENDING[f"live-{sid}"]] if f"live-{sid}" in PENDING else [],
                      "revision": 1, "subscription_id": f"sub-{sid}",
                      "info": {"title": next((s["title"] for s in ALL_SESSIONS() if s["id"] == sid), (inbox_run(sid) or {}).get("job_name")), **info(conn)}}
            # "Summarize the open issues" opens as after a gateway restart: no model call counted its context yet.
            POLICY[conn]["uncounted"] = sid == "s3"
            if sid == "s3":
                result["info"]["usage"] = {k: v for k, v in result["info"]["usage"].items() if not k.startswith("context_")}
        elif method == "session.create":
            POLICY.pop(conn, None)
            own = next(p for p in PROFILES if p["name"] == (params.get("profile") or "default"))
            info(conn)
            POLICY[conn].update({"model": own["model"], "provider": own["provider"], "cwd": folder_of(params.get("cwd") or "") or HOME})
            CWDS["s0"] = POLICY[conn]["cwd"]
            HISTORY["s0"] = []
            FIFO.pop("live1", None)
            result = {"session_id": "live1", "stored_session_id": "s0", "messages": [], "execution_generation": 1, "revision": 1,
                      "subscription_id": "sub-s0",
                      "info": {**info(conn), "usage": None}}
            POLICY[conn]["turns"] = 0
        elif method == "complete.slash":
            result = complete_slash(params.get("text", ""))
        elif method == "commands.catalog":
            result = {"commands": {f"/{n}": {"desktop": "terminal" if n == "clear" else None, "slash_exec": True} for n, _ in SLASH_COMMANDS}}
        elif method in ("slash.exec", "command.dispatch"):
            try:
                result = slash_exec(conn, params) if method == "slash.exec" else dispatch(params["name"], params.get("arg", ""))
            except Refused as refused:
                conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "error": {"code": refused.code, "message": str(refused)}})))
                continue
            if result is None:
                conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "error": {
                    "code": 4018, "message": f"not a quick/plugin/bundle/skill command: /{params['name']}"}})))
                continue
        elif method == "complete.path":
            result = {"items": complete_path(params.get("word", ""))}
        elif method == "config.get" and params.get("key") == "project":
            # Scout's terminal runs elsewhere: Hermes gives its terminal.cwd unresolved, "." for the backend's own.
            if not params.get("cwd") and params.get("profile") == "research":
                result = {"cwd": ".", "branch": ""}
            else:
                cwd = folder_of(params.get("cwd") or "") or HOME
                result = {"cwd": cwd, "branch": BRANCHES.get(cwd, "")}
        elif method == "session.close":
            # The gateway's socket refuses it (tests/hermes_cli/serve_handler_ledger.json): session.detach lets go.
            conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "error": {"code": -32601, "message": "Method not found"}})))
            continue
        elif method == "inbox.list":
            if NO_INBOX:
                conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "error": {"code": -32601, "message": "Method not found"}})))
                continue
            with LOCK:
                items = sorted((inbox_item(i) for i in INBOX.get(params.get("profile") or "default", [])
                                if i["session_id"] in UNREAD_AT_START or not UNREAD_INBOX), key=lambda i: -i["delivered_at"])
            result = {"items": items[:params.get("limit", 50)], "unread_count": sum(i["unread"] for i in items)}
        elif method == "inbox.read":
            run = inbox_run(params.get("session_id"))
            if not run:
                conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "error": {"code": 4004, "message": "not_found", "data": {"reason": "not_found"}}})))
                continue
            run["unread"] = not params.get("read", True)
            result = {"session_id": run["session_id"], "unread": run["unread"]}
        elif method == "session.detach":
            result = {"session_id": params["session_id"], "subscription_id": params["subscription_id"],
                      "detached": params["subscription_id"].startswith("sub-")}
        elif method == "profiles.list":
            result = {"profiles": PROFILES, "bot_mode_protocol": True, "install_id": "mock"}
        elif method == "profiles.get_asset":
            data = AVATARS.get(params.get("name"))
            result = {"found": True, "mime": data[5:data.index(";")], "size": len(data), "data": data} if data else {"found": False}
        elif method == "profiles.configure":
            try:
                result = configure(params)
            except Refused as refused:
                conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "error": {"code": refused.code, "message": str(refused)}})))
                continue
        elif method == "profiles.create":
            try:
                result = create(params)
            except Refused as refused:
                conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "error": {"code": refused.code, "message": str(refused)}})))
                continue
        elif method == "profiles.describe":
            try:
                result = describe(params)
            except Refused as refused:
                conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "error": {"code": refused.code, "message": str(refused)}})))
                continue
        elif method == "profiles.set_asset":
            try:
                result = set_asset(params)
            except Refused as refused:
                conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "error": {"code": refused.code, "message": str(refused)}})))
                continue
        elif method == "session.steer":
            if conn in RUNNING:
                STEERS.setdefault(conn, []).append(params.get("text", ""))
                result = {"status": "queued", "text": params.get("text", "")}
            else:
                result = {"status": "rejected", "text": params.get("text", "")}
        elif method == "prompt.history.list":
            result = {"entries": list(PROMPT_HISTORY)}
        elif method == "prompt.history.add":
            text = params.get("text", "").strip()
            if text and (not PROMPT_HISTORY or PROMPT_HISTORY[0] != text):
                PROMPT_HISTORY.insert(0, text)
            result = {"ok": True, "remembered": bool(text)}
        elif method == "session.context_breakdown":
            result = context_breakdown(conn)
        elif method in ("process.list", "process.kill"):
            result = process_control(method, params)
        elif method == "rollback.session_diff":
            result = session_diff(params)
        elif method == "provider.auth.status":
            result = {"providers": list(SIGN_INS.values())}
        elif method == "provider.auth.refresh":
            time.sleep(0.6)
            result = {"health": set_sign_in(conn, params.get("provider", ""), "absent")}
        elif method == "session.control.read":
            result = {"control": control_of(params["session_id"])}
        elif method == "session.control":
            try:
                result = session_control(conn, params)
            except Refused as refused:
                conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "error": {"code": refused.code, "message": str(refused)}})))
                continue
        elif method in ("rollback.file_history", "rollback.file_restore"):
            result = file_versions(method, params)
        elif method in ("subagent.interrupt", "subagent.steer", "subagent.tail"):
            result = subagent_control(method, params)
        elif method == "message.react":
            try:
                with LOCK:
                    result = react(params)
            except Refused as refused:
                conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "error": {
                    "code": refused.code, "message": str(refused), "data": {"reason": refused.reason}}})))
                continue
        elif method == "session.interrupt":
            STOPPED.add(conn)
            result = {"status": "interrupted"}
        elif method == "session.mutate":
            try:
                result = mutate(conn, params)
            except Refused as refused:
                conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "error": {
                    "code": refused.code, "message": str(refused), "data": {"reason": refused.reason}}})))
                continue
        elif method == "clarify.respond":
            result = {"status": "resolved", "prompt_id": params.get("prompt_id")}
            threading.Thread(target=in_session, args=(params.get("session_id"), answered, conn, params.get("prompt_id"), params.get("answer", "")), daemon=True).start()
        elif method == "approval.respond" and params.get("prompt_id") == "a2":
            # A schedule card's allow must name the jobs it keeps (gateway/session_pending_controls.py, _include).
            if params.get("choice") != "deny" and not params.get("include"):
                conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "error": {
                    "code": 4001, "message": "invalid_params", "data": {"reason": "invalid_params"}}})))
                continue
            threading.Thread(target=in_session, args=(params.get("session_id"), finish_schedule, conn, params.get("choice"), params.get("include")), daemon=True).start()
        elif method == "connection.respond":
            op = CONNECTIONS.get(params.get("op_id"))
            if op is None:
                conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "error": {
                    "code": 4004, "message": "This connection request is no longer open.", "data": {"reason": "unknown_operation"}}})))
                continue
            result = {"status": "ok", "settled": False}
            threading.Thread(target=in_session, args=(op["session"], answer_connection, conn, op, params.get("result") or {}), daemon=True).start()
        elif method == "approval.respond":
            threading.Thread(target=in_session, args=(params.get("session_id"), finish, conn, params.get("choice")), daemon=True).start()
        elif method == "image.attach_bytes":
            data = base64.b64decode(params.get("content_base64") or params.get("data") or "")
            path = f"/home/hermes/.hermes/images/upload_{len(UPLOADS) + 1}.png"
            UPLOADS[path] = data
            QUEUED.setdefault(conn, []).append(path)
            result = {"attached": True, "path": path, "mime": "image/png", "count": len(QUEUED[conn]), "name": path.rsplit("/", 1)[1],
                      "remainder": "", "text": f"[User attached image: {path.rsplit('/', 1)[1]}]", "bytes": len(data)}
        elif method == "image.detach":
            before = len(QUEUED.get(conn, []))
            QUEUED[conn] = [p for p in QUEUED.get(conn, []) if p != params.get("path")]
            result = {"detached": len(QUEUED[conn]) != before, "count": len(QUEUED[conn])}
        elif method == "file.attach":
            name = params.get("name") or "upload"
            if name.startswith("refuse"):
                conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "error": {"code": 5028, "message": "disk full"}})))
                continue
            if name.startswith("slow") and "staged_upload" not in params:
                time.sleep(1.5)
            ref = "uploads/" + name
            result = {"attached": True, "name": name, "path": "/home/hermes/work/" + ref, "ref_path": ref,
                      "ref_text": "@file:" + (f"`{ref}`" if " " in ref else ref), "uploaded": True}
        elif method == "prompt.submit" and params.get("queued") and conn in RUNNING:
            result = queue_prompt(conn, params["session_id"], params["text"])
        elif method in ("prompt.cancel", "prompt.steer_queued", "prompt.send_queued_next", "prompt.resume_queue"):
            try:
                with LOCK:
                    result = queue_control(conn, method, params)
            except Refused as refused:
                conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "error": {
                    "code": refused.code, "message": str(refused), "data": {"reason": refused.reason}}})))
                continue
        elif method == "prompt.submit" and len(params.get("attachments") or []) > 10:
            conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "error": {"code": 4001, "message": "invalid_params", "data": {
                "reason": "invalid_params", "field": "attachments", "detail": "limit is 10 images per message"}}})))
            continue
        elif method == "prompt.submit":
            result = {"status": "started", "execution_generation": 1}
            images = [a["path"] for a in params.get("attachments") or [] if a.get("path") in UPLOADS]
            QUEUED.pop(conn, None)
            if "skin" in params["text"].lower():
                profile = params.get("profile") or "default"
                SKINS[profile] = SKIN_CYCLE[(SKIN_CYCLE.index(SKINS[profile]) + 1) % len(SKIN_CYCLE)]
                event(conn, "skin.changed", skin_payload(SKINS[profile], profile), session=None)
            threading.Thread(target=in_session, args=(params["session_id"], turn, conn, params["text"], images), daemon=True).start()
        conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "result": result})))
    CONNS.discard(conn)
    conn.close()


srv = socket.socket()
srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
srv.bind(("127.0.0.1", PORT))
srv.listen()
print(f"mock gateway on {PORT}", flush=True)
while True:
    c, _ = srv.accept()
    threading.Thread(target=handle, args=(c,), daemon=True).start()
