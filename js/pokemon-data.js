// Loads data/pokemon.json once and exposes lookup/sample/search helpers,
// plus the constants ported from poke-dojo's game.py.

const GEN_RANGES = [
  [1, 151], [152, 251], [252, 386], [387, 493],
  [494, 649], [650, 721], [722, 809], [810, 905], [906, 1025],
];

const ALL_TYPES = [
  "normal", "fire", "water", "electric", "grass", "ice",
  "fighting", "poison", "ground", "flying", "psychic", "bug",
  "rock", "ghost", "dragon", "dark", "steel", "fairy",
];

// Ported from poke-dojo app/services/sprite_proxy.py TYPE_IDS.
const TYPE_ICON_IDS = {
  normal: 1, fighting: 2, flying: 3, poison: 4, ground: 5,
  rock: 6, bug: 7, ghost: 8, steel: 9, fire: 10, water: 11,
  grass: 12, electric: 13, psychic: 14, ice: 15, dragon: 16,
  dark: 17, fairy: 18,
};

function typeIconUrl(typeName) {
  const id = TYPE_ICON_IDS[typeName];
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/types/generation-ix/scarlet-violet/${id}.png`;
}

function generationOf(id) {
  for (let g = 0; g < GEN_RANGES.length; g++) {
    const [lo, hi] = GEN_RANGES[g];
    if (id >= lo && id <= hi) return g + 1;
  }
  return 1;
}

function generationRangeOf(id) {
  for (const [lo, hi] of GEN_RANGES) {
    if (id >= lo && id <= hi) return [lo, hi];
  }
  return [1, 1025];
}

const PokemonData = (() => {
  let _all = [];
  let _byId = new Map();
  let _byFirstLetter = new Map();
  let _byGeneration = new Map();
  let _loaded = null;

  function _index() {
    _byId = new Map();
    _byFirstLetter = new Map();
    _byGeneration = new Map();
    for (const p of _all) {
      _byId.set(p.id, p);
      const letter = p.name[0].toUpperCase();
      if (!_byFirstLetter.has(letter)) _byFirstLetter.set(letter, []);
      _byFirstLetter.get(letter).push(p);
      if (!_byGeneration.has(p.generation)) _byGeneration.set(p.generation, []);
      _byGeneration.get(p.generation).push(p);
    }
  }

  async function load() {
    if (_loaded) return _loaded;
    _loaded = fetch("data/pokemon.json")
      .then((r) => r.json())
      .then((data) => {
        _all = data;
        _index();
        return _all;
      });
    return _loaded;
  }

  // Daily Challenge closeness: a precomputed 1025x1025 byte matrix, built
  // offline (tools/) from each Pokemon's Pokedex description + evolutionary
  // line, embedded locally and percentile-normalized. The browser never
  // computes a distance itself, only looks one up.
  let _distanceMatrix = null;
  let _distanceLoaded = null;
  const DISTANCE_MATRIX_N = 1025;

  async function loadDistanceMatrix() {
    if (_distanceLoaded) return _distanceLoaded;
    _distanceLoaded = fetch("data/description_distance.u8")
      .then((r) => r.arrayBuffer())
      .then((buf) => {
        _distanceMatrix = new Uint8Array(buf);
        return _distanceMatrix;
      });
    return _distanceLoaded;
  }

  function descriptionDistance(idA, idB) {
    return _distanceMatrix[(idA - 1) * DISTANCE_MATRIX_N + (idB - 1)] / 255;
  }

  function all() {
    return _all;
  }

  function byId(id) {
    return _byId.get(id);
  }

  function randomOne() {
    return _all[Math.floor(Math.random() * _all.length)];
  }

  // Uniform-random pick excluding a set of ids (used-Pokemon within a match).
  // Falls back to the full pool if everything has been used, mirroring
  // poke-dojo's pokemon_cache.pick_unused.
  function randomUnused(excludeIds) {
    const pool = _all.filter((p) => !excludeIds.has(p.id));
    const source = pool.length > 0 ? pool : _all;
    return source[Math.floor(Math.random() * source.length)];
  }

  function sample(arr, n) {
    const copy = arr.slice();
    const out = [];
    for (let i = 0; i < n && copy.length > 0; i++) {
      const idx = Math.floor(Math.random() * copy.length);
      out.push(copy.splice(idx, 1)[0]);
    }
    return out;
  }

  // Mirrors poke-dojo pokemon_cache.pick_wrong_options: same first letter ->
  // same generation -> any, each tier a full replace, not a union.
  function pickWrongOptions(correct, n = 2) {
    const letterPool = (_byFirstLetter.get(correct.name[0].toUpperCase()) || [])
      .filter((p) => p.id !== correct.id);
    if (letterPool.length >= n) return sample(letterPool, n);

    const genPool = (_byGeneration.get(correct.generation) || [])
      .filter((p) => p.id !== correct.id);
    if (genPool.length >= n) return sample(genPool, n);

    const anyPool = _all.filter((p) => p.id !== correct.id);
    return sample(anyPool, Math.min(n, anyPool.length));
  }

  // Autocomplete search for Daily Challenge: prefix match first, topped up
  // with substring match if fewer than 4 prefix hits, capped at 8 total.
  function search(query) {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const prefixHits = _all.filter((p) => p.name.toLowerCase().startsWith(q));
    let results = prefixHits.slice(0, 8);
    if (results.length < 4) {
      const have = new Set(results.map((p) => p.id));
      const substringHits = _all.filter(
        (p) => !have.has(p.id) && p.name.toLowerCase().includes(q)
      );
      results = results.concat(substringHits.slice(0, 8 - results.length));
    }
    return results;
  }

  return {
    load,
    all,
    byId,
    randomOne,
    randomUnused,
    sample,
    pickWrongOptions,
    search,
    loadDistanceMatrix,
    descriptionDistance,
  };
})();
