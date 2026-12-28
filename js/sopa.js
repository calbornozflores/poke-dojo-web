// Sopa de letras — UI. Generation lives in sopa-gen.js; this file owns the
// DOM: board, selection (drag or tap-tap), word cards, timer and level input.

(() => {
  const $ = (id) => document.getElementById(id);
  const boardEl = $("sopa-board");
  const cardsEl = $("sopa-cards");
  const levelInput = $("sopa-level");

  let pool = null;
  let pokemon = null;
  let puzzle = null;
  let level = SopaGen.sanitizeLevel(Storage.sopaLevel());
  let found = new Set();      // word strings already found
  let startedAt = 0;
  let timerId = null;
  let finished = false;

  // selection state
  let anchor = null;          // {r,c} first tap/press
  let dragging = false;
  let previewCells = [];

  const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

  // ---- level handling ---------------------------------------------------
  function setLevel(value, { regenerate = true } = {}) {
    level = SopaGen.sanitizeLevel(value);
    levelInput.value = String(level);
    $("sopa-level-label").textContent = String(level);
    Storage.sopaSetLevel(level);
    if (regenerate) newPuzzle();
  }

  levelInput.addEventListener("change", () => setLevel(levelInput.value));
  levelInput.addEventListener("keydown", (e) => { if (e.key === "Enter") levelInput.blur(); });
  $("sopa-minus").addEventListener("click", () => setLevel(level - 1));
  $("sopa-plus").addEventListener("click", () => setLevel(level + 1));
  $("sopa-new").addEventListener("click", () => newPuzzle());
  $("sopa-again").addEventListener("click", () => newPuzzle());
  $("sopa-next").addEventListener("click", () => setLevel(level + 1));

  $("sopa-gear").addEventListener("click", () => {
    const open = $("sopa-settings").classList.toggle("hidden") === false;
    $("sopa-gear").setAttribute("aria-expanded", String(open));
    layoutSopa();
  });
  window.addEventListener("resize", () => layoutSopa());

  // Fit board + word list to the free viewport. The board is square and as big as
  // possible; the list goes beside it or below, and its rows (artwork + name) grow
  // from ROW_MIN to ROW_MAX to use whatever space the board leaves over.
  const ROW_MIN = 28, ROW_MAX = 52, ROW_GAP = 2, COL_GAP = 10, GAP = 12, MIN_SIDE = 220;
  const measureCtx = document.createElement("canvas").getContext("2d");
  let nameEm = 6;             // widest name of the puzzle, in em

  function measureNames() {
    measureCtx.font = `600 100px ${getComputedStyle(cardsEl).fontFamily}`;
    nameEm = Math.max(...puzzle.words.map((w) => measureCtx.measureText(`✓ ${w.display}`).width)) / 100;
  }

  function layoutSopa() {
    if (!puzzle) return;
    const stage = $("sopa-stage"), wrap = $("sopa-wrap"), words = $("sopa-words");
    const main = document.querySelector("main");
    const cs = getComputedStyle(main);
    const availW = main.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const footer = document.querySelector(".site-footer");
    const availH = window.innerHeight - stage.getBoundingClientRect().top
      - footer.offsetHeight - parseFloat(cs.paddingBottom) - 6;
    const n = puzzle.words.length;

    const options = [];
    for (let row = ROW_MIN; row <= ROW_MAX; row++) {
      // name font is row / 2 (see .sopa-card-name); 14px = gap + padding
      const colw = Math.ceil(row + nameEm * row * 0.5 + 14);
      for (let cols = 1; cols <= n; cols++) {
        const listW = cols * colw + (cols - 1) * COL_GAP;
        if (listW > availW && cols > 1) break;
        const rows = Math.ceil(n / cols);
        const listH = rows * row + (rows - 1) * ROW_GAP;
        const opt = { row, colw, cols, rows };
        // very long lists never fit: 4 columns that scroll beat a tiny board
        const fits = listH <= availH || (row === ROW_MIN && cols === 4);
        if (fits) options.push({ ...opt, below: false, side: Math.min(availW - listW - GAP, availH) });
        const room = availH - listH - GAP;
        // at the minimum row size the page may scroll; bigger rows must earn their place
        if (room >= MIN_SIDE || row === ROW_MIN) {
          options.push({ ...opt, below: true, side: Math.min(availW, Math.max(room, MIN_SIDE)) });
        }
      }
    }
    // Biggest rows among the layouts that keep the board (nearly) as big as it can
    // be. Only a roomy board may give up a little; on a phone it keeps every pixel.
    const maxSide = Math.max(...options.map((o) => o.side));
    const floor = Math.max(maxSide * 0.92, Math.min(maxSide, 560));
    // Ties: a compact list below (fewer rows), a slim one beside (fewer columns).
    const span = (o) => (o.below ? o.rows : o.cols);
    const best = options.filter((o) => o.side >= floor)
      .sort((a, b) => b.row - a.row || b.side - a.side || a.below - b.below || span(a) - span(b))[0];

    const side = Math.max(Math.floor(best.side), 120);
    stage.classList.toggle("below", best.below);
    wrap.style.width = wrap.style.height = side + "px";
    words.style.setProperty("--rows", best.rows);
    words.style.setProperty("--row", best.row + "px");
    words.style.setProperty("--colw", best.colw + "px");
    words.style.maxWidth = "100%";
  }

  // ---- puzzle lifecycle -------------------------------------------------
  function newPuzzle() {
    const seed = Math.floor(Math.random() * 4294967296);
    puzzle = SopaGen.generate(pokemon, level, seed, pool);
    found = new Set();
    finished = false;
    anchor = null;
    previewCells = [];
    Celebrate.stop();
    $("sopa-win").classList.add("hidden");
    renderBoard();
    renderCards();
    renderInfo();
    updateCount();
    measureNames();
    layoutSopa();
    const best = Storage.sopaBest(level);
    $("sopa-best").textContent = best === null ? "—" : fmtTime(best);
    startTimer();
  }

  function renderInfo() {
    const p = puzzle.params;
    const dirs = p.dirCount <= 2 ? "→ ↓" : p.dirCount <= 3 ? "→ ↓ ↘" : p.dirCount <= 5 ? "→ ↓ ↘ ← ↑" : "8 direcciones";
    let text = `Nivel ${level} · cuadrícula ${puzzle.size}×${puzzle.size} · ${puzzle.words.length} nombres · ${dirs} · dificultad interna ${Math.round(puzzle.difficulty)}`;
    if (puzzle.saturated) text += " · tamaño máximo alcanzado: en niveles más altos sube la densidad y los señuelos";
    $("sopa-info").textContent = text;
  }

  const SVGNS = "http://www.w3.org/2000/svg";
  const inkEl = $("sopa-ink");
  let selLine = null;
  // Draw cells first..last as one rounded capsule (a thick round-capped line).
  function capsule(first, last, color, opacity) {
    const n = puzzle.size;
    const el = document.createElementNS(SVGNS, "line");
    const d = 0.001; // zero-length lines don't always render their caps
    el.setAttribute("x1", (first % n) + 0.5);
    el.setAttribute("y1", Math.floor(first / n) + 0.5);
    el.setAttribute("x2", (last % n) + 0.5 + (first === last ? d : 0));
    el.setAttribute("y2", Math.floor(last / n) + 0.5);
    el.setAttribute("stroke-width", 0.8);
    el.setAttribute("stroke", color);
    el.setAttribute("stroke-opacity", opacity);
    inkEl.appendChild(el);
    return el;
  }

  function renderBoard() {
    const { size, letters } = puzzle;
    inkEl.setAttribute("viewBox", `0 0 ${size} ${size}`);
    inkEl.replaceChildren();
    selLine = null;
    boardEl.style.setProperty("--n", size);
    boardEl.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
    boardEl.style.gridTemplateRows = `repeat(${size}, 1fr)`;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < letters.length; i++) {
      const d = document.createElement("div");
      d.className = "sopa-cell";
      d.dataset.i = i;
      d.setAttribute("role", "gridcell");
      d.textContent = letters[i];
      frag.appendChild(d);
    }
    boardEl.replaceChildren(frag);
  }

  function renderCards() {
    const frag = document.createDocumentFragment();
    puzzle.words.forEach((w) => {
      const card = document.createElement("div");
      card.className = "sopa-card";
      card.dataset.word = w.word;
      const img = document.createElement("img");
      img.alt = "";
      img.loading = "lazy";
      // the artwork is ~200 KB: show the tiny sprite until it arrives
      if (w.p.sprite_url) img.style.background = `url("${w.p.sprite_url}") center / contain no-repeat`;
      img.addEventListener("load", () => { img.style.background = ""; }, { once: true });
      img.src = w.p.artwork_url || w.p.sprite_url;
      img.addEventListener("error", () => {
        if (w.p.sprite_url && img.src !== w.p.sprite_url) img.src = w.p.sprite_url;
        else img.style.visibility = "hidden";
      }, { once: true });
      const name = document.createElement("span");
      name.className = "sopa-card-name";
      name.textContent = w.display;
      card.append(img, name);
      frag.appendChild(card);
    });
    cardsEl.replaceChildren(frag);
  }

  function updateCount() {
    $("sopa-count").textContent = `${found.size}/${puzzle.words.length}`;
  }

  // ---- timer ------------------------------------------------------------
  function startTimer() {
    clearInterval(timerId);
    startedAt = Date.now();
    $("sopa-time").textContent = "0:00";
    timerId = setInterval(() => {
      $("sopa-time").textContent = fmtTime((Date.now() - startedAt) / 1000);
    }, 500);
  }

  // ---- selection --------------------------------------------------------
  function cellAt(e) {
    const rect = boardEl.getBoundingClientRect();
    const n = puzzle.size;
    const c = Math.floor(((e.clientX - rect.left) / rect.width) * n);
    const r = Math.floor(((e.clientY - rect.top) / rect.height) * n);
    if (r < 0 || c < 0 || r >= n || c >= n) return null;
    return { r, c };
  }

  // Snap the pointer to the nearest of the 8 directions from the anchor.
  function snap(a, b) {
    const n = puzzle.size;
    const dr = b.r - a.r, dc = b.c - a.c;
    if (dr === 0 && dc === 0) return { r: a.r, c: a.c };
    const k = Math.round(Math.atan2(dr, dc) / (Math.PI / 4));
    const ux = Math.round(Math.cos(k * Math.PI / 4));
    const uy = Math.round(Math.sin(k * Math.PI / 4));
    let len = Math.round((dc * ux + dr * uy) / (ux * ux + uy * uy));
    len = Math.max(0, len);
    while (len > 0) {
      const r = a.r + uy * len, c = a.c + ux * len;
      if (r >= 0 && c >= 0 && r < n && c < n) return { r, c };
      len--;
    }
    return { r: a.r, c: a.c };
  }

  function lineCells(a, b) {
    const n = puzzle.size;
    const dr = Math.sign(b.r - a.r), dc = Math.sign(b.c - a.c);
    const len = Math.max(Math.abs(b.r - a.r), Math.abs(b.c - a.c)) + 1;
    return Array.from({ length: len }, (_, i) => (a.r + dr * i) * n + (a.c + dc * i));
  }

  function setPreview(cells) {
    for (const i of previewCells) boardEl.children[i].classList.remove("sel");
    previewCells = cells;
    for (const i of cells) boardEl.children[i].classList.add("sel");
    if (selLine) { selLine.remove(); selLine = null; }
    if (cells.length) selLine = capsule(cells[0], cells[cells.length - 1], "#6c63ff", 0.95);
  }

  function finishSelection(a, b) {
    setPreview([]);
    const hit = SopaGen.matchSelection(puzzle, a, b);
    if (!hit || found.has(hit.word.word)) return;
    markFound(hit.word, hit.cells);
  }

  function markFound(w, cells) {
    found.add(w.word);
    const hue = (found.size * 47) % 360;
    for (const i of cells) boardEl.children[i].classList.add("found");
    const ink = capsule(cells[0], cells[cells.length - 1], `hsl(${hue} 60% 38%)`, 0.9);
    if (selLine) inkEl.insertBefore(ink, selLine);
    const card = cardsEl.querySelector(`[data-word="${w.word}"]`);
    if (card) { card.classList.add("found"); card.style.setProperty("--h", hue); }
    updateCount();
    if (found.size === puzzle.words.length) win();
  }

  function win() {
    finished = true;
    clearInterval(timerId);
    const secs = (Date.now() - startedAt) / 1000;
    const best = Storage.sopaRecordTime(level, Math.round(secs));
    $("sopa-best").textContent = fmtTime(best);
    $("sopa-time").textContent = fmtTime(secs);
    $("sopa-win-line").textContent = `Nivel ${level} en ${fmtTime(secs)} · mejor: ${fmtTime(best)}`;
    $("sopa-win").classList.remove("hidden");
    Celebrate.start($("sopa-win"), puzzle.words.map((w) => w.p));
    $("sopa-next").focus({ preventScroll: true });
  }

  boardEl.addEventListener("pointerdown", (e) => {
    if (finished || !puzzle) return;
    const cell = cellAt(e);
    if (!cell) return;
    e.preventDefault();
    boardEl.setPointerCapture(e.pointerId);
    if (anchor) {                           // second tap of a tap-tap selection
      const end = snap(anchor, cell);
      const a = anchor;
      anchor = null;
      finishSelection(a, end);
      return;
    }
    anchor = cell;
    dragging = true;
    setPreview([cell.r * puzzle.size + cell.c]);
  });

  boardEl.addEventListener("pointermove", (e) => {
    if (!anchor || !puzzle) return;
    if (!dragging && e.pointerType !== "mouse") return;
    const cell = cellAt(e);
    if (!cell) return;
    setPreview(lineCells(anchor, snap(anchor, cell)));
  });

  boardEl.addEventListener("pointerup", (e) => {
    if (!dragging || !anchor) return;
    dragging = false;
    const cell = cellAt(e);
    const end = cell ? snap(anchor, cell) : anchor;
    if (end.r === anchor.r && end.c === anchor.c) return; // a tap: wait for the 2nd tap
    const a = anchor;
    anchor = null;
    finishSelection(a, end);
  });

  boardEl.addEventListener("pointercancel", () => {
    dragging = false;
    anchor = null;
    setPreview([]);
  });

  // ---- boot -------------------------------------------------------------
  PokemonData.load().then(() => {
    pokemon = PokemonData.all();
    pool = SopaGen.buildPool(pokemon);
    $("sopa-loading").classList.add("hidden");
    $("sopa-stage").classList.remove("hidden");
    setLevel(level);
  }).catch(() => {
    $("sopa-loading").textContent = "No se pudieron cargar los Pokémon. Sirve la carpeta por HTTP (python3 -m http.server).";
  });
})();
