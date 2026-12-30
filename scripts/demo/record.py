"""Films the screen the app's window opened on while scripts/demo-video.sh's scene plays (stdlib only).

Reads the scene's output (`nsh test`, piped in) and the screens backdrop.swift listed. Prints the scene's lines as
they come. On `STATE <window state>` it starts ffmpeg on that window's screen; on `END` it stops it. Then writes
`take.json` beside the film: where the window is in it (pixels), and when the scene started and ended (seconds into
it, from the moment ffmpeg's first frames came, as it takes a moment to start), and the speeds the video plays it
at from each `SPEED <factor> <time>` on. On `WALLPAPER`, the backdrop fades to its second picture.

Run by scripts/demo-video.sh: nsh test ... | python3 scripts/demo/record.py <work dir>
"""

import json
import os
import signal
import subprocess
import sys
import threading
import time
from pathlib import Path

work = Path(sys.argv[1])
screens = [line.split()[1:] for line in (work / "screens.txt").read_text().splitlines() if line.startswith("screen ")]

recorder = None
started = 0.0
take = {"speeds": []}


def first_frame(progress):
    """Sets `started` when ffmpeg reports its first frames: their time, less the frames already taken."""
    global started
    for report in progress:
        key, _, value = report.decode().strip().partition("=")
        if key == "frame" and int(value) > 0:
            started = time.time() - int(value) / 60
            break
    for _ in progress:
        pass


for line in sys.stdin:
    print(line, end="", flush=True)
    kind, _, rest = line.strip().partition(" ")
    if kind == "STATE" and recorder is None:
        bounds = json.loads(rest)["bounds"]
        x, y = bounds["origin"]["x"], bounds["origin"]["y"]
        index, sx, sy, sw, sh, scale = next(
            (int(i), int(sx), int(sy), int(sw), int(sh), int(scale))
            for i, sx, sy, sw, sh, scale in screens
            if int(sx) <= x < int(sx) + int(sw) and int(sy) <= y < int(sy) + int(sh)
        )
        take["scale"] = scale
        take["screen"] = [sw * scale, sh * scale]
        take["window"] = [(x - sx) * scale, (y - sy) * scale, bounds["size"]["width"] * scale, bounds["size"]["height"] * scale]
        # The cursor stays out: the scene's presses are the platform's events, not the mouse's.
        recorder = subprocess.Popen(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "avfoundation", "-capture_cursor", "0", "-pixel_format", "uyvy422",
             "-framerate", "60", "-i", f"Capture screen {index}:none", "-progress", "pipe:1", "-stats_period", "0.05", "-c:v", "h264_videotoolbox", "-b:v", "60M", "-pix_fmt", "yuv420p",
             str(work / "raw.mov")],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
        )
        watcher = threading.Thread(target=first_frame, args=(recorder.stdout,))
        watcher.start()
    elif kind in ("SCENE", "END") and recorder is not None:
        take[kind.lower()] = int(rest) / 1000
    elif kind == "WALLPAPER":
        os.kill(int((work / "backdrop.pid").read_text()), signal.SIGUSR1)
    elif kind == "SPEED" and recorder is not None:
        factor, at = rest.split()
        take["speeds"].append([int(at) / 1000, float(factor)])

if recorder is not None:
    time.sleep(0.5)
    recorder.send_signal(signal.SIGINT)
    recorder.wait()
    watcher.join()
    take["scene"] -= started
    take["end"] -= started
    take["speeds"] = [[at - started, factor] for at, factor in take["speeds"]]
    (work / "take.json").write_text(json.dumps(take))
