"""Fit complete lyric lines to consecutive musical phrases."""

import re
from functools import lru_cache
from itertools import accumulate, chain, pairwise

from phrasing import fit
from prosody import boundary_scores
from scores import score

# Musical edits retain a recognizable opening and the resolving cadence.
# Each selected phrase carries its original bars and harmony.
EDITS = {
    # These excerpts already fit a single clip. Keep pickups and answers intact.
    "valkyries": {}, "mountain": {}, "funeral": {},
    "entertainer": {}, "tell": {}, "ballgame": {},
    "saints": {3: (0, 2, 3)},
    "twinkle": {4: (0, 1, 2, 5), 5: (0, 1, 2, 4, 5)},
    "jingle": {4: (4, 5, 6, 7), 6: (0, 1, 4, 5, 6, 7)},
    "jacques": {3: (0, 1, 4), 4: (0, 1, 2, 4)},
    "row": {3: (0, 1, 4), 4: (0, 2, 3, 4)},
}
STANDARD = {3: (0, 1, 3)}
CONNECTORS = {"and", "but", "then", "because", "while", "when", "although", "so", "yet", "or"}
UNFINISHED = {"a", "an", "the", "of", "to", "with", "from", "for", "at", "in", "on"}


DEPENDENT_ENDINGS = {"and", "the", "a", "with", "to", "at", "of", "on", "into",
                     "its", "my", "your", "our", "their", "his", "her"}


def written_words(lines):
    # The planner repeats by reference, so even identical words typed at
    # different positions remain distinct.
    return list({id(word): word for line in lines for word in line}.values())


def lyric_limit(song):
    bpm, chords, phrases = score(song)
    # Budget one syllable per note and allow one subdivision in phrases
    # with room on a held note. Fast tunes also need time for consonants.
    note_budget = sum(len(phrase) + any(d >= 1.5 for _, d, _ in phrase)
                      for phrase in phrases)
    seconds = min(20, 240 * len(chords) / bpm)
    return min(note_budget, int(seconds * 2.85))


def cut(song, count):
    bpm, chords, phrases = score(song)
    choices = EDITS.get(song, STANDARD)
    indices = next((idx for n, idx in choices.items() if n >= count), None)
    if indices is None:
        return bpm, chords, phrases
    # Saints has a pickup. Removing its second eight beats keeps its later
    # off-beat phrases and IV chord aligned with the bar grid.
    first_bar = [int(p[0][0] // 4) for p in phrases] + [len(chords)]
    sections = []
    bars = []
    for i in indices:
        shift = 4 * (first_bar[i] - len(bars))
        sections.append([(a - shift, d, k) for a, d, k in phrases[i]])
        bars.extend(chords[first_bar[i] : first_bar[i + 1]])
    return bpm, bars, sections


def distribute(lines, phrases, pauses=None):
    """Preserve existing boundaries where possible, balancing syllables per beat."""
    words = list(chain.from_iterable(lines))
    boundaries = set(accumulate(map(len, lines)))
    syllables = list(accumulate((len(w.syllables) for w in words), initial=0))
    beats = [sum(note[1] for note in phrase) for phrase in phrases]
    density = syllables[-1] / sum(beats)
    counts = [len(phrase) for phrase in phrases]
    # Prefer a complete, syllable-for-note setting when the word ends align.
    if set(accumulate(counts)).issubset(syllables) and sum(counts) == syllables[-1]:
        ends = [0] + [syllables.index(n) for n in accumulate(counts)]
        # Move a dependent word across the breath without shifting earlier lines.
        for i in range(1, len(ends) - 1):
            if ends[i] - ends[i - 1] > 1 and words[ends[i] - 1].text.lower() in DEPENDENT_ENDINGS:
                ends[i] -= 1
        return [words[a:b] for a, b in pairwise(ends)]
    if len(lines) == len(phrases) and all(
        sum(len(w.syllables) for w in line) <= min(1.7 * density * span, len(notes) + 1)
        for line, span, notes in zip(lines, beats, phrases, strict=True)
    ):
        return lines

    @lru_cache(None)
    def best(i, start):
        if i == len(phrases):
            return (0, []) if start == len(words) else (float("inf"), [])
        choice = float("inf"), []
        for j in range(start + 1, len(words) - (len(phrases) - i - 1) + 1):
            cost, tail = best(i + 1, j)
            load = syllables[j] - syllables[start]
            cost += (load - density * beats[i]) ** 2
            cost += 2 * max(0, load - counts[i]) ** 2
            if j not in boundaries:
                cost += 6
            # Break rhythmic ties with learned breaths, favoring longer closing notes.
            if pauses and j < len(words):
                cost -= 0.001 * pauses.get(j, 0) * min(1.5, phrases[i][-1][1])
            if j < len(words) and words[j - 1].text.lower() in DEPENDENT_ENDINGS:
                cost += 24
            if cost < choice[0]:
                choice = cost, [words[start:j], *tail]
        return choice

    return best(0, 0)[1]


def arrange(song, lines):
    # Short, standalone hooks need fewer repetitions than a full verse.
    # The planner reuses a line object only for an automatic repetition.
    # Keep every word the writer actually supplied, even repeated lines.
    if all(line is lines[0] for line in lines):
        limit = (
            3
            if song not in ("jingle", "twinkle")
            and sum(len(w.syllables) for w in lines[0]) <= 5
            else 4
        )
        lines = lines[:limit]
    total = sum(len(w.syllables) for line in lines for w in line)
    count = len(lines)
    for size in EDITS.get(song, STANDARD):
        _, _, candidate = cut(song, size)
        if (
            abs(sum(map(len, candidate)) - total) <= 1
            and size <= sum(map(len, lines))
            and total >= 20
        ):
            count = size
            break
    bpm, chords, phrases = cut(song, count)
    # A long word can span several musical phrases. Group consecutive
    # phrases for the singer without changing any attack or rest.
    words = written_words(lines)
    syllables = sum(len(w.syllables) for w in words)
    crowded = syllables > 10 and len(words) < len(phrases) and total > 0.85 * sum(map(len, phrases))
    if not EDITS.get(song, STANDARD) and (sum(map(len, lines)) < len(phrases) or crowded):
        # Leave room for consonants when several long words meet a fast run.
        passes = max(1, int(sum(map(len, phrases)) * (0.85 if crowded else 1) / syllables))
        lines = [words] * passes
        groups = min(len(phrases), passes * len(words))
        edges = [int(i * len(phrases) / groups + 0.5) for i in range(groups + 1)]
        phrases = [list(chain.from_iterable(phrases[a:b])) for a, b in pairwise(edges)]
    lines = distribute(lines, phrases)
    return (bpm, chords, phrases), lines


def fill_short_clip(layout, lines, text):
    """Add intact opening measures, leaving the original ending in place."""
    bpm, chords, phrases = layout
    if 240 * len(chords) / bpm >= 17:
        return layout, lines

    # Repeated words in the planner are references to the original word.
    original = written_words(lines)
    syllables = list(accumulate(len(word.syllables) for word in original))
    pauses = boundary_scores(text)
    best = None
    for phrase_count in range(1, min(3, len(phrases))):
        opening = phrases[:phrase_count]
        bars = int(phrases[phrase_count][0][0] // 4)
        notes = sum(map(len, opening))
        for end, load in enumerate(syllables, 1):
            complete = end == len(original)
            if load > notes + phrase_count:
                break
            if end < phrase_count:
                continue
            if not complete and (end < 2 or load < notes * 0.45):
                continue
            before = original[end - 1].text.lower()
            if not complete and before in UNFINISHED | CONNECTORS:
                continue
            # Keep spelled refrains such as E I E I O together.
            if not complete and len(before) == 1 and len(original[end].text) == 1:
                continue
            boundary = pauses.get(end, 0)
            if complete:
                boundary = 0.65
            elif original[end].text.lower() in CONNECTORS:
                boundary += 0.7
            for copies in range(1, 9):
                seconds = 240 * (len(chords) + copies * bars) / bpm
                if seconds > 22:
                    break
                if seconds < 17:
                    continue
                cost = (
                    abs(seconds - 18.5) * 0.35
                    + max(0, seconds - 20)
                    + copies * 0.24
                    + abs(load - notes) / notes
                    - boundary * 2
                )
                if best is None or cost < best[0]:
                    best = cost, opening, bars, original[:end], copies

    if best is None:
        return layout, lines
    _, opening, bars, refrain, copies = best
    refrain_lines = distribute([refrain], opening)
    repeated_phrases = [
        [(at + 4 * bars * i, length, pitch) for at, length, pitch in phrase]
        for i in range(copies)
        for phrase in opening
    ]
    offset = 4 * bars * copies
    ending = [
        [(at + offset, length, pitch) for at, length, pitch in phrase]
        for phrase in phrases
    ]
    extended = bpm, chords[:bars] * copies + chords, repeated_phrases + ending
    return extended, refrain_lines * copies + lines


def saints_response(lines, text):
    """Use Saints' scored call, connected answer, and two ending phrases."""
    layout = score("saints")
    call, answer, *ending = layout[2]
    words = written_words(lines)
    syllables = list(accumulate(len(word.syllables) for word in words))
    pauses = boundary_scores(text)
    choices = []
    for end in range(2, len(words) - 1):
        count = syllables[end - 1]
        if count > min(len(call), len(answer)) + 1:
            break
        if count < 5 or words[end - 1].text.lower() in UNFINISHED | CONNECTORS:
            continue
        connector = words[end].text.lower() in CONNECTORS
        pause = pauses[end]
        if not connector and pause < 0.7:
            continue
        if syllables[-1] - count > sum(map(len, ending)) + len(ending):
            continue
        tail = distribute([words[end:]], ending)
        if any(sum(len(w.syllables) for w in line) > len(notes) + 1
               for line, notes in zip(tail, ending, strict=True)):
            continue
        quality = pause + 0.75 * connector - 0.12 * abs(count - 7)
        choices.append((quality, end, tail))
    if choices:
        _, end, tail = max(choices, key=lambda candidate: candidate[0])
        return layout, [words[:end], words[:end], *tail]


def complete_passes(phrases, words, pauses, bpm):
    def select(section):
        balanced = distribute([words], section)
        learned = distribute([words], section, pauses)
        if balanced == learned:
            return balanced

        def risks(lines):
            rushed = held = 0
            for line, phrase in zip(lines, section, strict=True):
                relative = [(round(a - phrase[0][0], 6), round(d, 6), k) for a, d, k in phrase]
                parts, notes = fit([s for word in line for s in word.syllables], relative)
                starts = [note[0] for note, part in zip(notes, parts, strict=True) if part]
                starts.append(notes[-1][0] + notes[-1][1])
                for start, end in pairwise(starts):
                    seconds = (end - start) * 60 / bpm
                    rushed += seconds < 0.18
                    held += seconds > 1.5
            return rushed, held

        return learned if all(a <= b for a, b in zip(risks(learned), risks(balanced))) else balanced

    middle = len(phrases) // 2
    halves = (phrases[:middle], phrases[middle:])
    count = sum(len(word.syllables) for word in words)
    if all(sum(map(len, half)) + len(half) >= count for half in halves):
        return [line for half in halves for line in select(half)]
    return select(phrases)


def arrange_clip(song, lines, text):
    words = written_words(lines)
    full = score(song)
    count = sum(len(word.syllables) for word in words)
    # Repeat the full hook on each two-bar phrase and share one pass
    # across the two fast one-bar runs in Row.
    if song in {"row", "macdonald"} and 5 <= count <= 7 and len(words) >= 2:
        bpm, chords, phrases = full
        hook_lines = [words] * len(phrases)
        if song == "row":
            hook_lines[2:4] = distribute([words], phrases[2:4], boundary_scores(text))
        shifted = [[(at + 8, d, pitch) for at, d, pitch in phrase] for phrase in phrases]
        return (bpm, chords[:2] + chords, [phrases[0], *shifted]), [words, *hook_lines]
    if count > 10 and len(words) >= len(full[2]):
        pauses = boundary_scores(text)
        # A conjunction after just a name can join the subject, not two clauses.
        can_repeat = re.search(r"[,;:.!?\n]\s*\S", text) or any(
            words[i].text.lower() in CONNECTORS or pauses.get(i, 0) >= 0.7
            for i in range(2, len(words) - 1)
        )
        if not can_repeat:
            layout, _ = fill_short_clip(full, distribute([words], full[2]), text)
            if len(words) >= len(layout[2]):
                return layout, complete_passes(layout[2], words, pauses, layout[0])

    if song == "saints":
        response = saints_response(lines, text)
        if response is not None:
            return response
    # Retain the answer and contrasting sections when the whole tune fits.
    if (all(line is lines[0] for line in lines) and 240 * len(full[1]) / full[0] >= 17
            and all(count <= len(phrase) + 1 for phrase in full[2])):
        layout, lines = full, [words] * len(full[2])
    else:
        layout, lines = arrange(song, lines)
        layout, lines = fill_short_clip(layout, lines, text)
    if count <= 2:
        bpm, _, phrases = layout
        for i, phrase in enumerate(phrases):
            seconds = sum(note[1] for note in phrase) * 60 / bpm
            if count == 1 and not EDITS.get(song, STANDARD) and seconds > 2.4:
                lines[i] = words * (3 if seconds > 4 else 2)
            elif seconds > 3 and len(phrase) >= 2 * count:
                chant = len(words) == 2 and len(phrase) >= 5 and phrase[-1][1] * 60 / bpm > 1.5
                lines[i] = words * (3 if chant and song in {"row", "macdonald"} else 2)
    return layout, lines
