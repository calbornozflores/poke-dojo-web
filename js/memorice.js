// Memorice — UI. Rules, difficulty and Elo live in memorice-gen.js; this file
// owns the DOM: board, flip animation, preview, timer, variants and the Elo panel.

(() => {
  const $ = (id) => document.getElementById(id);
  const boardEl = $("memo-board");
  const levelInput = $("memo-level");
  const MISS_MS = 900;

  let pokemon = null;
  let level = MemoriceGen.sanitizeLevel(Storage.memoriceLevel());
  let options = Storage.memoriceOptions();     // { preview, copies }
  let dealt = null;
  let state = null;
  let locked = false;           // preview showing or a miss being displayed
  let started = false;          // first flip happened (clock running)
  let finished = false;
  let startedAt = 0;
  let timerId = null;
  let previewId = null;
  let missId = null;
  let boardKey = "";            // identifies the board kind for the Elo/best keys

  const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---- options ----------------------------------------------------------
  function saveOptions() { Storage.memoriceSetOptions(options); }

  function renderOptions() {
    $("memo-copies").textContent = String(options.copies);
    $("memo-copies-minus").disabled = options.copies <= MemoriceGen.MIN_COPIES;
    $("memo-copies-plus").disabled = options.copies >= MemoriceGen.MAX_COPIES;
    const btn = $("memo-preview");
    btn.setAttribute("aria-pressed", String(options.preview));
    btn.classList.toggle("active", options.preview);
  }

  function renderElo() {
    $("memo-elo").textContent = String(Math.round(Storage.memoriceElo().elo));
  }

  function setLevel(value) {
    forfeitIfPlaying();
    level = MemoriceGen.sanitizeLevel(value);
    levelInput.value = String(level);
    $("memo-level-label").textContent = String(level);
    Storage.memoriceSetLevel(level);
    newGame();
  }

  function setOptions(patch) {
    forfeitIfPlaying();
    options = { ...options, ...patch };
    saveOptions();
    renderOptions();
    newGame();
  }

  levelInput.addEventListener("change", () => setLevel(levelInput.value));
  levelInput.addEventListener("keydown", (e) => { if (e.key === "Enter") levelInput.blur(); });
  $("memo-minus").addEventListener("click", () => setLevel(level - 1));
  $("memo-plus").addEventListener("click", () => setLevel(level + 1));
  $("memo-copies-minus").addEventListener("click", () => setOptions({ copies: options.copies - 1 }));
  $("memo-copies-plus").addEventListener("click", () => setOptions({ copies: options.copies + 1 }));
  $("memo-preview").addEventListener("click", () => setOptions({ preview: !options.preview }));
  $("memo-new").addEventListener("click", () => { forfeitIfPlaying(); newGame(); });
  $("memo-again").addEventListener("click", () => newGame());
  $("memo-next").addEventListener("click", () => setLevel(level + 1));
  $("memo-ready").addEventListener("click", () => endPreview());
  $("memo-gear").addEventListener("click", () => {
    const open = $("memo-settings").classList.toggle("hidden") === false;
    $("memo-gear").setAttribute("aria-expanded", String(open));
  });

  // ---- Elo ----------------------------------------------------------------
  // Abandoning a board after missing is a loss against it (half K, so a
  // restart is not catastrophic). Abandoning a clean board costs nothing.
  function forfeitIfPlaying() {
    if (!state || finished || state.misses === 0) return;
    applyElo(0, 0.5, false);
  }

  function applyElo(score, kScale, won) {
    const params = dealt.params;
    const opp = MemoriceGen.opponentRating(params, options.preview);
    const cur = Storage.memoriceElo();
    const u = MemoriceGen.eloUpdate(cur.elo, cur.games, opp, score, kScale);
    Storage.memoriceSetElo(u.elo, cur.games + 1);
    Storage.memoricePushHistory({
      t: Date.now(), level: params.level, copies: params.copies, preview: options.preview,
      groups: params.groups, misses: state.misses, won,
      secs: started ? Math.round((Date.now() - startedAt) / 1000) : 0,
      score: Math.round(score * 1000) / 1000, opp: Math.round(opp), delta: Math.round(u.delta * 10) / 10,
    });
    finished = true;
    renderElo();
    return { ...u, opp, score };
  }

  // ---- game lifecycle -----------------------------------------------------
  function clearTimers() {
    clearInterval(timerId);
    clearInterval(previewId);
    clearTimeout(missId);
  }

  function newGame() {
    clearTimers();
    const seed = Math.floor(Math.random() * 4294967296);
    dealt = MemoriceGen.deal(pokemon, level, options.copies, seed);
    state = MemoriceGen.createState(dealt);
    started = false;
    finished = false;
    locked = false;
    boardKey = `${level}:${options.copies}:${options.preview}`;
    $("memo-win").classList.add("hidden");
    $("memo-banner").classList.add("hidden");
    $("memo-ready-screen").classList.add("hidden");
    $("memo-time").textContent = "0:00";
    renderBoard();
    updateStats();
    renderInfo();
    const best = Storage.memoriceBest(level, options.copies, options.preview);
    $("memo-best").textContent = best === null ? "—" : fmtTime(best);
    if (options.preview) startPreview();
  }

  function renderInfo() {
    const p = dealt.params;
    const opp = Math.round(MemoriceGen.opponentRating(p, options.preview));
    let text = `${p.groups} Pokémon × ${p.copies} copias = ${p.cards} cartas · rating del tablero ${opp}`;
    if (!options.preview) text += " · sin vista previa";
    if (p.saturated) text += " · tamaño máximo: más nivel = más parecidos y menos vista previa";
    $("memo-info").textContent = text;
  }

  function updateStats() {
    $("memo-count").textContent = `${state.found.size}/${state.groups}`;
    $("memo-misses").textContent = String(state.misses);
  }

  function renderBoard() {
    const { cols } = dealt.params;
    boardEl.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    boardEl.style.setProperty("--cols", cols);
    const frag = document.createDocumentFragment();
    for (const c of dealt.cards) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "memo-card";
      b.dataset.i = c.idx;
      b.setAttribute("role", "gridcell");
      b.setAttribute("aria-label", `Carta ${c.idx + 1}`);
      const inner = document.createElement("span");
      inner.className = "memo-inner";
      const back = document.createElement("span");
      back.className = "memo-face memo-back";
      const front = document.createElement("span");
      front.className = "memo-face memo-front";
      const img = document.createElement("img");
      img.alt = "";
      img.loading = "lazy";
      img.draggable = false;
      img.src = c.p.artwork_url || c.p.sprite_url;
      img.addEventListener("error", () => {
        if (c.p.sprite_url && img.src !== c.p.sprite_url) img.src = c.p.sprite_url;
        else img.style.visibility = "hidden";
      }, { once: true });
      front.appendChild(img);
      inner.append(back, front);
      b.appendChild(inner);
      frag.appendChild(b);
    }
    boardEl.replaceChildren(frag);
    $("memo-stage").classList.remove("hidden");
  }

  const cardEl = (i) => boardEl.children[i];

  // ---- preview ------------------------------------------------------------
  // Two phases: a 3-2-1 "get ready" over the face-down board, then the reveal.
  const READY_SECS = 3;

  function startPreview() {
    locked = true;
    let wait = READY_SECS;
    $("memo-ready-level").textContent = String(level);
    $("memo-ready-count").textContent = String(wait);
    $("memo-ready-screen").classList.remove("hidden");
    previewId = setInterval(() => {
      wait--;
      if (wait > 0) { $("memo-ready-count").textContent = String(wait); return; }
      clearInterval(previewId);
      $("memo-ready-screen").classList.add("hidden");
      revealPreview();
    }, 1000);
  }

  function revealPreview() {
    for (const el of boardEl.children) el.classList.add("up");
    let left = Math.ceil(dealt.params.previewSecs);
    $("memo-countdown").textContent = String(left);
    $("memo-banner").classList.remove("hidden");
    previewId = setInterval(() => {
      left--;
      if (left <= 0) endPreview();
      else $("memo-countdown").textContent = String(left);
    }, 1000);
  }

  function endPreview() {
    if (!locked || finished) return;
    clearInterval(previewId);
    $("memo-banner").classList.add("hidden");
    for (const el of boardEl.children) el.classList.remove("up");
    locked = false;
  }

  // ---- timer --------------------------------------------------------------
  function startTimer() {
    clearInterval(timerId);
    startedAt = Date.now();
    started = true;
    timerId = setInterval(() => {
      $("memo-time").textContent = fmtTime((Date.now() - startedAt) / 1000);
    }, 500);
  }

  // ---- flipping -----------------------------------------------------------
  boardEl.addEventListener("click", (e) => {
    const el = e.target.closest(".memo-card");
    if (!el || locked || finished || !state) return;
    const idx = Number(el.dataset.i);
    const res = MemoriceGen.flip(state, idx);
    if (res.kind === "ignored") return;
    if (!started) startTimer();
    el.classList.add("up");

    if (res.kind === "hit") {
      const hue = (state.found.size * 47) % 360;
      for (const i of res.cells) {
        cardEl(i).classList.add("found");
        cardEl(i).style.setProperty("--h", hue);
      }
      updateStats();
      if (res.won) win();
    } else if (res.kind === "miss") {
      locked = true;
      updateStats();
      for (const i of res.cells) cardEl(i).classList.add("miss");
      missId = setTimeout(() => {
        for (const i of res.cells) cardEl(i).classList.remove("up", "miss");
        locked = false;
      }, reduceMotion ? MISS_MS / 2 : MISS_MS);
    }
  });

  function win() {
    clearInterval(timerId);
    const secs = (Date.now() - startedAt) / 1000;
    $("memo-time").textContent = fmtTime(secs);
    const p = dealt.params;
    const score = MemoriceGen.performanceScore(state.misses, p, options.preview);
    const u = applyElo(score, 1, true);
    const best = Storage.memoriceRecordTime(level, p.copies, options.preview, Math.round(secs));
    $("memo-best").textContent = fmtTime(best);
    $("memo-win-n").textContent = String(level);
    $("memo-win-line").textContent =
      `${fmtTime(secs)} · ${state.misses} ${state.misses === 1 ? "fallo" : "fallos"} · mejor ${fmtTime(best)}`;
    const sign = u.delta >= 0 ? "+" : "−";
    $("memo-win-elo").textContent =
      `Elo ${Math.round(u.elo)} (${sign}${Math.abs(u.delta).toFixed(1)}) · rendimiento ${Math.round(u.score * 100)}%`;
    $("memo-win").classList.remove("hidden");
    $("memo-next").focus({ preventScroll: true });
  }

  // ---- boot ---------------------------------------------------------------
  levelInput.value = String(level);
  $("memo-level-label").textContent = String(level);
  renderOptions();
  renderElo();
  PokemonData.load().then(() => {
    pokemon = PokemonData.all();
    $("memo-loading").classList.add("hidden");
    newGame();
  }).catch(() => {
    $("memo-loading").textContent = "No se pudieron cargar los Pokémon. Sirve la carpeta por HTTP (python3 -m http.server).";
  });
})();
