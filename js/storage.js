// localStorage helpers — all game progress lives here, per browser, no
// accounts. Replaces poke-dojo's GameResult/CompetitiveMatch/User tables.

const Storage = (() => {
  const PREFIX = "pokedojo:";

  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch (e) {
      // Storage full or unavailable (private mode) — fail silently, the
      // game still works, it just won't remember scores this session.
    }
  }

  // --- Dojo: best score + cosmetic streak per sub-mode ---
  function dojoBest(mode) {
    return readJSON(`dojo:best:${mode}`, 0);
  }

  function dojoRecordScore(mode, score) {
    const best = dojoBest(mode);
    if (score > best) writeJSON(`dojo:best:${mode}`, score);
    return Math.max(best, score);
  }

  // --- Arena: high scores ---
  function arenaSoloHigh() {
    return readJSON("arena:solo:high", 0);
  }

  function arenaSoloRecord(score) {
    const best = arenaSoloHigh();
    if (score > best) writeJSON("arena:solo:high", score);
    return Math.max(best, score);
  }

  function arenaVsHistory() {
    return readJSON("arena:vs:history", []);
  }

  function arenaVsRecordMatch(entry) {
    const history = arenaVsHistory();
    history.unshift(entry); // most recent first
    writeJSON("arena:vs:history", history.slice(0, 20));
  }

  // --- Sopa de letras: last level used + best time (seconds) per level ---
  function sopaLevel() {
    const n = Number(readJSON("sopa:level", 1));
    return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
  }

  function sopaSetLevel(level) {
    writeJSON("sopa:level", level);
  }

  function sopaBest(level) {
    return readJSON(`sopa:best:${level}`, null);
  }

  function sopaRecordTime(level, seconds) {
    const best = sopaBest(level);
    if (best === null || seconds < best) writeJSON(`sopa:best:${level}`, seconds);
    return best === null ? seconds : Math.min(best, seconds);
  }

  // --- Memorice: level, variants, best time per board kind, Elo + history ---
  function memoriceLevel() {
    const n = Number(readJSON("memorice:level", 1));
    return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
  }

  function memoriceSetLevel(level) {
    writeJSON("memorice:level", level);
  }

  function memoriceOptions() {
    const o = readJSON("memorice:options", {}) || {};
    const c = Math.floor(Number(o.copies));
    return {
      preview: o.preview !== false,
      mode: ["perfect", "once"].includes(o.mode) ? o.mode : "normal",
      copies: Number.isFinite(c) ? Math.max(2, Math.min(6, c)) : 2,
    };
  }

  function memoriceSetOptions(options) {
    writeJSON("memorice:options", options);
  }

  const memoriceBestKey = (level, copies, preview, mode = "normal") =>
    `memorice:best:${level}:${copies}:${preview ? "p" : "b"}${mode === "normal" ? "" : ":" + mode}`;

  function memoriceBest(level, copies, preview, mode) {
    return readJSON(memoriceBestKey(level, copies, preview, mode), null);
  }

  function memoriceRecordTime(level, copies, preview, mode, seconds) {
    const best = memoriceBest(level, copies, preview, mode);
    if (best === null || seconds < best) writeJSON(memoriceBestKey(level, copies, preview, mode), seconds);
    return best === null ? seconds : Math.min(best, seconds);
  }

  function memoriceElo() {
    const e = readJSON("memorice:elo", { elo: 1000, games: 0 }) || {};
    return {
      elo: Number.isFinite(e.elo) ? e.elo : 1000,
      games: Number.isFinite(e.games) ? e.games : 0,
    };
  }

  function memoriceSetElo(elo, games) {
    writeJSON("memorice:elo", { elo, games });
  }

  function memoriceHistory() {
    return readJSON("memorice:history", []);
  }

  function memoricePushHistory(entry) {
    const h = memoriceHistory();
    h.unshift(entry); // most recent first
    writeJSON("memorice:history", h.slice(0, 50));
  }

  // --- Daily Challenge: streak + per-day guesses ---
  function dailyStreak() {
    return readJSON("daily:streak", { current: 0, lastSolvedDate: null });
  }

  function dailyRecordSolve(todayKey) {
    const s = dailyStreak();
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayKey = Scoring.todayKey(yesterday);

    if (s.lastSolvedDate === yesterdayKey) {
      s.current = (s.current || 0) + 1;
    } else if (s.lastSolvedDate === todayKey) {
      // already solved today — no-op
    } else {
      s.current = 1;
    }
    s.lastSolvedDate = todayKey;
    writeJSON("daily:streak", s);
    return s;
  }

  function dailyGuesses(todayKey) {
    return readJSON(`daily:guesses:${todayKey}`, []);
  }

  function dailyAddGuess(todayKey, guess) {
    const guesses = dailyGuesses(todayKey);
    guesses.push(guess);
    writeJSON(`daily:guesses:${todayKey}`, guesses);
    return guesses;
  }

  function dailySolved(todayKey) {
    return readJSON(`daily:solved:${todayKey}`, false);
  }

  function dailyMarkSolved(todayKey) {
    writeJSON(`daily:solved:${todayKey}`, true);
  }

  return {
    dojoBest,
    dojoRecordScore,
    arenaSoloHigh,
    arenaSoloRecord,
    arenaVsHistory,
    arenaVsRecordMatch,
    dailyStreak,
    dailyRecordSolve,
    dailyGuesses,
    dailyAddGuess,
    dailySolved,
    dailyMarkSolved,
    sopaLevel,
    sopaSetLevel,
    sopaBest,
    sopaRecordTime,
    memoriceLevel,
    memoriceSetLevel,
    memoriceOptions,
    memoriceSetOptions,
    memoriceBest,
    memoriceRecordTime,
    memoriceElo,
    memoriceSetElo,
    memoriceHistory,
    memoricePushHistory,
  };
})();
