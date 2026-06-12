// Save/load: localStorage autosave plus exportable/importable JSON.
// Loading happens before world init (state only); meshes are rebuilt by each
// module's init from the restored data.
import { G } from './state.js';
import { notify } from './ui.js';

const KEY = 'ashenford-save';

export function serialize() {
  const p = G.player;
  return {
    version: 1,
    seed: G.seed, day: G.day, hour: G.hour,
    victoryShown: G.victoryShown,
    player: {
      pos: { ...p.pos }, yaw: p.yaw, pitch: p.pitch,
      health: p.health, hunger: p.hunger, energy: p.energy, stamina: p.stamina,
      coins: p.coins, skills: JSON.parse(JSON.stringify(p.skills)),
    },
    inv: { ...G.inv },
    can: { ...G.can },
    choppedIds: [...G.choppedIds],
    minedIds: [...G.minedIds],
    plots: G.plots.map((pl) => ({ x: pl.x, z: pl.z, crop: pl.crop, progress: pl.progress, watered: pl.watered })),
    buildings: G.buildings.map((b) => ({ id: b.id, type: b.type, x: b.x, z: b.z, rot: b.rot, progress: b.progress, done: b.done })),
    ruins: G.ruins.map((r) => ({ rebuilt: r.rebuilt })),
    villagers: G.villagers.map((v) => ({ id: v.id, name: v.name, job: v.job, tunic: v.tunic, x: v.x, z: v.z, quest: v.quest })),
    market: { mods: { ...G.market.mods } },
    merchant: { here: G.merchant.here, nextDay: G.merchant.nextDay },
    nextId: G.nextId,
  };
}

export function saveGame(silent) {
  try {
    localStorage.setItem(KEY, JSON.stringify(serialize()));
    if (!silent) notify('💾 Game saved.');
  } catch (e) {
    if (!silent) notify('Could not save (storage unavailable).');
  }
}

export function hasSave() {
  try { return !!localStorage.getItem(KEY); } catch (e) { return false; }
}

// Called before any world/scene init. Returns true if a save was applied.
export function loadIntoState() {
  let raw;
  try { raw = localStorage.getItem(KEY); } catch (e) { return false; }
  if (!raw) return false;
  let s;
  try { s = JSON.parse(raw); } catch (e) { return false; }
  if (!s || s.version !== 1) return false;

  G.seed = s.seed; G.day = s.day; G.hour = s.hour;
  G.victoryShown = !!s.victoryShown;
  Object.assign(G.player, {
    pos: { ...s.player.pos }, yaw: s.player.yaw, pitch: s.player.pitch,
    health: s.player.health, hunger: s.player.hunger, energy: s.player.energy,
    stamina: s.player.stamina, coins: s.player.coins, skills: s.player.skills,
  });
  G.player.vel = { x: 0, y: 0, z: 0 };
  Object.assign(G.inv, s.inv);
  Object.assign(G.can, s.can);
  G.choppedIds = s.choppedIds || [];
  G.minedIds = s.minedIds || [];
  G.pendingPlots = s.plots || [];          // farming initFarming() spawns these
  G.buildings = (s.buildings || []).map((b) => ({ ...b }));
  G.pendingRuins = s.ruins || [];          // matched by index in initBuildings
  G.villagers = (s.villagers || []).map((v) => ({ ...v }));
  G.market.mods = (s.market && s.market.mods) || {};
  G.merchant.here = !!(s.merchant && s.merchant.here);
  G.merchant.nextDay = (s.merchant && s.merchant.nextDay) || 3;
  G.nextId = s.nextId || 1000;
  return true;
}

export function exportSave() {
  const blob = new Blob([JSON.stringify(serialize(), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `ashenford-day${G.day}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  notify('⬇ Save exported.');
}

export function importSave(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const s = JSON.parse(reader.result);
      if (!s || s.version !== 1) throw new Error('bad save');
      localStorage.setItem(KEY, reader.result);
      location.reload();
    } catch (e) {
      notify('That file is not a valid Ashenford save.');
    }
  };
  reader.readAsText(file);
}

export function clearSave() {
  try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
}
