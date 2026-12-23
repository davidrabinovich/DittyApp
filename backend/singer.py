import itertools
import json
import re
from functools import lru_cache
from pathlib import Path

import espeakng_loader
import numpy as np
import onnx
import onnxruntime as ort
from onnx import TensorProto, helper
from phonemizer.backend import EspeakBackend
from phonemizer.backend.espeak.wrapper import EspeakWrapper

from phrasing import cues, fit
from phrasing import plan as phrase_plan
from prosody import boundary_scores
from scores import score

SR = 24000
MODELS = Path(__file__).parent / "models"
VOCAB = json.loads((MODELS / "config.json").read_text(encoding="utf8"))["vocab"]
EspeakWrapper.set_library(espeakng_loader.get_library_path())
EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
english = EspeakBackend("en-us", with_stress=True)
VOWELS = "AIWOYaiuɑɐɒæɔəɚɛɜɪʊʌᵻo"
PAIRS = {
    "eɪ": "A",
    "aɪ": "I",
    "aʊ": "W",
    "oʊ": "O",
    "ɔɪ": "Y",
    "tʃ": "ʧ",
    "dʒ": "ʤ",
    # In US English both vowels carry the R sound themselves. Holding a
    # plain vowel before a separate R delays the sound until the note ends.
    "ɝ": "ɚ",
    "ɜː": "ɚ",
    "ɹ̩": "ɚ",
    "g": "ɡ",
}


def lyrics(text):
    words = " ".join(
        re.findall(r"[a-z0-9]+(?:'[a-z]+)?", text.lower().replace("’", "'"))
    )
    if not words:
        raise ValueError("Enter some English words.")
    # Weak forms are normally lost when pronouncing words in isolation.
    weak = {"a": "ə", "of": "əv", "the": "ðə", "to": "tə", "and": "ənd"}
    if words in weak:
        return [weak[words] + " "]
    phones = english.phonemize([words])[0]
    for pair, phone in PAIRS.items():
        phones = phones.replace(pair, phone)
    result = []
    for word in phones.split():
        # eSpeak can emit an onset R immediately after an R-colored vowel
        # inside a word. Keep that articulation on the sustained vowel.
        word = word.replace("ɚɹ", "ɚ")
        word = "".join(c for c in word if c in VOCAB)
        nuclei = [i for i, c in enumerate(word) if c in VOWELS]
        if not nuclei:
            raise ValueError("Try spelling out the words phonetically.")
        cuts = [0]
        for a, b in itertools.pairwise(nuclei):
            cut = b - 1 if b > a + 1 and word[b - 1] not in "ːŋ" else b
            if word[cut] in "ˈˌ" and cut > a + 1 and word[cut - 1] not in "ːŋ":
                cut -= 1
            while cut > a + 1 and word[cut - 1] in "ˈˌ":
                cut -= 1
            cuts.append(cut)
        cuts.append(len(word))
        result.extend(word[a:b] for a, b in itertools.pairwise(cuts))
        result[-1] += " "
    return result


def plan(text, sizes, *, max_syllables=64):
    return phrase_plan(
        text, sizes, lyrics, boundary_scores(text), max_syllables=max_syllables
    )


@lru_cache(maxsize=1)
def voice():
    model = onnx.load(MODELS / "model_quantized.onnx")
    model.graph.output.append(
        helper.make_tensor_value_info(
            "/encoder/Gather_output_0", TensorProto.INT64, [None]
        )
    )
    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    session = ort.InferenceSession(
        model.SerializeToString(), options, providers=["CPUExecutionProvider"]
    )
    styles = np.fromfile(MODELS / "af_heart.bin", dtype=np.float32).reshape(-1, 256)
    return session, styles


def time_frames(frames, peak, span, f0, nucleus=None):
    """Stretch the voiced nucleus and retain the original consonant timing."""
    if span <= len(frames):
        return np.linspace(frames[0], frames[-1], span)
    start, stop = nucleus if nucleus is not None else (frames[0], frames[-1] + 1)
    first = last = peak
    while first > start and peak - first < 5 and f0[first - 1] > 0:
        first -= 1
    while last + 1 < stop and last - peak < 5 and f0[last + 1] > 0:
        last += 1
    length = last - first + 1 + span - len(frames)
    return np.concatenate(
        (
            np.arange(frames[0], first),
            np.linspace(first, last, length),
            np.arange(last + 1, frames[-1] + 1),
        )
    )


def word_releases(parts, notes):
    word_end = False
    for part, (at, _, _) in zip(parts, notes, strict=True):
        if part is not None:
            if word_end:
                yield at
            word_end = part.endswith(" ")


def synth(parts, notes, bpm):
    import pyworld as pw

    encoder, styles = voice()
    unit = 60 / bpm
    phrase = "".join(p or "" for p in parts).rstrip()
    # Keep the last vowel in connected speech. A following stop prevents
    # sentence-final creak. Crop before that consonant using the model timing.
    tokens = [0, *(VOCAB[c] for c in phrase + " tə"), 0]
    if len(tokens) > 510:
        raise ValueError("Please use shorter words.")
    style = styles[len(tokens) - 2 : len(tokens) - 1]
    raw, lengths = encoder.run(
        None,
        {
            "input_ids": np.array([tokens], np.int64),
            "style": style,
            "speed": np.array([0.9], np.float32),
        },
    )
    # Keep the articulation of each consonant. Stretch the vowel nucleus.
    raw = raw.ravel().astype(float)
    f0, times = pw.dio(raw, SR, f0_floor=90)
    f0 = pw.stonemask(raw, f0, times, SR)
    env = pw.cheaptrick(raw, f0, times, SR)
    noise = pw.d4c(raw, f0, times, SR)
    power = 10 * np.log10(1e-10 + env.sum(axis=1))
    bounds = np.r_[0, lengths.cumsum()] * 5
    cursor = 1
    # WORLD frames are 5 ms. Keep the initial attack, then allow 50 ms
    # for consonants so short vowels stay inside their own syllable.
    cuts = np.maximum(bounds - 10, 0)
    cuts[1] = max(0, bounds[1] - 18)
    slices = [np.arange(cuts[1])]
    for i, part in enumerate(parts):
        if part is None:
            continue
        j = i + 1
        while j < len(parts) and parts[j] is None:
            j += 1
        end = notes[j][0] if j < len(notes) else sum(notes[-1][:2])
        if j == len(parts):
            part = part.rstrip()
        span = round(end * unit * 200) - round(notes[i][0] * unit * 200)
        vowel = cursor + next(k for k, c in enumerate(part) if c in VOWELS)
        start = cuts[cursor]
        cursor += len(part)
        stop = max(start + 1, cuts[cursor])
        if j == len(parts):
            stop = max(start + 1, bounds[cursor + 1] - 19)
        vowel_start = int(np.clip(bounds[vowel] - 8, start, stop - 1))
        vowel_stop = int(np.clip(bounds[vowel + 1] - 8, vowel_start + 1, stop))
        candidates = np.arange(vowel_start, vowel_stop)
        center = (vowel_start + vowel_stop - 1) / 2
        weights = power[candidates] - 0.03 * (candidates - center) ** 2
        weights -= 40 * (f0[candidates] == 0)
        peak = candidates[np.argmax(weights)]
        slices.append(
            time_frames(np.arange(start, stop), peak, span, f0, (vowel_start, vowel_stop))
        )

    indices = np.concatenate(slices)
    t = (np.arange(len(indices)) - len(slices[0])) / 200
    pitch = np.full_like(t, float(notes[0][2]))
    for start, dur, key in notes:
        elapsed = t - start * unit
        active = elapsed >= 0
        pitch[active] = key + 0.14 * np.sin(2 * np.pi * 5.3 * t[active]) * np.clip(
            (elapsed[active] - 0.18) * 4, 0, 1
        )
    from scipy.ndimage import gaussian_filter1d

    hz = 440 * 2 ** ((gaussian_filter1d(pitch, 4) - 69) / 12)

    lower = indices.astype(int)
    upper = np.minimum(lower + 1, len(f0) - 1)
    fraction = (indices - lower)[:, None]
    spectrum = env[lower] * (1 - fraction) + env[upper] * fraction
    aperiodicity = noise[lower] * (1 - fraction) + noise[upper] * fraction
    sung = np.where(f0[np.rint(indices).astype(int)] > 0, hz, 0)
    audio = pw.synthesize(sung, spectrum, aperiodicity, SR)[len(slices[0]) * 120 :]
    # Re-articulate repeated notes even when a vowel spans both.
    for i, ((_, _, key), (next_start, _, next_key)) in enumerate(
        itertools.pairwise(notes)
    ):
        if key == next_key and parts[i + 1] is None:
            mid = round(next_start * unit * SR)
            radius = min(mid, len(audio) - mid, round(0.042 * SR))
            if radius > 0:
                audio[mid - radius : mid + radius] *= 1 - 0.48 * np.hanning(radius * 2)
    # A brief release before each new word preserves attacks on adjacent
    # consonants without interrupting the pitch inside a word.
    for at in word_releases(parts, notes):
        edge = round(at * unit * SR)
        width = min(edge, round(0.025 * SR))
        audio[edge - width : edge] *= np.linspace(1, 0.35, width)
    audio[-480:] *= np.linspace(1, 0, 480)
    return audio


def vocal_level(voice):
    """Keep active syllables about 6 dB above the 0.125 RMS instrumental."""
    from scipy.ndimage import uniform_filter1d

    power = uniform_filter1d(voice**2, round(0.12 * SR))
    # Limit gain on low-level breaths and unvoiced consonants.
    return voice * 0.26 / np.sqrt(0.012**2 + np.maximum(power, 0))


def render(song, text):
    from arrangement import arrange, fill_short_clip, lyric_limit
    from music import instrumental

    lines = plan(text, list(map(len, score(song)[2])), max_syllables=lyric_limit(song))
    arrangement, lines = arrange(song, lines)
    arrangement, lines = fill_short_clip(arrangement, lines, text)
    bpm, _, phrases = arrangement
    mix = instrumental(song, arrangement).astype(float)
    vox = np.zeros(len(mix))
    beat = SR * 60 / bpm
    clips = {}
    words = []
    for notes, line in zip(phrases, lines, strict=True):
        at = notes[0][0]
        relative = [(round(a - at, 6), round(d, 6), k) for a, d, k in notes]
        parts, group = fit(
            [syllable for word in line for syllable in word.syllables], relative
        )
        words.extend(cues(line, parts, group, at, bpm))
        key = tuple(parts), tuple(group)
        if key not in clips:
            clips[key] = synth(parts, group, bpm)
        clip = clips[key]
        start = round(at * beat)
        out = vox[start : start + len(clip)]
        out += clip[: len(out)]
    vox = vocal_level(vox)
    mix += vox[:, None]
    for seconds, gain in [(0.071, 0.075), (0.123, 0.05), (0.19, 0.035)]:
        delay = int(seconds * SR)
        mix[delay:] += gain * vox[:-delay, None]
    return np.tanh(1.5 * mix), words
