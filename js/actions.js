// Crosshair raycasting, interaction prompts, tool use (chop, mine, till,
// plant, water, harvest, eat). Buildings/NPC interactions hook in via
// registerInteraction.
import * as THREE from 'three';
import { G, clamp, WATER_Y } from './state.js';
import { riverX, removeInteractable, removeCollider } from './world.js';
import { swingTool, eatBest } from './player.js';
import { notify, setPrompt, updateHUD, HOTBAR, itemLabel } from './ui.js';
import { snapToGrid, canTill, tillPlot, plantCrop, waterPlot, harvestPlot, isMature } from './farming.js';

const REACH = 5.5;
const _center = new THREE.Vector2(0, 0);

export const anims = [];   // { update(dt) -> false when done }

// other modules can register handlers for their interactable kinds:
// { prompt(ref) -> string|null, use(ref) (left click), interact(ref) (E) }
const handlers = {};
export function registerInteraction(kind, h) { handlers[kind] = h; }

let hovered = null;        // { kind, ... } | { kind:'ground', point } | null
let groundPoint = null;

export function getHovered() { return hovered; }
export function getGroundPoint() { return groundPoint; }

function currentTool() { return HOTBAR[G.slot].tool; }

export function updateActions() {
  // raycast from screen center
  G.raycaster.setFromCamera(_center, G.camera);
  G.raycaster.far = REACH;
  hovered = null;
  groundPoint = null;

  const hits = G.raycaster.intersectObjects(G.interactables, false);
  if (hits.length) {
    hovered = hits[0].object.userData.ref || null;
  }
  if (!hovered && G.terrainMesh) {
    const ghits = G.raycaster.intersectObject(G.terrainMesh, false);
    if (ghits.length) {
      groundPoint = ghits[0].point;
      hovered = { kind: 'ground', point: groundPoint };
    }
  }

  setPrompt(promptFor());
}

function promptFor() {
  if (G.buildMode) return null;   // build module owns the prompt
  const tool = currentTool();
  const h = hovered;
  const lines = [];

  if (h) {
    if (h.kind === 'tree') lines.push(tool === 'axe' ? `🪓 Chop tree (${h.tree.hp} hits)` : 'A sturdy tree — equip the Axe [2]');
    else if (h.kind === 'rock') lines.push(tool === 'pick' ? `⛏ Mine stone (${h.rock.hp} hits)` : 'A boulder — equip the Pick [3]');
    else if (h.kind === 'plot') {
      const plot = h.plot;
      if (!plot.crop) {
        if (tool.startsWith('seed')) lines.push('🌱 Click to plant ' + tool.replace('seed', '').toLowerCase());
        else lines.push('Tilled soil — choose seeds [6–8]');
      } else if (isMature(plot)) lines.push('🌾 [E] Harvest');
      else {
        lines.push(plot.watered ? '🌱 Growing… (watered)' : '🌱 Needs water — use the Can [5]');
      }
    } else if (handlers[h.kind] && handlers[h.kind].prompt) {
      const t = handlers[h.kind].prompt(h);
      if (t) lines.push(t);
    } else if (h.kind === 'ground') {
      if (tool === 'hoe') {
        const x = snapToGrid(h.point.x), z = snapToGrid(h.point.z);
        lines.push(canTill(x, z) ? '🦯 Click to till soil' : 'Cannot till here (too steep or blocked)');
      }
    }
  }
  // contextual extras
  if (tool === 'can' && G.can.water < G.can.max && playerNearWater()) lines.push('💧 [E] Refill watering can');
  if (tool === 'eat') lines.push('🍽 Click to eat');
  return lines.length ? lines.join('\n') : null;
}

function playerNearWater() {
  const p = G.player.pos;
  if (Math.abs(p.x - riverX(p.z)) < 14 && p.y < WATER_Y + 4) return true;
  // wells count too
  return G.buildings.some((b) => b.done && b.type === 'well' && Math.hypot(p.x - b.x, p.z - b.z) < 6);
}

function spendStamina(cost) {
  if (G.player.stamina < cost) { notify('Too exhausted — catch your breath.'); return false; }
  G.player.stamina -= cost;
  G.player.energy = clamp(G.player.energy - cost * 0.08, 0, 100);
  return true;
}

// ---------- left click: use tool ----------
let cooldown = 0;
export function tickCooldown(dt) { if (cooldown > 0) cooldown -= dt; }

export function primaryAction() {
  if (cooldown > 0) return;
  cooldown = 0.32;
  const tool = currentTool();
  swingTool();

  const h = hovered;
  if (tool === 'eat') { eatBest(); updateHUD(); return; }

  if (h && h.kind === 'tree' && tool === 'axe') return chopHit(h.tree);
  if (h && h.kind === 'rock' && tool === 'pick') return mineHit(h.rock);
  if (h && h.kind === 'plot') {
    const plot = h.plot;
    if (!plot.crop && tool.startsWith('seed')) {
      plantCrop(plot, tool.replace('seed', '').toLowerCase());
      updateHUD(); return;
    }
    if (plot.crop && !isMature(plot) && tool === 'can') { waterPlot(plot); updateHUD(); return; }
    if (!plot.crop && tool === 'can') { waterPlot(plot); updateHUD(); return; }
    if (isMature(plot)) { harvestPlot(plot); updateHUD(); return; }
  }
  if (h && h.kind === 'ground' && tool === 'hoe') {
    const x = snapToGrid(h.point.x), z = snapToGrid(h.point.z);
    if (canTill(x, z)) {
      if (!spendStamina(5)) return;
      tillPlot(x, z);
      notify('Tilled a soil plot.');
      updateHUD();
    }
    return;
  }
  if (tool === 'can' && playerNearWater() && G.can.water < G.can.max) { refillCan(); return; }
  // delegate to registered handlers (build mode, etc.)
  if (h && handlers[h.kind] && handlers[h.kind].use) handlers[h.kind].use(h);
}

// ---------- E: interact ----------
export function interactAction() {
  const h = hovered;
  if (currentTool() === 'can' && playerNearWater() && G.can.water < G.can.max) { refillCan(); return; }
  if (h && h.kind === 'plot' && isMature(h.plot)) { harvestPlot(h.plot); updateHUD(); return; }
  if (h && handlers[h.kind] && handlers[h.kind].interact) { handlers[h.kind].interact(h); return; }
}

function refillCan() {
  G.can.water = G.can.max;
  notify('💧 Watering can refilled.');
  updateHUD();
}

// ---------- chopping & mining ----------
function chopHit(tree) {
  if (!tree.alive) return;
  if (!spendStamina(4)) return;
  tree.hp -= G.toolTier || 1;
  shake(tree.mesh);
  if (tree.hp <= 0) {
    tree.alive = false;
    G.choppedIds.push(tree.id);
    removeInteractable(tree.mesh.userData.trunk);
    removeCollider(tree.x, tree.z);
    const wood = 3 + Math.floor(Math.random() * 3);
    // falling animation, then despawn
    let t = 0;
    const dir = Math.random() * Math.PI * 2;
    anims.push((dt) => {
      t += dt;
      const k = Math.min(1, t / 1.2);
      tree.mesh.rotation.x = Math.cos(dir) * k * k * 1.5;
      tree.mesh.rotation.z = Math.sin(dir) * k * k * 1.5;
      if (t > 1.8) { G.scene.remove(tree.mesh); return false; }
      return true;
    });
    G.inv.wood += wood;
    notify(`+${wood} ${itemLabel('wood')}`);
    updateHUD();
  }
}

function mineHit(rock) {
  if (!rock.alive) return;
  if (!spendStamina(5)) return;
  rock.hp -= G.toolTier || 1;
  shake(rock.mesh);
  rock.mesh.scale.multiplyScalar(0.93);
  if (rock.hp <= 0) {
    rock.alive = false;
    G.minedIds.push(rock.id);
    removeInteractable(rock.mesh);
    removeCollider(rock.x, rock.z);
    G.scene.remove(rock.mesh);
    const stone = 2 + Math.floor(Math.random() * 3);
    G.inv.stone += stone;
    notify(`+${stone} ${itemLabel('stone')}`);
    updateHUD();
  }
}

function shake(mesh) {
  const ox = mesh.position.x, oz = mesh.position.z;
  let t = 0;
  anims.push((dt) => {
    t += dt;
    if (t > 0.22) { mesh.position.x = ox; mesh.position.z = oz; return false; }
    mesh.position.x = ox + Math.sin(t * 70) * 0.05;
    mesh.position.z = oz + Math.cos(t * 55) * 0.05;
    return true;
  });
}

export function updateAnims(dt) {
  for (let i = anims.length - 1; i >= 0; i--) {
    if (!anims[i](dt)) anims.splice(i, 1);
  }
}
