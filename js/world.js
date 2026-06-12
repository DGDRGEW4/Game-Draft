// Terrain, river, sky/day-night, forest and rocks.
import * as THREE from 'three';
import { G, rng, uid, WORLD_SIZE, VILLAGE, WATER_Y, lerp, smoothstep, clamp, seasonOf } from './state.js';

// ---------- height field ----------
// Deterministic value noise so terrain regenerates identically from the seed.
let hashSeed = 1;
function hash2(ix, iz) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(hashSeed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sz);
}
function fbm(x, z) {
  return vnoise(x * 0.008, z * 0.008) * 0.6 +
         vnoise(x * 0.025, z * 0.025) * 0.3 +
         vnoise(x * 0.08, z * 0.08) * 0.1;
}

export function riverX(z) { return -85 + 40 * Math.sin(z * 0.009) + 14 * Math.sin(z * 0.031); }

export function terrainHeight(x, z) {
  let h = 2.5 + fbm(x, z) * 14;
  // hills rise away from the river valley toward the map edges
  h += smoothstep(120, 280, Math.hypot(x, z)) * 10;
  // carve the river
  const d = Math.abs(x - riverX(z));
  h = lerp(h, -2.6, smoothstep(34, 7, d));
  // flatten the village plateau
  const dv = Math.hypot(x - VILLAGE.x, z - VILLAGE.z);
  h = lerp(h, 4.2, smoothstep(VILLAGE.r + 25, VILLAGE.r - 20, dv) * 0.92);
  return h;
}

// Ground the player/NPCs stand on: terrain, plus walkable platforms (bridge).
export function groundHeight(x, z) {
  let h = terrainHeight(x, z);
  for (const w of G.walkables) {
    if (x >= w.minX && x <= w.maxX && z >= w.minZ && z <= w.maxZ && w.y > h) h = w.y;
  }
  return h;
}

export function terrainSlopeOk(x, z, half, maxDiff) {
  const hs = [
    terrainHeight(x - half, z - half), terrainHeight(x + half, z - half),
    terrainHeight(x - half, z + half), terrainHeight(x + half, z + half),
    terrainHeight(x, z),
  ];
  return Math.max(...hs) - Math.min(...hs) <= maxDiff && Math.min(...hs) > WATER_Y + 0.4;
}

// ---------- materials ----------
export const MAT = {};
function initMaterials() {
  const lam = (color, opts = {}) => new THREE.MeshLambertMaterial({ color, ...opts });
  MAT.trunk = lam(0x6b4a2a);
  MAT.leaf = lam(0x3e7a33);
  MAT.leafDark = lam(0x2f6128);
  MAT.rock = lam(0x8a8a86);
  MAT.soil = lam(0x5a4128);
  MAT.soilWet = lam(0x3e2c1a);
  MAT.plank = lam(0x8a6a40);
  MAT.plankDark = lam(0x6a4d2c);
  MAT.wall = lam(0xc8b89a);
  MAT.wallRuin = lam(0x9a8a72);
  MAT.roof = lam(0x9a4a32);
  MAT.thatch = lam(0xb89a52);
  MAT.stoneWall = lam(0x9a9a94);
  MAT.charred = lam(0x2e2a26);
  MAT.ghostOk = new THREE.MeshLambertMaterial({ color: 0x44cc44, transparent: true, opacity: 0.45 });
  MAT.ghostBad = new THREE.MeshLambertMaterial({ color: 0xcc3333, transparent: true, opacity: 0.45 });
}

// ---------- sky / lighting ----------
const sky = {};
// keyframes: [hour, skyColor, fogColor, sunIntensity, ambient]
const SKY_KEYS = [
  [0,   0x0a0e1e, 0x0a0e1a, 0.00, 0.16],
  [4.5, 0x0a0e1e, 0x0a0e1a, 0.00, 0.16],
  [6,   0xd88a4a, 0xc89a6a, 0.25, 0.35],
  [8,   0x8ec8e8, 0xbad4dc, 0.95, 0.55],
  [16,  0x86c2e6, 0xb8d2da, 0.95, 0.55],
  [19,  0xe89050, 0xd8a070, 0.35, 0.40],
  [20.5, 0x1a2038, 0x141a2e, 0.00, 0.18],
  [24,  0x0a0e1e, 0x0a0e1a, 0.00, 0.16],
];
const _c1 = new THREE.Color(), _c2 = new THREE.Color();

function skyLerp(h) {
  let a = SKY_KEYS[0], b = SKY_KEYS[SKY_KEYS.length - 1];
  for (let i = 0; i < SKY_KEYS.length - 1; i++) {
    if (h >= SKY_KEYS[i][0] && h <= SKY_KEYS[i + 1][0]) { a = SKY_KEYS[i]; b = SKY_KEYS[i + 1]; break; }
  }
  const t = b[0] === a[0] ? 0 : (h - a[0]) / (b[0] - a[0]);
  return {
    sky: _c1.setHex(a[1]).lerp(_c2.setHex(b[1]), t).clone(),
    fog: _c1.setHex(a[2]).lerp(_c2.setHex(b[2]), t).clone(),
    sun: lerp(a[3], b[3], t),
    amb: lerp(a[4], b[4], t),
  };
}

function initSky() {
  sky.sun = new THREE.DirectionalLight(0xfff2dc, 1);
  sky.sun.castShadow = true;
  sky.sun.shadow.mapSize.set(2048, 2048);
  const sc = sky.sun.shadow.camera;
  sc.near = 10; sc.far = 500;
  sc.left = -120; sc.right = 120; sc.top = 120; sc.bottom = -120;
  sky.sun.shadow.bias = -0.0008;
  G.scene.add(sky.sun, sky.sun.target);

  sky.moon = new THREE.DirectionalLight(0x8aa0cc, 0.18);
  G.scene.add(sky.moon, sky.moon.target);

  sky.hemi = new THREE.HemisphereLight(0xcde2ff, 0x5a4a32, 0.5);
  G.scene.add(sky.hemi);

  sky.sunBall = new THREE.Mesh(new THREE.SphereGeometry(14, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xffe9a8, fog: false }));
  sky.moonBall = new THREE.Mesh(new THREE.SphereGeometry(9, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xdde6f5, fog: false }));
  G.scene.add(sky.sunBall, sky.moonBall);

  // stars
  const starGeo = new THREE.BufferGeometry();
  const n = 500, pos = new Float32Array(n * 3);
  const r = rng(G.seed + 77);
  for (let i = 0; i < n; i++) {
    const th = r() * Math.PI * 2, ph = Math.acos(r() * 0.95);
    const R = 470;
    pos[i * 3] = R * Math.sin(ph) * Math.cos(th);
    pos[i * 3 + 1] = R * Math.cos(ph);
    pos[i * 3 + 2] = R * Math.sin(ph) * Math.sin(th);
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sky.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, transparent: true, opacity: 0, fog: false, sizeAttenuation: false });
  sky.stars = new THREE.Points(starGeo, sky.starMat);
  G.scene.add(sky.stars);

  G.scene.fog = new THREE.Fog(0xbad4dc, 90, 480);
}

export function updateSky() {
  const h = G.hour;
  const k = skyLerp(h);
  G.renderer.setClearColor(k.sky);
  G.scene.fog.color.copy(k.fog);
  // fog closes in at night
  const night = 1 - clamp(k.sun / 0.5, 0, 1);
  G.scene.fog.near = lerp(90, 40, night);
  G.scene.fog.far = lerp(480, 260, night);

  const p = G.player.pos;
  // sun arc: rises 6h, sets 20h
  const sunA = ((h - 6) / 14) * Math.PI;
  const se = Math.sin(sunA), sc = Math.cos(sunA);
  sky.sun.position.set(p.x - sc * 220, se * 220, p.z + 60);
  sky.sun.target.position.set(p.x, 0, p.z);
  sky.sun.intensity = k.sun;
  sky.sun.castShadow = k.sun > 0.05;
  sky.sunBall.position.set(p.x - sc * 430, se * 430, p.z + 110);
  sky.sunBall.visible = se > -0.05;

  // moon arc: rises 20h, sets 6h
  const mh = (h + 4) % 24;   // 20h -> 0
  const moonA = (mh / 10) * Math.PI;
  const me = Math.sin(moonA), mc = Math.cos(moonA);
  sky.moon.position.set(p.x + mc * 220, me * 220, p.z - 60);
  sky.moon.target.position.set(p.x, 0, p.z);
  sky.moon.intensity = me > 0 ? 0.14 : 0;
  sky.moonBall.position.set(p.x + mc * 430, me * 430, p.z - 110);
  sky.moonBall.visible = me > -0.05;

  sky.hemi.intensity = k.amb;
  sky.starMat.opacity = night * 0.9;
  sky.stars.position.set(p.x, 0, p.z);
}

// ---------- terrain mesh ----------
function buildTerrain() {
  const segs = 160, size = WORLD_SIZE;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const grass = new THREE.Color(0x5d9141), grassDry = new THREE.Color(0x7d9a48);
  const sand = new THREE.Color(0xb0a070), rock = new THREE.Color(0x8a887e);
  const dirt = new THREE.Color(0x7a6a48);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);
    // color by height + noise variation
    const v = vnoise(x * 0.05 + 31, z * 0.05 + 7);
    c.copy(grass).lerp(grassDry, v);
    if (h < 1.6) c.lerp(sand, smoothstep(1.6, 0.2, h));            // river banks
    if (h > 13) c.lerp(rock, smoothstep(13, 20, h));                // high hills
    const dv = Math.hypot(x - VILLAGE.x, z - VILLAGE.z);
    if (dv < VILLAGE.r) c.lerp(dirt, smoothstep(VILLAGE.r, 10, dv) * 0.45);  // trodden village ground
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  G.scene.add(mesh);
  G.terrainMesh = mesh;

  // water
  const wgeo = new THREE.PlaneGeometry(size, size, 40, 40);
  wgeo.rotateX(-Math.PI / 2);
  sky.waterGeo = wgeo;
  const wmat = new THREE.MeshLambertMaterial({ color: 0x3a6e9a, transparent: true, opacity: 0.82 });
  const water = new THREE.Mesh(wgeo, wmat);
  water.position.y = WATER_Y;
  G.scene.add(water);
}

export function updateWater(t) {
  const pos = sky.waterGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, Math.sin(t * 1.4 + x * 0.12 + z * 0.09) * 0.12);
  }
  pos.needsUpdate = true;
}

// ---------- trees & rocks ----------
export function makeTreeMesh(r) {
  const g = new THREE.Group();
  const scale = 0.8 + r() * 0.7;
  const trunkH = 2.6 * scale;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * scale, 0.42 * scale, trunkH, 6), MAT.trunk);
  trunk.position.y = trunkH / 2;
  trunk.castShadow = true;
  g.add(trunk);
  const layers = 2 + Math.floor(r() * 2);
  for (let i = 0; i < layers; i++) {
    const rad = (2.1 - i * 0.55) * scale;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(rad, 2.3 * scale, 7), i % 2 ? MAT.leafDark : MAT.leaf);
    cone.position.y = trunkH + i * 1.5 * scale;
    cone.castShadow = true;
    g.add(cone);
  }
  g.userData.trunk = trunk;
  return g;
}

function makeRockMesh(r) {
  const scale = 0.8 + r() * 1.1;
  const geo = new THREE.DodecahedronGeometry(scale, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, pos.getX(i) * (0.8 + r() * 0.5), pos.getY(i) * (0.55 + r() * 0.3), pos.getZ(i) * (0.8 + r() * 0.5));
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, MAT.rock);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function scatterTreesRocks() {
  const r = rng(G.seed + 11);
  // trees: dense forest in the north-east, sparse elsewhere
  for (let i = 0; i < 900; i++) {
    const x = (r() * 2 - 1) * (WORLD_SIZE / 2 - 14);
    const z = (r() * 2 - 1) * (WORLD_SIZE / 2 - 14);
    const id = 'T' + i;
    const treeR = rng(G.seed + 500 + i);
    const h = terrainHeight(x, z);
    if (h < WATER_Y + 1) continue;
    if (Math.abs(x - riverX(z)) < 14) continue;
    const dv = Math.hypot(x - VILLAGE.x, z - VILLAGE.z);
    if (dv < VILLAGE.r - 8) continue;
    const forest = vnoise(x * 0.012 + 91, z * 0.012 + 17);
    if (forest < 0.5 && r() > 0.1) continue;
    if (G.choppedIds.includes(id)) continue;
    const mesh = makeTreeMesh(treeR);
    mesh.position.set(x, h - 0.1, z);
    mesh.rotation.y = treeR() * Math.PI * 2;
    G.scene.add(mesh);
    const tree = { id, x, z, mesh, hp: 4, alive: true };
    mesh.userData.trunk.userData.ref = { kind: 'tree', tree };
    G.trees.push(tree);
    G.interactables.push(mesh.userData.trunk);
    G.colliders.push({ x, z, r: 0.6 });
  }
  // rocks: quarry cluster on the south-west hill + scattered boulders
  const quarry = { x: -40, z: 150 };
  for (let i = 0; i < 60; i++) {
    const id = 'R' + i;
    const rockR = rng(G.seed + 900 + i);
    let x, z;
    if (i < 26) { x = quarry.x + (rockR() * 2 - 1) * 35; z = quarry.z + (rockR() * 2 - 1) * 35; }
    else { x = (rockR() * 2 - 1) * (WORLD_SIZE / 2 - 20); z = (rockR() * 2 - 1) * (WORLD_SIZE / 2 - 20); }
    const h = terrainHeight(x, z);
    if (h < WATER_Y + 0.8) continue;
    const dv = Math.hypot(x - VILLAGE.x, z - VILLAGE.z);
    if (dv < VILLAGE.r) continue;
    if (G.minedIds.includes(id)) continue;
    const mesh = makeRockMesh(rockR);
    mesh.position.set(x, h + 0.15, z);
    G.scene.add(mesh);
    const rock = { id, x, z, mesh, hp: 5, alive: true };
    mesh.userData.ref = { kind: 'rock', rock };
    G.rocks.push(rock);
    G.interactables.push(mesh);
    G.colliders.push({ x, z, r: 1.1 });
  }
}

// ---------- bridge across the ford ----------
function buildBridge() {
  const z = 6;
  const x0 = riverX(z);
  const g = new THREE.Group();
  const deckY = 2.1, len = 56, wid = 4;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(len, 0.4, wid), MAT.plank);
  deck.position.set(x0, deckY, z);
  deck.castShadow = true; deck.receiveShadow = true;
  g.add(deck);
  for (let i = -2; i <= 2; i++) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5, 0.5), MAT.plankDark);
    post.position.set(x0 + i * (len / 5), deckY - 2, z - wid / 2);
    g.add(post);
    const post2 = post.clone(); post2.position.z = z + wid / 2;
    g.add(post2);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(len / 5 + 0.2, 0.25, 0.25), MAT.plankDark);
    rail.position.set(x0 + i * (len / 5) + len / 10, deckY + 1.1, z - wid / 2);
    if (i < 2) g.add(rail);
    const rail2 = rail.clone(); rail2.position.z = z + wid / 2;
    if (i < 2) g.add(rail2);
  }
  G.scene.add(g);
  G.walkables.push({ minX: x0 - len / 2, maxX: x0 + len / 2, minZ: z - wid / 2, maxZ: z + wid / 2, y: deckY + 0.2 });
}

// small decorative tufts of grass / flowers
function scatterDetails() {
  const r = rng(G.seed + 33);
  const geo = new THREE.ConeGeometry(0.16, 0.7, 4);
  const mats = [new THREE.MeshLambertMaterial({ color: 0x6aa44a }), new THREE.MeshLambertMaterial({ color: 0x86b050 })];
  const count = 600;
  const tuft = new THREE.InstancedMesh(geo, mats[0], count);
  const m4 = new THREE.Matrix4();
  let placed = 0;
  for (let i = 0; i < count * 3 && placed < count; i++) {
    const x = (r() * 2 - 1) * 260, z = (r() * 2 - 1) * 260;
    const h = terrainHeight(x, z);
    if (h < WATER_Y + 0.6) continue;
    m4.makeRotationY(r() * Math.PI);
    m4.setPosition(x, h + 0.25, z);
    tuft.setMatrixAt(placed++, m4);
  }
  tuft.count = placed;
  tuft.instanceMatrix.needsUpdate = true;
  G.scene.add(tuft);
}

export function initWorld() {
  hashSeed = G.seed;
  initMaterials();
  initSky();
  buildTerrain();
  buildBridge();
  scatterTreesRocks();
  scatterDetails();
}

// remove a felled tree / depleted rock from the world
export function removeInteractable(mesh) {
  const i = G.interactables.indexOf(mesh);
  if (i >= 0) G.interactables.splice(i, 1);
}
export function removeCollider(x, z) {
  const i = G.colliders.findIndex((c) => c.x === x && c.z === z);
  if (i >= 0) G.colliders.splice(i, 1);
}
