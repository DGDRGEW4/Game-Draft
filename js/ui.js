// HUD, notifications, hotbar. Depends only on state.js.
import { G, ITEMS, seasonOf } from './state.js';

const $ = (id) => document.getElementById(id);

export const HOTBAR = [
  { key: '1', icon: '✋', name: 'Hands',   tool: 'hands' },
  { key: '2', icon: '🪓', name: 'Axe',     tool: 'axe' },
  { key: '3', icon: '⛏', name: 'Pick',    tool: 'pick' },
  { key: '4', icon: '🦯', name: 'Hoe',     tool: 'hoe' },
  { key: '5', icon: '🪣', name: 'Can',     tool: 'can' },
  { key: '6', icon: '🌾', name: 'Wheat',   tool: 'seedWheat' },
  { key: '7', icon: '🥬', name: 'Cabbage', tool: 'seedCabbage' },
  { key: '8', icon: '🌿', name: 'Herbs',   tool: 'seedHerb' },
  { key: '9', icon: '🍽', name: 'Eat',     tool: 'eat' },
];

export function initHUD() {
  const bar = $('hotbar');
  bar.innerHTML = '';
  HOTBAR.forEach((s, i) => {
    const el = document.createElement('div');
    el.className = 'slot' + (i === G.slot ? ' active' : '');
    el.id = 'slot-' + i;
    el.innerHTML = `<span class="key">${s.key}</span><span class="slot-icon">${s.icon}</span>` +
      `<span class="slot-name">${s.name}</span><span class="count"></span>`;
    el.addEventListener('click', () => { G.slot = i; updateHotbar(); });
    bar.appendChild(el);
  });
  updateHotbar();
}

export function updateHotbar() {
  HOTBAR.forEach((s, i) => {
    const el = $('slot-' + i);
    if (!el) return;
    el.classList.toggle('active', i === G.slot);
    const cnt = el.querySelector('.count');
    if (s.tool.startsWith('seed')) cnt.textContent = G.inv[s.tool] || 0;
    else if (s.tool === 'can') cnt.textContent = `${G.can.water}/${G.can.max}`;
    else if (s.tool === 'eat') cnt.textContent = (G.inv.bread + G.inv.cabbage + G.inv.herb) || 0;
    else cnt.textContent = '';
  });
}

function fmtHour(h) {
  const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function updateHUD() {
  const p = G.player;
  $('clock').textContent = `Day ${G.day} · ${seasonOf(G.day)} · ${fmtHour(G.hour)}`;
  $('bar-health').style.width = p.health + '%';
  $('bar-hunger').style.width = p.hunger + '%';
  $('bar-energy').style.width = p.energy + '%';
  $('bar-stamina').style.width = p.stamina + '%';
  $('res-coins').textContent = p.coins;
  $('res-wood').textContent = G.inv.wood;
  $('res-stone').textContent = G.inv.stone;
  $('res-pop').textContent = G.villagers.length;
  $('res-cap').textContent = G.popCap;
  const sk = p.skills;
  $('res-skills').textContent = `🌾${sk.farming.lvl} 🔨${sk.building.lvl} 🪙${sk.trading.lvl}`;
  updateHotbar();
}

export function notify(msg) {
  const box = $('notify');
  const el = document.createElement('div');
  el.className = 'note';
  el.textContent = msg;
  box.appendChild(el);
  while (box.children.length > 6) box.removeChild(box.firstChild);
  setTimeout(() => el.remove(), 4200);
}

export function setPrompt(text) {
  const el = $('prompt');
  if (text) { el.textContent = text; el.classList.remove('hidden'); }
  else el.classList.add('hidden');
}

export function itemLabel(id) { return `${ITEMS[id].icon} ${ITEMS[id].name}`; }
