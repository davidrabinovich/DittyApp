"""Export the current scores and pause classifier as portable JSON data.

Each note is [absolute start beat, duration in beats, MIDI pitch]. Chords
are in bar order. Short arrangements keep the same order and maxLines
thresholds as the renderer. This file does not include recordings, a voice
model, or the code needed to sing.
"""

import argparse
import json
from pathlib import Path

from arrangement import CONNECTORS, EDITS, STANDARD, UNFINISHED, cut, lyric_limit
from prosody import model
from scores import SONGS, score


def score_data(layout):
    bpm, chords, phrases = layout
    return {"bpm": bpm, "chords": chords, "phrases": phrases}


def catalog_data():
    return {
        "schemaVersion": 1,
        "beatsPerBar": 4,
        "songs": {
            song_id: {
                "title": title,
                "maxSyllables": lyric_limit(song_id),
                "score": score_data(score(song_id)),
                "shortArrangements": [
                    {"maxLines": count, "score": score_data(cut(song_id, count))}
                    for count in EDITS.get(song_id, STANDARD)
                ],
            }
            for song_id, title in SONGS.items()
        },
        "pauseModel": {
            "weights": model(),
            "connectors": sorted(CONNECTORS),
            "unfinished": sorted(UNFINISHED),
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path, help="Path of the generated JSON file")
    destination = parser.parse_args().destination
    encoded = json.dumps(catalog_data(), ensure_ascii=False, allow_nan=False, indent=2)
    destination.write_text(encoded + "\n", encoding="utf8", newline="\n")


if __name__ == "__main__":
    main()
