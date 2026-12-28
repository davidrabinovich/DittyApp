"""Render the score with sampled General MIDI instruments. Beat times are shared
by the lead, rhythm section, vocal and word cues."""

from functools import lru_cache
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfilt
from scores import score
from tinysoundfont import Synth

RATE = 24000
BANK = Path(__file__).parent / "models" / "GeneralUser-GS.sf2"
CHORDS = {
    "I": (36, (60, 64, 67)),
    "IV": (41, (60, 65, 69)),
    "V": (43, (59, 62, 67)),
    "i": (36, (60, 63, 67)),
    "bIII": (39, (58, 63, 67)),
    "bVI": (44, (60, 63, 68)),
}
# Lead, rhythm, sustained harmony, bass and groove. GM programs start at zero.
BANDS = {
    "valkyries": (60, 45, 48, 43, "ride"),
    "funeral": (42, 0, 49, 43, "orchestra"),
    "mountain": (70, 45, 48, 43, "orchestra"),
    "entertainer": (0, 0, 45, 32, "march"),
    "tell": (56, 45, 61, 58, "march"),
    "ballgame": (16, 24, 48, 32, "waltz"),
    "saints": (56, 0, 61, 58, "brass"),
    "jingle": (10, 0, 48, 32, "sleigh"),
    "joy": (42, 45, 48, 43, "orchestra"),
    "twinkle": (8, 4, 49, 33, "pop"),
    "jacques": (21, 24, 45, 32, "swing"),
    "london": (71, 0, 48, 33, "march"),
    "mary": (22, 25, 0, 33, "swing"),
    "row": (73, 24, 48, 32, "lilt"),
    "yankee": (72, 105, 61, 58, "march"),
    "macdonald": (69, 105, 25, 32, "country"),
}
LEAD_LEVELS = {
    "valkyries": 0.79,
    "mountain": 0.82,
    "funeral": 0.73,
    "entertainer": 0.84,
    "tell": 0.69,
    "ballgame": 0.75,
    "saints": 0.70, "jacques": 0.62, "yankee": 0.70, "macdonald": 0.68,
}


def play(events, programs, bpm, bars):
    synth = Synth(samplerate=RATE, gain=-9)
    sf = synth.sfload(str(BANK))
    for ch, program in programs.items():
        synth.program_select(ch, sf, 128 if ch == 9 else 0, program, ch == 9)
        # Pan the guitar/keys opposite the brass and strings; keep bass centered.
        if ch in (1, 2):
            synth.control_change(ch, 10, 31 if ch == 1 else 97)
    scale = 60 / bpm * RATE
    out = np.zeros((round(4 * bars * 60 / bpm * RATE), 2), np.float32)
    cursor = 0

    def advance(end):
        if end > cursor:
            out[cursor:end] = np.frombuffer(
                synth.generate(end - cursor), dtype=np.float32
            ).reshape(-1, 2)

    for beat, velocity, ch, key in sorted(events):
        end = min(len(out), round(beat * scale))
        advance(end)
        cursor = end
        if velocity:
            synth.noteon(ch, key, velocity)
        else:
            synth.noteoff(ch, key)
    advance(len(out))
    return finish_stem(out)


def finish_stem(out):
    out[-2400:] *= np.linspace(1, 0, 2400)[:, None]
    return out * (0.135 / np.std(out))


def stems(song, arrangement=None):
    bpm, chords, phrases = score(song) if arrangement is None else arrangement
    return _stems(
        song,
        bpm,
        tuple(chords),
        tuple(tuple(tuple(note) for note in line) for line in phrases),
    )


def accompaniment(song, arrangement):
    """Describe the existing instrumental arrangement without opening the bank."""
    bpm, chords, phrases = arrangement
    solo, keys, pad, bass, style = BANDS[song]
    events = []

    def note(ch, at, duration, key, velocity):
        events.extend([(at, velocity, ch, key), (at + duration, 0, ch, key)])

    for phrase in phrases:
        for i, (at, d, key) in enumerate(phrase):
            note(0, at, d * 0.94, key, 102 if i == 0 else 91)
    lead = {"programs": {0: solo}, "events": sorted(events)}
    events.clear()
    march = style in ("march", "brass")
    swing = style in ("brass", "swing", "lilt")
    for bar, chord in enumerate(chords):
        low, triad = CHORDS[chord]
        start = bar * 4
        if style in ("ride", "waltz"):
            # Three dotted pulses in 9/8, or two three-beat waltz measures.
            pulses = 3 if style == "ride" else 2
            span = 4 / pulses
            for pitch in triad:
                note(2, start, 3.9, pitch, 65)
            for i in range(pulses):
                at = start + i * span
                note(3, at, span * 0.82, low + (7 if i == 1 else 0), 105)
                note(9, at, 0.2, 36, 72 if i else 98)
                for step in (1, 2):
                    note(1, at + step * span / 3, span / 4, triad[step], 79)
            continue
        final = bar == len(chords) - 1
        pickup = not final and (bar % 2 or bar == len(chords) - 2)
        # Walk into the next root on the upbeat. The last measure resolves.
        if pickup:
            next_root = CHORDS[chords[bar + 1]][0]
            note(3, start + 3.5, 0.42, next_root - 1, 98)
        upbeat = 2 / 3 if swing else 0.5
        if not final:
            note(9, start + 1 + upbeat, 0.21, 36, 97)
            if bar % 2 == 0 and not march:
                note(9, start + 2 + upbeat, 0.19, 36, 86)
        for k in triad:
            if style == "brass":
                for pos in (1, 3):
                    note(2, start + pos, 0.35, k, 75)
            else:
                note(2, start, 3.84, k, 64 if style != "orchestra" else 91)
        for i in range(4):
            at = start + i
            down = i % 2 == 0
            if down:
                note(
                    3,
                    at,
                    1.68 if style in ("orchestra", "pop") else 0.87,
                    low + (7 if i and not final else 0),
                    111,
                )
                note(9, at, 0.28, 36, 124 if not i else 117)
            else:
                note(9, at, 0.24, 38, 103 if style != "orchestra" else 72)
                if march or style in ("country", "swing"):
                    note(3, at, 0.42 if pickup and i == 3 else 0.72, low + 12, 87)
                if style in ("pop", "country", "sleigh", "brass", "lilt"):
                    note(9, at + 0.027, 0.17, 39, 94)
                if style in ("swing", "brass", "march"):
                    note(9, at - 0.25, 0.11, 38, 54)
            if style in ("orchestra", "march"):
                note(9, at + 0.5, 0.17, 38, 62)
            else:
                note(9, at, 0.22, 42, 75)
                note(
                    9,
                    at + (2 / 3 if swing else 0.5),
                    0.18,
                    83 if style == "sleigh" else 42,
                    85,
                )
            if i == 0 and bar % 4 == 0:
                note(9, at, 1, 49, 78)
            if pickup and i == 3:
                for j, k in enumerate((50, 47, 43) if bar % 4 == 3 else (38, 45, 43)):
                    note(9, at + 0.25 + j * 0.25, 0.18, k, 78 + 14 * j)
            elif down and i and not final:
                note(9, at + upbeat, 0.20, 46, 69)
            if final and i == 2:
                note(9, at, 0.95, 49, 82)
            if style in ("lilt", "country", "pop", "orchestra"):
                step = 2 / 3 if style == "lilt" else 0.5
                note(1, at, 0.74, triad[i % 3], 90)
                note(1, at + step, 0.29, triad[(i + 1) % 3], 72)
            else:
                for j, k in enumerate(triad):
                    note(
                        1, at + 0.018 * j, 0.48 if down else 0.72, k, 74 if down else 96
                    )
    return {
        "bpm": bpm,
        "bars": len(chords),
        "sampleRate": RATE,
        "frames": round(4 * len(chords) * 60 / bpm * RATE),
        "lead": lead,
        "harmony": {
            "programs": {1: keys, 2: pad, 3: bass},
            "events": sorted(e for e in events if e[2] != 9),
        },
        "kit": {"programs": {9: 0}, "events": sorted(e for e in events if e[2] == 9)},
        "mix": {
            "leadLevel": LEAD_LEVELS.get(song, 0.91),
            "kitLevel": {"funeral": 0.20, "mountain": 0.31, "entertainer": 0.28,
                         "ballgame": 0.32, "valkyries": 0.42}.get(song, 0.48 if style == "orchestra" else 0.6),
            "softenLead": style == "brass",
        },
    }


@lru_cache(maxsize=4)
def _stems(song, bpm, chords, phrases):
    plan = accompaniment(song, (bpm, chords, phrases))
    lead, harmony, kit = (
        play(plan[name]["events"], plan[name]["programs"], bpm, len(chords))
        for name in ("lead", "harmony", "kit")
    )
    return mix_stems(lead, harmony, kit, plan["mix"])


def mix_stems(lead, harmony, kit, settings):
    if settings["softenLead"]:
        # Soften the trumpet's high overtones to leave space for the voice.
        lead = sosfilt(butter(2, 1200, fs=RATE, output="sos"), lead, axis=0)
        lead *= 0.135 / np.std(lead)
        lead[-240:] *= np.linspace(1, 0, 240)[:, None]
    # Balance the rhythm kit independently from the melodic instruments.
    band = harmony + kit * settings["kitLevel"]
    # Short room reflections give the ensemble width without spreading the low end.
    room = sosfilt(
        butter(2, 210, fs=RATE, btype="highpass", output="sos"), band.mean(axis=1)
    )
    for side, ms in enumerate((13, 22)):
        delay = round(ms * RATE / 1000)
        band[delay:, side] += 0.18 * room[:-delay]
    band[-1200:] *= np.linspace(1, 0, 1200)[:, None]
    band *= 0.135 / band.std()
    return band, lead


def instrumental(song, arrangement=None):
    band, lead = stems(song, arrangement)
    # Brass and reeds have far more energy around speech consonants than
    # the bell and string programs. Keep their gain constant through vocals.
    level = LEAD_LEVELS.get(song, 0.91)
    mix = band * 0.78 + lead * level
    return mix * (0.125 / mix.std())


def preview(song):
    return np.tanh(1.5 * instrumental(song))
