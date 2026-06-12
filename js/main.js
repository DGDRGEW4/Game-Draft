// Boot, game loop, time-of-day, daily tick orchestration.
import * as THREE from 'three';
import { G, DAY_LENGTH } from './state.js';
import { initWorld, updateSky, updateWater } from './world.js';
import { initPlayer, updatePlayer, requestLock } from './player.js';
import { initHUD, updateHUD, notify } from './ui.js';
import { updateActions, primaryAction, interactAction, updateAnims, tickCooldown, getHovered } from './actions.js';
import { updateFarming, farmingDailyTick } from './farming.js';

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

function startGame() {
  $('start-screen').classList.add('hidden');
  $('hud').classList.remove('hidden');
  G.started = true;
  G.paused = false;
  requestLock();
  notify('Welcome to Ashenford. The village lies in ruins — rebuild it.');
}

function wireMenus() {
  $('start-btn').addEventListener('click', startGame);

  document.addEventListener('keydown', (e) => {
    if (!G.started || G.paused) return;
    if (e.code >= 'Digit1' && e.code <= 'Digit9') {
      G.slot = Number(e.code.slice(5)) - 1;
      updateHUD();
    }
    if (e.code === 'KeyE') interactAction();
  });

  document.addEventListener('mousedown', (e) => {
    if (!G.started || G.paused || e.button !== 0) return;
    if (!G.pointerLocked && !G.testMode) return;
    primaryAction();
  });

  document.addEventListener('pointerlockchange', () => {
    if (!G.started || G.testMode) return;
    const locked = document.pointerLockElement === G.renderer.domElement;
    if (!locked) showPause(true);
    else showPause(false);
  });

  $('resume-btn').addEventListener('click', () => { showPause(false); requestLock(); });
}

function showPause(show) {
  G.paused = show;
  $('pause-menu').classList.toggle('hidden', !show);
}

// ---------- time ----------
function advanceTime(dt) {
  const prevHour = G.hour;
  G.hour += (dt / DAY_LENGTH) * 24;
  if (G.hour >= 24) {
    G.hour -= 24;
    G.day++;
    dailyTick();
  }
  // dawn event hook (6:00)
  if (prevHour < 6 && G.hour >= 6) onDawn();
}

function dailyTick() {
  farmingDailyTick();
}
function onDawn() {}

// ---------- loop ----------
let last = performance.now();
let hudT = 0;

function loop() {
  requestAnimationFrame(loop);
  const now = performance.now();
  let dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (!G.started) { G.renderer.render(G.scene, G.camera); return; }
  if (G.paused) return;

  advanceTime(dt);
  updatePlayer(dt);
  updateActions();
  updateFarming(dt);
  updateAnims(dt);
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
initWorld();
initPlayer();
initHUD();
wireMenus();
updateSky();
updateHUD();
if (G.testMode) {
  window.GAME = G;
  window.GAME_START = startGame;
  window.GAME_HOVER = () => { const h = getHovered(); return h ? h.kind : null; };
  window.GAME_INTERACT = interactAction;
  window.GAME_USE = primaryAction;
}
loop();
