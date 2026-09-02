"""PokeAPI fetch + on-disk cache. Re-runs after a code tweak should not
re-hit the network at all."""
from __future__ import annotations

import json
import re
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import httpx

CACHE_DIR = Path(__file__).parent.parent / "cache"
SPECIES_CACHE = CACHE_DIR / "species"
EVOLUTION_CACHE = CACHE_DIR / "evolution"

BASE_URL = "https://pokeapi.co/api/v2"
_CHAIN_ID_RE = re.compile(r"/evolution-chain/(\d+)/?$")


def _get_cached_or_fetch(client: httpx.Client, url: str, cache_path: Path) -> dict:
    if cache_path.exists():
        return json.loads(cache_path.read_text())
    resp = client.get(url, timeout=30)
    resp.raise_for_status()
    data = resp.json()
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    cache_path.write_text(json.dumps(data))
    return data


def fetch_species(pokemon_ids: list[int]) -> dict[int, dict]:
    SPECIES_CACHE.mkdir(parents=True, exist_ok=True)
    results: dict[int, dict] = {}
    with httpx.Client() as client:
        with ThreadPoolExecutor(max_workers=8) as pool:
            futures = {
                pool.submit(
                    _get_cached_or_fetch,
                    client,
                    f"{BASE_URL}/pokemon-species/{pid}/",
                    SPECIES_CACHE / f"{pid}.json",
                ): pid
                for pid in pokemon_ids
            }
            for fut in as_completed(futures):
                pid = futures[fut]
                results[pid] = fut.result()
    return results


def chain_id_from_url(evolution_chain_url: str) -> int:
    m = _CHAIN_ID_RE.search(evolution_chain_url)
    if not m:
        raise ValueError(f"Unexpected evolution_chain url: {evolution_chain_url}")
    return int(m.group(1))


def fetch_evolution_chains(chain_ids: set[int]) -> dict[int, dict]:
    EVOLUTION_CACHE.mkdir(parents=True, exist_ok=True)
    results: dict[int, dict] = {}
    with httpx.Client() as client:
        with ThreadPoolExecutor(max_workers=8) as pool:
            futures = {
                pool.submit(
                    _get_cached_or_fetch,
                    client,
                    f"{BASE_URL}/evolution-chain/{cid}/",
                    EVOLUTION_CACHE / f"{cid}.json",
                ): cid
                for cid in chain_ids
            }
            for fut in as_completed(futures):
                cid = futures[fut]
                results[cid] = fut.result()
    return results
