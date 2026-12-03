// Dojo: 9 solo drills. All unlocked from the start, uniform-random Pokemon
// selection (poke-dojo's EVO/XGBoost "challenge" picker is out of scope).

const DOJO_MODES = [
  { key: "name_easy", title: "Name It", tier: "Easy", family: "name" },
  { key: "name_guess", title: "Name It", tier: "Medium", family: "name" },
  { key: "name_hard", title: "Name It", tier: "Hard", family: "name" },
  { key: "number_easy", title: "Guess the Number", tier: "Easy", family: "number" },
  { key: "number_medium", title: "Guess the Number", tier: "Medium", family: "number" },
  { key: "number_guess", title: "Guess the Number", tier: "Hard", family: "number" },
  { key: "type_easy", title: "Guess the Type", tier: "Easy", family: "type" },
  { key: "type_medium", title: "Guess the Type", tier: "Medium", family: "type" },
  { key: "type_hard", title: "Guess the Type", tier: "Hard", family: "type" },
];

const ROUND_DURATION = 30;

let state = {
  mode: null,
  pokemon: null,
  roundData: null, // mode-specific extra data (options, hint, etc.)
  startTime: 0,
  timerHandle: null,
  submitted: false,
  streak: 0,
  selectedTypes: [],
};

// Same icon convention as poke-dojo's sidebar: Pikachu=Name It,
// Arceus=Guess the Number, Eevee=Guess the Type. Defaults match poke-dojo's
// own default active submode per family.
const DRILL_FAMILIES = [
  {
    family: "name",
    title: "Name It",
    iconId: 25,
    desc: "See the artwork, type the name — or face the silhouette on Hard.",
    tiers: ["name_easy", "name_guess", "name_hard"],
    defaultTier: "name_guess",
  },
  {
    family: "number",
    title: "Guess the Number",
    iconId: 493,
    desc: "Enter the Pokédex number — hints shrink from a range to nothing.",
    tiers: ["number_easy", "number_medium", "number_guess"],
    defaultTier: "number_medium",
  },
  {
    family: "type",
    title: "Guess the Type",
    iconId: 133,
    desc: "Identify its type — one guess on Easy, two among all eighteen on Hard.",
    tiers: ["type_easy", "type_medium", "type_hard"],
    defaultTier: "type_medium",
  },
];

const selectedTier = {};
for (const fam of DRILL_FAMILIES) selectedTier[fam.family] = fam.defaultTier;

function modeByKey(key) {
  return DOJO_MODES.find((m) => m.key === key);
}

function renderPicker() {
  const grid = document.getElementById("mode-grid");
  grid.innerHTML = "";

  for (const fam of DRILL_FAMILIES) {
    const card = document.createElement("div");
    card.className = "drill-card";

    const iconUrl = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${fam.iconId}.png`;
    const head = document.createElement("div");
    head.className = "drill-card-head";
    head.innerHTML = `
      <img class="drill-icon" src="${iconUrl}" alt="" />
      <div><h3>${fam.title}</h3><p>${fam.desc}</p></div>
    `;
    card.appendChild(head);

    const switchEl = document.createElement("div");
    switchEl.className = "tier-switch";
    for (const tierKey of fam.tiers) {
      const m = modeByKey(tierKey);
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = "tier-pill" + (selectedTier[fam.family] === tierKey ? " active" : "");
      pill.textContent = m.tier;
      pill.addEventListener("click", () => {
        selectedTier[fam.family] = tierKey;
        renderPicker();
      });
      switchEl.appendChild(pill);
    }
    card.appendChild(switchEl);

    const currentKey = selectedTier[fam.family];
    const foot = document.createElement("div");
    foot.className = "drill-card-foot";
    foot.innerHTML = `<span class="best">Best <b>${Storage.dojoBest(currentKey)}</b></span>`;
    const playBtn = document.createElement("button");
    playBtn.className = "btn-play";
    playBtn.textContent = "Play ▶";
    playBtn.addEventListener("click", () => startMode(currentKey));
    foot.appendChild(playBtn);
    card.appendChild(foot);

    grid.appendChild(card);
  }
}

function startMode(key) {
  state.mode = modeByKey(key);
  state.streak = 0;
  document.getElementById("dojo-picker").classList.add("hidden");
  document.getElementById("dojo-game").classList.remove("hidden");
  document.getElementById("mode-heading").textContent = `${state.mode.title} — ${state.mode.tier}`;
  updateStatChips();
  nextRound();
}

function backToPicker() {
  clearInterval(state.timerHandle);
  document.getElementById("dojo-game").classList.add("hidden");
  document.getElementById("dojo-picker").classList.remove("hidden");
  renderPicker();
}

function updateStatChips() {
  document.getElementById("stat-streak").textContent = state.streak;
  document.getElementById("stat-best").textContent = Storage.dojoBest(state.mode.key);
}

function nextRound() {
  state.pokemon = PokemonData.randomOne();
  state.submitted = false;
  state.selectedTypes = [];
  document.getElementById("result-panel").classList.add("hidden");
  document.getElementById("submit-btn").disabled = false;
  document.getElementById("submit-btn").classList.remove("hidden");

  buildRoundUI();
  startTimer();
}

function buildRoundUI() {
  const family = state.mode.family;
  const tier = state.mode.key;
  const p = state.pokemon;
  const spriteEl = document.getElementById("pokemon-sprite");
  const nameDisplay = document.getElementById("pokemon-name-display");
  const inputArea = document.getElementById("answer-input-area");

  spriteEl.src = p.artwork_url;
  spriteEl.classList.toggle("silhouette", tier === "name_hard");
  nameDisplay.classList.add("hidden");
  inputArea.innerHTML = "";

  if (family === "name") {
    nameDisplay.classList.add("hidden");
    if (tier === "name_easy") {
      const distractors = PokemonData.pickWrongOptions(p, 2);
      const options = shuffle([p, ...distractors]);
      state.roundData = { options };
      const grid = document.createElement("div");
      grid.className = "choice-grid";
      for (const opt of options) {
        const btn = document.createElement("button");
        btn.className = "choice-btn";
        btn.textContent = opt.name;
        btn.dataset.name = opt.name;
        btn.addEventListener("click", () => {
          grid.querySelectorAll(".choice-btn").forEach((b) => b.classList.remove("selected"));
          btn.classList.add("selected");
          state.roundData.selected = opt.name;
          submitRound();
        });
        grid.appendChild(btn);
      }
      inputArea.appendChild(grid);
    } else {
      // name_guess (Medium) / name_hard: full art or silhouette, free text
      const label = document.createElement("label");
      label.textContent = "Type the Pokémon's name";
      const input = document.createElement("input");
      input.type = "text";
      input.autocomplete = "off";
      input.id = "free-text-input";
      inputArea.appendChild(label);
      inputArea.appendChild(input);
      setTimeout(() => input.focus(), 0);
    }
  } else if (family === "number") {
    nameDisplay.textContent = p.name;
    nameDisplay.classList.remove("hidden");
    let hint = "";
    if (tier === "number_easy") {
      const r = Math.floor(Math.random() * 20);
      const start = Math.max(1, p.id - r);
      const end = Math.min(1025, start + 19);
      hint = `Between #${start} and #${end}`;
    } else if (tier === "number_medium") {
      const [lo, hi] = generationRangeOf(p.id);
      hint = `Somewhere in Gen ${p.generation} (#${lo}–#${hi})`;
    } else {
      hint = "No hint — full range, #1–#1025";
    }
    const label = document.createElement("label");
    label.textContent = "Pokédex number";
    const hintEl = document.createElement("div");
    hintEl.className = "hint-text";
    hintEl.textContent = hint;
    const input = document.createElement("input");
    input.type = "number";
    input.min = 1;
    input.max = 1025;
    input.id = "number-input";
    inputArea.appendChild(label);
    inputArea.appendChild(hintEl);
    inputArea.appendChild(input);
    setTimeout(() => input.focus(), 0);
  } else if (family === "type") {
    nameDisplay.textContent = p.name;
    nameDisplay.classList.remove("hidden");
    const pokemonTypes = [p.type1, p.type2].filter(Boolean);
    let pool, multi;
    if (tier === "type_easy") {
      const wrong = shuffle(ALL_TYPES.filter((t) => !pokemonTypes.includes(t))).slice(0, 4 - pokemonTypes.length);
      pool = shuffle([...pokemonTypes, ...wrong]);
      multi = false;
    } else if (tier === "type_medium") {
      const wrong = shuffle(ALL_TYPES.filter((t) => !pokemonTypes.includes(t))).slice(0, 9 - pokemonTypes.length);
      pool = shuffle([...pokemonTypes, ...wrong]);
      multi = true;
    } else {
      pool = shuffle([...ALL_TYPES]);
      multi = true;
    }
    state.roundData = { pool, multi, pokemonTypes };
    const grid = document.createElement("div");
    grid.className = "choice-grid " + (pool.length === 18 ? "types-18" : pool.length === 9 ? "types-9" : "");
    for (const t of pool) {
      const btn = document.createElement("button");
      btn.className = "choice-btn";
      btn.innerHTML = `<img src="${typeIconUrl(t)}" alt="" /> ${t}`;
      btn.dataset.type = t;
      btn.addEventListener("click", () => {
        if (!multi) {
          grid.querySelectorAll(".choice-btn").forEach((b) => b.classList.remove("selected"));
          btn.classList.add("selected");
          state.selectedTypes = [t];
        } else {
          if (btn.classList.contains("selected")) {
            btn.classList.remove("selected");
            state.selectedTypes = state.selectedTypes.filter((x) => x !== t);
          } else if (state.selectedTypes.length < 2) {
            btn.classList.add("selected");
            state.selectedTypes.push(t);
          }
        }
      });
      grid.appendChild(btn);
    }
    inputArea.appendChild(grid);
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

function startTimer() {
  state.startTime = Date.now();
  clearInterval(state.timerHandle);
  const bar = document.getElementById("timer-bar");
  bar.style.width = "100%";
  bar.className = "timer-bar-fill";
  state.timerHandle = setInterval(() => {
    const elapsed = (Date.now() - state.startTime) / 1000;
    const remaining = Math.max(0, ROUND_DURATION - elapsed);
    const pct = (remaining / ROUND_DURATION) * 100;
    bar.style.width = pct + "%";
    bar.className = "timer-bar-fill";
    if (remaining <= 5) bar.classList.add("red", "pulse");
    else if (remaining <= 7) bar.classList.add("red");
    else if (remaining <= 15) bar.classList.add("amber");
    if (remaining <= 0) {
      clearInterval(state.timerHandle);
      submitRound();
    }
  }, 100);
}

function getTimeUsed() {
  return Math.max(0, Math.min(ROUND_DURATION, (Date.now() - state.startTime) / 1000));
}

function computeAccuracy() {
  const family = state.mode.family;
  const tier = state.mode.key;
  const p = state.pokemon;

  if (family === "name") {
    if (tier === "name_easy") {
      const selected = state.roundData?.selected;
      return Scoring.binaryAccuracy(selected === p.name);
    }
    const input = document.getElementById("free-text-input");
    const guess = input ? input.value : "";
    return Scoring.nameAccuracy(guess, p.name);
  }

  if (family === "number") {
    const input = document.getElementById("number-input");
    const guess = input && input.value !== "" ? Number(input.value) : -99999;
    return Scoring.numberAccuracy(guess, p.id);
  }

  if (family === "type") {
    const pokemonTypes = state.roundData.pokemonTypes;
    if (!state.roundData.multi) {
      const selected = state.selectedTypes[0];
      return Scoring.binaryAccuracy(pokemonTypes.includes(selected));
    }
    return Scoring.typeMultiAccuracy(state.selectedTypes, pokemonTypes);
  }
  return 0;
}

function submitRound() {
  if (state.submitted) return;
  state.submitted = true;
  clearInterval(state.timerHandle);
  document.getElementById("submit-btn").disabled = true;

  const timeUsed = getTimeUsed();
  const accuracy = computeAccuracy();
  const finalScore = Scoring.dojoFinalScore(accuracy, timeUsed);

  document.getElementById("pokemon-sprite").classList.remove("silhouette");

  if (accuracy >= 80) state.streak += 1;
  else state.streak = 0;
  const newBest = Storage.dojoRecordScore(state.mode.key, finalScore);
  updateStatChips();
  document.getElementById("stat-last").textContent = finalScore;

  const panel = document.getElementById("result-panel");
  panel.classList.remove("hidden");
  const scoreLine = document.getElementById("result-score");
  scoreLine.textContent = `Score: ${finalScore}`;
  scoreLine.className = "score-line " + (accuracy >= 80 ? "good" : accuracy > 0 ? "" : "bad");
  document.getElementById("result-accuracy").textContent = accuracy.toFixed(1) + "%";
  document.getElementById("result-time").textContent = timeUsed.toFixed(1) + "s";
  document.getElementById("result-answer").textContent = `${state.pokemon.name} (#${state.pokemon.id})`;
}

document.addEventListener("DOMContentLoaded", async () => {
  await PokemonData.load();
  renderPicker();
  document.getElementById("submit-btn").addEventListener("click", submitRound);
  document.getElementById("next-round-btn").addEventListener("click", nextRound);
  document.getElementById("back-to-picker").addEventListener("click", backToPicker);

  // Enter submits the round (any mode — text input, number input, or a
  // choice already picked with the mouse); any key once the
  // solution is showing advances to the next round.
  // Name It Easy: ←/↓/→, Q/W/E and 1/2/3 pick the first/second/third option
  // and submit immediately.
  const CHOICE_KEYS = {
    ArrowLeft: 0, ArrowDown: 1, ArrowRight: 2,
    q: 0, w: 1, e: 2,
    1: 0, 2: 1, 3: 2,
  };
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (state.mode?.key !== "name_easy" || state.submitted) return;
    if (document.getElementById("dojo-game").classList.contains("hidden")) return;
    const idx = CHOICE_KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (idx === undefined) return;
    const btn = document.querySelectorAll("#answer-input-area .choice-btn")[idx];
    if (!btn) return;
    e.preventDefault();
    e.stopImmediatePropagation(); // this keypress submits; it must not also advance
    btn.click();
  });

  document.addEventListener("keydown", (e) => {
    if (document.getElementById("dojo-game").classList.contains("hidden")) return;
    if (state.submitted) {
      // solution showing: any key advances (but not bare modifiers, browser
      // shortcuts, or auto-repeat of the key that just submitted)
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (["Shift", "Control", "Alt", "Meta", "CapsLock", "Tab"].includes(e.key)) return;
      e.preventDefault();
      nextRound();
      return;
    }
    if (e.key !== "Enter") return;
    e.preventDefault();
    submitRound();
  });
});
