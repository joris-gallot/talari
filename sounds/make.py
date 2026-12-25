#!/usr/bin/env python3
"""Draws Talari's chimes into sounds/: done.wav (a reply), request.wav (an approval or a question) and
attention.wav (a failed turn). Soft bells: a sine with a little of its octave, a quick attack, an exponential decay.

    python3 sounds/make.py
"""
import math
import struct
import wave
from pathlib import Path

RATE = 44_100
HERE = Path(__file__).resolve().parent


def bell(freq: float, start: float, decay: float, length: float) -> list[float]:
    out = [0.0] * int(length * RATE)
    for i in range(int(start * RATE), len(out)):
        t = i / RATE - start
        envelope = min(1.0, t / 0.006) * math.exp(-t / decay)
        out[i] = envelope * (math.sin(2 * math.pi * freq * t) + 0.18 * math.sin(4 * math.pi * freq * t))
    return out


def write(name: str, notes: list[tuple[float, float, float]], length: float) -> None:
    mix = [0.0] * int(length * RATE)
    for freq, start, decay in notes:
        for i, value in enumerate(bell(freq, start, decay, length)):
            mix[i] += value
    # Peak at -6 dBFS, the tail faded to silence over the last 30 ms.
    peak = max(abs(v) for v in mix) or 1.0
    fade = int(0.03 * RATE)
    frames = bytearray()
    for i, value in enumerate(mix):
        gain = min(1.0, (len(mix) - i) / fade)
        frames += struct.pack("<h", round(value / peak * 0.5 * gain * 32767))
    with wave.open(str(HERE / name), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(RATE)
        out.writeframes(bytes(frames))


def main() -> None:
    write("done.wav", [(659.26, 0.0, 0.12), (987.77, 0.09, 0.2)], 0.6)
    write("request.wav", [(880.0, 0.0, 0.08), (880.0, 0.15, 0.12)], 0.55)
    write("attention.wav", [(440.0, 0.0, 0.14), (329.63, 0.13, 0.22)], 0.7)


if __name__ == "__main__":
    main()
