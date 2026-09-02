"""Pairwise distance matrix: cosine distance on embeddings, then
percentile-rank normalized to [0,1] so the spread stays meaningful (raw
cosine distances between short Pokedex blurbs cluster narrowly thanks to
shared boilerplate phrasing) and quantized to a single byte per pair."""
from __future__ import annotations

from pathlib import Path

import numpy as np


def cosine_distance_matrix(embeddings: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(embeddings, axis=1, keepdims=True)
    normalized = embeddings / norms
    similarity = normalized @ normalized.T
    distance = 1.0 - similarity
    distance = (distance + distance.T) / 2  # A@A.T isn't always bit-exact symmetric
    return np.clip(distance, 0.0, 2.0)


def percentile_normalize(distance: np.ndarray) -> np.ndarray:
    """Rank every off-diagonal pair among all off-diagonal pairs and map
    ranks to [1/255, 1]. Diagonal forced to exactly 0.

    Byte 0 is reserved exclusively for "same Pokemon" — with ~1.05M
    off-diagonal pairs quantized to a single byte, mapping ranks to the full
    [0,1] range would round the ~2000 closest distinct pairs (e.g.
    Pichu vs. Pikachu) down to byte 0 too, making a very-close-but-wrong
    guess visually indistinguishable from the correct answer."""
    n = distance.shape[0]
    mask = ~np.eye(n, dtype=bool)
    off_diag = distance[mask]

    # argsort-based ranking (ties broken by original order, not averaged —
    # fine here, we only need a smooth spread across [0,1], not exact tie handling)
    order = np.argsort(off_diag)
    ranks = np.empty_like(order, dtype=np.float64)
    ranks[order] = np.arange(len(off_diag))
    rank_0_1 = ranks / (len(ranks) - 1)
    normalized_off_diag = (1 + rank_0_1 * 254) / 255  # in [1/255, 1]

    out = np.zeros_like(distance)
    out[mask] = normalized_off_diag
    np.fill_diagonal(out, 0.0)
    return out


def quantize(distance_0_1: np.ndarray) -> np.ndarray:
    return np.clip(np.round(distance_0_1 * 255), 0, 255).astype(np.uint8)


def enforce_symmetry(matrix_u8: np.ndarray) -> np.ndarray:
    """Rank-based normalization ties-breaks by array position, so even a
    bit-exact-symmetric input distance can rank (i,j) and (j,i) one integer
    apart — copy the upper triangle down instead of trusting the ranking
    step to have preserved symmetry itself."""
    upper = np.triu(matrix_u8, k=1)
    return upper + upper.T


def write_matrix(matrix_u8: np.ndarray, out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(matrix_u8.tobytes(order="C"))
