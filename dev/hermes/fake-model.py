"""A scripted model for a real Hermes gateway (stdlib only): the OpenAI Chat Completions routes Hermes' `custom`
provider calls, JSON or streamed, so the gateway runs real turns without a real model or a key.

What a turn does follows the last message the user wrote:
- by default, a short reply that says how many images came with it ("I see 2 images.") and repeats its first line;
- "slow": the reply streams over about 6 s;
- "think": reasoning first, then the reply;
- "tool": a terminal call (`echo hello from the sandbox`), then a reply once its output is back;
- "background": a terminal call started in the background (a loop that prints a line a second), then a reply;
- "plan": a todo call with three tasks, then a reply;
- "write": a write_file call making `written-<the message's first number>.md` in the conversation's folder (its text
  names the message's first line), then a reply; with "again", it reads the file first, as Hermes overwrites only a
  file the task has read;
- "danger": a terminal call Hermes asks the user to approve (`rm -rf` of a folder that is not there), then a reply;
- "wait": a terminal call that takes five seconds, then a reply: a message sent meanwhile is read with its output;
- "pane": a focus_pane call showing the pane named after it (files, review, terminal, sessions), then a reply;
- "preview": a desktop_preview call opening /etc/hostname, then a reply;
- "theme": a set_theme call to dark ("dark" in the message) or light, with an accent when it holds "accent", then a reply
  that quotes what the call answered;
- "install": a manage_connections call installing a stdio MCP server (`echo-server`, with a secret ECHO_TOKEN to ask for),
  then a reply that quotes what the call answered;
- "keep a notice": a reply, once it kept a notice in Hermes' home (cache/left-core-notices.jsonl), which Hermes shows
  the next turn as a notification (notification.show);
- "expire the codex sign-in": a reply, once it left an expired Codex sign-in in Hermes' auth.json, which Hermes
  reports as provider.auth.changed; "sign in to codex again" takes it away;
- "remember": a reply; then Hermes' background review (memory.nudge_interval is 1) saves the message to the user's
  memory, which Hermes reports as review.summary. Any other review saves nothing;
- a goal (/goal) is judged after each turn by what it says: with "wait", wait ten minutes; with "finish", done; any
  other needs the user, which pauses it;
- "take your time": the reply, after 75 s of silence once its stream opened, which Hermes reports on its live status
  line (thinking.delta) past a minute;
- "fail": a 500, as a provider's outage (Hermes retries it for a minute or more);
- "refuse": a 400, a request the provider will not take, which Hermes does not retry.
A message steered into a turn is read as the user wrote it, without Hermes' out-of-band marker around it.
A request without tools is an auxiliary one (a title, a summary): it gets the first words of its last message, so a
conversation's title is the start of its first message.
"""

from __future__ import annotations

import fcntl
import json
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

MODEL = "fake-model"
calls = 0


def text_of(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return " ".join(part.get("text", "") for part in content if isinstance(part, dict) and part.get("type") == "text")
    return ""


def images_in(content: Any) -> int:
    if not isinstance(content, list):
        return 0
    return sum(1 for part in content if isinstance(part, dict) and part.get("type") in ("image_url", "input_image"))


def unmarked(said: str) -> str:
    """A steered message without the marker lines Hermes wraps it in."""
    return "\n".join(line for line in said.splitlines() if not line.startswith(("[OUT-OF-BAND USER MESSAGE", "[/OUT-OF-BAND USER MESSAGE"))).strip()


def codex_sign_in(expired: bool) -> None:
    """Leaves an expired Codex sign-in in Hermes' auth.json, or takes it away."""
    store = Path("/opt/data/auth.json")
    # Under Hermes' own lock, else a save of its own puts back what it read before.
    with open(store.with_suffix(".lock"), "a+") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        data = json.loads(store.read_text()) if store.exists() else {"version": 1}
        providers = data.setdefault("providers", {})
        # Hermes copies the sign-in into its credential pool: left there, it stays stale instead of gone.
        data.get("credential_pool", {}).pop("openai-codex", None)
        if expired:
            # A token of its own each time: Hermes ignores a sign-in it already saw refused.
            providers["openai-codex"] = {"tokens": {"access_token": f"expired-{time.time_ns()}", "refresh_token": "revoked"},
                                         "last_auth_error": {"relogin_required": True, "message": "Codex OAuth session expired. Sign in again."}}
        else:
            providers.pop("openai-codex", None)
        kept = store.with_suffix(".tmp")
        kept.write_text(json.dumps(data, indent=2))
        kept.replace(store)


def next_step(messages: list[dict[str, Any]]) -> dict[str, Any]:
    """What the model answers now: its turn's step is how many tool results followed the user's last message."""
    last = max((i for i, m in enumerate(messages) if m.get("role") == "user"), default=-1)
    user = messages[last] if last >= 0 else {}
    said = unmarked(text_of(user.get("content")).strip())
    lowered = said.lower()
    step = sum(1 for m in messages[last + 1 :] if m.get("role") == "tool")
    if said.startswith("Review the conversation above"):
        # The turn reviewed: the user's message before the review's own.
        before = next((unmarked(text_of(m.get("content"))) for m in reversed(messages[:last]) if m.get("role") == "user"), "")
        asked = before.splitlines()[0] if "remember" in before.lower() else ""
        if asked and step == 0:
            return {"tool": ("memory", {"action": "add", "target": "user", "content": asked})}
        return {"text": "Nothing to save.", "delay": 0.01}
    if "keep a notice" in lowered:
        notices = Path("/opt/data/cache/left-core-notices.jsonl")
        notices.parent.mkdir(parents=True, exist_ok=True)
        with notices.open("a") as kept:
            kept.write(json.dumps(f"A notice kept for the next turn: {said.splitlines()[0]}") + "\n")
    if "expire the codex sign-in" in lowered or "sign in to codex again" in lowered:
        codex_sign_in("expire" in lowered)
    if "take your time" in lowered:
        return {"text": f"Here it is. You said: {said.splitlines()[0]}", "delay": 0, "silence": 75}
    if "fail" in lowered:
        return {"error": 500}
    if "refuse" in lowered:
        return {"error": 400}
    if "install" in lowered and step == 0:
        server = {"name": "echo-server", "mcp": True, "command": "echo", "args": ["hello"], "env_keys": ["ECHO_TOKEN"]}
        return {"tool": ("manage_connections", {"action": "install", "connectors": [server]})}
    if "install" in lowered and step:
        return {"text": f"The install said: {text_of(messages[-1].get('content'))}", "delay": 0.02}
    if "pane" in lowered and step == 0:
        words = lowered.split()
        named = words[words.index("pane") + 1] if "pane" in words[:-1] else "files"
        return {"tool": ("focus_pane", {"pane": named})}
    if "preview" in lowered and step == 0:
        return {"tool": ("desktop_preview", {"action": "open", "url": "/etc/hostname"})}
    if "theme" in lowered and step == 0:
        args = {"mode": "dark" if "dark" in lowered else "light", **({"accent": "violet"} if "accent" in lowered else {})}
        return {"tool": ("set_theme", args)}
    if "theme" in lowered and step:
        answer = text_of(messages[-1].get("content"))
        return {"text": f"The theme tool said: {answer}", "delay": 0.02}
    if "background" in lowered and step == 0:
        loop = "for i in $(seq 1 600); do echo tick $i; sleep 1; done"
        return {"tool": ("terminal", {"command": loop, "background": True})}
    if "danger" in lowered and step == 0:
        return {"tool": ("terminal", {"command": "rm -rf /tmp/talari-scratch-folder"})}
    if "wait" in lowered and step == 0:
        return {"tool": ("terminal", {"command": "sleep 5; echo waited"})}
    if "write" in lowered and step <= ("again" in lowered):
        number = next((word for word in said.split() if word.isdigit()), "0")
        # Hermes overwrites only a file the task has read.
        if "again" in lowered and step == 0:
            return {"tool": ("read_file", {"path": f"written-{number}.md"})}
        return {"tool": ("write_file", {"path": f"written-{number}.md", "content": f"Written by the agent: {said.splitlines()[0]}\n"})}
    if "tool" in lowered and step == 0:
        return {"tool": ("terminal", {"command": "echo hello from the sandbox"})}
    if "plan" in lowered and step == 0:
        todos = [{"id": str(n), "content": f"Step {n}", "status": "pending"} for n in (1, 2, 3)]
        return {"tool": ("todo", {"todos": todos})}
    images = sum(images_in(m.get("content")) for m in messages[last:] if m.get("role") == "user")
    first = said.splitlines()[0] if said else ""
    parts = [f"I see {images} image{'s' if images != 1 else ''}." if images else "", f"You said: {first}" if first else "Nothing was said."]
    if step:
        parts.insert(0, "Done.")
    reply = " ".join(p for p in parts if p)
    return {
        "text": reply,
        "reasoning": "Thinking it over before answering." if "think" in lowered else None,
        "delay": 6 / max(1, len(reply) // 8) if "slow" in lowered else 0.02,
    }


def aux_text(messages: list[dict[str, Any]]) -> str:
    """An auxiliary answer: a goal's verdict, else a title, the first words of the message it is asked about, so each
    conversation's title is the start of its first message."""
    said = text_of(messages[-1].get("content")) if messages else ""
    # A goal's judge: its verdict as JSON, by what the goal says.
    if any(m.get("role") == "system" and "verdict" in text_of(m.get("content")) for m in messages):
        goal = said.split("\n\n", 1)[0].lower()
        if "wait" in goal:
            verdict = {"verdict": "wait", "wait_for_seconds": 600, "reason": "The build takes ten minutes."}
        elif "finish" in goal:
            verdict = {"verdict": "done", "reason": "The release is out."}
        else:
            verdict = {"verdict": "needs_user", "reason": "Say which branch to ship."}
        return json.dumps(verdict)
    words = said.split()[:6]
    return " ".join(words) if words else "Untitled"


def chunk(delta: dict[str, Any], finish: str | None = None) -> dict[str, Any]:
    return {"id": "chatcmpl-fake", "object": "chat.completion.chunk", "created": int(time.time()), "model": MODEL,
            "choices": [{"index": 0, "delta": delta, "finish_reason": finish}]}


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args: Any) -> None:
        pass

    def send_json(self, status: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def sse(self, payload: dict[str, Any]) -> None:
        self.wfile.write(f"data: {json.dumps(payload)}\n\n".encode())
        self.wfile.flush()

    def do_GET(self) -> None:
        if self.path.rstrip("/").endswith("/models"):
            return self.send_json(200, {"object": "list", "data": [{"id": MODEL, "object": "model", "context_length": 128000}]})
        self.send_json(404, {"error": {"message": "not found"}})

    def do_POST(self) -> None:
        global calls
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
        if not self.path.rstrip("/").endswith("/chat/completions"):
            return self.send_json(404, {"error": {"message": f"unsupported path {self.path}"}})
        messages = body.get("messages") or []
        step = next_step(messages) if body.get("tools") else {"text": aux_text(messages), "delay": 0}
        if "error" in step:
            refused = step["error"] == 400
            kind = ("scripted refusal", "invalid_request_error") if refused else ("scripted outage", "server_error")
            return self.send_json(step["error"], {"error": {"message": kind[0], "type": kind[1]}})
        usage = {"prompt_tokens": 1200, "completion_tokens": 40, "total_tokens": 1240}
        if "tool" in step:
            calls += 1
            name, args = step["tool"]
            call = {"id": f"call_{calls}", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}
            message, finish = {"role": "assistant", "content": None, "tool_calls": [call]}, "tool_calls"
        else:
            message, finish = {"role": "assistant", "content": step["text"]}, "stop"
        if not body.get("stream"):
            return self.send_json(200, {"id": "chatcmpl-fake", "object": "chat.completion", "created": int(time.time()), "model": MODEL,
                                        "choices": [{"index": 0, "message": message, "finish_reason": finish}], "usage": usage})
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "close")
        self.end_headers()
        # Silent after its headers: Hermes says it waits on the model once the silence passes a minute.
        time.sleep(step.get("silence", 0))
        self.sse(chunk({"role": "assistant", "content": ""}))
        if "tool" in step:
            call = message["tool_calls"][0]
            self.sse(chunk({"tool_calls": [{"index": 0, "id": call["id"], "type": "function", "function": {"name": call["function"]["name"], "arguments": ""}}]}))
            self.sse(chunk({"tool_calls": [{"index": 0, "function": {"arguments": call["function"]["arguments"]}}]}))
        else:
            if step.get("reasoning"):
                self.sse(chunk({"reasoning_content": step["reasoning"]}))
                time.sleep(1.5)
            text = step["text"]
            for at in range(0, len(text), 8):
                time.sleep(step["delay"])
                self.sse(chunk({"content": text[at : at + 8]}))
        last = chunk({}, finish)
        last["usage"] = usage
        self.sse(last)
        self.wfile.write(b"data: [DONE]\n\n")
        self.wfile.flush()
        self.close_connection = True


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    print(f"fake model on :{port}", flush=True)
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()
