"""Regression checks against the historical editions in POPULAR_SOURCES.md."""

import unittest
from itertools import chain, pairwise

from popular_scores import SONGS, score


class PopularScores(unittest.TestCase):
    def test_rag_carries_last_syncopation_across_the_bar(self):
        _, _, lines = score("entertainer")
        self.assertEqual(lines[:2], [[(at - 16, d, k) for at, d, k in line] for line in lines[2:]])
        self.assertEqual([k for _, _, k in lines[0]], [62, 63, 64, 72, 64, 72, 64, 72])
        self.assertEqual([t for t, _, _ in lines[0]], [0, .5, 1, 1.5, 2.5, 3, 4, 4.5])
        self.assertGreater(lines[0][-1][1], 3)
        self.assertEqual([k for _, _, k in lines[1]], [74, 75, 76, 72, 74, 76, 71, 74, 72])
        self.assertEqual([t for t, _, _ in lines[1]], [8, 8.5, 9, 9.5, 10, 10.5, 11.5, 12, 13])

    def test_tell_gallop_and_response(self):
        _, _, lines = score("tell")
        self.assertEqual([k for _, _, k in lines[0]], [55] * 8 + [60, 62, 64])
        self.assertEqual([d for _, d, _ in lines[0][:8]], [.5, .5, 1, .5, .5, 1, .5, .5])
        self.assertEqual([k for _, _, k in lines[1]], [55] * 5 + [60, 64, 64, 62, 59, 55])
        self.assertEqual(lines[0], [(at - 16, d, k) for at, d, k in lines[2]])
        self.assertEqual([k for _, _, k in lines[3]], [62] * 5 + [60] * 3)
        self.assertEqual(lines[3][0][0], 25)  # eighth rest before the answer

    def test_ballgame_keeps_waltz_pulse_and_pickups(self):
        _, _, lines = score("ballgame")
        self.assertEqual([k for _, _, k in lines[0]], [60, 72, 69, 67, 64, 67, 62])
        for note, quarter in zip(lines[0], [0, 2, 3, 4, 5, 6, 9], strict=True):
            self.assertAlmostEqual(note[0], quarter * 2 / 3)
        self.assertAlmostEqual(lines[3][0][0], 24 - 2 / 3)
        self.assertAlmostEqual(lines[4][0][0], 32 - 4 / 3)
        self.assertEqual([k for _, _, k in lines[4]], [69, 71, 72, 72, 72, 71, 69, 67])
        self.assertEqual([k for _, _, k in lines[5]], [66, 67, 69, 71, 72])
        self.assertEqual([t for t, _, _ in lines[5][-3:]], [40, 42, 44])

    def test_singable_pacing(self):
        for song in SONGS:
            with self.subTest(song=song):
                bpm, bars, lines = score(song)
                self.assertTrue(17 <= len(bars) * 240 / bpm <= 20)
                notes = list(chain.from_iterable(lines))
                self.assertEqual(notes[0][0], 0)
                self.assertGreaterEqual(min(d for _, d, _ in notes) * 60 / bpm, .21)
                for (at, d, _), (nxt, _, _) in pairwise(notes):
                    self.assertLessEqual(at + d, nxt + 1e-8)
                for a, b in pairwise(lines):
                    self.assertLess(sum(a[-1][:2]), b[0][0])
                self.assertLess(sum(notes[-1][:2]), 4 * len(bars))
