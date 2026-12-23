import functools
import itertools
import operator
import unittest

from singer import fit, lyrics, plan

SHORT = "Zack likes to slurp monkey juice"
LONG = SHORT + " with Charlie Grill"


def labels(text):
    return text.split()


def lines(text, sizes):
    return [[word.text for word in line] for line in plan(text, sizes)]


class Phrasing(unittest.TestCase):
    def test_whole_short_repeats(self):
        for sizes in [[8, 8, 8, 9], [7] * 6, [6, 8, 5, 7]]:
            self.assertEqual(lines(SHORT, sizes), [labels(SHORT)] * len(sizes))

    def test_name_stays_together(self):
        for sizes in [[8, 8, 8, 9], [7] * 6]:
            result = lines(LONG, sizes)
            self.assertEqual(
                result,
                [labels(SHORT), labels("with Charlie Grill")] * (len(sizes) // 2),
            )

    def test_opening_before_full_line(self):
        opening = "Ethan learns Gemara with his GF"
        tail = "while she sings to him"
        self.assertEqual(
            lines(opening + " " + tail, [8] * 3),
            [labels(opening), labels(opening), labels(tail)],
        )

    def test_comma_never_adds_a_chorus(self):
        self.assertEqual(
            lines("Come dance with me, tomorrow morning", [7, 7]),
            [labels("Come dance with me"), labels("tomorrow morning")],
        )

    def test_note_lengths(self):
        for n in range(5, 10):
            notes = [(i, 1, 64) for i in range(n)]
            parts, timed = fit(lyrics(SHORT), notes)
            self.assertEqual([p for p in parts if p], lyrics(SHORT))
            self.assertEqual(len(parts), len(timed))
            self.assertEqual(sum(t[1] for t in timed), n)
            self.assertEqual(timed[-1][2], 64)

    def test_cues_follow_words_and_holds(self):
        from singer import cues

        line = plan(LONG, [8, 8])[0]
        parts, notes = fit(
            [s for w in line for s in w.syllables], [(i, 1, 64) for i in range(8)]
        )
        words = cues(line, parts, notes, 2, 120)
        self.assertEqual([w["text"] for w in words], SHORT.split())
        self.assertEqual(words[0]["start"], 1)
        self.assertEqual(words[-1]["end"], 5)
        self.assertTrue(
            all(a["end"] == b["start"] for a, b in itertools.pairwise(words))
        )
        self.assertGreaterEqual(words[-2]["end"] - words[-2]["start"], 1)

    def test_numbers_and_contractions(self):
        result = plan("I’ll sing 21 times", [7])
        self.assertEqual([w.text for w in result[0]], ["I’ll", "sing", "21", "times"])

    def test_concluding_clause_without_punctuation(self):
        from scores import SONGS, score

        intro = "i slurp soup out of cheese grates"
        ending = "and that makes me a fan"
        for slug in SONGS:
            result = lines(intro + " " + ending, list(map(len, score(slug)[2])))
            self.assertEqual(
                functools.reduce(operator.iadd, result, []),
                intro.split() * 2 + ending.split(),
            )

    def test_reduced_vowels(self):
        result = plan("out of a cup", [7])[0]
        self.assertEqual(result[1].syllables, ["əv "])
        self.assertEqual(result[2].syllables, ["ə "])

    def test_ride_stays_together_across_catalog(self):
        from scores import SONGS, score

        text = "lev puked on the simpsons ride at universal and then got married"
        for song in SONGS:
            result = lines(text, list(map(len, score(song)[2])))
            self.assertTrue(
                all("ride" in line for line in result if "simpsons" in line)
            )
            if song == "row":
                self.assertEqual(
                    functools.reduce(operator.iadd, result, []),
                    text.split()[:8] + text.split(),
                )

    def test_weak_ending_is_short_and_keeps_the_final_pitch(self):
        from scores import score

        for song in ["row", "jingle"]:
            notes = score(song)[2][1]
            parts, timed = fit(lyrics("at universal"), notes)
            self.assertLessEqual(
                sum(t[1] for t in timed[max(i for i, p in enumerate(parts) if p) :]),
                0.91,
            )
            self.assertEqual(timed[-1][2], notes[-1][2])
            self.assertAlmostEqual(sum(t[1] for t in notes), sum(t[1] for t in timed))

    def test_weak_word_does_not_take_the_longest_note(self):
        from scores import score

        line = plan("lev puked on the simpsons ride", [8])[0]
        parts, timed = fit(
            [part for w in line for part in w.syllables], score("saints")[2][0]
        )
        for word in ("on", "the"):
            i = parts.index(lyrics(word)[0])
            self.assertLessEqual(timed[i][1], 0.65)

    def test_complete_opening_before_two_short_clauses(self):
        text = "josh helped mason out with a latex glove and then painted his fence"
        for sizes in [[8, 8, 8, 9], [7, 6, 7, 5]]:
            output = lines(text, sizes)
            self.assertEqual(
                output,
                [labels("josh helped mason out")] * 2
                + [labels("with a latex glove"), labels("and then painted his fence")],
            )

    def test_model_boundary_supports_a_repeat(self):
        from phrasing import plan as arrange

        sentence = "hear the crowd shout go team go"
        result = arrange(sentence, [5, 5, 5], lyrics, boundary_scores={4: 0.98})
        self.assertEqual(
            [[w.text for w in line] for line in result],
            [labels("hear the crowd shout")] * 2 + [labels("go team go")],
        )

    def test_long_sentence_never_repeats_a_partial_opening(self):
        sentence = "take the bus to the station and walk to the beach with four good friends before the sun goes down"
        output = lines(sentence, [6, 6])
        self.assertEqual(list(itertools.chain.from_iterable(output)), sentence.split())

    def test_odd_phrase_count_leaves_instrumental_space(self):
        self.assertEqual(
            lines(LONG, [7] * 5), [labels(SHORT), labels("with Charlie Grill")] * 2
        )

    def test_setup_with_pause_before_location_stays_complete(self):
        from phrasing import plan as arrange

        text = "lev puked on the simpsons ride at universal and then got married"
        result = arrange(
            text, [5, 5, 6, 6, 5], lyrics, boundary_scores={6: 0.98, 8: 0.92}
        )
        self.assertEqual(
            [w.text for line in result for w in line], text.split()[:8] + text.split()
        )
