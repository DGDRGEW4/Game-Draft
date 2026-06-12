// Building definitions, low-poly meshes from primitives, ruins, build mode
// with ghost placement, construction progress, and building effects.
import * as THREE from 'three';
import { G, uid, clamp, skillGain, VILLAGE } from './state.js';
import { MAT, terrainHeight, terrainSlopeOk, removeInteractable } from './world.js';
import { notify, setPrompt, updateHUD } from './ui.js';
import { registerInteraction } from './actions.js';

export const BUILDINGS = {
  house:      { name: 'House',      icon: '🏠', cost: { wood: 20, stone: 5 },  w: 6, d: 5,  desc: '+3 villager capacity' },
  granary:    { name: 'Granary',    icon: '🌾', cost: { wood: 25, stone: 5 },  w: 5, d: 5,  desc: 'Stores food — villagers eat from it' },
  well:       { name: 'Well',       icon: '⛲', cost: { stone: 20 },           w: 3, d: 3,  desc: 'Refill your watering can nearby' },
  mill:       { name: 'Mill',       icon: '🌬', cost: { wood: 40, stone: 10 }, w: 7, d: 7,  desc: 'Grind wheat into flour' },
  bakery:     { name: 'Bakery',     icon: '🍞', cost: { wood: 30, stone: 20 }, w: 6, d: 5,  desc: 'Bake flour into bread' },
  blacksmith: { name: 'Blacksmith', icon: '⚒',  cost: { wood: 25, stone: 30 }, w: 6, d: 5,  desc: 'Forged tools gather twice as fast' },
  tavern:     { name: 'Tavern',     icon: '🍺', cost: { wood: 35, stone: 15 }, w: 7, d: 6,  desc: 'Draws settlers to Ashenford' },
  market:     { name: 'Market',     icon: '🏪', cost: { wood: 15 },            w: 4, d: 4,  desc: 'Trade goods; merchants visit' },
  wall:       { name: 'Wall',       icon: '🧱', cost: { stone: 8 },            w: 4, d: 1,  desc: 'A stout stone rampart' },
};

// ---------- mesh builders (primitives only) ----------
function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function cyl(r1, r2, h, seg, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function cone(r, h, seg, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
// gabled roof from two slabs meeting at a ridge
function gable(w, d, h, mat, y) {
  const g = new THREE.Group();
  const slope = Math.hypot(w / 2, h) + 0.3;
  const a = Math.atan2(h, w / 2);
  const s1 = box(slope, 0.25, d + 0.6, mat, -w / 4, y + h / 2, 0);
  s1.rotation.z = a;
  const s2 = box(slope, 0.25, d + 0.6, mat, w / 4, y + h / 2, 0);
  s2.rotation.z = -a;
  g.add(s1, s2);
  return g;
}

const builders = {
  house(g) {
    g.add(box(6, 3, 5, MAT.wall, 0, 1.5, 0));
    g.add(gable(6.4, 5, 1.8, MAT.roof, 3));
    g.add(box(1.1, 2, 0.3, MAT.plankDark, 0, 1, 2.5));       // door
    g.add(box(0.9, 0.9, 0.2, MAT.plankDark, -1.8, 1.8, 2.45));
    g.add(box(0.9, 0.9, 0.2, MAT.plankDark, 1.8, 1.8, 2.45));
  },
  granary(g) {
    for (const [sx, sz] of [[-1.8, -1.8], [1.8, -1.8], [-1.8, 1.8], [1.8, 1.8]])
      g.add(box(0.5, 1.2, 0.5, MAT.plankDark, sx, 0.6, sz));
    g.add(box(4.6, 2.6, 4.6, MAT.plank, 0, 2.5, 0));
    const r = cone(3.6, 1.8, 4, MAT.thatch, 0, 4.7, 0);
    r.rotation.y = Math.PI / 4;
    g.add(r);
    g.add(box(1, 1.4, 0.2, MAT.plankDark, 0, 2.2, 2.31));
  },
  well(g) {
    g.add(cyl(1.2, 1.3, 1, 8, MAT.stoneWall, 0, 0.5, 0));
    g.add(box(0.18, 2.2, 0.18, MAT.plankDark, -1, 1.1, 0));
    g.add(box(0.18, 2.2, 0.18, MAT.plankDark, 1, 1.1, 0));
    const r = cone(1.5, 0.9, 4, MAT.roof, 0, 2.5, 0);
    r.rotation.y = Math.PI / 4;
    g.add(r);
    g.add(cyl(0.25, 0.25, 0.4, 6, MAT.plank, 0, 1.6, 0));
  },
  mill(g) {
    g.add(cyl(2.4, 3, 7, 8, MAT.stoneWall, 0, 3.5, 0));
    g.add(cone(2.8, 2.2, 8, MAT.roof, 0, 8.1, 0));
    g.add(box(1.1, 2, 0.3, MAT.plankDark, 0, 1, 2.75));
    // sails on a hub — spun by the main loop
    const sails = new THREE.Group();
    sails.position.set(0, 7, 2.9);
    for (let i = 0; i < 4; i++) {
      const blade = box(0.6, 4.6, 0.1, MAT.plank, 0, 2.3, 0);
      const arm = new THREE.Group();
      arm.add(blade);
      arm.rotation.z = (i * Math.PI) / 2;
      sails.add(arm);
    }
    g.add(sails);
    g.userData.spinner = sails;
  },
  bakery(g) {
    g.add(box(6, 2.8, 5, MAT.wall, 0, 1.4, 0));
    g.add(gable(6.4, 5, 1.6, MAT.thatch, 2.8));
    g.add(cyl(0.5, 0.6, 4.6, 6, MAT.stoneWall, 2.2, 2.3, -1.4));
    g.add(box(1.1, 2, 0.3, MAT.plankDark, -0.5, 1, 2.5));
    g.add(box(2, 1, 1, MAT.stoneWall, -1.8, 0.5, 2.8));      // oven mouth
  },
  blacksmith(g) {
    g.add(box(6, 2.6, 5, MAT.charred, 0, 1.3, 0));
    g.add(gable(6.4, 5, 1.4, MAT.plankDark, 2.6));
    g.add(cyl(0.5, 0.6, 4.4, 6, MAT.stoneWall, -2.2, 2.2, -1.5));
    g.add(box(0.8, 0.5, 0.5, MAT.rock, 1.5, 0.85, 2.9));     // anvil
    g.add(box(0.4, 0.6, 0.4, MAT.plankDark, 1.5, 0.3, 2.9));
    g.add(box(1.1, 2, 0.3, MAT.plankDark, -0.5, 1, 2.5));
  },
  tavern(g) {
    g.add(box(7, 3.2, 6, MAT.wall, 0, 1.6, 0));
    g.add(box(7.2, 0.4, 6.2, MAT.plankDark, 0, 3.2, 0));
    g.add(gable(7.4, 6, 2, MAT.roof, 3.4));
    g.add(box(1.2, 2.2, 0.3, MAT.plankDark, 0, 1.1, 3));
    g.add(box(0.15, 2.6, 0.15, MAT.plankDark, 2.6, 1.3, 3.4));
    g.add(box(1.2, 0.8, 0.1, MAT.plank, 2.6, 2.6, 3.4));     // sign
    g.add(box(0.9, 0.9, 0.2, MAT.plankDark, -2.2, 1.9, 2.95));
  },
  market(g) {
    for (const [sx, sz] of [[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7]])
      g.add(box(0.25, 2.6, 0.25, MAT.plankDark, sx, 1.3, sz));
    const canopy = cone(3.1, 1.2, 4, MAT.roof, 0, 3.1, 0);
    canopy.rotation.y = Math.PI / 4;
    g.add(canopy);
    g.add(box(3.6, 0.9, 1, MAT.plank, 0, 0.85, 1.4));        // counter
    g.add(box(3.2, 0.15, 2.6, MAT.plank, 0, 0.4, -0.6));     // goods table
  },
  wall(g) {
    g.add(box(4, 2.4, 0.9, MAT.stoneWall, 0, 1.2, 0));
    for (let i = -1; i <= 1; i++) g.add(box(0.7, 0.5, 0.9, MAT.stoneWall, i * 1.4, 2.65, 0));
  },
};

export function buildingMesh(type) {
  const g = new THREE.Group();
  builders[type](g);
  return g;
}

function siteMesh(def) {
  const g = new THREE.Group();
  const { w, d } = def;
  for (const [sx, sz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]])
    g.add(box(0.25, 2.2, 0.25, MAT.plankDark, sx, 1.1, sz));
  g.add(box(w, 0.2, 0.2, MAT.plank, 0, 2.2, -d / 2));
  g.add(box(w, 0.2, 0.2, MAT.plank, 0, 2.2, d / 2));
  g.add(box(0.2, 0.2, d, MAT.plank, -w / 2, 2.2, 0));
  g.add(box(0.2, 0.2, d, MAT.plank, w / 2, 2.2, 0));
  g.add(box(1.6, 0.8, 1.1, MAT.plank, -w / 5, 0.4, 0));      // material pile
  g.add(box(1.2, 0.5, 0.9, MAT.rock, w / 5, 0.25, 0.3));
  return g;
}

// ---------- placement / construction ----------
function buildingCollider(b) {
  const def = BUILDINGS[b.type];
  return { x: b.x, z: b.z, r: Math.max(def.w, def.d) / 2 + 0.3, _b: b };
}

export function spawnBuilding(b) {
  // b: { id, type, x, z, rot, progress, done }
  const def = BUILDINGS[b.type];
  const y = terrainHeight(b.x, b.z);
  const mesh = b.done ? buildingMesh(b.type) : siteMesh(def);
  mesh.position.set(b.x, y - 0.05, b.z);
  mesh.rotation.y = b.rot;
  G.scene.add(mesh);
  b.mesh = mesh;
  if (b.done && mesh.userData.spinner) G.spinners.push(mesh.userData.spinner);

  // raycast proxy: invisible box over the footprint
  const proxy = new THREE.Mesh(new THREE.BoxGeometry(def.w, 4.5, def.d),
    new THREE.MeshBasicMaterial({ visible: false }));
  proxy.position.set(b.x, y + 2, b.z);
  proxy.rotation.y = b.rot;
  proxy.userData.ref = { kind: b.done ? 'building' : 'site', b };
  G.scene.add(proxy);
  b.proxy = proxy;
  G.interactables.push(proxy);
  if (b.type !== 'market' && b.type !== 'well') G.colliders.push(buildingCollider(b));
  return b;
}

function finishBuilding(b) {
  G.scene.remove(b.mesh);
  const y = terrainHeight(b.x, b.z);
  b.done = true;
  b.mesh = buildingMesh(b.type);
  b.mesh.position.set(b.x, y - 0.05, b.z);
  b.mesh.rotation.y = b.rot;
  G.scene.add(b.mesh);
  if (b.mesh.userData.spinner) G.spinners.push(b.mesh.userData.spinner);
  b.proxy.userData.ref = { kind: 'building', b };
  applyEffects();
  notify(`${BUILDINGS[b.type].icon} ${BUILDINGS[b.type].name} completed!`);
  if (skillGain('building', 10)) notify(`🔨 Building reached level ${G.player.skills.building.lvl}!`);
}

export function applyEffects() {
  let cap = 0;
  for (const b of G.buildings) {
    if (!b.done) continue;
    if (b.type === 'house') cap += 3;
    if (b.type === 'tavern') cap += 1;
  }
  for (const r of G.ruins) if (r.rebuilt && !r.cottage) cap += 2;
  G.popCap = cap;
  G.toolTier = G.buildings.some((b) => b.done && b.type === 'blacksmith') ? 2 : 1;
  updateHUD();
}

export function hasBuilding(type) {
  return G.buildings.some((b) => b.done && b.type === type);
}

function canAfford(def) {
  const lvl = G.player.skills.building.lvl;
  const disc = 1 - Math.min(0.3, (lvl - 1) * 0.05);
  for (const k in def.cost) if (G.inv[k] < Math.ceil(def.cost[k] * disc)) return false;
  return true;
}
export function costString(def) {
  const lvl = G.player.skills.building.lvl;
  const disc = 1 - Math.min(0.3, (lvl - 1) * 0.05);
  return Object.entries(def.cost).map(([k, v]) => `${Math.ceil(v * disc)} ${k}`).join(', ');
}
function payCost(def) {
  const lvl = G.player.skills.building.lvl;
  const disc = 1 - Math.min(0.3, (lvl - 1) * 0.05);
  for (const k in def.cost) G.inv[k] -= Math.ceil(def.cost[k] * disc);
}

// ---------- build mode ----------
let ghost = null, ghostType = null, ghostRot = 0, ghostOk = false;
const _center = new THREE.Vector2(0, 0);

export function toggleBuildMode(force) {
  const on = force !== undefined ? force : !G.buildMode;
  G.buildMode = on;
  document.getElementById('build-menu').classList.toggle('hidden', !on);
  if (on) selectGhost(ghostType || Object.keys(BUILDINGS)[0]);
  else clearGhost();
}

// cycle selection with arrow keys (the cursor is pointer-locked)
export function cycleGhost(dir) {
  const types = Object.keys(BUILDINGS);
  const i = Math.max(0, types.indexOf(ghostType));
  selectGhost(types[(i + dir + types.length) % types.length]);
}

function clearGhost() {
  if (ghost) { G.scene.remove(ghost); ghost = null; }
  setPrompt(null);
}

function refreshBuildMenu() {
  const list = document.getElementById('build-list');
  list.innerHTML = '';
  for (const [type, def] of Object.entries(BUILDINGS)) {
    const el = document.createElement('div');
    el.className = 'build-item' + (type === ghostType ? ' selected' : '') + (canAfford(def) ? '' : ' unaffordable');
    el.innerHTML = `<b>${def.icon} ${def.name}</b> <span class="cost">— ${costString(def)}</span><div class="desc">${def.desc}</div>`;
    el.addEventListener('click', () => selectGhost(type));
    list.appendChild(el);
  }
}

function selectGhost(type) {
  clearGhost();
  ghostType = type;
  ghost = buildingMesh(type);
  ghost.traverse((m) => {
    if (m.isMesh) { m.material = MAT.ghostOk; m.castShadow = false; m.receiveShadow = false; }
  });
  G.scene.add(ghost);
  refreshBuildMenu();
}

export function rotateGhost() { ghostRot = (ghostRot + Math.PI / 2) % (Math.PI * 2); }

export function updateBuildMode() {
  if (!G.buildMode || !ghost) return;
  G.raycaster.setFromCamera(_center, G.camera);
  G.raycaster.far = 22;
  const hits = G.raycaster.intersectObject(G.terrainMesh, false);
  if (!hits.length) { ghost.visible = false; ghostOk = false; setPrompt('Aim at the ground to place'); return; }
  const p = hits[0].point;
  const def = BUILDINGS[ghostType];
  ghost.visible = true;
  ghost.position.set(p.x, terrainHeight(p.x, p.z) - 0.05, p.z);
  ghost.rotation.y = ghostRot;

  ghostOk = placementValid(def, p.x, p.z);
  const mat = ghostOk ? MAT.ghostOk : MAT.ghostBad;
  ghost.traverse((m) => { if (m.isMesh) m.material = mat; });
  setPrompt(ghostOk
    ? `${def.icon} Click to place ${def.name} (${costString(def)}) · R rotate · B cancel`
    : `✖ Cannot build here${canAfford(def) ? '' : ' — not enough materials'}`);
}

function placementValid(def, x, z) {
  if (!canAfford(def)) return false;
  const half = Math.max(def.w, def.d) / 2;
  if (!terrainSlopeOk(x, z, half, 1.4)) return false;
  const r = half + 0.5;
  for (const c of G.colliders) if (Math.hypot(x - c.x, z - c.z) < c.r + r) return false;
  for (const b of G.buildings) if (Math.hypot(x - b.x, z - b.z) < Math.max(BUILDINGS[b.type].w, BUILDINGS[b.type].d) / 2 + r) return false;
  for (const pl of G.plots) if (Math.hypot(x - pl.x, z - pl.z) < r + 1.7) return false;
  for (const ru of G.ruins) if (!ru.gone && Math.hypot(x - ru.x, z - ru.z) < r + 4) return false;
  const pp = G.player.pos;
  if (Math.hypot(x - pp.x, z - pp.z) < r - 0.5) return false;   // not on top of yourself
  return true;
}

export function tryPlaceBuilding() {
  if (!ghost || !ghost.visible || !ghostOk) return;
  const def = BUILDINGS[ghostType];
  payCost(def);
  const b = { id: uid(), type: ghostType, x: ghost.position.x, z: ghost.position.z, rot: ghostRot, progress: 0, done: false };
  G.buildings.push(b);
  spawnBuilding(b);
  notify(`${def.icon} Construction site placed — strike it to build.`);
  if (skillGain('building', 3)) notify(`🔨 Building reached level ${G.player.skills.building.lvl}!`);
  updateHUD();
  refreshBuildMenu();
}

function constructHit(b) {
  const p = G.player;
  if (p.stamina < 8) { notify('Too exhausted to build — rest a moment.'); return; }
  p.stamina -= 8;
  p.energy = clamp(p.energy - 0.6, 0, 100);
  const lvl = p.skills.building.lvl;
  b.progress = clamp(b.progress + 0.2 * (1 + (lvl - 1) * 0.1), 0, 1);
  if (skillGain('building', 2)) notify(`🔨 Building reached level ${G.player.skills.building.lvl}!`);
  if (b.progress >= 1) finishBuilding(b);
  updateHUD();
}

// ---------- ruins ----------
const RUIN_SPOTS = [
  { x: 52, z: -10, rot: 0.4, cottage: true },
  { x: 72, z: -6, rot: -0.7 },
  { x: 48, z: 16, rot: 1.8 },
  { x: 84, z: 10, rot: 2.6 },
  { x: 62, z: 28, rot: 0.1 },
];

function ruinMesh() {
  const g = new THREE.Group();
  g.add(box(6, 1.4, 0.5, MAT.wallRuin, 0, 0.7, -2.4));
  g.add(box(0.5, 2.2, 4.5, MAT.wallRuin, -2.9, 1.1, 0));
  g.add(box(0.5, 1, 2.5, MAT.wallRuin, 2.9, 0.5, -1));
  g.add(box(1.6, 0.6, 1.1, MAT.charred, 0.8, 0.3, 0.6));     // burnt beams
  const beam = box(0.35, 0.35, 4.2, MAT.charred, -1.2, 1, 0.4);
  beam.rotation.x = 0.5;
  g.add(beam);
  g.add(box(1.1, 0.7, 0.9, MAT.rock, 1.8, 0.35, 1.6));       // rubble
  g.add(box(0.8, 0.5, 0.7, MAT.rock, -0.6, 0.25, 2));
  return g;
}

export function spawnRuin(r) {
  const y = terrainHeight(r.x, r.z);
  const mesh = r.rebuilt ? buildingMesh('house') : ruinMesh();
  mesh.position.set(r.x, y - 0.05, r.z);
  mesh.rotation.y = r.rot;
  G.scene.add(mesh);
  r.mesh = mesh;
  const proxy = new THREE.Mesh(new THREE.BoxGeometry(6.5, 3.5, 5.5), new THREE.MeshBasicMaterial({ visible: false }));
  proxy.position.set(r.x, y + 1.5, r.z);
  proxy.rotation.y = r.rot;
  proxy.userData.ref = { kind: 'ruin', r };
  G.scene.add(proxy);
  r.proxy = proxy;
  G.interactables.push(proxy);
  G.colliders.push({ x: r.x, z: r.z, r: 3.4 });

  if (r.rebuilt && r.cottage) addBed(r);
}

function addBed(r) {
  // the player's bed sits beside the cottage under a lean-to
  const y = terrainHeight(r.x, r.z);
  const g = new THREE.Group();
  g.add(box(2.2, 0.35, 1.2, MAT.plank, 0, 0.35, 0));
  g.add(box(0.5, 0.25, 1.1, MAT.wall, 0.7, 0.6, 0));         // pillow
  g.add(box(1.4, 0.18, 1.15, MAT.roof, -0.35, 0.62, 0));     // blanket
  g.position.set(r.x + 4.6, y, r.z + 1);
  g.rotation.y = r.rot;
  G.scene.add(g);
  const proxy = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.6, 1.5), new THREE.MeshBasicMaterial({ visible: false }));
  proxy.position.set(r.x + 4.6, y + 0.8, r.z + 1);
  proxy.userData.ref = { kind: 'bed' };
  G.scene.add(proxy);
  G.interactables.push(proxy);
}

const RUIN_COST = { wood: 12, stone: 4 };

function rebuildRuin(r) {
  for (const k in RUIN_COST) {
    if (G.inv[k] < RUIN_COST[k]) { notify(`Need ${RUIN_COST.wood} wood and ${RUIN_COST.stone} stone to rebuild.`); return; }
  }
  for (const k in RUIN_COST) G.inv[k] -= RUIN_COST[k];
  r.rebuilt = true;
  G.scene.remove(r.mesh);
  const y = terrainHeight(r.x, r.z);
  r.mesh = buildingMesh('house');
  r.mesh.position.set(r.x, y - 0.05, r.z);
  r.mesh.rotation.y = r.rot;
  G.scene.add(r.mesh);
  if (r.cottage) {
    addBed(r);
    notify('🏠 Your cottage stands again! A bed waits beside it.');
  } else {
    notify('🏠 A ruined house is whole again — room for more villagers.');
  }
  if (skillGain('building', 8)) notify(`🔨 Building reached level ${G.player.skills.building.lvl}!`);
  applyEffects();
}

// ---------- init & interactions ----------
export function initBuildings() {
  G.spinners = [];
  G.finishBuilding = finishBuilding;   // builder villagers complete sites overnight
  if (!G.ruins.length) {
    RUIN_SPOTS.forEach((s, i) => {
      const saved = (G.pendingRuins || [])[i];
      G.ruins.push({ id: uid(), ...s, rebuilt: !!(saved && saved.rebuilt) });
    });
    G.pendingRuins = null;
  }
  for (const r of G.ruins) spawnRuin(r);
  for (const b of G.buildings) spawnBuilding(b);
  applyEffects();

  registerInteraction('ruin', {
    prompt(h) {
      if (h.r.rebuilt) return h.r.cottage ? '🏠 Your cottage' : '🏠 A rebuilt house';
      return `🏚 War-torn ${h.r.cottage ? 'cottage — your old home' : 'house'}\n[E] Rebuild (${RUIN_COST.wood} wood, ${RUIN_COST.stone} stone)`;
    },
    interact(h) { if (!h.r.rebuilt) rebuildRuin(h.r); },
  });

  registerInteraction('site', {
    prompt(h) {
      const def = BUILDINGS[h.b.type];
      return `🔨 ${def.name} under construction — ${Math.round(h.b.progress * 100)}%\n[E] Build`;
    },
    interact(h) { constructHit(h.b); },
  });

  registerInteraction('bed', {
    prompt() { return canSleep() ? '🛏 [E] Sleep until morning' : '🛏 Your bed (sleep after dusk or when weary)'; },
    interact() { if (canSleep()) G.requestSleep = true; },
  });

  registerInteraction('building', {
    prompt(h) {
      const def = BUILDINGS[h.b.type];
      if (h.b.type === 'mill') return G.inv.wheat >= 2 ? `🌬 Mill\n[E] Grind wheat → flour (have ${G.inv.wheat} wheat)` : '🌬 Mill (needs 2+ wheat)';
      if (h.b.type === 'bakery') return G.inv.flour >= 1 ? `🍞 Bakery\n[E] Bake bread (have ${G.inv.flour} flour)` : '🍞 Bakery (needs flour)';
      if (h.b.type === 'market') return '🏪 Market\n[E] Trade';
      return `${def.icon} ${def.name}`;
    },
    interact(h) {
      if (h.b.type === 'mill' && G.inv.wheat >= 2) {
        const n = Math.floor(G.inv.wheat / 2);
        G.inv.wheat -= n * 2; G.inv.flour += n;
        notify(`🫓 Ground ${n * 2} wheat into ${n} flour.`);
        updateHUD();
      } else if (h.b.type === 'bakery' && G.inv.flour >= 1) {
        const n = Math.min(3, G.inv.flour);
        G.inv.flour -= n; G.inv.bread += n;
        notify(`🍞 Baked ${n} bread.`);
        updateHUD();
      } else if (h.b.type === 'market') {
        if (G.openTrade) G.openTrade('market');
      }
    },
  });
}

function canSleep() {
  return G.hour >= 19 || G.hour < 5 || G.player.energy < 40;
}

export function updateSpinners(dt) {
  for (const s of G.spinners) s.rotation.z += dt * 0.6;
}
