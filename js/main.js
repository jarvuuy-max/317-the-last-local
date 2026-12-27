// 3:17 — The Last Local · main engine
// First-person psychological horror. Three.js r160. v2.0 realism: photo
// PBR surfaces (CC0, see textures.js) + PMREM night environment, moon
// shadows, wet-platform reflections; procedural fallback if photos fail.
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

// ---- environment registry (v1.1 land/vegetation/props) ----
// Instanced sets register per-quality counts; applyQuality trims .count
// (instances are ordered nearest-first, so low tier drops the far ones).
const ENV = { sets: [], fogSprites: [], splash: null, signalPool: null };
const BAR_SPOTS = []; // window/grille bars, instanced in one draw call
function envSet(mesh, high, medium, low) {
  ENV.sets.push({ mesh, counts: { high, medium, low } });
  return mesh;
}
// deterministic rng so the land layout is identical every visit
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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
  ui.setAudio(audio); // narration cues share main audio context (v1.1)
  G.settings = ui.readSettings();
  audio.onCaption = (t) => { if (G.settings.subtitles) ui.subtitle(t, 3200); };
  $('howto-body').innerHTML = (STORY.howToPlay || []).map((s) => `<p>${s}</p>`).join('');
  $('credits-body').innerHTML = (STORY.credits || []).map((s) => `<p>${s}</p>`).join('');

  setupRenderer();
  setLoading(35);
  tex = await makeTextures(THREE); // photo PBR overlay (live swap, fallback inside)
  setLoading(70);
  buildEnvironmentMap();
  tex._swapListeners?.push((target) => {
    for (const c of tex._clones || []) if (c.source === target.source) c.needsUpdate = true;
  });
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
  window.__lastLocal = { G, player, entity, colliders, lamps, teleport: (x, z, yaw) => { player.pos.set(x, 0, z); if (yaw !== undefined) player.yaw = yaw; },
    setStage: (n) => setStage(n), giveAll: () => { for (let i = 1; i <= 8; i++) G.pages.add(i); refreshPages(); },
    setQuality: (q) => { G.quality = q; applyQuality(); },
    envStats: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
      quality: G.quality, colliders: colliders.length, lamps: lamps.length, photos: tex.photoLoaded?.length ?? -1 }) };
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
  renderer.toneMappingExposure = 1.22;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0c1618);
  scene.fog = new THREE.FogExp2(0x0c1416, 0.0185);
  camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.08, 420);
  camera.position.set(-16, 2.0, 7.5);
  resize();
  addEventListener('resize', resize);
  // moon + ambient
  scene.add(new THREE.HemisphereLight(0x40566e, 0x141c12, 0.5));
  const moon = new THREE.DirectionalLight(0x9db8dc, 0.85);
  moon.position.set(-30, 42, 38);
  moon.castShadow = true; // long blue shadows across the wet platform
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.camera.left = -52; moon.shadow.camera.right = 52;
  moon.shadow.camera.top = 34; moon.shadow.camera.bottom = -34;
  moon.shadow.camera.near = 8; moon.shadow.camera.far = 130;
  moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.03;
  scene.add(moon);
  G.moon = moon;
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
  if (G.moon) G.moon.castShadow = q !== 'low';
  const sz = q === 'high' ? 2048 : 1024;
  if (torch.shadow.mapSize.x !== sz) { torch.shadow.mapSize.set(sz, sz); if (torch.shadow.map) { torch.shadow.map.dispose(); torch.shadow.map = null; } }
  if (rain) rain.visible = q !== 'low';
  // environment density tiers: trim instanced sets (nearest instances kept)
  for (const s of ENV.sets) s.mesh.count = Math.min(s.counts[q] ?? s.counts.high, s.mesh.instanceMatrix.count);
  ENV.fogSprites.forEach((sp, i) => { sp.visible = q === 'high' || (q === 'medium' && i % 2 === 0); });
  if (ENV.splash) ENV.splash.mesh.visible = q !== 'low';
  if (ENV.dust) ENV.dust.visible = q !== 'low';
}

// ---------------------------------------------------------------- world building
function mat(map, opts = {}) {
  return new THREE.MeshStandardMaterial({ map, roughness: 0.92, metalness: 0.02, envMapIntensity: 0.32, ...opts });
}
// photo PBR material: diff + roughness + normal from textures.js overlay,
// each at the same repeat; any missing map simply drops out (fallback).
function pbrMat(key, rx = 1, ry = 1, opts = {}) {
  const m = new THREE.MeshStandardMaterial({
    map: rep(tex[key], rx, ry), roughness: 1, metalness: 0.02, envMapIntensity: 0.38, ...opts,
  });
  if (tex.roughs?.[key]) m.roughnessMap = rep(tex.roughs[key], rx, ry);
  if (tex.normals?.[key]) {
    m.normalMap = rep(tex.normals[key], rx, ry);
    const ns = opts.normalScale ?? 0.75;
    m.normalScale = new THREE.Vector2(ns, ns);
  }
  return m;
}
// PMREM night environment from the procedural sky + lamp/moon glows, so wet
// stone, puddles and rail steel pick up real reflections (scene.environment).
function buildEnvironmentMap() {
  try {
    const env = new THREE.Scene();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 12),
      new THREE.MeshBasicMaterial({ map: tex.sky, side: THREE.BackSide }));
    env.add(dome);
    const lampGlow = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffa64d }));
    lampGlow.position.set(6, 7, -14); env.add(lampGlow);
    const lampGlow2 = lampGlow.clone(); lampGlow2.position.set(-18, 6, -10); env.add(lampGlow2);
    const moonBall = new THREE.Mesh(new THREE.SphereGeometry(3, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xcfe0f2 }));
    moonBall.position.set(-22, 30, 27); env.add(moonBall);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(env, 0.05).texture;
    pmrem.dispose();
  } catch (e) { /* reflections are garnish; game runs without */ }
}
function rep(texture, x, y) {
  const t = texture.clone(); t.needsUpdate = true; t.repeat.set(x, y);
  if (tex) (tex._clones ||= []).push(t); // so late photo swaps re-upload clones
  return t;
}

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

// ---- geometry merging / instancing helpers (environment perf) ----
// xf: clone a geometry and bake a transform into it, for merging.
function xf(geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  // locals, not module consts: init() runs buildWorld before later
  // top-level const declarations in this file are evaluated
  const g = geo.clone();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
  const m4 = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
  g.applyMatrix4(m4);
  return g;
}
function mergeGeo(parts) {
  let vCount = 0, iCount = 0;
  for (const g of parts) { vCount += g.attributes.position.count; iCount += g.index.count; }
  const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), uv = new Float32Array(vCount * 2);
  const idx = new (vCount > 65535 ? Uint32Array : Uint16Array)(iCount);
  let vo = 0, io = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, vo * 3);
    nor.set(g.attributes.normal.array, vo * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, vo * 2);
    const gi = g.index.array;
    for (let i = 0; i < gi.length; i++) idx[io + i] = gi[i] + vo;
    vo += g.attributes.position.count; io += gi.length;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}
function mergedMesh(parts, material, parent = scene) {
  const m = new THREE.Mesh(mergeGeo(parts), material);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}
// spoked wheel in local XY plane (axle along Z), merged to one mesh
function spokedWheel(r, material, spokes = 10) {
  const parts = [xf(new THREE.TorusGeometry(r, Math.max(0.028, r * 0.085), 8, 26))];
  parts.push(xf(new THREE.CylinderGeometry(r * 0.17, r * 0.17, r * 0.34, 10), 0, 0, 0, Math.PI / 2));
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    parts.push(xf(new THREE.CylinderGeometry(r * 0.035, r * 0.045, r * 0.94, 5),
      Math.cos(a) * r * 0.47, Math.sin(a) * r * 0.47, 0, 0, 0, a - Math.PI / 2));
  }
  const m = new THREE.Mesh(mergeGeo(parts), material);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
// instanced set from a list of {p:[x,y,z], r:[rx,ry,rz], s:[sx,sy,sz], c:Color}
function instanced(geo, material, list, { shadow = false, receive = true } = {}) {
  const mesh = new THREE.InstancedMesh(geo, material, list.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  list.forEach((it, i) => {
    if (it.q) q.copy(it.q); else q.setFromEuler(e.set(...(it.r || [0, 0, 0])));
    m4.compose(new THREE.Vector3(...it.p), q, new THREE.Vector3(...(it.s || [1, 1, 1])));
    mesh.setMatrixAt(i, m4);
    if (it.c) mesh.setColorAt(i, it.c);
  });
  mesh.castShadow = shadow; mesh.receiveShadow = receive;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
  return mesh;
}
// wet ground material: colour + matching roughness map at same repeat
function wetMat(map, roughMap, rx, ry, opts = {}) {
  const { normalMap, ...rest } = opts;
  const m = new THREE.MeshStandardMaterial({
    map: rep(map, rx, ry), roughnessMap: roughMap ? rep(roughMap, rx, ry) : null,
    roughness: 1, metalness: 0.03, envMapIntensity: 0.75, ...rest,
  });
  if (normalMap) { m.normalMap = rep(normalMap, rx, ry); m.normalScale = new THREE.Vector2(0.8, 0.8); }
  return m;
}

function buildSky() {
  const dome = new THREE.Mesh(new THREE.SphereGeometry(300, 28, 14),
    new THREE.MeshBasicMaterial({ map: tex.sky, side: THREE.BackSide, fog: false, depthWrite: false }));
  dome.renderOrder = -10;
  scene.add(dome);
  // moon disc + halo, aligned with the directional moonlight (-30,42,38)
  const dir = new THREE.Vector3(-30, 42, 38).normalize();
  const moonPos = dir.clone().multiplyScalar(272);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(11, 28),
    new THREE.MeshBasicMaterial({ color: 0xd9e4ea, fog: false, transparent: true, opacity: 0.92 }));
  disc.position.copy(moonPos);
  disc.lookAt(0, 0, 0);
  scene.add(disc);
  const halo = glowSprite(0xbdd2e4, 95);
  halo.material.fog = false;
  halo.material.opacity = 0.5;
  halo.position.copy(moonPos);
  scene.add(halo);
}

function buildGround(M) {
  const rng = mulberry(1911);
  // far land: monsoon grass with vertex-colour patchiness so the texture
  // repeat never reads as a flat tiled plane
  const geo = new THREE.PlaneGeometry(380, 280, 76, 56);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cGrass = new THREE.Color(0.62, 0.72, 0.58), cMud = new THREE.Color(1.05, 0.88, 0.66);
  const cDark = new THREE.Color(0.34, 0.4, 0.34), tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i) + 20;
    const n = Math.sin(x * 0.045 + z * 0.11) * Math.sin(z * 0.06 - x * 0.021)
      + Math.sin((x + z) * 0.013) * 0.8 + Math.sin(x * 0.31) * Math.sin(z * 0.27) * 0.22;
    tmp.copy(cGrass).lerp(cMud, clamp(n * 0.5 + 0.18, 0, 1));
    const dStation = Math.hypot(x, z - 6);
    if (dStation > 70) tmp.lerp(cDark, clamp((dStation - 70) / 90, 0, 0.75));
    colors.set([tmp.r, tmp.g, tmp.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const far = new THREE.Mesh(geo, wetMat(tex.grassGround, tex.roughs?.grassGround || tex.grassGroundRough, 52, 38, { vertexColors: true, envMapIntensity: 0.25 }));
  far.position.set(0, -1.36, 20);
  far.receiveShadow = true;
  scene.add(far);
  // track bed: wide wet ballast apron under both tracks
  const bed = plane(0, -1.24, 17, 230, 17.6, wetMat(tex.ballast, tex.roughs?.ballast || tex.ballastRough, 46, 3.6, { normalMap: tex.normals?.ballast, envMapIntensity: 0.45 }), 0, -Math.PI / 2);
  bed.receiveShadow = true;
  // cess path between platform foot and first track: churned wet earth
  plane(0, -1.22, 10.4, 150, 2.4, wetMat(tex.wetEarth, tex.roughs?.wetEarth || tex.wetEarthRough, 42, 1, { normalMap: tex.normals?.wetEarth }), 0, -Math.PI / 2);
  // yard behind the buildings, raised earth bank with wet-earth top
  const yardMat = wetMat(tex.wetEarth, tex.roughs?.wetEarth || tex.wetEarthRough, 26, 8, { normalMap: tex.normals?.wetEarth });
  box(0, -0.72, -26, 96, 1.32, 28, yardMat);
  // mud aprons at both platform ends (where carts and feet churn the ground)
  for (const sx of [-1, 1]) {
    plane(sx * 44, -1.3, 4, 20, 24, wetMat(tex.wetEarth, tex.roughs?.wetEarth || tex.wetEarthRough, 6, 7, { normalMap: tex.normals?.wetEarth }), 0, -Math.PI / 2);
    // ramp down from each platform end
    const ramp = box(sx * 38.6, -0.72, 3.5, 5.6, 0.35, 9.5, M.platform);
    ramp.rotation.z = sx * 0.21;
  }
  void rng;
}

function buildWorld() {
  const M = {
    concrete: pbrMat('concrete', 18, 4),
    platform: wetMat(tex.platformStone, tex.roughs?.platformStone || tex.platformStoneRough, 24, 4, { normalMap: tex.normals?.platformStone, envMapIntensity: 0.95 }),
    plaster: pbrMat('wallPlaster', 4, 1),
    plasterDamaged: pbrMat('plasterDamaged', 3, 1.2, { normalScale: 0.9 }),
    green: pbrMat('wallGreen', 4, 1),
    brick: pbrMat('brick', 5, 2.2, { normalScale: 0.9 }),
    rust: pbrMat('rustMetal', 1, 1, { metalness: 0.45, envMapIntensity: 0.55 }),
    corrugated: pbrMat('corrugated', 16, 2.4, { metalness: 0.35, envMapIntensity: 0.6 }),
    wood: pbrMat('wood', 1, 1), woodDark: pbrMat('woodDark', 1, 1),
    marble: pbrMat('marbleFloor', 5, 5, { envMapIntensity: 0.7 }),
    tiles: pbrMat('tiles', 3, 2, { envMapIntensity: 0.6 }),
    ballast: wetMat(tex.ballast, tex.roughs?.ballast || tex.ballastRough, 30, 3, { normalMap: tex.normals?.ballast, envMapIntensity: 0.45 }),
    bark: pbrMat('bark', 2, 2),
    sack: mat(tex.sackcloth, { roughness: 0.98 }),
    leaf: new THREE.MeshStandardMaterial({ map: tex.leafCluster, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1 }),
    tuft: new THREE.MeshStandardMaterial({ map: tex.grassTuft, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1 }),
    roof: pbrMat('roofTiles', 12, 3),
    paper: mat(tex.paper),
    iron: new THREE.MeshStandardMaterial({ color: 0x2b2f2e, roughness: 0.5, metalness: 0.75, envMapIntensity: 0.8 }),
    railSteel: new THREE.MeshStandardMaterial({ color: 0x8f9a9e, roughness: 0.24, metalness: 0.95, envMapIntensity: 1.2 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x10130f, roughness: 1 }),
    creamPaint: new THREE.MeshStandardMaterial({ color: 0x9c9076, roughness: 0.92, envMapIntensity: 0.3 }),
    redPaint: new THREE.MeshStandardMaterial({ color: 0x55241a, roughness: 0.92, envMapIntensity: 0.3 }),
  };
  G.M = M;

  buildSky();

  // ---- ground, platform, tracks
  buildGround(M);
  box(0, -0.55, 3.5, 72, 1.1, 11.4, M.platform);                    // platform slab (top y=0)
  box(0, 0.015, 8.55, 72, 0.03, 0.5, M.creamPaint);                // white safety line
  box(0, 0.015, 7.9, 72, 0.03, 0.28, M.redPaint);
  const sleeperList = [];
  const srng = mulberry(4177);
  for (const tz of [13.2, 20.5]) {                                 // two tracks
    box(0, -1.18, tz, 150, 0.25, 3.4, M.ballast);
    for (let x = -60; x <= 60; x += 1.1) {
      sleeperList.push({ p: [x + (srng() - 0.5) * 0.05, -1.0, tz + (srng() - 0.5) * 0.06],
        r: [0, (srng() - 0.5) * 0.035, 0],
        c: new THREE.Color().setHSL(0.08, 0.25, 0.32 + srng() * 0.3) });
    }
    for (const off of [-0.75, 0.75]) box(0, -0.88, tz + off, 150, 0.14, 0.09, M.railSteel);
  }
  // 220 sleepers, one draw call (was 220 meshes)
  instanced(new THREE.BoxGeometry(0.32, 0.12, 2.5), M.woodDark, sleeperList);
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
  buildRealismDetails(M);
  buildEnvironment(M);
  // all window + grille bars in one instanced draw
  instanced(new THREE.CylinderGeometry(0.018, 0.018, 1, 5), M.iron, BAR_SPOTS);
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
  wall((x1 + x2) / 2, z1, x2 - x1, t, h, name === 'godown' || name === 'toilets' ? M.brick : M.plasterDamaged); // back
  wall(x1, (z1 + z2) / 2, t, z2 - z1, h, M.plasterDamaged); // sides
  wall(x2, (z1 + z2) / 2, t, z2 - z1, h, M.plasterDamaged);
  // ceiling: dark corrugated/asbestos sheet underside (not roof tiles)
  const ceil = plane((x1 + x2) / 2, 4.36, (z1 + z2) / 2, x2 - x1, z2 - z1, M.corrugated, 0, Math.PI / 2);
  ceil.castShadow = false;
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
    for (let i = -2; i <= 2; i++) BAR_SPOTS.push({ p: [wx + i * 0.22, 2.45, z2 + 0.22], s: [1, 1.5, 1] });
  }
  // door
  makeDoor(doorX, z2, wide, name, M);
}

function makeDoor(x, z, wide, name, M) {
  const pivot = new THREE.Group(); pivot.position.set(x - wide / 2, 0, z); scene.add(pivot);
  const doorMat = pbrMat('doorWood', 1, 1);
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
  const light = new THREE.PointLight(color, lit ? 26 : 0, 19, 1.85);
  light.position.y = -0.15; g.add(light);
  const glow = glowSprite(color, 1.5); glow.position.y = -0.06; glow.material.opacity = lit ? 0.5 : 0; g.add(glow);
  const lamp = { group: g, light, bulbMat, glow, base: lit ? 26 : 0, x, z, flickerSeed: Math.random() * 100 };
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
  box(0, 1.0, 0, 1.05, 2.0, 0.55, pbrMat('rustMetal', 1, 1, { color: 0xc4d2c2, metalness: 0.4 }), false, g);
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
  for (const s of [-1, 1]) { // big spoked cart wheels under the stall
    const w = spokedWheel(0.52, M.woodDark, 12);
    w.position.set(s * 1.42, 0.52, 0);
    w.rotation.y = Math.PI / 2;
    ts.add(w);
  }
  cyl(-0.7, 1.42, 0.1, 0.24, 0.28, 0.45, M.rust, 12, ts);            // chai kettle drum
  for (let i = 0; i < 5; i++) cyl(0.3 + i * 0.17, 1.26, 0.35, 0.045, 0.035, 0.11, M.creamPaint, 8, ts);
  colliders.push({ minX: -15.95, maxX: -13.05, minZ: -0.25, maxZ: 1.05 });
  sign('RAJU TEA STALL', 'राजू चाय', -14.5, 2.35, 1.06, 2.5);
  // luggage trolley
  const tr = new THREE.Group(); tr.position.set(11, 0, 6.4); tr.rotation.y = 0.4; scene.add(tr);
  box(0, 0.5, 0, 1.9, 0.09, 1.0, M.wood, false, tr);
  for (const [dx, dz] of [[-0.8, -0.46], [0.8, -0.46], [-0.8, 0.46], [0.8, 0.46]]) {
    const w = spokedWheel(0.27, M.iron, 8);
    w.position.set(dx, 0.27, dz);
    tr.add(w);
  }
  // pull handle, resting tilted
  const handle = box(1.35, 0.42, 0, 0.85, 0.06, 0.06, M.iron, false, tr);
  handle.rotation.z = -0.35;
  box(1.72, 0.28, 0, 0.06, 0.06, 0.7, M.iron, false, tr);
  box(-0.3, 0.85, 0, 0.85, 0.55, 0.6, pbrMat('rustMetal', 1, 1, { color: 0xbfae8e, metalness: 0.35 }), false, tr); // trunk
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
  // (trees/land/props: buildEnvironment — instanced, quality-scaled)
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
  for (let x = -26.8; x <= -20.2; x += 0.42) BAR_SPOTS.push({ p: [x, 1.75, -6.5], s: [0.9, 1.3, 0.9] });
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


// ---- v2.0 realism details: framed real station photographs, extra
// Hindi/English signage, sagging cables, debris, damp decals, dust.
// Decoration only: no colliders, nothing on objective paths.
function buildRealismDetails(M) {
  const rng = mulberry(20261227);
  // framed prints of real Indian stations (CC BY / CC BY-SA, see licenses)
  const prints = [
    ['darjeeling', -13.5, 2.35, -11.8, 2.1, 0.95],
    ['howrah', -1.6, 2.35, -11.8, 1.9, 1.42],
    ['hyderabad', -23.5, 2.4, -11.8, 2.0, 0.9],
    ['bandra', 28, 2.3, -9.8, 0.95, 1.27],
  ];
  for (const [key, x, y, z, w, h] of prints) {
    if (!tex.photos?.[key]) continue;
    box(x, y, z - 0.035, w + 0.12, h + 0.12, 0.05, M.woodDark);
    const print = plane(x, y, z, w, h, new THREE.MeshStandardMaterial({
      map: tex.photos[key], roughness: 0.55, envMapIntensity: 0.5 }));
    print.rotation.z = (rng() - 0.5) * 0.02; // hung slightly crooked, decades ago
  }
  // more hand-painted boards, Hindi first like the real thing
  sign('धूम्रपान निषेध', 'NO SMOKING', -17.4, 2.62, -1.78, 2.3, 0, { bg: '#5a1f14' });
  sign('कृपया टिकट लें', 'PLEASE TAKE TICKET', -26.8, 2.62, -1.78, 2.6);
  sign('पेयजल', 'DRINKING WATER', 10.6, 2.62, -1.78, 2.3);
  sign('सामान घर', 'CLOAK ROOM', -8.2, 2.62, -1.78, 2.3);
  // sagging cables: along the canopy pillars and the station wall
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x0d0f0e, roughness: 0.9 });
  const cable = (a, b, sag) => {
    const mid = a.clone().lerp(b, 0.5); mid.y -= sag;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.016, 5), cableMat);
    tube.castShadow = false; scene.add(tube);
  };
  for (let x = -30; x < 24; x += 6)
    cable(new THREE.Vector3(x, 4.02, 5.6), new THREE.Vector3(x + 6, 4.02, 5.6), 0.34);
  for (let x = -33; x < 30; x += 7)
    cable(new THREE.Vector3(x, 3.92, -1.68), new THREE.Vector3(x + 7, 3.92, -1.68), 0.26);
  cable(new THREE.Vector3(24.5, 4.4, 9.8), new THREE.Vector3(28, 3.9, -1.68), 0.5); // to signal post
  // debris: broken brick, stone chips, crumpled scraps along the wall base
  const debris = [];
  for (let i = 0; i < 110; i++) {
    const alongWall = rng() < 0.62;
    debris.push({
      p: [-34 + rng() * 68, 0.035, alongWall ? -1.45 + rng() * 0.7 : 8.35 + rng() * 0.55],
      r: [rng() * 0.6, rng() * 6.28, rng() * 0.6],
      s: [0.05 + rng() * 0.16, 0.03 + rng() * 0.07, 0.05 + rng() * 0.13],
      c: new THREE.Color().setHSL(0.05 + rng() * 0.06, 0.25 + rng() * 0.3, 0.16 + rng() * 0.3),
    });
  }
  const debrisMesh = instanced(new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ roughness: 0.98 }), debris);
  debrisMesh.castShadow = false;
  envSet(debrisMesh, debris.length, 80, 40);
  // damp / soot decals bleeding up the front wall and under the canopy
  const decalMat = new THREE.MeshBasicMaterial({
    map: tex.fogPuff, color: 0x0a0d09, transparent: true, opacity: 0.42,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
  });
  for (let i = 0; i < 16; i++) {
    const d = plane(-33 + rng() * 65, 0.55 + rng() * 0.5, -1.8, 2.2 + rng() * 2.6, 1.1 + rng() * 0.9, decalMat);
    d.renderOrder = 2; d.castShadow = false;
  }
  for (let i = 0; i < 8; i++) { // streaks under windows
    const d = plane(-30 + rng() * 58, 1.45, -1.8, 0.7 + rng() * 0.5, 1.6, decalMat);
    d.renderOrder = 2; d.castShadow = false;
  }
  // dust motes hanging in the still air over the platform
  const N = 320, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = -32 + rng() * 62;
    pos[i * 3 + 1] = 0.3 + rng() * 3.1;
    pos[i * 3 + 2] = -1 + rng() * 9;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  ENV.dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    color: 0xd8c9a3, size: 0.05, map: tex.fogPuff, transparent: true, opacity: 0.3, depthWrite: false }));
  ENV.dustBase = pos.slice();
  scene.add(ENV.dust);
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
  // puddles: irregular mirror-smooth shapes, merged into one mesh.
  // [x, y, z, radius] — platform first, then the land around it.
  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x2a3844, roughness: 0.07, metalness: 0.0, envMapIntensity: 2.1,
    transparent: true, opacity: 0.9,
    polygonOffset: true, polygonOffsetFactor: -2,
  });
  const PUDDLES = [
    [-18, 0.028, 6.5, 1.6], [3, 0.028, 6.8, 2.0], [15, 0.028, 3.4, 1.3],
    [-27, 0.028, 3, 1.2], [24, 0.028, 7, 1.5], [-6, 0.028, 1.2, 1.1],
    [-11, 0.028, 7.9, 1.35], [8.5, 0.028, 1.0, 1.15], [-30.5, 0.028, 1.6, 1.45],
    [29.5, 0.028, 4.6, 1.25], [-2.5, 0.028, 7.6, 1.5], [19, 0.028, 8.1, 1.2],
    [-40, -1.26, 8, 2.2], [42, -1.26, 2, 2.4], [-44, -1.26, -4, 1.9],
    [45, -1.26, 12, 2.1], [-22, -1.19, 24.6, 1.7], [18, -1.19, 25, 1.8],
    [0, -1.19, 26.8, 2.0], [-38, -1.26, 11.5, 1.6], [38.5, -1.26, -6, 1.8],
  ];
  ENV.puddles = PUDDLES;
  const prng = mulberry(7331);
  const puddleParts = PUDDLES.map(([x, y, z, r]) => {
    const g = new THREE.CircleGeometry(r, 20);
    const p = g.attributes.position;
    for (let i = 1; i < p.count; i++) { // jitter rim so no two read as discs
      const k = 0.72 + prng() * 0.5;
      p.setXY(i, p.getX(i) * k, p.getY(i) * k * 0.78);
    }
    g.computeVertexNormals();
    return xf(g, x, y, z, -Math.PI / 2, 0, prng() * Math.PI);
  });
  const puddleMesh = mergedMesh(puddleParts, puddleMat);
  puddleMesh.castShadow = false;
  // fallen leaves / paper scraps, instanced
  const scrapList = [];
  const srng2 = mulberry(5150);
  for (let i = 0; i < 80; i++) {
    scrapList.push({
      p: [-34 + srng2() * 68, 0.032, -1.2 + srng2() * 9.6],
      r: [-Math.PI / 2, 0, srng2() * Math.PI * 2],
      s: [0.16 + srng2() * 0.3, 0.14 + srng2() * 0.24, 1],
      c: new THREE.Color().setHSL(0.09 + srng2() * 0.06, 0.35, 0.3 + srng2() * 0.4),
    });
  }
  const scraps = instanced(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshStandardMaterial({ map: tex.paper, roughness: 0.95, side: THREE.DoubleSide }), scrapList);
  scraps.castShadow = false;
}

// ---------------------------------------------------------------- environment (v1.1)
// Land around the station: trees, bushes, grass, creepers, carts with
// spoked wheels, fences, telegraph poles, distant silhouettes, fog.
// Everything instanced or merged; quality tiers trim instance counts.
// New colliders keep clear of doors, page spots, waypoints and objectives.
function addCol(x, z, hx, hz) {
  colliders.push({ minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz });
}

function buildEnvironment(M) {
  const rng = mulberry(3171911);
  const R = (a, b) => a + rng() * (b - a);
  const pickR = (arr) => arr[Math.floor(rng() * arr.length) % arr.length];

  // ---------- trees: instanced trunks + canopy blobs ----------
  const trees = [];
  const addTree = (x, z, gy, s = 1) => trees.push({ x, z, gy, s, lean: R(-0.07, 0.07), rot: rng() * 6.28 });
  for (let i = 0; i < 48; i++) addTree(R(-80, 80), R(28.5, 58), -1.36, R(0.85, 1.35));       // beyond tracks
  for (let i = 0; i < 18; i++) addTree(R(-80, -41), R(-18, 26), -1.36, R(0.8, 1.25));        // west
  for (let i = 0; i < 18; i++) addTree(R(41, 80), R(-18, 26), -1.36, R(0.8, 1.25));          // east
  for (let i = 0; i < 26; i++) { const x = R(-72, 72), z = R(-50, -23);                     // behind station
    addTree(x, z, (Math.abs(x) < 47 && z > -40) ? -0.06 : -1.36, R(0.9, 1.4)); }
  addTree(-38.6, -6.5, -1.3, 1.25); addTree(38.2, -8.5, -1.3, 1.15);                        // hero corners
  addTree(-40.5, 13.5, -1.36, 1.1); addTree(41, 15, -1.36, 1.2);
  trees.sort((a, b) => Math.hypot(a.x, a.z - 4) - Math.hypot(b.x, b.z - 4));
  const trunkList = [], canopyList = [], canopyCum = [0];
  for (const t of trees) {
    const trunkH = R(2.2, 5.0) * t.s, girth = R(0.8, 1.5) * t.s;
    trunkList.push({ p: [t.x, t.gy, t.z], r: [t.lean, t.rot, t.lean * 0.7], s: [girth, trunkH, girth],
      c: new THREE.Color().setHSL(0.07, 0.3, R(0.3, 0.55)) });
    const blobs = 3 + Math.floor(rng() * 3);
    for (let b = 0; b < blobs; b++) {
      const a = (b / blobs) * 6.28 + rng();
      const rad = (b === 0 ? 0 : R(0.9, 1.7) * t.s);
      canopyList.push({
        p: [t.x + Math.cos(a) * rad + t.lean * trunkH, t.gy + trunkH + R(0.4, 2.4) * t.s, t.z + Math.sin(a) * rad],
        r: [rng() * 3, rng() * 3, rng() * 3],
        s: [R(1.5, 2.6) * t.s, R(1.1, 1.9) * t.s, R(1.5, 2.6) * t.s],
        c: new THREE.Color().setHSL(R(0.28, 0.37), R(0.32, 0.5), R(0.05, 0.115)),
      });
    }
    canopyCum.push(canopyList.length);
  }
  const trunkGeo = new THREE.CylinderGeometry(0.13, 0.32, 1, 7);
  trunkGeo.translate(0, 0.5, 0);
  const trunks = instanced(trunkGeo, M.bark, trunkList, { shadow: true });
  envSet(trunks, trees.length, 78, 48);
  const canopyGeo = new THREE.IcosahedronGeometry(1, 1);
  { // jitter canopy verts (hash by position so shared corners stay welded)
    const p = canopyGeo.attributes.position, seen = new Map();
    for (let i = 0; i < p.count; i++) {
      const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join(',');
      if (!seen.has(key)) seen.set(key, 0.78 + mulberry(key.length * 977 + i)() * 0.5);
      const k = seen.get(key);
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
    }
    canopyGeo.computeVertexNormals();
  }
  const canopy = instanced(canopyGeo,
    new THREE.MeshStandardMaterial({ color: 0x77856f, roughness: 1, flatShading: true }), canopyList);
  envSet(canopy, canopyList.length, canopyCum[78], canopyCum[48]);

  // ---------- dead trees: recursive bare branches, one instanced set ----------
  const branchList = [];
  const up = new THREE.Vector3(0, 1, 0);
  function growBranch(origin, dir, len, radius, depth) {
    const end = origin.clone().addScaledVector(dir, len);
    const q = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
    branchList.push({ p: origin.toArray(), q, s: [radius * 2, len, radius * 2],
      c: new THREE.Color().setHSL(0.07, 0.18, R(0.16, 0.3)) });
    if (depth <= 0) return;
    const n = depth > 2 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const nd = dir.clone();
      nd.x += R(-0.55, 0.55); nd.z += R(-0.55, 0.55); nd.y += R(-0.12, 0.3);
      nd.normalize();
      growBranch(end, nd, len * R(0.62, 0.8), radius * 0.66, depth - 1);
    }
  }
  for (const [x, z, gy] of [[-20, 27.6, -1.36], [14, 28.2, -1.36], [34, 27.2, -1.36],
      [-42, 14, -1.36], [44, -2, -1.36], [-16, -20.5, -0.06], [22, -22, -0.06],
      [-46, -10, -1.36], [48, 18, -1.36], [6, 30, -1.36], [-33, 28.6, -1.36]]) {
    growBranch(new THREE.Vector3(x, gy, z),
      new THREE.Vector3(R(-0.14, 0.14), 1, R(-0.14, 0.14)).normalize(), R(2.2, 3.1), 0.17, 4);
  }
  const branchGeo = new THREE.CylinderGeometry(0.3, 0.5, 1, 5);
  branchGeo.translate(0, 0.5, 0);
  const branches = instanced(branchGeo, M.bark, branchList, { shadow: true });
  envSet(branches, branchList.length, Math.floor(branchList.length * 0.75), Math.floor(branchList.length * 0.45));

  // ---------- bushes ----------
  const bushList = [];
  const addBush = (x, y, z) => {
    const s = R(0.65, 1.6);
    bushList.push({ p: [x, y + s * 0.42, z], r: [0, rng() * 6.28, 0],
      s: [s, s * R(0.55, 0.8), s * R(0.8, 1.15)],
      c: new THREE.Color().setHSL(R(0.27, 0.36), R(0.3, 0.48), R(0.045, 0.1)) });
  };
  for (let i = 0; i < 26; i++) addBush(R(-35, 35), -1.3, R(9.7, 10.6));        // platform foot
  for (let i = 0; i < 16; i++) addBush(pickR([-1, 1]) * R(36.8, 39), -1.3, R(-7, 9)); // ends
  for (let i = 0; i < 8; i++) { const a = rng() * 6.28; addBush(-38 + Math.cos(a) * R(3.4, 5), -1.3, 6 + Math.sin(a) * R(3.4, 5)); }
  for (let i = 0; i < 20; i++) addBush(R(-44, 44), -0.06, R(-14.6, -13.2));    // behind buildings
  for (let i = 0; i < 42; i++) addBush(R(-68, 68), -1.36, R(24.4, 26.4));      // fence line
  for (let i = 0; i < 18; i++) addBush(R(-60, 60), -1.36, R(27, 34));          // beyond tracks
  bushList.sort((a, b) => Math.hypot(a.p[0], a.p[2] - 4) - Math.hypot(b.p[0], b.p[2] - 4));
  const bushes = instanced(canopyGeo,
    new THREE.MeshStandardMaterial({ color: 0x77856f, roughness: 1, flatShading: true }), bushList);
  envSet(bushes, bushList.length, 86, 46);

  // ---------- grass tufts (crossed alpha planes) ----------
  const tuftGeo = (() => {
    const verts = [], uvs = [], idx = [];
    for (let k = 0; k < 2; k++) {
      const a = k * Math.PI / 2, dx = Math.cos(a) * 0.5, dz = Math.sin(a) * 0.5, o = k * 4;
      verts.push(-dx, 0, -dz, dx, 0, dz, dx, 1, dz, -dx, 1, -dz);
      uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  })();
  const tuftList = [];
  const addTuft = (x, y, z, s = 1) => tuftList.push({
    p: [x, y, z], r: [0, rng() * 6.28, 0],
    s: [R(0.5, 0.95) * s, R(0.34, 0.72) * s, R(0.5, 0.95) * s],
    c: new THREE.Color().setHSL(R(0.24, 0.34), R(0.28, 0.45), R(0.15, 0.32)),
  });
  for (let i = 0; i < 300; i++) addTuft(R(-36, 36), -1.28, R(9.5, 11.2));       // platform foot / cess
  for (let i = 0; i < 150; i++) addTuft(R(-58, 58), -1.16, pickR([11.4, 15.3, 18.6, 22.7]) + R(-0.5, 0.5), 0.8); // ballast edges
  for (let i = 0; i < 130; i++) addTuft(R(-35, 35), 0.01, pickR([8.95, -1.68]) + R(-0.14, 0.14), 0.5); // platform cracks
  for (let i = 0; i < 60; i++) addTuft(R(-30, 24) + R(-0.5, 0.5), 0.01, 5.6 + R(-0.55, 0.55), 0.45);    // pillar bases
  for (let i = 0; i < 170; i++) addTuft(pickR([-1, 1]) * R(36.5, 52), -1.32, R(-12, 16));  // yard ends
  for (let i = 0; i < 160; i++) addTuft(R(-66, 66), -1.34, R(23.6, 29));        // fence / beyond
  for (let i = 0; i < 90; i++) addTuft(R(-45, 45), -0.04, R(-16, -12.6), 0.9);  // behind buildings
  tuftList.sort((a, b) => Math.hypot(a.p[0], a.p[2] - 4) - Math.hypot(b.p[0], b.p[2] - 4));
  const tufts = instanced(tuftGeo, M.tuft, tuftList, { receive: false });
  tufts.castShadow = false;
  envSet(tufts, tuftList.length, 620, 300);

  // ---------- creepers / vines ----------
  const creeperList = [];
  const addCreeper = (x, y, z, w, h, ry = 0) => creeperList.push({
    p: [x, y, z], r: [0, ry, 0], s: [w, h, 1],
    c: new THREE.Color().setHSL(R(0.27, 0.35), 0.38, R(0.18, 0.36)),
  });
  // front walls, in the gaps between windows / doors / posters
  for (const [x, w, h] of [[-33.8, 1.3, 3.4], [-29.3, 1.5, 3.9], [-18.2, 1.3, 3.1],
      [-16.4, 1.4, 3.7], [8.4, 1.3, 3.3], [20.2, 1.2, 2.9], [23.6, 1.4, 3.8], [31.7, 1.2, 3.2]])
    addCreeper(x, h / 2, -1.79, w, h);
  for (const x of [-24, -6, 6, 18]) addCreeper(x, 1.55, 5.4, 1.25, 3.1, Math.PI); // canopy pillars
  addCreeper(-39.6, 3.2, 7.8, 1.6, 6.4, 0.5); addCreeper(-36.4, 2.6, 4.4, 1.4, 5.2, -0.6); // water tower legs
  addCreeper(32.6, 1.8, 5.4, 1.1, 3.6, -Math.PI / 2);                              // footbridge
  const creepers = instanced(new THREE.PlaneGeometry(1, 1), M.leaf, creeperList, { receive: false });
  creepers.castShadow = false;
  // creeper fringe hanging over the platform edge face
  const fringe = plane(0, -0.52, 9.23, 72, 1.15,
    new THREE.MeshStandardMaterial({ map: rep(tex.leafCluster, 26, 1), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1 }));
  fringe.castShadow = false;

  buildEnvProps(M, rng, R, pickR);
}

function buildEnvProps(M, rng, R, pickR) {
  const boxG = new THREE.BoxGeometry(1, 1, 1);
  const cylG = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);

  // ---------- hand-carts with big spoked wheels ----------
  function handCart(x, z, ry, load) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
    const woodParts = [], ironParts = [];
    for (let i = 0; i < 5; i++) woodParts.push(xf(boxG, 0, 0.78, -0.56 + i * 0.28, 0, 0, 0, 2.3, 0.07, 0.25)); // bed planks
    for (const s of [-1, 1]) {
      woodParts.push(xf(boxG, 0, 1.02, s * 0.66, 0, 0, 0, 2.3, 0.4, 0.05));        // side boards
      woodParts.push(xf(cylG, 1.75, 0.42, s * 0.42, 0, 0, 1.12, 0.09, 1.7, 0.09)); // shafts to ground
      woodParts.push(xf(boxG, -1.05, 0.4, s * 0.5, 0, 0, 0.18, 0.09, 0.85, 0.09)); // rear legs
    }
    woodParts.push(xf(boxG, -1.13, 1.0, 0, 0, 0, 0, 0.05, 0.42, 1.36));            // tail board
    ironParts.push(xf(cylG, -0.25, 0.56, 0, Math.PI / 2, 0, 0, 0.11, 1.72, 0.11)); // axle
    mergedMesh(woodParts, M.wood, g);
    mergedMesh(ironParts, M.iron, g);
    for (const s of [-1, 1]) {
      const w = spokedWheel(0.56, M.woodDark, 12);
      w.position.set(-0.25, 0.56, s * 0.8);
      w.rotation.z = R(0, 3);
      if (load === 'broken' && s > 0) { w.rotation.x = 0.16; w.position.y = 0.5; } // buckled wheel
      g.add(w);
    }
    if (load === 'sacks') {
      for (let i = 0; i < 5; i++) {
        const sack = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), M.sack);
        sack.position.set(R(-0.75, 0.75), 1.05 + (i > 2 ? 0.42 : 0), R(-0.32, 0.32));
        sack.scale.set(1.15, 0.68, 0.9); sack.rotation.y = R(0, 3);
        sack.castShadow = sack.receiveShadow = true; g.add(sack);
      }
    } else {
      const c1 = box(-0.45, 1.18, 0, 0.95, 0.72, 0.95, M.woodDark, false, g); c1.rotation.y = 0.14;
      const c2 = box(0.62, 1.1, 0.08, 0.78, 0.58, 0.78, M.wood, false, g); c2.rotation.y = -0.2;
      const c3 = box(-0.3, 1.82, -0.05, 0.7, 0.55, 0.7, M.wood, false, g); c3.rotation.y = 0.4;
    }
    const hx = Math.abs(Math.cos(ry)) * 1.55 + Math.abs(Math.sin(ry)) * 0.95;
    const hz = Math.abs(Math.sin(ry)) * 1.55 + Math.abs(Math.cos(ry)) * 0.95;
    addCol(x, z, hx, hz);
    return g;
  }
  handCart(-28.4, 7.85, 0.3, 'sacks');
  handCart(27.6, 7.65, -0.5, 'broken');

  // ---------- second luggage trolley, trunk stack ----------
  {
    const tr = new THREE.Group(); tr.position.set(18.6, 0, 7.85); tr.rotation.y = -0.28; scene.add(tr);
    box(0, 0.52, 0, 2.0, 0.09, 1.05, M.woodDark, false, tr);
    for (const [dx, dz] of [[-0.85, -0.5], [0.85, -0.5], [-0.85, 0.5], [0.85, 0.5]]) {
      const w = spokedWheel(0.3, M.iron, 8); w.position.set(dx, 0.3, dz); tr.add(w);
    }
    const hnd = box(-1.45, 0.5, 0, 0.95, 0.06, 0.06, M.iron, false, tr); hnd.rotation.z = 0.3;
    box(-1.86, 0.64, 0, 0.06, 0.06, 0.72, M.iron, false, tr);
    box(-0.35, 0.92, 0, 1.0, 0.68, 0.72, pbrMat('rustMetal', 1, 1, { color: 0xaec2b4, metalness: 0.4 }), false, tr);
    box(0.62, 0.85, 0.05, 0.72, 0.52, 0.55, M.redPaint, false, tr);
    const roll = cyl(0.1, 1.42, -0.1, 0.17, 0.17, 1.15, M.sack, 10, tr); roll.rotation.z = Math.PI / 2; // bedroll
    addCol(18.6, 7.85, 1.35, 0.85);
  }

  // ---------- extra benches (merged), one broken ----------
  function benchMerged(x, z, ry, broken = false) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry;
    if (broken) { g.rotation.z = 0.07; g.position.y = -0.05; }
    scene.add(g);
    const wood = [], iron = [];
    for (let i = 0; i < 3; i++) wood.push(xf(boxG, 0, 0.46, -0.16 + i * 0.16, 0, 0, 0, 2.2, 0.06, 0.13));
    for (let i = 0; i < 2; i++) wood.push(xf(boxG, 0, 0.78 + i * 0.24, -0.3, -0.16, 0, 0, 2.2, 0.13, 0.05));
    if (broken) wood.push(xf(boxG, 0.4, 0.12, 0.55, 0.4, 0.5, 0, 1.5, 0.06, 0.13)); // fallen slat
    for (const s of [-0.95, 0.95]) iron.push(xf(boxG, s, 0.23, 0, 0, 0, 0, 0.09, 0.46, 0.5));
    mergedMesh(wood, M.wood, g);
    mergedMesh(iron, M.iron, g);
    addCol(x, z, 1.15, 0.42);
  }
  benchMerged(-33, 4.6, Math.PI);
  benchMerged(33, 4.6, Math.PI);
  benchMerged(-18.6, 8.25, Math.PI + 0.12, true);

  // ---------- barrels & sacks (instanced) ----------
  const barrelGeo = mergeGeo([
    xf(new THREE.CylinderGeometry(0.31, 0.31, 0.92, 14), 0, 0.46, 0),
    xf(new THREE.TorusGeometry(0.325, 0.022, 6, 20), 0, 0.24, 0, Math.PI / 2),
    xf(new THREE.TorusGeometry(0.325, 0.022, 6, 20), 0, 0.68, 0, Math.PI / 2),
  ]);
  const barrelList = [];
  const addBarrel = (x, y, z, tipped = false) => barrelList.push({
    p: [x, y + (tipped ? 0.32 : 0), z], r: tipped ? [Math.PI / 2, 0, R(0, 3)] : [0, R(0, 3), 0],
    c: new THREE.Color().setHSL(pickR([0.05, 0.35, 0.58]), R(0.15, 0.4), R(0.35, 0.65)),
  });
  addBarrel(-31.9, 0, 8.35); addBarrel(-31.2, 0, 8.5); addBarrel(-31.6, 0, 7.7, true);
  addBarrel(25.9, 0, 8.4); addBarrel(26.6, 0, 8.25);
  addBarrel(10.2, 0, -1.0); addBarrel(10.9, 0, -0.85);
  addBarrel(-17.8, 0, -1.0); addBarrel(-17.1, 0, -0.8, true);
  addBarrel(-20, -1.36, 24.2); addBarrel(16, -1.36, 24.4, true);
  addBarrel(-37.5, -1.3, 1.5); addBarrel(37.8, -1.3, -3.5);
  addBarrel(-20.5, 0, -0.95);
  instanced(barrelGeo, M.rust, barrelList, { shadow: true });
  addCol(-31.6, 8.15, 0.85, 0.75); addCol(26.25, 8.3, 0.8, 0.6);
  addCol(10.55, -0.92, 0.8, 0.55); addCol(-17.45, -0.9, 0.85, 0.6);
  addCol(-20.5, -0.95, 0.42, 0.42);

  const sackList = [];
  const addSackPile = (x, z, n, y = 0) => {
    for (let i = 0; i < n; i++) sackList.push({
      p: [x + R(-0.55, 0.55), y + 0.3 + (i > n - 3 ? 0.44 : 0), z + R(-0.4, 0.4)],
      r: [0, R(0, 3), 0], s: [R(1.0, 1.3), 0.66, R(0.85, 1.05)],
      c: new THREE.Color().setHSL(0.1, R(0.2, 0.4), R(0.42, 0.66)),
    });
  };
  addSackPile(17.3, -0.9, 5); addSackPile(-26.9, -0.9, 4); addSackPile(-34.1, 8.25, 3);
  addSackPile(21.8, 8.35, 4); addSackPile(-37.8, -2.5, 4, -1.3);
  const sackGeo = new THREE.SphereGeometry(0.44, 10, 8);
  instanced(sackGeo, M.sack, sackList, { shadow: true });
  addCol(17.3, -0.9, 0.95, 0.7); addCol(-26.9, -0.9, 0.9, 0.65);
  addCol(-34.1, 8.25, 0.8, 0.6); addCol(21.8, 8.35, 0.9, 0.65);

  crates(34, 1.0, 3, M); crates(-34.2, -0.8, 3, M);

  // ---------- sleeper stacks, spare rails, scattered stones ----------
  function sleeperStack(x, z, ry) {
    const parts = [];
    for (let layer = 0; layer < 4; layer++)
      for (let i = 0; i < 3; i++)
        parts.push(xf(boxG, R(-0.06, 0.06), 0.09 + layer * 0.17, -0.55 + i * 0.55, 0, R(-0.05, 0.05), 0, 2.5, 0.15, 0.34));
    const m = mergedMesh(parts, M.woodDark);
    m.position.set(x, 0, z); m.rotation.y = ry;
    addCol(x, z, 1.35, 0.95);
  }
  sleeperStack(-34, 6.9, 0.1);
  sleeperStack(31.5, -1.0, -0.06);
  // spare rail lengths: trackside pair + a short stack on the platform
  const railParts = [];
  for (const dz of [0, 0.32]) railParts.push(xf(boxG, -18, -1.12, 10.55 + dz, 0, 0.01, 0, 19, 0.15, 0.09));
  for (const dz of [0, 0.32]) railParts.push(xf(boxG, 21, -1.12, 23.7 + dz, 0, -0.01, 0, 17, 0.15, 0.09));
  for (let i = 0; i < 3; i++) railParts.push(xf(boxG, 28.6, 0.09 + i * 0.15, 8.62 + (i % 2) * 0.14, 0, 0.03, 0, 6.4, 0.14, 0.09));
  mergedMesh(railParts, M.railSteel);
  addCol(28.6, 8.68, 3.25, 0.3);
  const stoneList = [];
  for (let i = 0; i < 170; i++) {
    const zone = rng();
    const p = zone < 0.55 ? [R(-62, 62), -1.2, pickR([10.9, 15.6, 18.3, 23.1]) + R(-0.7, 0.7)]
      : [pickR([-1, 1]) * R(36.5, 55), -1.3, R(-12, 18)];
    const s = R(0.09, 0.34);
    stoneList.push({ p, r: [R(0, 3), R(0, 3), R(0, 3)], s: [s, s * 0.7, s],
      c: new THREE.Color().setHSL(0.08, R(0.05, 0.2), R(0.3, 0.6)) });
  }
  const stones = instanced(new THREE.DodecahedronGeometry(0.5, 0), M.ballast, stoneList);
  envSet(stones, stoneList.length, 110, 60);

  // ---------- fences with sagging wire ----------
  const postList = [], wirePts = [];
  function fenceRun(x1, z1, x2, z2, gy) {
    const len = Math.hypot(x2 - x1, z2 - z1), n = Math.floor(len / 3.2);
    let prev = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = lerp(x1, x2, t), z = lerp(z1, z2, t);
      const tilt = rng() < 0.14 ? R(-0.16, 0.16) : R(-0.03, 0.03);
      postList.push({ p: [x, gy, z], r: [tilt, R(0, 3), tilt * 0.6], s: [1, R(0.92, 1.05), 1],
        c: new THREE.Color().setHSL(0.07, 0.25, R(0.3, 0.55)) });
      if (prev) {
        for (const hgt of [0.62, 1.02]) {
          let px = prev[0], pz = prev[1];
          for (let sIdx = 1; sIdx <= 6; sIdx++) {
            const st = sIdx / 6;
            const wx = lerp(prev[0], x, st), wz = lerp(prev[1], z, st);
            const wy = gy + hgt - Math.sin(st * Math.PI) * 0.09;
            wirePts.push(px, gy + hgt - Math.sin((st - 1 / 6) * Math.PI) * 0.09, pz, wx, wy, wz);
            px = wx; pz = wz;
          }
        }
      }
      prev = [x, z];
    }
  }
  fenceRun(-72, 25.6, 72, 25.6, -1.36);          // far side of tracks
  fenceRun(-58, -17.5, 58, -17.5, -0.06);        // behind the station
  fenceRun(-36.6, -2, -36.6, 9.2, 0);            // platform end gates
  fenceRun(36.6, -2, 36.6, 9.2, 0);
  const fencePostGeo = new THREE.BoxGeometry(0.1, 1.18, 0.1);
  fencePostGeo.translate(0, 0.59, 0);
  const fencePosts = instanced(fencePostGeo, M.woodDark, postList);
  envSet(fencePosts, postList.length, Math.floor(postList.length * 0.8), Math.floor(postList.length * 0.55));
  const wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3));
  scene.add(new THREE.LineSegments(wireGeo,
    new THREE.LineBasicMaterial({ color: 0x46525a, transparent: true, opacity: 0.75 })));

  // ---------- telegraph poles + overhead wires along the track ----------
  const poleGeo = mergeGeo([
    xf(new THREE.CylinderGeometry(0.09, 0.14, 6.6, 7), 0, 3.3, 0),
    xf(boxG, 0, 6.25, 0, 0, 0, 0, 0.09, 0.11, 1.9),
    xf(boxG, 0, 5.65, 0, 0, 0, 0, 0.09, 0.11, 1.5),
    xf(cylG, 0, 6.42, -0.8, 0, 0, 0, 0.11, 0.16, 0.11), xf(cylG, 0, 6.42, 0.8, 0, 0, 0, 0.11, 0.16, 0.11),
    xf(cylG, 0, 5.82, -0.6, 0, 0, 0, 0.11, 0.16, 0.11), xf(cylG, 0, 5.82, 0.6, 0, 0, 0, 0.11, 0.16, 0.11),
  ]);
  const poleXs = [];
  for (let x = -63; x <= 63; x += 18) poleXs.push(x);
  instanced(poleGeo, M.woodDark, poleXs.map((x) => ({
    p: [x, -1.36, 24.1], r: [R(-0.015, 0.015), 0, R(-0.02, 0.02)],
    c: new THREE.Color().setHSL(0.07, 0.25, R(0.34, 0.5)),
  })), { shadow: true });
  const telePts = [];
  for (const [hgt, zo] of [[6.42, -0.8], [6.42, 0.8], [5.82, -0.6], [5.82, 0.6]]) {
    for (let i = 0; i < poleXs.length - 1; i++) {
      for (let sIdx = 0; sIdx < 10; sIdx++) {
        const t0 = sIdx / 10, t1 = (sIdx + 1) / 10;
        telePts.push(lerp(poleXs[i], poleXs[i + 1], t0), -1.36 + hgt - Math.sin(t0 * Math.PI) * 0.55, 24.1 + zo,
          lerp(poleXs[i], poleXs[i + 1], t1), -1.36 + hgt - Math.sin(t1 * Math.PI) * 0.55, 24.1 + zo);
      }
    }
  }
  const teleGeo = new THREE.BufferGeometry();
  teleGeo.setAttribute('position', new THREE.Float32BufferAttribute(telePts, 3));
  scene.add(new THREE.LineSegments(teleGeo,
    new THREE.LineBasicMaterial({ color: 0x39444c, transparent: true, opacity: 0.8 })));

  // ---------- distant signal gantry + signals ----------
  {
    const parts = [];
    for (const gz of [10.9, 23.4]) {
      parts.push(xf(cylG, 54, 2.4, gz, 0, 0, 0, 0.42, 7.6, 0.42));
      parts.push(xf(boxG, 54, 5.6, gz, 0, 0, 0, 1.3, 0.16, 0.16));
    }
    parts.push(xf(boxG, 54, 6.05, 17.15, 0, 0, 0, 0.22, 0.3, 13.2));   // main beam
    parts.push(xf(boxG, 54, 5.15, 17.15, 0, 0, 0, 0.14, 0.18, 13.2));  // lower chord
    for (let i = 0; i < 7; i++)                                          // truss diagonals
      parts.push(xf(boxG, 54, 5.6, 11.8 + i * 1.78, (i % 2 ? 0.72 : -0.72), 0, 0, 0.09, 0.09, 2.1));
    for (const sz of [13.2, 20.5]) parts.push(xf(boxG, 53.8, 4.55, sz, 0, 0, 0, 0.34, 1.05, 0.5)); // signal heads
    mergedMesh(parts, M.iron);
    for (const [sz, col] of [[13.2, 0xff2a18], [20.5, 0xffa028]]) {
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.14, 12),
        new THREE.MeshBasicMaterial({ color: col, fog: true }));
      dot.position.set(53.61, 4.8, sz); dot.rotation.y = -Math.PI / 2;
      scene.add(dot);
      const gl = glowSprite(col, 1.6); gl.position.set(53.5, 4.8, sz); gl.material.opacity = 0.55; scene.add(gl);
    }
  }
  for (const sx of [-1, 1]) { // distant home signals
    cyl(sx * 47, 1.1, 11.2, 0.06, 0.08, 4.9, M.iron, 7);
    box(sx * 47, 3.3, 11.2, 0.36, 0.85, 0.26, M.iron);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.11, 12),
      new THREE.MeshBasicMaterial({ color: 0xff2a18 }));
    dot.position.set(sx * 47, 3.52, 11.05); dot.rotation.y = Math.PI; scene.add(dot);
  }

  // ---------- distant hills + village silhouettes ----------
  const hillMat = new THREE.MeshBasicMaterial({ color: 0x0e1a13, fog: true });
  for (const [x, z, r, h] of [[-95, 105, 62, 20], [-25, 120, 78, 26], [55, 112, 66, 22],
      [120, 95, 55, 17], [-60, -105, 72, 24], [35, -115, 84, 27], [115, -90, 58, 18]]) {
    const hill = new THREE.Mesh(new THREE.ConeGeometry(r, h, 9), hillMat);
    hill.position.set(x, h / 2 - 2.5, z);
    hill.scale.z = 0.55;
    scene.add(hill);
  }
  const houseList = [], windowParts = [];
  const addHouse = (x, z, faceRy) => {
    const w = R(4.5, 8), h = R(2.8, 5.2), d = R(4, 6.5);
    houseList.push({ p: [x, h / 2 - 1.36, z], r: [0, R(-0.12, 0.12), 0], s: [w, h, d],
      c: new THREE.Color().setHSL(R(0.05, 0.12), R(0.1, 0.3), R(0.32, 0.55)) });
    const wins = Math.floor(R(0, 4));
    for (let i = 0; i < wins; i++) {
      const wx = x + R(-w / 3, w / 3), wy = R(0.4, h - 1.6), wz = z + Math.cos(faceRy) * (d / 2 + 0.03);
      windowParts.push(xf(new THREE.PlaneGeometry(0.55, 0.75), wx, wy, wz, 0, faceRy, 0));
    }
  };
  for (let i = 0; i < 13; i++) addHouse(R(-72, 72), R(46, 62), Math.PI);   // village beyond tracks
  for (let i = 0; i < 9; i++) addHouse(R(-66, 66), R(-56, -42), 0);        // behind the station
  instanced(boxG, new THREE.MeshStandardMaterial({ map: tex.brick, roughness: 1 }), houseList);
  if (windowParts.length) {
    const winMesh = mergedMesh(windowParts,
      new THREE.MeshBasicMaterial({ color: 0xd8923c, fog: true, transparent: true, opacity: 0.75 }));
    winMesh.castShadow = winMesh.receiveShadow = false;
  }

  // ---------- platform-end lamp posts (lit when power returns) ----------
  function addPostLamp(x, z) {
    const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
    cyl(0, 1.85, 0, 0.055, 0.085, 3.7, M.iron, 8, g);
    cyl(0, 0.22, 0, 0.17, 0.23, 0.44, M.iron, 10, g);
    const arm = box(0, 3.78, -0.42, 0.07, 0.07, 0.95, M.iron, false, g); arm.rotation.x = 0.18;
    box(0, 3.52, -0.82, 0.34, 0.1, 0.34, M.green, false, g);
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0x554a33, emissive: 0xffb45e, emissiveIntensity: 0.05 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), bulbMat);
    bulb.position.set(0, 3.38, -0.82); g.add(bulb);
    const light = new THREE.PointLight(0xffb45e, 0, 16, 1.9);
    light.position.set(0, 3.3, -0.82); g.add(light);
    const lamp = { group: g, light, bulbMat, base: 0, x, z: z - 0.82, flickerSeed: rng() * 100 };
    lamps.push(lamp); flickerLights.push(lamp);
    addCol(x, z, 0.2, 0.2);
    return lamp;
  }
  addPostLamp(-34.6, 6.9);
  addPostLamp(34.6, 6.9);

  // ---------- lamp light pools on the wet platform ----------
  const poolGeo = new THREE.CircleGeometry(1, 24);
  for (const lamp of lamps) {
    if (lamp.interior) continue;
    const pool = new THREE.Mesh(poolGeo, new THREE.MeshBasicMaterial({
      color: 0xff9a3e, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(lamp.x, 0.04, lamp.z + 0.55);
    pool.scale.set(3.0, 2.25, 1);
    pool.renderOrder = 2;
    scene.add(pool);
    lamp.pool = pool;
  }
  const signalPool = new THREE.Mesh(poolGeo, new THREE.MeshBasicMaterial({
    color: 0xff2a18, transparent: true, opacity: 0.13,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  signalPool.rotation.x = -Math.PI / 2;
  signalPool.position.set(24.5, 0.04, 8.55);
  signalPool.scale.set(2.3, 1.7, 1);
  signalPool.renderOrder = 2;
  scene.add(signalPool);
  ENV.signalPool = signalPool;

  // ---------- drinking-water standpipe ----------
  {
    const g = new THREE.Group(); g.position.set(-6.2, 0, 1.4); scene.add(g);
    cyl(0, 0.55, 0, 0.055, 0.07, 1.1, M.rust, 9, g);
    const spout = cyl(0, 1.02, 0.17, 0.04, 0.04, 0.36, M.rust, 8, g); spout.rotation.x = Math.PI / 2;
    cyl(0, 0.92, 0.32, 0.035, 0.045, 0.2, M.rust, 8, g);
    const valve = spokedWheel(0.13, M.redPaint, 6);
    valve.position.set(0, 1.22, 0); valve.rotation.x = Math.PI / 2; g.add(valve);
    cyl(0.34, 0.24, 0.38, 0.21, 0.16, 0.48, M.rust, 12, g); // bucket
    box(0, 0.05, 0.1, 0.95, 0.1, 0.95, M.concrete, false, g);
    sign('DRINKING WATER', 'पेय जल', -6.2, 2.15, -1.79, 2.1);
    addCol(-6.2, 1.4, 0.42, 0.42);
  }

  // ---------- signboards ----------
  for (const sx of [-1, 1]) { // platform-end name boards, both faces
    const x = sx * 32.8, z = 8.55;
    mergedMesh([xf(cylG, x - 1.5, 1.15, z, 0, 0, 0, 0.13, 2.3, 0.13),
      xf(cylG, x + 1.5, 1.15, z, 0, 0, 0, 0.13, 2.3, 0.13)], M.iron);
    box(x, 2.05, z, 3.9, 1.05, 0.09, M.green);
    sign('BHAIRAVPUR', 'भैरवपुर', x, 2.05, z + 0.06, 3.7);
    sign('BHAIRAVPUR', 'भैरवपुर', x, 2.05, z - 0.06, 3.7, Math.PI);
    addCol(x, z, 2.0, 0.22);
  }
  for (const x of [-12, 20]) { // trackside warnings facing the platform
    mergedMesh([xf(cylG, x - 0.8, -0.35, 10.85, 0, 0, 0, 0.11, 1.9, 0.11),
      xf(cylG, x + 0.8, -0.35, 10.85, 0, 0, 0, 0.11, 1.9, 0.11)], M.iron);
    sign('DO NOT CROSS THE TRACK', 'पटरी पार न करें', x, 0.42, 10.8, 2.6, Math.PI,
      { bg: '#5a1f14' });
  }
  sign('WAY OUT →', 'बाहर का रास्ता', 31.55, 2.5, 4.35, 2.0, -Math.PI / 2);

  // ---------- water-tower details ----------
  {
    const parts = [];
    for (const s of [-1, 1]) parts.push(xf(boxG, -38 + s * 0.26, 4.6, 9.05, 0, 0, 0, 0.06, 9.2, 0.06)); // ladder rails
    for (let i = 0; i < 20; i++) parts.push(xf(cylG, -38, 0.5 + i * 0.44, 9.05, 0, 0, Math.PI / 2, 0.045, 0.52, 0.045));
    parts.push(xf(cylG, -38, 4.4, 6, 0, 0, 0, 0.34, 8.8, 0.34));                 // down pipe
    for (const by of [9.35, 10.6, 11.85])                                        // tank bands
      parts.push(xf(new THREE.TorusGeometry(3.32, 0.045, 6, 36), -38, by, 6, Math.PI / 2));
    mergedMesh(parts, M.iron);
    const valve = spokedWheel(0.3, M.redPaint, 8);
    valve.position.set(-37.55, 1.15, 6.6); valve.rotation.y = Math.PI / 3; scene.add(valve);
    sign('WATER', 'पानी', -38, 10.6, 9.38, 2.6);
  }

  // ---------- ground fog patches ----------
  for (let i = 0; i < 18; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex.fogPuff, color: 0x8fa89c, transparent: true,
      opacity: R(0.05, 0.12), depthWrite: false,
    }));
    const zone = rng();
    if (zone < 0.45) sp.position.set(R(-70, 70), R(0.1, 1.1), R(26, 46));
    else if (zone < 0.7) sp.position.set(pickR([-1, 1]) * R(40, 62), R(0.1, 1.0), R(-10, 16));
    else if (zone < 0.88) sp.position.set(R(-55, 55), R(0.4, 1.4), R(-24, -15));
    else sp.position.set(pickR([-1, 1]) * R(30, 36), R(0.25, 0.7), R(6.5, 8.6));
    sp.scale.set(R(17, 34), R(3.6, 6.5), 1);
    sp.userData.vx = R(0.12, 0.4) * (rng() < 0.5 ? -1 : 1);
    scene.add(sp);
    ENV.fogSprites.push(sp);
  }

  // ---------- rain splash rings ----------
  const ringGeo = new THREE.RingGeometry(0.82, 1, 18);
  ringGeo.rotateX(-Math.PI / 2);
  const RINGS = 80;
  const splashMesh = new THREE.InstancedMesh(ringGeo, new THREE.MeshBasicMaterial({
    color: 0xaec6cc, transparent: true, opacity: 0.2,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  }), RINGS);
  splashMesh.castShadow = splashMesh.receiveShadow = false;
  splashMesh.renderOrder = 3;
  scene.add(splashMesh);
  const rings = [];
  for (let i = 0; i < RINGS; i++) rings.push({ x: 0, y: 0, z: 0, t: rng(), dur: R(0.55, 1.05), max: R(0.16, 0.4) });
  ENV.splash = { mesh: splashMesh, rings };
  for (const ring of rings) respawnRing(ring, rng);
}

function respawnRing(ring, rng = Math.random) {
  const roll = rng();
  if (roll < 0.3) {          // canopy drip line
    ring.x = -30 + rng() * 54; ring.y = 0.045; ring.z = 6.38 + (rng() - 0.5) * 0.3;
  } else if (roll < 0.38) {  // standpipe drip
    ring.x = -6.2 + (rng() - 0.5) * 0.3; ring.y = 0.045; ring.z = 1.75 + (rng() - 0.5) * 0.3;
  } else {                   // in a puddle
    const p = ENV.puddles[Math.floor(rng() * ENV.puddles.length)];
    ring.x = p[0] + (rng() - 0.5) * p[3] * 1.1;
    ring.y = p[1] + 0.017;
    ring.z = p[2] + (rng() - 0.5) * p[3] * 0.8;
  }
  ring.t = 0;
  ring.dur = 0.55 + rng() * 0.5;
  ring.max = 0.1 + rng() * 0.2;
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
  train.visible = false;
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
  rain = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x9db4c4, size: 0.09, map: tex.fogPuff, transparent: true, opacity: 0.4, depthWrite: false }));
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
      // keep distance, watch from the dark. v2.0 statue rule: while the
      // player is actually looking at him, he does not move at all.
      if (pDist > 17 && !playerObservingGhost()) { moveTarget = player.pos; speed = diff.patrol * 1.25; }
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
  // v2.0 ghost hooks (entity.js/audio.js own the behaviour; main only
  // feeds context): statue/twitch animation, presence vignette/FOV, and
  // proximity+looking audio all key off this one call.
  signalman.setContext({
    camera, playerPos: player.pos, state: e.state, active: G.entityActive,
    hiding: G.hiding, visible: !losBlocked(e.pos, player.pos),
    reducedFlashing: !!G.settings?.reducedFlashing,
  });
  signalman.update(dt, t, e.speed01);
  audio.setGhostPresence?.(signalman.getPresence());
  ghostReposition(dt);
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
// v2.0: is the player actually looking at him right now? (In view cone,
// line of sight clear, close enough to resolve.) Drives the statue rule
// in stalk and gates unobserved repositioning below.
function playerObservingGhost() {
  if (!G.entityActive || !camera) return false;
  const pDist = dist2D(player.pos, entity.pos);
  if (pDist > 28 || pDist < 0.01) return false;
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  const dot = (dir.x * (entity.pos.x - player.pos.x)
    + dir.z * (entity.pos.z - player.pos.z)) / pDist;
  return dot > 0.72 && !losBlocked(entity.pos, player.pos);
}
// v2.0: while unobserved he does not walk to his next haunt — he is simply
// elsewhere when you look back. Stalk: reappears at a waypoint 11.5-15 m
// away, out of sight (never inside the 11 m chase trigger). Patrol: if he
// has been far away and unseen for a while, he closes to 17-24 m so the
// pressure never fully leaves. Never during chase/search/scripted, never
// while hiding (almirahs stay fair), 16 s cooldown, chain-rattle cue.
function ghostReposition(dt) {
  const e = entity;
  if (!G.entityActive || G.hiding || G.mode !== 'playing') { e.unobsT = 0; return; }
  e.reposCd = Math.max(0, (e.reposCd || 0) - dt);
  if (playerObservingGhost()) { e.unobsT = 0; return; }
  e.unobsT = (e.unobsT || 0) + dt;
  const pDist = dist2D(player.pos, e.pos);
  const canStalk = e.state === 'stalk' && e.unobsT > 3.5 && pDist > 12;
  const canPatrol = e.state === 'patrol' && e.unobsT > 6 && pDist > 30;
  if ((!canStalk && !canPatrol) || e.reposCd > 0) return;
  const lo = canStalk ? 11.5 : 17;
  const hi = canStalk ? 15 : 24;
  const spots = WAYPOINTS.filter((w) => {
    const d = dist2D(w, player.pos);
    return d >= lo && d <= hi && losBlocked(w, player.pos);
  });
  if (!spots.length) return;
  e.pos.copy(spots[Math.floor(Math.random() * spots.length)]);
  e.unobsT = 0;
  e.reposCd = 16;
  G.entityFlicker = Math.max(G.entityFlicker || 0, 0.35);
  audio.ghostVanish?.(rand(-0.6, 0.6));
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
  signalman.scarePose(!!G.settings.reducedFlashing);
  signalman.setLampColor(0xff2010);
  // v2.0: the torch gutters as he takes you — his red lamp is the key
  // light for the scare, not a blown-out white chest at 0.85 m.
  if (torch) torch.intensity = Math.min(torch.intensity, 14);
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
  train.visible = true;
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
  train.position.x = 82; train.visible = false; steam.visible = false; trainLight.intensity = 0;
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
    train.position.x = 0; train.visible = true; steam.visible = true; trainLight.intensity = 260;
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
    if (l.pool) l.pool.material.opacity = 0.13 * clamp(v / 26, 0, 1);
    if (l.glow) l.glow.material.opacity = 0.5 * clamp(v / 26, 0, 1);
  }
  if (ENV.signalPool && G.signalLampMat)
    ENV.signalPool.material.color.copy(G.signalLampMat.emissive);
  // ground fog drift
  for (const sp of ENV.fogSprites) {
    if (!sp.visible) continue;
    sp.position.x += sp.userData.vx * dt;
    if (sp.position.x > 88) sp.position.x = -88;
    if (sp.position.x < -88) sp.position.x = 88;
  }
  // dust motes drifting in the lamp light
  if (ENV.dust && ENV.dust.visible) {
    const p = ENV.dust.geometry.attributes.position, base = ENV.dustBase;
    for (let i = 0; i < p.count; i++) {
      p.setY(i, base[i * 3 + 1] + Math.sin(t * 0.35 + i * 1.7) * 0.16);
      p.setX(i, base[i * 3] + Math.sin(t * 0.11 + i) * 0.35);
    }
    p.needsUpdate = true;
  }
  // rain splash rings
  if (ENV.splash && ENV.splash.mesh.visible) {
    const { mesh, rings } = ENV.splash;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
    const col = new THREE.Color();
    rings.forEach((ring, i) => {
      ring.t += dt;
      const k = ring.t / ring.dur;
      if (k >= 1) respawnRing(ring);
      const s = ring.max * (0.22 + 0.78 * Math.min(k, 1));
      pv.set(ring.x, ring.y, ring.z);
      sv.set(s, 1, s);
      m4.compose(pv, q, sv);
      mesh.setMatrixAt(i, m4);
      const fade = (1 - Math.min(k, 1)) * 0.85;
      mesh.setColorAt(i, col.setRGB(fade, fade, fade));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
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
