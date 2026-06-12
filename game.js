/* ============================================================
   Hearthshire — A Medieval Tale
   Build a town, work the fields, and rise from peasant to lord.
   ============================================================ */

'use strict';

// ---------- Constants ----------

const MAP_W = 14;
const MAP_H = 9;
const TICK_MS = 2000;          // one game "day" per tick
const SAVE_KEY = 'hearthshire-save-v1';
const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];

const BUILDINGS = {
  house: {
    name: 'House', icon: '🏠',
    cost: { wood: 15 },
    desc: 'Shelters 4 villagers.',
    cap: 4,
  },
  farm: {
    name: 'Farm', icon: '🟫',
    cost: { wood: 10 },
    desc: 'Plant crops, harvest when ripe. Click ripe fields!',
  },
  lumbermill: {
    name: 'Lumber Mill', icon: '🪚',
    cost: { wood: 20, gold: 10 },
    desc: '+2 wood per day.',
    produces: { wood: 2 },
  },
  quarry: {
    name: 'Quarry', icon: '⛏️',
    cost: { wood: 25, gold: 15 },
    desc: '+2 stone per day.',
    produces: { stone: 2 },
  },
  market: {
    name: 'Market', icon: '🏪',
    cost: { wood: 30, stone: 10 },
    desc: '+3 gold per day.',
    produces: { gold: 3 },
  },
  well: {
    name: 'Well', icon: '⛲',
    cost: { stone: 15 },
    desc: 'Nearby farms grow faster.',
  },
  barracks: {
    name: 'Barracks', icon: '⚔️',
    cost: { wood: 40, stone: 25, gold: 30 },
    desc: 'Train as a warrior. Required to become a Squire.',
    renown: 10,
    unique: true,
  },
  blacksmith: {
    name: 'Blacksmith', icon: '🛠️',
    cost: { wood: 30, stone: 20, gold: 25 },
    desc: 'Forge better swords and armour.',
    renown: 5,
    unique: true,
  },
  church: {
    name: 'Church', icon: '⛪',
    cost: { wood: 30, stone: 40, gold: 40 },
    desc: 'Faith draws settlers. +1 renown per 10 days.',
    renown: 15,
    unique: true,
  },
  castle: {
    name: 'Castle', icon: '🏰',
    cost: { wood: 100, stone: 200, gold: 250 },
    desc: 'Seat of power. Required to become Lord of Hearthshire.',
    renown: 50,
    unique: true,
  },
};

const RANKS = [
  { name: 'Peasant', icon: '🧑‍🌾', atkBonus: 0 },
  {
    name: 'Squire', icon: '🧑‍🦱', atkBonus: 2,
    req: { renown: 20, building: 'barracks' },
    reqText: 'Requires 20 ⭐ renown and a Barracks.',
  },
  {
    name: 'Knight', icon: '🤺', atkBonus: 5,
    req: { renown: 60, quest: 'banditcamp', sword: 1 },
    reqText: 'Requires 60 ⭐, a forged sword, and the Bandit Camp cleared.',
  },
  {
    name: 'Baron', icon: '🫅', atkBonus: 8,
    req: { renown: 150, quest: 'warlord' },
    reqText: 'Requires 150 ⭐ and the Warlord defeated.',
  },
  {
    name: 'Lord of Hearthshire', icon: '👑', atkBonus: 12,
    req: { renown: 300, building: 'castle' },
    reqText: 'Requires 300 ⭐ renown and a Castle.',
  },
];

const QUESTS = [
  {
    id: 'wolves', name: 'Drive off the Wolves', icon: '🐺',
    desc: 'Wolves stalk the sheep pens.',
    enemy: { name: 'Wolf Pack', icon: '🐺', hp: 14, atk: 3 },
    reward: { gold: 15, renown: 10 },
    minRank: 0,
  },
  {
    id: 'boar', name: 'The Great Boar Hunt', icon: '🐗',
    desc: 'A monstrous boar tramples the fields.',
    enemy: { name: 'Great Boar', icon: '🐗', hp: 22, atk: 4 },
    reward: { gold: 25, food: 30, renown: 15 },
    minRank: 0,
  },
  {
    id: 'banditcamp', name: 'Clear the Bandit Camp', icon: '🏕️',
    desc: 'Bandits raid the roads. End it.',
    enemy: { name: 'Bandit Chief', icon: '🗡️', hp: 32, atk: 6 },
    reward: { gold: 60, renown: 30 },
    minRank: 1,
  },
  {
    id: 'troll', name: 'Troll under the Bridge', icon: '🧌',
    desc: 'A troll demands tolls in teeth.',
    enemy: { name: 'Bridge Troll', icon: '🧌', hp: 45, atk: 8 },
    reward: { gold: 90, stone: 40, renown: 40 },
    minRank: 2,
  },
  {
    id: 'warlord', name: 'Duel the Warlord', icon: '⚔️',
    desc: 'A rival warlord eyes your lands.',
    enemy: { name: 'Warlord Skarn', icon: '😈', hp: 60, atk: 10 },
    reward: { gold: 150, renown: 60 },
    minRank: 2,
  },
  {
    id: 'dragon', name: 'Slay the Dragon', icon: '🐉',
    desc: 'The old terror of the mountain wakes.',
    enemy: { name: 'Emberfang', icon: '🐉', hp: 90, atk: 13 },
    reward: { gold: 400, renown: 120 },
    minRank: 3,
  },
];

const SWORDS = [
  { name: 'Pitchfork', atk: 0, cost: 0 },
  { name: 'Iron Sword', atk: 3, cost: 40 },
  { name: 'Steel Sword', atk: 6, cost: 100 },
  { name: 'Knight’s Blade', atk: 10, cost: 220 },
];
const ARMOURS = [
  { name: 'Wool Tunic', hp: 0, cost: 0 },
  { name: 'Leather Armour', hp: 10, cost: 35 },
  { name: 'Chainmail', hp: 22, cost: 90 },
  { name: 'Plate Armour', hp: 40, cost: 200 },
];

// ---------- State ----------

let state = null;

function newGameState() {
  const tiles = [];
  for (let i = 0; i < MAP_W * MAP_H; i++) {
    const r = Math.random();
    let terrain = 'grass';
    if (r < 0.10) terrain = 'tree';
    else if (r < 0.14) terrain = 'rock';
    tiles.push({ terrain, building: null, crop: 0 });
  }
  // A small pond for flavour
  const px = 2 + Math.floor(Math.random() * (MAP_W - 5));
  const py = 2 + Math.floor(Math.random() * (MAP_H - 4));
  [[0, 0], [1, 0], [0, 1]].forEach(([dx, dy]) => {
    tiles[(py + dy) * MAP_W + (px + dx)] = { terrain: 'water', building: null, crop: 0 };
  });

  return {
    day: 1,
    gold: 50, wood: 50, stone: 20, food: 40,
    pop: 3, renown: 0,
    rank: 0,
    sword: 0, armour: 0,
    hp: 20,
    tiles,
    questsDone: [],
    won: false,
  };
}

// ---------- Derived stats ----------

function maxHp() { return 20 + ARMOURS[state.armour].hp; }
function heroAtk() { return 3 + SWORDS[state.sword].atk + RANKS[state.rank].atkBonus; }
function popCap() {
  return state.tiles.reduce((n, t) => n + (t.building === 'house' ? BUILDINGS.house.cap : 0), 0);
}
function countBuilding(key) {
  return state.tiles.filter(t => t.building === key).length;
}
function hasNeighbour(idx, key) {
  const x = idx % MAP_W, y = Math.floor(idx / MAP_W);
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) return false;
    return state.tiles[ny * MAP_W + nx].building === key;
  });
}

function canAfford(cost) {
  return Object.entries(cost).every(([k, v]) => state[k] >= v);
}
function payCost(cost) {
  Object.entries(cost).forEach(([k, v]) => { state[k] -= v; });
}
function costText(cost) {
  const icons = { gold: '🪙', wood: '🪵', stone: '🪨', food: '🌾' };
  return Object.entries(cost).map(([k, v]) => `${icons[k]}${v}`).join(' ');
}

// ---------- DOM helpers ----------

const $ = id => document.getElementById(id);

function log(msg, cls = '') {
  const el = document.createElement('div');
  el.className = 'log-entry ' + cls;
  el.textContent = `Day ${state.day}: ${msg}`;
  const box = $('log');
  box.prepend(el);
  while (box.children.length > 80) box.removeChild(box.lastChild);
}

function floatText(idx, text) {
  const tile = $('map').children[idx];
  if (!tile) return;
  const el = document.createElement('span');
  el.className = 'pop-anim';
  el.textContent = text;
  tile.appendChild(el);
  setTimeout(() => el.remove(), 1000);
}

// ---------- Map rendering ----------

let selectedBuild = null;   // building key, 'demolish', or null

function tileIcon(t) {
  if (t.terrain === 'water') return '🌊';
  if (t.building === 'farm') {
    return ['🟫', '🌱', '🌿', '🌾'][t.crop];
  }
  if (t.building) return BUILDINGS[t.building].icon;
  if (t.terrain === 'tree') return '🌳';
  if (t.terrain === 'rock') return '🪨';
  return '';
}

function tileTipText(t) {
  if (t.terrain === 'water') return 'A pond. The ducks are judging you.';
  if (t.building === 'farm') {
    return t.crop === 3 ? 'Farm — ripe! Click to harvest.' : 'Farm — crops growing…';
  }
  if (t.building) {
    const b = BUILDINGS[t.building];
    return `${b.name} — ${b.desc}`;
  }
  if (t.terrain === 'tree') return 'Forest — click to chop (+5 🪵).';
  if (t.terrain === 'rock') return 'Boulder — click to mine (+4 🪨).';
  return 'Open meadow.';
}

function renderMap() {
  const map = $('map');
  map.innerHTML = '';
  state.tiles.forEach((t, i) => {
    const el = document.createElement('div');
    el.className = 'tile';
    if (t.terrain === 'water') el.classList.add('water');
    el.textContent = tileIcon(t);
    el.addEventListener('click', () => onTileClick(i));
    el.addEventListener('mousemove', e => showTip(e, tileTipText(state.tiles[i])));
    el.addEventListener('mouseleave', hideTip);
    map.appendChild(el);
  });
}

function refreshTile(i) {
  const el = $('map').children[i];
  const t = state.tiles[i];
  el.textContent = tileIcon(t);
  el.className = 'tile' + (t.terrain === 'water' ? ' water' : '');
}

function showTip(e, text) {
  const tip = $('tile-tip');
  tip.textContent = text;
  tip.classList.remove('hidden');
  tip.style.left = (e.clientX + 14) + 'px';
  tip.style.top = (e.clientY + 14) + 'px';
}
function hideTip() { $('tile-tip').classList.add('hidden'); }

// ---------- Tile interaction ----------

function onTileClick(i) {
  const t = state.tiles[i];
  if (t.terrain === 'water') return;

  if (selectedBuild === 'demolish') {
    if (t.building) {
      log(`The ${BUILDINGS[t.building].name} was torn down.`);
      t.building = null;
      t.crop = 0;
      refreshTile(i);
      updateUI();
    }
    return;
  }

  // Building tool selected: place on empty land (ripe farms still harvest below)
  if (selectedBuild && !(t.building === 'farm' && t.crop === 3)) {
    tryPlaceBuilding(i, selectedBuild);
    return;
  }

  if (t.building === 'farm' && t.crop === 3) {
    const wellBonus = hasNeighbour(i, 'well') ? 4 : 0;
    const gain = 10 + wellBonus + Math.floor(Math.random() * 6);
    state.food += gain;
    t.crop = 0;
    refreshTile(i);
    floatText(i, `+${gain}🌾`);
    updateUI();
  } else if (!t.building && t.terrain === 'tree') {
    state.wood += 5;
    t.terrain = 'grass';
    refreshTile(i);
    floatText(i, '+5🪵');
    updateUI();
  } else if (!t.building && t.terrain === 'rock') {
    state.stone += 4;
    t.terrain = 'grass';
    refreshTile(i);
    floatText(i, '+4🪨');
    updateUI();
  }
}

function tryPlaceBuilding(i, key) {
  const t = state.tiles[i];
  const b = BUILDINGS[key];
  if (t.building || t.terrain !== 'grass') {
    log('You can’t build there — clear the land first.', 'bad');
    return;
  }
  if (b.unique && countBuilding(key) > 0) {
    log(`Hearthshire already has a ${b.name}.`, 'bad');
    return;
  }
  if (!canAfford(b.cost)) {
    log(`Not enough resources for a ${b.name} (${costText(b.cost)}).`, 'bad');
    return;
  }
  payCost(b.cost);
  t.building = key;
  t.crop = 0;
  if (b.renown) {
    state.renown += b.renown;
    log(`A ${b.name} rises in Hearthshire! +${b.renown} ⭐`, 'epic');
  } else {
    log(`Built a ${b.name}.`, 'good');
  }
  refreshTile(i);
  if (b.unique) selectBuild(null); // one-offs deselect themselves
  updateUI();
  checkWin();
}

// ---------- Build panel ----------

function selectBuild(key) {
  selectedBuild = (selectedBuild === key) ? null : key;
  document.querySelectorAll('.build-btn, #demolish-btn').forEach(btn => {
    btn.classList.toggle('selected', btn.dataset.key === selectedBuild);
  });
  $('cancel-btn').classList.toggle('hidden', !selectedBuild);
}

function renderBuildButtons() {
  const box = $('build-buttons');
  box.innerHTML = '';
  Object.entries(BUILDINGS).forEach(([key, b]) => {
    const btn = document.createElement('button');
    btn.className = 'build-btn';
    btn.dataset.key = key;
    btn.innerHTML =
      `${b.icon} <strong>${b.name}</strong>` +
      `<span class="cost">${costText(b.cost)}</span>` +
      `<span class="desc">${b.desc}</span>`;
    btn.addEventListener('click', () => selectBuild(key));
    box.appendChild(btn);
  });
  $('demolish-btn').dataset.key = 'demolish';
}

function refreshBuildButtons() {
  document.querySelectorAll('.build-btn').forEach(btn => {
    const key = btn.dataset.key;
    const b = BUILDINGS[key];
    btn.disabled = (b.unique && countBuilding(key) > 0) || !canAfford(b.cost);
  });
}

// ---------- Hero / gear ----------

function renderHero() {
  const r = RANKS[state.rank];
  $('hero-stats').innerHTML =
    `${r.icon} <strong>${r.name}</strong><br>` +
    `❤️ Health: ${state.hp}/${maxHp()}<br>` +
    `⚔️ Attack: ${heroAtk()}<br>` +
    `🗡️ ${SWORDS[state.sword].name} · 🛡️ ${ARMOURS[state.armour].name}`;

  const shop = $('gear-shop');
  shop.innerHTML = '';
  const smith = countBuilding('blacksmith') > 0;

  if (!smith) {
    const note = document.createElement('div');
    note.style.fontSize = '0.78rem';
    note.style.fontStyle = 'italic';
    note.textContent = 'Build a Blacksmith to forge gear.';
    shop.appendChild(note);
    return;
  }

  if (state.sword < SWORDS.length - 1) {
    const next = SWORDS[state.sword + 1];
    const btn = document.createElement('button');
    btn.className = 'gear-btn';
    btn.textContent = `🗡️ Forge ${next.name} (🪙${next.cost})`;
    btn.disabled = state.gold < next.cost;
    btn.addEventListener('click', () => {
      state.gold -= next.cost;
      state.sword++;
      log(`The blacksmith forges you a ${next.name}!`, 'epic');
      updateUI();
    });
    shop.appendChild(btn);
  }
  if (state.armour < ARMOURS.length - 1) {
    const next = ARMOURS[state.armour + 1];
    const btn = document.createElement('button');
    btn.className = 'gear-btn';
    btn.textContent = `🛡️ Forge ${next.name} (🪙${next.cost})`;
    btn.disabled = state.gold < next.cost;
    btn.addEventListener('click', () => {
      state.gold -= next.cost;
      state.armour++;
      state.hp = Math.min(state.hp + next.hp, maxHp());
      log(`You don your new ${next.name}.`, 'epic');
      updateUI();
    });
    shop.appendChild(btn);
  }
}

// ---------- Rank progression ----------

function rankUpAvailable() {
  if (state.rank >= RANKS.length - 1) return false;
  const next = RANKS[state.rank + 1];
  const q = next.req;
  if (state.renown < q.renown) return false;
  if (q.building && countBuilding(q.building) === 0) return false;
  if (q.quest && !state.questsDone.includes(q.quest)) return false;
  if (q.sword && state.sword < q.sword) return false;
  return true;
}

function doRankUp() {
  if (!rankUpAvailable()) return;
  state.rank++;
  const r = RANKS[state.rank];
  state.hp = maxHp();
  log(`You are now a ${r.name}! The town cheers your name.`, 'epic');
  if (state.rank === RANKS.length - 1) {
    state.won = true;
    showEvent('👑 Lord of Hearthshire',
      'From a muddy field and three villagers, you built a town, tilled its ' +
      'fields, took up the sword, and won your crown. Hearthshire is yours, ' +
      'my lord. (The game continues — rule wisely.)',
      [{ label: 'Long live the Lord!', fn: () => {} }]);
  }
  updateUI();
}

function checkWin() {
  // Win state is granted through the final rank-up; nothing else needed here.
  updateUI();
}

// ---------- Quests & combat ----------

let combat = null;

function renderQuests() {
  const box = $('quest-list');
  box.innerHTML = '';
  QUESTS.forEach(q => {
    const done = state.questsDone.includes(q.id);
    const locked = state.rank < q.minRank;
    const btn = document.createElement('button');
    btn.className = 'quest-btn' + (done ? ' quest-done' : '');
    btn.disabled = done || locked;
    const rewards = [];
    if (q.reward.gold) rewards.push(`🪙${q.reward.gold}`);
    if (q.reward.food) rewards.push(`🌾${q.reward.food}`);
    if (q.reward.stone) rewards.push(`🪨${q.reward.stone}`);
    rewards.push(`⭐${q.reward.renown}`);
    btn.innerHTML =
      `${q.icon} <strong>${q.name}</strong><br>` +
      `<span class="q-reward">${locked ? `Locked — requires rank: ${RANKS[q.minRank].name}` : q.desc + ' Reward: ' + rewards.join(' ')}</span>`;
    if (!done && !locked) btn.addEventListener('click', () => startCombat(q));
    box.appendChild(btn);
  });
}

function startCombat(quest) {
  if (combat) return;
  combat = {
    quest,
    enemyHp: quest.enemy.hp,
    enemyMax: quest.enemy.hp,
    defending: false,
    over: false,
  };
  state.hp = maxHp(); // you rest up before setting out
  $('combat-title').textContent = quest.name;
  $('hero-icon').textContent = RANKS[state.rank].icon;
  $('enemy-icon').textContent = quest.enemy.icon;
  $('enemy-name').textContent = quest.enemy.name;
  $('combat-log').innerHTML = '';
  combatLog(`${quest.enemy.name} blocks your path!`);
  $('modal-backdrop').classList.remove('hidden');
  $('combat-modal').classList.remove('hidden');
  $('event-modal').classList.add('hidden');
  setCombatButtons(true);
  refreshCombatBars();
}

function combatLog(msg) {
  const el = document.createElement('div');
  el.textContent = msg;
  const box = $('combat-log');
  box.prepend(el);
}

function refreshCombatBars() {
  $('hero-hp-fill').style.width = Math.max(0, (state.hp / maxHp()) * 100) + '%';
  $('hero-hp-text').textContent = `${Math.max(0, state.hp)}/${maxHp()}`;
  $('enemy-hp-fill').style.width = Math.max(0, (combat.enemyHp / combat.enemyMax) * 100) + '%';
  $('enemy-hp-text').textContent = `${Math.max(0, combat.enemyHp)}/${combat.enemyMax}`;
}

function setCombatButtons(enabled) {
  ['attack-btn', 'defend-btn', 'flee-btn'].forEach(id => { $(id).disabled = !enabled; });
}

function roll(base) {
  // base ± 30%, min 1
  return Math.max(1, Math.round(base * (0.7 + Math.random() * 0.6)));
}

function combatTurn(action) {
  if (!combat || combat.over) return;
  combat.defending = false;

  if (action === 'attack') {
    const dmg = roll(heroAtk());
    combat.enemyHp -= dmg;
    combatLog(`You strike for ${dmg} damage!`);
  } else if (action === 'defend') {
    combat.defending = true;
    combatLog('You raise your guard.');
  } else if (action === 'flee') {
    if (Math.random() < 0.6) {
      combatLog('You slip away into the brush…');
      endCombat(false, true);
      return;
    }
    combatLog('You fail to escape!');
  }

  refreshCombatBars();
  if (combat.enemyHp <= 0) { endCombat(true, false); return; }

  // Enemy turn
  setCombatButtons(false);
  setTimeout(() => {
    if (!combat || combat.over) return;
    let dmg = roll(combat.quest.enemy.atk);
    if (combat.defending) dmg = Math.max(0, Math.floor(dmg / 2) - 1);
    state.hp -= dmg;
    combatLog(dmg > 0
      ? `${combat.quest.enemy.name} hits you for ${dmg}!`
      : `You block the blow entirely!`);
    refreshCombatBars();
    if (state.hp <= 0) { endCombat(false, false); return; }
    setCombatButtons(true);
  }, 550);
}

function endCombat(victory, fled) {
  combat.over = true;
  setCombatButtons(false);
  const q = combat.quest;

  setTimeout(() => {
    $('modal-backdrop').classList.add('hidden');
    $('combat-modal').classList.add('hidden');

    if (victory) {
      state.questsDone.push(q.id);
      Object.entries(q.reward).forEach(([k, v]) => { state[k] += v; });
      log(`Victory! ${q.name} complete. +${q.reward.renown} ⭐`, 'epic');
    } else if (fled) {
      log(`You fled from the ${q.enemy.name}. The quest remains.`, 'bad');
    } else {
      const lost = Math.min(state.gold, 15);
      state.gold -= lost;
      state.hp = Math.max(1, Math.floor(maxHp() / 4));
      log(`Defeated by ${q.enemy.name}! You limp home and lose 🪙${lost}.`, 'bad');
    }
    state.hp = Math.max(state.hp, 1);
    combat = null;
    updateUI();
  }, victory || !fled ? 700 : 300);
}

// ---------- Events ----------

function showEvent(title, text, actions) {
  $('event-title').textContent = title;
  $('event-text').textContent = text;
  const box = $('event-actions');
  box.innerHTML = '';
  actions.forEach(a => {
    const btn = document.createElement('button');
    btn.textContent = a.label;
    btn.addEventListener('click', () => {
      $('modal-backdrop').classList.add('hidden');
      $('event-modal').classList.add('hidden');
      a.fn();
      updateUI();
    });
    box.appendChild(btn);
  });
  $('combat-modal').classList.add('hidden');
  $('event-modal').classList.remove('hidden');
  $('modal-backdrop').classList.remove('hidden');
}

function randomEvent() {
  const r = Math.random();
  if (r < 0.4) {
    const merchantWood = 20;
    const price = 10;
    showEvent('🧳 A Travelling Merchant',
      `A merchant offers ${merchantWood} 🪵 wood for ${price} 🪙 gold.`,
      [
        {
          label: `Buy (🪙${price})`,
          fn: () => {
            if (state.gold >= price) {
              state.gold -= price;
              state.wood += merchantWood;
              log('You bought wood from the merchant.', 'good');
            } else {
              log('You couldn’t afford the merchant’s wood.', 'bad');
            }
          },
        },
        { label: 'Decline', fn: () => log('The merchant moves on.') },
      ]);
  } else if (r < 0.65) {
    const stolen = Math.min(state.food, 10 + Math.floor(Math.random() * 10));
    if (countBuilding('barracks') > 0 || state.rank >= 2) {
      state.renown += 5;
      log('Bandits eyed the granary but fled at the sight of your soldiers. +5 ⭐', 'good');
    } else {
      state.food -= stolen;
      log(`Bandits raided the granary and stole ${stolen} 🌾! A barracks would deter them.`, 'bad');
    }
  } else if (r < 0.85) {
    const bonus = 15 + Math.floor(Math.random() * 15);
    state.food += bonus;
    log(`A bountiful harvest! +${bonus} 🌾`, 'good');
  } else {
    state.renown += 3;
    log('A wandering bard sings of Hearthshire. +3 ⭐', 'good');
  }
}

// ---------- Game tick ----------

function tick() {
  if (!state) return;
  state.day++;

  // Production from buildings
  state.tiles.forEach((t, i) => {
    if (!t.building) return;
    const b = BUILDINGS[t.building];
    if (b.produces) {
      Object.entries(b.produces).forEach(([k, v]) => { state[k] += v; });
    }
    if (t.building === 'farm' && t.crop < 3) {
      const wellBoost = hasNeighbour(i, 'well') && Math.random() < 0.5 ? 1 : 0;
      t.crop = Math.min(3, t.crop + 1 + wellBoost);
      refreshTile(i);
    }
  });

  // Church renown
  if (countBuilding('church') > 0 && state.day % 10 === 0) {
    state.renown += 1;
  }

  // Food consumption & population growth
  const eaten = state.pop;
  state.food -= eaten;
  if (state.food < 0) {
    state.food = 0;
    if (state.pop > 1 && Math.random() < 0.5) {
      state.pop--;
      log('Famine! A villager left in search of bread.', 'bad');
    }
  } else if (state.food > state.pop * 3 && state.pop < popCap()) {
    if (Math.random() < 0.35) {
      state.pop++;
      log('A new settler arrives, drawn by full granaries.', 'good');
    }
  }

  // Villagers pay a tithe
  state.gold += Math.floor(state.pop / 3);

  // Random events occasionally
  if (state.day % 12 === 0) randomEvent();

  updateUI();

  // autosave every 10 days
  if (state.day % 10 === 0) saveGame(true);
}

// ---------- UI refresh ----------

function updateUI() {
  $('res-gold').textContent = state.gold;
  $('res-wood').textContent = state.wood;
  $('res-stone').textContent = state.stone;
  $('res-food').textContent = state.food;
  $('res-pop').textContent = state.pop;
  $('res-cap').textContent = popCap();
  $('res-renown').textContent = state.renown;

  const season = SEASONS[Math.floor(((state.day - 1) % 48) / 12)];
  $('day-display').textContent = `Day ${state.day} · ${season}`;

  const rank = RANKS[state.rank];
  $('rank-name').textContent = rank.name;
  const btn = $('rankup-btn');
  if (rankUpAvailable()) {
    btn.classList.remove('hidden');
    btn.title = '';
  } else {
    btn.classList.add('hidden');
  }
  if (state.rank < RANKS.length - 1) {
    $('rank-display').title = RANKS[state.rank + 1].reqText;
  } else {
    $('rank-display').title = 'You have reached the highest rank!';
  }

  refreshBuildButtons();
  renderHero();
  renderQuests();
}

// ---------- Save / load ----------

function saveGame(silent) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    if (!silent) log('Game saved.', 'good');
  } catch (e) {
    if (!silent) log('Could not save the game.', 'bad');
  }
}

function loadGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s.tiles || s.tiles.length !== MAP_W * MAP_H) return null;
    return s;
  } catch (e) {
    return null;
  }
}

function resetGame() {
  if (!confirm('Start a new game? Your current town will be lost.')) return;
  localStorage.removeItem(SAVE_KEY);
  state = newGameState();
  $('log').innerHTML = '';
  renderMap();
  selectBuild(null);
  log('A handful of settlers arrive at a green meadow. Build them a home.', 'epic');
  updateUI();
}

// ---------- Init ----------

function init() {
  renderBuildButtons();

  $('demolish-btn').addEventListener('click', () => selectBuild('demolish'));
  $('cancel-btn').addEventListener('click', () => selectBuild(null));
  $('rankup-btn').addEventListener('click', doRankUp);
  $('save-btn').addEventListener('click', () => saveGame(false));
  $('reset-btn').addEventListener('click', resetGame);
  $('attack-btn').addEventListener('click', () => combatTurn('attack'));
  $('defend-btn').addEventListener('click', () => combatTurn('defend'));
  $('flee-btn').addEventListener('click', () => combatTurn('flee'));

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') selectBuild(null);
  });

  const loaded = loadGame();
  if (loaded) {
    state = loaded;
    renderMap();
    log('Welcome back to Hearthshire.', 'good');
  } else {
    state = newGameState();
    renderMap();
    log('A handful of settlers arrive at a green meadow. Build them a home.', 'epic');
    log('Tip: chop 🌳 trees and mine 🪨 boulders for resources. Build farms and click ripe 🌾 fields to harvest.');
  }
  updateUI();
  setInterval(tick, TICK_MS);
}

init();
