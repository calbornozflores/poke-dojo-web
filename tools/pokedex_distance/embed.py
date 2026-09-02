"""Local embeddings via Ollama's HTTP API. Never calls out to the network
beyond localhost — no cloud embedding provider."""
from __future__ import annotations

import json
from pathlib import Path

import httpx
import numpy as np

OLLAMA_URL = "http://localhost:11434/api/embed"
MODEL = "nomic-embed-text"
BATCH_SIZE = 64

CACHE_DIR = Path(__file__).parent.parent / "cache"
EMBEDDINGS_CACHE = CACHE_DIR / "embeddings.npy"
EMBEDDINGS_IDS_CACHE = CACHE_DIR / "embeddings_ids.json"


def ensure_model_available() -> None:
    resp = httpx.get("http://localhost:11434/api/tags", timeout=10)
    resp.raise_for_status()
    names = {m["name"] for m in resp.json().get("models", [])}
    if MODEL not in names and f"{MODEL}:latest" not in names:
        raise RuntimeError(
            f"Ollama model {MODEL!r} not found. Run: ollama pull {MODEL}"
        )


def embed_texts(ordered_ids: list[int], texts: list[str]) -> np.ndarray:
    """Returns an (N, D) float32 array in the same order as ordered_ids.
    Cached on disk keyed by the exact id ordering, so re-runs with identical
    input text skip the network entirely."""
    if (
        EMBEDDINGS_CACHE.exists()
        and EMBEDDINGS_IDS_CACHE.exists()
        and json.loads(EMBEDDINGS_IDS_CACHE.read_text()) == ordered_ids
    ):
        return np.load(EMBEDDINGS_CACHE)

    ensure_model_available()
    vectors: list[list[float]] = []
    with httpx.Client(timeout=120) as client:
        for start in range(0, len(texts), BATCH_SIZE):
            batch = texts[start : start + BATCH_SIZE]
            resp = client.post(OLLAMA_URL, json={"model": MODEL, "input": batch})
            resp.raise_for_status()
            data = resp.json()
            vectors.extend(data["embeddings"])
            print(f"  embedded {min(start + BATCH_SIZE, len(texts))}/{len(texts)}")

    arr = np.array(vectors, dtype=np.float32)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    np.save(EMBEDDINGS_CACHE, arr)
    EMBEDDINGS_IDS_CACHE.write_text(json.dumps(ordered_ids))
    return arr
