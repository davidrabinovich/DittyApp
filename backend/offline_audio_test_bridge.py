"""Windows test driver for the same native code linked into the iPhone."""

import base64
import ctypes as c
import json
import sys

import numpy as np


class BackingEvent(c.Structure):
    _fields_ = [(name, c.c_int32) for name in ("frame", "velocity", "channel", "key")]


class AudioBridge:
    def __init__(self, world, backing, bank):
        self.world = c.CDLL(world)
        self.backing = c.CDLL(backing)
        self.bank = bank.encode("utf8")
        self.profile = None
        pointer = np.ctypeslib.ndpointer(np.float64, flags="C_CONTIGUOUS")
        integer = c.c_int
        self.world.ditty_world_dimensions.argtypes = [integer, integer, c.POINTER(integer), c.POINTER(integer)]
        self.world.ditty_world_analyze.argtypes = [pointer, integer, integer, integer, integer, *[pointer] * 4]
        self.world.ditty_world_output_count.argtypes = [integer, integer]
        self.world.ditty_world_synthesize.argtypes = [pointer, integer, pointer, pointer, integer, integer, integer, pointer]
        self.backing.ditty_backing_render.argtypes = [
            c.c_char_p, c.c_int32, c.c_int32, c.POINTER(c.c_int32),
            c.POINTER(BackingEvent), c.c_size_t,
            np.ctypeslib.ndpointer(np.float32, flags="C_CONTIGUOUS"),
        ]

    def analyze(self, samples):
        raw = np.frombuffer(base64.b64decode(samples), "<f4").astype(np.float64)
        frames, bins = c.c_int(), c.c_int()
        assert self.world.ditty_world_dimensions(len(raw), 24000, c.byref(frames), c.byref(bins)) == 0
        f0, times = np.zeros(frames.value), np.zeros(frames.value)
        spectrum = np.zeros((frames.value, bins.value))
        noise = np.zeros_like(spectrum)
        assert self.world.ditty_world_analyze(
            raw, len(raw), 24000, frames, bins, f0, times, spectrum, noise
        ) == 0
        self.profile = spectrum, noise
        return {"id": "current", "f0": f0.tolist(), "power": (10 * np.log10(1e-10 + spectrum.sum(axis=1))).tolist()}

    def synthesize(self, id, indices, pitch):
        assert id == "current"
        spectrum, noise = self.profile
        self.profile = None
        indices = np.asarray(indices)
        lower = indices.astype(int)
        upper = np.minimum(lower + 1, len(spectrum) - 1)
        fraction = (indices - lower)[:, None]
        env = spectrum[lower] * (1 - fraction) + spectrum[upper] * fraction
        ap = noise[lower] * (1 - fraction) + noise[upper] * fraction
        output = np.zeros(self.world.ditty_world_output_count(len(pitch), 24000))
        assert self.world.ditty_world_synthesize(
            np.asarray(pitch, dtype=np.float64), len(pitch), env, ap, env.shape[1], 24000, len(output), output
        ) == 0
        return {"samples": base64.b64encode(output.astype("<f4")).decode("ascii")}

    def discardAnalysis(self, id):
        assert id == "current"
        self.profile = None
        return {}

    def renderBacking(self, frames, programs, events):
        output = np.zeros(frames * 2, dtype=np.float32)
        events = (BackingEvent * len(events))(*(BackingEvent(*event) for event in events))
        assert self.backing.ditty_backing_render(
            self.bank, 24000, frames, (c.c_int32 * 16)(*programs), events, len(events), output
        ) == 0
        return {"samples": base64.b64encode(output.astype("<f4", copy=False)).decode("ascii")}


if __name__ == "__main__":
    bridge = AudioBridge(*sys.argv[1:])
    methods = {method: getattr(bridge, method) for method in ("analyze", "synthesize", "discardAnalysis", "renderBacking")}
    for line in sys.stdin:
        request = json.loads(line)
        print(json.dumps(methods[request["method"]](**request["args"])), flush=True)
