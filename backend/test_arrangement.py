import itertools
import unittest
from unittest.mock import patch

import numpy as np
from scores import SONGS, score
from singer import SR, plan, render

SHORT = "hey you"
MEDIUM = "lev puked on the simpsons ride at universal and then got married"
LONG = "we went to see the show and then we walked across the street and got some ice cream before we came home and went to sleep"


class Arrangement(unittest.TestCase):
    def test_saints_repeats_the_call_on_the_connected_answer(self):
        from arrangement import arrange_clip

        cases = [
            ("lev ate a lot of ziti then went to universal and puked on the simpsons ride",
             "lev ate a lot of ziti"),
            ("we went to see the show and drove home before the rain came",
             "we went to see the show"),
        ]
        score_layout = score("saints")
        sizes = list(map(len, score_layout[2]))
        for text, opening in cases:
            with self.subTest(text=text):
                layout, lines = arrange_clip("saints", plan(text, sizes), text)
                self.assertEqual(layout, score_layout)
                self.assertEqual([[w.text for w in line] for line in lines[:2]],
                                 [opening.split()] * 2)
                self.assertEqual([w.text for line in lines[1:] for w in line],
                                 text.split())
                with patch("singer.synth", return_value=np.zeros(SR)):
                    _, words = render("saints", text)
                call = words[:len(opening.split())]
                answer = words[len(call):2 * len(call)]
                self.assertLess(
                    max(b["start"] - a["start"] for a, b in itertools.pairwise(answer)),
                    max(b["start"] - a["start"] for a, b in itertools.pairwise(call)),
                )

    def test_short_clips_fill_time_with_lyrics_across_catalog(self):
        for song in SONGS:
            with self.subTest(song=song), patch("singer.synth", return_value=np.zeros(SR)):
                audio, words = render(song, SHORT)
                self.assertGreaterEqual(len(audio) / SR, 17)
                self.assertLessEqual(len(audio) / SR, 22)
                self.assertGreater(len(words), 2)
                self.assertEqual([word["text"] for word in words][-2:], SHORT.split())

    def test_repeat_stops_before_the_ending_clause(self):
        text = "lev ate a lot of ziti and went to universal"
        with patch("singer.synth", return_value=np.zeros(SR)):
            audio, words = render("london", text)
        lyric = " ".join(word["text"] for word in words)
        self.assertGreaterEqual(len(audio) / SR, 17)
        self.assertLessEqual(len(audio) / SR, 22)
        self.assertTrue(lyric.endswith(text))
        self.assertGreaterEqual(lyric.count("lev ate a lot of ziti"), 2)
        self.assertEqual(lyric.count("and went to universal"), 1)

    def test_repeat_preserves_the_score_and_tempo(self):
        from arrangement import arrange, fill_short_clip

        for song in SONGS:
            sizes = list(map(len, score(song)[2]))
            original, lines = arrange(song, plan(SHORT, sizes))
            extended, _ = fill_short_clip(original, lines, SHORT)
            bpm, chords, phrases = original
            new_bpm, new_chords, new_phrases = extended
            offset = 4 * (len(new_chords) - len(chords))
            with self.subTest(song=song):
                self.assertEqual(new_bpm, score(song)[0])
                self.assertEqual(bpm, new_bpm)
                self.assertEqual(new_chords[-len(chords):], chords)
                self.assertEqual(
                    [[(round(at - offset, 8), d, pitch) for at, d, pitch in phrase]
                     for phrase in new_phrases[-len(phrases):]],
                    [[(round(at, 8), d, pitch) for at, d, pitch in phrase]
                     for phrase in phrases],
                )

    def test_no_instrumental_break(self):
        with patch("singer.synth", return_value=np.zeros(SR)):
            audio, words = render("twinkle", MEDIUM)
        self.assertLessEqual(
            max(b["start"] - a["end"] for a, b in itertools.pairwise(words)), 0.2
        )
        self.assertLessEqual(len(audio) / SR, 20.01)

    def test_lengths_and_cadences_across_catalog(self):
        from arrangement import EDITS, STANDARD, arrange

        for song in SONGS:
            sizes = list(map(len, score(song)[2]))
            durations = []
            for text in (SHORT, MEDIUM, LONG, " ".join(["go"] * 60)):
                with self.subTest(song=song, text=text):
                    original = plan(text, sizes)
                    (tempo, chords, phrases), lines = arrange(song, original)
                    durations.append(240 * len(chords) / tempo)
                    if text == SHORT and song in ("saints", "mary", "london"):
                        self.assertLess(durations[-1], 15.5)
                    self.assertLessEqual(durations[-1], 20.01)
                    self.assertEqual(phrases[-1][-1][2], score(song)[2][-1][-1][2])
                    self.assertEqual(len(phrases), len(lines))
                    self.assertTrue(all(lines))
                    for i, (a, b) in enumerate(itertools.pairwise(phrases)):
                        rest = {("tell", 2): 1.14, ("ballgame", 1): 2 / 3}.get((song, i))
                        if rest:
                            self.assertAlmostEqual(b[0][0] - sum(a[-1][:2]), rest)
                            continue
                        self.assertAlmostEqual(
                            b[0][0] - sum(a[-1][:2]), 0.2, delta=0.19
                        )
                    result = [w.text for line in lines for w in line]
                    self.assertEqual(result[-len(text.split()) :], text.split())
                    if text == MEDIUM:
                        self.assertEqual(
                            result, [w.text for line in original for w in line]
                        )
            if EDITS.get(song, STANDARD):
                self.assertLess(durations[0], durations[-1])
            else:
                self.assertEqual(len(set(durations)), 1)

    def test_actual_lyric_limit_varies_by_melody(self):
        from arrangement import lyric_limit

        short_limit = lyric_limit("mary")
        long_limit = lyric_limit("jingle")
        self.assertLess(short_limit, long_limit)
        # Each word has two syllables. The text stays under the character cap.
        draft = " ".join(["hello"] * (short_limit // 2 + 1))
        with self.assertRaisesRegex(ValueError, "syllables"):
            render("mary", draft)
        with patch("singer.synth", return_value=np.zeros(SR)):
            _, words = render("jingle", draft)
        self.assertEqual([w["text"] for w in words][-len(draft.split()):], draft.split())

    def test_vocal_stands_above_band(self):
        from singer import vocal_level

        t = np.arange(SR * 2) / SR
        source = np.sin(t * 2 * np.pi * 320) * np.where(t < 1, 0.036, 0.18)
        x = vocal_level(source)
        for half in np.split(x, 2):
            self.assertGreater(np.std(half), 0.225)
            self.assertLess(np.std(half), 0.31)

    def test_mary_opening_and_response(self):
        from arrangement import arrange
        from scores import score
        from singer import plan

        text = "mary had a little lamb little lamb little lamb mary had a little lamb its fleece was white as snow"
        _, lines = arrange("mary", plan(text, list(map(len, score("mary")[2]))))
        self.assertEqual(
            [" ".join(w.text for w in line) for line in lines[:2]],
            ["mary had a little lamb", "little lamb little lamb"],
        )

    def test_full_verse_reaches_ending_before_repeating(self):
        from arrangement import arrange
        from scores import score
        from singer import plan

        text = "jingle bells jingle bells jingle all the way oh what fun it is to ride in a one horse open sleigh"
        _, lines = arrange("jingle", plan(text, list(map(len, score("jingle")[2]))))
        self.assertEqual([w.text for line in lines for w in line], text.split())
        self.assertEqual(
            [sum(len(w.syllables) for w in line) for line in lines[:2]], [6, 5]
        )

    def test_syllable_order_across_stress_patterns(self):
        from arrangement import arrange
        from phrasing import fit
        from scores import SONGS

        cases = [
            "electricity imagination communication",
            "extraordinary international celebrations",
            "can you hear the thunder in the distance",
            "a photographic encyclopedia of butterflies",
            "we saw a beautiful blue butterfly today",
            "my friends brought fresh bread and hot tea",
            "incomprehensibility",
            "the volunteers explored the museum and the aquarium",
        ]
        for song in SONGS:
            for text in cases:
                with self.subTest(song=song, text=text):
                    planned = plan(text, list(map(len, score(song)[2])))
                    (_, _, groups), lines = arrange(song, planned)
                    self.assertEqual(
                        [w.text for line in lines for w in line][-len(text.split()) :],
                        text.split(),
                    )
                    for line, notes in zip(lines, groups, strict=True):
                        expected = [p for w in line for p in w.syllables]
                        parts, timed = fit(expected, notes)
                        self.assertEqual([p for p in parts if p], expected)
                        self.assertEqual(len(timed), len(parts))
                        self.assertAlmostEqual(
                            sum(n[1] for n in notes), sum(n[1] for n in timed)
                        )
