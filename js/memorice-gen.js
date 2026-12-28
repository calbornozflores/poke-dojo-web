// Memorice — pure game logic (no DOM). Loaded in the browser as the global
// `MemoriceGen` and in Node tests via module.exports.
//
// A board holds `groups` Pokémon with `copies` cards each. A turn flips cards
// one at a time and must chain `copies` cards of the same Pokémon: the first
// card that breaks the chain is a miss and the whole turn is turned back down.
//
// Difficulty is a function of one unbounded integer, the level (like the
// sopa). The board is capped at MAX_CARDS; past that the level keeps rising
// through look-alike Pokémon and a shorter preview rather than size.

const MemoriceGen = (() => {
  const MAX_CARDS = 96;
  const MIN_COPIES = 2;
  const MAX_COPIES = 6;
  const BASELINE_RUNS = 24;

  // ---- helpers ----------------------------------------------------------
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Any input -> integer >= 1. Never throws, never returns NaN/Infinity.
  function sanitizeLevel(x) {
    const n = Math.floor(Number(x));
    if (Number.isNaN(n) || n < 1) return 1;
    if (!Number.isFinite(n) || n > Number.MAX_SAFE_INTEGER) return Number.MAX_SAFE_INTEGER;
    return n;
  }

  function sanitizeCopies(x) {
    const n = Math.floor(Number(x));
    if (Number.isNaN(n)) return MIN_COPIES;
    return Math.max(MIN_COPIES, Math.min(MAX_COPIES, n));
  }

  function shuffle(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // ---- level -> parameters ---------------------------------------------
  function paramsFor(levelIn, copiesIn = 2) {
    const n = sanitizeLevel(levelIn);
    const copies = sanitizeCopies(copiesIn);
    const rawGroups = Math.round(3 + 1.6 * Math.pow(n, 0.75));
    const groupCap = Math.floor(MAX_CARDS / copies);
    const groups = Math.max(2, Math.min(rawGroups, groupCap));
    const cards = groups * copies;
    // Seconds of preview per card shrinks with the level; floor of 1.5 s total.
    const perCard = 0.25 + 1.6 * Math.exp(-n / 80);
    return {
      level: n,
      copies,
      groups,
      cards,
      cols: Math.ceil(Math.sqrt(cards)),
      saturated: rawGroups > groupCap,
      perCard,
      previewSecs: Math.round(Math.max(1.5, cards * perCard) * 10) / 10,
      similarRate: Math.min(0.5, n / 200),         // chance a pick shares a type with one already chosen
      familiarity: Math.exp(-n / 30),              // 1 = Gen 1 heavy, 0 = uniform
    };
  }

  // Single number summarising how hard a (params, preview) pair is.
  // Monotone in level for fixed copies/preview.
  function difficulty(p, preview) {
    const previewFactor = preview ? 1 + 0.5 / p.perCard : 3.5;
    return p.cards * (p.copies - 1) * (1 + p.similarRate) * previewFactor;
  }

  // ---- dealing ----------------------------------------------------------
  function pickPokemon(pokemon, params, rng) {
    const pool = pokemon.filter((p) => p.artwork_url || p.sprite_url);
    const weight = (p) => (p.id <= 151 ? 1 + 7 * params.familiarity : 1);
    const chosen = [];
    const taken = new Set();

    function weightedPick(list) {
      let total = 0;
      for (const p of list) total += weight(p);
      let r = rng() * total;
      for (const p of list) {
        r -= weight(p);
        if (r <= 0) return p;
      }
      return list[list.length - 1];
    }

    let guard = 0;
    while (chosen.length < params.groups && guard++ < params.groups * 80) {
      let pick = null;
      if (chosen.length && rng() < params.similarRate) {
        const anchor = chosen[Math.floor(rng() * chosen.length)];
        const near = pool.filter((p) => !taken.has(p.id) && p.type1 === anchor.type1);
        if (near.length) pick = weightedPick(near);
      }
      if (!pick) {
        const c = weightedPick(pool);
        if (!taken.has(c.id)) pick = c;
      }
      if (pick) {
        taken.add(pick.id);
        chosen.push(pick);
      }
    }
    return chosen;
  }

  // -> { params, cards: [{ idx, gid, p }], pokemon: [p, ...] }
  function deal(pokemon, level, copies, seed) {
    const params = paramsFor(level, copies);
    const rng = mulberry32(seed);
    const chosen = pickPokemon(pokemon, params, rng);
    const cards = [];
    chosen.forEach((p, gid) => {
      for (let k = 0; k < params.copies; k++) cards.push({ gid, p });
    });
    shuffle(cards, rng);
    cards.forEach((c, idx) => { c.idx = idx; });
    return { params, cards, pokemon: chosen };
  }

  // ---- turn state machine ----------------------------------------------
  // Modes: "normal"; "perfect" (any miss fails the level); "once" (each card may
  // be part of one miss: turning it again must end in a hit, or the level fails).
  // "once" is always winnable with perfect memory: while a group is incomplete
  // its missing copy is among the unseen cards, so a miss only needs fresh ones.
  const MODES = ["normal", "perfect", "once"];

  // The modes fix the preview; only "normal" lets the player choose.
  function usesPreview(options) {
    if (options.mode === "perfect") return true;
    if (options.mode === "once") return false;
    return options.preview;
  }

  function createState(dealt, mode = "normal") {
    return {
      mode,
      burned: new Set(),       // card indices already used in a miss
      failed: false,
      cards: dealt.cards,
      copies: dealt.params.copies,
      groups: dealt.params.groups,
      found: new Set(),        // gids already discovered
      turn: [],                // card indices flipped in the current turn
      hits: 0,
      misses: 0,
      flips: 0,
    };
  }

  // Flip one card. Returns:
  //   { kind: "ignored" }
  //   { kind: "pending", cells }          chain still alive
  //   { kind: "hit",  cells, gid, won }   chain completed, group stays up
  //   { kind: "miss", cells, failed }     chain broken; caller turns `cells` down
  //                                       (failed: the mode ends the level here)
  // `cells` is every card flipped this turn, including this one.
  function flip(state, idx) {
    const card = state.cards[idx];
    if (state.failed || !card || state.found.has(card.gid) || state.turn.includes(idx)) return { kind: "ignored" };
    state.flips++;
    if (state.turn.length && state.cards[state.turn[0]].gid !== card.gid) {
      const cells = state.turn.concat(idx);
      state.turn = [];
      state.misses++;
      state.failed = state.mode === "perfect"
        || (state.mode === "once" && cells.some((i) => state.burned.has(i)));
      for (const i of cells) state.burned.add(i);
      return { kind: "miss", cells, failed: state.failed };
    }
    state.turn.push(idx);
    if (state.turn.length === state.copies) {
      const cells = state.turn;
      state.turn = [];
      state.found.add(card.gid);
      state.hits++;
      return { kind: "hit", cells, gid: card.gid, won: state.found.size === state.groups };
    }
    return { kind: "pending", cells: state.turn.slice() };
  }

  // ---- bots (used to calibrate the Elo) --------------------------------
  // A perfect-memory player: never repeats a flip it has already seen, so its
  // only misses are the unavoidable cost of exploring a board it was never shown.
  function simulatePerfectBlind(groups, copies, rng) {
    const gids = [];
    for (let g = 0; g < groups; g++) for (let k = 0; k < copies; k++) gids.push(g);
    shuffle(gids, rng);
    const known = new Map();     // idx -> gid
    const found = new Set();
    let misses = 0;

    while (found.size < groups) {
      const turn = new Set();
      let target = null;
      // a group whose copies are all known is cleared without any risk
      const counts = new Map();
      for (const [i, g] of known) if (!found.has(g)) (counts.get(g) || counts.set(g, []).get(g)).push(i);
      const complete = [...counts.entries()].find(([, idxs]) => idxs.length === copies);
      if (complete) { found.add(complete[0]); continue; }

      for (;;) {
        let idx = -1;
        if (target !== null) {
          for (const [i, g] of known) if (g === target && !turn.has(i)) { idx = i; break; }
        }
        if (idx < 0) {
          const unseen = [];
          for (let i = 0; i < gids.length; i++) if (!known.has(i) && !found.has(gids[i])) unseen.push(i);
          idx = unseen[Math.floor(rng() * unseen.length)];
        }
        known.set(idx, gids[idx]);
        if (target === null) target = gids[idx];
        else if (gids[idx] !== target) { misses++; break; }
        turn.add(idx);
        if (turn.size === copies) { found.add(target); break; }
      }
    }
    return misses;
  }

  const baselineCache = new Map();
  // Expected misses of the perfect-memory bot. With a preview the board is
  // shown first, so the floor is 0; the level's difficulty rating absorbs the
  // fact that humans can't hold 90 cards in their heads.
  function perfectMisses(groups, copies, preview) {
    if (preview) return 0;
    const key = `${groups}:${copies}`;
    if (!baselineCache.has(key)) {
      const rng = mulberry32(0x9e3779b1 ^ (groups * 131 + copies));
      let total = 0;
      for (let i = 0; i < BASELINE_RUNS; i++) total += simulatePerfectBlind(groups, copies, rng);
      baselineCache.set(key, total / BASELINE_RUNS);
    }
    return baselineCache.get(key);
  }

  // ---- Elo ---------------------------------------------------------------
  const ELO_START = 1000;

  // Rating of the "opponent": the board. Level 1, 2 copies, with preview = 1000.
  function opponentRating(params, preview) {
    const ref = difficulty(paramsFor(1, 2), true);
    return ELO_START + 400 * Math.log10(difficulty(params, preview) / ref);
  }

  // Result in (0, 1] from misses vs hits: 1 = no avoidable misses; each extra
  // miss per group costs ~half the score, so a clumsy run decays smoothly to 0.
  function performanceScore(misses, params, preview) {
    const excess = Math.max(0, misses - perfectMisses(params.groups, params.copies, preview));
    return 1 / (1 + 2 * (excess / params.groups));
  }

  function expectedScore(elo, oppRating) {
    return 1 / (1 + Math.pow(10, (oppRating - elo) / 400));
  }

  function kFactor(gamesPlayed) {
    return gamesPlayed < 20 ? 40 : 24;
  }

  // -> { elo, delta, k, expected }
  function eloUpdate(elo, gamesPlayed, oppRating, score, kScale = 1) {
    const k = kFactor(gamesPlayed) * kScale;
    const expected = expectedScore(elo, oppRating);
    const delta = k * (score - expected);
    return { elo: elo + delta, delta, k, expected };
  }

  return {
    MAX_CARDS, MIN_COPIES, MAX_COPIES, ELO_START,
    mulberry32, sanitizeLevel, sanitizeCopies, paramsFor, difficulty,
    MODES, usesPreview, deal, createState, flip,
    simulatePerfectBlind, perfectMisses,
    opponentRating, performanceScore, expectedScore, eloUpdate, kFactor,
  };
})();

if (typeof module !== "undefined" && module.exports) module.exports = MemoriceGen;
