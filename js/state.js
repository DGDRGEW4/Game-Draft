// Shared game state and constants. No three.js imports here so every
// module can depend on it without cycles.

export const DAY_LENGTH = 480;          // real seconds per in-game day
export const DAYS_PER_SEASON = 10;
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
export const WORLD_SIZE = 600;          // world is a square, centered on origin
export const VILLAGE = { x: 60, z: 0, r: 55 };  // flattened village ground
export const WATER_Y = 0;
export const VICTORY_POP = 20;

export const ITEMS = {
  wood:        { name: 'Wood',          icon: '🪵', base: 2 },
  stone:       { name: 'Stone',         icon: '🪨', base: 3 },
  wheat:       { name: 'Wheat',         icon: '🌾', base: 4, food: 0 },
  cabbage:     { name: 'Cabbage',       icon: '🥬', base: 5, food: 25 },
  herb:        { name: 'Herbs',         icon: '🌿', base: 7, food: 10, heal: 25 },
  flour:       { name: 'Flour',         icon: '🫓', base: 6 },
  bread:       { name: 'Bread',         icon: '🍞', base: 10, food: 45 },
  seedWheat:   { name: 'Wheat Seeds',   icon: '🌾', base: 2 },
  seedCabbage: { name: 'Cabbage Seeds', icon: '🥬', base: 3 },
  seedHerb:    { name: 'Herb Seeds',    icon: '🌿', base: 4 },
};

export const CROPS = {
  wheat:   { seed: 'seedWheat',   item: 'wheat',   days: 4, yield: [3, 5], seedBack: [1, 2], color: 0xd8b84a },
  cabbage: { seed: 'seedCabbage', item: 'cabbage', days: 5, yield: [2, 3], seedBack: [1, 2], color: 0x6aa84f },
  herb:    { seed: 'seedHerb',    item: 'herb',    days: 3, yield: [2, 4], seedBack: [1, 2], color: 0x4a9a6a },
};

export const SKILL_NAMES = { farming: '🌾 Farming', building: '🔨 Building', trading: '🪙 Trading' };

// Central mutable game state. Populated by main.js / newGame().
export const G = {
  // three.js handles (set by world.js / main.js)
  scene: null, camera: null, renderer: null,
  raycaster: null,

  // flags
  started: false, paused: true, testMode: false, pointerLocked: false,
  victoryShown: false,

  // time
  seed: 1, day: 1, hour: 6.5,   // 24h clock

  // player
  player: {
    pos: { x: 76, y: 8, z: 14 }, vel: { x: 0, y: 0, z: 0 },
    yaw: 2.2, pitch: 0, onGround: true,
    health: 100, hunger: 85, energy: 90, stamina: 100,
    coins: 25,
    skills: {
      farming: { xp: 0, lvl: 1 },
      building: { xp: 0, lvl: 1 },
      trading: { xp: 0, lvl: 1 },
    },
  },

  inv: {
    wood: 10, stone: 0, wheat: 0, cabbage: 1, herb: 0, flour: 0, bread: 2,
    seedWheat: 6, seedCabbage: 4, seedHerb: 2,
  },
  can: { water: 0, max: 6 },   // watering can

  slot: 0,   // hotbar selection

  // world entities (rebuilt from save by their modules)
  trees: [],       // { id, x, z, mesh, hp, alive }
  rocks: [],       // { id, x, z, mesh, hp, alive }
  choppedIds: [],  // persisted removals
  minedIds: [],
  plots: [],       // { id, x, z, mesh, crop, stage, progress, watered, cropMesh }
  buildings: [],   // { id, type, x, z, rot, progress, done, mesh }
  ruins: [],       // { id, x, z, rot, rebuilt, mesh }
  villagers: [],   // { id, name, job, home, mesh, ... }
  quests: [],      // { id, giver, item, qty, reward, done }

  market: { mods: {} },   // price modifiers per item
  merchant: { here: false, nextDay: 3, mesh: null },

  // derived/economy
  popCap: 0,
  nextId: 1,

  // per-frame collections
  interactables: [],   // meshes with userData.{kind,id} the crosshair ray tests
  colliders: [],       // { x, z, r } circles the player can't walk through
  walkables: [],       // { minX, maxX, minZ, maxZ, y } platforms (bridge, floors)
};

export function uid() { return G.nextId++; }

// Deterministic PRNG (mulberry32) for world generation.
export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seasonOf(day) { return SEASONS[Math.floor((day - 1) / DAYS_PER_SEASON) % 4]; }

export function skillGain(skill, xp) {
  const s = G.player.skills[skill];
  s.xp += xp;
  const need = s.lvl * 25;
  if (s.xp >= need) {
    s.xp -= need; s.lvl++;
    return true;   // caller announces the level-up
  }
  return false;
}

export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
