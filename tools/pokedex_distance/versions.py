"""Canonical oldest-to-newest ordering of mainline Pokemon game versions.

PokeAPI's flavor_text_entries carry a version name but no real-world release
date, and the /version endpoint's own ordering is just insertion order (it
interleaves side releases like Colosseum/XD out of chronological order). This
list is hand-curated from actual Pokemon release history so we can pick each
species' *latest* English flavor text deterministically.

Names are exactly PokeAPI's version.name values (confirmed against a live
fetch of https://pokeapi.co/api/v2/version?limit=100 while building this).
Anything from that endpoint not listed here (spinoffs with no meaningful
flavor text, or unreleased future titles) is treated as unranked and never
preferred over a ranked version.
"""

VERSION_ORDER: list[str] = [
    "red-japan", "green-japan", "blue-japan",
    "red", "blue", "yellow",
    "gold", "silver", "crystal",
    "ruby", "sapphire", "emerald", "firered", "leafgreen",
    "colosseum", "xd",
    "diamond", "pearl", "platinum", "heartgold", "soulsilver",
    "black", "white", "black-2", "white-2",
    "x", "y", "omega-ruby", "alpha-sapphire",
    "sun", "moon", "ultra-sun", "ultra-moon",
    "lets-go-pikachu", "lets-go-eevee",
    "sword", "shield",
    "the-isle-of-armor-sword", "the-isle-of-armor-shield",
    "the-crown-tundra-sword", "the-crown-tundra-shield",
    "brilliant-diamond", "shining-pearl", "legends-arceus",
    "scarlet", "violet",
    "the-teal-mask-scarlet", "the-teal-mask-violet",
    "the-indigo-disk-scarlet", "the-indigo-disk-violet",
    "legends-za",
]

_RANK = {name: i for i, name in enumerate(VERSION_ORDER)}


def rank(version_name: str) -> int:
    """Higher = newer. Unranked/unknown versions sort before everything ranked."""
    return _RANK.get(version_name, -1)


def latest_english_flavor_text(flavor_text_entries: list[dict]) -> tuple[str, str] | None:
    """Pick the flavor text from the newest version this species has an
    English entry for. Returns (text, version_name) or None if no English
    entry exists at all (shouldn't happen for the 1025 mainline dex)."""
    english = [e for e in flavor_text_entries if e["language"]["name"] == "en"]
    if not english:
        return None
    best = max(english, key=lambda e: rank(e["version"]["name"]))
    return best["flavor_text"], best["version"]["name"]
