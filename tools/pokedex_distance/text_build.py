"""Compose the text each Pokemon gets embedded from: its latest flavor text
plus its evolutionary line, so family members share vocabulary and end up
closer in embedding space even when their flavor text reads very differently
(e.g. Pikachu vs Raichu)."""
from __future__ import annotations

import re

from .versions import latest_english_flavor_text

_WHITESPACE_RE = re.compile(r"[\s­\x0c]+")  # \x0c = form feed, ­ = soft hyphen


def clean_flavor_text(raw: str) -> str:
    """PokeAPI flavor text embeds literal newlines/form-feeds/soft-hyphens
    from the original game text boxes; normalize all of that to single spaces."""
    return _WHITESPACE_RE.sub(" ", raw).strip()


def flatten_evolution_chain(chain_node: dict) -> list[str]:
    """Recursively flatten a PokeAPI evolution-chain `chain` node into a flat
    list of every species name in the tree (depth-first), branches included."""
    names = [chain_node["species"]["name"]]
    for child in chain_node.get("evolves_to", []):
        names.extend(flatten_evolution_chain(child))
    return names


def evolution_line_sentence(chain_names: list[str]) -> str:
    return f"Evolutionary line: {', '.join(chain_names)}."


def compose_description(species: dict, evolution_chain: dict) -> tuple[str, dict]:
    """Returns (composed_text, debug_info)."""
    picked = latest_english_flavor_text(species["flavor_text_entries"])
    if picked is None:
        raise ValueError(f"No English flavor text for species {species['name']!r}")
    flavor_raw, version_used = picked
    flavor = clean_flavor_text(flavor_raw)

    chain_names = flatten_evolution_chain(evolution_chain["chain"])
    line = evolution_line_sentence(chain_names)

    text = f"{flavor} {line}"
    debug = {
        "name": species["name"],
        "version_used": version_used,
        "chain_names": chain_names,
    }
    return text, debug
