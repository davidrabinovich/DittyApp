"""Vocal reductions of historical scores documented in CLASSICAL_SOURCES.md."""

from itertools import pairwise

SONGS = {
    "valkyries": "Ride of the Valkyries",
    "mountain": "In the Hall of the Mountain King",
    "funeral": "Funeral March",
}


def score(song):
    phrases = []

    def line(pitches, onsets, beats=4):
        # Work from absolute onsets so the compound meter never drifts.
        start = len(phrases) * beats
        breath = min(0.16, (beats - onsets[-1]) * 0.1)
        intervals = pairwise((*onsets, beats - breath))
        phrases.append(
            [
                (start + a, b - a, key)
                for key, (a, b) in zip(pitches, intervals, strict=True)
            ]
        )

    if song == "valkyries":
        bpm = 104
        chords = "i i bIII bIII bIII bIII bVI i"
        # Two 9/8 measures per call. Keep the dotted-eighth, sixteenth,
        # eighth figure in a 3:1:2 ratio after mapping onto the 4-beat grid.
        call = [tick * 4 / 18 for tick in (0, 6, 9, 10, 12, 18, 24, 27, 28, 30)]
        line([55, 60, 55, 60, 63, 60, 63, 60, 63, 67], call, 8)
        line([63, 67, 63, 67, 70, 58, 63, 58, 63, 67], call, 8)
        line([63, 67, 63, 67, 70, 58, 63, 58, 63, 67], call, 8)
        line([63, 68, 65, 68, 72, 72, 60, 56, 60, 60], call, 8)
    elif song == "mountain":
        bpm = 110
        chords = "i i i bIII i i i i"
        for ending in ([70, 67, 63, 67, 70], [67, 63, 67, 72, 60]):
            line([60, 62, 63, 65, 67, 63, 67], [0, 0.5, 1, 1.5, 2, 2.5, 3])
            line([66, 62, 66, 65, 61, 65], [0, 0.5, 1, 2, 2.5, 3])
            line([60, 61, 63, 65, 67, 63, 67, 72], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5])
            line(ending, [0, 0.5, 1, 1.5, 2])
    elif song == "funeral":
        bpm = 74
        chords = "i bVI i i i i"
        march = [0, 1, 1.75, 2, 3, 3.75]
        answer = [0, 0.75, 1, 1.75, 2]
        line([60, 60, 60, 60, 63, 62], march)
        line([62, 60, 60, 60, 60], answer)
        for _ in range(2):
            line([72, 70, 68, 67, 67, 63], [0, 0.75, 1, 1.75, 2, 3])
        line([60, 60, 60, 60, 63, 62], march)
        line([62, 60, 60, 60, 60], answer)
    else:
        raise ValueError("Choose a song.")
    return bpm, chords.split(), phrases
