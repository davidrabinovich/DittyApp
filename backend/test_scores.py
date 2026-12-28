import itertools
import unittest

from music import CHORDS
from scores import SONGS, score


class Scores(unittest.TestCase):
    def test_catalog(self):
        openings = {
            "saints": [60, 64, 65, 67],
            "twinkle": [60, 60, 67, 67],
            "jingle": [64, 64, 64, 64],
            "joy": [64, 64, 65, 67],
            "jacques": [60, 62, 64, 60],
            "london": [67, 69, 67, 65],
            "mary": [64, 62, 60, 62],
            "row": [60, 60, 60, 62],
            "yankee": [60, 60, 62, 64],
            "macdonald": [60, 60, 60, 55],
            "valkyries": [55, 60, 55, 60],
            "mountain": [60, 62, 63, 65],
            "funeral": [60, 60, 60, 60],
            "entertainer": [62, 63, 64, 72],
            "tell": [55, 55, 55, 55],
            "ballgame": [60, 72, 69, 67],
        }
        self.assertEqual(set(SONGS), set(openings))
        for song, opening in openings.items():
            with self.subTest(song=song):
                _, _, lines = score(song)
                self.assertEqual([note[2] for note in lines[0][:4]], opening)
                self.assertEqual(lines[-1][-1][2], 72 if song in {"ballgame", "entertainer"} else 60)
                self.assertTrue(all(5 <= len(line) <= (11 if song == "tell" else 10) for line in lines))

    def test_timing(self):
        for song in SONGS:
            with self.subTest(song=song):
                bpm, chords, lines = score(song)
                self.assertTrue(set(chords) <= set(CHORDS))
                self.assertTrue(12 <= 240 * len(chords) / bpm <= 20)
                notes = list(itertools.chain.from_iterable(lines))
                self.assertTrue(all(t >= 0 and d > 0 for t, d, _ in notes))
                for (t, d, _), (n, _, _) in itertools.pairwise(notes):
                    self.assertLessEqual(t + d, n + 1e-8)
                self.assertLessEqual(sum(notes[-1][:2]), 4 * len(chords))
                self.assertGreaterEqual(sum(notes[-1][:2]), 4 * len(chords) - 2)

    def test_macdonald_refrain(self):
        _, _, phrases = score("macdonald")
        for line in phrases[1::2]:
            self.assertEqual([k for _, _, k in line], [64, 64, 62, 62, 60])
            self.assertEqual([t % 8 for t, _, _ in line], [0, 1, 2, 3, 4])

    def test_saints_downbeats(self):
        _, chords, lines = score("saints")
        by_beat = {at: key for at, _, key in itertools.chain.from_iterable(lines)}
        self.assertEqual([by_beat[n] for n in range(12, 17)], [67, 64, 60, 64, 62])
        self.assertEqual(by_beat[24], 65)
        self.assertEqual(chords[6], "IV")
        self.assertEqual([by_beat[n] for n in range(28, 33)], [67, 64, 60, 62, 60])

    def test_jingle_first_ending(self):
        _, _, lines = score("jingle")
        self.assertEqual([t for t, _, _ in lines[2][-2:]], [11.5, 11.75])
        self.assertEqual([k for _, _, k in lines[3]], [62, 62, 64, 62, 67])

    def test_london_answer(self):
        _, chords, lines = score("london")
        self.assertEqual([k for _, _, k in lines[1]], [62, 64, 65, 64, 65, 67])
        self.assertEqual(chords[3], "I")

    def test_row_triplets(self):
        _, _, lines = score("row")
        for i, (beat, _, key) in enumerate(lines[2] + lines[3]):
            self.assertAlmostEqual(beat, 16 + 2 * i / 3)
            self.assertEqual(key, [72, 67, 64, 60][i // 3])

    def test_bad_song(self):
        with self.assertRaises(ValueError):
            score("unknown")
