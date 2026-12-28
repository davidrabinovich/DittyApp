"""Place complete words at musical line breaks, then fit vowels to notes."""

import re
from functools import lru_cache
from typing import NamedTuple


class Word(NamedTuple):
    text: str
    syllables: list[str]


def plan(text, sizes, pronounce, boundary_scores=None, *, max_syllables=64):
    matches = list(re.finditer(r"[a-z0-9]+(?:['’][a-z]+)*", text, re.IGNORECASE))
    if not matches:
        raise ValueError("Enter some English words.")
    words = [Word(m.group(), pronounce(m.group())) for m in matches]
    syllables = sum(len(w.syllables) for w in words)
    if syllables > max_syllables:
        raise ValueError(
            f"Your lyrics have {syllables} syllables. Try {max_syllables} or fewer for this tune."
        )

    # Combine pause likelihood with syntax. A comma can encourage a breath,
    # but cannot by itself turn an opening into a refrain.
    breaks = {}
    clauses = set()
    for i, m in enumerate(matches[1:], 1):
        gap = text[matches[i - 1].end() : m.start()]
        next_word = m.group().lower()
        probability = boundary_scores.get(i, 0) if boundary_scores else 0
        conjunction = next_word in ("while", "when", "but", "because", "and", "then")
        if conjunction or probability >= 0.7:
            clauses.add(i)
        cue = 3 if conjunction else 0
        if next_word in ("with", "at", "from", "before", "after"):
            cue = 1
        if re.search(r"[,;:.!?\n]", gap):
            cue = max(cue, 2.6)
        breaks[i] = max(cue, probability * 3 if probability >= 0.25 else 0)

    target = sum(sizes) / len(sizes)

    @lru_cache(None)
    def divide(i):
        if i == len(words):
            return 0, []
        best = float("inf"), []
        length = 0
        for j in range(i + 1, len(words) + 1):
            length += len(words[j - 1].syllables)
            if length > max(10, target + 2) and j > i + 1:
                break
            cost, tail = divide(j)
            # A word onset needs space for consonants as well as the vowel.
            density = length + 0.4 * (j - i - 1)
            cost += (density - target) ** 2 + 10
            if words[j - 1].text.lower() in (
                "and",
                "the",
                "a",
                "with",
                "to",
                "at",
                "of",
            ):
                cost += 30
            if j < len(words):
                cost += 8 - 13 * breaks[j]
            if cost < best[0]:
                best = cost, [words[i:j], *tail]
        return best

    _, lines = divide(0)
    # Reserve a full verse for the supplied words before adding a refrain.
    if len(lines) >= len(sizes) or syllables >= 20:
        return lines
    # Keep a concluding clause for the final cadence. An opening must fit
    # twice in full within this score, without borrowing another chorus.
    boundary = len(words)
    for n in range(len(lines) - 1, 0, -1):
        boundary -= len(lines[n])
        if boundary in clauses and len(words) - boundary >= 2:
            if len(lines) + n <= len(sizes):
                return lines[:n] + lines
            # When the whole setup cannot fit twice, repeat a complete
            # opening only at a natural break before a modifier.
            if breaks.get(len(lines[0]), 0) >= 1 and len(lines[0]) >= 3:
                return lines[:1] + lines
            return lines

    # A short standalone lyric can repeat whole. Spare lines go to the band.
    passes = len(sizes) // len(lines)
    if syllables > 10:
        passes = min(passes, max(1, sum(sizes) // syllables))
    return lines * passes


def fit(line, notes):
    """Subdivide long beats for extra syllables or sing several notes per vowel."""
    notes = list(notes)
    # Reserve quick passing notes for vowel motion. Divide longer holds
    # first when too few attacks remain for the consonants.
    passing = sum(d < 0.25 for _, d, _ in notes)
    while len(notes) < len(line) + passing:
        i = max(
            range(len(notes)),
            key=lambda k: notes[k][1] * (0.76 if k == len(notes) - 1 else 1),
        )
        start, duration, key = notes[i]
        notes[i : i + 1] = [
            (start, duration / 2, key),
            (start + duration / 2, duration / 2, key),
        ]

    # Reserve the release before distributing the other syllables. Otherwise
    # moving a weak final syllable later adds the entire hold to its neighbor.
    if len(line) > 1 and ("ə" in line[-1] or line[-1].strip() == "i") and not line[-2].endswith(" "):
        a, d, key = notes[-1]
        release = min(0.9, d * 0.4)
        if d > 1.35:
            head = notes[:-1] + [(a, d - release, key)]
            parts, timed = fit(line[:-1], head)
            return parts + [line[-1]], timed + [(a + d - release, release, key)]

    # Allocate longer notes to stressed syllables or the final word.
    weak = {"ˈɔn ", "ðə ", "ə ", "əv ", "tə ", "ənd ", "æt "}
    weights = [0.58 if p in weak else 1.45 if "ˈ" in p else 1 for p in line]
    weights[-1] = 1.85
    scale = sum(d for _, d, _ in notes) / sum(weights)

    @lru_cache(None)
    def place(i, k):
        if i == len(line):
            return (0, []) if k == len(notes) else (float("inf"), [])
        best = float("inf"), []
        span = 0
        for end in range(k + 1, len(notes) - (len(line) - i - 1) + 1):
            span += notes[end - 1][1]
            cost, rest = place(i + 1, end)
            cost += (span / scale - weights[i]) ** 2
            if span < 0.25:
                cost += 12
            if line[i] in weak:
                cost += 6 * max(0, span - 0.65) ** 2
            # Keep the earlier boundary on floating-point ties across runtimes.
            if cost < best[0] - 1e-10:
                best = cost, [line[i]] + [None] * (end - k - 1) + rest
        return best

    parts = place(0, 0)[1]
    # Let a short connector share a held note with a stronger syllable.
    # Each split removes at least half a beat from the long segment.
    for i, (part, (a, d, key)) in enumerate(zip(parts, notes, strict=True)):
        if d >= 1.5 and part in weak and i < len(notes) - 1:
            notes[i : i + 1] = [(a, 0.5, key), (a + 0.5, d - 0.5, key)]
            return fit(line, notes)
    return parts, notes


def cues(line, parts, notes, at, bpm):
    starts = [a for part, (a, _, _) in zip(parts, notes, strict=True) if part]
    starts.append(sum(notes[-1][:2]))
    words = []
    i = 0
    for word in line:
        start = starts[i]
        i += len(word.syllables)
        words.append(
            {
                "text": word.text,
                "start": (at + start) * 60 / bpm,
                "end": (at + starts[i]) * 60 / bpm,
            }
        )
    return words
