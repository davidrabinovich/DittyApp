import unittest
from io import BytesIO

import numpy as np
from app import app
from scipy.io.wavfile import read
from scores import SONGS, score
from singer import SR


class Preview(unittest.TestCase):
    def test_instrumental_melody(self):
        for slug in SONGS:
            with self.subTest(slug=slug):
                res = app.test_client().get("/api/preview/" + slug)
                self.assertEqual(res.mimetype, "audio/wav")
                rate, samples = read(BytesIO(res.data))
                bpm, chords, phrases = score(slug)
                self.assertEqual(rate, SR)
                self.assertEqual(len(samples), round(240 * len(chords) / bpm * SR))
                for notes in phrases:
                    a, d, k = notes[0]
                    x = samples[
                        round(a * 60 / bpm * SR) : round((a + d) * 60 / bpm * SR)
                    ]
                    x = x.mean(axis=1)
                    fft = abs(np.fft.rfft(x * np.hanning(len(x)), SR * 2))
                    # Brass and bells can be louder at a harmonic than the fundamental.
                    center = round(2 * 440 * 2 ** ((k - 69) / 12))
                    self.assertGreater(
                        fft[center - 10 : center + 11].max(), fft.max() * 0.25
                    )

    def test_unknown(self):
        self.assertEqual(app.test_client().get("/api/preview/unknown").status_code, 404)
