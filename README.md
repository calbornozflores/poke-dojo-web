# poke-dojo-web

Five Pokémon games, running entirely in your browser — no server, no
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
- **Sopa de letras** — word search with Pokémon names in Spanish. The level
  is an editable integer with no upper limit (starts at 1; the last one is
  remembered in this browser). `js/sopa-gen.js` maps level → difficulty:
  word count, allowed directions (→↓ up to all 8), name length and
  familiarity, grid density, crossings, look-alike names, decoy fragments and
  biased filler letters. Grid size saturates at 40×40; past that the level keeps
  rising through density and decoys. Tests: `node --test 'tests/*.test.mjs'`.
- **Memorice** — flip cards to find every copy of each Pokémon, in a chain: with
  N copies per Pokémon (2–6, a stepper), a wrong card anywhere in the chain turns
  the whole turn back down. Unbounded level like the sopa (`js/memorice-gen.js`:
  board capped at 96 cards, then look-alikes and a shorter preview keep raising it).
  Variants: a timed preview of all cards on/off, and the number of copies. The clock
  is informational. Two optional strict modes: *Juego perfecto* (preview on, any miss
  fails and restarts the level) and *Un error por carta* (no preview, each card may be
  part of one miss; turning it again must end in a hit). Failing costs the same Elo as
  abandoning a board. **Elo**: each board is an opponent rated by its difficulty; your
  result is misses vs. a perfect-memory bot's unavoidable misses (0 with preview),
  so hits and misses move your rating; abandoning a board after a miss counts as a
  loss at half weight. Tests: `node --test 'tests/*.test.mjs'`.

Finishing a Sopa or Memorice level starts a party (`js/celebrate.js`): that level's
Pokémon hop around the screen under confetti until you choose repeat or next level.

Progress — best scores, high scores, your Daily Challenge streak, Sopa levels/times and Memorice Elo/levels — is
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
