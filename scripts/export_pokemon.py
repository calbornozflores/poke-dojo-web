#!/usr/bin/env python3
"""One-time export of poke-dojo's Pokemon table to a static JSON file.

Reads /Users/calbornozflores/code/personal/poke-dojo/data/pokemon.db
(read-only) and writes ../data/pokemon.json. Run once; poke-dojo-web has
no live dependency on poke-dojo afterward. Re-run by hand if poke-dojo's
Pokemon data ever changes.
"""
import json
import sqlite3
from pathlib import Path

SRC_DB = Path.home() / "code/personal/poke-dojo/data/pokemon.db"
OUT_JSON = Path(__file__).parent.parent / "data" / "pokemon.json"

ARTWORK_BASE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork"


def main() -> None:
    con = sqlite3.connect(f"file:{SRC_DB}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    rows = con.execute(
        "SELECT id, name, sprite_url, type1, type2, generation FROM pokemon ORDER BY id"
    ).fetchall()
    con.close()

    pokemon = [
        {
            "id": r["id"],
            "name": r["name"],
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
