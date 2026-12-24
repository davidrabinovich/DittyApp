import itertools
import json
import shutil
import subprocess
import unittest
from pathlib import Path

from arrangement import arrange_clip
from export_catalog import catalog_data
from phrasing import cues, fit
from scores import SONGS, score
from singer import lyrics, plan

ROOT = Path(__file__).resolve().parents[1]
NODE = shutil.which("node")
CASES = (
    "hello",
    "hey you",
    "Avery and I went to Universal on Saturday",
    "The extraordinary caterpillar turned into a beautiful butterfly before sunrise",
    "mary had a little lamb little lamb little lamb mary had a little lamb its fleece was white as snow",
    "is Avery coming then we can order lunch",
    "lev ate a lot of ziti then went to universal and puked on the simpsons ride",
    "my friends brought bread and tea",
    "an extraordinary blue butterfly, although it was hard to see",
    "we said go go go then left before sunrise",
    "incomprehensibility",
)


@unittest.skipUnless(NODE, "Node is required to compare the phone planner")
class OfflinePlanner(unittest.TestCase):
    def test_phone_preserves_the_current_tune_and_word_cues(self):
        fixtures = []
        expected = []
        for song, text in itertools.product(SONGS, CASES):
            lines = plan(text, list(map(len, score(song)[2])))
            (tempo, chords, phrases), lines = arrange_clip(song, lines, text)
            groups, words = [], []
            for line, notes in zip(lines, phrases, strict=True):
                at = notes[0][0]
                relative = [(round(a - at, 6), round(d, 6), k) for a, d, k in notes]
                parts, timed = fit([s for word in line for s in word.syllables], relative)
                groups.append({"start": at, "parts": parts, "notes": timed})
                words.extend(cues(line, parts, timed, at, tempo))
            fixtures.append({"song": song, "text": text, "phones": {w: lyrics(w) for w in text.replace(",", "").split()}})
            expected.append({"bpm": tempo, "chords": chords, "phrases": phrases, "groups": groups, "words": words})

        result = subprocess.run(
            [NODE, "--input-type=module", "-e", """
                import fs from 'node:fs';
                import { planClip } from './frontend/src/offline/planClip.js';
                const { catalog, fixtures } = JSON.parse(fs.readFileSync(0, 'utf8'));
                process.stdout.write(JSON.stringify(fixtures.map(({ song, text, phones }) =>
                  planClip(catalog, song, text, word => phones[word]))));
            """],
            input=json.dumps({"catalog": catalog_data(), "fixtures": fixtures}),
            capture_output=True,
            text=True,
            encoding="utf8",
            cwd=ROOT,
            check=True,
        )
        for fixture, actual, baseline in zip(
            fixtures, json.loads(result.stdout), json.loads(json.dumps(expected)), strict=True
        ):
            with self.subTest(song=fixture["song"], text=fixture["text"]):
                self.assertEqual(actual, baseline)
