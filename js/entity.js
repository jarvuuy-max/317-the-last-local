// entity.js — The Signalman
// 3:17 — The Last Local
//
// A ~2.3 m tall figure with wrong proportions: narrow shoulders, arms that
// hang far too low, elongated fingers, a long dark coat, an old railway cap,
// and a pale featureless oval face with two dark eye pits. One hand carries a
// caged signal lamp on a short chain; it swings like a pendulum against the
// walk cycle. No external assets — primitives plus two small in-file canvas
// textures (coat grime, lamp glow). Group origin is at the feet (y = 0 is
// ground) and the figure faces +Z when group.rotation.y === 0.

const AMBER = 0xffa63d;

// ---------------------------------------------------------------------------
// Small canvas textures (guarded so the module also loads headlessly)
// ---------------------------------------------------------------------------

function makeCoatTexture(THREE) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');

  // Near-black bottle-green cloth base.
  g.fillStyle = '#14181a';
  g.fillRect(0, 0, 256, 256);

  // Vertical rain streaks / grime runs.
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * 256;
    const w = 1 + Math.random() * 5;
    const len = 40 + Math.random() * 216;
    const dark = Math.random() < 0.7;
    g.fillStyle = dark
      ? `rgba(4,6,6,${0.10 + Math.random() * 0.22})`
      : `rgba(88,96,88,${0.04 + Math.random() * 0.07})`;
    g.fillRect(x, Math.random() * 60, w, len);
  }
  // Soot blotches, heavier toward the hem (bottom of texture).
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * 256;
    const y = 90 + Math.random() * 166;
    const r = 2 + Math.random() * 14;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(0,0,0,${0.10 + Math.random() * 0.20})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  // Faint horizontal weave lines.
  g.fillStyle = 'rgba(255,255,255,0.025)';
  for (let y = 0; y < 256; y += 3) g.fillRect(0, y, 256, 1);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeGlowTexture(THREE) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.32)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.08)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// Builder helpers
// ---------------------------------------------------------------------------

function mesh(THREE, geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = false;
  return m;
}

// A limb segment: cylinder built hanging down -Y from its pivot, so rotating
// the pivot swings the limb naturally from shoulder / elbow / hip.
function limb(THREE, mat, rTop, rBottom, length) {
  const pivot = new THREE.Group();
  const seg = mesh(
    THREE,
    new THREE.CylinderGeometry(rTop, rBottom, length, 10),
    mat,
    0, -length / 2, 0,
  );
  pivot.add(seg);
  return pivot;
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, k) => a + (b - a) * k;

// ---------------------------------------------------------------------------
// The Signalman
// ---------------------------------------------------------------------------

export function createSignalman(THREE) {
  const group = new THREE.Group();
  group.name = 'Signalman';

  // --- Materials -----------------------------------------------------------
  const coatTex = makeCoatTexture(THREE);
  const coatMat = new THREE.MeshStandardMaterial({
    color: coatTex ? 0xbfc4bd : 0x161a1c, // texture carries the darkness
    roughness: 0.85,
    metalness: 0.05, // faint wet sheen under the platform lamps
  });
  if (coatTex) coatMat.map = coatTex;
  const coatDarkMat = new THREE.MeshStandardMaterial({
    color: 0x0d1012, roughness: 0.88, metalness: 0.04,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xb9b4a6, roughness: 0.62, metalness: 0.0, // pale grey, waxy
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x050505, roughness: 1.0, metalness: 0.0, // pits, not eyes
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0x8a6a33, roughness: 0.38, metalness: 0.85,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x2a2c2e, roughness: 0.55, metalness: 0.7,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: 0x1a2226, roughness: 0.8, metalness: 0.05,
  });
  const peakMat = new THREE.MeshStandardMaterial({
    color: 0x0a0c0d, roughness: 0.25, metalness: 0.2, // polished cap peak
  });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: 0x4a2018, roughness: 0.95, metalness: 0.0, // oxide red, faded
  });
  const trouserMat = new THREE.MeshStandardMaterial({
    color: 0x1c1e20, roughness: 0.92, metalness: 0.0,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: 0x0b0b0c, roughness: 0.35, metalness: 0.1,
  });
  const lampCoreMat = new THREE.MeshStandardMaterial({
    color: AMBER,
    emissive: AMBER,
    emissiveIntensity: 2.6,
    roughness: 0.4,
    metalness: 0.0,
  });
  const lampGlassMat = new THREE.MeshStandardMaterial({
    color: AMBER,
    emissive: AMBER,
    emissiveIntensity: 0.85,
    transparent: true,
    opacity: 0.35,
    roughness: 0.15,
    metalness: 0.0,
    depthWrite: false,
  });

  // --- Body root (bob / sway / shake applied here) -------------------------
  const body = new THREE.Group();
  group.add(body);

  // Legs under the coat — thin, mostly hidden, shoes too long.
  function makeLeg(side) {
    const hip = limb(THREE, trouserMat, 0.065, 0.05, 0.92);
    hip.position.set(0.10 * side, 0.98, 0);
    const shoe = mesh(
      THREE, new THREE.BoxGeometry(0.10, 0.07, 0.30), shoeMat,
      0, -0.935, 0.065,
    );
    hip.add(shoe);
    body.add(hip);
    return hip;
  }
  const legR = makeLeg(-1); // his right = -X when facing +Z
  const legL = makeLeg(1);

  // Long coat skirt: tapered cylinder pivoting at the waist so the hem can
  // lag and sway behind the walk. Bottom hem sits ~0.12 m off the ground.
  const coatSkirt = new THREE.Group();
  coatSkirt.position.y = 1.18;
  body.add(coatSkirt);
  const skirtMesh = mesh(
    THREE,
    new THREE.CylinderGeometry(0.235, 0.385, 1.08, 18, 1, true),
    coatMat, 0, -0.52, 0,
  );
  skirtMesh.material = coatMat;
  skirtMesh.receiveShadow = true;
  coatSkirt.add(skirtMesh);
  const hem = mesh(
    THREE, new THREE.TorusGeometry(0.385, 0.016, 8, 28), coatDarkMat,
    0, -1.06, 0,
  );
  hem.rotation.x = Math.PI / 2;
  coatSkirt.add(hem);

  // Torso: narrow, slightly hunched proportions.
  const torso = mesh(
    THREE, new THREE.CylinderGeometry(0.19, 0.24, 0.70, 16), coatMat,
    0, 1.52, 0,
  );
  torso.scale.z = 0.78; // flattened front-to-back — not a barrel
  torso.receiveShadow = true;
  body.add(torso);

  // Belt at the waist.
  const belt = mesh(
    THREE, new THREE.CylinderGeometry(0.248, 0.255, 0.07, 16), coatDarkMat,
    0, 1.20, 0,
  );
  belt.scale.z = 0.8;
  body.add(belt);

  // Collar ring + oxide-red scarf knotted at the throat.
  const collar = mesh(
    THREE, new THREE.CylinderGeometry(0.115, 0.175, 0.14, 14, 1, true),
    coatDarkMat, 0, 1.86, 0,
  );
  body.add(collar);
  const scarf = mesh(
    THREE, new THREE.TorusGeometry(0.085, 0.032, 8, 18), scarfMat,
    0, 1.845, 0.01,
  );
  scarf.rotation.x = Math.PI / 2 - 0.18;
  body.add(scarf);

  // Lapels: two thin angled panels down the chest.
  for (const side of [-1, 1]) {
    const lapel = mesh(
      THREE, new THREE.BoxGeometry(0.085, 0.42, 0.018), coatDarkMat,
      0.075 * side, 1.62, 0.145,
    );
    lapel.rotation.set(-0.10, 0.28 * side, 0.16 * side);
    body.add(lapel);
  }
  // Brass buttons, single column.
  for (let i = 0; i < 3; i++) {
    body.add(mesh(
      THREE, new THREE.SphereGeometry(0.016, 8, 8), brassMat,
      0, 1.48 - i * 0.14, 0.175 - i * 0.008,
    ));
  }

  // Narrow shoulders — small rounded caps, too close together for his height.
  for (const side of [-1, 1]) {
    const shoulder = mesh(
      THREE, new THREE.SphereGeometry(0.085, 12, 10), coatMat,
      0.20 * side, 1.79, 0,
    );
    shoulder.scale.set(1, 0.82, 0.95);
    body.add(shoulder);
  }

  // --- Head ----------------------------------------------------------------
  // Long neck, then a pale featureless oval. No nose, no mouth, no ears —
  // just two dark pits where eyes should be.
  const neck = mesh(
    THREE, new THREE.CylinderGeometry(0.052, 0.062, 0.20, 10), skinMat,
    0, 1.92, 0,
  );
  body.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.94, 0); // pivot at the base of the skull
  body.add(headPivot);

  const head = mesh(
    THREE, new THREE.SphereGeometry(0.155, 24, 20), skinMat, 0, 0.155, 0,
  );
  head.scale.set(0.88, 1.22, 0.96); // elongated oval, top of head ~2.27 m
  headPivot.add(head);

  for (const side of [-1, 1]) {
    const pit = mesh(
      THREE, new THREE.SphereGeometry(0.027, 12, 10), eyeMat,
      0.053 * side, 0.185, 0.128, // inset into the oval's front
    );
    pit.scale.set(1, 1.35, 0.55); // vertical pits, sunken
    pit.castShadow = false;
    headPivot.add(pit);
  }

  // Old railway cap: tapered crown, band, polished peak, brass badge.
  const cap = new THREE.Group();
  cap.position.set(0, 0.262, 0.005);
  cap.rotation.x = 0.06; // worn slightly too far forward
  headPivot.add(cap);

  const crown = mesh(
    THREE, new THREE.CylinderGeometry(0.145, 0.125, 0.105, 18), capMat,
    0, 0.035, 0,
  );
  crown.scale.z = 1.06;
  cap.add(crown);
  const capTop = mesh(
    THREE, new THREE.CylinderGeometry(0.15, 0.145, 0.022, 18), capMat,
    0, 0.095, 0,
  );
  capTop.scale.z = 1.06; // cap top ~2.30 m overall
  cap.add(capTop);
  const capBand = mesh(
    THREE, new THREE.CylinderGeometry(0.128, 0.13, 0.045, 18), coatDarkMat,
    0, -0.012, 0,
  );
  capBand.scale.z = 1.06;
  cap.add(capBand);
  // Peak: half-disc jutting over the eye pits.
  const peak = mesh(
    THREE,
    new THREE.CylinderGeometry(0.135, 0.135, 0.014, 18, 1, false, -Math.PI / 2, Math.PI),
    peakMat, 0, -0.028, 0.055,
  );
  peak.rotation.x = 0.10;
  cap.add(peak);
  const badge = mesh(
    THREE, new THREE.CylinderGeometry(0.022, 0.022, 0.008, 12), brassMat,
    0, 0.01, 0.132,
  );
  badge.rotation.x = Math.PI / 2;
  cap.add(badge);

  // --- Arms ----------------------------------------------------------------
  // Far too long. The left arm hangs past the knee with elongated fingers;
  // the right is bent forward, carrying the lamp.

  // Left arm (+X), hanging.
  const armL = limb(THREE, coatMat, 0.058, 0.048, 0.56);
  armL.position.set(0.205, 1.78, 0);
  body.add(armL);
  const foreL = limb(THREE, coatMat, 0.046, 0.038, 0.56);
  foreL.position.y = -0.56;
  armL.add(foreL);
  const handL = mesh(
    THREE, new THREE.SphereGeometry(0.05, 12, 10), skinMat, 0, -0.60, 0,
  );
  handL.scale.set(0.8, 1.5, 0.9);
  foreL.add(handL);
  // Four elongated fingers (incl. an angled thumb), ~0.22 m long.
  const fingerGeo = new THREE.CylinderGeometry(0.009, 0.006, 0.22, 6);
  const fingerSpread = [-0.032, -0.011, 0.011, 0.032];
  fingerSpread.forEach((fx, i) => {
    const f = mesh(THREE, fingerGeo, skinMat, fx, -0.76, 0.004);
    f.rotation.z = fx * 2.2; // slight splay
    f.rotation.x = i === 0 ? -0.35 : 0.06; // thumb curls forward
    if (i === 0) f.position.x = -0.045;
    foreL.add(f);
  });

  // Right arm (-X), bent to carry the lamp.
  const armR = limb(THREE, coatMat, 0.058, 0.048, 0.50);
  armR.position.set(-0.205, 1.78, 0);
  body.add(armR);
  const foreR = limb(THREE, coatMat, 0.046, 0.038, 0.46);
  foreR.position.y = -0.50;
  armR.add(foreR);
  const handR = mesh(
    THREE, new THREE.SphereGeometry(0.05, 12, 10), skinMat, 0, -0.50, 0,
  );
  handR.scale.set(0.85, 1.35, 0.95);
  foreR.add(handR);
  // Two fingers curled around the lamp chain.
  for (const fx of [-0.022, 0.018]) {
    const f = mesh(
      THREE, new THREE.CylinderGeometry(0.009, 0.006, 0.13, 6), skinMat,
      fx, -0.575, 0.028,
    );
    f.rotation.x = -0.9;
    foreR.add(f);
  }

  // --- Signal lamp ---------------------------------------------------------
  // Hangs from the right hand on a short chain; lampPivot is the pendulum
  // pivot at the grip point.
  const lampPivot = new THREE.Group();
  lampPivot.position.set(0, -0.53, 0.01);
  foreR.add(lampPivot);

  // Chain: two alternating links.
  for (let i = 0; i < 2; i++) {
    const link = mesh(
      THREE, new THREE.TorusGeometry(0.02, 0.005, 6, 12), ironMat,
      0, -0.035 - i * 0.045, 0,
    );
    link.rotation.y = i * (Math.PI / 2);
    lampPivot.add(link);
  }

  const lamp = new THREE.Group();
  lamp.position.y = -0.13; // lamp body hangs below the chain
  lampPivot.add(lamp);

  // Carry handle arc over the top.
  const handle = mesh(
    THREE, new THREE.TorusGeometry(0.055, 0.007, 6, 16, Math.PI), ironMat,
    0, 0.02, 0,
  );
  lamp.add(handle);
  // Brass top cap (chimney cone) and base tray.
  lamp.add(mesh(
    THREE, new THREE.CylinderGeometry(0.028, 0.075, 0.07, 14), brassMat,
    0, -0.015, 0,
  ));
  lamp.add(mesh(
    THREE, new THREE.CylinderGeometry(0.078, 0.062, 0.045, 14), brassMat,
    0, -0.245, 0,
  ));
  // Cage: four vertical wires + two rings around the glass.
  const wireGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.185, 5);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    lamp.add(mesh(
      THREE, wireGeo, ironMat,
      Math.cos(a) * 0.068, -0.14, Math.sin(a) * 0.068,
    ));
  }
  for (const ry of [-0.055, -0.225]) {
    const ring = mesh(
      THREE, new THREE.TorusGeometry(0.068, 0.005, 6, 20), ironMat, 0, ry, 0,
    );
    ring.rotation.x = Math.PI / 2;
    lamp.add(ring);
  }
  // Glass chimney + emissive flame core.
  const glass = mesh(
    THREE, new THREE.CylinderGeometry(0.052, 0.058, 0.165, 14, 1, true),
    lampGlassMat, 0, -0.14, 0,
  );
  glass.castShadow = false;
  lamp.add(glass);
  const core = mesh(
    THREE, new THREE.SphereGeometry(0.034, 14, 12), lampCoreMat, 0, -0.145, 0,
  );
  core.scale.y = 1.45; // teardrop flame
  core.castShadow = false;
  lamp.add(core);

  // The light itself + a soft additive halo so the lamp reads through fog.
  const lampLight = new THREE.PointLight(AMBER, 12, 9, 1.8);
  lampLight.position.y = -0.145;
  lamp.add(lampLight);

  const glowTex = makeGlowTexture(THREE);
  const glowMat = new THREE.SpriteMaterial({
    color: AMBER,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  if (glowTex) glowMat.map = glowTex;
  const glow = new THREE.Sprite(glowMat);
  glow.scale.set(0.85, 0.85, 1);
  glow.position.y = -0.145;
  lamp.add(glow);

  group.userData.lampLight = lampLight;

  // --- Animation state -----------------------------------------------------
  let aggression = 0;        // target, set by setAggression
  let aggressionSmooth = 0;  // eased value actually posed
  let walkPhase = 0;
  let scareTimer = 0;        // seconds remaining in scare pose
  let twitchCooldown = 2.5;  // idle head-twitch scheduling
  let twitchTimer = 0;
  let twitchDir = 1;
  let twitchAxis = 0;        // 0 = yaw snap, 1 = tilt snap

  function setLampColor(hex) {
    const c = new THREE.Color(hex);
    lampLight.color.copy(c);
    lampCoreMat.color.copy(c);
    lampCoreMat.emissive.copy(c);
    lampGlassMat.color.copy(c);
    lampGlassMat.emissive.copy(c);
    glowMat.color.copy(c);
  }

  function setAggression(level01) {
    aggression = clamp01(level01 || 0);
  }

  // Jumpscare close-up: head snaps sideways, lamp thrust up toward the
  // camera. Applied instantly here, then held/decayed by update() for ~1 s.
  function scarePose() {
    scareTimer = 1.0;
    headPivot.rotation.set(0.34, 0.30, 0.58);
    armR.rotation.set(-1.30, 0, -0.10);
    foreR.rotation.set(-0.12, 0, 0);
    lampPivot.rotation.set(0.87, 0, 0.12); // hang-compensated, thrust forward
    body.rotation.x = 0.20;
  }

  function update(dt, t, speed01) {
    dt = Math.min(Math.max(dt || 0, 0), 0.1);
    const speed = clamp01(speed01 || 0);
    const agg = aggressionSmooth +=
      (aggression - aggressionSmooth) * (1 - Math.exp(-dt * 2.2));

    // Scare factor: full hold, then ease out over the last ~0.35 s.
    if (scareTimer > 0) scareTimer = Math.max(0, scareTimer - dt);
    const scare = scareTimer > 0.35 ? 1 : scareTimer / 0.35;

    // Walk cycle phase advances with ground speed; freezes when standing.
    walkPhase += dt * speed * 5.4;
    const ph = walkPhase;
    const stride = Math.sin(ph);
    const stride2 = Math.sin(ph * 2);

    // Breathing — always present, even standing still in the dark.
    const breath = Math.sin(t * 0.85) * 0.5 + Math.sin(t * 0.53 + 1.7) * 0.5;

    // Whole-body shake once he is truly hunting.
    const shakeAmt = agg > 0.7 ? (agg - 0.7) / 0.3 : 0;
    const shakeX = shakeAmt * 0.006 * Math.sin(t * 47.0);
    const shakeZ = shakeAmt * 0.006 * Math.sin(t * 39.0 + 1.3);

    // Body: walk bob + lateral sway, breathing, aggression hunch, scare lurch.
    body.position.y =
      Math.abs(Math.cos(ph)) * 0.055 * speed +
      breath * 0.006 * (1 - speed) -
      agg * 0.045; // sinks lower as aggression rises
    body.position.x = shakeX;
    body.rotation.z =
      stride * 0.045 * speed + breath * 0.008 * (1 - speed) + shakeZ;
    body.rotation.y = -stride * 0.07 * speed; // shoulders counter-rotate
    body.rotation.x = lerp(
      0.03 + agg * 0.14 + Math.abs(stride2) * 0.012 * speed,
      0.20, scare,
    );

    // Coat hem lags behind the stride, plus a slow idle drift.
    coatSkirt.rotation.x =
      Math.sin(ph - 0.9) * 0.07 * speed + Math.sin(t * 0.6) * 0.012;
    coatSkirt.rotation.z =
      Math.cos(ph - 0.7) * 0.055 * speed + Math.sin(t * 0.43 + 2.0) * 0.010;

    // Legs alternate; barely visible below the hem, but the shoes tell.
    legL.rotation.x = stride * 0.42 * speed;
    legR.rotation.x = -stride * 0.42 * speed;

    // Left arm swings against its leg, hanging far too low; claws up a
    // little when aggressive / scaring.
    armL.rotation.x = lerp(
      -stride * 0.30 * speed - agg * 0.18, -0.85, scare,
    );
    armL.rotation.z = 0.10 + agg * 0.10 + scare * 0.35;
    foreL.rotation.x = lerp(
      -0.08 - Math.max(0, -stride) * 0.22 * speed - agg * 0.25,
      -0.55, scare,
    );

    // Right arm carries the lamp forward; swings only slightly so the lamp
    // pendulum does the talking. Raised high in the scare pose.
    armR.rotation.x = lerp(
      -0.48 + stride * 0.10 * speed - agg * 0.22, -1.30, scare,
    );
    armR.rotation.z = lerp(-0.16 - agg * 0.05, -0.10, scare);
    foreR.rotation.x = lerp(-0.58 + agg * 0.10, -0.12, scare);

    // Lamp pendulum: swings opposite the walk cycle with a phase lag, a
    // gentle idle sway when standing, and a thrust toward camera on scare.
    // lampPivot inherits the forearm's pitch, so cancel it first: the chain
    // must hang toward the ground, then pendulum on top of that.
    const hangComp = -(armR.rotation.x + foreR.rotation.x);
    lampPivot.rotation.x = hangComp + lerp(
      Math.sin(ph - 0.8) * 0.42 * speed +
        Math.sin(t * 1.25) * 0.05 * (1 - speed) -
        agg * 0.10,
      -0.55, scare, // negative = swung forward, toward the camera
    );
    lampPivot.rotation.z = lerp(
      Math.cos(ph - 0.6) * 0.16 * speed +
        Math.sin(t * 0.9 + 0.8) * 0.035 * (1 - speed),
      0.12, scare,
    );

    // Head: slow uncanny tilt that deepens with aggression, a downward
    // stare, idle drift — and occasional sharp twitches when standing.
    twitchCooldown -= dt;
    if (twitchCooldown <= 0 && scare <= 0) {
      twitchTimer = 0.22;
      twitchCooldown = 2.2 + Math.random() * 4.5;
      twitchDir = Math.random() < 0.5 ? -1 : 1;
      twitchAxis = Math.random() < 0.5 ? 0 : 1;
    }
    let twitchYaw = 0;
    let twitchTilt = 0;
    if (twitchTimer > 0) {
      twitchTimer = Math.max(0, twitchTimer - dt);
      const k = Math.sin((1 - twitchTimer / 0.22) * Math.PI); // snap & return
      if (twitchAxis === 0) twitchYaw = k * 0.38 * twitchDir;
      else twitchTilt = k * 0.30 * twitchDir;
    }

    const headTilt = 0.06 + agg * 0.42 + shakeAmt * 0.03 * Math.sin(t * 31);
    headPivot.rotation.z = lerp(
      headTilt + twitchTilt + Math.sin(t * 0.37) * 0.03 * (1 - speed),
      0.58, scare,
    );
    headPivot.rotation.x = lerp(
      0.10 + agg * 0.30 + breath * 0.015 + stride2 * 0.02 * speed,
      0.34, scare,
    );
    headPivot.rotation.y = lerp(
      Math.sin(t * 0.21) * 0.16 * (1 - speed) +
        stride * 0.05 * speed + twitchYaw,
      0.30, scare,
    );

    // Lamp light: steady burn, guttering flicker at high aggression,
    // a flare during the scare.
    let flicker = 1 + Math.sin(t * 11.3) * 0.03 + Math.sin(t * 23.7) * 0.02;
    if (agg > 0.7) {
      const gutter =
        Math.sin(t * 37.0) * Math.sin(t * 13.1 + 2.0) * Math.sin(t * 5.3);
      flicker += shakeAmt * (gutter * 0.38 - 0.10);
    }
    const intensity = 12 * Math.max(0.35, flicker) * (1 + scare * 0.7);
    lampLight.intensity = intensity;
    lampCoreMat.emissiveIntensity = 2.6 * (intensity / 12);
    lampGlassMat.emissiveIntensity = 0.85 * (intensity / 12);
    const glowScale = 0.85 * (0.9 + 0.18 * (intensity / 12));
    glow.scale.set(glowScale, glowScale, 1);
    glowMat.opacity = 0.42 + 0.18 * Math.min(1.4, intensity / 12);
  }

  // Settle into the standing pose immediately so frame one is correct.
  update(0.016, 0, 0);

  return { group, setLampColor, setAggression, update, scarePose };
}
