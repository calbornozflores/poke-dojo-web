# pokedex-distance

Offline builder for `data/description_distance.u8` — the precomputed
closeness matrix Daily Challenge looks up at guess time. This tool is not
part of the deployed site; it only produces one static data file that ships
with it.

## What it does

For each of the 1025 Pokémon already in `../data/pokemon.json`:

1. Fetches its Pokédex species data from PokeAPI and picks the **latest**
   English flavor text it has (per a hardcoded, hand-curated oldest→newest
   game-version ordering — PokeAPI itself doesn't expose real release dates).
2. Flattens its evolution chain to text (e.g. "pichu, pikachu, raichu"),
   given identically to every member of that chain so family members share
   vocabulary even when their flavor text reads very differently.
3. Embeds the composed text locally via Ollama (no cloud call).
4. Computes the full pairwise cosine-distance matrix, percentile-rank
   normalizes it (raw embedding distances between short Pokédex blurbs
   cluster narrowly — this spreads them back across the full [0,1] range so
   the game's close/warm/far color bands stay meaningful), and writes it as
   a quantized 1025×1025 byte matrix.

All PokeAPI responses and the embeddings themselves are cached under
`cache/` (gitignored), so re-running after a code tweak — say, a different
evolution-line phrasing — doesn't re-fetch anything or re-embed anything
unless the underlying text actually changed.

## Prerequisites

```bash
ollama pull nomic-embed-text   # ~270MB, one-time
```

## Run

```bash
cd tools
uv sync
uv run python -m pokedex_distance.main
```

Writes `../data/description_distance.u8` (~1.03MB). Takes a few minutes on
a cold run (species + evolution-chain fetches from PokeAPI, then local
embedding); seconds on a re-run once `cache/` is populated.

## Reading the output

Row-major, one byte per pair, `distance = matrix[(id_a-1)*1025 + (id_b-1)] / 255`.
Diagonal (self-distance) is always exactly `0`; every other pair is `1..255`
— `0` is reserved exclusively for "same Pokémon" so a very-close-but-wrong
guess is never visually indistinguishable from the correct answer.
