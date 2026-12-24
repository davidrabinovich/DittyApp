"""Compare the portable WORLD bridge with the desktop pyworld reference."""

import ctypes as c
import sys
from pathlib import Path

import numpy as np
import pyworld as pw


def verify(path):
    api = c.CDLL(str(Path(path).resolve()))
    ints = c.POINTER(c.c_int)
    vector = np.ctypeslib.ndpointer(np.float64, flags=("C_CONTIGUOUS",))
    api.ditty_world_dimensions.argtypes = [c.c_int, c.c_int, ints, ints]
    api.ditty_world_analyze.argtypes = [vector] + [c.c_int] * 4 + [vector] * 4
    api.ditty_world_output_count.argtypes = [c.c_int, c.c_int]
    api.ditty_world_synthesize.argtypes = [
        vector, c.c_int, vector, vector, c.c_int, c.c_int, c.c_int, vector
    ]

    rate = 24000
    frames = c.c_int()
    bins = c.c_int()
    assert api.ditty_world_dimensions(0, rate, c.byref(frames), c.byref(bins)) != 0
    assert api.ditty_world_dimensions(rate, rate, c.byref(frames), c.byref(bins)) == 0

    # An isolated periodic numerical test signal exercises voiced and unvoiced frames.
    phase = 2 * np.pi * 173 * np.arange(rate) / rate
    samples = 0.1 * np.sin(phase) + 0.02 * np.sin(2 * phase)
    samples[:rate // 10] = 0
    samples[-rate // 10:] = 0
    f0 = np.empty(frames.value)
    times = np.empty(frames.value)
    matrix_shape = (frames.value, bins.value)
    spectrogram = np.empty(matrix_shape)
    aperiodicity = np.empty(matrix_shape)
    analysis = (f0, times, spectrogram, aperiodicity)
    assert api.ditty_world_analyze(samples, rate, rate, frames.value, bins.value - 1, *analysis) != 0
    assert api.ditty_world_analyze(samples, rate, rate, frames.value, bins.value, *analysis) == 0

    expected_f0, expected_times = pw.dio(samples, rate, f0_floor=90)
    expected_f0 = pw.stonemask(samples, expected_f0, expected_times, rate)
    expected_spectrogram = pw.cheaptrick(samples, expected_f0, expected_times, rate)
    expected_aperiodicity = pw.d4c(samples, expected_f0, expected_times, rate)
    assert np.any(f0 > 0) and np.any(f0 == 0)
    for actual, expected in zip(
        analysis, (expected_f0, expected_times, expected_spectrogram, expected_aperiodicity), strict=True
    ):
        np.testing.assert_allclose(actual, expected, rtol=1e-7, atol=1e-10)

    changed_f0 = np.where(f0 > 0, 223.0, 0.0)
    expected_waveform = pw.synthesize(changed_f0, spectrogram, aperiodicity, rate)
    count = api.ditty_world_output_count(frames.value, rate)
    assert count == len(expected_waveform)
    waveform = np.empty(count)
    args = (changed_f0, frames.value, spectrogram, aperiodicity, bins.value, rate)
    assert api.ditty_world_synthesize(*args, count - 1, waveform) != 0
    assert api.ditty_world_synthesize(*args, count, waveform) == 0
    np.testing.assert_allclose(waveform, expected_waveform, rtol=1e-7, atol=1e-10)
    print("WORLD bridge matches desktop analysis and retargeted synthesis.")


if __name__ == "__main__":
    verify(sys.argv[1])
