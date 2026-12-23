"""Predict likely pauses from neighboring words without using user punctuation."""

import json
import math
import re
from functools import lru_cache
from pathlib import Path

MODEL = Path(__file__).parent / "models" / "pauses.json"
TOKEN = re.compile(r"[a-z0-9]+(?:['’][a-z]+)*", re.IGNORECASE)


def features(words, i):
    left, right = words[i - 1 : i + 1]
    yield "bias"
    yield "L:" + left
    yield "R:" + right
    yield "LR:" + left + " " + right
    yield "suffix:" + left[-3:]
    if i + 1 < len(words):
        yield "RR:" + right + " " + words[i + 1]


@lru_cache(maxsize=1)
def model():
    return json.loads(MODEL.read_text(encoding="utf8"))


def boundary_scores(text):
    words = TOKEN.findall(text.lower().replace("’", "'"))
    weights = model()
    return {
        i: 1 / (1 + math.exp(-sum(weights.get(f, 0) for f in features(words, i))))
        for i in range(1, len(words))
    }
