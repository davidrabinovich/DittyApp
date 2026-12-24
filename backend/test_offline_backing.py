import itertools
import base64
import json
import shutil
import subprocess
import unittest
from pathlib import Path

import numpy as np
from arrangement import cut
from music import accompaniment, finish_stem, mix_stems
from scores import SONGS, score

ROOT = Path(__file__).resolve().parents[1]
NODE = shutil.which("node")


@unittest.skipUnless(NODE, "Node is required to compare accompaniment plans")
class OfflineBacking(unittest.TestCase):
    def test_stereo_mix_matches_the_desktop_processing(self):
        frames = 6000
        rng = np.random.default_rng(45)
        stems = {name: rng.standard_normal((frames, 2), dtype=np.float32)
                 for name in ("lead", "harmony", "kit")}
        encoded = {name: base64.b64encode(data.tobytes()).decode("ascii")
                   for name, data in stems.items()}
        for song in ("saints", "joy", "row"):
            plan = accompaniment(song, score(song))
            band, lead = mix_stems(*(finish_stem(data.copy()) for data in stems.values()),
                                   plan["mix"])
            mixed = band * 0.78 + lead * plan["mix"]["leadLevel"]
            expected = (mixed * (0.125 / mixed.std())).astype(np.float32)
            result = subprocess.run(
                [NODE, "--input-type=module", "-e", """
                    import fs from 'node:fs';
                    import { mixBacking } from './frontend/src/offline/backing.js';
                    const { stems, plan } = JSON.parse(fs.readFileSync(0, 'utf8'));
                    const arrays = Object.fromEntries(Object.entries(stems).map(([name, encoded]) => {
                      const bytes = Buffer.from(encoded, 'base64');
                      return [name, new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4)];
                    }));
                    const result = mixBacking(plan, arrays);
                    process.stdout.write(Buffer.from(result.buffer).toString('base64'));
                """],
                input=json.dumps({"stems": encoded, "plan": {
                    "sampleRate": plan["sampleRate"], "frames": frames, "mix": plan["mix"],
                }}),
                capture_output=True,
                text=True,
                encoding="utf8",
                cwd=ROOT,
                check=True,
            )
            actual = np.frombuffer(base64.b64decode(result.stdout), np.float32).reshape(-1, 2)
            with self.subTest(song=song):
                np.testing.assert_allclose(actual, expected, rtol=0, atol=2e-7)

    def test_every_tune_keeps_the_desktop_events_for_full_and_cut_scores(self):
        inputs = []
        expected = []
        for song, lines in itertools.product(SONGS, (None, 3, 4, 6)):
            arrangement = score(song) if lines is None else cut(song, lines)
            bpm, chords, phrases = arrangement
            inputs.append({"song": song, "score": {"bpm": bpm, "chords": chords, "phrases": phrases}})
            expected.append(accompaniment(song, arrangement))

        result = subprocess.run(
            [NODE, "--input-type=module", "-e", """
                import fs from 'node:fs';
                import { planBacking } from './frontend/src/offline/backing.js';
                const inputs = JSON.parse(fs.readFileSync(0, 'utf8'));
                process.stdout.write(JSON.stringify(inputs.map(({ song, score }) =>
                  planBacking(song, score))));
            """],
            input=json.dumps(inputs),
            capture_output=True,
            text=True,
            encoding="utf8",
            cwd=ROOT,
            check=True,
        )
        for fixture, actual, baseline in zip(
            inputs, json.loads(result.stdout), json.loads(json.dumps(expected)), strict=True
        ):
            with self.subTest(song=fixture["song"], bars=actual["bars"]):
                self.assertEqual(actual, baseline)
