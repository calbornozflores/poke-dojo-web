"""Build poke-dojo-web/data/description_distance.u8 from PokeAPI flavor
text + evolution lines, embedded locally via Ollama. Run manually; not part
of the deployed site. See README.md for prerequisites."""
from __future__ import annotations

import json
from pathlib import Path

from . import embed, fetch, matrix
from .text_build import compose_description

REPO_ROOT = Path(__file__).parent.parent.parent
POKEMON_JSON = REPO_ROOT / "data" / "pokemon.json"
OUT_PATH = REPO_ROOT / "data" / "description_distance.u8"
DEBUG_OUT = Path(__file__).parent.parent / "cache" / "composed_texts.json"


def load_pokemon_ids() -> list[int]:
    entries = json.loads(POKEMON_JSON.read_text())
    ids = [e["id"] for e in entries]
    assert ids == list(range(1, len(ids) + 1)), "expected contiguous ids 1..N"
    return ids


def main() -> None:
    ids = load_pokemon_ids()
    n = len(ids)
    print(f"Building description-distance matrix for {n} Pokemon...")

    print("Fetching species data (cached after first run)...")
    species_by_id = fetch.fetch_species(ids)

    chain_ids = {
        fetch.chain_id_from_url(species_by_id[pid]["evolution_chain"]["url"])
        for pid in ids
    }
    print(f"Fetching {len(chain_ids)} unique evolution chains (cached after first run)...")
    chains_by_id = fetch.fetch_evolution_chains(chain_ids)

    print("Composing per-Pokemon text...")
    texts: list[str] = []
    debug_rows = []
    for pid in ids:
        species = species_by_id[pid]
        chain_id = fetch.chain_id_from_url(species["evolution_chain"]["url"])
        chain = chains_by_id[chain_id]
        text, debug = compose_description(species, chain)
        texts.append(text)
        debug_rows.append(debug)
    DEBUG_OUT.parent.mkdir(parents=True, exist_ok=True)
    DEBUG_OUT.write_text(json.dumps(debug_rows, indent=1))

    print("Embedding via local Ollama (nomic-embed-text)...")
    embeddings = embed.embed_texts(ids, texts)
    print(f"  embeddings shape: {embeddings.shape}")

    print("Computing pairwise distance matrix...")
    dist = matrix.cosine_distance_matrix(embeddings)
    dist_norm = matrix.percentile_normalize(dist)
    dist_u8 = matrix.quantize(dist_norm)
    dist_u8 = matrix.enforce_symmetry(dist_u8)

    matrix.write_matrix(dist_u8, OUT_PATH)
    print(f"Wrote {OUT_PATH} ({OUT_PATH.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
