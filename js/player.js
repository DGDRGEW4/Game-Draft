// First-person controller: pointer lock, WASD + sprint + jump, survival drains.
import * as THREE from 'three';
import { G, clamp, WORLD_SIZE, WATER_Y } from './state.js';
import { groundHeight } from './world.js';
import { notify, HOTBAR } from './ui.js';

export const keys = {};
const EYE = 1.65;
const WALK = 5.2, SPRINT = 8.6, JUMP = 6.5, GRAV = 18;

let toolGroup = null, swingT = 1;

export function initPlayer() {
  const el = G.renderer.domElement;
  document.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    keys[e.code] = true;
  });
  document.addEventListener('keyup', (e) => { keys[e.code] = false; });

  document.addEventListener('mousemove', (e) => {
    if (!G.pointerLocked && !G.testMode) return;
    if (G.paused) return;
    const p = G.player;
    p.yaw -= e.movementX * 0.0023;
    p.pitch = clamp(p.pitch - e.movementY * 0.0023, -1.45, 1.45);
  });

  document.addEventListener('pointerlockchange', () => {
    G.pointerLocked = document.pointerLockElement === el;
  });
  document.addEventListener('pointerlockerror', () => {
    // headless / unsupported environments: play without pointer lock
    G.pointerLocked = false;
  });

  // simple first-person tool: a wooden haft + head that swaps per slot
  toolGroup = new THREE.Group();
  const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.55, 6),
    new THREE.MeshLambertMaterial({ color: 0x7a5a34 }));
  haft.rotation.z = 0.4;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.05),
    new THREE.MeshLambertMaterial({ color: 0x9a9aa2 }));
  head.position.set(-0.1, 0.26, 0);
  toolGroup.add(haft, head);
  toolGroup.userData.head = head;
  toolGroup.position.set(0.42, -0.42, -0.7);
  G.camera.add(toolGroup);
}

export function requestLock() {
  if (G.testMode) return;
  const el = G.renderer.domElement;
  if (el.requestPointerLock) {
    try { el.requestPointerLock(); } catch (_) { /* unsupported */ }
  }
}

export function swingTool() { swingT = 0; }

const TOOL_COLORS = {
  hands: null, axe: 0xb0b0b8, pick: 0x8a8a92, hoe: 0x6a5a3a,
  can: 0x7a8a9a, seedWheat: 0xd8b84a, seedCabbage: 0x6aa84f, seedHerb: 0x4a9a6a, eat: 0xc8964a,
};

export function updatePlayer(dt) {
  const p = G.player;

  // --- movement ---
  const fwd = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  const strafe = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  const wantSprint = keys.ShiftLeft || keys.ShiftRight;
  const moving = fwd !== 0 || strafe !== 0;

  let speed = WALK;
  const sprinting = wantSprint && moving && p.stamina > 1 && fwd > 0;
  if (sprinting) speed = SPRINT;
  // weakness penalties
  if (p.hunger <= 10 || p.energy <= 10) speed *= 0.6;

  const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
  // yaw=0 faces -Z
  const dx = (-sin * fwd + cos * strafe);
  const dz = (-cos * fwd - sin * strafe);
  const mlen = Math.hypot(dx, dz) || 1;
  p.vel.x = (dx / mlen) * speed * (moving ? 1 : 0);
  p.vel.z = (dz / mlen) * speed * (moving ? 1 : 0);

  // gravity & jump
  const groundY = groundHeight(p.pos.x, p.pos.z);
  if (keys.Space && p.onGround && p.stamina > 4) {
    p.vel.y = JUMP; p.onGround = false; p.stamina -= 4;
  }
  p.vel.y -= GRAV * dt;
  p.pos.x += p.vel.x * dt;
  p.pos.z += p.vel.z * dt;
  p.pos.y += p.vel.y * dt;

  // keep inside the world
  const lim = WORLD_SIZE / 2 - 6;
  p.pos.x = clamp(p.pos.x, -lim, lim);
  p.pos.z = clamp(p.pos.z, -lim, lim);

  const gy = groundHeight(p.pos.x, p.pos.z);
  if (p.pos.y <= gy) { p.pos.y = gy; p.vel.y = 0; p.onGround = true; }
  else p.onGround = false;

  // circle colliders (trees, rocks, buildings)
  for (const c of G.colliders) {
    const ddx = p.pos.x - c.x, ddz = p.pos.z - c.z;
    const d2 = ddx * ddx + ddz * ddz, rr = c.r + 0.5;
    if (d2 < rr * rr && d2 > 0.0001) {
      const d = Math.sqrt(d2);
      p.pos.x = c.x + (ddx / d) * rr;
      p.pos.z = c.z + (ddz / d) * rr;
    }
  }

  // wading slows you (river)
  if (p.pos.y < WATER_Y + 0.3) { p.pos.x -= p.vel.x * dt * 0.55; p.pos.z -= p.vel.z * dt * 0.55; }

  // --- stamina / survival ---
  if (sprinting) p.stamina = clamp(p.stamina - 9 * dt, 0, 100);
  else p.stamina = clamp(p.stamina + (moving ? 4 : 11) * dt, 0, 100);

  p.hunger = clamp(p.hunger - dt * (0.10 + (sprinting ? 0.08 : 0)), 0, 100);
  p.energy = clamp(p.energy - dt * 0.065, 0, 100);
  if (p.hunger <= 0 || p.energy <= 0) {
    p.health = clamp(p.health - dt * 1.2, 5, 100);   // you collapse but never die outright
  } else if (p.health < 100 && p.hunger > 50 && p.energy > 30) {
    p.health = clamp(p.health + dt * 0.8, 0, 100);
  }

  // --- camera ---
  const cam = G.camera;
  let bob = 0;
  if (moving && p.onGround) {
    bobT += dt * (sprinting ? 11 : 7.5);
    bob = Math.sin(bobT) * 0.05;
  }
  cam.position.set(p.pos.x, p.pos.y + EYE + bob, p.pos.z);
  cam.rotation.set(0, 0, 0);
  cam.rotateY(p.yaw);
  cam.rotateX(p.pitch);

  // --- tool view-model ---
  const slotTool = toolColorForSlot();
  toolGroup.visible = slotTool !== null;
  if (slotTool !== null) toolGroup.userData.head.material.color.setHex(slotTool);
  if (swingT < 1) {
    swingT = Math.min(1, swingT + dt * 3.5);
    const s = Math.sin(swingT * Math.PI);
    toolGroup.rotation.x = -s * 1.3;
    toolGroup.position.z = -0.7 - s * 0.15;
  } else {
    toolGroup.rotation.x = Math.sin(bobT * 0.5) * 0.02;
    toolGroup.position.z = -0.7;
  }
}

let bobT = 0;

function toolColorForSlot() {
  const c = TOOL_COLORS[HOTBAR[G.slot].tool];
  return c === null || c === undefined ? null : c;
}

export function eatBest() {
  const p = G.player;
  const order = ['bread', 'cabbage', 'herb'];
  for (const it of order) {
    if (G.inv[it] > 0) {
      G.inv[it]--;
      const def = { bread: [45, 0], cabbage: [25, 0], herb: [10, 25] }[it];
      p.hunger = clamp(p.hunger + def[0], 0, 100);
      p.health = clamp(p.health + def[1], 0, 100);
      notify(`Ate ${it} (+${def[0]} 🍞${def[1] ? ` +${def[1]} ❤` : ''})`);
      return true;
    }
  }
  notify('Nothing to eat! Grow food or buy some.');
  return false;
}
