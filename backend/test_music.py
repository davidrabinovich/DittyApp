import unittest

import numpy as np
from music import RATE, instrumental, stems
from scores import SONGS, score


class Music(unittest.TestCase):
    def test_separate_instrumental_parts(self):
        for song in SONGS:
            bpm, chords, _ = score(song)
            band, lead = stems(song)
            for stem in (band, lead):
                self.assertEqual(stem.shape, (round(len(chords) * 240 / bpm * RATE), 2))
                self.assertTrue(np.all(np.isfinite(stem)))
                self.assertGreater(np.std(stem), 0.09)
                self.assertLess(np.std(stem), 0.2)
                self.assertAlmostEqual(stem[-1, 0], 0)
            self.assertFalse(np.allclose(band, lead))

    def test_custom_tempo_and_phrase_cut(self):
        _, chords, phrases = score("twinkle")
        short = (144.625, chords[:4], phrases[:2])
        x = instrumental("twinkle", short)
        self.assertEqual(x.shape, (round(4 * 240 / 144.625 * RATE), 2))
        self.assertFalse(np.allclose(x, instrumental("twinkle")[: len(x)]))
        self.assertIs(stems("twinkle", short)[0], stems("twinkle", short)[0])

    def test_stereo_width_and_vocal_room(self):
        for song in SONGS:
            with self.subTest(song=song):
                mix = instrumental(song)
                self.assertAlmostEqual(np.std(mix), 0.125, delta=0.003)
                self.assertGreater(np.std(mix[:, 1] - mix[:, 0]), 0.018)
                self.assertGreater(np.std(mix.mean(axis=1)), 0.107)
