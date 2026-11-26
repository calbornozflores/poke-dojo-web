import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const SopaGen = require("../js/sopa-gen.js");
const pokemon = JSON.parse(readFileSync(new URL("../data/pokemon.json", import.meta.url)));
const pool = SopaGen.buildPool(pokemon);

test("normalize strips accents, spaces, punctuation, digits", () => {
  assert.equal(SopaGen.normalize("Mr. Mime"), "MRMIME");
  assert.equal(SopaGen.normalize("Flabébé"), "FLABEBE");
  assert.equal(SopaGen.normalize("Porygon2"), "PORYGON");
  assert.equal(SopaGen.normalize("Farfetch’d"), "FARFETCHD");
});

test("sanitizeLevel never returns NaN/<1/Infinity", () => {
  assert.equal(SopaGen.sanitizeLevel("abc"), 1);
  assert.equal(SopaGen.sanitizeLevel(-5), 1);
  assert.equal(SopaGen.sanitizeLevel(0), 1);
  assert.equal(SopaGen.sanitizeLevel(7.9), 7);
  assert.equal(SopaGen.sanitizeLevel(Infinity), Number.MAX_SAFE_INTEGER);
  assert.equal(SopaGen.sanitizeLevel("1e30"), Number.MAX_SAFE_INTEGER);
});

test("difficulty is non-decreasing with level (1..5000)", () => {
  let prev = -1;
  for (let n = 1; n <= 5000; n++) {
    const d = SopaGen.difficulty(SopaGen.paramsFor(n));
    assert.ok(d >= prev, `level ${n}: ${d} < ${prev}`);
    prev = d;
  }
  assert.ok(SopaGen.difficulty(SopaGen.paramsFor(100)) > 5 * SopaGen.difficulty(SopaGen.paramsFor(1)));
});

function checkPuzzle(pz) {
  const { size, letters, words } = pz;
  assert.equal(letters.length, size * size);
  const lines = [];
  const at = (r, c) => letters[r * size + c];
  for (const w of words) {
    // placed word spells itself along its cells
    assert.equal(w.cells.map((i) => letters[i]).join(""), w.word);
  }
  // each word occurs exactly once in all 8 directions
  const D = [[1,0],[0,1],[1,1],[-1,0],[0,-1],[1,-1],[-1,-1],[-1,1]];
  for (const w of words) {
    const ends = new Set();
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) for (const [dx, dy] of D) {
      let ok = true;
      for (let i = 0; i < w.word.length; i++) {
        const rr = r + dy * i, cc = c + dx * i;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size || at(rr, cc) !== w.word[i]) { ok = false; break; }
      }
      if (ok) {
        const a = r * size + c, b = (r + dy * (w.word.length - 1)) * size + c + dx * (w.word.length - 1);
        ends.add(a < b ? `${a}:${b}` : `${b}:${a}`);
      }
    }
    assert.equal(ends.size, 1, `${w.word} appears ${ends.size} times`);
  }
  // no word contained in another (either direction)
  for (const a of words) for (const b of words) if (a !== b) {
    assert.ok(!a.word.includes(b.word), `${b.word} inside ${a.word}`);
  }
}

for (const level of [1, 2, 5, 10, 50, 100, 5000, 1e9]) {
  test(`level ${level}: valid, unique words, fast`, () => {
    const t0 = performance.now();
    const pz = SopaGen.generate(pokemon, level, 12345, pool);
    const ms = performance.now() - t0;
    checkPuzzle(pz);
    assert.ok(pz.size <= SopaGen.MAX_SIDE);
    assert.ok(ms < 3000, `took ${ms}ms`);
  });
}

test("same seed -> same puzzle; different seed -> different", () => {
  const a = SopaGen.generate(pokemon, 20, 7, pool);
  const b = SopaGen.generate(pokemon, 20, 7, pool);
  const c = SopaGen.generate(pokemon, 20, 8, pool);
  assert.deepEqual(a.letters, b.letters);
  assert.notDeepEqual(a.letters, c.letters);
});

test("harder levels give more words in tighter grids", () => {
  const lo = SopaGen.generate(pokemon, 1, 3, pool);
  const hi = SopaGen.generate(pokemon, 60, 3, pool);
  assert.ok(hi.words.length > lo.words.length);
  assert.ok(hi.words.reduce((s, w) => s + w.word.length, 0) / hi.size ** 2 >
            lo.words.reduce((s, w) => s + w.word.length, 0) / lo.size ** 2);
});

test("level 1-2 only use right/down directions", () => {
  for (const seed of [1, 2, 3]) {
    const pz = SopaGen.generate(pokemon, 1, seed, pool);
    for (const w of pz.words) assert.ok(w.dx >= 0 && w.dy >= 0 && !(w.dx === 0 && w.dy === 0));
  }
});

test("matchSelection finds words forwards and backwards", () => {
  const pz = SopaGen.generate(pokemon, 12, 99, pool);
  const w = pz.words[0];
  const s = w.cells[0], e = w.cells[w.cells.length - 1];
  const rc = (i) => ({ r: Math.floor(i / pz.size), c: i % pz.size });
  assert.equal(SopaGen.matchSelection(pz, rc(s), rc(e)).word.word, w.word);
  assert.equal(SopaGen.matchSelection(pz, rc(e), rc(s)).word.word, w.word);
  assert.equal(SopaGen.matchSelection(pz, rc(s), rc(s)), null);
});

test("many seeds at mixed levels never throw", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const lvl = [1, 3, 7, 15, 40, 150, 400][seed % 7];
    checkPuzzle(SopaGen.generate(pokemon, lvl, seed * 31, pool));
  }
});
