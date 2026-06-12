// Soil plots, crops with growth-stage meshes, watering, harvest.
import * as THREE from 'three';
import { G, CROPS, uid, seasonOf, skillGain, DAY_LENGTH } from './state.js';
import { MAT, terrainHeight, terrainSlopeOk, removeInteractable } from './world.js';
import { notify, itemLabel } from './ui.js';

export const PLOT_SIZE = 2.4;

export function snapToGrid(v) { return Math.round(v / PLOT_SIZE) * PLOT_SIZE; }

export function plotAt(x, z) {
  return G.plots.find((p) => p.x === x && p.z === z);
}

export function canTill(x, z) {
  if (plotAt(x, z)) return false;
  if (!terrainSlopeOk(x, z, PLOT_SIZE / 2, 0.7)) return false;
  for (const c of G.colliders) {
    if (Math.hypot(x - c.x, z - c.z) < c.r + PLOT_SIZE * 0.7) return false;
  }
  return true;
}

export function tillPlot(x, z) {
  const h = terrainHeight(x, z);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(PLOT_SIZE - 0.15, 0.5, PLOT_SIZE - 0.15), MAT.soil);
  mesh.position.set(x, h + 0.1, z);
  mesh.receiveShadow = true;
  G.scene.add(mesh);
  const plot = { id: uid(), x, z, mesh, crop: null, progress: 0, watered: false, cropMesh: null };
  mesh.userData.ref = { kind: 'plot', plot };
  G.plots.push(plot);
  G.interactables.push(mesh);
  return plot;
}

// ---------- crop meshes per growth stage (0..3) ----------
function cropMesh(type, stage) {
  const g = new THREE.Group();
  const green = new THREE.MeshLambertMaterial({ color: 0x5a9a3a });
  const s = (stage + 1) / 4;
  if (type === 'wheat') {
    const mat = stage >= 3 ? new THREE.MeshLambertMaterial({ color: CROPS.wheat.color }) : green;
    for (let i = 0; i < 9; i++) {
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.9 * s, 4), mat);
      stalk.position.set(((i % 3) - 1) * 0.6, 0.45 * s, (Math.floor(i / 3) - 1) * 0.6);
      g.add(stalk);
      if (stage >= 2) {
        const head = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 4), mat);
        head.position.set(stalk.position.x, 0.9 * s + 0.12, stalk.position.z);
        g.add(head);
      }
    }
  } else if (type === 'cabbage') {
    const mat = new THREE.MeshLambertMaterial({ color: CROPS.cabbage.color });
    for (let i = 0; i < 4; i++) {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.34 * s + 0.06, 7, 5), mat);
      ball.position.set(((i % 2) - 0.5) * 1.0, 0.22 * s + 0.08, (Math.floor(i / 2) - 0.5) * 1.0);
      ball.scale.y = 0.75;
      g.add(ball);
      if (stage >= 1) {
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.3 * s, 0.2, 5), green);
        leaf.position.copy(ball.position).y += 0.18 * s;
        g.add(leaf);
      }
    }
  } else {   // herbs
    const mat = new THREE.MeshLambertMaterial({ color: CROPS.herb.color });
    const flower = new THREE.MeshLambertMaterial({ color: 0xc879d8 });
    for (let i = 0; i < 6; i++) {
      const sprig = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.7 * s + 0.1, 5), mat);
      const a = (i / 6) * Math.PI * 2;
      sprig.position.set(Math.cos(a) * 0.6, (0.35 * s) + 0.05, Math.sin(a) * 0.6);
      g.add(sprig);
      if (stage >= 3) {
        const bud = new THREE.Mesh(new THREE.SphereGeometry(0.07, 5, 4), flower);
        bud.position.set(sprig.position.x, 0.75 * s + 0.12, sprig.position.z);
        g.add(bud);
      }
    }
  }
  g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  return g;
}

export function isMature(plot) { return plot.crop && plot.progress >= CROPS[plot.crop].days; }

export function refreshCropMesh(plot) {
  if (plot.cropMesh) { G.scene.remove(plot.cropMesh); plot.cropMesh = null; }
  if (!plot.crop) return;
  const stage = Math.min(3, Math.floor((plot.progress / CROPS[plot.crop].days) * 4));
  plot.cropMesh = cropMesh(plot.crop, stage);
  plot.cropMesh.position.set(plot.x, plot.mesh.position.y + 0.25, plot.z);
  plot._stage = stage;
  G.scene.add(plot.cropMesh);
}

export function plantCrop(plot, type) {
  const def = CROPS[type];
  if (G.inv[def.seed] <= 0) { notify(`No ${itemLabel(def.seed)} left.`); return false; }
  G.inv[def.seed]--;
  plot.crop = type;
  plot.progress = 0;
  refreshCropMesh(plot);
  if (skillGain('farming', 2)) notify(`🌾 Farming reached level ${G.player.skills.farming.lvl}!`);
  return true;
}

// villager farmers carry their own water
export function waterPlotFree(plot) {
  plot.watered = true;
  plot.mesh.material = MAT.soilWet;
}

export function waterPlot(plot) {
  if (G.can.water <= 0) { notify('Watering can is empty — refill at the river or a well.'); return false; }
  if (plot.watered) return false;
  G.can.water--;
  plot.watered = true;
  plot.mesh.material = MAT.soilWet;
  if (skillGain('farming', 1)) notify(`🌾 Farming reached level ${G.player.skills.farming.lvl}!`);
  return true;
}

export function harvestPlot(plot) {
  const def = CROPS[plot.crop];
  const lvl = G.player.skills.farming.lvl;
  const mult = 1 + (lvl - 1) * 0.15;
  const n = Math.round((def.yield[0] + Math.random() * (def.yield[1] - def.yield[0])) * mult);
  const seeds = def.seedBack[0] + Math.floor(Math.random() * (def.seedBack[1] - def.seedBack[0] + 1));
  G.inv[def.item] += n;
  G.inv[def.seed] += seeds;
  notify(`Harvested ${n} ${itemLabel(def.item)} (+${seeds} seeds)`);
  plot.crop = null;
  plot.progress = 0;
  refreshCropMesh(plot);
  if (skillGain('farming', 4)) notify(`🌾 Farming reached level ${G.player.skills.farming.lvl}!`);
}

// continuous growth — crops visibly change stage as days pass
export function updateFarming(dt) {
  growCrops(dt / DAY_LENGTH);
}

// also used to fast-forward growth while the player sleeps
export function growCrops(dtDays) {
  const season = seasonOf(G.day);
  const seasonMult = season === 'Winter' ? 0.15 : season === 'Autumn' ? 0.8 : 1;
  for (const plot of G.plots) {
    if (!plot.crop) continue;
    const rate = (plot.watered ? 1 : 0.4) * seasonMult;
    plot.progress += dtDays * rate;
    const stage = Math.min(3, Math.floor((plot.progress / CROPS[plot.crop].days) * 4));
    if (stage !== plot._stage) refreshCropMesh(plot);
  }
}

// dawn: soil dries out
export function farmingDailyTick() {
  for (const plot of G.plots) {
    if (plot.watered) { plot.watered = false; plot.mesh.material = MAT.soil; }
  }
}

// rebuild plot meshes from saved data
export function initFarming() {
  for (const data of G.pendingPlots || []) {
    const plot = tillPlot(data.x, data.z);
    plot.crop = data.crop;
    plot.progress = data.progress || 0;
    plot.watered = !!data.watered;
    if (plot.watered) plot.mesh.material = MAT.soilWet;
    refreshCropMesh(plot);
  }
  G.pendingPlots = null;
}

export function removePlot(plot) {
  G.scene.remove(plot.mesh);
  if (plot.cropMesh) G.scene.remove(plot.cropMesh);
  removeInteractable(plot.mesh);
  G.plots.splice(G.plots.indexOf(plot), 1);
}
