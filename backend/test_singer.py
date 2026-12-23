import unittest

import numpy as np

from singer import SR, lyrics, synth


class Singing(unittest.TestCase):
    def test_r_colored_vowels_use_one_sustained_phone(self):
        for word, count in (
            ("universal", 4), ("version", 2), ("person", 2),
            ("Avery", 3), ("forever", 3), ("river", 2),
        ):
            with self.subTest(word=word):
                syllables = lyrics(word)
                self.assertEqual(len(syllables), count)
                self.assertTrue(any("ɚ" in part for part in syllables))
                self.assertNotIn("ɚɹ", "".join(syllables))
                self.assertNotIn("ɜɹ", "".join(syllables))
        self.assertIn("ɚ ", "".join(lyrics("river road")))
        self.assertTrue(lyrics("river road")[-1].startswith("ɹ"))

    def test_vowels(self):
        self.assertEqual(len(lyrics("Hello my beautiful world")), 7)
        self.assertEqual(len(lyrics("I like ice cream")), 4)
        with self.assertRaises(ValueError):
            lyrics("...")

    def test_pitch(self):
        notes = [(0, 1, 60), (1, 1, 64), (2, 1, 67)]
        audio = synth(lyrics("la la la"), notes, 100)
        for i, hz in enumerate([262, 330, 392]):
            start = int((i * 0.6 + 0.19) * SR)
            x = audio[start : start + 7200]
            spectrum = abs(np.fft.rfft(x * np.hanning(len(x)), SR))
            self.assertGreater(
                spectrum[hz - 6 : hz + 7].max(), spectrum[150:450].max() * 0.5
            )

    def test_dense_phrase_places_words_on_available_beats(self):
        from arrangement import distribute
        from phrasing import Word

        words = [Word(str(i), ["la "]) for i in range(10)]
        notes = [[(0, 1, 60), (1, 1, 62)], [(i, 1, 64) for i in range(2, 10)]]
        result = distribute([words[:6], words[6:]], notes)
        self.assertEqual(result, [words[:2], words[2:]])

    def test_vowel_sustain_retains_motion(self):
        from singer import time_frames

        result = time_frames(np.arange(20), 12, 80, np.ones(20) * 230)
        self.assertEqual(len(result), 80)
        self.assertTrue(np.all(np.diff(result) >= 0))
        self.assertGreater(len(np.unique(result[20:60])), 10)

    def test_sustain_keeps_consonant_frames_at_their_original_speed(self):
        from singer import time_frames

        result = time_frames(np.arange(24), 10, 90, np.ones(24) * 230, (9, 13))
        np.testing.assert_array_equal(result[:9], np.arange(9))
        np.testing.assert_array_equal(result[-11:], np.arange(13, 24))

    def test_sung_release_only_at_word_boundaries(self):
        from singer import word_releases

        parts = ["jˌuː", None, "nɪ", "vˈɜɹ", "səl ", "ənd "]
        notes = [(0, .5, 64), (.5, .5, 67), (1, 1, 67), (2, 2, 65),
                 (4, 1, 65), (5, 1, 67)]
        self.assertEqual(list(word_releases(parts, notes)), [5])

    def test_long_word_release(self):
        from phrasing import fit
        from scores import score
        from singer import plan

        text = "and went to universal"
        syllables = [s for word in plan(text, [10])[0] for s in word.syllables]
        parts, notes = fit(syllables, score("saints")[2][2])
        starts = [n[0] for p, n in zip(parts, notes) if p] + [sum(notes[-1][:2])]
        self.assertLessEqual(starts[-2] - starts[-3], 2.5)
        self.assertGreaterEqual(starts[-1] - starts[-2], 0.8)
