import unittest

from classical_scores import SONGS, score


class ClassicalScores(unittest.TestCase):
    def test_compound_call(self):
        _, chords, lines = score("valkyries")
        self.assertEqual(chords[:4], ["i", "i", "bIII", "bIII"])
        self.assertEqual(
            [p for _, _, p in lines[0]], [55, 60, 55, 60, 63, 60, 63, 60, 63, 67]
        )
        # 9/8, one dotted-quarter pulse spans four thirds of a catalog beat.
        for line in lines:
            first = line[0][0]
            for note, tick in zip(
                line, (0, 6, 9, 10, 12, 18, 24, 27, 28, 30), strict=True
            ):
                self.assertAlmostEqual((note[0] - first) * 4.5, tick)

    def test_chromatic_answer_and_tonic_close(self):
        _, _, lines = score("mountain")
        self.assertEqual([p for _, _, p in lines[1]], [66, 62, 66, 65, 61, 65])
        self.assertEqual([p for _, _, p in lines[2]], [60, 61, 63, 65, 67, 63, 67, 72])
        self.assertEqual([line[-1][2] for line in lines[3::4]], [70, 60])

    def test_march_pickup_and_dotted_answer(self):
        _, _, lines = score("funeral")
        self.assertEqual([p for _, _, p in lines[0]], [60, 60, 60, 60, 63, 62])
        self.assertEqual([t for t, _, _ in lines[1]], [4, 4.75, 5, 5.75, 6])
        self.assertGreaterEqual(
            min(d for line in lines for _, d, _ in line) * 60 / score("funeral")[0],
            0.18,
        )
        self.assertEqual([p for _, _, p in lines[2]], [72, 70, 68, 67, 67, 63])

    def test_phrase_grid(self):
        for song in SONGS:
            with self.subTest(song=song):
                bpm, chords, lines = score(song)
                self.assertTrue(17 <= 240 * len(chords) / bpm <= 19.8)
                width = len(chords) * 4 / len(lines)
                for i, phrase in enumerate(lines):
                    self.assertEqual(phrase[0][0], i * width)
                    self.assertTrue(5 <= len(phrase) <= 10)
                    self.assertLess(sum(phrase[-1][:2]), (i + 1) * width)
                    for _, duration, pitch in phrase:
                        self.assertGreaterEqual(duration * 60 / bpm, 0.12)
                        self.assertTrue(55 <= pitch <= 72)
                self.assertEqual(lines[-1][-1][2], 60)
