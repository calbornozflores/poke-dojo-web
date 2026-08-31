# poke-dojo-web

Three Pokémon quiz games, running entirely in your browser — no server, no
account, no login. This is a static client-side port of the game modes from
`poke-dojo` (a private FastAPI app): the scoring formulas, round mechanics,
and timers are ported as-is, but every backend call and database write has
been replaced with plain JavaScript and `localStorage`.

## Games

- **Dojo** — nine solo drills: Name It, Guess the Number, and Guess the Type,
  each in Easy / Medium / Hard. All unlocked from the start.
- **Battle Arena** — VS (two trainers, one keyboard: P1 = Q/W/E, P2 = I/O/P)
  and Solo (three lives, a timer that keeps tightening).
- **Daily Challenge** — the same mystery Pokémon for every visitor, every
  day, picked by a deterministic date formula (no server needed to keep it
  in sync). Guess by name and get closeness feedback.

Progress — best scores, high scores, and your Daily Challenge streak — is
saved to `localStorage` in your own browser. There's no account and no
shared leaderboard; nothing you do here is visible to anyone else.

## Run locally

No build step. Either open `index.html` directly, or serve the folder so
`fetch()` can load `data/pokemon.json`:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Deploy

GitHub Pages, serving the repository root directly (Settings → Pages →
Deploy from branch → `main` / `/root`). No CI, no build.

## Data

`data/pokemon.json` is a one-time export (see `scripts/export_pokemon.py`)
of Pokémon names, sprites, types, and generation — nothing else is fetched
at runtime. There's no live dependency on poke-dojo; re-run the export
script by hand if the source data ever changes.
