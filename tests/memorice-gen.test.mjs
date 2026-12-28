import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const M = require("../js/memorice-gen.js");
const pokemon = JSON.parse(readFileSync(new URL("../data/pokemon.json", import.meta.url)));

test("sanitizeLevel / sanitizeCopies never return junk", () => {
  assert.equal(M.sanitizeLevel("abc"), 1);
  assert.equal(M.sanitizeLevel(-5), 1);
  assert.equal(M.sanitizeLevel(7.9), 7);
  assert.equal(M.sanitizeLevel(Infinity), Number.MAX_SAFE_INTEGER);
  assert.equal(M.sanitizeCopies(1), 2);
  assert.equal(M.sanitizeCopies(99), 6);
  assert.equal(M.sanitizeCopies("x"), 2);
  assert.equal(M.sanitizeCopies(3.7), 3);
});

test("groups and difficulty are non-decreasing with level (1..5000), board capped", () => {
  for (let copies = 2; copies <= 6; copies++) {
    for (const preview of [true, false]) {
      let prevG = 0, prevD = -1;
      for (let n = 1; n <= 5000; n++) {
        const p = M.paramsFor(n, copies);
        assert.ok(p.groups >= prevG, `groups dropped at level ${n}`);
        assert.ok(p.cards <= M.MAX_CARDS, `board too big at level ${n}`);
        const d = M.difficulty(p, preview);
        assert.ok(d >= prevD - 1e-9, `difficulty dropped at level ${n}, copies ${copies}`);
        prevG = p.groups; prevD = d;
      }
    }
  }
});

test("blind is harder than preview; more copies is harder", () => {
  const p = M.paramsFor(10, 2);
  assert.ok(M.difficulty(p, false) > M.difficulty(p, true));
  assert.ok(M.difficulty(M.paramsFor(10, 4), true) > M.difficulty(M.paramsFor(10, 2), true));
});

test("deal: exactly `copies` cards per Pokémon, distinct Pokémon, deterministic", () => {
  for (const [level, copies] of [[1, 2], [1, 3], [12, 4], [300, 6], [5000, 2]]) {
    const d = M.deal(pokemon, level, copies, 42);
    assert.equal(d.cards.length, d.params.cards);
    const counts = new Map();
    for (const c of d.cards) counts.set(c.p.id, (counts.get(c.p.id) || 0) + 1);
    assert.equal(counts.size, d.params.groups);
    for (const n of counts.values()) assert.equal(n, copies);
    d.cards.forEach((c, i) => assert.equal(c.idx, i));
    const again = M.deal(pokemon, level, copies, 42);
    assert.deepEqual(again.cards.map((c) => c.p.id), d.cards.map((c) => c.p.id));
    const other = M.deal(pokemon, level, copies, 43);
    assert.notDeepEqual(other.cards.map((c) => c.p.id), d.cards.map((c) => c.p.id));
  }
});

// helper: indices of the cards of group `gid`
const idxOf = (state, gid) => state.cards.filter((c) => c.gid === gid).map((c) => c.idx);

test("flip: full chain is a hit for 2..6 copies and the group stays found", () => {
  for (let copies = 2; copies <= 6; copies++) {
    const s = M.createState(M.deal(pokemon, 1, copies, 7));
    const idxs = idxOf(s, 0);
    for (let k = 0; k < copies - 1; k++) assert.equal(M.flip(s, idxs[k]).kind, "pending");
    const last = M.flip(s, idxs[copies - 1]);
    assert.equal(last.kind, "hit");
    assert.deepEqual(last.cells, idxs);
    assert.equal(s.hits, 1);
    assert.equal(M.flip(s, idxs[0]).kind, "ignored"); // found cards are inert
  }
});

test("flip: a wrong card at ANY position of the chain is a miss and resets the turn", () => {
  const copies = 4;
  for (let breakAt = 1; breakAt < copies; breakAt++) {
    const s = M.createState(M.deal(pokemon, 1, copies, 11));
    const a = idxOf(s, 0), b = idxOf(s, 1);
    for (let k = 0; k < breakAt; k++) assert.equal(M.flip(s, a[k]).kind, "pending");
    const res = M.flip(s, b[0]);
    assert.equal(res.kind, "miss");
    assert.equal(res.cells.length, breakAt + 1);
    assert.equal(s.misses, 1);
    assert.equal(s.turn.length, 0);
    assert.equal(s.found.size, 0);
  }
});

test("flip: same card twice in a turn is ignored; winning the last group reports won", () => {
  const s = M.createState(M.deal(pokemon, 1, 2, 5));
  const a = idxOf(s, 0);
  assert.equal(M.flip(s, a[0]).kind, "pending");
  assert.equal(M.flip(s, a[0]).kind, "ignored");
  let last;
  for (let g = 0; g < s.groups; g++) {
    for (const i of idxOf(s, g)) if (!s.turn.includes(i)) last = M.flip(s, i);
  }
  assert.equal(last.kind, "hit");
  assert.equal(last.won, true);
});

test("Elo: beating a strong board gains more than beating a weak one; K shrinks after 20 games", () => {
  const strong = M.eloUpdate(1000, 50, 1300, 1);
  const weak = M.eloUpdate(1000, 50, 800, 1);
  assert.ok(strong.delta > weak.delta && weak.delta > 0);
  assert.ok(M.eloUpdate(1000, 0, 1000, 1).delta > M.eloUpdate(1000, 50, 1000, 1).delta);
  assert.ok(M.eloUpdate(1000, 50, 1000, 0).delta < 0);
  assert.ok(Math.abs(M.eloUpdate(1000, 50, 1000, 0.5).delta) < 1e-9); // even match, even result
});

test("opponentRating: reference board is 1000 and rating grows with level/copies", () => {
  assert.ok(Math.abs(M.opponentRating(M.paramsFor(1, 2), true) - 1000) < 1e-9);
  assert.ok(M.opponentRating(M.paramsFor(50, 2), true) > M.opponentRating(M.paramsFor(5, 2), true));
  assert.ok(M.opponentRating(M.paramsFor(5, 5), true) > M.opponentRating(M.paramsFor(5, 2), true));
});

test("performanceScore: no misses = 1, more misses = lower, never below 0", () => {
  const p = M.paramsFor(5, 2);
  assert.equal(M.performanceScore(0, p, true), 1);
  assert.ok(M.performanceScore(3, p, true) < 1);
  assert.ok(M.performanceScore(30, p, true) < M.performanceScore(3, p, true));
  assert.ok(M.performanceScore(1e6, p, true) > 0);
});

test("blind baseline: perfect-memory bot has unavoidable misses, rising with copies", () => {
  const m2 = M.perfectMisses(10, 2, false);
  const m4 = M.perfectMisses(10, 4, false);
  assert.ok(m2 > 0 && m4 > m2);
  assert.equal(M.perfectMisses(10, 2, true), 0);
});

test("a perfect-memory player scores ~1 and gains Elo on a mid board, blind or not", () => {
  for (const copies of [2, 3]) {
    const p = M.paramsFor(15, copies);
    const rng = M.mulberry32(99);
    let total = 0;
    const runs = 40;
    for (let i = 0; i < runs; i++) total += M.performanceScore(M.simulatePerfectBlind(p.groups, copies, rng), p, false);
    assert.ok(total / runs > 0.8, `blind perfect S=${total / runs} copies=${copies}`);
  }
  // with preview a flawless run is S = 1 and beats a board rated above 1000
  const p = M.paramsFor(15, 2);
  const u = M.eloUpdate(1000, 30, M.opponentRating(p, true), M.performanceScore(0, p, true));
  assert.ok(u.delta > 0);
});

// three groups of two: cards 0,1 = A; 2,3 = B; 4,5 = C
const tiny = () => ({ params: { copies: 2, groups: 3 }, cards: [0, 0, 1, 1, 2, 2].map((gid, idx) => ({ gid, idx })) });

test("mode normal never fails; mode perfect fails on the first miss and then ignores flips", () => {
  const n = M.createState(tiny());
  for (let k = 0; k < 3; k++) { M.flip(n, 0); assert.equal(M.flip(n, 2).failed, false); }
  const s = M.createState(tiny(), "perfect");
  M.flip(s, 0);
  assert.equal(M.flip(s, 1).kind, "hit");
  M.flip(s, 2);
  assert.equal(M.flip(s, 4).failed, true);
  assert.equal(M.flip(s, 3).kind, "ignored");
});

test("mode once: a card may miss once; missing with it again fails, hitting is fine", () => {
  const s = M.createState(tiny(), "once");
  M.flip(s, 0);
  assert.equal(M.flip(s, 2).failed, false);          // 0 and 2 spend their miss
  M.flip(s, 0);
  assert.equal(M.flip(s, 1).kind, "hit");            // burned card, but a hit
  M.flip(s, 4);
  assert.equal(M.flip(s, 2).failed, true);           // 2 again, even as second card
});

test("mode once is always winnable with perfect memory, 2..6 copies", () => {
  for (let copies = 2; copies <= 6; copies++) {
    for (let seed = 0; seed < 40; seed++) {
      const dealt = M.deal(pokemon, 12, copies, seed);
      const s = M.createState(dealt, "once");
      const seen = new Set();
      const gid = (i) => dealt.cards[i].gid;
      const turnUp = (i) => { seen.add(i); return M.flip(s, i); };
      let won = false;
      while (!won) {
        const known = [...seen].filter((i) => !s.found.has(gid(i)));
        const full = known.find((i) => known.filter((j) => gid(j) === gid(i)).length === copies);
        const fresh = () => dealt.cards.findIndex((c) => !seen.has(c.idx));
        const first = full ?? fresh();
        let r = turnUp(first);
        while (r.kind === "pending") {
          const mates = [...seen].filter((i) => gid(i) === gid(first));
          // only lean on known cards once the whole group is known
          r = turnUp(mates.length === copies ? mates.find((i) => !s.turn.includes(i)) : fresh());
        }
        assert.ok(!r.failed, `failed with copies ${copies}, seed ${seed}`);
        won = r.won === true;
      }
    }
  }
});

test("usesPreview: modes force it, normal respects the option", () => {
  assert.equal(M.usesPreview({ mode: "perfect", preview: false }), true);
  assert.equal(M.usesPreview({ mode: "once", preview: true }), false);
  assert.equal(M.usesPreview({ mode: "normal", preview: false }), false);
});
