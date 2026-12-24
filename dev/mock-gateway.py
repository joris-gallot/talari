"""A fake Hermes gateway for UI work (stdlib only): the session list route, the handshake, a resume and one streamed turn.

Run `python3 dev/mock-gateway.py [port]` (default 19777), then connect Talari to http://127.0.0.1:19777 with any token.
"""
import base64, hashlib, json, socket, struct, sys, threading, time

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 19777
GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
NOW = time.time()

SESSIONS = [
    {"id": "s1", "title": "Release checklist for the web app", "last_active": NOW - 600, "message_count": 6},
    {"id": "s2", "title": "Why is the backup timer failing?", "last_active": NOW - 3600 * 3, "message_count": 6},
    {"id": "s3", "title": "Summarize the open issues", "last_active": NOW - 86400 - 3600, "message_count": 6},
    {"id": "s4", "title": "Draft a Renovate config", "last_active": NOW - 86400 * 4, "message_count": 6},
    {"id": "s5", "title": "Postgres vacuum settings", "last_active": NOW - 86400 * 20, "message_count": 6},
]

MESSAGES = [
    {"role": "user", "text": "Why is the backup timer failing on the server?", "row_id": 1},
    {"role": "tool", "name": "terminal", "context": "systemctl status backup.timer", "row_id": 2},
    {"role": "tool", "name": "read_file", "context": "/var/log/backup.log", "row_id": 3},
    {
        "role": "assistant",
        "row_id": 4,
        "reasoning": "The unit ran but exited 1. The log shows the S3 credentials expired yesterday.",
        "text": "The timer fires, but the job **exits with status 1**: the storage credentials expired yesterday.\n\n"
        "1. Rotate the key in the bucket's console.\n2. Update `/etc/backup/env`.\n3. Run it once by hand:\n\n"
        "```sh\nsudo systemctl start backup.service\njournalctl -u backup.service -n 20\n```\n\n"
        "Want me to update the env file for you?",
    },
    {"role": "user", "text": "Yes, but show me the command first.", "row_id": 5},
]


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


def event(conn, type_, payload, session="live1"):
    conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "method": "event", "params": {"type": type_, "session_id": session, "payload": payload}})))


def turn(conn, text):
    time.sleep(0.2)
    event(conn, "message.start", {"turn_id": "t9", "user_text": text})
    event(conn, "reasoning.delta", {"turn_id": "t9", "text": "Show the exact edit before running it."})
    event(conn, "tool.start", {"tool_id": "c9", "name": "terminal", "preview": "sed -n 1,20p /etc/backup/env"})
    time.sleep(0.3)
    event(conn, "tool.complete", {"tool_id": "c9", "name": "terminal", "summary": "4 lines", "duration_s": 0.3})
    for chunk in ["Here is the change. ", "I will replace the key line:\n\n", "```sh\nsudo sed -i 's/^S3_KEY=.*/S3_KEY=<new key>/' /etc/backup/env\n```\n"]:
        event(conn, "message.delta", {"turn_id": "t9", "text": chunk})
        time.sleep(0.1)
    event(conn, "approval.request", {"prompt_id": "a1", "command": "sudo sed -i 's/^S3_KEY=.*/S3_KEY=<new key>/' /etc/backup/env",
                                     "description": "Edits a system file with sudo.", "choices": ["once", "session", "deny"]})


def handle(conn):
    req = b""
    while b"\r\n\r\n" not in req:
        req += conn.recv(4096)
    if req.startswith(b"GET /api/sessions"):
        if b"\r\nx-hermes-session-token: " not in req.lower():
            conn.sendall(b"HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
            conn.close()
            return
        body = json.dumps({"sessions": SESSIONS, "total": len(SESSIONS)}).encode()
        conn.sendall(b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: %d\r\nConnection: close\r\n\r\n" % len(body) + body)
        conn.close()
        return
    key = [l.split(":", 1)[1].strip() for l in req.decode().split("\r\n") if l.lower().startswith("sec-websocket-key")][0]
    accept = base64.b64encode(hashlib.sha1((key + GUID).encode()).digest()).decode()
    conn.sendall(f"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {accept}\r\n\r\n".encode())
    event(conn, "gateway.ready", {"heartbeat": False, "resumed_handshake": True}, session=None)
    while True:
        text = read_frame(conn)
        if text is None:
            break
        if not text:
            continue
        msg = json.loads(text)
        method, params, result = msg.get("method"), msg.get("params", {}), {}
        if method == "session.resume":
            result = {"session_id": "live1", "stored_session_id": params["session_id"], "messages": MESSAGES,
                      "execution_generation": 1, "info": {"title": next((s["title"] for s in SESSIONS if s["id"] == params["session_id"]), None)}}
        elif method == "session.create":
            result = {"session_id": "live1", "stored_session_id": "s0", "messages": [], "execution_generation": 1}
        elif method == "prompt.submit":
            result = {"status": "started", "execution_generation": 1}
            threading.Thread(target=turn, args=(conn, params["text"]), daemon=True).start()
        conn.sendall(frame(json.dumps({"jsonrpc": "2.0", "id": msg["id"], "result": result})))
    conn.close()


srv = socket.socket()
srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
srv.bind(("127.0.0.1", PORT))
srv.listen()
print(f"mock gateway on {PORT}", flush=True)
while True:
    c, _ = srv.accept()
    threading.Thread(target=handle, args=(c,), daemon=True).start()
