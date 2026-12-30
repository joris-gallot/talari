"""Cuts scripts/demo-video.sh's film into the video (stdlib and ffmpeg).

The window, with the desktop around it, framed 16:9 and scaled to 1920x1080, from just before the scene starts to its
end, each part at the speed the scene asked for. Then the window fades out to the desktop it stood on, and the end
card (endcard.swift's) fades in over it. H.264, no sound, for posting.

Run by scripts/demo-video.sh: python3 scripts/demo/cut.py <work dir> <output mp4>
"""

import json
import subprocess
import sys
from pathlib import Path

work, output = Path(sys.argv[1]), Path(sys.argv[2])
take = json.loads((work / "take.json").read_text())

# The frame: the window and a margin around it, 16:9, inside the screen.
x, y, width, height = take["window"]
screen_width, screen_height = take["screen"]
frame_width = min(round(width * 1.38), screen_width)
frame_height = round(frame_width * 9 / 16)
if frame_height < height * 1.2:
    frame_height = min(round(height * 1.2), screen_height)
    frame_width = round(frame_height * 16 / 9)
frame_width -= frame_width % 2
frame_height -= frame_height % 2
left = min(max(x + width // 2 - frame_width // 2, 0), screen_width - frame_width)
top = min(max(y + height // 2 - frame_height // 2, 0), screen_height - frame_height)
frame = f"crop={frame_width}:{frame_height}:{left}:{top},scale=1920:1080:flags=lanczos"

# The film's parts, each at its speed.
start, end = max(take["scene"] - 0.4, 0), take["end"]
marks = [[start, 1.0]] + [[at, factor] for at, factor in take["speeds"] if start < at < end]
parts = [(at, marks[i + 1][0] if i + 1 < len(marks) else end, factor) for i, (at, factor) in enumerate(marks)]
graph = [f"[0:v]split={len(parts)}" + "".join(f"[s{i}]" for i in range(len(parts)))]
for i, (a, b, factor) in enumerate(parts):
    graph.append(f"[s{i}]trim=start={a:.3f}:end={b:.3f},setpts=(PTS-STARTPTS)/{factor}[p{i}]")
graph.append("".join(f"[p{i}]" for i in range(len(parts))) + f"concat=n={len(parts)}:v=1:a=0,{frame},fps=60,format=yuv420p,settb=1/60[film]")
length = sum((b - a) / factor for a, b, factor in parts)

# The end card: the desktop as backdrop.swift last filled the screen, in the same frame, the card over it.
CARD, FADE = 4.0, 0.8
graph.append(f"[1:v]scale={screen_width}:{screen_height}:force_original_aspect_ratio=increase,crop={screen_width}:{screen_height},"
             f"{frame},loop=-1:1,trim=duration={CARD + FADE},fps=60,format=yuva420p[desk]")
graph.append(f"[2:v]loop=-1:1,trim=duration={CARD + FADE},fps=60,format=yuva420p,fade=in:st={FADE + 0.3}:d=0.7:alpha=1[logo]")
graph.append("[desk][logo]overlay,format=yuv420p,settb=1/60[card]")
graph.append(f"[film][card]xfade=transition=fade:duration={FADE}:offset={length - FADE:.3f}[out]")

output.parent.mkdir(parents=True, exist_ok=True)
subprocess.run(
    ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(work / "raw.mov"), "-i", str(work / "desktop-end.png"),
     "-i", str(work / "endcard.png"), "-filter_complex", ";".join(graph), "-map", "[out]", "-an",
     "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(output)],
    check=True,
)
