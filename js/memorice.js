// Memorice — UI. Rules, difficulty and Elo live in memorice-gen.js; this file
// owns the DOM: board, flip animation, preview, timer, variants and the Elo panel.

(() => {
  const $ = (id) => document.getElementById(id);
  const boardEl = $("memo-board");
  const levelInput = $("memo-level");
  const MISS_MS = 900;
  // Soft tint behind each artwork, by the Pokémon's primary type.
  const TYPE_COLORS = {
    normal: "#a8a77a", fire: "#ee8130", water: "#6390f0", electric: "#f7d02c", grass: "#7ac74c",
    ice: "#96d9d6", fighting: "#c22e28", poison: "#a33ea1", ground: "#e2bf65", flying: "#a98ff3",
    psychic: "#f95587", bug: "#a6b91a", rock: "#b6a136", ghost: "#735797", dragon: "#6f35fc",
    dark: "#705746", steel: "#b7b7ce", fairy: "#d685ad",
  };

  let pokemon = null;
  let level = MemoriceGen.sanitizeLevel(Storage.memoriceLevel());
  let options = Storage.memoriceOptions();     // { preview, copies, mode }
  let dealt = null;
  let state = null;
  let locked = false;           // preview showing or a miss being displayed
  let started = false;          // first flip happened (clock running)
  let finished = false;
  let startedAt = 0;
  let timerId = null;
  let previewId = null;
  let missId = null;
  let failId = null;

  const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const MODE_LABELS = { normal: "", perfect: "Juego perfecto", once: "Un error por carta" };
  const FAIL_MS = 3000;         // "¡Fallaste!" stays this long, then the level restarts
  const hasPreview = () => MemoriceGen.usesPreview(options);

  // ---- options ----------------------------------------------------------
  function saveOptions() { Storage.memoriceSetOptions(options); }

  function renderOptions() {
    $("memo-copies").textContent = String(options.copies);
    $("memo-copies-minus").disabled = options.copies <= MemoriceGen.MIN_COPIES;
    $("memo-copies-plus").disabled = options.copies >= MemoriceGen.MAX_COPIES;
    const btn = $("memo-preview");
    btn.setAttribute("aria-pressed", String(hasPreview()));
    btn.classList.toggle("active", hasPreview());
    btn.disabled = options.mode !== "normal";      // the modes decide the preview
    for (const [mode, id] of [["perfect", "memo-perfect"], ["once", "memo-once"]]) {
      $(id).setAttribute("aria-pressed", String(options.mode === mode));
      $(id).classList.toggle("active", options.mode === mode);
    }
    $("memo-mode-chip").textContent = MODE_LABELS[options.mode];
    $("memo-mode-chip").classList.toggle("hidden", options.mode === "normal");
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
  const toggleMode = (mode) => setOptions({ mode: options.mode === mode ? "normal" : mode });
  $("memo-perfect").addEventListener("click", () => toggleMode("perfect"));
  $("memo-once").addEventListener("click", () => toggleMode("once"));
  $("memo-retry").addEventListener("click", () => newGame());
  $("memo-new").addEventListener("click", () => { forfeitIfPlaying(); newGame(); });
  $("memo-again").addEventListener("click", () => newGame());
  $("memo-next").addEventListener("click", () => setLevel(level + 1));
  $("memo-ready").addEventListener("click", () => endPreview());
  $("memo-gear").addEventListener("click", () => {
    const open = $("memo-settings").classList.toggle("hidden") === false;
    $("memo-gear").setAttribute("aria-expanded", String(open));
    layoutBoard();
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
    const opp = MemoriceGen.opponentRating(params, hasPreview());
    const cur = Storage.memoriceElo();
    const u = MemoriceGen.eloUpdate(cur.elo, cur.games, opp, score, kScale);
    Storage.memoriceSetElo(u.elo, cur.games + 1);
    Storage.memoricePushHistory({
      t: Date.now(), level: params.level, copies: params.copies, preview: hasPreview(), mode: options.mode,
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
    clearTimeout(failId);
  }

  function newGame() {
    clearTimers();
    const seed = Math.floor(Math.random() * 4294967296);
    dealt = MemoriceGen.deal(pokemon, level, options.copies, seed);
    state = MemoriceGen.createState(dealt, options.mode);
    started = false;
    finished = false;
    locked = false;
    Celebrate.stop();
    $("memo-fail").classList.add("hidden");
    $("memo-win").classList.add("hidden");
    $("memo-banner").classList.add("hidden");
    $("memo-ready-screen").classList.add("hidden");
    $("memo-time").textContent = "0:00";
    renderBoard();
    updateStats();
    renderInfo();
    const best = Storage.memoriceBest(level, options.copies, hasPreview(), options.mode);
    $("memo-best").textContent = best === null ? "—" : fmtTime(best);
    if (hasPreview()) startPreview();
  }

  function renderInfo() {
    const p = dealt.params;
    const opp = Math.round(MemoriceGen.opponentRating(p, hasPreview()));
    let text = `${p.groups} Pokémon × ${p.copies} copias = ${p.cards} cartas · rating del tablero ${opp}`;
    if (!hasPreview()) text += " · sin vista previa";
    if (p.saturated) text += " · tamaño máximo: más nivel = más parecidos y menos vista previa";
    $("memo-info").textContent = text;
  }

  function updateStats() {
    $("memo-count").textContent = `${state.found.size}/${state.groups}`;
    $("memo-misses").textContent = String(state.misses);
  }

  function renderBoard() {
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
      front.style.setProperty("--tc", TYPE_COLORS[c.p.type1] || "#94a3b8");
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
    layoutBoard();
  }

  const cardEl = (i) => boardEl.children[i];

  // ---- layout: use all the room the viewport leaves ---------------------------
  // Pick the column count that makes the (square) cards as large as possible
  // for the available rectangle; among near-ties prefer the fullest last row.
  function layoutBoard() {
    if (!dealt) return;
    const stage = $("memo-stage");
    if (stage.classList.contains("hidden")) return;
    const n = dealt.params.cards;
    const cs = getComputedStyle(boardEl);
    const gap = parseFloat(cs.columnGap) || 0;
    const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + 2;
    const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + 2;
    const main = stage.parentElement;
    const mcs = getComputedStyle(main);
    const availW = main.clientWidth - parseFloat(mcs.paddingLeft) - parseFloat(mcs.paddingRight);
    const footer = document.querySelector(".site-footer");
    const top = stage.getBoundingClientRect().top + window.scrollY;
    const availH = window.innerHeight - top - (footer ? footer.offsetHeight : 0) - 14;

    const fit = (cols) => {
      const rows = Math.ceil(n / cols);
      const s = Math.min((availW - padX - gap * (cols - 1)) / cols, (availH - padY - gap * (rows - 1)) / rows);
      return { cols, rows, s, empty: cols * rows - n };
    };
    const all = [];
    for (let cols = 1; cols <= n; cols++) all.push(fit(cols));
    const best = Math.max(...all.map((f) => f.s));
    const pick = all.filter((f) => f.s >= best * 0.93).sort((a, b) => a.empty - b.empty || b.s - a.s)[0];
    const size = Math.max(28, Math.floor(pick.s));
    boardEl.style.gridTemplateColumns = `repeat(${pick.cols}, ${size}px)`;
    boardEl.style.gridAutoRows = `${size}px`;
    stage.style.width = `${pick.cols * size + gap * (pick.cols - 1) + padX}px`;
  }
  window.addEventListener("resize", layoutBoard);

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
      if (res.failed) { fail(); return; }
      missId = setTimeout(() => {
        for (const i of res.cells) {
          cardEl(i).classList.remove("up", "miss");
          if (options.mode === "once") {       // next time this card must be a hit
            cardEl(i).classList.add("burned");
            cardEl(i).setAttribute("aria-label", `Carta ${i + 1}, sin más errores`);
          }
        }
        locked = false;
      }, reduceMotion ? MISS_MS / 2 : MISS_MS);
    }
  });

  // Losing a strict mode costs the same Elo as abandoning a board after a miss.
  function fail() {
    clearInterval(timerId);
    const u = applyElo(0, 0.5, false);
    $("memo-fail-line").textContent = options.mode === "perfect"
      ? "En juego perfecto no se permite ningún error."
      : "Una de esas cartas ya había gastado su único error.";
    $("memo-fail-elo").textContent = `Elo ${Math.round(u.elo)} (−${Math.abs(u.delta).toFixed(1)})`;
    // leave the wrong cards in view for a moment before covering the board
    missId = setTimeout(() => {
      $("memo-fail").classList.remove("hidden");
      $("memo-retry").focus({ preventScroll: true });
      failId = setTimeout(newGame, FAIL_MS);
    }, MISS_MS);
  }

  function win() {
    clearInterval(timerId);
    const secs = (Date.now() - startedAt) / 1000;
    $("memo-time").textContent = fmtTime(secs);
    const p = dealt.params;
    const score = MemoriceGen.performanceScore(state.misses, p, hasPreview());
    const u = applyElo(score, 1, true);
    const best = Storage.memoriceRecordTime(level, p.copies, hasPreview(), options.mode, Math.round(secs));
    $("memo-best").textContent = fmtTime(best);
    $("memo-win-n").textContent = String(level);
    $("memo-win-line").textContent =
      `${fmtTime(secs)} · ${state.misses} ${state.misses === 1 ? "fallo" : "fallos"} · mejor ${fmtTime(best)}`;
    const sign = u.delta >= 0 ? "+" : "−";
    $("memo-win-elo").textContent =
      `Elo ${Math.round(u.elo)} (${sign}${Math.abs(u.delta).toFixed(1)}) · rendimiento ${Math.round(u.score * 100)}%`;
    $("memo-win-kicker").textContent = state.misses === 0 ? "¡Perfecto, sin fallos!" : "¡Completado!";
    $("memo-win").classList.remove("hidden");
    Celebrate.start($("memo-win"), dealt.pokemon);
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
