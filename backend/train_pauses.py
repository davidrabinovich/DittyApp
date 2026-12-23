"""Train a regularized logistic pause classifier on NLTK Gutenberg fiction."""

import json
import re
import sys
from collections import Counter
from zipfile import ZipFile

import numpy as np
from prosody import MODEL, TOKEN, features
from scipy.optimize import minimize
from scipy.sparse import csr_matrix
from scipy.special import expit


def examples(archive, names):
    for name in names:
        text = archive.read("gutenberg/" + name + ".txt").decode("latin1").lower()
        for sentence in re.split(r"[.!?]", text):
            matches = list(TOKEN.finditer(sentence))
            words = [m.group() for m in matches]
            for i in range(1, len(words)):
                gap = sentence[matches[i - 1].end() : matches[i].start()]
                yield tuple(features(words, i)), bool(re.search(r"[,;:]|--", gap))


def train(archive):
    rows = list(
        examples(
            archive,
            [
                "austen-emma",
                "austen-sense",
                "austen-persuasion",
                "bryant-stories",
                "carroll-alice",
            ],
        )
    )
    counts = Counter(f for xs, _ in rows for f in xs)
    vocab = {f: i for i, (f, n) in enumerate(counts.most_common(3000)) if n >= 40}
    cols = []
    starts = [0]
    for xs, _ in rows:
        cols.extend(vocab[f] for f in xs if f in vocab)
        starts.append(len(cols))
    x = csr_matrix((np.ones(len(cols)), cols, starts), shape=(len(rows), len(vocab)))
    y = np.array([int(label) for _, label in rows])

    def loss(w):
        z = x @ w
        return (
            np.logaddexp(0, z).sum() - y @ z + 2 * (w @ w),
            x.T @ (expit(z) - y) + 4 * w,
        )

    result = minimize(
        loss,
        np.zeros(len(vocab)),
        jac=True,
        method="L-BFGS-B",
        options={"maxiter": 200, "ftol": 1e-7},
    )
    if not result.success:
        raise RuntimeError(result.message)
    weights = {f: round(float(result.x[i]), 5) for f, i in vocab.items()}
    held = list(examples(archive, ["burgess-busterbrown"]))
    scores = np.array([sum(weights.get(f, 0) for f in xs) for xs, _ in held])
    labels = np.array([v for _, v in held], dtype=int)
    print(
        len(rows),
        "training boundaries,",
        len(held),
        "held out, log loss model vs constant:",
        np.logaddexp(0, scores * (1 - 2 * labels)).mean(),
        -np.log(np.where(labels, y.mean(), 1 - y.mean())).mean(),
    )
    MODEL.write_text(json.dumps(weights), encoding="utf8")


if __name__ == "__main__":
    with ZipFile(sys.argv[1]) as archive:
        train(archive)
