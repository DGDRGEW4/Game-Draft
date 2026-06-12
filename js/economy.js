// Market with supply/demand pricing, traveling merchant, trade UI.
import { G, ITEMS, clamp, skillGain } from './state.js';
import { notify, updateHUD, itemLabel } from './ui.js';

const MARKET_GOODS = ['wheat', 'cabbage', 'herb', 'flour', 'bread', 'wood', 'stone', 'seedWheat', 'seedCabbage', 'seedHerb'];

// the merchant pays well for produce and sells seed stock cheap
const MERCHANT_BIAS = { herb: 1.5, cabbage: 1.2, bread: 1.2, seedWheat: 0.6, seedCabbage: 0.6, seedHerb: 0.6 };

function mod(item) {
  if (!(item in G.market.mods)) G.market.mods[item] = 1;
  return G.market.mods[item];
}

function tradeBonus() { return Math.min(0.25, (G.player.skills.trading.lvl - 1) * 0.03); }

export function buyPrice(item, merchant) {
  let p = ITEMS[item].base * mod(item) * 1.35 * (1 - tradeBonus());
  if (merchant && MERCHANT_BIAS[item]) p *= MERCHANT_BIAS[item] < 1 ? MERCHANT_BIAS[item] : 1;
  return Math.max(1, Math.round(p));
}
export function sellPrice(item, merchant) {
  let p = ITEMS[item].base * mod(item) * 0.75 * (1 + tradeBonus());
  if (merchant && MERCHANT_BIAS[item] > 1) p *= MERCHANT_BIAS[item];
  return Math.max(1, Math.round(p));
}

function buy(item, merchant) {
  const price = buyPrice(item, merchant);
  if (G.player.coins < price) { notify('Not enough coin.'); return; }
  G.player.coins -= price;
  G.inv[item]++;
  G.market.mods[item] = clamp(mod(item) * 1.04, 0.5, 2.2);
  if (skillGain('trading', 2)) notify(`🪙 Trading reached level ${G.player.skills.trading.lvl}!`);
  refreshTrade();
  updateHUD();
}

function sell(item, merchant) {
  if (G.inv[item] <= 0) return;
  const price = sellPrice(item, merchant);
  G.inv[item]--;
  G.player.coins += price;
  G.market.mods[item] = clamp(mod(item) * 0.96, 0.5, 2.2);
  if (skillGain('trading', 2)) notify(`🪙 Trading reached level ${G.player.skills.trading.lvl}!`);
  refreshTrade();
  updateHUD();
}

// prices drift back toward parity each day; merchant schedule
export function economyDailyTick() {
  for (const k of Object.keys(G.market.mods)) {
    G.market.mods[k] += (1 - G.market.mods[k]) * 0.18;
  }
  const m = G.merchant;
  if (m.here) {
    m.here = false;
    m.nextDay = G.day + 3 + Math.floor(Math.random() * 3);
    if (m.onLeave) m.onLeave();
  } else if (G.day >= m.nextDay) {
    m.here = true;
    if (m.onArrive) m.onArrive();
    notify('🐴 A traveling merchant has arrived at the ford!');
  }
}

// ---------- trade UI ----------
let tradeKind = null;

export function openTrade(kind) {
  tradeKind = kind;
  G.uiOpen = true;
  if (document.pointerLockElement) document.exitPointerLock();
  document.getElementById('trade-panel').classList.remove('hidden');
  document.getElementById('trade-title').textContent = kind === 'merchant' ? '🐴 Traveling Merchant' : '🏪 Village Market';
  refreshTrade();
}

export function closeTrade() {
  tradeKind = null;
  document.getElementById('trade-panel').classList.add('hidden');
  G.uiOpen = false;
  if (G.closeUi) G.closeUi();
}

function refreshTrade() {
  if (!tradeKind) return;
  const merchant = tradeKind === 'merchant';
  document.getElementById('trade-coins').textContent = `Your purse: 🪙 ${G.player.coins}`;
  const list = document.getElementById('trade-list');
  list.innerHTML = '';
  for (const item of MARKET_GOODS) {
    const row = document.createElement('div');
    row.className = 'trade-row';
    const bp = buyPrice(item, merchant), sp = sellPrice(item, merchant);
    row.innerHTML = `<span class="tname">${itemLabel(item)}</span><span class="tqty">×${G.inv[item]}</span>`;
    const buyBtn = document.createElement('button');
    buyBtn.textContent = `Buy ${bp}🪙`;
    buyBtn.disabled = G.player.coins < bp;
    buyBtn.addEventListener('click', () => buy(item, merchant));
    const sellBtn = document.createElement('button');
    sellBtn.textContent = `Sell ${sp}🪙`;
    sellBtn.disabled = G.inv[item] <= 0;
    sellBtn.addEventListener('click', () => sell(item, merchant));
    row.append(buyBtn, sellBtn);
    list.appendChild(row);
  }
}

export function initEconomy() {
  G.openTrade = openTrade;
  document.getElementById('trade-close').addEventListener('click', closeTrade);
}
