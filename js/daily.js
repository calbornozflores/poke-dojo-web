// Daily Challenge: today's Pokemon is a pure function of the calendar date
// (Scoring.dailyPokemonId), so every visitor gets the same mystery Pokemon
// with zero server coordination. Streak and guesses live in localStorage.

let todayKey, answer, guesses;

function distanceColor(d) {
  if (d <= 0.2) return "green";
  if (d <= 0.5) return "yellow";
  return "red";
}

function renderStreak() {
  const s = Storage.dailyStreak();
  document.getElementById("streak-count").textContent = s.current || 0;
}

function renderGuesses() {
  const list = document.getElementById("guess-list");
  list.innerHTML = "";
  const sorted = guesses.slice().sort((a, b) => a.distance - b.distance);
  for (const g of sorted) {
    const row = document.createElement("div");
    row.className = "guess-row";
    const barPct = Math.max(0, (1 - g.distance) * 100);
    const color = distanceColor(g.distance);
    row.innerHTML = `
      <img src="${g.sprite_url}" alt="" />
      <div class="g-name">${g.name}</div>
      <div class="g-bar-track"><div class="g-bar-fill ${color}" style="width:${barPct}%"></div></div>
      <div class="g-dist">${g.distance.toFixed(3)}</div>
    `;
    list.appendChild(row);
  }
}

function showSolved() {
  document.getElementById("solved-banner").classList.remove("hidden");
  document.getElementById("guess-form-wrap").classList.add("hidden");
  const s = Storage.dailyStreak();
  document.getElementById("solved-line").textContent =
    `Today's Pokémon was ${answer.name} (#${answer.id}). Streak: ${s.current || 0}.`;
}

function submitGuess(guessPokemon) {
  if (guesses.some((g) => g.id === guessPokemon.id)) return; // no duplicate guesses today

  const distance = Scoring.dailyDistance(guessPokemon, answer);
  const isCorrect = guessPokemon.id === answer.id;
  const entry = {
    id: guessPokemon.id,
    name: guessPokemon.name,
    sprite_url: guessPokemon.sprite_url,
    distance,
  };
  guesses = Storage.dailyAddGuess(todayKey, entry);
  renderGuesses();

  if (isCorrect) {
    Storage.dailyMarkSolved(todayKey);
    Storage.dailyRecordSolve(todayKey);
    renderStreak();
    showSolved();
  }
}

function renderSuggestions(results) {
  const box = document.getElementById("daily-suggestions");
  if (results.length === 0) {
    box.classList.add("hidden");
    box.innerHTML = "";
    return;
  }
  box.innerHTML = "";
  for (const p of results) {
    const btn = document.createElement("button");
    btn.className = "daily-suggestion-item";
    btn.innerHTML = `<img src="${p.sprite_url}" alt="" /> ${p.name}`;
    btn.addEventListener("click", () => {
      submitGuess(p);
      document.getElementById("daily-search").value = "";
      box.classList.add("hidden");
      box.innerHTML = "";
    });
    box.appendChild(btn);
  }
  box.classList.remove("hidden");
}

document.addEventListener("DOMContentLoaded", async () => {
  await Promise.all([PokemonData.load(), PokemonData.loadDistanceMatrix()]);

  todayKey = Scoring.todayKey();
  answer = PokemonData.byId(Scoring.dailyPokemonId());
  guesses = Storage.dailyGuesses(todayKey);

  renderStreak();
  renderGuesses();

  if (Storage.dailySolved(todayKey)) {
    showSolved();
  }

  const searchInput = document.getElementById("daily-search");
  searchInput.addEventListener("input", () => {
    const results = PokemonData.search(searchInput.value);
    renderSuggestions(results);
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".daily-search-wrap")) {
      document.getElementById("daily-suggestions").classList.add("hidden");
    }
  });
});
