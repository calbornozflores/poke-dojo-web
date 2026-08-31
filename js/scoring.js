// Score formulas ported from poke-dojo. See README.md and the plan this
// repo was built from for the exact source citations.

// Edit distance allowing only insertions/deletions (Indel distance) — the
// closest vanilla-JS approximation of rapidfuzz's default fuzz.ratio, which
// poke-dojo uses for Name It (Medium/Hard) and Daily Challenge distance.
function indelDistance(a, b) {
  const n = a.length, m = b.length;
  if (n === 0) return m;
  if (m === 0) return n;
  let prev = new Array(m + 1);
  let curr = new Array(m + 1);
  for (let j = 0; j <= m; j++) prev[j] = j;
  for (let i = 1; i <= n; i++) {
    curr[0] = i;
    for (let j = 1; j <= m; j++) {
      if (a[i - 1] === b[j - 1]) {
        curr[j] = prev[j - 1];
      } else {
        curr[j] = 1 + Math.min(prev[j], curr[j - 1]); // deletion, insertion only
      }
    }
    [prev, curr] = [curr, prev];
  }
  return prev[m];
}

// 0-100 similarity between two strings, case-insensitive, trimmed.
function fuzzyRatio(guess, answer) {
  const a = guess.trim().toLowerCase();
  const b = answer.trim().toLowerCase();
  const totalLen = a.length + b.length;
  if (totalLen === 0) return 100;
  const dist = indelDistance(a, b);
  return Math.max(0, ((totalLen - dist) / totalLen) * 100);
}

const Scoring = (() => {
  const ROUND_DURATION = 30; // seconds, Dojo modes

  // Identical scoring path for all 9 Dojo sub-modes (game.py:498-500).
  function dojoFinalScore(accuracy, timeUsedSeconds) {
    const timeUsed = Math.max(0, Math.min(ROUND_DURATION, timeUsedSeconds));
    const timeScore = Math.max(0, 100 - (timeUsed / ROUND_DURATION) * 100);
    return Math.round(((accuracy / 100) * timeScore) * 10) / 10;
  }

  // Name It Easy / Guess Type Easy&Medium&Hard: binary accuracy.
  function binaryAccuracy(correct) {
    return correct ? 100 : 0;
  }

  // Name It Medium/Hard: fuzzy match (string_match.py:6).
  function nameAccuracy(guess, answer) {
    return fuzzyRatio(guess, answer);
  }

  // Guess the Number, all three tiers (pokemon_data.py:23-25).
  function numberAccuracy(guessNum, actualId) {
    return Math.max(0, 100 * (1 - Math.abs(guessNum - actualId) / 1025));
  }

  // Guess the Type Medium/Hard: partial credit, wrong picks cancel correct ones.
  function typeMultiAccuracy(selectedTypes, pokemonTypes) {
    const nTypes = pokemonTypes.length;
    if (nTypes === 0) return 0;
    const correctHits = selectedTypes.filter((t) => pokemonTypes.includes(t)).length;
    const wrongHits = selectedTypes.filter((t) => !pokemonTypes.includes(t)).length;
    return Math.max(0, ((correctHits - wrongHits) / nTypes) * 100);
  }

  // Battle Arena round score, VS and Solo alike (battle_arena.py:173-182).
  function arenaScore(correct, responseMs, roundDurationSeconds) {
    if (!correct) return 0;
    const timeRemaining = Math.max(0, roundDurationSeconds * 1000 - responseMs) / 1000;
    return Math.max(0, Math.floor((timeRemaining / roundDurationSeconds) * 100));
  }

  // Solo mode's per-round timer tightens over time (battle_arena.html:966-969).
  function soloTimerDuration(roundNumber) {
    return Math.max(1, 10 - Math.floor(roundNumber / 10));
  }

  // Solo mode's silhouette intensity ramp (battle_arena.py:19-25).
  function soloSilhouetteLevel(roundNumber) {
    if (roundNumber <= 30) return 0.0;
    if (roundNumber >= 50) return 1.0;
    return (roundNumber - 30) / 20.0;
  }

  // Daily Challenge closeness (daily_challenge.py:37-40).
  function dailyDistance(guessPokemon, answerPokemon) {
    const wordMatch = fuzzyRatio(guessPokemon.name, answerPokemon.name) / 100;
    const pokedexProximity = (1025 - Math.abs(guessPokemon.id - answerPokemon.id)) / 1025;
    return Math.round((1 - (0.5 * wordMatch + 0.5 * pokedexProximity)) * 10000) / 10000;
  }

  // Daily Challenge's mystery Pokemon: a pure function of the calendar date,
  // no server needed — every browser on the same date computes the same
  // answer (daily_challenge.py:16,26).
  function dailyPokemonId(date = new Date()) {
    const EPOCH = new Date(2026, 0, 1); // local-time Jan 1 2026
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const daysSinceEpoch = Math.floor((d - EPOCH) / 86400000);
    const TOTAL_POKEMON = 1025;
    const mod = ((daysSinceEpoch % TOTAL_POKEMON) + TOTAL_POKEMON) % TOTAL_POKEMON;
    return mod + 1;
  }

  function todayKey(date = new Date()) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    return d.toISOString().slice(0, 10);
  }

  return {
    ROUND_DURATION,
    dojoFinalScore,
    binaryAccuracy,
    nameAccuracy,
    numberAccuracy,
    typeMultiAccuracy,
    arenaScore,
    soloTimerDuration,
    soloSilhouetteLevel,
    dailyDistance,
    dailyPokemonId,
    todayKey,
  };
})();
