// Sopa de letras — pure generation logic (no DOM). Loaded in the browser as the
// global `SopaGen` and in Node tests via module.exports.
//
// Difficulty is a function of one unbounded integer, the level. Every
// parameter below is monotone in the level, so a bigger number is always a
// harder puzzle. Grid size is capped (MAX_SIDE) so the page stays usable at
// absurd levels; past that point the level keeps rising through density,
// decoys and biased filler letters rather than size.

const SopaGen = (() => {
  const MAX_SIDE = 40;
  const MIN_SIDE = 8;
  const MIN_WORD = 3;
  const MAX_WORD = 12;
  const MEAN_LEN_EST = 7; // fixed estimate, keeps the word-count cap monotone

  // E, S, SE, W, N, NE, NW, SW  (dx, dy); y grows downward.
  const DIRS = [
    [1, 0], [0, 1], [1, 1],
    [-1, 0], [0, -1],
    [1, -1], [-1, -1], [-1, 1],
  ];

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

  // "Mr. Mime" -> "MRMIME", "Flabébé" -> "FLABEBE", "Porygon2" -> "PORYGON".
  function normalize(name) {
    return String(name)
      .normalize("NFD")
      .toUpperCase()
      .replace(/[^A-Z]/g, "");
  }

  const reverse = (s) => s.split("").reverse().join("");

  // Any input -> integer >= 1. Never throws, never returns NaN/Infinity.
  function sanitizeLevel(x) {
    const n = Math.floor(Number(x));
    if (Number.isNaN(n) || n < 1) return 1;
    if (!Number.isFinite(n) || n > Number.MAX_SAFE_INTEGER) return Number.MAX_SAFE_INTEGER;
    return n;
  }

  function levenshtein(a, b, limit) {
    if (Math.abs(a.length - b.length) > limit) return limit + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      let rowMin = i;
      for (let j = 1; j <= b.length; j++) {
        const v = Math.min(
          prev[j] + 1,
          cur[j - 1] + 1,
          prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
        );
        cur.push(v);
        if (v < rowMin) rowMin = v;
      }
      if (rowMin > limit) return limit + 1;
      prev = cur;
    }
    return prev[b.length];
  }

  // ---- level -> parameters ---------------------------------------------
  function paramsFor(levelIn) {
    const n = sanitizeLevel(levelIn);
    const density = 0.35 + 0.5 * (1 - Math.exp(-n / 25));
    const maxLen = Math.min(MAX_WORD, 6 + Math.floor((n - 1) / 3));
    const rawWords = Math.round(4 + 2 * Math.pow(n, 0.75));
    const wordCap = Math.floor((MAX_SIDE * MAX_SIDE * density) / MEAN_LEN_EST);
    const dirCount = n < 3 ? 2 : n < 6 ? 3 : n < 10 ? 5 : 8;
    return {
      level: n,
      words: Math.max(1, Math.min(rawWords, wordCap)),
      dirCount,
      dirs: DIRS.slice(0, dirCount),
      minLen: MIN_WORD,
      maxLen,
      density,
      crossProb: 0.25 + 0.6 * (1 - Math.exp(-n / 30)),
      familiarity: Math.exp(-n / 30),               // 1 = Gen 1 heavy, 0 = uniform
      similarRate: Math.min(0.5, n / 200),          // chance a pick is a look-alike
      decoyRate: Math.min(0.5, Math.max(0, (n - 5) / 100)), // fake partial names per word
      fillBias: 1 - Math.exp(-n / 40),              // filler letters drawn from the words
      maxSide: MAX_SIDE,
    };
  }

  // Single number summarising how hard a parameter set is; monotone in level.
  function difficulty(p) {
    const meanLen = (p.minLen + p.maxLen) / 2;
    return p.words * meanLen * p.dirCount * p.density * (1 + p.fillBias + p.decoyRate + p.similarRate);
  }

  // ---- word selection ----------------------------------------------------
  function buildPool(pokemon) {
    const seen = new Set();
    const pool = [];
    for (const p of pokemon) {
      const display = p.name_es || p.name;
      const word = normalize(display);
      if (word.length < MIN_WORD || word.length > MAX_WORD || seen.has(word)) continue;
      seen.add(word);
      pool.push({ p, display, word });
    }
    return pool;
  }

  function overlapsBadly(a, b) {
    return a.includes(b) || b.includes(a) || a.includes(reverse(b)) || b.includes(reverse(a));
  }

  function pickWords(pool, params, rng) {
    const cands = pool.filter((c) => c.word.length <= params.maxLen);
    const weight = (c) => (c.p.id <= 151 ? 1 + 7 * params.familiarity : 1);
    const chosen = [];

    const ok = (c) => !chosen.some((x) => overlapsBadly(x.word, c.word));

    function weightedPick(list) {
      let total = 0;
      for (const c of list) total += weight(c);
      let r = rng() * total;
      for (const c of list) {
        r -= weight(c);
        if (r <= 0) return c;
      }
      return list[list.length - 1];
    }

    let guard = 0;
    while (chosen.length < params.words && guard++ < params.words * 60) {
      let pick = null;
      if (chosen.length && rng() < params.similarRate) {
        // look-alike: a name within edit distance 2 of one already chosen
        const anchor = chosen[Math.floor(rng() * chosen.length)];
        const near = [];
        for (let i = 0; i < 300 && near.length < 8; i++) {
          const c = cands[Math.floor(rng() * cands.length)];
          if (c.word !== anchor.word && levenshtein(c.word, anchor.word, 2) <= 2 && ok(c)) near.push(c);
        }
        if (near.length) pick = near[Math.floor(rng() * near.length)];
      }
      if (!pick) {
        const c = weightedPick(cands);
        if (ok(c)) pick = c;
      }
      if (pick) chosen.push(pick);
    }
    return chosen;
  }

  // ---- placement -------------------------------------------------------
  function makeLines(size) {
    // index lists for every line in the 4 "forward" directions: E, S, SE, NE
    const lines = [];
    for (let r = 0; r < size; r++) lines.push(Array.from({ length: size }, (_, c) => r * size + c));
    for (let c = 0; c < size; c++) lines.push(Array.from({ length: size }, (_, r) => r * size + c));
    for (let k = -(size - 1); k < size; k++) {
      const d = [];
      for (let r = 0; r < size; r++) {
        const c = r + k;
        if (c >= 0 && c < size) d.push(r * size + c);
      }
      lines.push(d);
    }
    for (let k = 0; k < 2 * size - 1; k++) {
      const d = [];
      for (let r = 0; r < size; r++) {
        const c = k - r;
        if (c >= 0 && c < size) d.push(r * size + c);
      }
      lines.push(d);
    }
    return lines;
  }

  function tryPlace(grid, size, word, params, rng, relaxed) {
    const L = word.length;
    for (let attempt = 0; attempt < 400; attempt++) {
      const [dx, dy] = params.dirs[Math.floor(rng() * params.dirs.length)];
      const rMin = dy < 0 ? L - 1 : 0;
      const rMax = dy > 0 ? size - L : size - 1;
      const cMin = dx < 0 ? L - 1 : 0;
      const cMax = dx > 0 ? size - L : size - 1;
      if (rMax < rMin || cMax < cMin) continue;
      const r0 = rMin + Math.floor(rng() * (rMax - rMin + 1));
      const c0 = cMin + Math.floor(rng() * (cMax - cMin + 1));
      let overlaps = 0;
      let fits = true;
      const cells = [];
      for (let i = 0; i < L; i++) {
        const idx = (r0 + dy * i) * size + (c0 + dx * i);
        const cur = grid[idx];
        if (cur !== null && cur !== word[i]) { fits = false; break; }
        if (cur !== null) overlaps++;
        cells.push(idx);
      }
      if (!fits || overlaps === L) continue;
      if (overlaps > 0 && !relaxed && attempt < 200 && rng() > params.crossProb) continue;
      for (let i = 0; i < L; i++) grid[cells[i]] = word[i];
      return { cells, r: r0, c: c0, dx, dy };
    }
    return null;
  }

  function placeAll(words, size, params, rng) {
    const grid = new Array(size * size).fill(null);
    const order = [...words].sort((a, b) => b.word.length - a.word.length);
    const placed = [];
    for (const w of order) {
      const pos = tryPlace(grid, size, w.word, params, rng, false) ||
                  tryPlace(grid, size, w.word, params, rng, true);
      if (!pos) return null;
      placed.push({ ...w, ...pos });
    }
    return { grid, placed };
  }

  // ---- filler + uniqueness ------------------------------------------------
  const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

  function randomLetter(rng, bag, bias) {
    if (bag.length && rng() < bias) return bag[Math.floor(rng() * bag.length)];
    return ALPHABET[Math.floor(rng() * 26)];
  }

  function addDecoys(grid, size, placed, params, rng) {
    const count = Math.floor(placed.length * params.decoyRate);
    const decoyCells = new Set();
    for (let k = 0; k < count; k++) {
      const src = placed[Math.floor(rng() * placed.length)];
      const keep = Math.max(2, Math.min(src.word.length - 1, Math.ceil(src.word.length * 0.7)));
      const frag = src.word.slice(0, keep);
      for (let attempt = 0; attempt < 40; attempt++) {
        const [dx, dy] = params.dirs[Math.floor(rng() * params.dirs.length)];
        const L = frag.length;
        const rMin = dy < 0 ? L - 1 : 0, rMax = dy > 0 ? size - L : size - 1;
        const cMin = dx < 0 ? L - 1 : 0, cMax = dx > 0 ? size - L : size - 1;
        if (rMax < rMin || cMax < cMin) continue;
        const r0 = rMin + Math.floor(rng() * (rMax - rMin + 1));
        const c0 = cMin + Math.floor(rng() * (cMax - cMin + 1));
        const cells = [];
        let free = true;
        for (let i = 0; i < L; i++) {
          const idx = (r0 + dy * i) * size + (c0 + dx * i);
          if (grid[idx] !== null) { free = false; break; }
          cells.push(idx);
        }
        if (!free) continue;
        cells.forEach((idx, i) => { grid[idx] = frag[i]; decoyCells.add(idx); });
        break;
      }
    }
    return decoyCells;
  }

  // Every occurrence of each target word in the 8 directions, as endpoint keys.
  function findOccurrences(letters, lines, words) {
    const out = words.map(() => new Map()); // key -> cells
    for (const line of lines) {
      const str = line.map((i) => letters[i]).join("");
      for (let wi = 0; wi < words.length; wi++) {
        const w = words[wi];
        const forms = w === reverse(w) ? [w] : [w, reverse(w)];
        for (const f of forms) {
          let at = str.indexOf(f);
          while (at !== -1) {
            const a = line[at];
            const b = line[at + f.length - 1];
            const key = a < b ? `${a}:${b}` : `${b}:${a}`;
            out[wi].set(key, line.slice(at, at + f.length));
            at = str.indexOf(f, at + 1);
          }
        }
      }
    }
    return out;
  }

  function fillAndVerify(grid, size, placed, params, rng) {
    const protectedCells = new Set();
    placed.forEach((w) => w.cells.forEach((i) => protectedCells.add(i)));
    const decoys = addDecoys(grid, size, placed, params, rng);
    const bag = placed.map((w) => w.word).join("").split("");
    for (let i = 0; i < grid.length; i++) {
      if (grid[i] === null) grid[i] = randomLetter(rng, bag, params.fillBias);
    }
    void decoys; // decoy cells stay rerollable (not protected)

    const lines = makeLines(size);
    const words = placed.map((w) => w.word);
    const ownKey = placed.map((w) => {
      const a = w.cells[0], b = w.cells[w.cells.length - 1];
      return a < b ? `${a}:${b}` : `${b}:${a}`;
    });

    for (let pass = 0; pass < 60; pass++) {
      const occ = findOccurrences(grid, lines, words);
      let dirty = false;
      for (let wi = 0; wi < words.length; wi++) {
        for (const [key, cells] of occ[wi]) {
          if (key === ownKey[wi]) continue;
          const free = cells.filter((i) => !protectedCells.has(i));
          if (!free.length) return false; // made of crossing words only: retry
          const idx = free[Math.floor(rng() * free.length)];
          let letter;
          do { letter = ALPHABET[Math.floor(rng() * 26)]; } while (letter === grid[idx]);
          grid[idx] = letter;
          dirty = true;
        }
      }
      if (!dirty) return true;
    }
    return false;
  }

  // ---- public: generate --------------------------------------------------
  function generate(pokemon, levelIn, seed, poolIn) {
    const params = paramsFor(levelIn);
    const pool = poolIn || buildPool(pokemon);
    const baseSeed = (seed >>> 0) || 1;

    for (let attempt = 0; attempt < 30; attempt++) {
      const rng = mulberry32(baseSeed + attempt * 7919);
      let chosen = pickWords(pool, params, rng);
      let saturated = chosen.length < params.words;

      // Trim words until the letters fit in MAX_SIDE at the target density.
      const sideFor = (ws) => {
        const letters = ws.reduce((s, w) => s + w.word.length, 0);
        const longest = ws.reduce((m, w) => Math.max(m, w.word.length), 0);
        return Math.max(MIN_SIDE, longest, Math.ceil(Math.sqrt(letters / params.density)));
      };
      while (chosen.length > 1 && sideFor(chosen) > MAX_SIDE) { chosen.pop(); saturated = true; }

      // Grow the grid when a word will not fit; at MAX_SIDE drop a word instead.
      let size = sideFor(chosen);
      let placement = null;
      while (chosen.length) {
        placement = placeAll(chosen, size, params, rng);
        if (placement) break;
        if (size < MAX_SIDE) size++;
        else if (chosen.length > 1) { chosen.pop(); saturated = true; }
        else break;
      }
      if (!placement) continue;

      if (!fillAndVerify(placement.grid, size, placement.placed, params, rng)) continue;

      return {
        size,
        letters: placement.grid,
        words: placement.placed.sort((a, b) => a.p.id - b.p.id),
        params,
        difficulty: difficulty(params),
        saturated: saturated || params.words >= Math.floor((MAX_SIDE * MAX_SIDE * params.density) / MEAN_LEN_EST),
        seed: baseSeed,
      };
    }
    throw new Error("sopa: could not generate a puzzle for level " + params.level);
  }

  // Does a selection between two cells spell one of the words? Returns word or null.
  function matchSelection(puzzle, a, b) {
    const { size, letters } = puzzle;
    const dr = Math.sign(b.r - a.r), dc = Math.sign(b.c - a.c);
    const lenR = Math.abs(b.r - a.r), lenC = Math.abs(b.c - a.c);
    if (lenR !== 0 && lenC !== 0 && lenR !== lenC) return null;
    const len = Math.max(lenR, lenC) + 1;
    const cells = [];
    for (let i = 0; i < len; i++) cells.push((a.r + dr * i) * size + (a.c + dc * i));
    const str = cells.map((i) => letters[i]).join("");
    const hit = puzzle.words.find((w) => w.word === str || w.word === reverse(str));
    return hit ? { word: hit, cells } : null;
  }

  return {
    normalize, sanitizeLevel, paramsFor, difficulty, buildPool, generate,
    matchSelection, mulberry32, MAX_SIDE,
  };
})();

if (typeof module !== "undefined" && module.exports) module.exports = SopaGen;
