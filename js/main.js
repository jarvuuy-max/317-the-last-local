// 3:17 — The Last Local · main engine
// First-person psychological horror. Three.js r160, procedural everything.
import * as THREE from 'three';
import { STORY } from './story.js';
import { GameAudio } from './audio.js';
import { makeTextures } from './textures.js';
import { createSignalman } from './entity.js';
import { UI } from './ui.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const dist2D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

const SAVE_KEY = 'lastlocal.save.v1';
const LS = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  remove(k) { try { localStorage.removeItem(k); } catch (e) {} },
};
const DIFF = {
  story:    { chase: 3.1, patrol: 1.4, detect: 0.75, batteryDrain: 0.28, sanityDrain: 0.6, label: 'Story' },
  standard: { chase: 3.75, patrol: 1.7, detect: 1.0, batteryDrain: 0.42, sanityDrain: 1.0, label: 'Standard' },
  nightmare:{ chase: 4.35, patrol: 2.0, detect: 1.3, batteryDrain: 0.6, sanityDrain: 1.45, label: 'Nightmare' },
};

// ---------------------------------------------------------------- state
const G = {
  mode: 'loading', // title | intro | playing | paused | document | gameover | ending
  stage: 0, difficulty: 'standard',
  pages: new Set(), flags: {},
  sanity: 100, battery: 100, stamina: 100,
  torchOn: true, crouching: false, hiding: false, sprintToggle: false,
  playSeconds: 0, deaths: 0, startedAt: 0,
  settings: null, quality: 'medium',
  leverSeq: [], trainState: 'away', // away | arriving | arrived
  powerOn: false, entityActive: false, finalChase: false,
  checkpoint: null,
};
const player = {
  pos: new THREE.Vector3(-7, 0, 5.4), yaw: -1.05, pitch: 0,
  vel: new THREE.Vector3(), eyeH: 1.66, bobT: 0, stepAcc: 0, moving: false, running: false,
};
const keys = {};
const PAGE_SPOTS = [ // page id -> position (collection order ≈ story order)
  [1, -20, 0.62, 4.6],      // platform bench west
  [2, -13.5, 0.62, -10.9],  // waiting room bench
  [3, -23.5, 1.2, -6.5],    // booking counter
  [4, -32.2, 1.12, -8],     // toilets block (lever hint page, before cabin)
  [5, 1.8, 0.86, -8.6],     // office desk
  [6, 14, 1.15, -8],        // godown crates
  [7, -14.6, 1.12, -4.2],   // on the stove (near burn choice)
  [8, 25.2, 0.86, -8.8],    // signal cabin table (last, hardest)
];

let renderer, scene, camera, clock, tex, audio, ui, signalman;
let colliders = [], interactables = [], doors = [], pickups = [], lamps = [], flickerLights = [];
let torch, torchTarget, rain, rainPos, train, trainLight, steam;
let entity = { state: 'dormant', pos: new THREE.Vector3(26, 0, 3), target: null, lastKnown: null, loseT: 0, speed01: 0, waypointI: 0, scriptedT: 0, stepAcc: 0 };
const WAYPOINTS = [
  [26, 3], [14, 5], [2, 4], [-11, 4], [-24, 4], [-30, 6], [-16, 7], [-4, 7],
  [8, 7], [20, 6], [30, 6], [14, -0.5], [-11, -0.5], [1, -0.5], [-24, -0.5],
].map(([x, z]) => new THREE.Vector3(x, 0, z));

// ---------------------------------------------------------------- boot
init().catch((e) => { console.error(e); showNoGL(); });

async function init() {
  audio = new GameAudio();
  ui = new UI({
    onNewGame: (d) => startNewGame(d),
    onContinue: () => continueGame(),
    onResume: () => resumeGame(),
    onRestartCheckpoint: () => retryCheckpoint(),
    onQuitToTitle: () => quitToTitle(),
    onSettingsChanged: (s) => applySettings(s),
    onInteract: () => tryInteract(),
    onFlashlight: () => toggleTorch(),
    onCrouch: () => { G.crouching = !G.crouching; },
    onSprintToggle: () => { G.sprintToggle = !G.sprintToggle; },
    onPause: () => pauseGame(),
    onCloseDocument: () => closeDocument(),
  });
  G.settings = ui.readSettings();
  audio.onCaption = (t) => { if (G.settings.subtitles) ui.subtitle(t, 3200); };
  $('howto-body').innerHTML = (STORY.howToPlay || []).map((s) => `<p>${s}</p>`).join('');
  $('credits-body').innerHTML = (STORY.credits || []).map((s) => `<p>${s}</p>`).join('');

  setupRenderer();
  tex = makeTextures(THREE);
  buildWorld();
  signalman = createSignalman(THREE);
  signalman.group.position.copy(entity.pos);
  scene.add(signalman.group);
  buildTrain();
  setupRain();
  setupInput();
  applySettings(G.settings, true);
  ui.setContinueEnabled(!!loadSave());
  setLoading(100);
  await new Promise((r) => setTimeout(r, 350));
  G.mode = 'title';
  ui.showScreen('title');
  clock = new THREE.Clock();
  renderer.setAnimationLoop(tick);
  window.__lastLocal = { G, player, entity, teleport: (x, z, yaw) => { player.pos.set(x, 0, z); if (yaw !== undefined) player.yaw = yaw; },
    setStage: (n) => setStage(n), giveAll: () => { for (let i = 1; i <= 8; i++) G.pages.add(i); refreshPages(); } };
}

function showNoGL() {
  $('screen-loading')?.classList.add('hidden');
  $('screen-nogl')?.classList.remove('hidden');
}
function setLoading(p) { const f = $('loading-fill'); if (f) f.style.width = p + '%'; }

function setupRenderer() {
  const canvas = $('game-canvas');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060a09);
  scene.fog = new THREE.FogExp2(0x0a100e, 0.026);
  camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.08, 220);
  camera.position.set(-16, 2.0, 7.5);
  resize();
  addEventListener('resize', resize);
  // moon + ambient
  scene.add(new THREE.HemisphereLight(0x33455a, 0x141a12, 0.55));
  const moon = new THREE.DirectionalLight(0x8fb0d8, 0.5);
  moon.position.set(-30, 42, 38);
  scene.add(moon);
  // flashlight
  torch = new THREE.SpotLight(0xffe2b0, 60, 34, 0.46, 0.45, 1.6);
  torch.castShadow = true;
  torch.shadow.mapSize.set(1024, 1024);
  torch.shadow.bias = -0.0004;
  torchTarget = new THREE.Object3D();
  scene.add(torch, torchTarget);
  torch.target = torchTarget;
  const fill = new THREE.PointLight(0xffd9a0, 2.2, 6, 1.8); // soft local glow
  fill.name = 'torchFill';
  scene.add(fill);
}
function resize() {
  if (!renderer) return;
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  applyQuality();
}
function applyQuality() {
  if (!renderer || !torch) return;
  const q = G.quality;
  const pr = q === 'low' ? 1 : q === 'medium' ? Math.min(devicePixelRatio, 1.5) : Math.min(devicePixelRatio, 2);
  renderer.setPixelRatio(pr);
  torch.castShadow = q !== 'low';
  const sz = q === 'high' ? 2048 : 1024;
  if (torch.shadow.mapSize.x !== sz) { torch.shadow.mapSize.set(sz, sz); if (torch.shadow.map) { torch.shadow.map.dispose(); torch.shadow.map = null; } }
  if (rain) rain.visible = q !== 'low';
}

// ---------------------------------------------------------------- world building
function mat(map, opts = {}) {
  return new THREE.MeshStandardMaterial({ map, roughness: 0.92, metalness: 0.02, ...opts });
}
function rep(texture, x, y) { const t = texture.clone(); t.needsUpdate = true; t.repeat.set(x, y); return t; }

function box(x, y, z, w, h, d, material, collide = false, parent = scene) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  if (collide) colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  return m;
}
function wall(x, z, w, d, h, material) { return box(x, h / 2, z, w, h, d, material, true); }
function cyl(x, y, z, rTop, rBot, h, material, seg = 10, parent = scene) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), material);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  parent.add(m); return m;
}
function plane(x, y, z, w, h, material, ry = 0, rx = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  m.position.set(x, y, z); m.rotation.set(rx, ry, 0); m.receiveShadow = true;
  scene.add(m); return m;
}
function sign(text, sub, x, y, z, w, ry = 0, opts = {}) {
  const t = tex.signTexture(text, sub, opts);
  const m = plane(x, y, z, w, w * 0.32, new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 }), ry);
  return m;
}

function buildWorld() {
  const M = {
    concrete: mat(rep(tex.concrete, 18, 4)),
    platform: mat(rep(tex.platformStone, 24, 4)),
    plaster: mat(rep(tex.wallPlaster, 3, 1.4)),
    green: mat(rep(tex.wallGreen, 3, 1)),
    brick: mat(rep(tex.brick, 4, 2)),
    rust: mat(tex.rustMetal, { roughness: 0.7, metalness: 0.35 }),
    corrugated: mat(rep(tex.corrugated, 10, 2), { roughness: 0.65, metalness: 0.3 }),
    wood: mat(tex.wood), woodDark: mat(tex.woodDark),
    marble: mat(rep(tex.marbleFloor, 4, 4)),
    tiles: mat(rep(tex.tiles, 3, 2)),
    ballast: mat(rep(tex.ballast, 30, 3)),
    roof: mat(rep(tex.roofTiles, 12, 3)),
    paper: mat(tex.paper),
    iron: new THREE.MeshStandardMaterial({ color: 0x2b2f2e, roughness: 0.55, metalness: 0.7 }),
    railSteel: new THREE.MeshStandardMaterial({ color: 0x9aa4a8, roughness: 0.28, metalness: 0.95 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x10130f, roughness: 1 }),
    creamPaint: new THREE.MeshStandardMaterial({ color: 0xcbbd97, roughness: 0.8 }),
    redPaint: new THREE.MeshStandardMaterial({ color: 0x6e2a1c, roughness: 0.8 }),
  };
  G.M = M;

  // ---- ground, platform, tracks
  plane(0, -1.25, 30, 260, 90, mat(rep(tex.ballast, 40, 14)), 0, -Math.PI / 2);
  plane(0, -0.02, -30, 260, 40, mat(rep(tex.concrete, 40, 8)), 0, -Math.PI / 2);
  box(0, -0.55, 3.5, 72, 1.1, 11.4, M.platform);                    // platform slab (top y=0)
  box(0, 0.015, 8.55, 72, 0.03, 0.5, M.creamPaint);                // white safety line
  box(0, 0.015, 7.9, 72, 0.03, 0.28, M.redPaint);
  for (const tz of [13.2, 20.5]) {                                 // two tracks
    box(0, -1.18, tz, 150, 0.25, 3.4, M.ballast);
    for (let x = -60; x <= 60; x += 1.1) box(x, -1.0, tz, 0.32, 0.12, 2.5, M.woodDark);
    for (const off of [-0.75, 0.75]) box(0, -0.88, tz + off, 150, 0.14, 0.09, M.railSteel);
  }
  // boundary colliders
  colliders.push({ minX: -80, maxX: 80, minZ: 9.25, maxZ: 12 });   // platform edge
  colliders.push({ minX: -36.4, maxX: -35.4, minZ: -14, maxZ: 10 });
  colliders.push({ minX: 35.4, maxX: 36.4, minZ: -14, maxZ: 10 });
  colliders.push({ minX: -80, maxX: 80, minZ: -14.2, maxZ: -13.2 });

  // ---- buildings (front wall z=-2, back z=-12, height 4.4)
  buildRoom(-34, -30.5, -12, -2, M, { doorX: -32.2, name: 'toilets' });
  buildRoom(-29, -18, -12, -2, M, { doorX: -23.5, name: 'booking', wide: 1.6 });
  buildRoom(-16, -6, -12, -2, M, { doorX: -11, name: 'waiting' });
  buildRoom(-4, 6, -12, -2, M, { doorX: 1, name: 'office' });
  buildRoom(8, 20, -12, -2, M, { doorX: 14, name: 'godown', wide: 2.4 });
  buildRoom(24, 32, -10, -2, M, { doorX: 28, name: 'cabin' });
  // roofs
  for (const [x1, x2] of [[-34, -30.5], [-29, -18], [-16, -6], [-4, 6], [8, 20], [24, 32]]) {
    const w = x2 - x1;
    const r = box((x1 + x2) / 2, 4.75, -7, w + 0.8, 0.18, 11.2, M.roof);
    r.rotation.x = 0.06;
    box((x1 + x2) / 2, 4.42, -2.05, w + 0.4, 0.28, 0.3, M.creamPaint); // cornice
  }
  // big station sign + room signs
  const bigSign = plane(-4, 5.6, -1.85, 17, 2.1, new THREE.MeshStandardMaterial({ map: tex.stationSign, roughness: 0.85 }));
  box(-4, 5.6, -2.0, 17.4, 2.4, 0.25, M.iron);
  sign('BOOKING OFFICE', 'टिकट घर', -23.5, 3.15, -1.78, 4.6);
  sign('WAITING ROOM', 'प्रतीक्षालय', -11, 3.15, -1.78, 4.6);
  sign('STATION MASTER', 'स्टेशन मास्टर', 1, 3.15, -1.78, 4.6);
  sign('PARCEL OFFICE', 'पार्सल घर', 14, 3.15, -1.78, 4.6);
  sign('SIGNAL CABIN', 'सिग्नल केबिन', 28, 3.15, -1.78, 4.2);
  sign('PLATFORM 1', 'प्लेटफ़ॉर्म १', -18, 3.0, 5.6, 3.6);
  sign('PLATFORM 1', 'प्लेटफ़ॉर्म १', 18, 3.0, 5.6, 3.6);

  // ---- canopy over platform
  const canopy = box(-3, 4.35, 2.2, 58, 0.14, 8.6, M.corrugated);
  canopy.rotation.x = -0.045;
  for (let x = -30; x <= 24; x += 6) {
    cyl(x, 2.1, 5.6, 0.09, 0.11, 4.2, M.iron, 8);
    colliders.push({ minX: x - 0.16, maxX: x + 0.16, minZ: 5.44, maxZ: 5.76 });
    box(x, 3.9, 3.4, 0.12, 0.12, 4.6, M.iron).rotation.x = 0.5;
  }
  // hanging lamps (some lit, flicker)
  for (const x of [-26, -17, -8, 1, 10, 19]) addLamp(x, 3.55, 3.2, x === -8 || x === 10);
  // station clock, stuck at 3:17
  const clockG = new THREE.Group(); clockG.position.set(-2, 3.35, 2.2); scene.add(clockG);
  cyl(0, 0.55, 0, 0.03, 0.03, 0.7, M.iron, 6, clockG);
  const clockBody = cyl(0, 0, 0, 0.52, 0.52, 0.16, M.iron, 24, clockG);
  clockBody.rotation.x = Math.PI / 2;
  for (const s of [1, -1]) {
    const f = new THREE.Mesh(new THREE.CircleGeometry(0.47, 24),
      new THREE.MeshStandardMaterial({ map: tex.clockFace, roughness: 0.6, emissive: 0x443a20, emissiveIntensity: 0.35 }));
    f.position.z = 0.085 * s; if (s < 0) f.rotation.y = Math.PI;
    clockG.add(f);
  }
  G.clockGroup = clockG;

  // ---- departure board
  box(-2.8, 1.9, -1.82, 3.4, 2.2, 0.12, M.iron);
  plane(-2.8, 1.9, -1.74, 3.2, 2.0, new THREE.MeshStandardMaterial({ map: tex.departureBoard, roughness: 0.7 }));

  furnish(M);
  buildProps(M);
  buildPickups(M);
  buildInteractables(M);
}

function buildRoom(x1, x2, z1, z2, M, { doorX, name, wide = 1.15 }) {
  const h = 4.4, t = 0.35;
  const front = M.plaster, lower = M.green;
  // front wall with door gap (two-tone: green band below 1.4)
  const seg = (a, b) => {
    if (b - a < 0.05) return;
    wall((a + b) / 2, z2, b - a, t, h, front);
    box((a + b) / 2, 0.7, z2 + 0.19, b - a, 1.4, 0.04, lower);
  };
  seg(x1, doorX - wide / 2); seg(doorX + wide / 2, x2);
  box(doorX, (h + 2.5) / 2, z2, wide, h - 2.5, t, front); // lintel
  wall((x1 + x2) / 2, z1, x2 - x1, t, h, M.brick);        // back
  wall(x1, (z1 + z2) / 2, t, z2 - z1, h, M.plaster);      // sides
  wall(x2, (z1 + z2) / 2, t, z2 - z1, h, M.plaster);
  // floor
  const floorMat = name === 'waiting' || name === 'office' ? M.marble : name === 'toilets' ? M.tiles : M.concrete;
  plane((x1 + x2) / 2, 0.02, (z1 + z2) / 2, x2 - x1, z2 - z1, floorMat, 0, -Math.PI / 2);
  // windows on front (barred, some glowing)
  const wins = [];
  for (let x = x1 + 1.8; x < x2 - 1; x += 3.4) if (Math.abs(x - doorX) > 1.6) wins.push(x);
  for (const wx of wins) {
    box(wx, 2.45, z2 + 0.1, 1.25, 1.7, 0.1, M.woodDark);
    const glow = Math.random() < 0.3;
    plane(wx, 2.45, z2 + 0.17, 1.05, 1.5, new THREE.MeshStandardMaterial({
      map: tex.windowGlow, emissive: 0xffb45e, emissiveMap: tex.windowGlow,
      emissiveIntensity: glow ? 0.85 : 0.06, roughness: 0.4 }));
    for (let i = -2; i <= 2; i++) cyl(wx + i * 0.22, 2.45, z2 + 0.22, 0.018, 0.018, 1.5, M.iron, 5);
  }
  // door
  makeDoor(doorX, z2, wide, name, M);
}

function makeDoor(x, z, wide, name, M) {
  const pivot = new THREE.Group(); pivot.position.set(x - wide / 2, 0, z); scene.add(pivot);
  const doorMat = new THREE.MeshStandardMaterial({ map: tex.doorWood, roughness: 0.85 });
  const leaf = box(wide / 2, 1.25, 0, wide, 2.5, 0.09, doorMat, false, pivot);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), M.rust);
  knob.position.set(wide - 0.16, 1.15, 0.1); pivot.add(knob);
  const collider = { minX: x - wide / 2, maxX: x + wide / 2, minZ: z - 0.22, maxZ: z + 0.22, door: true };
  colliders.push(collider);
  const door = { name, pivot, x, z, wide, open: false, angle: 0, collider,
    locked: name === 'office' ? 'iron' : name === 'cabin' ? 'electric' : null };
  doors.push(door);
  return door;
}
function doorByName(n) { return doors.find((d) => d.name === n); }

function addLamp(x, y, z, lit, color = 0xffb45e) {
  const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g);
  cyl(0, 0.45, 0, 0.02, 0.02, 0.9, G.M.iron, 5, g);
  const shade = cyl(0, 0.08, 0, 0.07, 0.3, 0.22, G.M.green, 12, g);
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0x554a33, emissive: color, emissiveIntensity: lit ? 2.4 : 0.05 });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), bulbMat);
  bulb.position.y = -0.05; g.add(bulb);
  const light = new THREE.PointLight(color, lit ? 26 : 0, 17, 1.9);
  light.position.y = -0.15; g.add(light);
  const lamp = { group: g, light, bulbMat, base: lit ? 26 : 0, x, z, flickerSeed: Math.random() * 100 };
  lamps.push(lamp); flickerLights.push(lamp);
  return lamp;
}

// ---------------------------------------------------------------- furnishing
function bench(x, z, ry, M) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
  for (let i = 0; i < 3; i++) box(0, 0.46, -0.16 + i * 0.16, 2.2, 0.06, 0.13, M.wood, false, g);
  for (let i = 0; i < 2; i++) { const b = box(0, 0.78 + i * 0.24, -0.3, 2.2, 0.13, 0.05, M.wood, false, g); b.rotation.x = -0.16; }
  for (const s of [-0.95, 0.95]) { box(s, 0.23, 0, 0.09, 0.46, 0.5, M.iron, false, g); }
  colliders.push({ minX: x - 1.15, maxX: x + 1.15, minZ: z - 0.4, maxZ: z + 0.4 });
  return g;
}
function almirah(x, z, ry, M, id) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
  box(0, 1.0, 0, 1.05, 2.0, 0.55, mat(tex.rustMetal, { color: 0x8a9a8c, roughness: 0.6, metalness: 0.4 }), false, g);
  box(-0.26, 1.0, 0.29, 0.48, 1.86, 0.03, M.iron, false, g);
  box(0.26, 1.0, 0.29, 0.48, 1.86, 0.03, M.iron, false, g);
  colliders.push({ minX: x - 0.6, maxX: x + 0.6, minZ: z - 0.42, maxZ: z + 0.42 });
  addInteract(x, z, 1.7, () => G.hiding ? 'Step out' : 'Hide inside the almirah',
    () => toggleHide(x, z, ry));
  return g;
}
function crates(x, z, n, M) {
  for (let i = 0; i < n; i++) {
    const s = rand(0.55, 0.95);
    const c = box(x + rand(-0.7, 0.7), s / 2 + (i > 2 ? 0.75 : 0), z + rand(-0.6, 0.6), s, s, s, Math.random() < 0.5 ? M.wood : M.woodDark);
    c.rotation.y = rand(-0.3, 0.3);
  }
  colliders.push({ minX: x - 1.05, maxX: x + 1.05, minZ: z - 0.95, maxZ: z + 0.95 });
}
function table(x, z, w, d, M) {
  box(x, 0.76, z, w, 0.07, d, M.woodDark);
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]])
    box(x + dx * (w / 2 - 0.08), 0.37, z + dz * (d / 2 - 0.08), 0.08, 0.74, 0.08, M.woodDark);
  colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
}

function furnish(M) {
  // platform benches + tea stall + trolley
  bench(-8, 4.6, Math.PI, M); bench(-20, 4.6, Math.PI, M); bench(6, 4.6, Math.PI, M); bench(17, 4.6, Math.PI, M);
  // tea stall
  const ts = new THREE.Group(); ts.position.set(-14.5, 0, 0.4); scene.add(ts);
  box(0, 0.55, 0, 2.6, 1.1, 1.1, M.wood, false, ts);
  box(0, 1.16, 0, 2.8, 0.07, 1.3, M.marble, false, ts);
  for (const [dx, dz] of [[-1.25, -0.5], [1.25, -0.5], [-1.25, 0.5], [1.25, 0.5]])
    cyl(dx, 1.6, dz, 0.035, 0.035, 2.1, M.woodDark, 6, ts);
  const tsRoof = box(0, 2.72, 0, 3.1, 0.08, 1.9, M.corrugated, false, ts); tsRoof.rotation.x = 0.12;
  cyl(-0.7, 1.42, 0.1, 0.24, 0.28, 0.45, M.rust, 12, ts);            // chai kettle drum
  for (let i = 0; i < 5; i++) cyl(0.3 + i * 0.17, 1.26, 0.35, 0.045, 0.035, 0.11, M.creamPaint, 8, ts);
  colliders.push({ minX: -15.95, maxX: -13.05, minZ: -0.25, maxZ: 1.05 });
  sign('RAJU TEA STALL', 'राजू चाय', -14.5, 2.35, 1.06, 2.5);
  // luggage trolley
  const tr = new THREE.Group(); tr.position.set(11, 0, 6.4); tr.rotation.y = 0.4; scene.add(tr);
  box(0, 0.5, 0, 1.9, 0.09, 1.0, M.wood, false, tr);
  for (const [dx, dz] of [[-0.8, -0.4], [0.8, -0.4], [-0.8, 0.4], [0.8, 0.4]]) {
    const w = cyl(dx, 0.26, dz, 0.26, 0.26, 0.08, M.iron, 14, tr); w.rotation.x = Math.PI / 2;
  }
  box(-0.3, 0.85, 0, 0.85, 0.55, 0.6, mat(tex.rustMetal, { color: 0x7a6a4a }), false, tr); // trunk
  box(0.55, 0.78, 0.1, 0.6, 0.42, 0.45, M.redPaint, false, tr);
  colliders.push({ minX: 9.9, maxX: 12.1, minZ: 5.7, maxZ: 7.1 });
  crates(-27, 6.8, 4, M); crates(22.5, 1.2, 3, M); crates(-31.5, 5.5, 3, M);
  // posters on walls
  for (const [t, x] of [[tex.posterA, -19.5], [tex.posterB, -5.8], [tex.posterC, 7.2], [tex.posterA, 21.5]])
    plane(x, 2.0, -1.79, 1.15, 1.6, mat(t), 0);
  // water tower silhouette (west)
  const wt = new THREE.Group(); wt.position.set(-38, 0, 6); scene.add(wt);
  for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
    const leg = cyl(dx * 0.8, 4.5, dz * 0.8, 0.14, 0.18, 9.5, M.iron, 6, wt);
    leg.rotation.z = dx * 0.045; leg.rotation.x = -dz * 0.045;
  }
  cyl(0, 10.6, 0, 3.1, 3.3, 3.4, M.rust, 18, wt);
  cyl(0, 12.9, 0, 0.2, 3.2, 1.4, M.corrugated, 18, wt);
  // foot overbridge (east, gated)
  const fob = new THREE.Group(); fob.position.set(33.5, 0, 8); scene.add(fob);
  for (let i = 0; i < 9; i++) box(0, 0.28 + i * 0.34, -i * 0.62, 2.4, 0.16, 0.66, M.iron, false, fob);
  box(0, 3.6, 7.5, 2.4, 0.2, 19, M.iron, false, fob);
  for (const s of [-1.15, 1.15]) box(s, 4.25, 7.5, 0.07, 1.1, 19, M.iron, false, fob);
  colliders.push({ minX: 32.2, maxX: 34.8, minZ: 2.2, maxZ: 3.2 });
  sign('FOOT OVER BRIDGE', 'ऊपरी पुल', 33.5, 2.9, 3.35, 2.6);
  // trees beyond tracks (dark cones) + distant signal gantry
  const treeMat = new THREE.MeshStandardMaterial({ color: 0x081009, roughness: 1 });
  for (let x = -55; x <= 55; x += rand(4, 8)) {
    const h = rand(5, 9);
    cyl(x, h / 4, rand(31, 40), 0.16, 0.3, h / 2, M.woodDark, 6);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(rand(1.8, 3), h, 8), treeMat);
    cone.position.set(x, h * 0.72, rand(31, 40)); scene.add(cone);
  }
  // signal post near cabin with red/green lamp
  cyl(24.5, 2.2, 9.8, 0.07, 0.09, 4.4, M.iron, 8);
  box(24.5, 4.15, 9.8, 0.42, 0.95, 0.3, M.iron);
  G.signalLampMat = new THREE.MeshStandardMaterial({ color: 0x220a08, emissive: 0xff2a18, emissiveIntensity: 2.2 });
  const sl = new THREE.Mesh(new THREE.CircleGeometry(0.13, 14), G.signalLampMat);
  sl.position.set(24.5, 4.38, 9.63); sl.rotation.y = Math.PI; scene.add(sl);
  const sLight = new THREE.PointLight(0xff2a18, 5, 9, 2); sLight.position.set(24.5, 4.38, 9.4); scene.add(sLight);
  G.signalLight = sLight;

  // ---- interiors
  // booking hall: counter with grille, almirah, bench
  box(-23.5, 0.55, -6.5, 7.5, 1.1, 0.7, M.wood, true);
  for (let x = -26.8; x <= -20.2; x += 0.42) cyl(x, 1.75, -6.5, 0.016, 0.016, 1.3, M.iron, 5);
  box(-23.5, 2.45, -6.5, 7.5, 0.12, 0.5, M.woodDark);
  sign('TICKETS', 'टिकट', -23.5, 2.95, -6.15, 2.2);
  almirah(-28.2, -11.3, 0, M, 'booking');
  bench(-23.5, -3.6, 0, M);
  crates(-19.2, -10.8, 3, M);
  addInteriorLight(-23.5, -7);
  // waiting room: benches, stove, almirah, poster doc
  bench(-13.5, -10.9, 0, M); bench(-8.5, -10.9, 0, M); bench(-15.2, -6, Math.PI / 2, M);
  almirah(-6.9, -11.3, 0, M, 'waiting');
  const stove = new THREE.Group(); stove.position.set(-14.6, 0, -4.2); scene.add(stove);
  cyl(0, 0.5, 0, 0.42, 0.5, 1.0, M.iron, 14, stove);
  cyl(0, 2.2, 0, 0.11, 0.11, 2.6, M.rust, 8, stove);
  G.stoveGlow = new THREE.PointLight(0xff7a2a, 3.5, 6, 2); G.stoveGlow.position.set(-14.6, 0.7, -3.7); scene.add(G.stoveGlow);
  const stoveDoor = box(0, 0.45, 0.47, 0.5, 0.55, 0.06,
    new THREE.MeshStandardMaterial({ color: 0x1a0d06, emissive: 0xff5a14, emissiveIntensity: 0.9 }), false, stove);
  G.stoveDoorMat = stoveDoor.material;
  colliders.push({ minX: -15.2, maxX: -14.0, minZ: -4.8, maxZ: -3.6 });
  addInteriorLight(-11, -7);
  // office: desk, chair, fuse box, log book, almirah, wall clock small
  table(1, -8.6, 2.6, 1.2, M);
  box(1, 0.45, -9.7, 0.55, 0.9, 0.55, M.woodDark, true);
  almirah(5.1, -11.3, 0, M, 'office');
  crates(-3.1, -11, 2, M);
  const fb = box(4.6, 1.7, -11.75, 0.85, 1.15, 0.18, M.rust);
  plane(4.6, 2.42, -11.72, 0.8, 0.24, new THREE.MeshStandardMaterial({ map: tex.signTexture('FUSE BOX', '', { bg: '#5a1f14' }) }));
  G.fuseBoxPos = new THREE.Vector3(4.6, 1.7, -11.4);
  addInteriorLight(1, -7.5);
  // godown: crate maze, sacks, almirah
  crates(10.5, -5, 5, M); crates(17.5, -5.5, 4, M); crates(11, -9.5, 4, M); crates(18, -10, 5, M); crates(14, -8, 3, M);
  almirah(19.1, -3.2, -Math.PI / 2, M, 'godown');
  for (let i = 0; i < 6; i++) {
    const sack = new THREE.Mesh(new THREE.SphereGeometry(0.42, 9, 7), mat(tex.paper, { color: 0x9a8a6a }));
    sack.position.set(rand(9.5, 18.5), 0.3, rand(-11, -3.5)); sack.scale.y = 0.72;
    sack.castShadow = sack.receiveShadow = true; scene.add(sack);
  }
  // signal cabin: lever frame (4 levers: 1,3,5,7), chart, table
  table(25.2, -8.8, 1.6, 0.9, M);
  G.levers = [];
  const leverBase = box(28, 0.35, -5.2, 3.6, 0.7, 0.9, M.iron, true);
  [1, 3, 5, 7].forEach((num, i) => {
    const x = 26.7 + i * 0.87;
    const pivot = new THREE.Group(); pivot.position.set(x, 0.72, -5.2); scene.add(pivot);
    const arm = cyl(0, 0.55, 0, 0.035, 0.045, 1.15, M.railSteel, 8, pivot);
    const knobM = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10),
      new THREE.MeshStandardMaterial({ color: num === 5 ? 0x222222 : 0x8a2418, roughness: 0.4 }));
    knobM.position.y = 1.16; knobM.castShadow = true; pivot.add(knobM);
    pivot.rotation.x = 0.62; // resting forward
    plane(x, 1.32, -4.72, 0.4, 0.4, new THREE.MeshStandardMaterial({ map: tex.signTexture(String(num), '', { bg: '#20261f' }) }));
    G.levers.push({ num, pivot, pulled: false, x });
    addInteract(x, -4.3, 1.6, () => `Pull lever ${num}`, () => pullLever(num));
  });
  addInteriorLight(28, -6);
  // toilets: tiles, bucket, mirror
  box(-33.6, 0.5, -8, 0.9, 1.0, 2.6, M.tiles, true);
  cyl(-31.3, 0.28, -10.8, 0.3, 0.24, 0.55, M.rust, 12);
  plane(-32.2, 1.9, -11.78, 0.7, 1.0, new THREE.MeshStandardMaterial({ color: 0x5a6a66, roughness: 0.15, metalness: 0.85 }));
}

function addInteriorLight(x, z) {
  const lamp = addLamp(x, 3.5, z, false, 0xffd9a0);
  lamp.interior = true;
  return lamp;
}

function buildProps(M) {
  // notice boards + documents on walls (interactables added later)
  box(-5.2, 1.9, -1.84, 1.3, 1.7, 0.08, M.woodDark);
  plane(-5.2, 1.9, -1.78, 1.1, 1.5, mat(tex.paper));
  // hanging destination boards from canopy
  for (const x of [-22, 12]) {
    const b = sign('BHAIRAVPUR', 'भैरवपुर', x, 3.15, 5.6, 3.4);
    cyl(x - 1.2, 3.75, 5.6, 0.02, 0.02, 0.7, M.iron, 5);
    cyl(x + 1.2, 3.75, 5.6, 0.02, 0.02, 0.7, M.iron, 5);
  }
  // puddles (shiny dark discs)
  const puddleMat = new THREE.MeshStandardMaterial({ color: 0x11181c, roughness: 0.08, metalness: 0.55 });
  for (const [x, z, r] of [[-18, 6.5, 1.6], [3, 6.8, 2.0], [15, 3.4, 1.3], [-27, 3, 1.2], [24, 7, 1.5], [-6, 1.2, 1.1]]) {
    const p = new THREE.Mesh(new THREE.CircleGeometry(r, 20), puddleMat);
    p.rotation.x = -Math.PI / 2; p.position.set(x, 0.025, z); p.receiveShadow = true; scene.add(p);
  }
  // fallen leaves / paper scraps
  for (let i = 0; i < 40; i++)
    plane(rand(-33, 33), 0.03, rand(-1, 8.5), rand(0.15, 0.4), rand(0.15, 0.3), M.paper, rand(0, 6), -Math.PI / 2);
}

// ---------------------------------------------------------------- pickups & interactables
function addInteract(x, z, radius, labelFn, action, whenFn = () => true) {
  const it = { pos: new THREE.Vector3(x, 1.2, z), radius, labelFn, action, whenFn, taken: false };
  interactables.push(it);
  return it;
}
function glowSprite(color = 0xffd9a0, scale = 0.55) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,230,180,0.9)'); grad.addColorStop(1, 'rgba(255,230,180,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, color }));
  sp.scale.set(scale, scale, 1);
  return sp;
}
function addPickup(kind, x, y, z, data = {}) {
  const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g);
  const M = G.M;
  if (kind === 'page') {
    const p = plane(0, 0, 0, 0.34, 0.46, new THREE.MeshStandardMaterial({ map: tex.paper, emissive: 0x66552a, emissiveIntensity: 0.5, side: THREE.DoubleSide }));
    scene.remove(p); g.add(p); p.position.set(0, 0, 0);
    g.add(glowSprite(0xffe6b0, 0.7));
  } else if (kind === 'battery') {
    cyl(0, 0, 0, 0.045, 0.045, 0.17, new THREE.MeshStandardMaterial({ color: 0xb03a24, roughness: 0.4 }), 10, g);
    g.add(glowSprite(0xffc0a0, 0.4));
  } else if (kind === 'chai') {
    cyl(0, 0, 0, 0.07, 0.085, 0.3, M.rust, 12, g);
    cyl(0, 0.19, 0, 0.05, 0.05, 0.08, M.iron, 10, g);
    g.add(glowSprite(0xa0e0b0, 0.45));
  } else if (kind === 'key') {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.018, 8, 18), M.rust); g.add(ring);
    box(0, -0.17, 0, 0.035, 0.2, 0.02, M.rust, false, g);
    box(0.045, -0.24, 0, 0.07, 0.035, 0.02, M.rust, false, g);
    g.add(glowSprite(0xffe6b0, 0.55));
  } else if (kind === 'fuse') {
    cyl(0, 0, 0, 0.06, 0.06, 0.3, new THREE.MeshStandardMaterial({ color: 0xd8d2c2, roughness: 0.35 }), 12, g).rotation.z = Math.PI / 2;
    cyl(-0.17, 0, 0, 0.045, 0.045, 0.07, M.railSteel, 10, g).rotation.z = Math.PI / 2;
    cyl(0.17, 0, 0, 0.045, 0.045, 0.07, M.railSteel, 10, g).rotation.z = Math.PI / 2;
    g.add(glowSprite(0xb0d8ff, 0.6));
  }
  const pk = { kind, group: g, baseY: y, data, taken: false };
  pickups.push(pk);
  return pk;
}

function buildPickups(M) {
  for (const [id, x, y, z] of PAGE_SPOTS) {
    const pk = addPickup('page', x, y, z, { id });
    pk.interact = addInteract(x, z, 1.9, () => 'Take the log page', () => takePage(pk));
  }
  const keyPk = addPickup('key', -8.5, 0.66, -10.9);
  keyPk.interact = addInteract(-8.5, -10.9, 1.9, () => 'Take the iron key', () => takeKey());
  const fusePk = addPickup('fuse', 18, 1.35, -10);
  fusePk.interact = addInteract(18, -10, 2.0, () => 'Take the fuse', () => takeFuse(fusePk));
  for (const [x, y, z] of [[-26, 1.2, -6.5], [6, 0.62, 4.6], [11, 1.0, -9.5], [28, 0.86, -8.8], [-32.2, 0.62, -10.8]]) {
    const pk = addPickup('battery', x, y, z);
    pk.interact = addInteract(x, z, 1.8, () => 'Take battery', () => takeBattery(pk));
  }
  for (const [x, y, z] of [[-13.5, 1.35, 0.95], [1, 0.95, -8.6], [-11, 0.62, -10.9]]) {
    const pk = addPickup('chai', x, y, z);
    pk.interact = addInteract(x, z, 1.8, () => 'Drink the chai (restores mind)', () => takeChai(pk));
  }
}

function buildInteractables(M) {
  // doors
  for (const d of doors) {
    addInteract(d.x, d.z, 2.1, () => doorLabel(d), () => useDoor(d));
  }
  // departure board
  addInteract(-2.8, -1.2, 2.6, () => 'Read the departure board', () => {
    openDocument(STORY.documents.departureBoard);
    if (G.stage === 1) setStage(2);
  });
  // tea stall menu
  addInteract(-15.5, 1.6, 2.0, () => 'Read the tea stall menu', () => openDocument(STORY.documents.teaStallMenu));
  // waiting room poster
  addInteract(-11, -11.2, 2.4, () => 'Read the faded poster', () => openDocument(STORY.documents.waitingRoomPoster));
  // office notice + log book + fuse box
  addInteract(-5.2, -1.2, 2.2, () => 'Read the notice', () => openDocument(STORY.documents.officeNotice));
  addInteract(0.2, -8.6, 2.0, () => 'Read the station log book', () => {
    openDocument(STORY.documents.logBook);
    if (G.stage === 3) setStage(4);
  });
  addInteract(4.6, -11.0, 2.0, () => G.powerOn ? 'Fuse box (humming)' : G.flags.hasFuse ? 'Insert the fuse' : 'Fuse box — a fuse is missing',
    () => insertFuse());
  // signal cabin chart
  addInteract(31.4, -6, 2.2, () => 'Read the lever chart', () => openDocument(STORY.documents.signalCabinChart));
  // stove (burn choice)
  addInteract(-14.6, -3.4, 2.1, () => G.trainState === 'arrived' ? 'Burn the station log in the stove' : 'The stove is still warm',
    () => useStove());
  // train door (board choice) — only when arrived
  addInteract(2, 8.4, 2.6, () => 'Board the last local', () => boardTrain(),
    () => G.trainState === 'arrived');
  // clock
  addInteract(-2, 2.2, 2.6, () => 'Look at the clock', () => {
    ui.toast('3:17. The second hand trembles, but it does not move.');
    audio.whisper?.();
  });
}

// ---------------------------------------------------------------- train & rain
function buildTrain() {
  train = new THREE.Group();
  train.position.set(82, 0, 13.2);
  scene.add(train);
  const M = G.M;
  const sideMat = new THREE.MeshStandardMaterial({ map: rep(tex.trainSide, 3, 1), roughness: 0.55, metalness: 0.25 });
  const roofMat = M.corrugated;
  for (let c = 0; c < 4; c++) {
    const cx = -33 + c * 22;
    const body = new THREE.Mesh(new THREE.BoxGeometry(21.4, 3.1, 3.0),
      [M.rust, M.rust, roofMat, M.dark, sideMat, sideMat]);
    body.position.set(cx, 1.35, 0); body.castShadow = true; train.add(body);
    box(cx, 3.05, 0, 21.6, 0.35, 3.2, roofMat, false, train);
    box(cx, -0.35, 0, 20, 0.5, 2.4, M.dark, false, train);
    for (const bx of [-7.5, 7.5]) for (const bz of [-0.75, 0.75]) {
      const wheel = cyl(cx + bx, -0.72, bz, 0.42, 0.42, 0.12, M.iron, 14, train);
      wheel.rotation.x = Math.PI / 2;
    }
  }
  // locomotive front (west end, faces -x as it arrives from east... front at -x)
  const nose = box(-45.5, 1.2, 0, 3.4, 2.9, 3.0, mat(tex.rustMetal, { color: 0x5a6e5e, roughness: 0.5, metalness: 0.4 }), false, train);
  trainLight = new THREE.SpotLight(0xfff2cc, 0, 90, 0.32, 0.5, 1.2);
  trainLight.position.set(-47.4, 1.9, 0);
  const tlTarget = new THREE.Object3D(); tlTarget.position.set(-90, 0.4, 0);
  train.add(trainLight, tlTarget); trainLight.target = tlTarget;
  const lampGlow = glowSprite(0xfff2cc, 3.2); lampGlow.position.set(-47.5, 1.9, 0); train.add(lampGlow);
  G.trainLampGlow = lampGlow;
  // open door glow aligned to platform x=2 when train at x=0 (coach local x=2)
  const doorGlow = plane(0, 0, 0, 1.5, 2.5, new THREE.MeshStandardMaterial({
    color: 0x201408, emissive: 0xffc978, emissiveIntensity: 1.6 }));
  scene.remove(doorGlow);
  doorGlow.position.set(2, 1.15, -1.53); doorGlow.rotation.y = Math.PI;
  train.add(doorGlow);
  G.trainDoorGlow = doorGlow;
  // steam particles
  const N = 260, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { pos[i * 3] = rand(-46, 40); pos[i * 3 + 1] = rand(-0.6, 1.6); pos[i * 3 + 2] = rand(-1.8, 1.8); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  steam = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x9fb4ac, size: 0.55, transparent: true, opacity: 0.16, depthWrite: false }));
  steam.visible = false;
  train.add(steam);
}
function setupRain() {
  const N = 1600;
  rainPos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    rainPos[i * 3] = rand(-40, 40); rainPos[i * 3 + 1] = rand(0, 18); rainPos[i * 3 + 2] = rand(-16, 26);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  rain = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x8fa8b8, size: 0.055, transparent: true, opacity: 0.55, depthWrite: false }));
  scene.add(rain);
}

// ---------------------------------------------------------------- input
function setupInput() {
  addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (G.mode === 'playing') {
      if (e.code === 'KeyE') tryInteract();
      if (e.code === 'KeyF') toggleTorch();
      if (e.code === 'KeyC' || e.code === 'ControlLeft') G.crouching = !G.crouching;
      if (e.code === 'KeyP') pauseGame();
    } else if (G.mode === 'document' && (e.code === 'KeyE' || e.code === 'Escape' || e.code === 'Space')) {
      closeDocument();
    }
    if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  });
  addEventListener('keyup', (e) => { keys[e.code] = false; });
  document.addEventListener('mousemove', (e) => {
    if (G.mode !== 'playing' || document.pointerLockElement !== renderer.domElement || G.hiding) return;
    const s = 0.0021 * (G.settings?.sensitivity || 1);
    player.yaw -= e.movementX * s;
    player.pitch -= e.movementY * s * (G.settings?.invertY ? -1 : 1);
    player.pitch = clamp(player.pitch, -1.35, 1.35);
  });
  renderer.domElement.addEventListener('click', () => {
    if (G.mode === 'playing' && !ui.isTouch && document.pointerLockElement !== renderer.domElement)
      renderer.domElement.requestPointerLock()?.catch?.(() => {});
  });
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && G.mode === 'playing' && !ui.isTouch && !G.suppressPause)
      pauseGame();
    G.suppressPause = false;
  });
}
function lockPointer() {
  if (!ui.isTouch && G.mode === 'playing') { try { renderer.domElement.requestPointerLock()?.catch?.(() => {}); } catch (e) {} }
}

// ---------------------------------------------------------------- collision & LOS
function collide(pos, r = 0.36) {
  for (const c of colliders) {
    if (c.door) {
      const d = doors.find((dd) => dd.collider === c);
      if (d && d.open) continue;
    }
    const nx = clamp(pos.x, c.minX, c.maxX), nz = clamp(pos.z, c.minZ, c.maxZ);
    const dx = pos.x - nx, dz = pos.z - nz;
    const d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      if (d2 < 1e-6) { pos.x = c.maxX + r; continue; }
      const d = Math.sqrt(d2);
      pos.x = nx + (dx / d) * r;
      pos.z = nz + (dz / d) * r;
    }
  }
}
function losBlocked(a, b) {
  // 2D segment vs wall AABBs (skip low props: only tall colliders count —
  // approximated by checking colliders that are walls: thin or large)
  for (const c of colliders) {
    if (c.door) { const d = doors.find((dd) => dd.collider === c); if (d && d.open) continue; }
    const w = c.maxX - c.minX, dpt = c.maxZ - c.minZ;
    if (w < 0.9 && dpt < 0.9) continue; // pillars/props don't block sight fully
    if (segHitsBox(a.x, a.z, b.x, b.z, c)) return true;
  }
  return false;
}
function segHitsBox(x1, z1, x2, z2, c) {
  let tmin = 0, tmax = 1;
  const dx = x2 - x1, dz = z2 - z1;
  for (const [p, q] of [[-dx, x1 - c.minX], [dx, c.maxX - x1], [-dz, z1 - c.minZ], [dz, c.maxZ - z1]]) {
    if (Math.abs(p) < 1e-9) { if (q < 0) return false; }
    else {
      const t = q / p;
      if (p < 0) { if (t > tmax) return false; if (t > tmin) tmin = t; }
      else { if (t < tmin) return false; if (t < tmax) tmax = t; }
    }
  }
  return tmin < tmax && tmax > 0.02 && tmin < 0.98;
}

// ---------------------------------------------------------------- player update
function updatePlayer(dt) {
  const diff = DIFF[G.difficulty];
  let mx = 0, mz = 0;
  if (!G.hiding) {
    if (keys.KeyW || keys.ArrowUp) mz += 1;
    if (keys.KeyS || keys.ArrowDown) mz -= 1;
    if (keys.KeyA || keys.ArrowLeft) mx -= 1;
    if (keys.KeyD || keys.ArrowRight) mx += 1;
    const ts = ui.touchState || {};
    if (ts.moveX || ts.moveY) { mx += ts.moveX; mz += -ts.moveY; }
    if (ts.lookDX || ts.lookDY) {
      const s = 0.0042 * (G.settings?.sensitivity || 1);
      player.yaw -= ts.lookDX * s;
      player.pitch = clamp(player.pitch - ts.lookDY * s * (G.settings?.invertY ? -1 : 1), -1.35, 1.35);
      ts.lookDX = 0; ts.lookDY = 0;
    }
  }
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  const wantRun = (keys.ShiftLeft || keys.ShiftRight || G.sprintToggle) && mz > 0.1 && !G.crouching;
  player.running = wantRun && G.stamina > 1 && len > 0.1;
  const speed = G.crouching ? 1.55 : player.running ? 5.3 : 3.25;
  if (player.running) G.stamina = clamp(G.stamina - dt * 16, 0, 100);
  else G.stamina = clamp(G.stamina + dt * (len > 0.1 ? 7 : 13), 0, 100);
  const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
  const vx = (-sin * mz + cos * mx) * speed;
  const vz = (-cos * mz - sin * mx) * speed;
  player.pos.x += vx * dt;
  player.pos.z += vz * dt;
  if (!G.hiding) collide(player.pos);
  player.moving = len > 0.1;
  // head bob + footsteps
  if (player.moving) {
    player.bobT += dt * (player.running ? 11 : 7.5);
    player.stepAcc += speed * dt;
    const stride = player.running ? 2.6 : 2.0;
    if (player.stepAcc > stride) {
      player.stepAcc = 0;
      const surface = player.pos.z < -2 ? (player.pos.x > 8 && player.pos.x < 20 ? 'gravel' : 'wood') : 'concrete';
      audio.footstep(surface, player.running);
    }
  }
  const targetEye = G.hiding ? 1.45 : G.crouching ? 1.02 : 1.66;
  player.eyeH = lerp(player.eyeH, targetEye, dt * 8);
  const bob = player.moving ? Math.sin(player.bobT) * (player.running ? 0.045 : 0.028) : 0;
  camera.position.set(player.pos.x, player.eyeH + bob, player.pos.z);
  camera.rotation.order = 'YXZ';
  camera.rotation.y = player.yaw;
  camera.rotation.x = player.pitch;
  camera.rotation.z = player.moving ? Math.sin(player.bobT * 0.5) * 0.004 : 0;
  // torch follows camera
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  torch.position.copy(camera.position).add(new THREE.Vector3(0.12, -0.14, 0));
  torchTarget.position.copy(camera.position).add(dir.multiplyScalar(12));
  const fill = scene.getObjectByName('torchFill');
  if (fill) { fill.position.copy(camera.position); fill.intensity = G.torchOn ? 2.2 : 0; }
  updateTorch(dt, diff);
  updateVitals(dt, diff);
}

function updateTorch(dt, diff) {
  if (G.torchOn && G.battery > 0) G.battery = clamp(G.battery - dt * diff.batteryDrain, 0, 100);
  if (G.battery <= 0 && G.torchOn) { G.torchOn = false; ui.toast('The torch died. Find batteries.'); }
  let intensity = G.torchOn ? 60 : 0;
  if (G.torchOn && G.battery < 16 && !G.settings.reducedFlashing && Math.random() < 0.24)
    intensity *= rand(0.15, 0.7);
  if (G.entityFlicker > 0) { intensity *= rand(0.1, 1); G.entityFlicker -= dt; }
  torch.intensity = intensity;
}
function toggleTorch() {
  if (G.mode !== 'playing') return;
  if (!G.torchOn && G.battery <= 0) { ui.toast('No battery. The dark is yours now.'); return; }
  G.torchOn = !G.torchOn;
  audio.flashlightClick();
}

function nearLitLamp() {
  for (const l of lamps) if (l.light.intensity > 4 && Math.hypot(player.pos.x - l.x, player.pos.z - l.z) < 6.5) return true;
  return false;
}
function updateVitals(dt, diff) {
  const eDist = dist2D(player.pos, entity.pos);
  const entityNear = G.entityActive && eDist < 15;
  const inDark = !G.torchOn && !nearLitLamp();
  let drain = 0;
  if (inDark) drain += 0.85;
  if (entityNear) drain += (15 - eDist) / 15 * 2.6;
  if (entity.state === 'chase') drain += 1.4;
  drain *= diff.sanityDrain;
  if (drain > 0) G.sanity = clamp(G.sanity - drain * dt, 0, 100);
  else G.sanity = clamp(G.sanity + dt * 0.55, 0, 100);
  audio.sanityDrone(clamp(1 - G.sanity / 45, 0, 1));
  ui.sanityPulse(clamp(1 - G.sanity / 50, 0, 1));
  if (G.sanity <= 0) gameOver('collapse');
  ui.setBars({ sanity: G.sanity / 100, battery: G.battery / 100, stamina: G.stamina / 100 });
}

// ---------------------------------------------------------------- entity AI
function updateEntity(dt, t) {
  const diff = DIFF[G.difficulty];
  const e = entity;
  const pDist = dist2D(player.pos, e.pos);
  const canSee = G.entityActive && !G.hiding && pDist < 26 && !losBlocked(e.pos, player.pos);
  // detection model
  let detectRange = 15 * diff.detect;
  if (G.torchOn) detectRange *= 1.45;
  if (G.crouching) detectRange *= 0.55;
  if (!player.moving && G.crouching && !G.torchOn) detectRange = Math.min(detectRange, 2.6);
  const seesPlayer = canSee && pDist < detectRange;
  const noiseRadius = player.running ? 15 : player.moving ? (G.crouching ? 1.6 : 6.5) : 0;
  const hearsPlayer = G.entityActive && !G.hiding && pDist < noiseRadius;

  let moveTarget = null, speed = 0;
  switch (e.state) {
    case 'dormant': break;
    case 'scripted': {
      e.scriptedT -= dt;
      faceToward(e, player.pos, dt, 2.5);
      if (e.scriptedT <= 0) { vanishEntity(); e.state = 'patrol'; }
      break;
    }
    case 'patrol': {
      speed = diff.patrol;
      moveTarget = WAYPOINTS[e.waypointI];
      if (dist2D(e.pos, moveTarget) < 1.2) e.waypointI = (e.waypointI + 1 + Math.floor(rand(0, 3))) % WAYPOINTS.length;
      if (seesPlayer || hearsPlayer) { e.state = 'chase'; onChaseStart(); }
      else if (canSee && pDist < 22 && G.stage >= 5 && Math.random() < dt * 0.25) e.state = 'stalk';
      break;
    }
    case 'stalk': {
      // keep distance, watch from the dark
      if (pDist > 17) { moveTarget = player.pos; speed = diff.patrol * 1.25; }
      else if (pDist < 10) { moveTarget = null; faceToward(e, player.pos, dt, 1.6); }
      else { moveTarget = null; faceToward(e, player.pos, dt, 1.2); }
      if (seesPlayer && pDist < 11) { e.state = 'chase'; onChaseStart(); }
      if (!canSee && Math.random() < dt * 0.1) e.state = 'patrol';
      break;
    }
    case 'chase': {
      speed = diff.chase * (G.finalChase ? 1.06 : 1);
      if (seesPlayer || hearsPlayer || pDist < 3.2) { e.lastKnown = player.pos.clone(); e.loseT = 0; }
      else e.loseT += dt;
      moveTarget = e.lastKnown || player.pos;
      if (e.loseT > 5.5 || (moveTarget && dist2D(e.pos, moveTarget) < 1 && !seesPlayer)) {
        e.state = 'search'; e.loseT = 0;
      }
      if (pDist < 1.45 && !G.hiding && !losBlocked(e.pos, player.pos)) catchPlayer();
      break;
    }
    case 'search': {
      speed = diff.patrol * 1.35;
      moveTarget = e.lastKnown;
      if (seesPlayer || hearsPlayer) { e.state = 'chase'; onChaseStart(); }
      else if (!moveTarget || dist2D(e.pos, moveTarget) < 1.3) {
        e.loseT += dt;
        faceToward(e, { x: e.pos.x + Math.sin(t * 0.7), z: e.pos.z + Math.cos(t * 0.7) }, dt, 1.4);
        if (e.loseT > 4) { e.state = 'patrol'; vanishEntity(true); }
      }
      break;
    }
  }
  // movement with collision slide
  e.speed01 = 0;
  if (moveTarget && speed > 0) {
    const dx = moveTarget.x - e.pos.x, dz = moveTarget.z - e.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.25) {
      e.pos.x += (dx / d) * speed * dt;
      e.pos.z += (dz / d) * speed * dt;
      collide(e.pos, 0.42);
      faceToward(e, moveTarget, dt, 3.2);
      e.speed01 = clamp(speed / 4, 0, 1);
      e.stepAcc += speed * dt;
      if (e.stepAcc > 2.3) { e.stepAcc = 0; if (pDist < 24) audio.entityFootstep(clamp(1 - pDist / 24, 0, 1)); }
    }
  }
  signalman.group.position.copy(e.pos);
  const aggro = e.state === 'chase' ? 1 : e.state === 'stalk' ? 0.55 : e.state === 'search' ? 0.4 : 0.15;
  signalman.setAggression(aggro);
  signalman.setLampColor(e.state === 'chase' ? 0xff2010 : G.trainState !== 'away' ? 0x2aff66 : 0xffb45e);
  signalman.update(dt, t, e.speed01);
  // danger audio + torch interference
  const danger = !G.entityActive ? 0 : e.state === 'chase' ? clamp(1.15 - pDist / 22, 0.35, 1)
    : clamp(1 - pDist / 26, 0, 0.75) * (e.state === 'dormant' ? 0 : 1);
  audio.setDanger(G.mode === 'playing' ? danger : 0);
  if (G.entityActive && pDist < 9 && Math.random() < dt * 0.7) G.entityFlicker = rand(0.15, 0.5);
  G.danger = danger;
}
function faceToward(e, target, dt, rate) {
  const want = Math.atan2(target.x - e.pos.x, target.z - e.pos.z);
  let cur = signalman.group.rotation.y;
  let diff = want - cur;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  signalman.group.rotation.y = cur + diff * clamp(dt * rate, 0, 1);
}
function vanishEntity(quiet = false) {
  // reappear far from player at a waypoint out of sight
  const far = WAYPOINTS.filter((w) => dist2D(w, player.pos) > 24 && losBlocked(w, player.pos));
  const spot = far.length ? far[Math.floor(Math.random() * far.length)]
    : WAYPOINTS.reduce((a, b) => dist2D(a, player.pos) > dist2D(b, player.pos) ? a : b);
  entity.pos.copy(spot);
  if (!quiet) { G.entityFlicker = 0.8; }
}
function onChaseStart() {
  audio.stinger(false);
  if (G.settings.subtitles) ui.subtitle('[the lamp turns red]', 2200);
  G.entityFlicker = 0.6;
}
function catchPlayer() {
  if (G.mode !== 'playing') return;
  G.mode = 'jumpscare';
  audio.stinger(true);
  // snap entity in front of camera
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
  entity.pos.copy(player.pos).add(dir.multiplyScalar(0.85)); entity.pos.y = 0;
  signalman.group.position.copy(entity.pos);
  signalman.group.rotation.y = Math.atan2(player.pos.x - entity.pos.x, player.pos.z - entity.pos.z);
  signalman.scarePose();
  signalman.setLampColor(0xff2010);
  ui.damageFlash();
  setTimeout(() => gameOver('caught'), G.settings.reducedFlashing ? 500 : 950);
}

// ---------------------------------------------------------------- actions & objectives
const STAGE_OBJECTIVE = ['wake', 'board', 'ironKey', 'office', 'fuse', 'insertFuse', 'cabin', 'levers', 'train'];
function setStage(n, silent = false) {
  G.stage = Math.max(G.stage, n);
  refreshObjective();
  if (!silent) saveGame();
}
function refreshObjective() {
  let key = STAGE_OBJECTIVE[G.stage] || 'choice';
  if (G.trainState === 'arrived') key = 'choice';
  else if (G.stage < 5 && G.flags.hasFuse) key = 'insertFuse';
  else if (G.stage < 3 && G.flags.ironKey) key = 'office';
  ui.setObjective(STORY.objectives[key] || '');
}
function refreshPages() { ui.setPages(G.pages.size, 8); }
function refreshInventory() {
  const items = [];
  if (G.flags.ironKey) items.push('🗝 Iron key');
  if (G.flags.hasFuse) items.push('▦ Fuse');
  if (G.pages.size) items.push(`▤ Log pages ${G.pages.size}/8`);
  $('inventory-hud').textContent = items.join('   ·   ');
}
function removePickup(pk) {
  pk.taken = true;
  pk.group.visible = false;
  if (pk.interact) pk.interact.taken = true;
}
function takePage(pk) {
  const id = pk.data.id;
  removePickup(pk);
  G.pages.add(id);
  audio.pagePickup();
  refreshPages(); refreshInventory();
  const note = STORY.notes[id - 1];
  if (note) openDocument(note);
  if (G.pages.size === 8) ui.toast('You have the whole log. Every page. He knows.');
  saveGame();
}
function takeKey() {
  const pk = pickups.find((p) => p.kind === 'key');
  if (pk) removePickup(pk);
  G.flags.ironKey = true;
  audio.keyPickup();
  ui.toast('Iron key. Heavy, cold — like it was just held.');
  refreshInventory();
  if (G.stage === 2) setStage(3); else saveGame();
}
function takeFuse(pk) {
  removePickup(pk);
  G.flags.hasFuse = true;
  audio.pickup();
  ui.toast('A fuse. Still warm. That makes no sense.');
  refreshInventory();
  if (G.stage === 4) setStage(5);
  // scripted first sighting: he stands in the godown doorway
  if (!G.flags.sightingDone) {
    G.flags.sightingDone = true;
    setTimeout(() => {
      if (G.mode !== 'playing') return;
      entity.pos.set(14, 0, -1.2);
      entity.state = 'scripted';
      entity.scriptedT = 3.4;
      G.entityActive = true;
      G.entityFlicker = 1.4;
      audio.stinger(false);
      audio.whisper(STORY.whispers[0]);
      ui.toast('Do not run. Do not look away. Just… wait.');
    }, 900);
  }
  saveGame();
}
function takeBattery(pk) {
  removePickup(pk);
  G.battery = clamp(G.battery + 55, 0, 100);
  audio.pickup();
  ui.toast('Battery. The torch breathes again.');
}
function takeChai(pk) {
  removePickup(pk);
  G.sanity = clamp(G.sanity + 38, 0, 100);
  audio.pickup();
  ui.toast('Cutting chai, still hot. Your hands stop shaking.');
}
function doorLabel(d) {
  if (d.locked === 'iron' && !G.flags.ironKey) return 'Station Master office — locked';
  if (d.locked === 'electric' && !G.powerOn) return 'Signal cabin — electric lock, no power';
  return d.open ? 'Close the door' : 'Open the door';
}
function useDoor(d) {
  if (d.locked === 'iron' && !G.flags.ironKey) {
    audio.lockedRattle();
    ui.toast('Locked. Somewhere, a key is waiting. Check the waiting room.');
    return;
  }
  if (d.locked === 'electric' && !G.powerOn) {
    audio.lockedRattle();
    ui.toast('An electric lock. Dead, like everything else. The station needs power.');
    return;
  }
  if (d.locked) { d.locked = null; audio.keyPickup(); }
  d.open = !d.open;
  audio.doorCreak();
  if (d.name === 'office' && d.open && G.stage === 3) ui.setObjective(STORY.objectives.logbook);
  if (d.name === 'cabin' && G.stage === 6) setStage(7);
}
function insertFuse() {
  if (G.powerOn) { ui.toast('The fuse hums. The station is awake, and it is not happy.'); return; }
  if (!G.flags.hasFuse) {
    audio.lockedRattle();
    ui.toast('The fuse slot is empty. Parcels, crates, dark — the godown, east side.');
    return;
  }
  G.flags.hasFuse = false;
  G.powerOn = true;
  audio.fuseInsert();
  setTimeout(() => audio.powerSurge(), 350);
  refreshInventory();
  // lights come on across the station, flickering
  for (const l of lamps) { l.base = l.interior ? 20 : 26; }
  audio.setPower(true);
  setStage(6);
  ui.toast('Power. Somewhere, a lock clicks open — the signal cabin.');
  setTimeout(() => { audio.announcement(); if (G.settings.subtitles) ui.subtitle(STORY.announcements[1], 4200); }, 2600);
  if (!G.entityActive) { G.entityActive = true; entity.state = 'patrol'; vanishEntity(true); }
  else if (entity.state === 'dormant') entity.state = 'patrol';
  saveGame();
}
function pullLever(num) {
  if (G.trainState !== 'away') { ui.toast('The points are set. She is coming.'); return; }
  if (!G.powerOn) { audio.lockedRattle(); ui.toast('The lever will not move. No power, no points.'); return; }
  const lever = G.levers.find((l) => l.num === num);
  audio.leverPull();
  lever.pulled = !lever.pulled;
  const expected = [3, 1, 7];
  if (num === expected[G.leverSeq.length]) {
    G.leverSeq.push(num);
    ui.toast(`Lever ${num} locks home. (${G.leverSeq.length} of 3)`);
    if (G.leverSeq.length === 3) startTrainArrival();
  } else {
    G.leverSeq = [];
    for (const l of G.levers) l.pulled = false;
    G.sanity = clamp(G.sanity - 9, 0, 100);
    audio.stinger(false);
    ui.damageFlash();
    ui.toast('Wrong. The frame screams and resets. Three, one, seven — the hour she left.');
    if (G.entityActive) { entity.state = 'chase'; entity.lastKnown = player.pos.clone(); }
  }
}
function startTrainArrival() {
  G.trainState = 'arriving';
  setStage(8);
  G.signalLampMat.emissive.set(0x2aff66);
  G.signalLight.color.set(0x2aff66);
  audio.trainApproach();
  if (G.settings.subtitles) ui.subtitle('[a distant horn — the last local is coming]', 5000);
  ui.toast('The signal turns green. Run to Platform 1. He will try to stop you.');
  G.finalChase = true;
  if (!G.entityActive) { G.entityActive = true; }
  entity.state = 'chase';
  entity.pos.set(15, 0, 5.5);
  entity.lastKnown = player.pos.clone();
  saveGame();
}
function useStove() {
  if (G.trainState !== 'arrived') {
    ui.toast('The stove is warm. Someone keeps this fire. Someone always keeps this fire.');
    audio.whisper(STORY.whispers[3]);
    return;
  }
  if (G.pages.size === 0) {
    ui.toast('You hold no pages to burn. The log is still out there — find it, or board.');
    return;
  }
  endGame('signalman');
}
function boardTrain() {
  if (G.trainState !== 'arrived') return;
  endGame(G.pages.size >= 8 ? 'dawn' : 'passenger');
}
function toggleHide(x, z, ry) {
  if (G.hiding) {
    G.hiding = false;
    if (G.hideExit) { player.pos.x = G.hideExit.x; player.pos.z = G.hideExit.z; }
    audio.doorCreak();
    ui.toast('You step out. The air feels watched.');
  } else {
    G.hiding = true;
    G.hideExit = { x: player.pos.x, z: player.pos.z };
    player.pos.set(x, 0, z);
    audio.doorCreak();
    ui.toast('Inside the almirah. Breathe slow. Torch off. Wait for his steps to fade.');
    if (entity.state === 'chase') { entity.state = 'search'; entity.loseT = 0; }
  }
}

// ---------------------------------------------------------------- documents
let docReturnMode = 'playing';
function openDocument(doc) {
  if (!doc) return;
  $('document-title').textContent = doc.title || '';
  $('document-body').textContent = doc.body || '';
  $('screen-document').classList.remove('hidden');
  docReturnMode = G.mode;
  G.mode = 'document';
  G.suppressPause = true;
  document.exitPointerLock?.();
  audio.pagePickup();
}
function closeDocument() {
  $('screen-document').classList.add('hidden');
  if (G.mode === 'document') {
    G.mode = 'playing';
    lockPointer();
  }
}

// ---------------------------------------------------------------- interact scan
let currentInteract = null;
function scanInteract() {
  if (G.mode !== 'playing') { currentInteract = null; return; }
  if (G.hiding) { ui.showInteract('Step out of the almirah'); ui.setCrosshair('active'); return; }
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
  let best = null, bestScore = 1e9;
  for (const it of interactables) {
    if (it.taken || !it.whenFn()) continue;
    const d = dist2D(player.pos, it.pos);
    if (d > it.radius) continue;
    const to = new THREE.Vector3(it.pos.x - player.pos.x, 0, it.pos.z - player.pos.z).normalize();
    const facing = to.dot(new THREE.Vector3(dir.x, 0, dir.z).normalize());
    if (d > 0.9 && facing < 0.35) continue;
    const score = d - facing;
    if (score < bestScore) { bestScore = score; best = it; }
  }
  currentInteract = best;
  ui.showInteract(best ? best.labelFn() : null);
  ui.setCrosshair(best ? 'active' : 'dot');
}
function tryInteract() {
  if (G.mode !== 'playing') return;
  if (G.hiding) { toggleHide(0, 0, 0); return; }
  scanInteract();
  if (currentInteract) currentInteract.action();
}

// ---------------------------------------------------------------- game flow
async function startNewGame(difficulty = 'standard') {
  audio.init();
  G.difficulty = DIFF[difficulty] ? difficulty : 'standard';
  resetWorldState();
  LS.remove(SAVE_KEY);
  G.mode = 'intro';
  ui.showScreen('intro');
  ui.letterbox(true);
  audio.startAmbience();
  for (const para of STORY.intro) {
    if (G.mode !== 'intro') return;
    await ui.introCard(para);
  }
  beginPlay(true);
}
function resetWorldState() {
  G.stage = 0; G.pages = new Set(); G.flags = {};
  G.sanity = 100; G.battery = 100; G.stamina = 100;
  G.torchOn = true; G.crouching = false; G.hiding = false; G.sprintToggle = false;
  G.playSeconds = 0; G.deaths = 0; G.leverSeq = []; G.trainState = 'away';
  G.powerOn = false; G.entityActive = false; G.finalChase = false;
  player.pos.set(-7, 0, 5.4); player.yaw = -1.05; player.pitch = -0.02;
  entity.state = 'dormant'; entity.pos.set(27, 0, 3); entity.lastKnown = null;
  for (const d of doors) {
    d.open = false; d.angle = 0; d.pivot.rotation.y = 0;
    d.locked = d.name === 'office' ? 'iron' : d.name === 'cabin' ? 'electric' : null;
  }
  for (const pk of pickups) { pk.taken = false; pk.group.visible = true; if (pk.interact) pk.interact.taken = false; }
  for (const l of lamps) l.base = (l.x === -8 || l.x === 10) && !l.interior ? 26 : 0;
  for (const l of G.levers || []) { l.pulled = false; l.pivot.rotation.x = 0.62; }
  train.position.x = 82; steam.visible = false; trainLight.intensity = 0;
  G.signalLampMat.emissive.set(0xff2a18); G.signalLight.color.set(0xff2a18);
  audio.setPower(false); audio.setDanger(0);
  refreshPages(); refreshInventory();
  ui.setClock('3:17 AM');
}
async function beginPlay(wake) {
  G.mode = 'playing';
  ui.showScreen('none');
  ui.letterbox(false);
  if (wake) {
    await ui.fadeBlack(true, 10);
    setStage(1);
    ui.toast('You wake on the bench. Your phone is dead. The clock says 3:17.');
    await ui.fadeBlack(false, 1600);
  }
  lockPointer();
  saveGame();
}
function continueGame() {
  const save = loadSave();
  if (!save) { startNewGame('standard'); return; }
  audio.init();
  resetWorldState();
  G.difficulty = save.difficulty || 'standard';
  G.pages = new Set(save.pages || []);
  G.flags = save.flags || {};
  G.sanity = save.sanity ?? 100; G.battery = save.battery ?? 100;
  G.playSeconds = save.playSeconds || 0; G.deaths = save.deaths || 0;
  if (save.pos) player.pos.set(save.pos.x, 0, save.pos.z);
  if (save.yaw !== undefined) player.yaw = save.yaw;
  // restore world from flags
  for (const pk of pickups) {
    if (pk.kind === 'page' && G.pages.has(pk.data.id)) removePickup(pk);
    if (pk.kind === 'key' && G.flags.ironKey) removePickup(pk);
    if (pk.kind === 'fuse' && (G.flags.hasFuse || save.powerOn)) removePickup(pk);
  }
  if (G.flags.ironKey) { const d = doorByName('office'); if (d) d.locked = null; }
  if (save.powerOn) {
    G.powerOn = true;
    for (const l of lamps) l.base = l.interior ? 20 : 26;
    audio.setPower(true);
  }
  if (save.stage >= 5 || G.flags.sightingDone) { G.entityActive = true; entity.state = 'patrol'; vanishEntity(true); }
  if (save.trainState === 'arrived' || save.stage >= 8) {
    G.trainState = 'arrived'; G.finalChase = true;
    train.position.x = 0; steam.visible = true; trainLight.intensity = 260;
    G.signalLampMat.emissive.set(0x2aff66); G.signalLight.color.set(0x2aff66);
    audio.trainIdle();
  }
  refreshPages(); refreshInventory();
  audio.startAmbience();
  G.mode = 'playing';
  ui.showScreen('none');
  setStage(save.stage || 1, true);
  ui.toast('The station remembers where you left it.');
  lockPointer();
}
function pauseGame() {
  if (G.mode !== 'playing') return;
  G.mode = 'paused';
  G.suppressPause = true;
  document.exitPointerLock?.();
  ui.showScreen('pause');
  saveGame();
}
function resumeGame() {
  if (G.mode !== 'paused') return;
  G.mode = 'playing';
  ui.showScreen('none');
  lockPointer();
}
function quitToTitle() {
  if (G.mode === 'playing' || G.mode === 'paused') saveGame();
  G.mode = 'title';
  document.exitPointerLock?.();
  $('screen-document').classList.add('hidden');
  ui.showScreen('title');
  ui.setContinueEnabled(!!loadSave());
  audio.setDanger(0);
  // reset backdrop entity to far platform silhouette
  entity.state = 'dormant'; entity.pos.set(27, 0, 3);
  G.entityActive = false;
}
function retryCheckpoint() {
  G.deaths++;
  const save = loadSave();
  if (save) { save.deaths = G.deaths; LS.set(SAVE_KEY, JSON.stringify(save)); }
  continueGame();
  G.sanity = Math.max(G.sanity, 65);
  ui.toast('Again. The clock does not care how many times.');
}
function gameOver(kind) {
  if (G.mode === 'gameover' || G.mode === 'ending') return;
  G.mode = 'gameover';
  document.exitPointerLock?.();
  audio.setDanger(0);
  const e = STORY.endings[kind] || STORY.endings.caught;
  ui.showGameOver(e.title, (e.body || []).join('\n\n'));
  ui.showScreen('gameover');
}
async function endGame(kind) {
  if (G.mode === 'ending') return;
  G.mode = 'ending';
  document.exitPointerLock?.();
  audio.setDanger(0);
  audio.endingSting(kind);
  await ui.fadeBlack(true, kind === 'dawn' ? 2200 : 1400);
  const e = STORY.endings[kind];
  const mins = Math.floor(G.playSeconds / 60), secs = Math.floor(G.playSeconds % 60);
  const stats = `Log pages ${G.pages.size} / 8 &nbsp;·&nbsp; Time ${mins}:${String(secs).padStart(2, '0')} &nbsp;·&nbsp; Deaths ${G.deaths} &nbsp;·&nbsp; ${DIFF[G.difficulty].label}`;
  ui.showEnding(kind, e.title, e.body, stats);
  ui.showScreen('ending');
  await ui.fadeBlack(false, 1200);
  LS.remove(SAVE_KEY); // the night is over; next visit starts fresh
  ui.setContinueEnabled(false);
}

// ---------------------------------------------------------------- save / settings
function saveGame() {
  if (G.mode === 'title' || G.mode === 'loading') return;
  try {
    LS.set(SAVE_KEY, JSON.stringify({
      stage: G.stage, pages: [...G.pages], flags: G.flags, difficulty: G.difficulty,
      sanity: Math.round(G.sanity), battery: Math.round(G.battery),
      pos: { x: +player.pos.x.toFixed(2), z: +player.pos.z.toFixed(2) }, yaw: player.yaw,
      powerOn: G.powerOn, trainState: G.trainState,
      playSeconds: Math.round(G.playSeconds), deaths: G.deaths,
    }));
  } catch (e) { /* storage unavailable — play on */ }
}
function loadSave() {
  try { return JSON.parse(LS.get(SAVE_KEY)); } catch (e) { return null; }
}
function applySettings(s, first = false) {
  G.settings = { ...G.settings, ...s };
  audio.setVolume(G.settings.volume ?? 0.85);
  document.body.classList.toggle('reduced-flashing', !!G.settings.reducedFlashing);
  const q = G.settings.quality || 'auto';
  G.quality = q === 'auto' ? (ui.isTouch || navigator.hardwareConcurrency <= 4 ? 'medium' : 'high') : q;
  applyQuality();
  if (!first) ui.applySettings?.(G.settings);
}

// ---------------------------------------------------------------- ambient events
let eventT = 18, announceI = 0, whisperI = 0;
function ambientEvents(dt) {
  eventT -= dt;
  if (eventT > 0) return;
  eventT = rand(16, 34);
  const roll = Math.random();
  if (roll < 0.3) {
    audio.whisper(STORY.whispers[whisperI++ % STORY.whispers.length]);
  } else if (roll < 0.5 && G.powerOn) {
    audio.announcement();
    if (G.settings.subtitles) ui.subtitle(STORY.announcements[announceI++ % STORY.announcements.length], 4600);
  } else if (roll < 0.68) {
    // a lamp dies somewhere, then thinks better of it
    const lit = lamps.filter((l) => l.base > 0);
    if (lit.length) { const l = lit[Math.floor(Math.random() * lit.length)]; l.dieT = rand(1.2, 2.6); }
    if (G.settings.subtitles) ui.subtitle('[a lamp buzzes and dies]', 2400);
  } else if (roll < 0.85 && G.entityActive && entity.state === 'patrol') {
    entity.state = 'stalk';
  } else {
    G.entityFlicker = rand(0.3, 0.8);
    if (G.settings.subtitles) ui.subtitle('[your torch flickers]', 2000);
  }
}

// ---------------------------------------------------------------- main loop
let titleT = 0, fpsAcc = 0, fpsN = 0, fpsT = 0;
function tick() {
  const dt = Math.min(clock.getDelta(), 0.08);
  const t = clock.elapsedTime;
  if (G.mode === 'title' || G.mode === 'intro') {
    titleT += dt;
    // slow cinematic dolly along the platform; Signalman far away
    const cx = -13 + Math.sin(titleT * 0.045) * 6;
    camera.position.set(cx, 1.95 + Math.sin(titleT * 0.3) * 0.12, 8.1);
    camera.lookAt(22, 1.65, 0.5);
    entity.pos.set(27 + Math.sin(titleT * 0.11) * 2.5, 0, 3);
    signalman.group.position.copy(entity.pos);
    signalman.group.rotation.y = Math.atan2(cx - entity.pos.x, 7.6 - 3);
    signalman.setLampColor(0xffb45e);
    signalman.setAggression(0.12);
    signalman.update(dt, t, 0);
    torch.intensity = 0;
    const fill = scene.getObjectByName('torchFill'); if (fill) fill.intensity = 0;
  }
  if (G.mode === 'playing') {
    G.playSeconds += dt;
    updatePlayer(dt);
    updateEntity(dt, t);
    scanInteract();
    ambientEvents(dt);
    if (Math.floor(G.playSeconds) % 20 === 0 && !G._savedAt) { saveGame(); G._savedAt = true; }
    if (Math.floor(G.playSeconds) % 20 !== 0) G._savedAt = false;
  }
  if (G.mode === 'jumpscare') {
    signalman.update(dt, t, 0);
    camera.position.x += rand(-0.012, 0.012);
    camera.position.y += rand(-0.012, 0.012);
  }
  // doors swing
  for (const d of doors) {
    const target = d.open ? -1.85 : 0;
    d.angle = lerp(d.angle, target, dt * 5);
    d.pivot.rotation.y = d.angle;
  }
  // levers animate
  for (const l of G.levers || []) {
    const target = l.pulled ? -0.62 : 0.62;
    l.pivot.rotation.x = lerp(l.pivot.rotation.x, target, dt * 7);
  }
  // pickups bob/spin
  for (const pk of pickups) {
    if (pk.taken) continue;
    pk.group.position.y = pk.baseY + Math.sin(t * 2.2 + pk.group.position.x) * 0.035;
    pk.group.rotation.y += dt * 1.4;
  }
  // lamps flicker
  for (const l of lamps) {
    let v = l.base;
    if (l.dieT > 0) { l.dieT -= dt; v = Math.random() < 0.4 ? l.base * rand(0.05, 0.5) : 0; }
    else if (v > 0 && !G.settings?.reducedFlashing) {
      const n = Math.sin(t * 47 + l.flickerSeed) * Math.sin(t * 13.7 + l.flickerSeed * 2);
      v *= 0.92 + n * 0.08;
      if (Math.random() < 0.004) v *= 0.25;
    }
    l.light.intensity = v;
    l.bulbMat.emissiveIntensity = v > 0.5 ? 2.4 * (v / Math.max(l.base, 1)) : 0.05;
  }
  if (G.stoveGlow) G.stoveGlow.intensity = 3.2 + Math.sin(t * 9) * 0.7 + Math.sin(t * 23) * 0.4;
  if (G.stoveDoorMat) G.stoveDoorMat.emissiveIntensity = 0.85 + Math.sin(t * 7.3) * 0.25;
  // rain fall + wrap around camera
  if (rain) {
    const arr = rain.geometry.attributes.position.array;
    const fall = dt * 11;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i + 1] -= fall;
      arr[i] += dt * 1.6;
      if (arr[i + 1] < 0) arr[i + 1] = 17;
      if (arr[i] > 42) arr[i] = -42;
    }
    rain.geometry.attributes.position.needsUpdate = true;
  }
  // train arrival
  if (G.trainState === 'arriving') {
    train.position.x = Math.max(0, train.position.x - dt * 10.5);
    trainLight.intensity = 300;
    if (train.position.x <= 0) {
      G.trainState = 'arrived';
      steam.visible = true;
      audio.trainIdle();
      ui.setClock('3:18 AM');
      ui.toast('She is here. Board her — or end it in the stove fire. Choose.');
      setStage(8);
      ui.setObjective(STORY.objectives.choice);
      saveGame();
    }
  }
  if (steam?.visible) {
    steam.position.y = Math.sin(t * 1.7) * 0.08;
    steam.material.opacity = 0.13 + Math.sin(t * 2.3) * 0.04;
  }
  // auto quality: sustained low fps -> step down once
  if (G.settings?.quality === 'auto' && G.mode === 'playing') {
    fpsAcc += dt; fpsN++; fpsT += dt;
    if (fpsT > 4) {
      const fps = fpsN / fpsAcc;
      if (fps < 34 && G.quality === 'high') { G.quality = 'medium'; applyQuality(); }
      else if (fps < 26 && G.quality === 'medium') { G.quality = 'low'; applyQuality(); }
      fpsAcc = 0; fpsN = 0; fpsT = 0;
    }
  }
  renderer.render(scene, camera);
}
