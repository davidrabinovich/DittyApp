import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from arrangement import CONNECTORS, EDITS, STANDARD, UNFINISHED, cut, lyric_limit
from prosody import model
from scores import SONGS, score


class CatalogExport(unittest.TestCase):
    def test_cli_exports_the_exact_scores_and_pause_weights(self):
        with tempfile.TemporaryDirectory() as temporary:
            destination = Path(temporary) / "singing catalog.json"
            exporter = Path(__file__).with_name("export_catalog.py")
            subprocess.run([sys.executable, str(exporter), str(destination)], check=True)
            catalog = json.loads(destination.read_text(encoding="utf8"))

        self.assertEqual(catalog["schemaVersion"], 1)
        self.assertEqual(catalog["beatsPerBar"], 4)
        self.assertEqual(list(catalog["songs"]), list(SONGS))
        self.assertEqual(catalog["pauseModel"]["weights"], model())
        self.assertEqual(catalog["pauseModel"]["connectors"], sorted(CONNECTORS))
        self.assertEqual(catalog["pauseModel"]["unfinished"], sorted(UNFINISHED))

        for song_id, title in SONGS.items():
            with self.subTest(song=song_id):
                entry = catalog["songs"][song_id]
                self.assertEqual(entry["title"], title)
                self.assertEqual(entry["maxSyllables"], lyric_limit(song_id))
                self.assert_score(entry["score"], score(song_id))
                variants = entry["shortArrangements"]
                self.assertEqual(
                    [variant["maxLines"] for variant in variants],
                    list(EDITS.get(song_id, STANDARD)),
                )
                for variant in variants:
                    self.assert_score(variant["score"], cut(song_id, variant["maxLines"]))

    def assert_score(self, exported, expected):
        bpm, chords, phrases = expected
        self.assertEqual(exported["bpm"], bpm)
        self.assertEqual(exported["chords"], chords)
        self.assertEqual(
            exported["phrases"],
            [[list(note) for note in phrase] for phrase in phrases],
        )
