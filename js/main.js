// Boot, game loop, time-of-day, daily tick orchestration, menus.
import * as THREE from 'three';
import { G, DAY_LENGTH } from './state.js';
import { initWorld, updateSky, updateWater } from './world.js';
import { initPlayer, updatePlayer, requestLock } from './player.js';
import { initHUD, updateHUD, notify } from './ui.js';
import { updateActions, primaryAction, interactAction, updateAnims, tickCooldown, getHovered } from './actions.js';
import { initFarming, updateFarming, growCrops, farmingDailyTick, tillPlot, refreshCropMesh } from './farming.js';
import { initBuildings, toggleBuildMode, cycleGhost, rotateGhost, updateBuildMode, tryPlaceBuilding, updateSpinners, spawnBuilding, applyEffects } from './buildings.js';
import { initNPCs, updateVillagers, villagersDailyTick, villagerArrives, closeDialog } from './npc.js';
import { initEconomy, economyDailyTick, closeTrade } from './economy.js';
import { loadIntoState, saveGame, hasSave, exportSave, importSave, clearSave } from './save.js';

const $ = (id) => document.getElementById(id);

function initThree() {
  G.scene = new THREE.Scene();
  G.camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 1200);
  G.scene.add(G.camera);
  G.renderer = new THREE.WebGLRenderer({ antialias: true });
  G.renderer.setSize(innerWidth, innerHeight);
  G.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  G.renderer.shadowMap.enabled = true;
  G.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  G.raycaster = new THREE.Raycaster();
  $('app').appendChild(G.renderer.domElement);
  addEventListener('resize', () => {
    G.camera.aspect = innerWidth / innerHeight;
    G.camera.updateProjectionMatrix();
    G.renderer.setSize(innerWidth, innerHeight);
  });
}

let worldReady = false;

function bootWorld() {
  if (worldReady) return;
  worldReady = true;
  initWorld();
  initBuildings();
  initFarming();
  initNPCs();
  initEconomy();
  updateSky();
  updateHUD();
}

function startGame(fromSave) {
  if (fromSave) loadIntoState();
  bootWorld();
  $('start-screen').classList.add('hidden');
  $('hud').classList.remove('hidden');
  G.started = true;
  G.paused = false;
  requestLock();
  notify(fromSave ? '📜 Welcome back to Ashenford.' : 'Welcome to Ashenford. The village lies in ruins — rebuild it.');
  if (!fromSave) notify('Rebuild your cottage first: gather wood (axe) and stone (pick).');
}

function wireMenus() {
  $('start-btn').addEventListener('click', () => startGame(false));
  $('continue-btn').addEventListener('click', () => startGame(true));
  if (hasSave()) $('continue-btn').classList.remove('hidden');

  document.addEventListener('keydown', (e) => {
    if (!G.started || G.paused) return;
    if (G.uiOpen) {
      if (e.code === 'Escape' || e.code === 'KeyE') { closeTrade(); closeDialog(); }
      return;
    }
    if (e.code >= 'Digit1' && e.code <= 'Digit9') {
      G.slot = Number(e.code.slice(5)) - 1;
      updateHUD();
    }
    if (e.code === 'KeyE') interactAction();
    if (e.code === 'KeyB') toggleBuildMode();
    if (G.buildMode) {
      if (e.code === 'KeyR') rotateGhost();
      if (e.code === 'ArrowUp') cycleGhost(-1);
      if (e.code === 'ArrowDown') cycleGhost(1);
    }
  });

  document.addEventListener('mousedown', (e) => {
    if (!G.started || G.paused || G.uiOpen || e.button !== 0) return;
    if (e.target.closest && e.target.closest('.build-item')) return;   // menu clicks
    if (!G.pointerLocked && !G.testMode) return;
    if (G.buildMode) tryPlaceBuilding();
    else primaryAction();
  });

  document.addEventListener('pointerlockchange', () => {
    if (!G.started || G.testMode) return;
    const locked = document.pointerLockElement === G.renderer.domElement;
    if (!locked && !G.uiOpen) showPause(true);
    else if (locked) showPause(false);
  });

  G.closeUi = () => { if (G.started && !G.testMode) requestLock(); };

  $('resume-btn').addEventListener('click', () => { showPause(false); requestLock(); });
  $('save-btn').addEventListener('click', () => { saveGame(); });
  $('export-btn').addEventListener('click', exportSave);
  $('import-btn').addEventListener('click', () => $('import-file').click());
  $('import-file').addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) importSave(e.target.files[0]);
  });
  $('newgame-btn').addEventListener('click', () => {
    if (confirm('Abandon Ashenford and start anew? Your save will be erased.')) {
      clearSave();
      location.reload();
    }
  });
  $('victory-close').addEventListener('click', () => {
    $('victory').classList.add('hidden');
    G.uiOpen = false;
    G.closeUi();
  });
}

function showPause(show) {
  G.paused = show;
  $('pause-menu').classList.toggle('hidden', !show);
}

// ---------- time ----------
function advanceTime(dt) {
  G.hour += (dt / DAY_LENGTH) * 24;
  if (G.hour >= 24) {
    G.hour -= 24;
    G.day++;
    dailyTick();
  }
}

function dailyTick() {
  farmingDailyTick();
  villagersDailyTick();
  economyDailyTick();
  saveGame(true);   // dawn autosave
}

function doSleep() {
  G.requestSleep = false;
  const p = G.player;
  const hours = G.hour < 5 ? 6 - G.hour : 24 - G.hour + 6;
  growCrops(hours / 24);
  if (G.hour >= 5) { G.day++; dailyTick(); }
  G.hour = 6;
  p.energy = 100;
  p.hunger = Math.max(0, p.hunger - 16);
  p.health = Math.min(100, p.health + 25);
  p.stamina = 100;
  notify('🌅 You wake rested at dawn.');
  updateHUD();
}

// ---------- loop ----------
let last = performance.now();
let hudT = 0;

function loop() {
  requestAnimationFrame(loop);
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (!G.started) {
    if (worldReady) G.renderer.render(G.scene, G.camera);
    return;
  }
  if (G.paused) return;

  if (G.requestSleep) doSleep();
  advanceTime(dt);
  updatePlayer(dt);
  updateActions();
  updateBuildMode();
  updateFarming(dt);
  updateVillagers(dt);
  updateAnims(dt);
  updateSpinners(dt);
  tickCooldown(dt);
  updateSky();
  updateWater(now / 1000);

  hudT += dt;
  if (hudT > 0.25) { hudT = 0; updateHUD(); }

  G.renderer.render(G.scene, G.camera);
}

// ---------- boot ----------
G.testMode = new URLSearchParams(location.search).has('test');
initThree();
initPlayer();
initHUD();
wireMenus();
if (G.testMode) {
  window.GAME = G;
  window.GAME_START = (fromSave) => startGame(!!fromSave);
  window.GAME_HOVER = () => { const h = getHovered(); return h ? h.kind : null; };
  window.GAME_INTERACT = interactAction;
  window.GAME_USE = primaryAction;
  window.GAME_SPAWN = (b) => { G.buildings.push(b); spawnBuilding(b); applyEffects(); };
  window.GAME_ARRIVE = villagerArrives;
  window.GAME_TICK = dailyTick;
  window.GAME_SAVE = () => saveGame(true);
  window.GAME_TILL = (x, z, crop, progress) => {
    const plot = tillPlot(x, z);
    if (crop) { plot.crop = crop; plot.progress = progress || 0; refreshCropMesh(plot); }
  };
}
loop();
