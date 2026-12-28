"""Short vocal arrangements. Each line ends with a small breath."""

import classical_scores
import popular_scores

SONGS = {
    "saints": "When the Saints Go Marching In",
    "twinkle": "Twinkle, Twinkle, Little Star",
    "jingle": "Jingle Bells",
    "joy": "Ode to Joy",
    "jacques": "Frère Jacques",
    "london": "London Bridge Is Falling Down",
    "mary": "Mary Had a Little Lamb",
    "row": "Row, Row, Row Your Boat",
    "yankee": "Yankee Doodle",
    "macdonald": "Old MacDonald Had a Farm",
    **classical_scores.SONGS,
    **popular_scores.SONGS,
}

# Lowercase g, a and b are below middle C. Lowercase c is an octave above it.
PITCH = {
    "g": 55,
    "a": 57,
    "b": 59,
    "C": 60,
    "D": 62,
    "E": 64,
    "F": 65,
    "G": 67,
    "A": 69,
    "c": 72,
}


def score(song):
    """Return tempo, chords per bar, and lines of (absolute beat, length, MIDI)."""
    if song in classical_scores.SONGS:
        return classical_scores.score(song)
    if song in popular_scores.SONGS:
        return popular_scores.score(song)
    phrases = []
    beat = 0

    def line(keys, lengths, beats=8, breath=0.2):
        # The cadence fills the remaining beats, less a short breath.
        nonlocal beat
        end = beat + beats
        notes = []
        for key, length in zip(keys[:-1], lengths, strict=True):
            notes.append((beat, length, PITCH[key]))
            beat += length
        notes.append((beat, end - beat - breath, PITCH[keys[-1]]))
        phrases.append(notes)
        beat = end

    if song == "saints":
        bpm = 112
        chords = "I I I I V I IV I I"
        beat = 2.5  # pickup
        line("CEFGCEFG", [0.5, 0.5, 0.5, 2.5, 0.5, 0.5, 0.5])
        line("CEFGECED", [0.5, 0.5, 0.5, 1, 1, 1, 1])
        # The F resolves onto the IV chord at beat 24.
        line("EEDCCEGGGF", [0.5, 0.5, 0.5, 1.5, 0.5, 0.5, 0.5, 0.5, 0.5], 8.5)
        line("EFGECDC", [0.5, 0.5, 1, 1, 1, 1], 7.5)
    elif song == "twinkle":
        bpm = 150
        chords = "I IV IV I I V I V I IV IV I"
        for keys in ("CCGGAAG", "FFEEDDC", "GGFFEED", "GGFFEED", "CCGGAAG", "FFEEDDC"):
            line(keys, [1] * 6)
    elif song == "jingle":
        bpm = 102
        chords = "I I IV V I I IV I"
        for final in (False, True):
            line("EEEEEE", [0.5, 0.5, 1, 0.5, 0.5], 4)
            line("EGCDE", [0.5] * 4, 4)
            if final:
                line("FFFFFEEE", [0.5] * 7, 4)
                line("GGFDC", [0.5] * 4, 4)
            else:
                line("FFFFFEEEE", [0.5] * 7 + [0.25], 4, breath=0.025)
                line("DDEDG", [0.5] * 4, 4)
    elif song == "joy":
        bpm = 116
        chords = "I I I V I I I I"
        for cadence in ("EDD", "DCC"):
            line("EEFGGFED", [1] * 7)
            line("CCDE" + cadence, [1, 1, 1, 1, 1.5, 0.5])
    elif song == "jacques":
        bpm = 125
        chords = "I I I I I I I I"
        line("CDECCDEC", [1] * 7)
        line("EFGEFG", [1, 1, 2, 1, 1])
        for _ in range(2):
            line("GAGFEC", [0.5, 0.5, 0.5, 0.5, 1], 4)
        line("CgCCgC", [1, 1, 2, 1, 1])
    elif song == "london":
        bpm = 128
        chords = "I I V I I I V I"
        for ending in ("DEFEFG", "DGEDC"):
            line("GAGFEFG", [1.5, 0.5, 1, 1, 1, 1])
            line(ending, [1, 1, 2, 1, 1] if ending == "DEFEFG" else [2, 2, 1.5, 0.5])
    elif song == "mary":
        bpm = 120
        chords = "I I V I I I V I"
        line("EDCDEEE", [1] * 6)
        line("DDDEGG", [1, 1, 2, 1, 1])
        line("EDCDEEEE", [1] * 7)
        line("DDEDC", [1, 1, 1, 1])
    elif song == "row":
        bpm = 114
        chords = "I I I I I I V I"
        triplet = 2 / 3
        lilt = [2 * triplet, triplet] * 2
        line("CCCDE", [2, 2, *lilt[:2]])
        line("EDEFG", lilt)
        line("cccGGG", [triplet] * 5, 4)
        line("EEECCC", [triplet] * 5, 4)
        line("GFEDC", lilt)
    elif song == "yankee":
        bpm = 136
        chords = "I I I V I IV V I"
        line("CCDECEDg", [1] * 7)
        line("CCDECb", [1, 1, 1, 1, 2])
        line("CCDEFEDC", [1] * 7)
        line("bgabCC", [1, 1, 1, 1, 2])
    elif song == "macdonald":
        bpm = 132
        chords = "I IV I I I IV I I"
        for _ in range(2):
            line("CCCgaag", [1] * 6)
            line("EEDDC", [1] * 4)
    else:
        raise ValueError("Choose a song.")
    return bpm, chords.split(), phrases
