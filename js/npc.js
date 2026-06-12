// Villagers: low-poly people with daily routines, jobs, dialogue, and
// fetch quests. Also the traveling merchant's body and the arrival flow.
import * as THREE from 'three';
import { G, uid, clamp, ITEMS, VILLAGE, VICTORY_POP, skillGain } from './state.js';
import { terrainHeight } from './world.js';
import { notify, updateHUD, itemLabel } from './ui.js';
import { registerInteraction } from './actions.js';
import { hasBuilding } from './buildings.js';
import { isMature, harvestPlot, waterPlotFree } from './farming.js';

const NAMES = ['Aldric', 'Bertha', 'Cedric', 'Dorothea', 'Edmund', 'Frieda', 'Godwin', 'Hilda',
  'Ivo', 'Johanna', 'Konrad', 'Liesl', 'Matthias', 'Notburga', 'Otto', 'Petra',
  'Radslav', 'Sigrid', 'Theodor', 'Ulrika', 'Wenzel', 'Yda', 'Zdenek'];

const TUNICS = [0x8a4a3a, 0x4a6a8a, 0x6a7a3a, 0x7a5a8a, 0x9a7a3a, 0x5a8a7a];

export const JOBS = {
  farmer:     { name: 'Farmer',     icon: '🌾', needs: null,        desc: 'waters and harvests your fields' },
  lumberjack: { name: 'Lumberjack', icon: '🪓', needs: null,        desc: '+2 wood each day' },
  mason:      { name: 'Mason',      icon: '⛏',  needs: null,        desc: '+2 stone each day' },
  miller:     { name: 'Miller',     icon: '🌬', needs: 'mill',      desc: 'grinds wheat at the mill' },
  baker:      { name: 'Baker',      icon: '🍞', needs: 'bakery',    desc: 'bakes bread from flour' },
  trader:     { name: 'Trader',     icon: '🪙', needs: 'market',    desc: '+4 coins each day' },
  builder:    { name: 'Builder',    icon: '🔨', needs: null,        desc: 'advances construction sites' },
};

// ---------- mesh ----------
export function makeVillagerMesh(tunic = null, merchant = false) {
  const g = new THREE.Group();
  const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
  const tunicMat = lam(merchant ? 0x3a5a3a : tunic ?? TUNICS[Math.floor(Math.random() * TUNICS.length)]);
  const skin = lam(0xd8a878), dark = lam(0x3a3028);
  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.6, 0.26), dark);
  legs.position.y = 0.3;
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.7, 0.34), tunicMat);
  body.position.y = 0.95;
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.6, 0.18), tunicMat);
  armL.position.set(-0.37, 0.95, 0);
  const armR = armL.clone(); armR.position.x = 0.37;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), skin);
  head.position.y = 1.5;
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.24, merchant ? 0.36 : 0.22, 7),
    lam(merchant ? 0x8a2a2a : 0xb89a52));
  hat.position.y = merchant ? 1.78 : 1.7;
  g.add(legs, body, armL, armR, head, hat);
  g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  return g;
}

// ---------- spawning / arrival ----------
const SPAWN_POINT = { x: -135, z: 6 };   // far end of the bridge
const PLAZA = { x: 60, z: 2 };

export function spawnVillager(data) {
  const v = {
    id: data.id ?? uid(),
    name: data.name ?? NAMES[Math.floor(Math.random() * NAMES.length)],
    job: data.job ?? null,
    tunic: data.tunic ?? TUNICS[Math.floor(Math.random() * TUNICS.length)],
    x: data.x ?? SPAWN_POINT.x,
    z: data.z ?? SPAWN_POINT.z,
    arriving: data.arriving ?? false,
    quest: data.quest ?? null,
    target: null, idle: 0,
  };
  v.mesh = makeVillagerMesh(v.tunic);
  v.mesh.position.set(v.x, terrainHeight(v.x, v.z), v.z);
  G.scene.add(v.mesh);
  // raycast proxy
  const proxy = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2, 0.9), new THREE.MeshBasicMaterial({ visible: false }));
  proxy.userData.ref = { kind: 'villager', v };
  G.scene.add(proxy);
  v.proxy = proxy;
  G.interactables.push(proxy);
  G.villagers.push(v);
  return v;
}

export function villagerArrives() {
  const v = spawnVillager({ arriving: true });
  notify(`👋 ${v.name} has come to settle in Ashenford! (${G.villagers.length}/${VICTORY_POP})`);
  if (G.villagers.length >= VICTORY_POP && !G.victoryShown) {
    G.victoryShown = true;
    G.uiOpen = true;
    if (document.pointerLockElement) document.exitPointerLock();
    document.getElementById('victory').classList.remove('hidden');
  }
  return v;
}

function removeVillager(v) {
  G.scene.remove(v.mesh);
  G.scene.remove(v.proxy);
  const i = G.interactables.indexOf(v.proxy);
  if (i >= 0) G.interactables.splice(i, 1);
  G.villagers.splice(G.villagers.indexOf(v), 1);
}

// ---------- routines ----------
function jobSpot(v) {
  switch (v.job) {
    case 'farmer': {
      const plot = G.plots[Math.floor(Math.random() * Math.max(1, G.plots.length))];
      return plot ? { x: plot.x + 1.5, z: plot.z } : PLAZA;
    }
    case 'lumberjack': return { x: 110, z: 60 };           // forest edge
    case 'mason': return { x: -30, z: 140 };               // quarry
    case 'miller': return buildingSpot('mill');
    case 'baker': return buildingSpot('bakery');
    case 'trader': return buildingSpot('market');
    case 'builder': {
      const site = G.buildings.find((b) => !b.done);
      return site ? { x: site.x + 4, z: site.z } : PLAZA;
    }
    default: return null;
  }
}

function buildingSpot(type) {
  const b = G.buildings.find((b) => b.done && b.type === type);
  return b ? { x: b.x + 4, z: b.z + 2 } : PLAZA;
}

function homeSpot(v) {
  // stand by a rebuilt house / built house, spread by id
  const homes = [
    ...G.ruins.filter((r) => r.rebuilt && !r.cottage),
    ...G.buildings.filter((b) => b.done && b.type === 'house'),
  ];
  if (!homes.length) return PLAZA;
  const h = homes[v.id % homes.length];
  return { x: h.x + 3.5, z: h.z + 2.5 };
}

function desiredSpot(v, hour) {
  if (v.arriving) return PLAZA;
  if (hour >= 21 || hour < 6) return homeSpot(v);
  if (hour >= 8 && hour < 17 && v.job) return jobSpot(v);
  if (hour >= 17 && hour < 21 && hasBuilding('tavern')) return buildingSpot('tavern');
  return PLAZA;
}

const WALK = 2.4;

export function updateVillagers(dt) {
  const hour = G.hour;
  for (const v of G.villagers) {
    if (!v.target || v.idle <= 0) {
      const spot = desiredSpot(v, hour);
      // small wander offset so they don't stack
      v.target = { x: spot.x + (Math.random() * 6 - 3), z: spot.z + (Math.random() * 6 - 3) };
      v.idle = 4 + Math.random() * 8;
    }
    const dx = v.target.x - v.x, dz = v.target.z - v.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.4) {
      const step = Math.min(d, WALK * dt);
      v.x += (dx / d) * step;
      v.z += (dz / d) * step;
      v.mesh.rotation.y = Math.atan2(dx, dz);
      v.walk = (v.walk || 0) + dt * 9;
      v.mesh.position.y = terrainHeight(v.x, v.z) + Math.abs(Math.sin(v.walk)) * 0.06;
    } else {
      v.idle -= dt;
      if (v.arriving) v.arriving = false;
    }
    v.mesh.position.x = v.x;
    v.mesh.position.z = v.z;
    if (v.mesh.position.y < terrainHeight(v.x, v.z)) v.mesh.position.y = terrainHeight(v.x, v.z);
    v.proxy.position.set(v.x, v.mesh.position.y + 1, v.z);
  }

  // merchant body
  const m = G.merchant;
  if (m.mesh) {
    const t = performance.now() / 1000;
    m.mesh.position.y = terrainHeight(m.mesh.position.x, m.mesh.position.z) + Math.sin(t * 1.1) * 0.02;
  }
}

// ---------- daily tick: jobs, food, arrivals ----------
export function villagersDailyTick() {
  const granary = hasBuilding('granary');

  // job yields
  for (const v of G.villagers) {
    switch (v.job) {
      case 'lumberjack': G.inv.wood += 2; break;
      case 'mason': G.inv.stone += 2; break;
      case 'trader': if (hasBuilding('market')) G.player.coins += 4; break;
      case 'miller':
        if (hasBuilding('mill') && G.inv.wheat >= 2) { G.inv.wheat -= 2; G.inv.flour += 1; }
        break;
      case 'baker':
        if (hasBuilding('bakery') && G.inv.flour >= 1) { G.inv.flour -= 1; G.inv.bread += 1; }
        break;
      case 'builder': {
        const site = G.buildings.find((b) => !b.done);
        if (site) {
          site.progress = clamp(site.progress + 0.25, 0, 1);
          if (site.progress >= 1 && G.finishBuilding) G.finishBuilding(site);
        }
        break;
      }
      case 'farmer': {
        let watered = 0, harvested = 0;
        for (const plot of G.plots) {
          if (isMature(plot) && harvested < 3) { harvestPlot(plot); harvested++; }
          else if (plot.crop && !plot.watered && watered < 4) { waterPlotFree(plot); watered++; }
        }
        if (watered || harvested) notify(`🌾 ${v.name} tended the fields (${watered} watered, ${harvested} harvested).`);
        break;
      }
    }
  }

  // villagers eat (from the granary stores = your inventory of food crops)
  if (G.villagers.length) {
    let need = G.villagers.length;
    if (granary) {
      for (const it of ['wheat', 'cabbage', 'flour', 'bread']) {
        const take = Math.min(G.inv[it], need);
        G.inv[it] -= take; need -= take;
        if (!need) break;
      }
    }
    if (need > 0) {
      const v = G.villagers[G.villagers.length - 1];
      notify(`😟 Not enough food${granary ? '' : ' (build a granary!)'} — ${v.name} has left the village.`);
      removeVillager(v);
    }
  }

  // arrivals: needs space, food reserve, and a bit of luck
  const food = G.inv.wheat + G.inv.cabbage + G.inv.bread + G.inv.flour;
  if (G.villagers.length < G.popCap && food >= G.villagers.length + 2) {
    const chance = 0.45 + (hasBuilding('tavern') ? 0.25 : 0) + (hasBuilding('market') ? 0.1 : 0);
    if (Math.random() < chance) villagerArrives();
  }

  // new quests appear now and then
  if (G.villagers.length && Math.random() < 0.5) {
    const idle = G.villagers.filter((v) => !v.quest);
    if (idle.length) offerQuest(idle[Math.floor(Math.random() * idle.length)]);
  }
  updateHUD();
}

// ---------- quests ----------
const QUEST_TYPES = [
  { item: 'wood', qty: 10, reward: 28, text: 'My roof leaks terribly. Could you bring me {qty} wood?' },
  { item: 'stone', qty: 8, reward: 32, text: 'I want to lay a proper hearth. I need {qty} stone.' },
  { item: 'wheat', qty: 5, reward: 26, text: 'My pantry is bare. Spare {qty} wheat for an old soul?' },
  { item: 'bread', qty: 3, reward: 36, text: 'The little ones are hungry. {qty} loaves of bread would be a blessing.' },
  { item: 'herb', qty: 3, reward: 30, text: 'My knees ache when it rains. Bring {qty} bundles of herbs for a remedy.' },
];

function offerQuest(v) {
  const q = QUEST_TYPES[Math.floor(Math.random() * QUEST_TYPES.length)];
  v.quest = { item: q.item, qty: q.qty, reward: q.reward, text: q.text.replace('{qty}', q.qty) };
}

// ---------- dialogue ----------
const $ = (id) => document.getElementById(id);
let talking = null;

function greeting(v) {
  const h = G.hour;
  const part = h < 11 ? 'Good morrow' : h < 17 ? 'Good day' : 'Good evening';
  if (v.arriving) return `${part}! I heard Ashenford is rising again. I hope to make a life here.`;
  if (v.job) return `${part}. The ${JOBS[v.job].name.toLowerCase()}'s work keeps me busy, but it is honest bread.`;
  return `${part}. I am ${v.name}. Give me work, and Ashenford will be the better for it.`;
}

export function openDialog(v) {
  talking = v;
  G.uiOpen = true;
  if (document.pointerLockElement) document.exitPointerLock();
  $('dialog-panel').classList.remove('hidden');
  $('dialog-name').textContent = `${v.name}${v.job ? ` — ${JOBS[v.job].icon} ${JOBS[v.job].name}` : ''}`;
  $('dialog-text').textContent = greeting(v);
  renderOptions(mainOptions(v));
}

function mainOptions(v) {
  const opts = [];
  if (v.quest) {
    const q = v.quest;
    const have = G.inv[q.item] >= q.qty;
    opts.push({
      label: have ? `✅ "${q.text}" — hand over ${q.qty} ${ITEMS[q.item].name} (+${q.reward}🪙)` : `❗ "${q.text}" (${G.inv[q.item]}/${q.qty})`,
      fn() {
        if (!have) { $('dialog-text').textContent = 'Come back when you have them, and my thanks will be heavy with coin.'; return; }
        G.inv[q.item] -= q.qty;
        G.player.coins += q.reward;
        v.quest = null;
        if (skillGain('trading', 5)) notify(`🪙 Trading reached level ${G.player.skills.trading.lvl}!`);
        notify(`Quest complete! +${q.reward}🪙`);
        $('dialog-text').textContent = 'Bless you! Here is your coin, fairly earned.';
        renderOptions(mainOptions(v));
        updateHUD();
      },
    });
  }
  opts.push({
    label: '⚒ Let\'s talk about your work…',
    fn() {
      $('dialog-text').textContent = 'What would you have me do?';
      const jobs = Object.entries(JOBS)
        .filter(([k, j]) => !j.needs || hasBuilding(j.needs))
        .map(([k, j]) => ({
          label: `${j.icon} ${j.name} — ${j.desc}${v.job === k ? ' (current)' : ''}`,
          fn() {
            v.job = k;
            notify(`${v.name} is now a ${j.name}.`);
            $('dialog-text').textContent = `A ${j.name.toLowerCase()}, then. I will start on the morrow.`;
            $('dialog-name').textContent = `${v.name} — ${j.icon} ${j.name}`;
            renderOptions(mainOptions(v));
          },
        }));
      jobs.push({ label: '✋ Rest for now (no job)', fn() { v.job = null; renderOptions(mainOptions(v)); } });
      jobs.push({ label: '← Back', fn() { renderOptions(mainOptions(v)); } });
      renderOptions(jobs);
    },
  });
  opts.push({ label: '👋 Farewell', fn: closeDialog });
  return opts;
}

function renderOptions(opts) {
  const box = $('dialog-options');
  box.innerHTML = '';
  for (const o of opts) {
    const btn = document.createElement('button');
    btn.className = 'dialog-opt';
    btn.textContent = o.label;
    btn.addEventListener('click', o.fn);
    box.appendChild(btn);
  }
}

export function closeDialog() {
  talking = null;
  $('dialog-panel').classList.add('hidden');
  G.uiOpen = false;
  if (G.closeUi) G.closeUi();
}

// ---------- merchant presence ----------
function merchantSpot() {
  const m = G.buildings.find((b) => b.done && b.type === 'market');
  return m ? { x: m.x + 5, z: m.z + 1 } : { x: -48, z: 10 };   // else by the bridge
}

export function merchantArrive() {
  if (G.merchant.mesh) return;
  const spot = merchantSpot();
  const mesh = makeVillagerMesh(null, true);
  mesh.position.set(spot.x, terrainHeight(spot.x, spot.z), spot.z);
  G.scene.add(mesh);
  // a little handcart
  const cart = new THREE.Group();
  const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
  const bed = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 1), lam(0x7a5a34));
  bed.position.y = 0.7;
  const wheel1 = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.12, 8), lam(0x4a3a24));
  wheel1.rotation.x = Math.PI / 2; wheel1.rotation.z = Math.PI / 2;
  wheel1.position.set(0, 0.4, 0.56);
  const wheel2 = wheel1.clone(); wheel2.position.z = -0.56;
  const goods = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.5, 0.7), lam(0xb89a52));
  goods.position.y = 1.15;
  cart.add(bed, wheel1, wheel2, goods);
  cart.position.set(spot.x + 1.6, terrainHeight(spot.x + 1.6, spot.z + 0.5), spot.z + 0.5);
  cart.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  G.scene.add(cart);

  const proxy = new THREE.Mesh(new THREE.BoxGeometry(1, 2.2, 1), new THREE.MeshBasicMaterial({ visible: false }));
  proxy.position.set(spot.x, mesh.position.y + 1, spot.z);
  proxy.userData.ref = { kind: 'merchant' };
  G.scene.add(proxy);
  G.interactables.push(proxy);
  G.merchant.mesh = mesh;
  G.merchant.cart = cart;
  G.merchant.proxy = proxy;
}

export function merchantLeave() {
  const m = G.merchant;
  if (!m.mesh) return;
  G.scene.remove(m.mesh, m.cart, m.proxy);
  const i = G.interactables.indexOf(m.proxy);
  if (i >= 0) G.interactables.splice(i, 1);
  m.mesh = m.cart = m.proxy = null;
}

// ---------- init ----------
export function initNPCs() {
  for (const v of [...G.villagers]) {
    // restore from save: villagers list holds plain data, rebuild meshes
    G.villagers.splice(G.villagers.indexOf(v), 1);
    spawnVillager(v);
  }
  G.merchant.onArrive = merchantArrive;
  G.merchant.onLeave = merchantLeave;
  if (G.merchant.here) merchantArrive();

  registerInteraction('villager', {
    prompt(h) {
      const v = h.v;
      return `${v.quest ? '❗ ' : ''}${v.name}${v.job ? ` (${JOBS[v.job].name})` : ''}\n[E] Talk`;
    },
    interact(h) { openDialog(h.v); },
  });

  registerInteraction('merchant', {
    prompt() { return '🐴 Traveling merchant\n[E] Trade'; },
    interact() { if (G.openTrade) G.openTrade('merchant'); },
  });
}
