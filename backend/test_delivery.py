import unittest
from unittest.mock import patch

import numpy as np
from scores import score
from singer import SR, lyrics, synth


class Delivery(unittest.TestCase):
    def test_break_prediction(self):
        from prosody import boundary_scores

        p = boundary_scores("we went to the movies and then we went home")
        self.assertGreater(p[5], p[4])
        self.assertEqual(
            p, boundary_scores("we went to the movies, and then we went home")
        )

    def test_same_instruments_in_sung_mix(self):
        from arrangement import arrange
        from music import instrumental
        from singer import plan, render

        with patch("singer.synth", return_value=np.zeros(SR * 2)):
            audio, _ = render("saints", "Take me to the show tonight")
        layout, _ = arrange(
            "saints",
            plan("Take me to the show tonight", list(map(len, score("saints")[2]))),
        )
        np.testing.assert_allclose(
            audio, np.tanh(1.5 * instrumental("saints", layout)), atol=1e-6
        )

    def test_stressed_r_colored_vowels(self):
        self.assertIn("ˈɚ", lyrics("worked")[0])
        self.assertIn("ˈɚ", lyrics("jerked")[0])

    def test_sustained_vowels_carry_pitch(self):
        from singer import fit

        bpm, _, phrases = score("saints")
        notes = [(a - 2.5, d, k) for a, d, k in phrases[0]]
        parts, notes = fit(
            [p for word in ["Josh", "jerked", "Mason", "off"] for p in lyrics(word)],
            notes,
        )
        audio = synth(parts, notes, bpm)
        for start, duration, key in notes:
            if duration < 1:
                continue
            a = round((start + 0.45 * duration) * 60 / bpm * SR)
            frame = audio[a : a + 4800]
            spectrum = abs(np.fft.rfft(frame * np.hanning(len(frame)), SR))
            hz = round(440 * 2 ** ((key - 69) / 12))
            self.assertGreater(np.std(frame), 0.018)
            self.assertGreater(
                spectrum[hz - 8 : hz + 9].max(), spectrum[100:600].max() * 0.45
            )
