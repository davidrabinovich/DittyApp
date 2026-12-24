"""Compare the C sampler with the desktop binding when a local build is available."""

import ctypes as c
import os
import unittest

import numpy as np
from music import BANK, accompaniment
from scores import score
from tinysoundfont import Synth

LIBRARY = os.environ.get("DITTY_BACKING_TEST_LIBRARY")


class Event(c.Structure):
    _fields_ = [(key, c.c_int32) for key in ("frame", "velocity", "channel", "key")]


def desktop_stem(stem, sample_rate, frames, events):
    synth = Synth(samplerate=sample_rate, gain=-9)
    soundfont = synth.sfload(str(BANK))
    for channel, preset in stem["programs"].items():
        percussion = channel == 9
        synth.program_select(channel, soundfont, 128 if percussion else 0, preset, percussion)
        if channel in (1, 2):
            synth.control_change(channel, 10, 31 if channel == 1 else 97)

    output = np.empty((frames, 2), np.float32)
    cursor = 0
    for event in events:
        if event.frame > cursor:
            block = synth.generate(event.frame - cursor)
            output[cursor:event.frame] = np.frombuffer(block, dtype=np.float32).reshape(-1, 2)
            cursor = event.frame
        if event.velocity:
            synth.noteon(event.channel, event.key, event.velocity)
        else:
            synth.noteoff(event.channel, event.key)
    if frames > cursor:
        block = synth.generate(frames - cursor)
        output[cursor:] = np.frombuffer(block, dtype=np.float32).reshape(-1, 2)
    return output


@unittest.skipUnless(LIBRARY, "Build NativeBacking and set DITTY_BACKING_TEST_LIBRARY")
class NativeBacking(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.library = c.CDLL(LIBRARY)
        cls.render = cls.library.ditty_backing_render
        cls.render.argtypes = [
            c.c_char_p, c.c_int32, c.c_int32, c.POINTER(c.c_int32),
            c.POINTER(Event), c.c_size_t, c.POINTER(c.c_float),
        ]
        cls.render.restype = c.c_int32

    def test_desktop_stem_parity(self):
        for song in ("saints", "joy", "row"):
            plan = accompaniment(song, score(song))
            rate, frames = plan["sampleRate"], plan["frames"]
            samples_per_beat = 60 / plan["bpm"] * rate
            for name in ("lead", "harmony", "kit"):
                stem = plan[name]
                programs = (c.c_int32 * 16)(
                    *(stem["programs"].get(channel, -1) for channel in range(16))
                )
                events = (Event * len(stem["events"]))(
                    *(Event(min(frames, round(at * samples_per_beat)), velocity, channel, key)
                      for at, velocity, channel, key in stem["events"])
                )
                actual = np.empty((frames, 2), np.float32)
                with self.subTest(song=song, stem=name):
                    status = self.render(
                        os.fsencode(BANK), rate, frames, programs, events, len(events),
                        actual.ctypes.data_as(c.POINTER(c.c_float)),
                    )
                    self.assertEqual(status, 0)
                    expected = desktop_stem(stem, rate, frames, events)
                    np.testing.assert_allclose(actual, expected, rtol=0, atol=2e-6)

    def test_rejects_events_outside_output(self):
        programs = (c.c_int32 * 16)(0, *([-1] * 15))
        events = (Event * 1)(Event(9, 1, 0, 60))
        output = (c.c_float * 16)()
        status = self.render(os.fsencode(BANK), 24000, 8, programs, events, 1, output)
        self.assertEqual(status, -1)
