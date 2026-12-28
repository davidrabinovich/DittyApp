"""Vocal excerpts from the editions documented in POPULAR_SOURCES.md."""

SONGS = {
    "entertainer": "The Entertainer",
    "tell": "William Tell Overture",
    "ballgame": "Take Me Out to the Ball Game",
}


def score(song):
    """Count in printed sixteenths, or in waltz quarters for Ball Game."""
    phrases = []

    def line(start, keys, lengths, *, breath=0.14):
        notes = []
        for pitch, length in zip(keys, lengths, strict=True):
            notes.append((start * pulse, length * pulse, pitch))
            start += length
        at, duration, pitch = notes[-1]
        notes[-1] = at, duration - breath, pitch
        phrases.append(notes)

    if song == "entertainer":
        # Include the chromatic pickup on both passes. Carry the high C
        # through the tie into the answering run, leaving a brief release.
        bpm, pulse = 104, 0.5
        chords = "I I IV I I I IV I"
        for start in (0, 32):
            line(start, [62, 63, 64, 72, 64, 72, 64, 72], [1, 1, 1, 2, 1, 2, 1, 7])
            line(start + 16, [74, 75, 76, 72, 74, 76, 71, 74, 72], [1, 1, 1, 1, 1, 2, 1, 2, 6])
    elif song == "tell":
        bpm, pulse = 104, 0.5
        chords = "I I I V I I V I"
        gallop = [1, 1, 2, 1, 1, 2, 1, 1, 2, 2, 2]
        line(0, [55] * 8 + [60, 62, 64], gallop)
        line(16, [55] * 5 + [60, 64, 64, 62, 59, 55], gallop)
        line(32, [55] * 8 + [60, 62, 64], gallop)
        # The cornet rests for an eighth before the closing answer.
        line(50, [62] * 5 + [60] * 3, [2, 1, 1, 2, 2, 2, 2, 2])
    elif song == "ballgame":
        # Two printed 3/4 measures per backing bar. The pickups into
        # "If" and "For it's" borrow time from the preceding holds.
        bpm, pulse = 152, 2 / 3
        chords = "I V I I I IV IV I I I V I"
        opening = [60, 72, 69, 67, 64, 67]
        line(0, [*opening, 62], [2, 1, 1, 1, 1, 3, 3], breath=0.3)
        line(12, opening, [2, 1, 1, 1, 1, 5], breath=0)
        line(24, [*opening, 62], [2, 1, 1, 1, 1, 3, 2], breath=0.25)
        line(35, [62, 60, 62, 64, 65, 67, 69], [1, 2, 1, 1, 1, 1, 4], breath=0.25)
        line(46, [69, 71, 72, 72, 72, 71, 69, 67], [1, 1, 3, 3, 1, 1, 1, 1], breath=0.1)
        line(58, [66, 67, 69, 71, 72], [1, 1, 3, 3, 5], breath=0)
    else:
        raise ValueError("Choose a song.")
    return bpm, chords.split(), phrases
