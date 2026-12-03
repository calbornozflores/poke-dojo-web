// Battle Arena: VS (same-device hotseat, P1=Q/W/E, P2=I/O/P) and Solo
// (3 lives, tightening timer, silhouette ramp). No networking — VS is
// confirmed same-keyboard in poke-dojo, so both players share one client.

const VS_P1_KEYS = { q: 0, w: 1, e: 2 };
const VS_P2_KEYS = { i: 0, o: 1, p: 2 };
const VS_REVEAL_DURATION = 10;

const sections = [
  "arena-mode-select", "vs-setup", "vs-play", "vs-finished",
  "solo-setup", "solo-play", "solo-finished",
];

function showSection(id) {
  for (const s of sections) {
    document.getElementById(s).classList.toggle("hidden", s !== id);
  }
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function renderOptionButtons(containerId, options, { showKeyHints } = {}) {
  const grid = document.getElementById(containerId);
  grid.innerHTML = "";
  options.forEach((opt, i) => {
    const btn = document.createElement("button");
    btn.className = "arena-option-btn";
    let hint = "";
    if (showKeyHints === "vs") {
      const p1k = Object.keys(VS_P1_KEYS).find((k) => VS_P1_KEYS[k] === i);
      const p2k = Object.keys(VS_P2_KEYS).find((k) => VS_P2_KEYS[k] === i);
      hint = `<span class="key-hint">${p1k.toUpperCase()}</span> <span class="key-hint">${p2k.toUpperCase()}</span>`;
    }
    // solo: the player chose the keys on the setup screen, so no hint here
    btn.innerHTML = `<span class="arena-option-name">${opt.name}</span>${hint ? `<span class="key-hints">${hint}</span>` : ""}`;
    grid.appendChild(btn);
  });
  return grid;
}

/* ===================== VS mode ===================== */

let vsState = null;
let vsKeyHandler = null;

function vsSetup() {
  showSection("vs-setup");
}

function vsStart() {
  const p1Name = document.getElementById("p1-name").value.trim() || "Trainer 1";
  const p2Name = document.getElementById("p2-name").value.trim() || "Trainer 2";
  const rounds = Number(document.querySelector("#round-pills .round-pill.selected").dataset.rounds);

  vsState = {
    p1Name, p2Name, rounds,
    p1Total: 0, p2Total: 0,
    roundIndex: 0,
    usedIds: new Set(),
    current: null,
  };
  document.getElementById("vs-p1-name-lbl").textContent = p1Name;
  document.getElementById("vs-p2-name-lbl").textContent = p2Name;
  document.getElementById("vs-p1-score").textContent = "0";
  document.getElementById("vs-p2-score").textContent = "0";

  showSection("vs-play");
  if (vsKeyHandler) document.removeEventListener("keydown", vsKeyHandler);
  vsKeyHandler = handleVsKeydown;
  document.addEventListener("keydown", vsKeyHandler);

  vsPlayRound();
}

function vsPlayRound() {
  const correct = PokemonData.randomUnused(vsState.usedIds);
  vsState.usedIds.add(correct.id);
  const wrong = PokemonData.pickWrongOptions(correct, 2);
  const options = shuffle([correct, ...wrong]);
  const correctIndex = options.findIndex((o) => o.id === correct.id);

  vsState.current = {
    correct, options, correctIndex,
    p1Pick: null, p1Time: null, p2Pick: null, p2Time: null,
    resolved: false, startTime: Date.now(), timerHandle: null,
  };

  document.getElementById("vs-round-lbl").textContent = `Round ${vsState.roundIndex + 1} / ${vsState.rounds}`;
  document.getElementById("vs-p1-locked").classList.add("hidden");
  document.getElementById("vs-p2-locked").classList.add("hidden");

  const sprite = document.getElementById("vs-sprite");
  sprite.src = correct.artwork_url;
  sprite.classList.remove("revealing");
  sprite.classList.add("silhouette");
  // Force reflow so the animation restarts each round.
  void sprite.offsetWidth;
  sprite.style.animationDuration = `${VS_REVEAL_DURATION}s`;
  sprite.classList.add("revealing");

  renderOptionButtons("vs-options", options, { showKeyHints: "vs" });

  const bar = document.getElementById("vs-reveal-bar");
  bar.style.width = "0%";
  vsState.current.timerHandle = setInterval(() => {
    const elapsed = (Date.now() - vsState.current.startTime) / 1000;
    bar.style.width = Math.min(100, (elapsed / VS_REVEAL_DURATION) * 100) + "%";
    if (elapsed >= VS_REVEAL_DURATION) {
      finalizeVsRound();
    }
  }, 100);
}

function handleVsKeydown(e) {
  if (!vsState || !vsState.current || vsState.current.resolved) return;
  const key = e.key.toLowerCase();
  const cur = vsState.current;
  if (key in VS_P1_KEYS && cur.p1Pick === null) {
    cur.p1Pick = VS_P1_KEYS[key];
    cur.p1Time = Date.now() - cur.startTime;
    document.getElementById("vs-p1-locked").classList.remove("hidden");
  } else if (key in VS_P2_KEYS && cur.p2Pick === null) {
    cur.p2Pick = VS_P2_KEYS[key];
    cur.p2Time = Date.now() - cur.startTime;
    document.getElementById("vs-p2-locked").classList.remove("hidden");
  }
  if (cur.p1Pick !== null && cur.p2Pick !== null) {
    finalizeVsRound();
  }
}

function finalizeVsRound() {
  const cur = vsState.current;
  if (cur.resolved) return;
  cur.resolved = true;
  clearInterval(cur.timerHandle);

  const p1Correct = cur.p1Pick === cur.correctIndex;
  const p2Correct = cur.p2Pick === cur.correctIndex;
  const p1Score = Scoring.arenaScore(p1Correct, cur.p1Time, VS_REVEAL_DURATION);
  const p2Score = Scoring.arenaScore(p2Correct, cur.p2Time, VS_REVEAL_DURATION);
  vsState.p1Total += p1Score;
  vsState.p2Total += p2Score;
  document.getElementById("vs-p1-score").textContent = vsState.p1Total;
  document.getElementById("vs-p2-score").textContent = vsState.p2Total;

  const sprite = document.getElementById("vs-sprite");
  sprite.classList.remove("silhouette", "revealing");

  const grid = document.getElementById("vs-options");
  const buttons = grid.querySelectorAll(".arena-option-btn");
  buttons[cur.correctIndex].classList.add("correct");
  if (cur.p1Pick !== null && cur.p1Pick !== cur.correctIndex) buttons[cur.p1Pick].classList.add("wrong");
  if (cur.p2Pick !== null && cur.p2Pick !== cur.correctIndex) buttons[cur.p2Pick].classList.add("wrong");

  vsState.roundIndex += 1;
  setTimeout(() => {
    if (vsState.roundIndex >= vsState.rounds) {
      finishVsMatch();
    } else {
      vsPlayRound();
    }
  }, 1600);
}

function finishVsMatch() {
  document.removeEventListener("keydown", vsKeyHandler);
  vsKeyHandler = null;

  let winnerLine;
  if (vsState.p1Total > vsState.p2Total) winnerLine = `${vsState.p1Name} wins!`;
  else if (vsState.p2Total > vsState.p1Total) winnerLine = `${vsState.p2Name} wins!`;
  else winnerLine = "Draw!";

  Storage.arenaVsRecordMatch({
    p1Name: vsState.p1Name, p2Name: vsState.p2Name,
    p1Total: vsState.p1Total, p2Total: vsState.p2Total,
    winner: winnerLine, date: new Date().toISOString(),
  });

  document.getElementById("vs-winner-line").textContent = winnerLine;
  document.getElementById("vs-final-scores").textContent =
    `${vsState.p1Name}: ${vsState.p1Total}  ·  ${vsState.p2Name}: ${vsState.p2Total}`;
  showSection("vs-finished");
}

/* ===================== Solo mode ===================== */

let soloState = { keys: [null, null, null] };
let soloAwaitingSlot = null;
let soloKeyHandler = null;
let soloSetupKeyHandler = null;

function soloSetup() {
  soloState = { keys: soloState.keys.every(Boolean) ? soloState.keys : [null, null, null] };
  renderSoloKeySlots();
  showSection("solo-setup");
}

function renderSoloKeySlots() {
  const wrap = document.getElementById("solo-keybind-slots");
  wrap.innerHTML = "";
  soloState.keys.forEach((k, i) => {
    const slot = document.createElement("div");
    slot.className = "keybind-slot" + (soloAwaitingSlot === i ? " awaiting" : "");
    slot.innerHTML = `<div class="slot-label">Option ${i + 1}</div><div class="slot-key">${k ? k.toUpperCase() : "—"}</div>`;
    slot.addEventListener("click", () => {
      soloAwaitingSlot = i;
      renderSoloKeySlots();
    });
    wrap.appendChild(slot);
  });
  document.getElementById("solo-start-btn").classList.toggle("hidden", !soloState.keys.every(Boolean));

  if (soloSetupKeyHandler) document.removeEventListener("keydown", soloSetupKeyHandler);
  soloSetupKeyHandler = (e) => {
    if (soloAwaitingSlot === null) return;
    const key = e.key.toLowerCase();
    if (["enter", "escape", " ", "tab"].includes(key)) return;
    if (soloState.keys.includes(key)) return; // no duplicates
    soloState.keys[soloAwaitingSlot] = key;
    soloAwaitingSlot = null;
    renderSoloKeySlots();
  };
  document.addEventListener("keydown", soloSetupKeyHandler);
}

function soloStart() {
  if (soloSetupKeyHandler) {
    document.removeEventListener("keydown", soloSetupKeyHandler);
    soloSetupKeyHandler = null;
  }
  soloState = {
    keys: soloState.keys,
    lives: 3,
    roundNumber: 1,
    score: 0,
    usedIds: new Set(),
    current: null,
  };
  document.getElementById("solo-high").textContent = Storage.arenaSoloHigh();
  showSection("solo-play");

  if (soloKeyHandler) document.removeEventListener("keydown", soloKeyHandler);
  soloKeyHandler = handleSoloKeydown;
  document.addEventListener("keydown", soloKeyHandler);

  soloPlayRound();
}

function renderLives() {
  const el = document.getElementById("solo-lives");
  el.innerHTML = "";
  for (let i = 0; i < 3; i++) {
    const span = document.createElement("span");
    span.textContent = "♥";
    if (i >= soloState.lives) span.className = "lost";
    el.appendChild(span);
  }
}

function applySoloSilhouette(img, level) {
  img.classList.remove("silhouette");
  if (level <= 0) {
    img.style.filter = "";
    return;
  }
  if (level >= 1) {
    img.style.filter = "";
    img.classList.add("silhouette");
    return;
  }
  const b = 1 - level, inv = level, g = level;
  img.style.filter =
    `brightness(${b}) invert(${inv}) ` +
    `drop-shadow(0 0 ${2 * g}px rgba(255,255,255,${0.9 * g})) ` +
    `drop-shadow(0 0 ${6 * g}px rgba(255,255,255,${0.6 * g})) ` +
    `drop-shadow(0 0 ${16 * g}px rgba(255,255,255,${0.35 * g}))`;
}

function soloPlayRound() {
  const duration = Scoring.soloTimerDuration(soloState.roundNumber);
  const level = Scoring.soloSilhouetteLevel(soloState.roundNumber);

  const correct = PokemonData.randomUnused(soloState.usedIds);
  soloState.usedIds.add(correct.id);
  const wrong = PokemonData.pickWrongOptions(correct, 2);
  const options = shuffle([correct, ...wrong]);
  const correctIndex = options.findIndex((o) => o.id === correct.id);

  soloState.current = { correct, options, correctIndex, duration, resolved: false, startTime: Date.now(), timerHandle: null };

  renderLives();
  document.getElementById("solo-round").textContent = soloState.roundNumber;
  document.getElementById("solo-score").textContent = soloState.score;

  const sprite = document.getElementById("solo-sprite");
  sprite.src = correct.artwork_url;
  applySoloSilhouette(sprite, level);

  renderOptionButtons("solo-options", options, { showKeyHints: "solo" });

  const bar = document.getElementById("solo-timer-bar");
  bar.style.width = "100%";
  bar.className = "timer-bar-fill";
  soloState.current.timerHandle = setInterval(() => {
    const elapsed = (Date.now() - soloState.current.startTime) / 1000;
    const remaining = Math.max(0, duration - elapsed);
    const frac = remaining / duration;
    bar.style.width = frac * 100 + "%";
    bar.className = "timer-bar-fill";
    if (frac <= 0.15) bar.classList.add("red", "pulse");
    else if (frac <= 0.35) bar.classList.add("red");
    else if (frac <= 0.6) bar.classList.add("amber");
    if (remaining <= 0) {
      resolveSoloRound(null, null);
    }
  }, 100);
}

function handleSoloKeydown(e) {
  const cur = soloState.current;
  if (!cur || cur.resolved) return;
  const idx = soloState.keys.indexOf(e.key.toLowerCase());
  if (idx === -1) return;
  resolveSoloRound(idx, Date.now() - cur.startTime);
}

function resolveSoloRound(pickIndex, responseMs) {
  const cur = soloState.current;
  if (cur.resolved) return;
  cur.resolved = true;
  clearInterval(cur.timerHandle);

  const correct = pickIndex === cur.correctIndex;
  const score = Scoring.arenaScore(correct, responseMs, cur.duration);

  const sprite = document.getElementById("solo-sprite");
  sprite.classList.remove("silhouette");
  sprite.style.filter = "";

  const grid = document.getElementById("solo-options");
  const buttons = grid.querySelectorAll(".arena-option-btn");
  buttons[cur.correctIndex].classList.add("correct");
  if (pickIndex !== null && pickIndex !== cur.correctIndex) buttons[pickIndex].classList.add("wrong");

  if (correct) {
    soloState.score += score;
  } else {
    soloState.lives -= 1;
  }
  renderLives();
  document.getElementById("solo-score").textContent = soloState.score;

  soloState.roundNumber += 1;
  setTimeout(() => {
    if (soloState.lives <= 0) {
      finishSoloRun();
    } else {
      soloPlayRound();
    }
  }, 1400);
}

function finishSoloRun() {
  if (soloKeyHandler) {
    document.removeEventListener("keydown", soloKeyHandler);
    soloKeyHandler = null;
  }
  const high = Storage.arenaSoloRecord(soloState.score);
  document.getElementById("solo-final-line").textContent =
    `Final score: ${soloState.score}  ·  High score: ${high}`;
  showSection("solo-finished");
}

/* ===================== Wiring ===================== */

document.addEventListener("DOMContentLoaded", async () => {
  await PokemonData.load();

  const matchesPlayed = Storage.arenaVsHistory().length;
  if (matchesPlayed > 0) {
    const el = document.getElementById("vs-card-stat");
    el.textContent = `${matchesPlayed} match${matchesPlayed === 1 ? "" : "es"} played`;
    el.classList.remove("hidden");
  }
  const soloHigh = Storage.arenaSoloHigh();
  if (soloHigh > 0) {
    const el = document.getElementById("solo-card-stat");
    el.textContent = `High score: ${soloHigh}`;
    el.classList.remove("hidden");
  }

  document.getElementById("pick-vs").addEventListener("click", vsSetup);
  document.getElementById("pick-solo").addEventListener("click", soloSetup);

  document.querySelectorAll("#round-pills .round-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      document.querySelectorAll("#round-pills .round-pill").forEach((p) => p.classList.remove("selected"));
      pill.classList.add("selected");
    });
  });
  document.getElementById("vs-start-btn").addEventListener("click", vsStart);
  document.getElementById("vs-back-btn").addEventListener("click", () => showSection("arena-mode-select"));
  document.getElementById("vs-play-again-btn").addEventListener("click", vsStart);
  document.getElementById("vs-change-mode-btn").addEventListener("click", () => showSection("arena-mode-select"));

  document.getElementById("solo-start-btn").addEventListener("click", soloStart);
  document.getElementById("solo-back-btn").addEventListener("click", () => showSection("arena-mode-select"));
  document.getElementById("solo-play-again-btn").addEventListener("click", soloStart);
  document.getElementById("solo-change-mode-btn").addEventListener("click", () => showSection("arena-mode-select"));
});
