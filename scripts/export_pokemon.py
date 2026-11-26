#!/usr/bin/env python3
"""One-time export of poke-dojo's Pokemon table to a static JSON file.

Reads /Users/calbornozflores/code/personal/poke-dojo/data/pokemon.db
(read-only) and writes ../data/pokemon.json. Run once; poke-dojo-web has
no live dependency on poke-dojo afterward. Re-run by hand if poke-dojo's
Pokemon data ever changes.
"""
import json
import sqlite3
import urllib.request
from pathlib import Path

SRC_DB = Path.home() / "code/personal/poke-dojo/data/pokemon.db"
OUT_JSON = Path(__file__).parent.parent / "data" / "pokemon.json"

GRAPHQL = "https://graphql.pokeapi.co/v1beta2"
ES_QUERY = '{ pokemonspeciesname(where:{language:{name:{_eq:"es"}}}){pokemon_species_id name} }'


def fetch_spanish_names() -> dict[int, str]:
    """Spanish display names (PokeAPI language "es"), keyed by Pokedex number."""
    req = urllib.request.Request(
        GRAPHQL,
        data=json.dumps({"query": ES_QUERY}).encode(),
        headers={"Content-Type": "application/json", "User-Agent": "poke-dojo-web-export"},
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        rows = json.load(resp)["data"]["pokemonspeciesname"]
    return {r["pokemon_species_id"]: r["name"] for r in rows}


ARTWORK_BASE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork"


def main() -> None:
    con = sqlite3.connect(f"file:{SRC_DB}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    rows = con.execute(
        "SELECT id, name, sprite_url, type1, type2, generation FROM pokemon ORDER BY id"
    ).fetchall()
    con.close()

    es = fetch_spanish_names()
    pokemon = [
        {
            "id": r["id"],
            "name": r["name"],
            "name_es": es.get(r["id"], r["name"]),  # falls back to the slug
            "sprite_url": r["sprite_url"],
            "artwork_url": f"{ARTWORK_BASE}/{r['id']}.png",
            "type1": r["type1"],
            "type2": r["type2"],
            "generation": r["generation"],
        }
        for r in rows
    ]

    OUT_JSON.write_text(json.dumps(pokemon, separators=(",", ":")))
    print(f"Wrote {len(pokemon)} Pokemon to {OUT_JSON}")


if __name__ == "__main__":
    main()
